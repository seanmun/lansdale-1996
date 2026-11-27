# LANSDALE '96
## Product vision and coding-agent implementation brief

### 1. Vision
Build a browser-based, multiplayer, open-world nostalgia game set in Lansdale, Pennsylvania, in 1996. Recreate the neighborhood where the creator and his friends grew up, including their houses, the former PNC Bank, streets, backyards, shortcuts and eventually Fourth Street Park. The experience should feel like a small, playful GTA-style sandbox with oversized-head cartoon avatars and recognizable architecture.

The first release is a snowy-day reunion. On the first suitable snowfall, the creator intends to send friends a link with the message: **Meet me at the PNC Bank.** Players should recognize the setting without explanation. The primary goal is shared memories and social fun, not competitive scoring or monetization.

### 2. MVP: multiplayer technical sandbox
Build this before recreating the real neighborhood or integrating AI avatar generation.

- One fictional test street, two placeholder houses, sidewalks, snow-covered ground and one moving car.
- Four simultaneous players in one shared room, each with a distinct placeholder avatar.
- Third-person camera, walking, running, jumping and collision detection.
- Collect snow, briefly mold a snowball, aim and throw it. Use a simple animation or placeholder hands initially; polished first-person close-up comes later.
- Server-validated projectile trajectory and car impact; synchronized snow burst and sound.
- Car follows a simple waypoint route. Optional chase prototype after the core loop passes acceptance tests: car stops safely, driver exits and pursues a player, then returns or resets.
- Join via shared room link and display name. No mandatory account, paid APIs, database or voice chat in the first milestone.
- Desktop keyboard/mouse first; touch controls and mobile optimization before the friend-facing release.

### 3. Recommended stack
| Layer | Technology |
|---|---|
| Client | React, TypeScript, Vite |
| 3D | Three.js, React Three Fiber, Drei |
| Physics | Rapier; @react-three/rapier client integration, compatible Rapier simulation on server |
| Multiplayer | Node.js, Colyseus, WebSockets |
| Local UI state | Zustand (optional); do not duplicate authoritative room state |
| Assets | Blender, Meshy or Tripo; GLB/glTF |
| Avatar physics | @pixiv/three-vrm if using VRM, or custom spring-bone system |
| Persistence (later) | Supabase Postgres, Auth and Storage |
| Async avatar jobs (later) | Inngest |
| Voice (later) | LiveKit with distance-based attenuation |
| Deployment | Vercel frontend, Railway persistent multiplayer server |
| Testing | Vitest, Playwright, multiplayer integration tests |

Use compatible stable dependency versions, pin them in the lockfile, and document any deviations. No specific package versions or paid provider commitments have been verified for this brief.

### 4. Repository layout
```text
apps/
  web/                 # React/R3F client, UI, input, rendering
  server/              # Colyseus rooms, authoritative simulation
packages/
  shared/              # Protocol, constants, schemas, math, map types
  world/               # Versioned world manifests and collision metadata
assets/                # Source or placeholder assets; large files managed separately
docs/                 # Architecture decisions, controls, asset pipeline
```
Use a pnpm workspace. Provide root scripts for install, dev, build, typecheck and test. Include `.env.example`, a README, and instructions for running four browser clients locally. Keep secrets server-side. Do not require credentials for the initial local demo.

### 5. Multiplayer architecture
The server is authoritative for movement constraints, collisions, projectiles, vehicle state, NPC behavior and game outcomes. Clients send inputs, not trusted hit results or arbitrary positions. Each browser loads and renders the world locally; do not stream geometry every frame.

Suggested starting parameters (tune after profiling): server simulation 30 Hz, state patches 15–20 Hz, rendering independently at display refresh rate. Use fixed timestep simulation, sequence-numbered inputs, local movement prediction and reconciliation, and interpolation for remote players. Keep physics dimensions and coordinate conventions consistent (meters, Y-up).

