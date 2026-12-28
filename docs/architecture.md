# Architecture

How the multiplayer sandbox is put together, and where it departs from the stack recommended in `LANSDALE-96.md`.

## Layout

| Path | What lives there |
|---|---|
| `packages/shared` | Everything both sides must agree on: constants, world types, the player step, the car, snowball arcs and hit tests, message validation, and the client `Predictor`. Pure TypeScript with no dependencies. |
| `packages/world` | Versioned world manifests: `lansdale` (the default: the neighbourhood, generated from open map data by `tools/neighborhood`, with the hand-built bank at its origin), `pnc-block` (the bank block on its own) and `test-street` (what the automated tests run on). The creator of a room may pick one with the `world` join option. |
| `apps/server` | Colyseus room (`LansdaleRoom`), the authoritative `GameSim`, and the replicated state schema. |
| `apps/web` | React and React Three Fiber client: lobby, HUD, input, rendering. |

`GameSim` knows nothing about Colyseus and `packages/shared` knows nothing about rendering, so game rules are tested by stepping them directly.

## Who decides what

The server decides everything that matters. Clients send three kinds of message and nothing else is honoured:

| Message | Payload | Server checks |
|---|---|---|
| `input` | `seq`, move axes, `yaw`, `jump`, `sprint` | Shape and ranges; `seq` strictly increasing; at most ~1.1 inputs applied per tick |
| `collectSnow` | none | Empty-handed, on the ground, standing on snow |
| `throwSnowball` | `yaw`, `pitch` | Holding a snowball, cooldown elapsed, pitch in range, projectile cap |

Clients never send positions or hit results. An unknown message type is counted and ignored. A refused action gets an `actionRejected` reply with the reason.

The server sends state patches at 20 Hz plus one event, `snowballImpact`, which carries a unique `eventId` so a client can drop a duplicate.

## Simulation and timing

- The server steps at 30 Hz with a fixed timestep. One input is one step.
- Each client also steps its own player at 30 Hz, applying input immediately (prediction) and sending it.
- Each patch carries the player's state and the `seq` of the last input applied. The client rewinds to that state and replays its newer inputs (reconciliation). Because both sides run the same `stepPlayer`, the replay normally lands exactly where the prediction was. A small disagreement is eased out over a few frames; one over 3 m snaps.
- Other players and the car are drawn 100 ms in the past, blended between the two snapshots either side of that time. Nothing is extrapolated.
- A snowball is replicated once, as launch position, velocity and spawn tick. Every client computes the same closed-form arc; the server sweeps that arc each tick for hits. When it lands, the state entry is removed and the impact event follows the same patch.
- Snow particles, falling snow and sounds are local to each client and never synchronized.

Units are meters and seconds, Y is up, and yaw 0 faces -Z.

## Replicated state

`tick`, `worldId`, `protocolVersion`, then per player: name, slot, position, yaw, vertical speed, grounded flag, animation, snow state, last applied `seq`, connected flag. The car: position, yaw, speed, mode. Each snowball: owner, launch position and velocity, spawn tick.

## Joining, leaving, reconnecting

- A room's id is its invite code. Opening `?room=CODE` joins that room, or creates it if nobody is there, so a link keeps working after everyone has left.
- Street hockey is in `sim.ts` too, with the ball's physics in `hockey.ts`, its constants in `HOCKEY` and its rinks in the world manifest (`hockey`, a list; the room's `rink` says which one a game is on). Only the server moves the ball: clients draw it from the replicated `ball` (interpolated like the car when it is loose, or placed on the carrier's stick with `carriedAt`, so it never lags behind a player). `playArea` and `playPace` wrap the man hunt versions and add the rink and the carrier's pace; the server and the predictor both use them.
- The rules of man hunt are in `sim.ts`, its constants in `HUNT`, and its ground in the world manifest (`hunt`). `huntArea` says where a player is kept (the yard, as a prisoner or while counting, or the boundary); `huntPace` makes seekers faster. The server and the predictor both pass them to `stepPlayer`, so nobody rubber-bands. A hidden player's `hide` is an index into `hideSpots(world)`, which is derived from the manifest and so the same everywhere. Positions of hidden players are still sent to every client: a modified client could cheat.
- Rooms hold ten players (`MAX_PLAYERS`). An eleventh is refused, as is a client with a different `PROTOCOL_VERSION`.
- A player who leaves on purpose is removed at once. One whose connection drops keeps their seat for 20 seconds, shown as "reconnecting"; the SDK reconnects automatically. After 20 seconds they are removed.

## Departures from the brief's stack

| Brief | What was built | Why |
|---|---|---|
| Rapier on client and server | A small shared kinematic controller against axis-aligned boxes | The test street is all boxes. One pure function shared by both sides makes prediction exact and unit-testable. Collision queries are isolated in `physics.ts` and `snowball.ts`, which is where Rapier would slot in once M4 brings geometry that is not box-shaped. |
| `colyseus` package | `@colyseus/core` and `@colyseus/ws-transport` 0.18 | The `colyseus` meta-package pulls in a git-hosted uWebSockets dependency that pnpm refuses by default. Only the WebSocket transport is needed. |
| Drei | Not installed | Nothing needed it yet. Name labels are a canvas sprite. |
| Playwright, Vitest | As recommended | |

Colyseus 0.18 also ships its own input-buffer and prediction helpers. The hand-written `Predictor` was kept because it is a hundred lines, has no framework coupling, and is covered by tests; switching later would not change the wire protocol much.

Package versions are whatever was current at install time (TypeScript 7, Vite 8, React 19, three r187, Colyseus 0.18) and are pinned by `pnpm-lock.yaml`.

## Simplifications to know about

- The car does not collide with players. It brakes for anyone in its path, and stops for two seconds when hit by a snowball.
- A throw starts from the thrower's position on the server, which trails the predicted position by about half the round trip when running.
- A thrown snowball appears after one round trip; only the arm animation is immediate.
- The camera does not avoid walls.
- Room-code uniqueness is checked within one server process. Running several processes would need a shared presence store.

## A whole neighbourhood

The `lansdale` world is about 1.95 km by 0.95 km (Cannon Ave to Lansdale Ave, Main St to 8th St) with about 1,900 buildings, so two things keep it cheap:

- **Collisions use a grid.** `packages/shared/src/spatial.ts` files every box and every cleared-ground rectangle under 12 m cells. The player step, snowball hits, the snow check and the camera look only at the cell they are in.
- **Scenery is drawn in sections.** `apps/web/src/scene/World.tsx` cuts the world into 96 m squares. A section's streets, buildings and trees are merged into three meshes when the player comes within 200 m and thrown away past 250 m; fog hides the edge. Street lamps are culled the same way. The manifest itself is small (about 170 KB) and ships whole; detailed models, when they exist, can be loaded per section in the same place.

`?at=fairview` or `?at=120,-40` starts a solo game on that street or at that point.

## Worlds and characters

A world manifest lists road, sidewalk and paved rectangles (none of which hold snow), collision boxes, visual-only `decor` boxes, painted ground lines, spawn points and the car's waypoint loop. Everything is drawn from that data with placeholder geometry, and the server collides against the same boxes.

The character is one GLB with a Mixamo skeleton and all of its clips. `apps/web/src/scene/CharacterModel.tsx` maps game actions to clips or to frame ranges of a clip, removes root motion so the game stays in charge of position, and enlarges the head bone. The model is cosmetic: collisions still use the same capsule for everyone. If the file is missing or fails to load, the procedural placeholder avatar is used instead.
