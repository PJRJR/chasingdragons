import './style.css';
import { Application, Assets, Graphics, MeshRope, Point, Sprite, VERSION } from 'pixi.js';
import gsap from 'gsap';
import Matter from 'matter-js';
import { Howl } from 'howler';

// short names for the Matter.js parts we use
const Engine = Matter.Engine;
const Bodies = Matter.Bodies;
const Composite = Matter.Composite;

// how many joints the bendable body has
const POINT_COUNT = 20;

// how much of the remaining distance the head covers each frame (0 to 1)
const HEAD_EASE = 0.1;

// the dragon's length as a fraction of the window width
const LENGTH_OF_WINDOW = 1 / 3;

// size and colors of the physics test shapes
const FLOOR_THICKNESS = 20;
const FLOOR_COLOR = 0x555555;
const CIRCLE_RADIUS = 30;
const CIRCLE_COLOR = 0xffcc00;
const DOT_COLOR = 0x222222;

// the tip of the net's handle, measured in pixels on the net picture (700 x 850).
// it is the lowest opaque pixel of the PNG. the handle is angled, so this is
// near the bottom left corner, not the bottom middle
const NET_PIVOT_X = 52;
const NET_PIVOT_Y = 830;

// the net's height as a share of the window height
const NET_HEIGHT_SHARE = 0.25;

// how long the net takes to catch up with the mouse, in seconds
const NET_FOLLOW_SECONDS = 0.08;

// the net swing, in four steps. angles are in radians (0 = the net's resting angle,
// positive turns it to the right, negative to the left). durations are in seconds
const WIND_UP_ANGLE = 0.35;
const WIND_UP_SECONDS = 0.2;
const SWEEP_ANGLE = -1.1;
const SWEEP_SECONDS = 0.12;
const OVERSHOOT_ANGLE = -1.3;
const OVERSHOOT_SECONDS = 0.08;
const SETTLE_ANGLE = 0;
const SETTLE_SECONDS = 0.35;

// how long to wait after a swing ends before another one may start, in seconds
const SWING_COOLDOWN = 0.3;

// true only during the fast sweep, the one part of the swing that will be able to catch things
let isSweeping = false;

// when the last swing ended, in seconds since the page opened
let lastSwingEndTime = 0;

// one falling circle: a Matter body does the physics, a Pixi shape does the drawing
class FallingCircle {
  constructor(x, y, radius, engine, stage) {
    // the physics body; restitution is bounciness (0 = no bounce, 1 = full bounce)
    this.body = Bodies.circle(x, y, radius, { restitution: 0.6 });
    Composite.add(engine.world, this.body);

    // the picture: a circle drawn around (0, 0) so it spins around its own center,
    // plus a small dark dot near the edge so we can see it rotate
    this.shape = new Graphics()
      .circle(0, 0, radius)
      .fill(CIRCLE_COLOR)
      .circle(radius * 0.6, 0, radius * 0.2)
      .fill(DOT_COLOR);
    stage.addChild(this.shape);

    // put the picture on the body right away, before the first frame
    this.update();
  }

  // copy where the body is, and how far it has turned, onto the picture
  update() {
    this.shape.x = this.body.position.x;
    this.shape.y = this.body.position.y;
    this.shape.rotation = this.body.angle;
  }
}