Replicate only necessary state: player ID, position, rotation, movement/animation state, equipped snowball state, vehicle position and behavior, and NPC state. Use unique event IDs for transient impacts and audio to prevent duplicates. Server controls projectile spawn, velocity, lifetime, collision and throw cooldown. Render cosmetic snow and hair locally; never synchronize individual snow particles or hair bones.

Define typed messages such as `input`, `collectSnow`, `throwSnowball`, and server events such as `snowballImpact`. Validate payloads, rate-limit actions, bound movement, clean up disconnected players, and handle reconnects gracefully. Add room capacity and version checks. Late joiners receive current world state.

### 6. Snowball game loop
1. Player approaches snow-covered ground and presses an interaction key.
2. Character collects and molds snow; after a short configurable duration, one snowball is equipped.
3. Player aims and throws; server validates state and spawns projectile.
4. Snowball travels along a gravity-influenced trajectory and bursts on impact.
5. Everyone sees and hears the impact. Player can collect another snowball.
6. Later, some drivers ignore the impact, honk, yell, or stop and initiate a cartoon chase. Players escape through yards, around houses or over fences. Keep consequences playful and non-graphic.

Suggested controls: WASD movement, mouse camera/aim, Shift sprint, Space jump, E collect snow, left click throw. Make controls configurable and show them in-game. Camera transitions must not block multiplayer simulation.

### 7. Real neighborhood pipeline (after MVP)
The creator will supply hand-drawn maps, dimensions, street references and current photographs. Streets largely remain in place, but businesses and buildings may have changed since 1996. The former bank building is believed to be a school today; confirm its historical signage and appearance before finalizing. Do not invent exact addresses or historical details.

- Establish a local coordinate origin, street widths, elevations, lots and recognizable landmarks.
- Build a graybox from the map before detailed modeling.
- Create reusable modular houses, porches, windows, roofs, fences, trees and street furniture. Use photos as reference, not as an assumption of 1996 accuracy.
- Build landmark models in Blender or generate candidates with Meshy/Tripo, then clean topology, scale, UVs and collision proxies.
- Store object placements in a versioned JSON manifest with stable IDs, asset references, transforms, collision references and tags.
- Build a developer-only placement editor later, with snapping, rotation, duplication, undo and JSON export/import. Do not block MVP on the editor.
- Separate visual meshes from simple collision geometry; use instancing, texture compression, mesh compression, LODs and spatial culling as the world grows.
- Make the season configurable: winter snow, summer grass, different clothing and activities without rebuilding the neighborhood.
- Use map data and reference imagery consistent with their licenses; avoid exposing private resident information or publishing identifiable personal photographs without permission.

### 8. Character and clothing system (after MVP)
Art direction: stylized cartoon characters, exaggerated heads (initial design target roughly 1.5x realistic head proportions), compact bodies, recognizable faces. Aim for a consistent 1990s aesthetic rather than photorealism.

Create one or a small set of standardized humanoid body templates, shared skeleton and animation clips. Clothing, shoes, hats and hair are interchangeable assets. Use standardized attachment points, skin weights and fit rules. Build period-inspired outfits: winter coats, flannel shirts, hoodies, baggy jeans, sneakers and rollerblades. Avoid requiring a new full-body rig for every player.

Avatar personalization pipeline:
1. User consents and uploads one or more childhood or current reference photos.
2. Generate a stylized facial reference using an image-generation API such as GPT Image.
3. Preferred approach: map facial characteristics to a standardized head mesh with morph targets (jaw, cheeks, nose, eyes, ears), and generate or fit a UV-compatible facial texture. Select hair from a curated library.
4. Alternative prototype: generate a head mesh using Meshy or Tripo, then normalize scale, neck attachment, topology and materials. This is a fallback experiment, not an assumption that arbitrary generated meshes will fit or animate automatically.
5. Preview, manually adjust or regenerate; save approved avatar metadata and assets.
6. Later, orchestrate jobs with Inngest, store assets privately in Supabase Storage, use signed URLs and implement deletion and retention controls.

