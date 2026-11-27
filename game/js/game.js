// game.js — SKYWARD RINGS: game states, input, scoring and the loop.
//
// States: title → flying → (ring pass / miss) → landed / crashed /
// out-of-fuel → mission complete → title again. Fixed timestep (1/60 s)
// so the physics never depends on the frame rate.
// Fuel turns throttle into a decision: rings refund fuel, so a greedy
// pilot who flies flat-out between rings can still make it; a pilot who
// never slows down runs dry. Landing a mission with fuel left pays a bonus.

import { Terrain } from './terrain.js';
import { makeAircraft, stepAircraft, flightReadout } from './flight.js';
import { MISSIONS, missionById, checkRingCrossing, landingCheck } from './course.js';
import { drawWorld, drawCockpitPanel } from './render.js';
import { buildHud, updateHud, showMessage } from './hud.js';
import { SoundKit } from './audio.js';

const STEP = 1 / 60;
const FUEL_DRAIN_BASE = 0.55; // per second at cruise
const FUEL_DRAIN_FULL = 1.5; // per second at full throttle
const RING_SCORE = 100;
const RING_FUEL = 12;
const LANDING_BONUS = 500;

// Deterministic preview scenes for screenshots: ?scene=cover|rings|runway|cockpit
const SCENES = {
  cover: { mission: 'ring-run', progress: 0.08, view: 'chase', shiftX: -48 },
  rings: { mission: 'ring-run', progress: 0.45, view: 'chase' },
  runway: { mission: 'sunset-landing', progress: 0, view: 'chase', approach: true },
  cockpit: { mission: 'ring-run', progress: 0.3, view: 'cockpit' },
};

