import "./style.css";
import {
  Application,
  Assets,
  Container,
  Graphics,
  MeshRope,
  Point,
  Sprite,
  Text,
  TilingSprite,
  VERSION,
} from "pixi.js";
import gsap from "gsap";
import Matter from "matter-js";
import { Howl } from "howler";

// the folder the game is served from. Vite sets it: "/" while developing,
// and "./" in the build (from vite.config.js), so the game also works inside a subfolder
const BASE_URL = import.meta.env.BASE_URL;

// short names for the Matter.js parts we use
const Engine = Matter.Engine;
const Bodies = Matter.Bodies;
const Composite = Matter.Composite;

// how many joints the bendable body has. more joints make rounder bends
const BODY_POINT_COUNT = 40;

// how much each middle joint is pulled toward the average of its two neighbors each frame
// (0 = off, 1 = it sits exactly on that average). this rounds off sharp corners
const BODY_SMOOTHING = 0.2;

// the share of the gap the drawn head closes each frame (0 = never moves, 1 = follows at once).
// the body hangs from the drawn head, so a one-frame jump in the real head is spread out
const BODY_HEAD_EASE = 0.35;

// the share of the picture's width the joints cover from head to tail.
// it is 0.95 because the body used to have 20 joints, which is 19 gaps of 1/20 of the width.
// keeping it here means changing BODY_POINT_COUNT does not change the body's length
const BODY_LENGTH_IN_PICTURE = 0.95;

// how fast the dragon wanders, in pixels per frame
const WANDER_SPEED = 2.5;

// the share of the gap between the current velocity and the desired velocity
// that is closed each frame (0 = never changes, 1 = changes instantly)
const STEER_EASE = 0.08;

// the same kind of share as STEER_EASE, but used while fleeing.
// it is much bigger, so the dragon turns away from the net almost at once
const FLEE_EASE = 0.3;

// the largest random change to the wander heading per frame, in radians
const WANDER_TURN = 0.03;

// the starting wander heading points left, give or take up to this many radians,
// so the dragon starts by swimming head first away from its own body
const WANDER_START_WOBBLE = 0.3;

// the body ripples from side to side like a swimming eel, while the head stays on its path.
// how far the body sways sideways at the tail, as a share of the body's thickness
const RIPPLE_SIZE = 0.4;
// how many waves fit along the body
const RIPPLE_WAVES = 1;
// how fast the wave travels down the body, in radians per second
const RIPPLE_SPEED = 3;
// the bend of the whole body, in radians, at which the ripple has faded out completely
const RIPPLE_BEND_LIMIT = Math.PI / 2;

// the tightest circle the head may turn on, as a multiple of the body's thickness on screen.
// a bend tighter than the body is thick folds the rope mesh into a blocky twist
const TURN_RADIUS_SHARE = 1.5;

// how far from a wall the head and body start being pushed away from it,
// as a multiple of the body's thickness, so the push grows with the dragon's size
const WALL_LOOK_SHARE = 3;

// how strong the wall push is compared to the desired direction (which has length 1)
const WALL_PUSH = 2.5;

// how fast the dragon flees, in pixels per frame
const FLEE_SPEED = 7;

// while fleeing, the dragon moves at least this many times faster than the hoop.
// it is more than 1, so a fast net can never keep up with the dragon
const NET_SPEED_MATCH = 1.3;

// the net must come closer than this, in pixels, before a wandering dragon starts to flee
const FLEE_ENTER_DISTANCE = 220;

// the net must be farther than this, in pixels, before a fleeing dragon calms down.
// it is bigger than the enter distance on purpose, so the two switches are far apart
const FLEE_EXIT_DISTANCE = 380;

// how many head widths the middle of the hoop must stay from the head's center.
// a little under one head width, so the net can get close without touching the head.
// safeRadius() turns this into pixels, because the head's size changes with the window
const SAFE_HEAD_WIDTHS = 1;

// the shortest time a flee may last, in seconds
const MIN_FLEE_TIME = 0.8;

// how long the dragon must wander, in seconds, before it may flee again
const WANDER_COOLDOWN = 0.4;

// how far inside each edge the head stops, in pixels: half the head's size on screen.
// it is "let" and not "const" because the thickness changes with the window width,
// so getWallPadding sets it at the start and again on every resize
let WALL_PADDING = 0;

// the shortest time between two bumps, in seconds
const BUMP_COOLDOWN = 0.5;

// how long the dragon squashes when it bumps a wall: this long in, then this long back out,
// all together, in seconds
const SQUASH_TIME = 0.25;

// the share of the point spacing lost at full squash (0.4 = 40% closer together)
const SQUASH_SHORTEN = 0.23;

// the share of thickness gained at full squash (0.3 = 30% thicker)
const SQUASH_FATTEN = 0.3;

// when true, four circles are drawn around the head to show the distances above,
// and a dot is drawn on the point the dragon flees from
const DEBUG_BEHAVIOR = false;

// the dragon's length as a share of the window width
const DRAGON_LENGTH_SHARE = 0.35;

// how bold the dragon's body is. 1 is the picture's own thickness, 2 is twice as thick.
// the length stays the same, so only the thickness changes.
// the final art is already thick, so it stays at 1
const DRAGON_THICKNESS_SCALE = 1.0;

// the head picture's height as a multiple of the body's thickness on screen
const HEAD_SIZE_SHARE = 1.25;

// the point of the head picture that sits on the neck, as shares of its width and height
const HEAD_ANCHOR_X = 0.45;
const HEAD_ANCHOR_Y = 0.57;

// radians added to the head's angle, because the face points slightly down in the picture
const HEAD_ROTATION_OFFSET = -0.6;

// which body point the head looks back along to find its angle.
// the points are only about 16 px apart, so point 1 alone gives a jittery angle
const HEAD_ANGLE_POINT = 3;

// size and color of the floor the scales land on
const FLOOR_THICKNESS = 20;
const FLOOR_COLOR = 0x555555;

// how wide and tall the scale picture is drawn, as a share of getScreenSize()
const SCALE_SIZE_SHARE = 0.028;

// the physics circle's radius, as a share of the drawn size. it is smaller than half
// the picture (0.5) so the art's points stick out past the circle
const SCALE_RADIUS_SHARE = 0.35;

// the scale picture's size and the physics circle's radius, in pixels.
// "let" because resizeScales works them out again when the window resizes
let scaleDrawSize = getScreenSize() * SCALE_SIZE_SHARE;
let scaleRadius = scaleDrawSize * SCALE_RADIUS_SHARE;

// how bouncy a scale is when it lands (0 = no bounce, 1 = full bounce)
const SCALE_BOUNCE = 0.3;

// Matter's frictionAir: air resistance, so scales drift down slowly enough to catch
const SCALE_AIR_DRAG = 0.03;

// the shortest and longest wait between two shed scales, in seconds
const SHED_MIN_TIME = 0.1;
const SHED_MAX_TIME = 1.2;

// the first and last body points that can shed (point 0 is the head).
// the last is the second-to-last point, because a scale can start anywhere
// between the chosen point and the next one
const SHED_FIRST_POINT = 1;
const SHED_LAST_POINT = BODY_POINT_COUNT - 2;

// the next scale's point must be more than this many points from the last one used.
// it is 12 because the points are now half as far apart, so this is the same distance along the body
const SHED_MIN_SPREAD = 12;

// no more scales are shed while this many already exist
const MAX_SCALES = 20;

// how hard a scale is flicked off the body, in pixels per physics step:
// the fastest it may start left or right, and the slowest and fastest it may start upward
const SHED_FLICK_X = 4;
const SHED_FLICK_UP_MIN = 1;
const SHED_FLICK_UP = 6;

// how many points one jade scale is worth
const JADE_POINTS = 1;

// how tall the score's letters are, in pixels
const SCORE_SIZE = 32;

// the gap between the score and the top and right edges of the window, in pixels
const SCORE_MARGIN = 24;

// the score's color, the same jade as the scales
const SCORE_COLOR = 0x00a86b;

// how long a scale lies on the floor before it starts to fade, in seconds
const SCALE_REST_TIME = 0.5;

// how long a scale takes to fade from solid to invisible, in seconds
const SCALE_FADE_TIME = 0.4;

// a scale on the floor moving up or down slower than this has landed,
// in pixels per physics step
const LAND_SPEED = 1;

// how far, in pixels, a scale's bottom may be from the floor's top and still count
// as touching it. physics bodies rarely line up exactly
const LAND_TOLERANCE = 2;

// how much time one physics step covers, in milliseconds (60 steps per second)
const PHYSICS_STEP_MS = 1000 / 60;

// a step counts as full when it is this close, in milliseconds.
// screen frames are never timed exactly, so a 16.6 ms frame should still count
const PHYSICS_STEP_TOLERANCE_MS = 1;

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
const DEBUG_HOOP = false;

// the net's height as a share of getScreenSize()
const NET_SIZE_SHARE = 0.085;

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

// how long after a swing starts the swish plays, in seconds, so it lines up with the fast sweep
const SWISH_DELAY = 0.1;

// how loud the wake sound plays (0 = silent, 1 = full volume)
const WAKE_VOLUME = 0.8;

// how loud the net swish plays
const SWISH_VOLUME = 0.3;

// how loud the clink of a scale landing plays
const CLINK_VOLUME = 0.2;

// how loud the sound of catching a scale plays
const CATCH_VOLUME = 0.5;

// how loud the sound of the dragon bumping a wall plays
const BUMP_VOLUME = 0.2;

// how loud the quiet background loop plays, low so it stays under every other sound
const AMBIENT_VOLUME = 0.2;

