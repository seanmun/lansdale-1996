# Lansdale '96

A browser-based multiplayer snow-day sandbox. The long-term goal is a recreation of a Lansdale, Pennsylvania neighborhood in 1996; the vision and roadmap are in [LANSDALE-96.md](LANSDALE-96.md).

This repository currently contains the **technical MVP (milestones M0-M2)** plus a first pass at the real setting: up to ten players who can walk, run, jump, pack snowballs and throw them at each other and at a passing car, with the server as the authority. Avatars from photos, voice chat and mobile controls come later.

There are two worlds:

- **The bank** (`pnc-block`, the default): a graybox of S Broad St between W 3rd and W 4th with the former PNC Bank and its parking lot, traced from `assets/reference/pnc-block-map.png`. The reference has no dimensions, so the scale is an estimate.
- **Test street** (`test-street`): the fictional street the automated tests run on. Add `&world=test-street` to the URL when starting a room to use it.

Every player currently wears the same rigged character, `apps/web/public/models/sean.glb`.

## Play alone

Open the site (or `pnpm dev` and http://localhost:5173) with no `?room=` in the address and you are in a one-player game straight away. It runs entirely in the browser and needs no server. Multiplayer is behind `?room=CODE` (or `?lobby`) and needs the game server.

## Time of day

The sky follows the real position of the sun over Lansdale, so it is light or dark in the game when it is in Pennsylvania, and the street lamps come on at dusk. The clock in the corner shows Eastern time. Add `?time=21:30` (or `?time=9pm`) to the address to pin the sky to a time of day.

## Run it

Requires Node 22 or newer and pnpm.

```sh
pnpm install
pnpm dev
```

That one command starts the game server on `ws://localhost:2567` and the client on <http://localhost:5173>. No account, API key or database is needed.

### Four players on one machine

1. Open <http://localhost:5173/?room=SNOWDAY> (any code of 3-24 letters, numbers, `-` or `_`).
2. Enter a name and join.
3. Open the same URL in three more tabs or windows and join from each.

Leaving the room code empty starts a new room with a generated code; the "Copy invite link" button gives you the URL to share. To play across devices on your network, open `http://<your-ip>:5173/?room=SNOWDAY` on the other devices.

Browsers pause tabs that are not visible, so put the windows side by side to watch them all move.

## The neighbourhood

The default world is the part of Lansdale bounded by Cannon Ave, Main St, Lansdale Ave and 8th St, generated from open map data with the bank where it really stands. Buildings are plain boxes for now, and the layout is today's, not yet 1996's.

- `docs/neighborhood-map.svg` is a numbered map of every building.
- In the game, every corner has street-name signs and every building carries its real house number over the front door (or a `#` number where no address is known).
- The top-right corner shows the street you are on, the number of the nearest building, and a small map. Press M or click the map for a big one.
- Add `?at=fairview` (the start of any street name) to the address to start there instead of at the bank.
- Corrections toward 1996 go in `tools/neighborhood/edits.json`; see `tools/neighborhood/README.md`.

Map data: (c) OpenStreetMap contributors (ODbL) and Overture Maps Foundation (Esri Community Maps, Microsoft, USGS).

## Controls

| Action | Default |
|---|---|
| Move | Arrow keys or W A S D, relative to the camera |
| Camera | Hold a mouse button and drag |
| Sprint / Jump | Left Shift / Space |
| Pack a snowball | E, while standing on snow: a lawn, an unplowed street, on or beside a snow pile, a banked yard, a shed roof (not a cleared road or sidewalk) |
| Aim and throw | Hold left mouse or F to see the arc, release to throw |
| Hide in a trash can, bush or evergreen, climb a tree, or (seeking in man hunt) search one | Q beside it; Q or jump to get out |
| Shoot the ball (street hockey) | Hold left mouse or F to wind up, release to shoot; a tap is a pass |
| Show or rebind controls | H |

Details in [docs/controls.md](docs/controls.md).

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Server and client with reload on change |
| `pnpm dev:lag` | Same, with 100 ms of simulated round-trip latency (set `COLYSEUS_LATENCY` for other values) |
| `pnpm typecheck` | Type-check every package |
| `pnpm test` | Unit and integration tests (Vitest); starts real servers on ports 2601-2602 |
| `pnpm e2e` | Four real browsers in one room (Playwright). First run: `pnpm --filter @lansdale/web exec playwright install chromium` |
| `pnpm soak [seconds]` | A full room of headless clients plays against a real server in real time; default 600 s |
| `pnpm build` | Production build of client (`apps/web/dist`) and server (`apps/server/dist`) |
| `pnpm start` | Run the built server |

Configuration is in [.env.example](.env.example): `PORT` for the server and `VITE_SERVER_URL` for where the client finds it.

## How it works

```
apps/web       React + React Three Fiber client: lobby, HUD, input, rendering
apps/server    Colyseus room, authoritative simulation, replicated state
packages/shared  Rules both sides share: movement, car, snowballs, messages, prediction
packages/world   World manifests: pnc-block (default) and test-street
```

- The server simulates at 30 Hz and sends state at 20 Hz. Clients send inputs, never positions or hits.
- Your own character is predicted locally with the same movement code the server runs, then reconciled against the server's answer, so it responds instantly even on a slow link.
- Other players and the car are drawn 100 ms in the past and interpolated, so they glide rather than jump.
- A snowball is sent once as a launch position and velocity; every client draws the same arc and the server decides what it hit.

More in [docs/architecture.md](docs/architecture.md), including where this departs from the stack suggested in the brief (no Rapier or Drei yet, and why).

## Test results

Measured on the development machine (macOS, Node 24) on 2026-11-27. Nothing below is assumed. The latency and soak figures were taken on the test street before the bank block and character model were added; the test suites were rerun afterwards.

| Check | Result |
|---|---|
| `pnpm typecheck` | Passes for all four packages |
| `pnpm build` | Passes |
| `pnpm test` | 76 tests pass: shared rules 35, world 6, server 30, client 5 |
| `pnpm e2e` | Both browser tests pass (four players on the test street; two players on the bank block with the character model); see the note on flakiness below |
| `pnpm soak 600` | Passes. 10 minutes, 4 networked clients: 18,183 server ticks (18,184 expected), 2,280 throws, the same 2,280 impacts on every client with no duplicates, at most 8 snowballs in flight and none left over, no errors or crashes, heap 25.7 MB to 28.1 MB |

How each MVP acceptance criterion was checked:

| Criterion | Evidence |
|---|---|
| One command starts client and server | `pnpm dev`; the browser test boots the stack this way |
| Four clients join one room and see each other | Server integration test with four SDK clients, and the browser test with four Chromium pages |
| Move, jump, collide; remote movement smooth | Physics unit tests (walls, sliding, jumping onto a fence, bounds); interpolation unit tests; latency test below |
| Same car and same impacts for everyone | Integration tests compare car position per tick and impact events across clients; the browser test compares the impact on all four pages |
| No throw without collecting; bad actions refused | Simulation and integration tests for empty-handed throws, collecting on the road, malformed payloads, unknown message types, replayed sequence numbers and input flooding |
| Late joiner sees current state; no ghosts | Integration tests: late join sees moved players, the car and a snowball in flight; leaving, reconnecting, and a drop that times out |
| Responsive at 100 ms round trip | Integration test with Colyseus's latency simulation: measured action round trip 112 ms, largest prediction correction 0.00 mm, remote updates every 51 ms median (52 ms at the 95th percentile) |
| Ten-minute four-player session | Simulated: 18,000 ticks with four bots spamming actions, 2,163 throws, at most 9 snowballs in flight, none left over. Real time: the soak row above |

## Known limitations

Not yet verified by a person:

- **Mouse look, pointer capture and sound.** The automated browser test drives the game with the keyboard in headless Chromium, which has no pointer capture or audio. These paths are written but have only been exercised by reading the code.
- **Frame rate on real hardware.** Only software rendering was measured, which says nothing useful about a real GPU.
- **Browsers other than Chromium.**

Known gaps in the MVP:

- The bank block is a graybox at an estimated scale. Building sizes, the sign lettering and the positions of houses, fences and trees are approximations that have not been checked against measurements or 1996 photos.
- All players share one character model, and it is a 15 MB download. It has no idle or jump clip, so standing uses a frame of another clip and jumping reuses a running clip.

- Desktop only. No touch controls or mobile layout yet.
- The car brakes for players but does not collide with them. The driver-chase prototype (M3) is not started.
- A thrown snowball appears after one network round trip, and leaves from the thrower's server-side position, which trails slightly when running.
- The camera can clip through walls.
- No deployment configuration yet (the brief suggests Vercel and Railway).
- One server process only; room codes are not coordinated across processes.

The browser test once failed in ten runs, when a page was too slow to answer within 5 seconds while four software-rendered pages shared the CPU. The timeout is now 20 seconds and the eight runs since passed.