export class SkywardRings {
  constructor(canvas, hudRoot, overlayRoot) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.hudEls = buildHud(hudRoot);
    this.overlayRoot = overlayRoot;
    this.sounds = new SoundKit();
    this.keys = {};
    this.mouse = { down: false, x: 0, y: 0 };
    this.view = 'chase';
    this.state = 'title';
    this.time = 0;
    this.accumulator = 0;
    this.lastTs = 0;
    this.score = 0;
    this.fuel = 100;
    this.throttle = 0.55;
    this.ringsPassed = 0;
    this.missionTime = 0;
    this.bank = 0;
    this.flash = 0;
    this.particles = [];
    this.lowFuelWarned = false;
    this.sceneMode = null;
    this.mission = MISSIONS[0];
    this.terrain = new Terrain(this.mission.seed);
    this.plane = makeAircraft(0, 150, 0, 0);
    this.course = { rings: [], runway: null };
    this.clouds = this._makeClouds(this.mission.seed);
    this._bindInput();
    this._showTitle();
  }

  _makeClouds(seed) {
    const clouds = [];
    let s = seed * 7919 + 13;
    const rnd = () => {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      return s / 0x7fffffff;
    };
    for (let i = 0; i < 26; i++) {
      clouds.push({
        x: (rnd() - 0.5) * 6000,
        y: 260 + rnd() * 160,
        z: 400 + rnd() * 6000,
      });
    }
    return clouds;
  }

  loadMission(id, progress = 0) {
    this.mission = missionById(id);
    this.terrain = new Terrain(this.mission.seed);
    this.course = this.mission.build(this.terrain);
    this.clouds = this._makeClouds(this.mission.seed);
    const sp = this.mission.spawn;
    // Spawn altitude clears the highest ground on the course, with margin.
    const peak = this.terrain.maxHeight(-400, 0, 400, 4200);
    const spawnY = Math.max(sp.y, peak + 45);
    this.plane = makeAircraft(sp.x, spawnY, sp.z, sp.heading);
    this.score = 0;
    this.fuel = 100;
    this.throttle = 0.55;
    this.ringsPassed = 0;
    this.missionTime = 0;
    this.particles = [];
    this.lowFuelWarned = false;
    if (progress > 0) {
      // Fast-forward the flight so a preview scene starts mid-course.
      const targetZ = 420 * (this.course.rings.length * progress);
      const steps = Math.ceil((targetZ - sp.z) / (this.plane.speed * STEP));
      for (let i = 0; i < steps; i++) {
        const prev = { ...this.plane };
        stepAircraft(this.plane, { turn: 0, pitchInput: 0, throttle: 0 }, STEP);
        for (const ring of this.course.rings) {
          if (checkRingCrossing(prev, this.plane, ring)) this.ringsPassed++;
        }
      }
      // Give the preview a sane altitude above the local terrain.
      const ground = this.terrain.height(this.plane.x, this.plane.z);
      if (this.plane.y < ground + 60) this.plane.y = ground + 60;
    }
  }

  // ---- input -------------------------------------------------------------
  _bindInput() {
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      this.keys[e.key.toLowerCase()] = true;
      this.sounds.ensure();
      if (e.key.toLowerCase() === 'c') this.toggleView();
      if (e.key.toLowerCase() === 'p') this.togglePause();
      if (e.key.toLowerCase() === 'm') this.sounds.toggleMute();
      if (e.key.toLowerCase() === 'r') this.restart();
      if (e.key === 'Enter' || e.key === ' ') this.startFromTitle();
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.key.toLowerCase()] = false;
    });
    this.canvas.addEventListener('pointerdown', (e) => {
      this.mouse.down = true;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.sounds.ensure();
      this.startFromTitle();
    });
    window.addEventListener('pointerup', () => {
      this.mouse.down = false;
    });
    window.addEventListener('pointermove', (e) => {
      if (this.mouse.down) {
        this.mouse.x = e.clientX;
        this.mouse.y = e.clientY;
      }
    });
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.throttle = Math.max(0, Math.min(1, this.throttle - Math.sign(e.deltaY) * 0.08));
    }, { passive: false });
  }

  _readControls() {
    const k = this.keys;
    let turn = 0;
    let pitchInput = 0;
    if (k.arrowleft || k.a) turn -= 1;
    if (k.arrowright || k.d) turn += 1;
    if (k.arrowup || k.w) pitchInput += 1;
    if (k.arrowdown || k.s) pitchInput -= 1;
    // Mouse steering: drag from centre steers toward the pointer.
    if (this.mouse.down) {
      const rect = this.canvas.getBoundingClientRect();
      const nx = (this.mouse.x - rect.left) / rect.width - 0.5;
      const ny = (this.mouse.y - rect.top) / rect.height - 0.5;
      turn += Math.max(-1, Math.min(1, nx * 2.4));
      pitchInput += Math.max(-1, Math.min(1, -ny * 2.4));
    }
    // Throttle keys: W/S double as throttle when no pitch keys are held
    // is confusing, so throttle lives on Shift (up) / Control (down).
    if (k.shift) this.throttle = Math.min(1, this.throttle + 0.6 * STEP);
    if (k.control) this.throttle = Math.max(0, this.throttle - 0.6 * STEP);
    return {
      turn: Math.max(-1, Math.min(1, turn)),
      pitchInput: Math.max(-1, Math.min(1, pitchInput)),
      throttle: (this.throttle - 0.5) * 2,
    };
  }

  // ---- states ------------------------------------------------------------
  _showTitle() {
    this.state = 'title';
    this.overlayRoot.innerHTML = `
      <div class="title-card">
        <div class="title-kicker">MAKE.FUN · BEST FLIGHT GAME</div>
        <h1>SKYWARD<br>RINGS</h1>
        <p class="title-sub">Thread the rings. Mind the fuel. Bring her home.</p>
        <div class="mission-list">
          ${MISSIONS.map((m, i) => `<button class="mission-btn" data-mission="${m.id}"><b>${i + 1} · ${m.name}</b><span>${m.subtitle}</span></button>`).join('')}
        </div>
        <p class="title-controls">Arrows / drag to fly · Shift / Ctrl throttle · C cockpit · P pause · R restart</p>
        <button class="play-btn" id="play-btn">TAKE OFF</button>
      </div>`;
    this.overlayRoot.querySelectorAll('.mission-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.loadMission(btn.dataset.mission);
        this.startFlying();
      });
    });
    this.overlayRoot.querySelector('#play-btn').addEventListener('click', () => this.startFlying());
  }

  startFromTitle() {
    if (this.state === 'title') this.startFlying();
    else if (this.state === 'crashed' || this.state === 'landed' || this.state === 'complete') this.restart();
  }

  startFlying() {
    this.overlayRoot.innerHTML = '';
    this.state = 'flying';
    this.sounds.ensure();
    showMessage(this.hudEls, `${this.mission.name} — fly through every ring!`, 'good');
  }

  toggleView() {
    this.view = this.view === 'chase' ? 'cockpit' : 'chase';
  }

  togglePause() {
    if (this.state === 'flying') {
      this.state = 'paused';
      showMessage(this.hudEls, 'PAUSED — press P to resume');
    } else if (this.state === 'paused') {
      this.state = 'flying';
    }
  }

  restart() {
    this.loadMission(this.mission.id);
    this._showTitle();
  }

  _endOverlay(title, lines, buttonText) {
    this.overlayRoot.innerHTML = `
      <div class="end-card">
        <h2>${title}</h2>
        ${lines.map((l) => `<p>${l}</p>`).join('')}
        <button class="play-btn" id="again-btn">${buttonText}</button>
        <p class="title-controls">R to restart · Enter to fly again</p>
      </div>`;
    this.overlayRoot.querySelector('#again-btn').addEventListener('click', () => this.restart());
  }

  _crash(reason) {
    if (this.state !== 'flying') return;
    this.state = 'crashed';
    this.sounds.crash();
    this.sounds.setEngine(0, 0, false);
    this._burst(this.plane, 26, '#ff7a3c');
    this._burst(this.plane, 14, '#3a3f46');
    const ringsLeft = this.course.rings.length - this.ringsPassed;
    this._endOverlay('CRASHED', [
      reason,
      `Rings flown: ${this.ringsPassed} / ${this.course.rings.length} — ${ringsLeft} left.`,
      `Score: ${this.score}`,
    ], 'FLY AGAIN');
  }

  _land() {
    if (this.state !== 'flying') return;
    this.state = 'landed';
    const fuelBonus = Math.round(this.fuel * 3);
    const timeBonus = Math.max(0, Math.round((this.mission.parTime - this.missionTime) * 5));
    this.score += LANDING_BONUS + fuelBonus + timeBonus;
    this.sounds.land();
    this.sounds.setEngine(0, 0, false);
    this._endOverlay('TOUCHDOWN — MISSION COMPLETE', [
      `Smooth landing! +${LANDING_BONUS} landing bonus, +${fuelBonus} fuel bonus, +${timeBonus} time bonus.`,
      `Final score: ${this.score}`,
    ], 'FLY ANOTHER MISSION');
  }

  _burst(plane, n, color) {
    for (let i = 0; i < n; i++) {
      this.particles.push({
        x: (Math.random() - 0.5) * 30,
        y: (Math.random() - 0.5) * 30,
        vx: (Math.random() - 0.5) * 120,
        vy: (Math.random() - 0.5) * 120,
        life: 0.6 + Math.random() * 0.8,
        color,
        size: 2 + Math.random() * 5,
      });
    }
  }

  // ---- simulation --------------------------------------------------------
  _step(dt) {
    if (this.state !== 'flying') return;
    this.missionTime += dt;
    const controls = this._readControls();
    // Fuel: throttle decides the burn; empty tanks mean a dead stick glide.
    const burn = FUEL_DRAIN_BASE + this.throttle * (FUEL_DRAIN_FULL - FUEL_DRAIN_BASE);
    this.fuel = Math.max(0, this.fuel - burn * dt);
    if (this.fuel <= 0) {
      this.throttle = 0;
      if (!this.lowFuelWarned) {
        this.lowFuelWarned = true;
        showMessage(this.hudEls, 'FUEL EMPTY — gliding!', 'bad');
        this.sounds.lowFuel();
      }
    } else if (this.fuel < 25 && !this.lowFuelWarned) {
      this.lowFuelWarned = true;
      showMessage(this.hudEls, 'LOW FUEL — fly a ring to refuel!', 'bad');
      this.sounds.lowFuel();
    }
    const prev = { ...this.plane };
    stepAircraft(this.plane, controls, dt);
    const readout = flightReadout(this.plane, this.terrain);
    // Banking visual follows the turn input.
    this.bank += (controls.turn * 0.9 - this.bank) * Math.min(1, dt * 6);
    // Rings.
    for (const ring of this.course.rings) {
      const result = checkRingCrossing(prev, this.plane, ring);
      if (result === 'pass') {
        this.ringsPassed++;
        this.score += RING_SCORE;
        this.fuel = Math.min(100, this.fuel + RING_FUEL);
        this.lowFuelWarned = false;
        this.flash = 1;
        this.sounds.ring();
        showMessage(this.hudEls, `RING ${this.ringsPassed}/${this.course.rings.length} — +${RING_SCORE} · +${RING_FUEL} fuel`, 'good');
      } else if (result === 'miss') {
        this.sounds.miss();
        showMessage(this.hudEls, 'Ring missed — keep flying!', 'bad');
      }
    }
    // Runway landing.
    if (this.course.runway) {
      const landing = landingCheck(this.plane, readout, this.course.runway);
      if (landing === 'landed') {
        this._land();
        return;
      }
      if (landing === 'crash') {
        this._crash('Too hard or too fast for the strip.');
        return;
      }
    }
    // Terrain impact.
    if (readout.crashed) {
      this._crash('Terrain impact — watch your altitude AGL.');
      return;
    }
    // All rings flown on a ring-only mission: mission complete.
    if (!this.course.runway && this.ringsPassed === this.course.rings.length) {
      this.state = 'complete';
      const timeBonus = Math.max(0, Math.round((this.mission.parTime - this.missionTime) * 5));
      this.score += timeBonus;
      this.sounds.land();
      this.sounds.setEngine(0, 0, false);
      this._endOverlay('COURSE COMPLETE', [
        `Every ring flown in ${this.missionTime.toFixed(1)}s — time bonus +${timeBonus}.`,
        `Final score: ${this.score}`,
      ], 'FLY ANOTHER MISSION');
    }
    this.sounds.setEngine(this.throttle, this.plane.speed, true);
  }

  // ---- frame -------------------------------------------------------------
  _resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  frame(ts) {
    requestAnimationFrame((t) => this.frame(t));
    if (!this.lastTs) this.lastTs = ts;
    let dt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    if (dt > 0.25) dt = 0.25;
    this.time += dt;
    this.accumulator += dt;
    while (this.accumulator >= STEP) {
      this._step(STEP);
      this.accumulator -= STEP;
    }
    this._resize();
    const w = this.canvas.width;
    const h = this.canvas.height;
    const palette = this.mission.id === 'sunset-landing' ? 'sunset' : 'day';
    const readout = flightReadout(this.plane, this.terrain);
    // Flash ring-pass feedback.
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.5);
    drawWorld(this.ctx, w, h, {
      plane: this.plane,
      terrain: this.terrain,
      rings: this.course.rings,
      runway: this.course.runway,
      palette,
      clouds: this.clouds,
      time: this.time,
      view: this.view,
      bank: this.bank,
      throttle: this.throttle,
    });
    if (this.view === 'cockpit') {
      drawCockpitPanel(this.ctx, w, h, this.plane, readout, this.throttle, this.fuel);
    }
    // Ring-pass flash ring.
    if (this.flash > 0) {
      this.ctx.save();
      this.ctx.globalAlpha = this.flash * 0.5;
      this.ctx.strokeStyle = '#ffd23e';
      this.ctx.lineWidth = 6;
      this.ctx.beginPath();
      this.ctx.arc(w / 2, h * 0.45, 60 + (1 - this.flash) * 160, 0, Math.PI * 2);
      this.ctx.stroke();
      this.ctx.restore();
    }
    // Crash debris particles (screen-space, approximate).
    if (this.particles.length) {
      this.ctx.save();
      for (const p of this.particles) {
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.life <= 0) continue;
        this.ctx.globalAlpha = Math.max(0, p.life);
        this.ctx.fillStyle = p.color;
        this.ctx.beginPath();
        this.ctx.arc(w / 2 + p.x, h * 0.7 + p.y, p.size, 0, Math.PI * 2);
        this.ctx.fill();
      }
      this.ctx.restore();
      this.particles = this.particles.filter((p) => p.life > 0);
    }
    updateHud(this.hudEls, readout, {
      mission: this.mission,
      ringsPassed: this.ringsPassed,
      ringsTotal: this.course.rings.length,
      score: this.score,
      fuel: this.fuel,
      throttle: this.throttle,
    });
  }

  // Deterministic preview: load a scene preset and freeze it in flight.
  applyScene(name) {
    const preset = SCENES[name] || SCENES.cover;
    this.sceneMode = name;
    this.view = preset.view;
    this.loadMission(preset.mission, preset.progress);
    // Cover framing: slide the plane sideways so the first ring sits
    // beside the aircraft instead of hiding behind it.
    if (preset.shiftX) this.plane.x += preset.shiftX;
    if (preset.approach && this.course.runway) {
      // Final approach: all rings already flown, plane lined up 450 m
      // before the strip so the runway reads clearly in the frame.
      for (const ring of this.course.rings) ring.passed = true;
      this.ringsPassed = this.course.rings.length;
      const rw = this.course.runway;
      const ch = Math.cos(rw.heading);
      const sh = Math.sin(rw.heading);
      this.plane.x = rw.x - sh * 450;
      this.plane.z = rw.z - ch * 450;
      this.plane.heading = rw.heading;
      const ground = this.terrain.height(this.plane.x, this.plane.z);
      this.plane.y = ground + 80;
      this.plane.pitch = -0.06;
    }
    this.state = 'flying';
    this.overlayRoot.innerHTML = '';
  }

  start() {
    const params = new URLSearchParams(window.location.search);
    const scene = params.get('scene');
    const mission = params.get('mission');
    if (scene) {
      this.applyScene(scene);
    } else if (mission) {
      this.loadMission(mission);
    } else {
      this.loadMission(this.mission.id);
    }
    requestAnimationFrame((t) => this.frame(t));
  }
}
