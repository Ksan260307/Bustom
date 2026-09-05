// Round five: stress the motion model rather than read it.
import * as THREE from 'three';
import { ZMFBody } from './src/zmf/ZMFBody.js';
import { SyntheticInput } from './src/game/Robot.js';
import { PRESETS, computeStats } from './src/core/Assembly.js';
import { Rig } from './src/core/Rig.js';
import { testWorld } from './tests/helpers/dom.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function body(id = 'biped') {
  const a = PRESETS[id].build();
  const rig = new Rig(a);
  const b = new ZMFBody(computeStats(a, rig), testWorld(), { rideHeight: 2 });
  b.reset(V(0, 2, 0));
  return b;
}

function run(b, input, seconds, dt) {
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) b.update(input, dt);
  return b;
}

const finite = (v) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);

console.log('=== 1. does anything go non-finite under punishment ===');
{
  const held = new SyntheticInput();
  for (const a of ['forward', 'left', 'jump', 'boost', 'dash']) held.hold(a, true);
  for (const dt of [1 / 240, 1 / 60, 1 / 20, 1 / 8]) {
    const b = body();
    run(b, held, 20, dt);
    const p = b.position;
    const v = b.velocity;
    console.log(
      `  dt=${(dt).toFixed(4)}  pos ${finite(p) ? 'finite' : 'NaN/Inf'}  vel ${finite(v) ? 'finite' : 'NaN/Inf'}`
      + `  |v|=${v.length().toFixed(1)}  y=${p.y.toFixed(1)}`,
    );
  }
}

console.log('\n=== 2. the same presses at different step sizes ===');
{
  const held = new SyntheticInput();
  held.hold('forward', true);
  const where = [];
  for (const dt of [1 / 120, 1 / 60, 1 / 30]) {
    const b = body();
    run(b, held, 5, dt);
    where.push([dt, b.position.clone()]);
  }
  const base = where[1][1];
  for (const [dt, p] of where) {
    console.log(`  dt=1/${Math.round(1 / dt)}  ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}  off by ${p.distanceTo(base).toFixed(2)}m`);
  }
}

console.log('\n=== 3. does a machine left alone stay put ===');
{
  const idle = new SyntheticInput();
  for (const id of ['gnat', 'biped', 'colossus']) {
    const b = body(id);
    const start = b.position.clone();
    run(b, idle, 60, 1 / 60);
    const drift = b.position.distanceTo(start);
    console.log(`  ${id.padEnd(9)} drifted ${drift.toFixed(4)}m in 60s, speed now ${b.velocity.length().toFixed(4)}`);
  }
}

console.log('\n=== 4. what grows while it runs ===');
{
  const held = new SyntheticInput();
  held.hold('forward', true);
  const b = body();
  const size = () => JSON.stringify(b.telemetry()).length;
  run(b, held, 1, 1 / 60);
  const a1 = size();
  run(b, held, 120, 1 / 60);
  const a2 = size();
  console.log(`  telemetry ${a1} -> ${a2} bytes after two minutes`);
  const keys = Object.keys(b);
  const arrays = keys.filter((k) => Array.isArray(b[k]) || b[k] instanceof Set || b[k] instanceof Map);
  for (const k of arrays) {
    const n = b[k].length ?? b[k].size;
    console.log(`  ${k}: ${n}`);
  }
}

console.log('\n=== 5. zero and negative time ===');
{
  const held = new SyntheticInput();
  held.hold('forward', true);
  for (const dt of [0, -1 / 60, Number.NaN]) {
    const b = body();
    run(b, held, 1, 1 / 60);
    const before = b.position.clone();
    try {
      b.update(held, dt);
      const p = b.position;
      console.log(`  dt=${String(dt).padEnd(8)} ${finite(p) ? 'survived' : 'NON-FINITE'}  moved ${p.distanceTo(before).toFixed(3)}m`);
    } catch (e) {
      console.log(`  dt=${String(dt).padEnd(8)} threw ${e.message.slice(0, 40)}`);
    }
  }
}