async function init() {
  const app = new Application();

  // fills the browser window and resizes with it
  await app.init({
    background: 0x000000,
    resizeTo: window,
  });

  document.body.appendChild(app.canvas);

  // confirm each library loaded
  console.log('Pixi loaded, version', VERSION);
  console.log('GSAP loaded, version', gsap.version);
  console.log('Matter.js loaded, version', Matter.version);
  console.log('Howler loaded, Howl is a function:', typeof Howl === 'function');

  // load the sample snake picture before building the rope
  const texture = await Assets.load('/assets/images/chasingdragons-body-test.png');

  // spread the points so the whole picture fits along the rope without stretching.
  // these are picture pixels; the rope's scale (below) turns them into screen size
  const spacing = texture.width / POINT_COUNT;

  // start every point in a straight line, one spacing apart
  const points = [];
  for (let i = 0; i < POINT_COUNT; i++) {
    points.push(new Point(i * spacing, 0));
  }

  // the rope bends the picture along our points
  const rope = new MeshRope({ texture, points });
  app.stage.addChild(rope);

  // shrink the rope evenly so its length is a third of the window
  // and its thickness shrinks by the same amount (keeps the picture's shape)
  rope.scale.set(getDragonScale(texture));

  // when the window changes size, resize the dragon to match
  window.addEventListener('resize', () => {
    rope.scale.set(getDragonScale(texture));
  });

  // remember where the mouse is, starting in the middle of the screen
  const mouse = { x: app.screen.width / 2, y: app.screen.height / 2 };
  window.addEventListener('pointermove', (event) => {
    mouse.x = event.clientX;
    mouse.y = event.clientY;
  });

  // the physics world; enableSleeping lets resting bodies stop being calculated
  const engine = Engine.create({ enableSleeping: true });

  // 1 is Matter's default, but we set it on purpose so the pull is easy to find and tune later
  engine.gravity.y = 1;

  // a floor that never moves, along the bottom of the window.
  // Matter places a rectangle by its center, so the center sits half a thickness above the bottom edge
  const floorWidth = app.screen.width;
  const floorX = app.screen.width / 2;
  const floorY = app.screen.height - FLOOR_THICKNESS / 2;
  const floorBody = Bodies.rectangle(floorX, floorY, floorWidth, FLOOR_THICKNESS, { isStatic: true });
  Composite.add(engine.world, floorBody);

  // draw the floor around (0, 0), then move the picture to the body's center
  const floorShape = new Graphics()
    .rect(-floorWidth / 2, -FLOOR_THICKNESS / 2, floorWidth, FLOOR_THICKNESS)
    .fill(FLOOR_COLOR);
  floorShape.x = floorBody.position.x;
  floorShape.y = floorBody.position.y;
  app.stage.addChild(floorShape);

  // every falling circle, so the ticker can update them all
  const fallingCircles = [];

  // drop one circle at the start, from the top middle
  fallingCircles.push(new FallingCircle(app.screen.width / 2, 0, CIRCLE_RADIUS, engine, app.stage));

  // TEMPORARY test helper: pressing the D key drops another circle from the top at the mouse's x.
  // remove this once real scales are added
  window.addEventListener('keydown', (event) => {
    if (event.key === 'd' || event.key === 'D') {
      fallingCircles.push(new FallingCircle(mouse.x, 0, CIRCLE_RADIUS, engine, app.stage));
    }
  });

  // load the net picture and make a sprite from it
  const netTexture = await Assets.load('/assets/images/chasingdragons-net.png');
  const net = new Sprite(netTexture);

  // anchor is a fraction of the picture (0 to 1), so divide the pixel position by the picture size.
  // now the sprite's x and y mean the tip of the handle.
  // this point is what the net will swing around later
  net.anchor.set(NET_PIVOT_X / netTexture.width, NET_PIVOT_Y / netTexture.height);

  // shrink the net evenly so its height is a quarter of the window (keeps its proportions)
  const netScale = (app.screen.height * NET_HEIGHT_SHARE) / netTexture.height;
  net.scale.set(netScale);

  // start where the mouse starts, in the middle of the screen
  net.x = mouse.x;
  net.y = mouse.y;

  // added last so it draws on top of everything else
  app.stage.addChild(net);

  // quickTo makes a function that glides one property to a new value.
  // one for x and one for y, both short so the net feels smooth but not slow
  const moveNetX = gsap.quickTo(net, 'x', { duration: NET_FOLLOW_SECONDS });
  const moveNetY = gsap.quickTo(net, 'y', { duration: NET_FOLLOW_SECONDS });

  // the net follows the mouse
  window.addEventListener('pointermove', (event) => {
    moveNetX(event.clientX);
    moveNetY(event.clientY);
  });

  // build the swing once; every click replays this same timeline
  const swing = buildSwingTimeline(net);

  // a click anywhere swings the net, unless it is still swinging or has only just finished
  window.addEventListener('click', () => {
    // performance.now() is in milliseconds, so divide by 1000 to get seconds
    const now = performance.now() / 1000;
    const secondsSinceLastSwing = now - lastSwingEndTime;

    if (swing.isActive()) {
      return;
    }
    if (secondsSinceLastSwing < SWING_COOLDOWN) {
      return;
    }

    // restart rewinds to the beginning and plays
    swing.restart();
  });

  app.ticker.add(() => {
    // the points live inside the scaled rope, so convert the mouse into rope units
    const target = {
      x: mouse.x / rope.scale.x,
      y: mouse.y / rope.scale.y,
    };
    moveHeadTowardMouse(points[0], target);
    pullBodyBehindHead(points, spacing);

    // move the physics world forward by one frame's worth of time (in milliseconds)
    Engine.update(engine, 1000 / 60);

    // then make every picture match its body
    for (let i = 0; i < fallingCircles.length; i++) {
      fallingCircles[i].update();
    }
  });
}

