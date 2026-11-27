// terrain.js — the world SKYWARD RINGS flies over.
//
// The heightfield is built from two readable layers so it looks like real
// terrain from the air instead of a flat plane or random triangles:
//   * four long sine ridges running in different directions — these read as
//     mountain chains from altitude and give the horizon its shape;
//   * two octaves of seeded value noise for local texture (hills, valleys).
// y is up, x is east, z is south. Heights sit roughly in [-90, +95].
// Deterministic per seed: the same seed always builds the same world.

import { makeRng } from './rng.js';

const NOISE_CELLS = 16;
const NOISE_SPAN = 256;

export class Terrain {
  constructor(seed) {
    const rng = makeRng(seed);
    this.seed = seed;
    // Ridge set: amplitude, wavelength, phase, direction.
    this.ridges = [];
    for (let i = 0; i < 4; i++) {
      this.ridges.push({
        amp: 15 + rng() * 20,
        wave: 200 + rng() * 280,
        phase: rng() * Math.PI * 2,
        dir: rng() * Math.PI,
      });
    }
    // Value-noise lattice, wrapped so height() is continuous everywhere.
    this.lattice = [];
    for (let i = 0; i <= NOISE_CELLS; i++) {
      const row = [];
      for (let j = 0; j <= NOISE_CELLS; j++) row.push(rng() * 2 - 1);
      this.lattice.push(row);
    }
  }

  _latticeAt(ix, iz) {
    const n = NOISE_CELLS + 1;
    const a = ((ix % n) + n) % n;
    const b = ((iz % n) + n) % n;
    return this.lattice[a][b];
  }

  _noise(x, z) {
    const gx = x / NOISE_SPAN;
    const gz = z / NOISE_SPAN;
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const sx = fx * fx * (3 - 2 * fx);
    const sz = fz * fz * (3 - 2 * fz);
    const v00 = this._latticeAt(ix, iz);
    const v10 = this._latticeAt(ix + 1, iz);
    const v01 = this._latticeAt(ix, iz + 1);
    const v11 = this._latticeAt(ix + 1, iz + 1);
    const top = v00 + (v10 - v00) * sx;
    const bot = v01 + (v11 - v01) * sx;
    return top + (bot - top) * sz;
  }

  height(x, z) {
    let h = 0;
    for (const r of this.ridges) {
      const along = x * Math.cos(r.dir) + z * Math.sin(r.dir);
      h += r.amp * Math.sin((along / r.wave) * Math.PI * 2 + r.phase);
    }
    h += 6.5 * this._noise(x, z);
    h += 2.5 * this._noise(x * 2.7 + 91, z * 2.7 + 47);
    return h;
  }

  // Highest ground over a rectangular patch — used to pick a spawn altitude
  // that can never clip a ridge on the first frame.
  maxHeight(x0, z0, x1, z1, step = 40) {
    let m = -Infinity;
    for (let x = x0; x <= x1; x += step) {
      for (let z = z0; z <= z1; z += step) {
        m = Math.max(m, this.height(x, z));
      }
    }
    return m;
  }
}

// Project a world point into screen space from the aircraft's viewpoint.
// Returns null when the point is behind the camera or too close to see.
// Screen origin is top-left; focal length equals the viewport height.
export function projectView(plane, wx, wy, wz, width, height) {
  const dx = wx - plane.x;
  const dy = wy - plane.y;
  const dz = wz - plane.z;
  const ch = Math.cos(plane.heading);
  const sh = Math.sin(plane.heading);
  const cp = Math.cos(plane.pitch);
  const sp = Math.sin(plane.pitch);
  // Camera axes: forward along heading/pitch, right across it.
  const fwd = dx * sh + dz * ch;
  const right = dx * ch - dz * sh;
  const depth = fwd * cp + dy * sp;
  const up = dy * cp - fwd * sp;
  if (depth <= 1.5) return null;
  const focal = height;
  return {
    x: width / 2 + (right / depth) * focal,
    y: height / 2 - (up / depth) * focal,
    depth,
  };
}

// Screen y of the level horizon for the current pitch.
export function horizonScreenY(plane, height) {
  return height / 2 + Math.tan(plane.pitch) * height;
}
