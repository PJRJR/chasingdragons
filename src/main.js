import "./style.css";
import {
  Application,
  Assets,
  Container,
  Graphics,
  MeshRope,
  Point,
  Sprite,
  VERSION,
} from "pixi.js";
import gsap from "gsap";
import Matter from "matter-js";
import { Howl } from "howler";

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

// the hoop is the orange oval near the top of the net picture. these are estimates,
// in pixels on the net picture (700 x 850). the catch zone is an oval that matches the opening
const HOOP_CENTER_X = 219;
const HOOP_CENTER_Y = 190;

// half the oval's width (its short side) and half its height (its long side)
const HOOP_RADIUS_X = 78;
const HOOP_RADIUS_Y = 160;

// how far the oval's long side leans away from straight up and down.
// positive is clockwise, so the top of the hoop leans to the right
const HOOP_TILT_DEGREES = 13;

// when true, an outline of the catch zone is drawn on the net so the numbers above can be tuned
const DEBUG_HOOP = true;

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

// how loud the wake sound plays (0 = silent, 1 = full volume)
const WAKE_VOLUME = 0.8;

// true only during the fast sweep, the one part of the swing that will be able to catch things
let isSweeping = false;

// when the last swing ended, in seconds since the page opened
let lastSwingEndTime = 0;

// how many circles the net has caught so far
let caughtCount = 0;

// false until the first click, then true for the rest of the visit
let hasWoken = false;

