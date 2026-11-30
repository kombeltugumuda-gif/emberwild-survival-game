// Emberwild entry point: canvas setup, fixed-timestep loop, screen flow,
// and ?shot= staging (stage the scene, render one frame, flag __shotReady).
import { CFG } from './config.js';
import { createWorld, stepWorld } from './world.js';
import { renderWorld } from './render.js';
import { stageShot } from './shots.js';
import { Input } from './input.js';
import { audio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = CFG.VIEW_W;
canvas.height = CFG.VIEW_H;

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || 7) || 7;

const input = new Input(canvas);

function fitCanvas() {
  const scale = Math.min(window.innerWidth / CFG.VIEW_W, window.innerHeight / CFG.VIEW_H);
  canvas.style.width = `${Math.floor(CFG.VIEW_W * scale)}px`;
  canvas.style.height = `${Math.floor(CFG.VIEW_H * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// Audio starts only after a real user gesture.
window.addEventListener('keydown', () => audio.unlock(), { once: true });
canvas.addEventListener('mousedown', () => audio.unlock(), { once: true });

// ---- ?shot= staging: render one staged frame, then stop. ----
const shotName = params.get('shot');
if (shotName) {
  const world = createWorld(seed);
  try {
    const result = stageShot(shotName, world);
    window.__shotResult = result;
    renderWorld(ctx, world);
  } catch (err) {
    window.__shotError = String(err && err.stack ? err.stack : err);
  }
  window.__shotReady = true;
} else {
  startGame(seed);
}

function startGame(gameSeed) {
  let world = createWorld(gameSeed);

  function camera() {
    const p = world.player;
    return {
      x: Math.max(0, Math.min(CFG.WORLD_W - CFG.VIEW_W, p.x - CFG.VIEW_W / 2)),
      y: Math.max(0, Math.min(CFG.WORLD_H - CFG.VIEW_H, p.y - CFG.VIEW_H / 2)),
    };
  }

  function buildInput() {
    const move = input.moveVector();
    const cam = camera();
    return {
      mx: move.x,
      my: move.y,
      swing: input.pressed('Space') || input.consumeClick(),
      gather: input.pressed('KeyE'),
      build: input.pressed('Digit1')
        ? 'fire'
        : input.pressed('Digit2')
          ? 'spikes'
          : input.pressed('Digit4')
            ? 'shelter'
            : null,
      eat: input.pressed('Digit3'),
      faceX: cam.x + input.mouseX,
      faceY: cam.y + input.mouseY,
    };
  }

  function handleScreens() {
    if (input.pressed('KeyM')) audio.toggleMute();
    if (world.screen === 'title') {
      if (input.pressed('Space') || input.pressed('Enter') || input.consumeClick()) {
        audio.unlock();
        world.screen = 'play';
      }
      return;
    }
    if (world.screen === 'play') {
      if (input.pressed('KeyP') || input.pressed('Escape')) world.screen = 'pause';
      return;
    }
    if (world.screen === 'pause') {
      if (input.pressed('KeyP') || input.pressed('Escape')) world.screen = 'play';
      return;
    }
    if (world.screen === 'over' || world.screen === 'win') {
      if (input.pressed('KeyR')) {
        world = createWorld(gameSeed);
        world.screen = 'play';
      }
    }
  }

  const STEP = 1 / 60;
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;
    handleScreens();
    if (world.screen === 'play') {
      acc += dt;
      let steps = 0;
      while (acc >= STEP && steps < 5) {
        stepWorld(world, STEP, buildInput(), audio);
        acc -= STEP;
        steps += 1;
        if (world.screen !== 'play') {
          acc = 0;
          break;
        }
      }
      if (steps === 5) acc = 0;
    }
    renderWorld(ctx, world);
    input.endFrame();
  }
  requestAnimationFrame(frame);
}
