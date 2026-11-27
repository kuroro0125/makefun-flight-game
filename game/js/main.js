// main.js — bootstrap for SKYWARD RINGS.
// Wires the canvas, HUD and overlay into the game and starts the loop.

import { SkywardRings } from './game.js';

const canvas = document.getElementById('game-canvas');
const hudRoot = document.getElementById('hud');
const overlayRoot = document.getElementById('overlay');

const game = new SkywardRings(canvas, hudRoot, overlayRoot);
game.start();

// Touch controls: on-screen buttons for pitch/turn/throttle on mobile.
const touch = document.getElementById('touch-controls');
if ('ontouchstart' in window) {
  touch.classList.add('visible');
  const bind = (id, key) => {
    const el = document.getElementById(id);
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      game.keys[key] = true;
      game.sounds.ensure();
      game.startFromTitle();
    });
    el.addEventListener('pointerup', () => { game.keys[key] = false; });
    el.addEventListener('pointerleave', () => { game.keys[key] = false; });
  };
  bind('t-up', 'arrowup');
  bind('t-down', 'arrowdown');
  bind('t-left', 'arrowleft');
  bind('t-right', 'arrowright');
  const thr = document.getElementById('t-thr');
  thr.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    game.keys.shift = true;
    game.sounds.ensure();
  });
  thr.addEventListener('pointerup', () => { game.keys.shift = false; });
  thr.addEventListener('pointerleave', () => { game.keys.shift = false; });
  document.getElementById('t-view').addEventListener('click', () => game.toggleView());
}
