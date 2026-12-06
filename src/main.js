import './style.css';
import { Application, Assets, MeshRope, Point, VERSION } from 'pixi.js';
import gsap from 'gsap';
import Matter from 'matter-js';
import { Howl } from 'howler';

// how many joints the bendable body has
const POINT_COUNT = 20;

// how much of the remaining distance the head covers each frame (0 to 1)
const HEAD_EASE = 0.1;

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

  // spread the points so the whole picture fits along the rope without stretching
  const spacing = texture.width / POINT_COUNT;

  // start every point in a straight line, one spacing apart
  const points = [];
  for (let i = 0; i < POINT_COUNT; i++) {
    points.push(new Point(i * spacing, 0));
  }

  // the rope bends the picture along our points
  const rope = new MeshRope({ texture, points });
  app.stage.addChild(rope);

  // remember where the mouse is, starting in the middle of the screen
  const mouse = { x: app.screen.width / 2, y: app.screen.height / 2 };
  window.addEventListener('pointermove', (event) => {
    mouse.x = event.clientX;
    mouse.y = event.clientY;
  });

  app.ticker.add(() => {
    moveHeadTowardMouse(points[0], mouse);
    pullBodyBehindHead(points, spacing);
  });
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