// builds the whole net swing as one timeline: four rotation tweens that play one after another.
// it starts paused, so nothing moves until a click plays it
function buildSwingTimeline(net) {
  const timeline = gsap.timeline({
    paused: true,

    // runs on every frame the timeline is playing, and not at all while it is at rest
    onUpdate: () => {
      const degrees = net.rotation * (180 / Math.PI);
      console.log('net rotation', degrees.toFixed(1), 'degrees, isSweeping:', isSweeping);
    },

    // remember when the swing ended, so the cooldown can be measured from here
    onComplete: () => {
      lastSwingEndTime = performance.now() / 1000;
    },
  });

  // 1. wind up: pull back to the right, slowing down as it gets there
  timeline.addLabel('windUp');
  timeline.to(net, {
    rotation: WIND_UP_ANGLE,
    duration: WIND_UP_SECONDS,
    ease: 'power2.out',
  });

  // 2. sweep: whip to the left, starting slow and ending fast.
  // isSweeping is switched on and off here so it is true for this tween only
  timeline.addLabel('sweep');
  timeline.to(net, {
    rotation: SWEEP_ANGLE,
    duration: SWEEP_SECONDS,
    ease: 'power3.in',
    onStart: () => {
      isSweeping = true;
    },
    onComplete: () => {
      isSweeping = false;
    },
  });

  // 3. overshoot: carry a little past the end of the sweep
  timeline.addLabel('overshoot');
  timeline.to(net, {
    rotation: OVERSHOOT_ANGLE,
    duration: OVERSHOOT_SECONDS,
    ease: 'power2.out',
  });

  // 4. settle: ease back to the resting angle
  timeline.addLabel('settle');
  timeline.to(net, {
    rotation: SETTLE_ANGLE,
    duration: SETTLE_SECONDS,
    ease: 'power2.inOut',
  });

  return timeline;
}

// how much to shrink the picture so its length matches the target length on screen
function getDragonScale(texture) {
  const targetLength = window.innerWidth * LENGTH_OF_WINDOW;
  return targetLength / texture.width;
}

// the head moves a fraction of the way to the mouse, so it slows as it gets close
function moveHeadTowardMouse(head, mouse) {
  head.x += (mouse.x - head.x) * HEAD_EASE;
  head.y += (mouse.y - head.y) * HEAD_EASE;
}

// each point sits exactly one spacing behind the point ahead of it
function pullBodyBehindHead(points, spacing) {
  for (let i = 1; i < points.length; i++) {
    const leader = points[i - 1];
    const follower = points[i];

    // direction from the leader back to the follower
    const dx = follower.x - leader.x;
    const dy = follower.y - leader.y;
    const distance = Math.sqrt(dx * dx + dy * dy);

    // skip if both points are on top of each other (no direction to use)
    if (distance === 0) {
      continue;
    }

    const angle = Math.atan2(dy, dx);

    // place the follower one spacing away from the leader, along that same direction
    follower.x = leader.x + Math.cos(angle) * spacing;
    follower.y = leader.y + Math.sin(angle) * spacing;
  }
}

init();