// the background in every phase: the jade scale repeated across the whole window.
// how see-through it is (0 = invisible, 1 = solid), kept faint so the button stands out
const TITLE_PATTERN_ALPHA = 0.08;
// how big each repeated scale is, as a share of the picture's own size
const TITLE_PATTERN_SCALE = 0.5;
// how fast the pattern drifts straight down, in pixels per frame
const TITLE_PATTERN_SPEED = 0.3;

// loose scales that fall on the title screen.
// the shortest and longest wait between two of them, in seconds
const TITLE_FALL_MIN_GAP = 0.2;
const TITLE_FALL_MAX_GAP = 0.9;
// the slowest and fastest a falling scale can move, in pixels per frame
const TITLE_FALL_MIN_SPEED = 1;
const TITLE_FALL_MAX_SPEED = 3;
// the fastest a falling scale can spin, either way, in radians per frame
const TITLE_FALL_MAX_SPIN = 0.03;

// the intro: the dragon swims in from one side before play begins.
// how fast the head swims in, in pixels per frame
const INTRO_SPEED = 7;
// the share of the window width the head travels in from its side before play begins
const INTRO_END_SHARE = 0.05;
// how long the net takes to grow from nothing to its normal size, in seconds
const NET_POP_SECONDS = 0.5;
// how far the screen shakes to each side, in pixels, and how long the shake lasts, in seconds
const SHAKE_PIXELS = 10;
const SHAKE_SECONDS = 0.4;

// the outro: after a long time with no input, the dragon swims away and the game resets.
// how many seconds with no mouse movement or press before the outro starts
const IDLE_RESET_SECONDS = 30;
// how fast the head swims away, in pixels per frame
const OUTRO_SPEED = 7;
// how long the net takes to fade out, in seconds
const NET_FADE_SECONDS = 0.8;
// how loud the reset sound plays
const RESET_VOLUME = 0.5;

// true only during the fast sweep, the one part of the swing that will be able to catch things
let isSweeping = false;

// when the last swing ended, in seconds since the page opened
let lastSwingEndTime = 0;

// the points the player has earned so far
let score = 0;

// how long the dragon has been fleeing since it last shed, in seconds
let shedTimer = 0;

// how long shedTimer must get before the next scale, in seconds
let nextShedGap = randomShedGap();

// the body point the last scale came from. -1 means nothing has been shed yet
let lastShedPoint = -1;

// time that has passed but has not been given to the physics yet, in milliseconds
let unsteppedTime = 0;

// which part of the visit we are in: "title" (the start screen), "intro" (the dragon
// swims in), "playing" or "outro" (the dragon swims away). only setGamePhase changes it
let gamePhase = "title";

// which way the dragon swims in during the intro: 1 is from the left moving right,
// -1 is from the right moving left
let introDirection = 1;

// how long the player has done nothing while playing, in seconds
let idleSeconds = 0;

// which way the dragon swims out during the outro: 1 is out the right side,
// -1 is out the left side
let outroDirection = 1;

// the loose scales falling on the title screen. each one is { sprite, speed, spin }
const titleScales = [];

// how long it has been since the last title scale dropped, in seconds
let titleFallTimer = 0;

// how long titleFallTimer must get before the next title scale, in seconds
let nextTitleFallGap = randomTitleFallGap();

// where the dragon's head is, in screen pixels. it starts in the middle of the screen
let headX = window.innerWidth / 2;
let headY = window.innerHeight / 2;

// how far the head moves each frame, in pixels. it starts at zero, so the dragon starts still
let headVx = 0;
let headVy = 0;

// the direction the dragon wants to wander in, in radians. Math.PI points left, the way
// the head faces at the start; the random part is -WANDER_START_WOBBLE to +WANDER_START_WOBBLE
let wanderAngle = Math.PI + (Math.random() * 2 - 1) * WANDER_START_WOBBLE;

// a clock for the ripple, in seconds. it only feeds the sine wave in addRipple
let rippleTime = 0;

// what the dragon is doing right now: either "wander" or "flee"
let dragonState = "wander";

// how long the dragon has been in its current state, in seconds
let stateTime = 0;

// whether the head was touching a wall on the last frame
let wasTouchingWall = false;

// how long since the last bump, in seconds. it starts full, so the first bump is allowed
let timeSinceBump = BUMP_COOLDOWN;

// how fast the hoop is moving, in pixels per frame. the ticker measures it every frame
let hoopSpeed = 0;

// how much the dragon is squashed right now: 0 is its normal shape, 1 is full squash.
// it is an object so GSAP has a property to tween
const squash = { amount: 0 };

// the wake sound. making the Howl starts loading the file right away,
// but nothing is heard until play() is called
const wakeSound = new Howl({
  src: [BASE_URL + "assets/sounds/chasingdragons-wake.mp3"],
  volume: WAKE_VOLUME,

  // these two report whether the file was found and could be read
  onload: () => {
    console.log("wake sound loaded");
  },
  onloaderror: (soundId, error) => {
    console.log("wake sound failed to load:", error);
  },
});

// two swish sounds, so swings do not all sound the same
const swishSounds = [
  new Howl({
    src: [BASE_URL + "assets/sounds/chasingdragons-swish1.mp3"],
    volume: SWISH_VOLUME,
    onloaderror: (soundId, error) => {
      console.log("swish1 failed to load:", error);
    },
  }),
  new Howl({
    src: [BASE_URL + "assets/sounds/chasingdragons-swish2.mp3"],
    volume: SWISH_VOLUME,
    onloaderror: (soundId, error) => {
      console.log("swish2 failed to load:", error);
    },
  }),
];

// two clink sounds, for a scale landing
const clinkSounds = [
  new Howl({
    src: [BASE_URL + "assets/sounds/chasingdragons-clink1.mp3"],
    volume: CLINK_VOLUME,
    onloaderror: (soundId, error) => {
      console.log("clink1 failed to load:", error);
    },
  }),
  new Howl({
    src: [BASE_URL + "assets/sounds/chasingdragons-clink2.mp3"],
    volume: CLINK_VOLUME,
    onloaderror: (soundId, error) => {
      console.log("clink2 failed to load:", error);
    },
  }),
];

// the sound of catching a scale
const catchSound = new Howl({
  src: [BASE_URL + "assets/sounds/chasingdragons-catch.mp3"],
  volume: CATCH_VOLUME,
  onloaderror: (soundId, error) => {
    console.log("catch sound failed to load:", error);
  },
});

// the sound of the dragon bumping a wall
const bumpSound = new Howl({
  src: [BASE_URL + "assets/sounds/chasingdragons-bump.mp3"],
  volume: BUMP_VOLUME,
  onloaderror: (soundId, error) => {
    console.log("bump sound failed to load:", error);
  },
});

// the quiet background loop. loop: true makes it start over each time it ends
const ambientSound = new Howl({
  src: [BASE_URL + "assets/sounds/chasingdragons-ambient.mp3"],
  volume: AMBIENT_VOLUME,
  loop: true,
  onloaderror: (soundId, error) => {
    console.log("ambient sound failed to load:", error);
  },
});

// the sound played when the game gives up waiting and the dragon leaves
const resetSound = new Howl({
  src: [BASE_URL + "assets/sounds/chasingdragons-reset.mp3"],
  volume: RESET_VOLUME,
  onloaderror: (soundId, error) => {
    console.log("reset sound failed to load:", error);
  },
});

// one jade scale: a Matter body does the physics, a Pixi sprite does the drawing
class Scale {
  constructor(x, y, engine, layer, floorTop, texture) {
    // where the top of the floor is, so the scale can tell when it has landed
    this.floorTop = floorTop;

    // what catching this scale is worth. each scale keeps its own value,
    // so a different kind of scale could be worth more
    this.points = JADE_POINTS;

    // a scale goes "falling", then "resting", then "fading".
    // phaseTime is how long it has been in the current phase, in seconds
    this.phase = "falling";
    this.phaseTime = 0;

    // false until this scale has made its clink, so it clinks only once
    this.hasClinked = false;

    // the physics body. bodies that share the same negative group never collide
    // with each other, but they still collide with everything else, like the floor
    this.body = Bodies.circle(x, y, scaleRadius, {
      restitution: SCALE_BOUNCE,
      frictionAir: SCALE_AIR_DRAG,
      collisionFilter: { group: -1 },
    });
    Composite.add(engine.world, this.body);

    // the picture: the jade scale art. anchor 0.5 puts its middle on the body,
    // so it spins around its own center like the physics circle does
    this.shape = new Sprite(texture);
    this.shape.anchor.set(0.5);
    this.shape.width = scaleDrawSize;
    this.shape.height = scaleDrawSize;
    layer.addChild(this.shape);

    // put the picture on the body right away, before the first frame
    this.update();
  }

  // gives an existing scale the current size, after the window has resized
  resize() {
    this.shape.width = scaleDrawSize;
    this.shape.height = scaleDrawSize;

    // Matter can only grow or shrink a body by a factor, so divide the new radius
    // by the old one. circleRadius is the radius Matter keeps for a circle body
    const factor = scaleRadius / this.body.circleRadius;
    Matter.Body.scale(this.body, factor, factor);

    // a resting scale may be asleep in Matter, so wake it to settle at its new size
    Matter.Sleeping.set(this.body, false);
  }

  // copy where the body is, and how far it has turned, onto the picture
  update() {
    this.shape.x = this.body.position.x;
    this.shape.y = this.body.position.y;
    this.shape.rotation = this.body.angle;
  }

  // switches to a new phase and starts its clock again
  setPhase(newPhase) {
    this.phase = newPhase;
    this.phaseTime = 0;
  }

