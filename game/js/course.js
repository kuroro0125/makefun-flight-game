// course.js — missions: the rings to fly through and the runway to land on.
//
// A ring is a vertical circle facing the approach direction. A pass is a
// PLANE-CROSSING test, not proximity: the flight segment between the
// previous and current positions is checked for crossing the ring's plane,
// and the crossing point must lie inside the ring's radius. That way a
// near-miss beside the ring never counts, and a fast fly-through can never
// skip the check between two frames.
//
// Each mission is a list of rings along a course plus an optional runway.
// Rings are placed by hand (seeded offsets) so every mission is learnable
// and always winnable; nothing randomises the judged course.

export function makeRing(x, y, z, radius, nx = 0, nz = 1) {
  const len = Math.hypot(nx, nz) || 1;
  return { x, y, z, radius, nx: nx / len, nz: nz / len, passed: false, missed: false };
}

// Signed distance from a point to the ring's plane, along the plane normal.
function planeDistance(point, ring) {
  return (point.x - ring.x) * ring.nx + (point.z - ring.z) * ring.nz;
}

// Returns 'pass', 'miss' or null. Mutates the ring's passed/missed flags.
export function checkRingCrossing(prev, cur, ring) {
  if (ring.passed || ring.missed) return null;
  const d0 = planeDistance(prev, ring);
  const d1 = planeDistance(cur, ring);
  if (d0 === 0 || d0 * d1 >= 0) return null; // segment never crosses the plane
  const t = d0 / (d0 - d1);
  const cx = prev.x + (cur.x - prev.x) * t;
  const cy = prev.y + (cur.y - prev.y) * t;
  const cz = prev.z + (cur.z - prev.z) * t;
  const off = Math.hypot(cx - ring.x, cy - ring.y, cz - ring.z);
  if (off <= ring.radius) {
    ring.passed = true;
    return 'pass';
  }
  ring.missed = true;
  return 'miss';
}

// A runway: a flat strip on the ground, defined by its centre, heading and
// size. Landing counts when the plane is over the strip, low, slow and
// descending gently.
export function makeRunway(x, z, heading, length = 260, width = 42) {
  return { x, z, heading, length, width };
}

export function landingCheck(plane, readout, runway) {
  if (!runway) return null;
  const dx = plane.x - runway.x;
  const dz = plane.z - runway.z;
  const ch = Math.cos(runway.heading);
  const sh = Math.sin(runway.heading);
  const along = dx * sh + dz * ch;
  const across = dx * ch - dz * sh;
  const overStrip = Math.abs(along) <= runway.length / 2 && Math.abs(across) <= runway.width / 2;
  if (!overStrip) return null;
  if (readout.altitudeAGL > 4) return null; // still in the air
  if (readout.verticalSpeed < -9) return 'crash'; // slammed into the strip
  if (plane.speed > 78) return 'crash'; // too fast to stay on the strip
  return 'landed';
}

function ringLine(terrain, x0, z0, y, spacing, count, radius, wobble, seedOffset) {
  const rings = [];
  for (let i = 0; i < count; i++) {
    const z = z0 + spacing * (i + 1);
    // Wobble ramps with distance: the first ring sits almost dead ahead
    // so the opening pass is easy, later rings demand real steering.
    const ramp = 0.2 + 0.8 * (count > 1 ? i / (count - 1) : 0);
    const wob = Math.sin((i + seedOffset) * 1.7) * wobble * ramp;
    const x = x0 + wob;
    const gy = terrain.height(x, z);
    rings.push(makeRing(x, Math.max(y, gy + 55), z, radius, 0, 1));
  }
  return rings;
}

export const MISSIONS = [
  {
    id: 'ring-run',
    name: 'RING RUN',
    subtitle: 'Sunrise Valley — fly all 8 rings',
    seed: 20261128,
    spawn: { x: 0, y: 150, z: 0, heading: 0 },
    build(terrain) {
      const rings = ringLine(terrain, 0, 0, 130, 420, 8, 34, 60, 0.4);
      return { rings, runway: null, parTime: 75 };
    },
  },
  {
    id: 'canyon-dash',
    name: 'CANYON DASH',
    subtitle: 'Low and fast — 10 rings through the gorge',
    seed: 20261129,
    spawn: { x: 0, y: 120, z: 0, heading: 0 },
    build(terrain) {
      const rings = [];
      for (let i = 0; i < 10; i++) {
        const z = 380 * (i + 1);
        const x = Math.sin(i * 1.35) * 150;
        const gy = terrain.height(x, z);
        rings.push(makeRing(x, Math.max(105, gy + 42), z, 28, 0, 1));
      }
      return { rings, runway: null, parTime: 95 };
    },
  },
  {
    id: 'sunset-landing',
    name: 'SUNSET LANDING',
    subtitle: '4 rings, then put her down on the strip',
    seed: 20261130,
    spawn: { x: 0, y: 160, z: 0, heading: 0 },
    build(terrain) {
      const rings = ringLine(terrain, 0, 0, 140, 480, 4, 36, 50, 0.9);
      const endZ = 480 * 5 + 320;
      const runway = makeRunway(0, endZ, 0);
      return { rings, runway, parTime: 90 };
    },
  },
];

export function missionById(id) {
  return MISSIONS.find((m) => m.id === id) || MISSIONS[0];
}
