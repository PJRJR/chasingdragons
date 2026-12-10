# Chasing Dragons

By PJ Rodriguez, for MM 621.

Play it here: https://chasingdragons.netlify.app/

Chasing Dragons is a desktop-only interactive art game. The cursor is a butterfly net. A hand-drawn dragon always flees and can never be caught. The scales it sheds can be caught for points.

## How to play

1. Open the game on a desktop computer with a mouse or trackpad.
2. Click the "Wake the dragon" button on the title screen. The dragon swims in and the net appears.
3. Move the mouse to move the net. When the net comes close, the dragon flees and sheds jade scales.
4. Click to swing the net. A scale that the hoop sweeps through during the swing is caught, and the score in the top right corner goes up.
5. The dragon itself can never be caught.
6. If nobody moves the mouse or clicks for 30 seconds, the dragon swims away and the game returns to the title screen.

### Demonstration keys

These two keys are test helpers that are still in the code. They are useful for showing how the catching works.

- Press D to drop a scale from the top of the screen above the mouse.
- Press P to pause the physics, which freezes the scales in the air. Press P again to resume.

## How to run it locally

You need Node.js and npm installed.

```
npm install
npm run dev
```

Then open the local address that Vite prints in the terminal. To make a production build, run `npm run build`. The built files go in the `dist` folder, and `npm run preview` serves them.

## Abstract

Chasing Dragons is a desktop browser game in which you chase a hand-drawn dragon with a butterfly net. You can never catch it. You can only catch the jade scales it sheds along the way.

The title reworks the phrase "chasing the dragon," which comes from opium use and describes pursuing a high that stays out of reach. I read it in two ways. It can be the rat race of money, status, validation and fame, where we try to fill a void with things that never fill it. It can also be a mindset of growth, where the point is the journey and not the destination. The scales stand for the lessons and experiences gathered during the chase. I still do not know what my dragon is, and each player is free to decide what theirs might be.

## Prior Art

The project grows out of my art brand, ¡Chasing Dragons!, where the dragon head is a recurring character and my unofficial logo. I have loved drawing dragons since childhood, and I found the story around them later. There are pictures of me as a small child in dinosaur costumes and drawing dinosaurs, which may be where it began. When I returned to art in college around 2013, an interest in Japanese culture and tattooing led me back to dragons. Drawing row after row of scales relaxed me, and I started adding them everywhere. This project is my first step toward animating that art and making it interactive.

The Nature of Code by Daniel Shiffman was a background reference for steering behavior, and no code was taken from it.

The bending dragon body is adapted from the PixiJS rope example, which bends a picture along a chain of points.

## Methods

The game is built with Vite and plain JavaScript. It uses PixiJS v8 for drawing, GSAP for tweens, Matter.js for physics and Howler.js for sound.

- The dragon's body is a PixiJS MeshRope that bends the body drawing along a chain of points that follow the head. A separate head picture is drawn on top. The body also ripples from side to side like a swimming eel.
- The dragon has two states, "wander" and "flee". While wandering, its heading drifts by a small random amount each frame. When the net comes close, it switches to fleeing and steers away from the net. It turns in wide curves so the body does not fold, and it steers away from the walls early.
- The dragon keeps a safe distance from the hoop and moves faster than the hoop while fleeing, which is why it can never be caught.
- When the dragon bumps a wall, GSAP squashes the body briefly and then lets it spring back.
- The shed scales are Matter.js bodies. They fall, land on the floor, rest, fade and are removed.
- The net is a sprite that follows the mouse. A click plays a GSAP swing timeline, and only the fast sweep part of the swing can catch scales. The catch zone is a tilted oval that matches the hoop in the net drawing.
- Howler.js plays the wake, swish, clink, catch, bump and reset sounds and an ambient loop. All sounds are MP3 files so that Safari can play them.
- The title screen has a slow tiled scale pattern and loose falling scales. After 30 seconds without input, the dragon swims away, the net fades out and the game returns to the title screen.

The project was built in small numbered stages. Each stage was tested before the next one began. The AI-use log below lists every stage.

## Findings

These findings come from my own playtesting during development.

- The dragon felt alive only when it turned in wide, smooth curves. Turns tighter than the body's thickness folded the drawing over itself.
- A cap on top speed made the movement calmer but less satisfying, so I removed it.
- A ripple added to the head's path was too faint to see. A ripple added to the body worked much better.
- Rare edge cases could still leave the dragon stuck or twisted. They reminded me of LetsGameItOut, a YouTube channel that stress tests games until they break in funny ways.

## Discussion

The central idea works through behavior alone, because the dragon keeps its distance while the scales give the player a reason to keep going. My own drawings make it feel like a character and not a demonstration.

Next, I would like to add a moving jaw, pupils that follow the net, small limbs, a stronger ripple and the rare golden scale from my proposal. The floor and net should also resize with the window.

Working with AI taught me that a fix is only as good as my description of the problem. I learned to describe motion precisely, share screen recordings, test one change at a time and undo what did not feel right.

## Credits

