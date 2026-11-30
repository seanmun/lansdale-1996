# Controls

Keyboard and mouse on a computer; on-screen controls on a phone or tablet.

| Action | Default |
|---|---|
| Move | Arrow keys or W A S D, relative to the camera. Sean turns to face the way he is running |
| Camera | Hold a mouse button and drag. The mouse is never captured |
| Zoom the camera | Mouse wheel |
| Sprint | Left Shift |
| Jump | Space |
| Pack a snowball | E, while standing on snow |
| Aim and throw | Hold left mouse or F to see the arc, release to throw |
| Show controls | H |
| Big map with street names and building numbers | M, or click the small map (tap it on a phone) |

The camera orbits Sean freely, so run toward it (Down or S) or swing it round with the mouse to see him from the front. While you are not dragging, the camera drifts round behind you when you run sideways, so the keyboard alone can steer. While you hold the throw button he squares up to where the camera is looking and Left/Right sidestep.

The arrow keys always move and cannot be rebound. Every other key in the table can be changed in the in-game Controls panel (H). Changes are saved in the browser's local storage under `lansdale.controls.v1`. Defaults live in `apps/web/src/game/controls.ts`.

## Phones and tablets

A stick appears at the bottom left: push it to move, all the way to run. Drag a finger anywhere else on the scene to turn the camera, and pinch with two fingers to zoom. Buttons at the bottom right jump, pack a snowball (when standing on snow) and throw (hold to see the arc, let go to throw). Landscape gives the most room.

## How the snowball loop plays

1. The road and sidewalks are cleared, so walk onto a lawn. The prompt at the bottom of the screen says when you are on snow.
2. Press E and stand still for a moment. Moving more than 1.5 m away cancels the packing.
3. With a snowball in hand, hold the throw button. A dotted arc shows where it will go. Release to throw.
4. You can carry one snowball at a time.

Fences are low enough to jump onto and over. Houses are not.
