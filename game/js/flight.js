// flight.js — the aircraft and its fixed-step flight model.
//
// State: position (x, y, z), heading (radians, 0 = flying south/+z,
// clockwise seen from above), pitch (radians, + = nose up), speed.
// Controls each step: turn -1..1, pitchInput -1..1, throttle -1..1.
// The model is deliberately forgiving: level flight holds altitude exactly,
// pitch is clamped so the plane can never loop into the ground by accident,
// and speed stays inside a flyable band.

export const MIN_SPEED = 26;
export const MAX_SPEED = 150;
export const TURN_RATE = 0.6; // rad/s at full stick
export const PITCH_RATE = 0.38; // rad/s at full stick
export const THROTTLE_ACCEL = 14; // units/s^2
export const MAX_PITCH = 0.6;

export function makeAircraft(x, y, z, heading = 0) {
  return { x, y, z, heading, pitch: 0, speed: 62 };
}

export function stepAircraft(plane, controls, dt) {
  plane.heading += controls.turn * TURN_RATE * dt;
  plane.pitch += controls.pitchInput * PITCH_RATE * dt;
  if (plane.pitch > MAX_PITCH) plane.pitch = MAX_PITCH;
  if (plane.pitch < -MAX_PITCH) plane.pitch = -MAX_PITCH;
  plane.speed += controls.throttle * THROTTLE_ACCEL * dt;
  if (plane.speed > MAX_SPEED) plane.speed = MAX_SPEED;
  if (plane.speed < MIN_SPEED) plane.speed = MIN_SPEED;
  const cp = Math.cos(plane.pitch);
  plane.x += Math.sin(plane.heading) * cp * plane.speed * dt;
  plane.y += Math.sin(plane.pitch) * plane.speed * dt;
  plane.z += Math.cos(plane.heading) * cp * plane.speed * dt;
  return plane;
}

// Flight readouts for the HUD. AGL (height above the ground right below
// the plane) is what matters for crashing, not height above sea level.
export function flightReadout(plane, terrain) {
  const ground = terrain.height(plane.x, plane.z);
  const headingDeg = ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
  return {
    airspeedKnots: Math.round(plane.speed * 1.6),
    altitudeAGL: plane.y - ground,
    altitudeMSL: plane.y,
    headingDeg: Math.round(headingDeg),
    verticalSpeed: plane.speed * Math.sin(plane.pitch),
    pitchDeg: plane.pitch * 180 / Math.PI,
    groundHeight: ground,
    crashed: plane.y <= ground,
  };
}

// Compass direction label for a heading in degrees.
export function compassLabel(deg) {
  const points = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
    'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return points[Math.round(deg / 22.5) % 16];
}