  // moves the scale through its phases. returns true once it has faded out
  // completely, which means it is ready to be removed
  updatePhase(deltaSeconds) {
    this.phaseTime = this.phaseTime + deltaSeconds;

    if (this.phase === "falling") {
      const bottom = this.body.position.y + scaleRadius;
      const isOnFloor = Math.abs(bottom - this.floorTop) <= LAND_TOLERANCE;
      const isSlow = Math.abs(this.body.velocity.y) < LAND_SPEED;

      // the first touch of the floor clinks, even if the scale is still bouncing.
      // the flag is set at once, so later bounces stay silent
      if (isOnFloor && !this.hasClinked) {
        this.hasClinked = true;
        playOneOf(clinkSounds);
      }

      if (isOnFloor && isSlow) {
        this.setPhase("resting");
      }
    } else if (this.phase === "resting") {
      if (this.phaseTime >= SCALE_REST_TIME) {
        this.setPhase("fading");
      }
    } else if (this.phase === "fading") {
      // the share of the fade still left: 1 at the start, 0 at the end.
      // Math.max stops a long last frame from making it negative
      this.shape.alpha = Math.max(0, 1 - this.phaseTime / SCALE_FADE_TIME);

      return this.phaseTime >= SCALE_FADE_TIME;
    }

    return false;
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

  // load the final body picture before building the rope. it is the mirrored copy,
  // so the neck is on the left (the head end, point 0) and the tail is on the right
  const texture = await Assets.load(
    BASE_URL + "assets/images/chasingdragons-body-mirrored.png",
  );

  // load the jade scale picture once. every Scale shares this one texture
  const scaleTexture = await Assets.load(
    BASE_URL + "assets/images/chasingdragons-scale-jade.png",
  );

  // the head and net pictures load here too, with the others. Pixi starts drawing as soon
  // as the app is ready, so waiting for a picture after something is on stage would show
  // the game for a moment before the title screen is set up
  const headTexture = await Assets.load(
    BASE_URL + "assets/images/chasingdragons-head.png",
  );
  const netTexture = await Assets.load(
    BASE_URL + "assets/images/chasingdragons-net.png",
  );

  // the background pattern, shown in every phase. it is added to the stage first,
  // so it draws behind everything.
  // a TilingSprite repeats one picture over and over to fill its whole size
  const titlePattern = new TilingSprite({
    texture: scaleTexture,
    width: app.screen.width,
    height: app.screen.height,
  });
  titlePattern.alpha = TITLE_PATTERN_ALPHA;
  titlePattern.tileScale.set(TITLE_PATTERN_SCALE);
  app.stage.addChild(titlePattern);

  // the title screen's falling scales get their own layer, added right after the
  // pattern so they draw above it but below everything else
  const titleFallLayer = new Container();
  app.stage.addChild(titleFallLayer);

  // keep the pattern filling the window. the renderer's resize comes after the canvas
  // has its new size, like the score's placeScore below
  app.renderer.on("resize", () => {
    titlePattern.width = app.screen.width;
    titlePattern.height = app.screen.height;
  });

  // spread the points so the whole picture fits along the rope without stretching.
  // these are picture pixels; the rope's scale (below) turns them into screen size.
  // getDragonScale makes the whole rope bigger by DRAGON_THICKNESS_SCALE to thicken it,
  // which would also make it longer. dividing the spacing by the same number
  // moves the points closer together, so the length on screen stays the same
  // there is one fewer gap than there are points, so divide by BODY_POINT_COUNT - 1
  const spacing =
    (texture.width * BODY_LENGTH_IN_PICTURE) /
    (BODY_POINT_COUNT - 1) /
    DRAGON_THICKNESS_SCALE;

  // start every point in a straight line, one spacing apart, with the head at the
  // screen center and the body to its right. points are in rope units, so the head's
  // screen position is divided by the rope's starting scale
  const startScale = getDragonScale(texture);
  const points = [];
  for (let i = 0; i < BODY_POINT_COUNT; i++) {
    points.push(
      new Point(headX / startScale + i * spacing, headY / startScale),
    );
  }

  // how far each point was pushed sideways by the ripple last frame, in rope units
  const rippleOffsets = [];

  // where the head is drawn, in screen pixels. it trails the real head (headX, headY),
  // which the behavior code keeps using. it starts on the real head
  let drawnHeadX = headX;
  let drawnHeadY = headY;

  // the rope bends the picture along our points
  const rope = new MeshRope({ texture, points });
  app.stage.addChild(rope);

  // the head is a separate picture. it is added right after the rope, so it draws
  // above the body and below everything added later (floor, scales, score, net)
  const head = new Sprite(headTexture);
  head.anchor.set(HEAD_ANCHOR_X, HEAD_ANCHOR_Y);

  // the body picture was mirrored, so the head is mirrored once too, by a negative x scale.
  // this sign never changes during play, so the head is never flipped on its own
  const headMirror = -1;
  head.scale.x = headMirror;
  app.stage.addChild(head);

  // shrink the rope evenly so its length is DRAGON_LENGTH_SHARE of the window.
  // the thickness shrinks by the same amount, then DRAGON_THICKNESS_SCALE makes it bolder
  // normalScale is the rope's scale with no squash. it is stored so the squash always
  // starts from it, and the dragon cannot grow a little more with every bump
  let normalScale = getDragonScale(texture);
  rope.scale.set(normalScale);
  WALL_PADDING = getWallPadding(texture, rope);

  // when the window changes size, resize the dragon to match
  window.addEventListener("resize", () => {
    normalScale = getDragonScale(texture);
    rope.scale.set(normalScale);
    WALL_PADDING = getWallPadding(texture, rope);
  });

  // remember where the mouse is, starting in the middle of the screen
  const mouse = { x: app.screen.width / 2, y: app.screen.height / 2 };
  window.addEventListener("pointermove", (event) => {
    mouse.x = event.clientX;
    mouse.y = event.clientY;
  });

  // any movement or press means someone is still playing, so the idle count starts over
  window.addEventListener("pointermove", resetIdle);
  window.addEventListener("pointerdown", resetIdle);

  // the physics world; enableSleeping lets resting bodies stop being calculated
  const engine = Engine.create({ enableSleeping: true });

  // 1 is Matter's default, but we set it on purpose so the pull is easy to find and tune later
  engine.gravity.y = 1;

  // the floor's physics body, its picture, and the height of its surface (where scales
  // come to rest). they are filled in by buildFloor, and built again on every resize
  let floorBody = null;
  const floorShape = new Graphics();
  app.stage.addChild(floorShape);
  let floorTop = 0;

  // every scale, so the ticker can update them all
  const scales = [];

  // makes a floor that never moves, along the bottom of the window.
  // Matter cannot change a rectangle's width, so on a resize the old body is removed
  // and a new one is made at the new size
  function buildFloor() {
    if (floorBody !== null) {
      Composite.remove(engine.world, floorBody);
    }

    // Matter places a rectangle by its center, so the center sits half a thickness above the bottom edge
    const floorWidth = app.screen.width;
    const floorX = app.screen.width / 2;
    const floorY = app.screen.height - FLOOR_THICKNESS / 2;
    floorBody = Bodies.rectangle(
      floorX,
      floorY,
      floorWidth,
      FLOOR_THICKNESS,
      { isStatic: true },
    );
    Composite.add(engine.world, floorBody);

    // wipe the old drawing, draw the floor around (0, 0), then move the picture to the body's center
    floorShape
      .clear()
      .rect(-floorWidth / 2, -FLOOR_THICKNESS / 2, floorWidth, FLOOR_THICKNESS)
      .fill(FLOOR_COLOR);
    floorShape.x = floorBody.position.x;
    floorShape.y = floorBody.position.y;

    floorTop = floorBody.position.y - FLOOR_THICKNESS / 2;

    // scales already made remember the old floor height, so tell them the new one
    for (let i = 0; i < scales.length; i++) {
      scales[i].floorTop = floorTop;
    }
  }
  buildFloor();

  // the renderer says "resize" after the canvas has its new size, so the floor
  // is rebuilt then, not on the window's own (too early) resize event
  app.renderer.on("resize", buildFloor);

  // works out the scale sizes again for the new window, then gives the new
  // sizes to every scale already on screen: the game's and the title screen's
  function resizeScales() {
    scaleDrawSize = getScreenSize() * SCALE_SIZE_SHARE;
    scaleRadius = scaleDrawSize * SCALE_RADIUS_SHARE;

    for (let i = 0; i < scales.length; i++) {
      scales[i].resize();
    }
    for (let i = 0; i < titleScales.length; i++) {
      titleScales[i].sprite.width = scaleDrawSize;
      titleScales[i].sprite.height = scaleDrawSize;
    }
  }
  window.addEventListener("resize", resizeScales);

  // holds every scale's picture. it is added after the dragon and before the net,
  // so scales always draw between the two, however late they are made
  const scaleLayer = new Container();
  app.stage.addChild(scaleLayer);

  // the score tally. added after scaleLayer and before the net,
  // so it draws over the scales and under the net
  const scoreText = new Text({
    text: String(score),
    style: { fontSize: SCORE_SIZE, fill: SCORE_COLOR },
  });

  // (1, 0) is the top right corner of the text, so its x and y mean that corner.
  // a longer number then grows to the left and stays on screen
  scoreText.anchor.set(1, 0);
  app.stage.addChild(scoreText);

  // puts the score in the top right corner of the canvas
  function placeScore() {
    scoreText.x = app.screen.width - SCORE_MARGIN;
    scoreText.y = SCORE_MARGIN;
  }

  placeScore();

  // the renderer says "resize" after the canvas has its new size. the window's own
  // resize event comes too early, because Pixi resizes the canvas a frame later
  app.renderer.on("resize", placeScore);

  // adds to the score and shows the new number
  function addPoints(points) {
    score = score + points;
    scoreText.text = String(score);
  }

  // picks a random body point that is not close to the one used last time
  function pickShedPoint() {
    // list every point that is allowed, then pick one from the list
    const allowed = [];
    for (let i = SHED_FIRST_POINT; i <= SHED_LAST_POINT; i++) {
      const isTooClose =
        lastShedPoint !== -1 && Math.abs(i - lastShedPoint) <= SHED_MIN_SPREAD;

      if (!isTooClose) {
        allowed.push(i);
      }
    }

    return allowed[Math.floor(Math.random() * allowed.length)];
  }

  // returns a random spot on the body, in screen pixels, between this point and the next
  function randomSpotOnBody(index) {
    // the points are measured inside the scaled rope, so convert to screen pixels
    const start = rope.toGlobal(points[index]);
    const end = rope.toGlobal(points[index + 1]);

    // the arrow from this point to the next one, and its length
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.sqrt(dx * dx + dy * dy);

    // go a random share of the way along that arrow
    const along = Math.random();
    let x = start.x + dx * along;
    let y = start.y + dy * along;

    // the rope is as thick as the picture is tall, shrunk or grown by the rope's scale
    const halfThickness = (texture.height * rope.scale.y) / 2;
    const across = (Math.random() * 2 - 1) * halfThickness;

    // swapping dx and dy and making one negative turns the arrow a quarter turn,
    // so it points across the body. dividing by the length makes it length 1
    if (length > 0) {
      x = x + (-dy / length) * across;
      y = y + (dx / length) * across;
    }

    return { x: x, y: y };
  }

  // makes one scale at a random spot on the body, unless there are already enough
  function shedScale() {
    if (scales.length >= MAX_SCALES) {
      return;
    }

    const index = pickShedPoint();
    lastShedPoint = index;

    const spot = randomSpotOnBody(index);

    // the lowest a scale may start: resting on top of the floor, not inside it
    const lowestY = floorTop - scaleRadius;
    const startY = Math.min(spot.y, lowestY);

    const scale = new Scale(
      spot.x,
      startY,
      engine,
      scaleLayer,
      floorTop,
      scaleTexture,
    );

    // flick it off the body. Math.random() * 2 - 1 is between -1 and 1,
    // so the sideways speed can go either way
    const flickX = (Math.random() * 2 - 1) * SHED_FLICK_X;
    const flickUp =
      SHED_FLICK_UP_MIN + Math.random() * (SHED_FLICK_UP - SHED_FLICK_UP_MIN);

    // y grows downward on screen, so an upward speed is negative
    Matter.Body.setVelocity(scale.body, { x: flickX, y: -flickUp });

    scales.push(scale);
  }

  // sheds a scale every so often, but only while the dragon is fleeing
  function updateShedding(deltaSeconds) {
    if (dragonState !== "flee") {
      return;
    }

    shedTimer = shedTimer + deltaSeconds;

    if (shedTimer > nextShedGap) {
      shedScale();
      shedTimer = 0;
      nextShedGap = randomShedGap();
    }
  }

  // takes one scale out of the physics world, the screen, and the array
  function removeScale(index) {
    const scale = scales[index];
    Composite.remove(engine.world, scale.body);
    scale.shape.destroy();
    scales.splice(index, 1);
  }

  // removes every scale that is completely past the left, right, or bottom edge,
  // and every scale that has finished fading on the floor
  function removeLostScales(deltaSeconds) {
    // go from the end to the start, so removing one does not shift the ones still to check
    for (let i = scales.length - 1; i >= 0; i--) {
      const position = scales[i].body.position;

      if (
        position.x < -scaleRadius ||
        position.x > app.screen.width + scaleRadius ||
        position.y > app.screen.height + scaleRadius
      ) {
        removeScale(i);
      } else if (!isPhysicsPaused) {
        // paused scales keep their phase and time, like their position.
        // "else" means a scale that was just removed is not touched again
        const hasFaded = scales[i].updatePhase(deltaSeconds);

        if (hasFaded) {
          removeScale(i);
        }
      }
    }
  }

  // moves the physics forward in steps of a fixed size. screens refresh at different
  // rates, so the frame times are added up and one step is taken per full step of time
  function updatePhysics(deltaMS) {
    unsteppedTime = unsteppedTime + deltaMS;

    while (unsteppedTime >= PHYSICS_STEP_MS - PHYSICS_STEP_TOLERANCE_MS) {
      Engine.update(engine, PHYSICS_STEP_MS);
      unsteppedTime = unsteppedTime - PHYSICS_STEP_MS;
    }
  }

  // TEMPORARY test helper: pressing the D key drops a scale from the top at the mouse's x.
  // remove this once shedding is tuned
  window.addEventListener("keydown", (event) => {
    if (event.key === "d" || event.key === "D") {
      scales.push(
        new Scale(mouse.x, 0, engine, scaleLayer, floorTop, scaleTexture),
      );
    }
  });

  // TEMPORARY test helper: pressing the P key pauses and resumes the physics, so scales
  // can be frozen in the air while the net is lined up. remove this once catching is tuned
  let isPhysicsPaused = false;
  window.addEventListener("keydown", (event) => {
    if (event.key === "p" || event.key === "P") {
      isPhysicsPaused = !isPhysicsPaused;
    }
  });

  // make the net sprite from the picture loaded at the top
  const net = new Sprite(netTexture);

  // anchor is a fraction of the picture (0 to 1), so divide the pixel position by the picture size.
  // now the sprite's x and y mean the tip of the handle.
  // this point is what the net will swing around later
  net.anchor.set(
    NET_PIVOT_X / netTexture.width,
    NET_PIVOT_Y / netTexture.height,
  );

  // shrink the net evenly so its height is NET_SIZE_SHARE of getScreenSize() (keeps its proportions).
  // "let" because it is worked out again when the window resizes
  let netScale = (getScreenSize() * NET_SIZE_SHARE) / netTexture.height;
  net.scale.set(netScale);

  // when the canvas changes size, give the net its new size too.
  // the hoop catch zone is a child of the net, so it grows and shrinks with it.
  // a pop-in that is still running is stopped, or it would finish at the old size
  app.renderer.on("resize", () => {
    netScale = (getScreenSize() * NET_SIZE_SHARE) / netTexture.height;
    gsap.killTweensOf(net.scale);
    net.scale.set(netScale);
  });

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

  // returns where the middle of the hoop is on screen, as a Point.
  // checkCatches uses hoop.toLocal to turn a screen position into a hoop position.
  // toGlobal goes the other way: (0, 0) is the middle of the hoop, and this
  // gives back where that is on screen, however the net is moved or turned
  function hoopOnScreen() {
    return hoop.toGlobal(new Point(0, 0));
  }

  // where the hoop was on the last frame, so its speed can be measured
  let lastHoopX = hoopOnScreen().x;
  let lastHoopY = hoopOnScreen().y;

  // measures how far the hoop moved since the last frame and stores it in hoopSpeed.
  // this counts every kind of movement: following the mouse and swinging
  function updateHoopSpeed(deltaTime) {
    const hoopPoint = hoopOnScreen();

    const dx = hoopPoint.x - lastHoopX;
    const dy = hoopPoint.y - lastHoopY;
    const distanceMoved = Math.sqrt(dx * dx + dy * dy);

    // a long frame lets the hoop move farther, so divide by deltaTime to get
    // the distance for one normal frame. that is the same unit FLEE_SPEED uses
    if (deltaTime > 0) {
      hoopSpeed = distanceMoved / deltaTime;
    }

    lastHoopX = hoopPoint.x;
    lastHoopY = hoopPoint.y;
  }

  // show the catch zone as a thin outline while tuning
  if (DEBUG_HOOP) {
    const hoopOutline = new Graphics()
      .ellipse(0, 0, HOOP_RADIUS_X, HOOP_RADIUS_Y)
      .stroke({ width: 2, color: 0x66ff66 });
    hoop.addChild(hoopOutline);
  }

  // removes every scale that is touching the oval catch zone right now
  function checkCatches() {
    // the scale's radius is in screen pixels, but the oval is in picture pixels.
    // dividing by the net's scale turns the screen size into picture size
    const scaleRadiusInHoopSpace = scaleRadius / net.scale.x;

    // grow the oval by the scale's radius, so touching the edge counts as a catch
    const radiusX = HOOP_RADIUS_X + scaleRadiusInHoopSpace;
    const radiusY = HOOP_RADIUS_Y + scaleRadiusInHoopSpace;

    // go from the last scale to the first, so removing one does not shift the ones still to check
    for (let i = scales.length - 1; i >= 0; i--) {
      // where the scale is as seen from the marker: (0, 0) is the middle of the oval,
      // x runs across the oval and y runs along it, however the net is turned
      const local = hoop.toLocal(scales[i].body.position);

      // the ellipse test: how far out the scale is on each axis, as a share of that axis's radius.
      // squared and added together, 1 means exactly on the edge and less than 1 means inside
      const shareX = local.x / radiusX;
      const shareY = local.y / radiusY;
      const ellipseValue = shareX * shareX + shareY * shareY;

      if (ellipseValue <= 1) {
        // any phase can be caught. score it before removing, because afterwards
        // scales[i] is no longer this scale
        addPoints(scales[i].points);
        catchSound.play();
        removeScale(i);
      }
    }
  }

  // returns how far the head is from the middle of the hoop, in screen pixels
  function netDistance() {
    const hoopPoint = hoopOnScreen();

    const dx = headX - hoopPoint.x;
    const dy = headY - hoopPoint.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  // decides whether the dragon should be wandering or fleeing.
  // deltaSeconds is how long the last frame took
  function updateDragonState(deltaSeconds) {
    stateTime = stateTime + deltaSeconds;

    const distance = netDistance();

    if (distance < panicDistance()) {
      // panic: the net is right on top of the dragon, so no timer is checked
      setDragonState("flee");
    } else if (
      dragonState === "wander" &&
      distance < FLEE_ENTER_DISTANCE &&
      stateTime > WANDER_COOLDOWN
    ) {
      // the net came close, and the dragon has wandered long enough to react again
      setDragonState("flee");
    } else if (
      dragonState === "flee" &&
      distance > FLEE_EXIT_DISTANCE &&
      stateTime > MIN_FLEE_TIME
    ) {
      // the net is far away, and the dragon has fled long enough to calm down
      setDragonState("wander");
    }
  }

  // returns the velocity the dragon would like to have while fleeing, as { x, y }.
  // it points away from the hoop. its length is FLEE_SPEED, or more if the net is fast
  function fleeVelocity() {
    const hoopPoint = hoopOnScreen();

    // the arrow from the hoop to the head: following it moves the head away from the net
    const awayX = headX - hoopPoint.x;
    const awayY = headY - hoopPoint.y;
    const awayLength = Math.sqrt(awayX * awayX + awayY * awayY);

    // dividing an arrow by its own length keeps its direction and makes its length 1.
    // if the hoop is exactly on the head there is no direction, so this stays at zero
    let directionX = 0;
    let directionY = 0;
    if (awayLength > 0) {
      directionX = awayX / awayLength;
      directionY = awayY / awayLength;
    }

    // the dragon always flees a little faster than the hoop is moving,
    // and never slower than FLEE_SPEED
    let fleeSpeed = hoopSpeed * NET_SPEED_MATCH;
    if (fleeSpeed < FLEE_SPEED) {
      fleeSpeed = FLEE_SPEED;
    }

    // stretch the length 1 direction to the flee speed
    return {
      x: directionX * fleeSpeed,
      y: directionY * fleeSpeed,
    };
  }

  // bends the desired velocity away from any wall the head or body is getting close to,
  // long before the head reaches it, so the whole dragon stays in view.
  // the speed stays the same, so the dragon never slows down near a wall
  function steerAwayFromWalls(desired) {
    const speed = Math.sqrt(desired.x * desired.x + desired.y * desired.y);
    if (speed === 0) {
      return desired;
    }

    // the middle and tail points, turned from rope units into screen pixels
    const middle = points[Math.floor(points.length / 2)];
    const tail = points[points.length - 1];

    // add up the pushes from the head, middle and tail. the head matters most,
    // because it leads; the body only nudges, so the dragon turns before its tail goes off screen
    const push = { x: 0, y: 0 };
    addWallPush(push, headX, headY, 1);
    addWallPush(push, middle.x * rope.scale.x, middle.y * rope.scale.y, 0.3);
    addWallPush(push, tail.x * rope.scale.x, tail.y * rope.scale.y, 0.15);

    if (push.x === 0 && push.y === 0) {
      return desired;
    }

    // the desired direction (length 1) plus the push
    const directionX = desired.x / speed + push.x * WALL_PUSH;
    const directionY = desired.y / speed + push.y * WALL_PUSH;
    const length = Math.sqrt(directionX * directionX + directionY * directionY);

    // the push exactly cancelled the desired direction, so there is no direction to use
    if (length === 0) {
      return desired;
    }

    // keep the wander heading in step, so next frame's wander starts from the new direction
    if (dragonState === "wander") {
      wanderAngle = Math.atan2(directionY, directionX);
    }

    // back to length 1, then stretched to the original speed
    return {
      x: (directionX / length) * speed,
      y: (directionY / length) * speed,
    };
  }

  // the last word on where the head is: if it is closer to the middle of the hoop
  // than safeRadius(), it is moved straight out until it is exactly safeRadius() away
  function keepHeadOutOfHoop() {
    const hoopPoint = hoopOnScreen();

    // the arrow from the hoop to the head, and its length
    const awayX = headX - hoopPoint.x;
    const awayY = headY - hoopPoint.y;
    const distance = Math.sqrt(awayX * awayX + awayY * awayY);

    // far enough already, so there is nothing to do
    if (distance >= safeRadius()) {
      return;
    }

    // the direction to push in, with length 1. if the head is exactly on the hoop
    // there is no direction, so push to the right
    let directionX = 1;
    let directionY = 0;
    if (distance > 0) {
      directionX = awayX / distance;
      directionY = awayY / distance;
    }

    // put the head on the safe circle, straight out from the hoop
    headX = hoopPoint.x + directionX * safeRadius();
    headY = hoopPoint.y + directionY * safeRadius();

    // if that went too close to the left or right edge, clamp the head back inside,
    // then move it up or down until it is safeRadius() from the hoop again
    if (headX < WALL_PADDING || headX > window.innerWidth - WALL_PADDING) {
      clampHead();

      // slide toward the half of the window the hoop is not in, where there is more room
      const slide = slideDistance(headX - hoopPoint.x);
      if (hoopPoint.y < window.innerHeight / 2) {
        headY = hoopPoint.y + slide;
      } else {
        headY = hoopPoint.y - slide;
      }
    }

    // the same for the top and bottom edges, sliding left or right
    if (headY < WALL_PADDING || headY > lowestHeadY()) {
      clampHead();

      const slide = slideDistance(headY - hoopPoint.y);
      if (hoopPoint.x < window.innerWidth / 2) {
        headX = hoopPoint.x + slide;
      } else {
        headX = hoopPoint.x - slide;
      }
    }
  }

  // the head is on a wall line (WALL_PADDING inside an edge), and "gap" is how far
  // the hoop is from that line. returns how far along the line the head must be to sit exactly safeRadius()
  // from the hoop. this is the Pythagorean theorem: the gap and the slide are the
  // two short sides of a right triangle, and safeRadius() is the long side
  function slideDistance(gap) {
    const slideSquared = safeRadius() * safeRadius() - gap * gap;

    // the hoop is already more than safeRadius() from the wall line, so no slide is needed
    if (slideSquared <= 0) {
      return 0;
    }
    return Math.sqrt(slideSquared);
  }

  // starts a bump only on the frame the head first touches a wall
  function checkWallBump(deltaSeconds) {
    timeSinceBump = timeSinceBump + deltaSeconds;

    const normal = wallNormal();
    const isTouchingWall = normal.x !== 0 || normal.y !== 0;

    if (isTouchingWall && !wasTouchingWall && timeSinceBump >= BUMP_COOLDOWN) {
      startBump();
    }

    // remember for the next frame
    wasTouchingWall = isTouchingWall;
  }

  // changes the rope's scale without moving the body on screen. the points are measured
  // in rope units, so a new scale would shift them. converting each point to screen
  // pixels with the old scale and back with the new one keeps it where it was drawn
  function setRopeScale(newScale) {
    for (let i = 0; i < points.length; i++) {
      points[i].x = (points[i].x * rope.scale.x) / newScale;
      points[i].y = (points[i].y * rope.scale.y) / newScale;
    }
    rope.scale.set(newScale);
  }

  // the body must follow the real path, so last frame's sway is taken off before the follow step
  function removeRipple(points) {
    for (let i = 0; i < points.length; i++) {
      // nothing is saved yet on the very first frame
      if (rippleOffsets[i] === undefined) {
        continue;
      }
      points[i].x = points[i].x - rippleOffsets[i].x;
      points[i].y = points[i].y - rippleOffsets[i].y;
    }
  }

  // pushes each body point sideways along a sine wave that travels from head to tail.
  // the copies matter, because one point's push must not change the direction used for the next point
  function addRipple(points) {
    // copy where every point is right now, before any of them moves
    const copies = [];
    for (let i = 0; i < points.length; i++) {
      copies.push({ x: points[i].x, y: points[i].y });
    }

    const lastIndex = points.length - 1;

    // how curled the body is: the gap between the head's direction and the tail's direction.
    // a curled body already bends, so a full sway would tighten the tail into a loop
    // that crushes the mesh; a straight body ripples fully
    const headAngle = Math.atan2(
      points[6].y - points[0].y,
      points[6].x - points[0].x,
    );
    const tailAngle = Math.atan2(
      points[lastIndex].y - points[lastIndex - 6].y,
      points[lastIndex].x - points[lastIndex - 6].x,
    );
    const gap = tailAngle - headAngle;
    // take the short way around, so the bend is never more than half a turn
    const bend = Math.abs(Math.atan2(Math.sin(gap), Math.cos(gap)));
    // 1 when straight, falling to 0 at the bend limit
    const rippleShare = Math.max(0, 1 - bend / RIPPLE_BEND_LIMIT);

    for (let i = 1; i <= lastIndex; i++) {
      // the tail has no next point, so it uses itself instead
      const previous = copies[i - 1];
      const next = copies[Math.min(i + 1, lastIndex)];

      // the body's direction here, in screen pixels
      const dx = (next.x - previous.x) * rope.scale.x;
      const dy = (next.y - previous.y) * rope.scale.y;
      const length = Math.sqrt(dx * dx + dy * dy);

      // skip if the neighbors are on top of each other (no direction to use)
      if (length === 0) {
        rippleOffsets[i] = { x: 0, y: 0 };
        continue;
      }

      // a quarter turn of the direction gives the sideways direction
      const sideX = -dy / length;
      const sideY = dx / length;

      // 0 at the head, 1 at the tail, so the head stays still and the tail sways most
      const along = i / lastIndex;

      // the wave moves down the body over time; the push is in screen pixels
      const push =
        Math.sin(
          rippleTime * RIPPLE_SPEED - along * RIPPLE_WAVES * 2 * Math.PI,
        ) *
        RIPPLE_SIZE *
        bodyThickness() *
        along *
        rippleShare;

      // points live in rope units, so turn the push back from screen pixels
      const offsetX = (sideX * push) / rope.scale.x;
      const offsetY = (sideY * push) / rope.scale.y;
      points[i].x = copies[i].x + offsetX;
      points[i].y = copies[i].y + offsetY;

      // remember it, so removeRipple can take it off next frame
      rippleOffsets[i] = { x: offsetX, y: offsetY };
    }
  }

  // puts the head picture on the neck, turns it to face along the body, and sizes it
  function updateHead() {
    // the drawn head is where point 0 sits on screen, so the neck always meets the body
    head.x = drawnHeadX;
    head.y = drawnHeadY;

    // the angle from a point a little way down the body up to the neck.
    // the rope's scale is the same in x and y, so rope units give the same angle as screen pixels
    const back = points[HEAD_ANGLE_POINT];
    const front = points[0];
    const angle = Math.atan2(front.y - back.y, front.x - back.x);
    // the mirrored head faces left at rotation 0, so subtract pi (half a turn)
    // to turn it exactly the way the rope turns. the angle is set fresh every frame
    // and never eased, so a jump of a full turn when atan2 wraps looks the same on screen
    head.rotation = angle - Math.PI + HEAD_ROTATION_OFFSET;

    // the body's thickness on screen right now, squash included. the size is always
    // positive; headMirror only adds the mirror's minus sign to x
    const bodyThickness = Math.abs(texture.height * rope.scale.y);
    const headScale = (bodyThickness * HEAD_SIZE_SHARE) / headTexture.height;
    head.scale.set(headMirror * headScale, headScale);
  }

  // plays the bump sound and the squash. steerAwayFromWalls already turns the head
  // away from the wall, so the bump does not change the direction
  function startBump() {
    timeSinceBump = 0;
    bumpSound.play();

    // start the squash again from nothing: stop one that is still running,
    // go to 0, then up to 1 and back to 0. yoyo plays the tween backwards after it ends,
    // so each half takes half of SQUASH_TIME
    gsap.killTweensOf(squash);
    squash.amount = 0;
    gsap.to(squash, {
      amount: 1,
      duration: SQUASH_TIME / 2,
      ease: "power2.out",
      repeat: 1,
      yoyo: true,
    });
  }

  // TEMPORARY debug helper: four thin circles around the head that show the safe, panic,
  // enter, and exit distances, and a dot on the point the dragon flees from.
  // remove this once the flee behavior is tuned
  const behaviorCircles = new Graphics();
  app.stage.addChild(behaviorCircles);

  function drawBehaviorDebug() {
    // erase last frame's circles, then draw them again at the head's new position
    behaviorCircles.clear();

    // white: the middle of the hoop is never allowed inside this
    behaviorCircles
      .circle(headX, headY, safeRadius())
      .stroke({ width: 1, color: 0xffffff });

    // red: panic
    behaviorCircles
      .circle(headX, headY, panicDistance())
      .stroke({ width: 1, color: 0xff3333 });

    // yellow: the net coming inside this starts a flee
    behaviorCircles
      .circle(headX, headY, FLEE_ENTER_DISTANCE)
      .stroke({ width: 1, color: 0xffdd33 });

    // blue: the net going outside this ends a flee
    behaviorCircles
      .circle(headX, headY, FLEE_EXIT_DISTANCE)
      .stroke({ width: 1, color: 0x3399ff });

    // pink dot: the point the dragon flees from, which is the middle of the hoop
    const hoopPoint = hoopOnScreen();
    behaviorCircles.circle(hoopPoint.x, hoopPoint.y, 5).fill(0xff66cc);
  }

  // build the swing once; every click replays this same timeline.
  // the timeline is handed checkCatches so it can call it during the sweep
  const swing = buildSwingTimeline(net, checkCatches);

  // swings the net, unless it is still swinging or has only just finished.
  // swings only count while playing, so nothing swings on the title screen
  function trySwing() {
    if (gamePhase !== "playing") {
      return;
    }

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

    // delayedCall waits SWISH_DELAY seconds, then calls the function it is given
    gsap.delayedCall(SWISH_DELAY, () => {
      playOneOf(swishSounds);
    });
  }

  // what kind of pointer pressed last: "mouse", "touch" or "pen"
  let lastPointerType = "mouse";

  // a touch has no hover, so the net may be far from the finger when it lands.
  // jump the net to the touch point first, then swing it there
  window.addEventListener("pointerdown", (event) => {
    lastPointerType = event.pointerType;
    if (event.pointerType !== "touch") {
      return;
    }

    mouse.x = event.clientX;
    mouse.y = event.clientY;

    // giving quickTo the same start and end value makes the net jump there at once
    moveNetX(event.clientX, event.clientX);
    moveNetY(event.clientY, event.clientY);

    trySwing();
  });

  // a mouse click swings the net, the same as before.
  // a tap also sends a click afterward, so skip it: the touch already swung on pointerdown
  window.addEventListener("click", () => {
    if (lastPointerType === "touch") {
      return;
    }
    trySwing();
  });

  // the button on the title screen, from index.html
  const beginButton = document.getElementById("begin-button");

  // the small credit line at the bottom of the title screen, from index.html
  const credits = document.getElementById("credits");

  // changes the phase and shows only what belongs to it. it lives inside init
  // because it needs the pictures made here
  function setGamePhase(newPhase) {
    gamePhase = newPhase;

    const isTitle = gamePhase === "title";

    // the pattern is the background in every phase, so it is always shown
    titlePattern.visible = true;

    // the title screen also shows the button and the falling scales
    beginButton.hidden = !isTitle;
    credits.hidden = !isTitle;
    titleFallLayer.visible = isTitle;

    // the falling scales belong to the title screen only, so clear them once it ends
    if (!isTitle) {
      removeAllTitleScales();
    }

    // a fresh game starts with a fresh idle count
    if (gamePhase === "playing") {
      resetIdle();
    }

    // the CSS hides the system cursor only while the body has this class,
    // so on the title screen the normal cursor shows over the button.
    // the net is already on screen in the intro, so the cursor is hidden then too.
    // in the outro the net fades away, so the system cursor comes back
    if (gamePhase === "intro" || gamePhase === "playing") {
      document.body.classList.add("is-playing");
    } else {
      document.body.classList.remove("is-playing");
    }

    // the game's pictures show in the intro, while playing and in the outro
    rope.visible = !isTitle;
    head.visible = !isTitle;
    floorShape.visible = !isTitle;
    scaleLayer.visible = !isTitle;
    scoreText.visible = !isTitle;
    net.visible = !isTitle;
  }

  beginButton.addEventListener("click", (event) => {
    // the button sits on the page, so this click would carry on up to the window's
    // click listener above. clicks are ignored in the intro, but stopPropagation
    // ends the click here, so it can never swing the net
    event.stopPropagation();

    startIntro();
  });

  // begins the intro: sounds, the dragon off screen, the net popping in, and a shake
  function startIntro() {
    setGamePhase("intro");
    playWakeSounds();
    placeDragonOffScreen();
    popInNet();
    shakeScreen();
  }

  // puts the head just off the left or right edge, facing inward, with the body
  // in a straight line behind it, and resets everything the dragon carries between frames
  function placeDragonOffScreen() {
    // Math.random() < 0.5 is true half the time, so each side is picked equally often
    const startsOnLeft = Math.random() < 0.5;

    // one whole head size past the edge, so no part of the head picture shows yet
    const offScreen = WALL_PADDING * 2;

    if (startsOnLeft) {
      introDirection = 1;
      headX = -offScreen;
      wanderAngle = 0; // 0 radians points right, into the window
    } else {
      introDirection = -1;
      headX = window.innerWidth + offScreen;
      wanderAngle = Math.PI; // pi radians points left, into the window
    }

    // a random height between 30% and 60% of the window
    headY = window.innerHeight * (0.3 + Math.random() * 0.3);

    // straight inward at the intro speed, with no up or down
    headVx = introDirection * INTRO_SPEED;
    headVy = 0;

    // stop any squash and put the rope back to its normal size,
    // so the points below are laid out at the right scale
    gsap.killTweensOf(squash);
    squash.amount = 0;
    rope.scale.set(normalScale);

    // every point one spacing behind the last, on the side away from the window.
    // points are in rope units, so the head's screen position is divided by the scale
    for (let i = 0; i < points.length; i++) {
      points[i].x = headX / normalScale - introDirection * i * spacing;
      points[i].y = headY / normalScale;
    }

    // the drawn head starts on the real head, and no old ripple is left to take off
    drawnHeadX = headX;
    drawnHeadY = headY;
    rippleOffsets.length = 0;

    // a fresh, calm dragon
    dragonState = "wander";
    stateTime = 0;
    shedTimer = 0;
  }

  // grows the net from nothing to its normal size. back.out goes a little past
  // the normal size and settles back, so the net looks like it pops into place
  function popInNet() {
    // the outro faded the net out, so stop that fade and make it solid again.
    // only "alpha" is stopped, so the swing's rotation tweens are left alone
    gsap.killTweensOf(net, "alpha");
    net.alpha = 1;

    gsap.killTweensOf(net.scale);
    gsap.fromTo(
      net.scale,
      { x: 0, y: 0 },
      { x: netScale, y: netScale, duration: NET_POP_SECONDS, ease: "back.out" },
    );
  }

  // moves the whole stage right, left, right, then back to the middle,
  // as if the dragon's arrival shook the screen
  function shakeScreen() {
    // some players turn on "reduce motion" in their system settings, because
    // shaking can make them feel sick, so they get no shake
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (prefersReducedMotion) {
      return;
    }

    // four equal steps that together last SHAKE_SECONDS
    const step = SHAKE_SECONDS / 4;

    gsap.killTweensOf(app.stage);
    const shake = gsap.timeline({
      // make sure the stage ends exactly where it belongs
      onComplete: () => {
        app.stage.x = 0;
      },
    });
    shake.to(app.stage, { x: SHAKE_PIXELS, duration: step });
    shake.to(app.stage, { x: -SHAKE_PIXELS, duration: step });
    shake.to(app.stage, { x: SHAKE_PIXELS, duration: step });
    shake.to(app.stage, { x: 0, duration: step });
  }

  // true once the head has swum INTRO_END_SHARE of the window width in from its side
  function hasIntroFinished() {
    const endDistance = window.innerWidth * INTRO_END_SHARE;

    if (introDirection === 1) {
      return headX >= endDistance;
    }
    return headX <= window.innerWidth - endDistance;
  }

  // adds this frame's time to the idle count, and starts the outro once it is too long
  function updateIdle(deltaSeconds) {
    idleSeconds = idleSeconds + deltaSeconds;

    if (idleSeconds >= IDLE_RESET_SECONDS) {
      startOutro();
    }
  }

  // begins the outro: a sound, a clean slate for the next player, the net fading,
  // and a side picked for the dragon to leave by
  function startOutro() {
    setGamePhase("outro");
    resetSound.play();

    removeAllScales();
    score = 0;
    scoreText.text = String(score);

    // the same starting values the shedding had when the page opened
    shedTimer = 0;
    nextShedGap = randomShedGap();
    lastShedPoint = -1;

    gsap.to(net, { alpha: 0, duration: NET_FADE_SECONDS });

    // leave by the nearer side, so the dragon is gone sooner
    if (headX < window.innerWidth / 2) {
      outroDirection = -1;
    } else {
      outroDirection = 1;
    }
  }

  // removes every scale, used when the game resets
  function removeAllScales() {
    // from the end, so removing one does not shift the ones still to remove
    for (let i = scales.length - 1; i >= 0; i--) {
      removeScale(i);
    }
  }

  // steers the head toward the chosen side. moveHead turns it in a curve, and
  // false lets it leave the window, which clampHead would normally stop
  function moveHeadOutward(deltaTime) {
    const desired = { x: outroDirection * OUTRO_SPEED, y: 0 };
    moveHead(desired, deltaTime, false);
  }

  // true when every body point is out of the window by at least two body thicknesses,
  // so no part of the body or head can still be seen
  function isDragonOffScreen() {
    const margin = bodyThickness() * 2;

    for (let i = 0; i < points.length; i++) {
      // points are in rope units, so turn them into screen pixels
      const x = points[i].x * rope.scale.x;
      const y = points[i].y * rope.scale.y;

      const isInside =
        x > -margin &&
        x < app.screen.width + margin &&
        y > -margin &&
        y < app.screen.height + margin;

      if (isInside) {
        return false;
      }
    }
    return true;
  }

  // the dragon is gone: the music stops and the title screen comes back
  function finishOutro() {
    ambientSound.stop();
    setGamePhase("title");
  }

  // Pixi hands the ticker to this function. ticker.deltaTime is 1 on a normal 60 fps frame,
  // and bigger when a frame took longer
  app.ticker.add((ticker) => {
    // ticker.deltaMS is how long the last frame took in milliseconds,
    // so divide by 1000 to get seconds for the state timers
    const deltaSeconds = ticker.deltaMS / 1000;

    // measure the hoop first, so the flee below can use its speed.
    // it runs in every phase, so the last hoop position stays fresh and the
    // first playing frame does not see one huge jump as a fast net
    updateHoopSpeed(ticker.deltaTime);

    // the background drifts in every phase. only y changes, so it moves straight down
    titlePattern.tilePosition.y =
      titlePattern.tilePosition.y + TITLE_PATTERN_SPEED * ticker.deltaTime;

    // on the title screen only the scales fall; return skips the rest of the game
    if (gamePhase === "title") {
      updateTitleScales(deltaSeconds, ticker.deltaTime);
      return;
    }

    // keep the ripple clock running
    rippleTime = rippleTime + deltaSeconds;

    // before the movement below, so a frame that starts the outro already moves like one
    if (gamePhase === "playing") {
      updateIdle(deltaSeconds);
    }

    if (gamePhase === "intro") {
      // the head swims straight in. no steering, no walls, no net, so nothing
      // can stop it from coming in from off screen
      headX = headX + headVx * ticker.deltaTime;

      if (hasIntroFinished()) {
        setGamePhase("playing");
      }
    } else if (gamePhase === "outro") {
      // no states, walls, net or bumps, so nothing can stop it from leaving
      moveHeadOutward(ticker.deltaTime);
    } else {
      updateDragonState(deltaSeconds);

      // decide where the dragon wants to go, then steer the head that way
      let desired;
      if (dragonState === "flee") {
        desired = steerAwayFromWalls(fleeVelocity());
      } else {
        desired = steerAwayFromWalls(wanderVelocity());
      }
      moveHead(desired, ticker.deltaTime, true);

      // after the head has moved, so nothing later in the frame can undo it
      keepHeadOutOfHoop();

      // after the head has its final place for this frame
      checkWallBump(deltaSeconds);
    }

    if (DEBUG_BEHAVIOR) {
      drawBehaviorDebug();
    }

    // the squash always starts from the stored normal values, never from last frame's.
    // thicker means a bigger rope scale, the same way DRAGON_THICKNESS_SCALE works
    setRopeScale(normalScale * (1 + SQUASH_FATTEN * squash.amount));
    const squashedSpacing = spacing * (1 - SQUASH_SHORTEN * squash.amount);

    // the drawn head closes a share of the gap to the real head, never more than all of it
    let headShare = BODY_HEAD_EASE * ticker.deltaTime;
    if (headShare > 1) {
      headShare = 1;
    }
    drawnHeadX = drawnHeadX + (headX - drawnHeadX) * headShare;
    drawnHeadY = drawnHeadY + (headY - drawnHeadY) * headShare;

    // the points live inside the scaled rope, so convert the drawn head from screen pixels into rope units
    points[0].x = drawnHeadX / rope.scale.x;
    points[0].y = drawnHeadY / rope.scale.y;
    removeRipple(points);
    pullBodyBehindHead(points, squashedSpacing);

    // after the follow step, so it rounds off the corners that step just made
    smoothBodyPoints(points);

    // last, so the sway is only drawn and never changes the path the body follows
    addRipple(points);

    // after the body and its scale are final for this frame, so the head sits on the neck
    updateHead();

    // after the body is final for this frame, so the check sees where it is drawn
    if (gamePhase === "outro" && isDragonOffScreen()) {
      finishOutro();
    }

    // after the body has moved, so a new scale starts where the dragon is drawn now.
    // only while playing, so no scales fall from the body while it is still off screen
    if (gamePhase === "playing") {
      updateShedding(deltaSeconds);
    }

    // skipped while paused, so every body stays frozen where it is
    if (!isPhysicsPaused) {
      updatePhysics(ticker.deltaMS);
    }

    // then make every picture match its body
    for (let i = 0; i < scales.length; i++) {
      scales[i].update();
    }

    removeLostScales(deltaSeconds);
  });

  // drops new title scales when it is time, moves every one down, and removes
  // the ones that have fallen out of the window
  function updateTitleScales(deltaSeconds, deltaTime) {
    titleFallTimer = titleFallTimer + deltaSeconds;
    if (titleFallTimer >= nextTitleFallGap) {
      dropTitleScale();
      titleFallTimer = 0;
      nextTitleFallGap = randomTitleFallGap();
    }

    // count down from the end, so removing one does not skip the next
    for (let i = titleScales.length - 1; i >= 0; i--) {
      const fallingScale = titleScales[i];
      fallingScale.sprite.y =
        fallingScale.sprite.y + fallingScale.speed * deltaTime;
      fallingScale.sprite.rotation =
        fallingScale.sprite.rotation + fallingScale.spin * deltaTime;

      // the sprite's middle is its anchor, so add half its size to be fully out of sight
      if (fallingScale.sprite.y > app.screen.height + scaleDrawSize / 2) {
        fallingScale.sprite.destroy();
        titleScales.splice(i, 1);
      }
    }
  }

  // makes one scale just above the top edge, at a random x, with its own speed and spin
  function dropTitleScale() {
    const sprite = new Sprite(scaleTexture);
    sprite.anchor.set(0.5);
    sprite.width = scaleDrawSize;
    sprite.height = scaleDrawSize;
    sprite.x = Math.random() * app.screen.width;
    // half its size above the top, so it slides in instead of popping in
    sprite.y = -scaleDrawSize / 2;
    titleFallLayer.addChild(sprite);

    const speed =
      TITLE_FALL_MIN_SPEED +
      Math.random() * (TITLE_FALL_MAX_SPEED - TITLE_FALL_MIN_SPEED);
    // a random number from -1 to 1, so some spin one way and some the other
    const spin = (Math.random() * 2 - 1) * TITLE_FALL_MAX_SPIN;

    titleScales.push({ sprite: sprite, speed: speed, spin: spin });
  }

  // removes every falling title scale, used when the title screen ends
  function removeAllTitleScales() {
    for (let i = 0; i < titleScales.length; i++) {
      titleScales[i].sprite.destroy();
    }
    // setting length to 0 empties the array; it is const, so it cannot be replaced
    titleScales.length = 0;
  }

  // last, once every picture has loaded and every click listener is ready,
  // so the button cannot be pressed before the game can respond
  setGamePhase("title");
}

// returns a random wait between TITLE_FALL_MIN_GAP and TITLE_FALL_MAX_GAP, in seconds
function randomTitleFallGap() {
  return (
    TITLE_FALL_MIN_GAP +
    Math.random() * (TITLE_FALL_MAX_GAP - TITLE_FALL_MIN_GAP)
  );
}

// returns a random wait between SHED_MIN_TIME and SHED_MAX_TIME, in seconds
function randomShedGap() {
  return SHED_MIN_TIME + Math.random() * (SHED_MAX_TIME - SHED_MIN_TIME);
}

// plays one sound, picked at random from the array
function playOneOf(sounds) {
  // Math.random() is 0 up to (not including) 1, so this is a whole number from 0 to length - 1
  const index = Math.floor(Math.random() * sounds.length);
  sounds[index].play();
}

// sets the idle count back to 0, because the player just did something
function resetIdle() {
  idleSeconds = 0;
}

// plays the wake sound at the start of every intro. the ambient loop starts if it
// is not already playing: the first time, and again after an outro has stopped it
function playWakeSounds() {
  wakeSound.play();

  // playing() is true while the loop is running, so a second copy never starts on top
  if (!ambientSound.playing()) {
    ambientSound.play();
  }
}

// builds the whole net swing as one timeline: four rotation tweens that play one after another.
// it starts paused, so nothing moves until a click plays it
function buildSwingTimeline(net, checkCatches) {
  const timeline = gsap.timeline({
    paused: true,

    // runs on every frame the timeline is playing, and not at all while it is at rest
    onUpdate: () => {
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

// the size that the dragon, net and scales are measured against, in pixels.
// it is the window width, but never more than a 16:9 screen as tall as the window,
// so on a very wide, short window things do not grow too big for the height
function getScreenSize() {
  return Math.min(window.innerWidth, (window.innerHeight * 16) / 9);
}

// how much to shrink the picture so its length matches the target length on screen
function getDragonScale(texture) {
  const targetLength = getScreenSize() * DRAGON_LENGTH_SHARE;
  const lengthScale = targetLength / texture.width;

  // the rope's scale changes its length and its thickness together, so multiplying here
  // makes both bigger. the spacing between the points is divided by the same number
  // (see init), which cancels the extra length and leaves only the extra thickness
  return lengthScale * DRAGON_THICKNESS_SCALE;
}

// returns half the head's size on screen, in pixels. the head is bigger than the body,
// so this keeps the whole head picture inside the window. the body is as thick as
// the picture is tall, shrunk or grown by the rope's scale, and the head is
// HEAD_SIZE_SHARE times that
function getWallPadding(texture, rope) {
  const bodyThickness = texture.height * rope.scale.y;
  return (bodyThickness * HEAD_SIZE_SHARE) / 2;
}

// returns the body's thickness on screen, in pixels.
// WALL_PADDING is half the head's size, and the head is HEAD_SIZE_SHARE times the body's thickness
function bodyThickness() {
  return (WALL_PADDING * 2) / HEAD_SIZE_SHARE;
}

// the head is never allowed closer to the middle of the hoop than this, in pixels.
// WALL_PADDING * 2 is one head width, so it grows and shrinks with the head
function safeRadius() {
  return WALL_PADDING * 2 * SAFE_HEAD_WIDTHS;
}

// closer than this, in pixels, the dragon flees at once and ignores the flee timers.
// it is a bit bigger than safeRadius(), so the dragon is already fleeing when it matters
function panicDistance() {
  return safeRadius() * 1.3;
}

// the lowest the head may go, in pixels. the floor covers the bottom FLOOR_THICKNESS
// pixels, so the head stops WALL_PADDING above the floor's top instead of the window's bottom
function lowestHeadY() {
  return window.innerHeight - FLOOR_THICKNESS - WALL_PADDING;
}

// returns how hard a wall pushes a point that is "distance" pixels from it:
// 0 at lookDistance or farther, growing to 1 at the wall (and past it)
function wallPushStrength(distance) {
  const lookDistance = bodyThickness() * WALL_LOOK_SHARE;
  if (distance >= lookDistance) {
    return 0;
  }
  if (distance <= 0) {
    return 1;
  }
  return (lookDistance - distance) / lookDistance;
}

// adds one point's push away from all four walls to "push", scaled by weight.
// x and y are the point's position in screen pixels
function addWallPush(push, x, y, weight) {
  // left wall pushes right, right wall pushes left
  push.x = push.x + wallPushStrength(x - WALL_PADDING) * weight;
  push.x =
    push.x - wallPushStrength(window.innerWidth - WALL_PADDING - x) * weight;

  // top wall pushes down, floor pushes up
  push.y = push.y + wallPushStrength(y - WALL_PADDING) * weight;
  push.y = push.y - wallPushStrength(lowestHeadY() - y) * weight;
}

// keeps the head at least WALL_PADDING inside every edge of the window
function clampHead() {
  if (headX < WALL_PADDING) {
    headX = WALL_PADDING;
  }
  if (headX > window.innerWidth - WALL_PADDING) {
    headX = window.innerWidth - WALL_PADDING;
  }
  if (headY < WALL_PADDING) {
    headY = WALL_PADDING;
  }
  if (headY > lowestHeadY()) {
    headY = lowestHeadY();
  }
}

// returns { x, y } pointing away from any wall the head is touching:
// 1, -1 or 0 on each axis
function wallNormal() {
  const normal = { x: 0, y: 0 };

  if (headX <= WALL_PADDING) {
    normal.x = 1;
  } else if (headX >= window.innerWidth - WALL_PADDING) {
    normal.x = -1;
  }

  if (headY <= WALL_PADDING) {
    normal.y = 1;
  } else if (headY >= lowestHeadY()) {
    normal.y = -1;
  }

  return normal;
}

// switches the dragon to a new state. does nothing if it is already in that state,
// so it is safe to call every frame
function setDragonState(newState) {
  if (newState === dragonState) {
    return;
  }

  // going from flee back to wander: point the wander heading the way the head
  // is already moving, so the wander picks up where the flee left off.
  // atan2 turns an x and y speed into an angle
  if (dragonState === "flee" && newState === "wander") {
    wanderAngle = Math.atan2(headVy, headVx);
  }

  dragonState = newState;
  stateTime = 0;
  console.log("dragon state:", newState);
}

// returns the velocity the dragon would like to have right now, as { x, y }.
// it always has the length WANDER_SPEED; only its direction changes
function wanderVelocity() {
  // drift the heading by a small random amount. steerAwayFromWalls handles the edges.
  // Math.random() is 0 to 1, so this gives -WANDER_TURN to +WANDER_TURN
  const randomTurn = (Math.random() * 2 - 1) * WANDER_TURN;
  wanderAngle = wanderAngle + randomTurn;

  // turn the angle into an x and y speed
  return {
    x: Math.cos(wanderAngle) * WANDER_SPEED,
    y: Math.sin(wanderAngle) * WANDER_SPEED,
  };
}

// steers the head toward the desired velocity, then moves it.
// deltaTime is 1 on a normal frame, so multiplying by it keeps the speed
// the same on fast and slow screens. keepInside is false only in the outro,
// where the head has to leave the window
function moveHead(desired, deltaTime, keepInside) {
  // wandering changes speed gently, fleeing changes it quickly
  let ease = STEER_EASE;
  if (dragonState === "flee") {
    ease = FLEE_EASE;
  }

  // a long frame closes more of the gap, but never more than all of it.
  // without this limit a very slow frame would overshoot the desired velocity
  let share = ease * deltaTime;
  if (share > 1) {
    share = 1;
  }

  // the head's current speed and heading, worked out from its velocity
  const currentSpeed = Math.sqrt(headVx * headVx + headVy * headVy);
  let heading = Math.atan2(headVy, headVx);

  // the speed and heading the dragon would like to have
  const wantedSpeed = Math.sqrt(desired.x * desired.x + desired.y * desired.y);
  const wantedHeading = Math.atan2(desired.y, desired.x);

  if (currentSpeed < 0.01) {
    // the head is almost still, so its own heading means nothing: use the wanted one
    heading = wantedHeading;
  } else {
    // moving "speed" pixels around a circle of radius r turns by speed / r radians,
    // so fast and slow turns follow the same circle, never tighter than the body can bend
    let maxTurn = currentSpeed / (bodyThickness() * TURN_RADIUS_SHARE);
    maxTurn = maxTurn * deltaTime;

    // the short way around, between -PI and PI.
    // a plain subtraction can give the long way around (for example 350 degrees
    // instead of -10). taking the sin and cos of the gap and feeding them back
    // into atan2 always gives the short way
    const gap = wantedHeading - heading;
    let turn = Math.atan2(Math.sin(gap), Math.cos(gap));

    // only turn a little each frame, so the head curves instead of snapping
    if (turn > maxTurn) {
      turn = maxTurn;
    }
    if (turn < -maxTurn) {
      turn = -maxTurn;
    }

    heading = heading + turn;
  }

  // close a share of the gap between the current speed and the wanted one
  const newSpeed = currentSpeed + (wantedSpeed - currentSpeed) * share;

  // turn the new heading and speed back into an x and y velocity
  headVx = Math.cos(heading) * newSpeed;
  headVy = Math.sin(heading) * newSpeed;

  // move the head by its velocity
  headX = headX + headVx * deltaTime;
  headY = headY + headVy * deltaTime;

  // last guard: never let the head leave the window, unless it is meant to
  if (keepInside) {
    clampHead();
  }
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

// rounds off the bends: each middle point moves part of the way toward the middle
// of its two neighbors. the head (first) and tail (last) are not touched.
// every new position is worked out from a copy of the old positions, so the order
// the points are visited in does not matter
function smoothBodyPoints(points) {
  // copy where every point is right now, before any of them moves
  const oldPositions = [];
  for (let i = 0; i < points.length; i++) {
    oldPositions.push({ x: points[i].x, y: points[i].y });
  }

  for (let i = 1; i < points.length - 1; i++) {
    const before = oldPositions[i - 1];
    const after = oldPositions[i + 1];
    const current = oldPositions[i];

    // the spot halfway between the two neighbors, as they were before this frame's smoothing
    const averageX = (before.x + after.x) / 2;
    const averageY = (before.y + after.y) / 2;

    // move BODY_SMOOTHING of the way there. 0 stays put, 1 lands on the average
    points[i].x = current.x + (averageX - current.x) * BODY_SMOOTHING;
    points[i].y = current.y + (averageY - current.y) * BODY_SMOOTHING;
  }
}

init();
