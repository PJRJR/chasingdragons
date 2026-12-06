import './style.css';
import { Application, VERSION } from 'pixi.js';
import gsap from 'gsap';
import Matter from 'matter-js';
import { Howl } from 'howler';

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
}

init();
