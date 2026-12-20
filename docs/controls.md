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
| Hide in a trash can, bush or evergreen, climb a tree, or (seeking in man hunt) search one | Q beside it; Q or jump to get out |
| Grab the ceramic pig by the pool, or let go of it | Q beside it |
| Heave the pig you are carrying | F or left mouse |
| Shoot the ball (street hockey) | Hold left mouse or F to wind up, release to shoot; a tap is a pass |
| Look behind you | Hold R. You keep running the way you were going |
| Show controls | H |
| Big map with street names and building numbers | M, or click the small map (tap it on a phone) |

The camera orbits Sean freely, so run toward it (Down or S) or swing it round with the mouse to see him from the front. While you are not dragging, the camera drifts round behind you when you run sideways, so the keyboard alone can steer. While you hold the throw button he squares up to where the camera is looking and Left/Right sidestep.

The arrow keys always move and cannot be rebound. Every other key in the table can be changed in the in-game Controls panel (H). Changes are saved in the browser's local storage under `lansdale.controls.v1`. Defaults live in `apps/web/src/game/controls.ts`.

## Phones and tablets

A stick appears at the bottom left: push it to move, all the way to run. Drag a finger anywhere else on the scene to turn the camera, and pinch with two fingers to zoom. Buttons at the bottom right look behind you (hold it), jump, pack a snowball (when standing on snow) and throw (hold to see the arc, let go to throw). Landscape gives the most room.

## Man hunt

Start it from the menu with at least one player on each team. One team, picked by luck, seeks first.

1. Everyone starts in the back yard of 27 Fairview Ave. The seekers count for two minutes with a black screen and cannot leave the yard. The others hide, anywhere inside E 5th St, N Broad St, E 6th St and N Line St (outlined in orange on the map). It is always dark.
2. Seekers are 15% faster than hiders during the hunt. A seeker tags a hider in the open by touching them, one a second at most. Someone in a hiding place has to be found: stand beside it and press Q.
3. The caught are kept in the back yard, which is the jail. They can move around in it but not leave. A free hider who gets into the yard and touches any prisoner lets everyone out, and the seekers can go straight after them. If a guard tags the rescuer first, they are in jail too. Reaching over the fence does not count.
4. The round ends when every hider is in jail, or after ten minutes. The hiding team scores 100 points for each of them still free at that point, and nothing if they were all caught. So it pays to break the others out rather than sit tight.
5. The teams swap. Most points wins; level on points, whoever caught everyone faster.

A snowball knocks a kid out of a tree, and a seeker who has just been hit cannot tag anyone for a second and a half. In a bare tree you can be seen; in a trash can, a bush or an evergreen you cannot. Hiding works outside man hunt as well.

## The pig in the pool

A ceramic pig stands in the back left corner of the pool fence, as you come in from E 4th St. It is far too heavy for one: it only comes off the ground when two kids have hold of it (up to four can), and they carry it at a crawl, staying close together. Let go, wander off or get tackled and it drops.

Heave it onto the frozen pool and it goes through the ice. After 45 seconds it is back in its corner and the pool has frozen over. Heaved anywhere else it just lands, and can be picked up again. It needs two players, so it cannot be done in a solo game.

## Angry drivers

Hit a car, a pickup, a Jeep or a snowmobile with a snowball and its driver stops, gets out and comes after whoever threw it. The plow drivers stay in their cabs.

1. He is a little slower than you are, so he never catches a kid who keeps running. He gets you when you stop, double back or run into something. He will not climb a fence, and he cannot see you in a trash can, a bush or an evergreen.
2. When he is within a couple of steps he dives at you. If the tackle misses he is face down in the snow for a second and a half, then up and after you again.
3. He does not give up easily: he chases for 75 seconds, or until he has not seen you for 12 seconds, and then goes back to his vehicle.
4. A snowball knocks him flat on his back for 10 seconds. When he gets up he chases whoever threw it, with the clock started again.
5. If he tackles you, you are out for 15 seconds and then put back outside your own house. In a snowball fight it also costs you (and your team) 2 points.

Drivers stay in their seats during man hunt and street hockey.

## Street hockey

Start it from the menu with at least one player on each team, on either of two rinks. There are no goalies.

- **Bank lot:** the bank's parking lot, with a net at each end and the two lamps on the centre island to play round. Banks of plowed snow round three sides are the boards, and the bank's wall is the backstop on the fourth. Red defends the west net.
- **Pool court:** the basketball court beside the pool on E 4th St, under the hoops. The pool's fence is the backstop behind Red's net, and the snow shovelled off the court is banked up round the other three sides.

1. Each team lines up in its own end and the ball is dropped in the middle. After every goal they line up again, and the clock stops until the ball is dropped.
2. Run into a loose ball and it is on your stick. You are a little slower with it. Touch a ball someone on the other team is carrying to steal it: they have two thirds of a second with it first, and the one who lost it cannot touch it for a second.
3. Hold the throw button to wind up and let go to shoot where the camera looks. A tap is a pass. On a phone the button says Shoot.
4. A hard shot cannot be caught, only blocked: stand in its way and it comes off you. A slow ball goes to whoever reaches it.
5. It has to be shot in through the front of the net. The back and sides are the frame, and the ball bounces off them, the lamps and the edge of the rink.
6. First to five goals, or the most after five minutes of play. An own goal counts for the other team.

Nobody can pack a snowball, hide or leave the rink while a game is on.

## How the snowball loop plays

1. The road and sidewalks are cleared, so walk onto a lawn. The prompt at the bottom of the screen says when you are on snow.
2. Press E and stand still for a moment. Moving more than 1.5 m away cancels the packing.
3. With a snowball in hand, hold the throw button. A dotted arc shows where it will go. Release to throw.
4. You can carry one snowball at a time.

Fences are low enough to jump onto and over. Houses are not.