- All drawings are by PJ Rodriguez.
- Sound credits (all from Pixabay):
  - chasingdragons-ambient: "Electronic Glitter" by freesound_community, https://pixabay.com/sound-effects/musical-electronic-glitter-68293/
  - chasingdragons-bump: "bump" by freesound_community, https://pixabay.com/sound-effects/musical-bump-7-92964/
  - chasingdragons-catch: "Sound Effect: Twinkle/Sparkle" by ShidenBeatsMusic, https://pixabay.com/sound-effects/film-special-effects-sound-effect-twinklesparkle-115095/
  - chasingdragons-clink1: "Glass Bottle Clink" by freesound_community, https://pixabay.com/sound-effects/film-special-effects-glass-bottle-clink-90671/
  - chasingdragons-clink2: "TeaCup Clink - SFX" by UISoundBay, https://pixabay.com/sound-effects/film-special-effects-teacup-clink-sfx-156224/
  - chasingdragons-reset: "Futuristic Beam" by PRIM_ORDial (Freesound), shared by freesound_community, https://pixabay.com/sound-effects/film-special-effects-futuristic-beam-81215/
  - chasingdragons-swish1: "Fast Swoosh" by Universfield, https://pixabay.com/sound-effects/film-special-effects-fast-swoosh-383967/
  - chasingdragons-swish2: "Swoosh Sound Effect for Fight Scenes or Transitions - 2" by DheerajakaM4JOR, https://pixabay.com/sound-effects/film-special-effects-swoosh-sound-effect-for-fight-scenes-or-transitions-2-149890/
  - chasingdragons-wake: "Dragon Growl 7" by DRAGON-STUDIO, https://pixabay.com/sound-effects/film-special-effects-dragon-growl-7-364612/
- The rope body is adapted from the PixiJS rope example.

## AI use

I used Claude chat for planning and troubleshooting, and I used Claude Code for editing the code. The concept, drawings, tuning and testing are mine.

Claude suggested adding the hoop marker as a child of the net sprite. PixiJS v8 deprecates adding children to a sprite, and the current code still adds the hoop marker this way.

### AI-use log

This is the output of `git log --reverse --oneline`. Each line is one commit, oldest first.

```
8845897 Vite starter
39410b0 Test 1: libraries load
b22ae3c Test 2a: sample snake follows cursor
4eb5376 Test 2b: test strip bends along chain
e0724c2 Test 2c: body sized to one third of window
d375ab0 Test 3: Matter body drives Pixi circle
e863ffa Test 4: net sprite follows cursor
c90fb5b Test 5: net swings on click with GSAP timeline
36c7e05 Test 6b: oval hoop catch zone
c971331 Test 7: wake sound plays on first click
d435e13 Stage 1a: dragon wanders on its own
2118f8e Stage 1b: dragon flees the net without flicker
6441925 Stage 1c: net and dragon resized
62cd406 Stage 1d: dragon cannot be caught
02c4e8f Stage 2a: fleeing dragon sheds jade scales
a8b1f0d Stage 2b: landed scales rest, fade and are removed
6139270 Stage 2c: net catches falling scales
20f2a16 Stage 3: score tally counts caught scales
64e3c8f Stage 4a: dragon bumps walls and slips away
3747072 Stage 4b: dragon squashes on wall bumps
0e78088 Stage 5a: swish, clink, catch and bump sounds
840cbcd Stage 5b: ambient loop
878320d Stage 6a: body ignores head jumps
1bed4a8 Stage 6b: final head
71aa819 Stage 6c: final scale art and placeholders removed
079ca6c Stage 6c: final scale art and placeholders removed
c2c92c1 Polish: head steers by heading and turns in wide arcs
4ecede3 Polish: dragon steers away from walls early
c31d0f6 Polish: dragon slides around the net
a6d6f2e Polish: wall bumps no longer turn the dragon back
ca5e60d Polish: dragon turns in wide curves without folding
e8ddc9b Polish: dragon turns in wide curves without folding
d6382fd Polish: ripple fades near walls and respects the turn limit
1f2d813 Polish: body ripples like a swimming eel
436be95 Polish: ripple calms down while the body is curled
4be06d8 Polish: bigger safe zone and no pinning at walls
79857ed Polish: the net no longer rewrites the head's direction
da4986d Polish: bigger safe zone and no pinning at walls
e56e78f Stage 7a: title screen with a Begin button
c04541d Stage 7a: falling title scales, shared background and visible cursor
fea4f7e Stage 7b: the dragon flies in and the net pops up
bd64ee1 Stage 7c: idle reset returns to the title screen
f31deee Stage 8a: ready to deploy
```

## Bibliography

- PixiJS. PixiJS v8 documentation. https://pixijs.com/8.x/guides
- PixiJS. Textured mesh rope example. https://pixijs.com/8.x/examples?example=mesh_rope_textured
- PixiJS. Mesh rope texture vertices example. https://pixijs.com/8.x/examples?example=mesh_rope_texture_vertices
- GreenSock. GSAP documentation. https://gsap.com/docs/v3/
- Liam Brummitt. Matter.js documentation. https://brm.io/matter-js/docs/
- James Simpson. Howler.js documentation. https://howlerjs.com/
- Daniel Shiffman. The Nature of Code. https://natureofcode.com/ This book was used only as background reference and inspiration for steering behavior. No code was taken from it.