// the wake sound. making the Howl starts loading the file right away,
// but nothing is heard until play() is called
const wakeSound = new Howl({
  src: ["/assets/sounds/chasingdragons-wake.mp3"],
  volume: WAKE_VOLUME,

  // these two report whether the file was found and could be read
  onload: () => {
    console.log("wake sound loaded");
  },
  onloaderror: (soundId, error) => {
    console.log("wake sound failed to load:", error);
  },
});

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
  console.log("Pixi loaded, version", VERSION);
  console.log("GSAP loaded, version", gsap.version);
  console.log("Matter.js loaded, version", Matter.version);
  console.log("Howler loaded, Howl is a function:", typeof Howl === "function");

  // load the sample snake picture before building the rope
  const texture = await Assets.load(
    "/assets/images/chasingdragons-body-test.png",
  );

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
  window.addEventListener("resize", () => {
    rope.scale.set(getDragonScale(texture));
  });

  // remember where the mouse is, starting in the middle of the screen
  const mouse = { x: app.screen.width / 2, y: app.screen.height / 2 };
  window.addEventListener("pointermove", (event) => {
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
  const floorBody = Bodies.rectangle(
    floorX,
    floorY,
    floorWidth,
    FLOOR_THICKNESS,
    { isStatic: true },
  );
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
  fallingCircles.push(
    new FallingCircle(
      app.screen.width / 2,
      0,
      CIRCLE_RADIUS,
      engine,
      app.stage,
    ),
  );

  // TEMPORARY test helper: pressing the D key drops another circle from the top at the mouse's x.
  // remove this once real scales are added
  window.addEventListener("keydown", (event) => {
    if (event.key === "d" || event.key === "D") {
      fallingCircles.push(
        new FallingCircle(mouse.x, 0, CIRCLE_RADIUS, engine, app.stage),
      );
    }
  });

  // TEMPORARY test helper: pressing the P key pauses and resumes the physics, so circles
  // can be frozen in the air while the net is lined up. remove this once catching is tuned
  let isPhysicsPaused = false;
  window.addEventListener("keydown", (event) => {
    if (event.key === "p" || event.key === "P") {
      isPhysicsPaused = !isPhysicsPaused;
    }
  });

  // load the net picture and make a sprite from it
  const netTexture = await Assets.load("/assets/images/chasingdragons-net.png");
  const net = new Sprite(netTexture);

  // anchor is a fraction of the picture (0 to 1), so divide the pixel position by the picture size.
  // now the sprite's x and y mean the tip of the handle.
  // this point is what the net will swing around later
  net.anchor.set(
    NET_PIVOT_X / netTexture.width,
    NET_PIVOT_Y / netTexture.height,
  );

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
  const moveNetX = gsap.quickTo(net, "x", { duration: NET_FOLLOW_SECONDS });
  const moveNetY = gsap.quickTo(net, "y", { duration: NET_FOLLOW_SECONDS });

  // the net follows the mouse
  window.addEventListener("pointermove", (event) => {
    moveNetX(event.clientX);
    moveNetY(event.clientY);
  });

  // an empty, invisible marker that sits in the middle of the hoop.
  // a child's position is measured from its parent's anchor (the handle tip),
  // so subtract the pivot from the hoop center to get the distance between the two
  const hoop = new Container();
  hoop.x = HOOP_CENTER_X - NET_PIVOT_X;
  hoop.y = HOOP_CENTER_Y - NET_PIVOT_Y;

  // turn the marker by the tilt, so its own x axis runs across the oval
  // and its own y axis runs along it. Pixi wants radians, so convert from degrees
  hoop.rotation = HOOP_TILT_DEGREES * (Math.PI / 180);

  // because it is a child of the net, it moves, scales, and rotates with the net
  net.addChild(hoop);

  // show the catch zone as a thin outline while tuning
  if (DEBUG_HOOP) {
    const hoopOutline = new Graphics()
      .ellipse(0, 0, HOOP_RADIUS_X, HOOP_RADIUS_Y)
      .stroke({ width: 2, color: 0x66ff66 });
    hoop.addChild(hoopOutline);
  }

  // removes every falling circle that is touching the oval catch zone right now
  function checkCatches() {
    // the falling circle's radius is in screen pixels, but the oval is in picture pixels.
    // dividing by the net's scale turns the screen size into picture size
    const circleRadiusInHoopSpace = CIRCLE_RADIUS / net.scale.x;

    // grow the oval by the circle's radius, so touching the edge counts as a catch
    const radiusX = HOOP_RADIUS_X + circleRadiusInHoopSpace;
    const radiusY = HOOP_RADIUS_Y + circleRadiusInHoopSpace;

    // go from the last circle to the first, so removing one does not shift the ones still to check
    for (let i = fallingCircles.length - 1; i >= 0; i--) {
      const circle = fallingCircles[i];

      // where the circle is as seen from the marker: (0, 0) is the middle of the oval,
      // x runs across the oval and y runs along it, however the net is turned
      const local = hoop.toLocal(circle.body.position);

      // the ellipse test: how far out the circle is on each axis, as a share of that axis's radius.
      // squared and added together, 1 means exactly on the edge and less than 1 means inside
      const shareX = local.x / radiusX;
      const shareY = local.y / radiusY;
      const ellipseValue = shareX * shareX + shareY * shareY;

      if (ellipseValue <= 1) {
        // caught: take the body out of the physics world, delete the picture, and forget the circle
        Composite.remove(engine.world, circle.body);
        circle.shape.destroy();
        fallingCircles.splice(i, 1);

        caughtCount = caughtCount + 1;
        console.log("caught:", caughtCount);
      }
    }
  }

  // build the swing once; every click replays this same timeline.
  // the timeline is handed checkCatches so it can call it during the sweep
  const swing = buildSwingTimeline(net, checkCatches);

  // a click anywhere swings the net, unless it is still swinging or has only just finished
  window.addEventListener("click", () => {
    // first, before any check that could stop early, so the very first click always counts
    wakeDragon();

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

    // move the physics world forward by one frame's worth of time (in milliseconds).
    // skipped while paused, so every body stays frozen where it is
    if (!isPhysicsPaused) {
      Engine.update(engine, 1000 / 60);
    }

    // then make every picture match its body
    for (let i = 0; i < fallingCircles.length; i++) {
      fallingCircles[i].update();
    }
  });
}

// plays the wake sound the first time it is called, and does nothing every time after
function wakeDragon() {
  if (hasWoken) {
    return;
  }

  hasWoken = true;
  wakeSound.play();
  console.log("dragon awake");
}

// builds the whole net swing as one timeline: four rotation tweens that play one after another.
// it starts paused, so nothing moves until a click plays it
function buildSwingTimeline(net, checkCatches) {
  const timeline = gsap.timeline({
    paused: true,

    // runs on every frame the timeline is playing, and not at all while it is at rest
    onUpdate: () => {
      const degrees = net.rotation * (180 / Math.PI);
      console.log(
        "net rotation",
        degrees.toFixed(1),
        "degrees, isSweeping:",
        isSweeping,
      );

      // the net can only catch during the fast sweep
      if (isSweeping) {
        checkCatches();
      }
    },

    // remember when the swing ended, so the cooldown can be measured from here
    onComplete: () => {
      lastSwingEndTime = performance.now() / 1000;
    },
  });

  // 1. wind up: pull back to the right, slowing down as it gets there
  timeline.addLabel("windUp");
  timeline.to(net, {
    rotation: WIND_UP_ANGLE,
    duration: WIND_UP_SECONDS,
    ease: "power2.out",
  });

  // 2. sweep: whip to the left, starting slow and ending fast.
  // isSweeping is switched on and off here so it is true for this tween only
  timeline.addLabel("sweep");
  timeline.to(net, {
    rotation: SWEEP_ANGLE,
    duration: SWEEP_SECONDS,
    ease: "power3.in",
    onStart: () => {
      isSweeping = true;
    },
    onComplete: () => {
      isSweeping = false;
    },
  });

  // 3. overshoot: carry a little past the end of the sweep
  timeline.addLabel("overshoot");
  timeline.to(net, {
    rotation: OVERSHOOT_ANGLE,
    duration: OVERSHOOT_SECONDS,
    ease: "power2.out",
  });

  // 4. settle: ease back to the resting angle
  timeline.addLabel("settle");
  timeline.to(net, {
    rotation: SETTLE_ANGLE,
    duration: SETTLE_SECONDS,
    ease: "power2.inOut",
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