The photo-to-morph and UV texture fitting steps require a proof of concept; no turnkey accuracy is assumed. Benchmark five consenting friends and assess whether others recognize them without name labels. Verify current provider API capabilities before integration. Use placeholder heads until the avatar system works.

Hair: separate hair from the head mesh. Create curated short and long styles. For longer hair, rig sculpted clumps with spring bones, gravity, damping and head/shoulder/back collision proxies. VRM spring bones or a custom equivalent can provide local secondary motion. Do not simulate individual strands. Test clipping during sprinting, jumping and turning. Reduce or disable secondary motion for distant avatars.

Animation library: idle, walk, run, jump, collect snow, mold snow, throw, later bike riding, rollerblading, hockey and football. Retarget clips to the standardized rig and test clothing deformation.

### 9. Long-term game modes
Keep the world and game rules separate. The neighborhood is persistent across activities. Define a lightweight game-mode interface for start/stop, participant state, input handling, update and cleanup when a second mode is introduced.

- Snowball mischief and cartoon driver chases.
- Manhunt within the original neighborhood boundaries.
- Rollerblade manhunt.
- Three-on-three football.
- Street hockey in the bank parking lot.
- Free roaming on bikes and rollerblades.
- Visits to friends' recreated houses and eventually Fourth Street Park.

Future social features: proximity voice chat, private invite rooms, optional profiles and saved avatars. For voice, implement mute, permission handling and distance-based audio. Keep the initial friend-facing world private or invite-only; public access would need moderation and privacy review.

### 10. Implementation milestones
**M0 — Foundation:** scaffold workspace, client and server; render graybox street; implement local movement, camera and collision. Establish shared map coordinates and protocol.

**M1 — Multiplayer:** four clients in one room; authoritative movement, interpolation, prediction/reconciliation, join/leave/reconnect; synchronized car waypoint movement.

**M2 — Snowballs:** collection, equip, aim, throw, authoritative impact, synchronized particles and audio. This is the technical MVP.

**M3 — Chase and polish:** optional NPC chase, navigation, fence jumping, animation transitions, snow atmosphere, desktop and mobile performance checks.

**M4 — Real neighborhood:** import supplied maps and reference photos, reconstruct childhood house and bank first, add nearby blocks and recognizable escape routes.

**M5 — Personalization and reunion:** curated clothing, photo-based avatars, optional proximity voice, private shareable rooms and mobile controls. Release when tested with friends. Expand only after the reunion experience is stable.

### 11. MVP acceptance criteria
- One command starts local client and server after dependencies are installed.
- Four independent browser clients can join the same room and see each other.
- Players move, jump and collide with the environment; remote movement appears smooth.
- All clients see the same moving car and snowball impact outcomes.
- Snowballs cannot be thrown without collecting one; server rejects malformed or impossible actions.
- A late joiner sees current state; disconnect/reconnect does not leave ghost players.
- Under simulated latency (e.g. 100 ms RTT), the local character remains responsive and remote characters do not constantly snap.
- A ten-minute four-player session has no crashes or unbounded projectile/state growth.
- README documents controls, architecture, run/test commands and known limitations. Include actual test results, not assumed passes.

### 12. Instructions to the coding agent
Start with M0, then implement M1 and M2 incrementally. Inspect the repository before modifying it; preserve existing useful work. If empty, scaffold the workspace. Use simple procedural geometry and placeholder avatars. Do not generate the actual Lansdale map, implement AI photo generation, add voice chat, or build a full game engine/editor yet. Avoid unnecessary dependencies and abstractions. Keep game logic testable independently of rendering. At each milestone run typechecking, tests and build, and report what works, what was not verified and any blockers. Ask for user input only when an essential decision cannot reasonably be made with reversible defaults. Deliver a playable local multiplayer snowball sandbox before expanding scope.
