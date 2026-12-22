import { test } from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, Vector3 as V } from "three";
import { leafOct, michelson, oct } from "../src/builder.ts";
import {
  fineScale,
  replaceAssembly,
  rotate,
  defaultTable as table,
} from "../src/catalog.ts";
import { knobReading } from "../src/knobs.ts";
import { dispose, makeAssembly, makePointer } from "../src/hardware.ts";
import { mirrorPoint } from "../src/interference.ts";
import { simulate } from "../src/simulation.ts";
import { tweezers } from "../src/kit.ts";
import {
  adjustment,
  beamSpot,
  entersBeam,
  forward,
  grab,
  gravity,
  jump,
  look,
  platforms,
  pointerRay,
  recoil,
  shine,
  spawn,
  walk,
} from "../src/walk.ts";

test("the pointer crosses the reticle and obeys the law of reflection at the stage mirror", () => {
  const items = michelson();
  const original = structuredClone(items);
  const player = spawn(items, 0, 105);
  const face = mirrorPoint(items[0]);
  const shot = pointerRay(
    player.position,
    forward(player),
    face.distanceTo(player.position),
  );
  const [beam] = shine(shot, items);
  assert.equal(beam.light.wavelengthNm, 638);
  assert.deepEqual(beam.route, [items[0]]);
  assert.ok(beam.path[1].distanceTo(face) < 1e-8);
  assert.ok(
    beam.exit.distanceTo(shot.aim.clone().reflect(beam.spots[0].normal)) < 1e-8,
  );
  assert.deepEqual(items, original);
});

test("the eye must intercept a returning pointer branch before its stop", () => {
  const [mirror] = michelson();
  const face = mirrorPoint(mirror);
  const direction = new V(1, 0, 0);
  const eye = face.clone().addScaledVector(direction, -120);
  const rays = shine(
    { tip: eye.clone().addScaledVector(direction, 20), aim: direction },
    [mirror],
  );
  const camera = new PerspectiveCamera(66);
  const spot = (origin, aim, [beam] = rays) => {
    camera.position.copy(origin);
    camera.lookAt(origin.clone().add(aim));
    camera.updateMatrixWorld();
    return beamSpot(camera, [{ beam, index: 2 }]);
  };
  assert.ok(spot(eye, direction));
  assert.ok(!spot(eye, direction.clone().negate()));
  assert.ok(!spot(eye.clone().setZ(eye.z + 4), direction));
  assert.ok(!spot(eye.clone().setX(-1), direction));
  const tilted = shine({ tip: eye, aim: direction }, [
    { ...mirror, pitchRad: 0.03 },
  ]);
  assert.ok(!spot(eye, direction, tilted));
});

test("a stationary eye sees an incoming table beam move across the field of view", () => {
  const {
    paths: [beam],
  } = structuredClone(simulate({ assemblies: michelson(), table }));
  const camera = new PerspectiveCamera(90, 2);
  camera.up.set(0, 0, 1);
  camera.position.set(150, 187.5, 105);
  const spot = (dy, dz) => {
    camera.lookAt(149, 187.5 + dy, 105 + dz);
    camera.updateMatrixWorld();
    return beamSpot(camera, [{ beam, index: 1 }]);
  };
  const center = spot(0, 0);
  assert.ok(Math.hypot(center.x, center.y) < 1e-8);
  assert.ok(Math.abs(spot(1, 0).x + 0.5) < 1e-8);
  assert.ok(Math.abs(spot(0, 0.5).y + 0.5) < 1e-8);
  assert.ok(!spot(0, 1.1));
  assert.ok(!spot(2.1, 0));
  camera.position.z -= 20;
  assert.ok(!spot(0, 0));
});

test("the pointer stays fixed in view across turns and near and far targets", () => {
  const camera = new PerspectiveCamera(66);
  camera.up.set(0, 0, 1);
  const pointer = makePointer(false);
  function pose(eye, distance) {
    camera.position.copy(eye);
    camera.lookAt(0, 0, 0);
    const shot = pointerRay(eye, camera.getWorldDirection(new V()), distance);
    pointer.update(camera, shot.tip, shot.scale, true);
    const barrel = pointer.root.localToWorld(new V(1, 0, -6)).project(camera);
    return barrel.setZ(0);
  }
  const start = pose(new V(135, 0, 0), 135);
  assert.ok(start.distanceTo(pose(new V(-5, 2, 10), 12)) < 1e-8);
  assert.ok(start.distanceTo(pose(new V(0, 200, -30), 1500)) < 1e-8);
  dispose(pointer.root);
});

test("a handheld beam can focus, split and return along both Michelson arms", () => {
  const items = michelson();
  const rays = shine(
    { tip: new V(145, 187.5, 105), aim: new V(1, 0, 0) },
    items,
  );
  assert.equal(rays.length, 4);
  const screen = rays.filter((r) => r.receiver === items[4]);
  assert.equal(screen.length, 2);
  for (const arm of items.slice(0, 2)) {
    const beam = screen.find((b) => b.route.includes(arm));
    assert.deepEqual(beam.route.slice(0, 2), [items[5], items[3]]);
    assert.ok(Math.min(...beam.radii) < beam.radii[0] / 10);
  }
});

test("an external ray follows both turning mirrors and the dichroic down to the trap", () => {
  const [beam] = shine(
    { tip: new V(445, 162.5, 115), aim: new V(-1, 0, 0) },
    tweezers(),
  );
  assert.deepEqual(
    beam.route.map((a) => a.kit),
    ["short", "long", "lower", "upper", "splitter", "objective"],
  );
  assert.ok(beam.path.at(-1).distanceTo(new V(162.5, 162.5, 100)) < 0.001);
});

test("the eye can sprint through a thin beam, duck under it or pass beyond its end", () => {
  const items = michelson();
  const {
    paths: [beam],
  } = structuredClone(simulate({ assemblies: items, table }));
  const segments = [{ beam, index: 1 }];
  const eye = (y, z = 105, x = 150) => new V(x, y, z);
  assert.ok(entersBeam(eye(182), eye(192.5), segments));
  assert.ok(!entersBeam(eye(182, 48), eye(192.5, 48), segments));
  assert.ok(!entersBeam(eye(182, 105, 90), eye(192.5, 105, 90), segments));
  assert.ok(!entersBeam(eye(187.5), eye(192.5), segments));
  assert.ok(!entersBeam(eye(187.5), eye(187.5), segments));
});

test("Shift doubles walking speed and gives fine movement while editing", () => {
  const p = spawn([], -1, 105);
  const start = p.position.clone();
  walk(p, new Set(["KeyW", "KeyD", "ShiftLeft"]), 1, []);
  assert.ok(Math.abs(start.distanceTo(p.position) - 210) < 1e-8);
  start.copy(p.position);
  walk(p, new Set(["KeyW", "KeyD", "ShiftRight"]), 1, [], true);
  assert.ok(Math.abs(start.distanceTo(p.position) - 105 * fineScale) < 1e-8);
  start.copy(p.position);
  walk(p, new Set(["KeyS"]), 1, []);
  assert.ok(Math.abs(start.distanceTo(p.position) - 105) < 1e-8);
});

test("touch movement follows the camera, with analog speed, sprint and fine placement", () => {
  const keys = new Set();
  const player = spawn([], -1, 105);
  const stick = { x: 0, y: -0.5, crouch: false, fine: false };
  const move = (edit = false, running = false) => {
    const start = player.position.clone();
    assert.equal(walk(player, keys, 0.2, [], edit, stick), running);
    return player.position.clone().sub(start);
  };
  player.yaw = Math.PI / 2;
  assert(move().distanceTo(new V(0, 10.5, 0)) < 1e-8);
  stick.x = 1;
  stick.y = -1;
  assert(Math.abs(move(false, true).length() - 42) < 1e-8);
  assert(Math.abs(move(true).length() - 21) < 1e-8);
  stick.fine = true;
  assert(Math.abs(move(true).length() - 21 * fineScale) < 1e-8);
  stick.crouch = true;
  move();
  assert(player.position.z < player.height);
  stick.x = stick.y = 0;
  assert.equal(move().length(), 0);
});

test("walking and jumping off the table lose support at each edge", () => {
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const p = spawn([], -1, 105);
    p.yaw = yaw;
    if (yaw > 0) jump(p);
    walk(p, new Set(["KeyW", "ShiftLeft"]), 4, []);
    assert.ok(!p.grounded && p.feet < 0);
    const speed = p.speedZ;
    jump(p);
    assert.equal(p.speedZ, speed);
    walk(p, new Set(), 2, []);
    assert.ok(p.feet < -800);
  }
});

test("a fall carries takeoff speed even after releasing the keys and turning", () => {
  for (const run of [false, true]) {
    const p = spawn([], -1, 105);
    const keys = new Set(["KeyS"]);
    if (run) {
      keys.add("ShiftLeft");
      jump(p);
    }
    walk(p, keys, 0.4, []);
    assert.ok(p.position.y < 0);
    const { x, y } = p.position;
    look(p, Math.PI / 2, 0);
    walk(p, new Set(), 0.6, []);
    assert.ok(Math.abs(p.position.y - y + 0.6 * (run ? 210 : 105)) < 1e-8);
    assert.ok(Math.abs(p.position.x - x) < 1e-8);
    assert.ok(p.feet < 0);
  }
});

test("a jump can return over the edge before dropping below the table", () => {
  const p = spawn([], -1, 105);
  jump(p);
  walk(p, new Set(["ShiftLeft", "KeyS"]), 0.2, []);
  assert.ok(p.position.y < 0 && p.feet > 0);
  walk(p, new Set(["KeyW"]), 0.6, []);
  assert.ok(p.grounded && p.feet === 0);
});

test("crouch, jump and aim at the table", () => {
  const p = spawn([], -1, 105);
  walk(p, new Set(["KeyS", "KeyC"]), 0.1, []);
  assert.ok(p.position.y > 0 && p.position.z < p.height);
  jump(p);
  walk(p, new Set(), 0.01, []);
  assert.ok(p.position.z > p.height);
  walk(p, new Set(), 2, []);
  assert.equal(p.position.z, p.height);
  look(p, 0, 10);
  const d = forward(p);
  const [beam] = shine(pointerRay(p.position, d, -p.position.z / d.z), []);
  assert.equal(beam.stop, "Table");
  assert.ok(Math.abs(beam.path.at(-1).z) < 1e-8);
});

test("a short jump allows one extra press in midair until landing", () => {
  const p = spawn([], -1, 105);
  const wait = (seconds) => walk(p, new Set(), seconds, []);
  jump(p);
  wait(0.35);
  assert.ok(Math.abs(p.feet - 35) < 0.1);
  wait(0.1);
  assert.ok(p.speedZ < 0);
  jump(p);
  wait(0.1);
  assert.ok(p.feet > 35 && p.speedZ > 0);
  const speed = p.speedZ;
  jump(p);
  assert.equal(p.speedZ, speed);
  wait(2);
  assert.equal(p.feet, 0);
  jump(p);
  assert.ok(p.speedZ > 0);
});

test("pulse recoil adds lift only in midair and preserves the double jump", () => {
  const p = spawn([], -1, 105);
  const down = new V(0, 0, -1);
  assert.equal(recoil(p, down), false);
  assert.equal(p.speedZ, 0);
  jump(p);
  walk(p, new Set(), p.speedZ / gravity, []);
  assert.equal(recoil(p, down), true);
  walk(p, new Set(), p.speedZ / gravity, []);
  assert.ok(Math.abs(p.feet - 35 - 180 ** 2 / (2 * gravity)) < 1e-8);
  jump(p);
  assert.ok(p.speedZ > 0 && !p.canDoubleJump);
  recoil(p, down);
  assert.equal(p.canDoubleJump, false);
  walk(p, new Set(), 2.1, []);
  assert.ok(p.grounded && p.feet === 0);
});

test("a forward pulse kicks back even while steering and stops on landing", () => {
  const p = spawn([], -1, 105);
  p.yaw = p.pitch = 0;
  const { x, y } = p.position;
  jump(p);
  assert.equal(recoil(p, forward(p)), false);
  walk(p, new Set(["KeyA"]), 0.1, []);
  assert.ok(p.position.x < x && p.position.y > y);
  walk(p, new Set(), 1, []);
  const landed = p.position.x;
  assert.ok(x - landed > 45 && x - landed < 50, "nearly two hole spacings");
  jump(p);
  walk(p, new Set(), 0.1, []);
  assert.equal(p.position.x, landed);
});

test("double jump onto a mirror mount, jump again and step off onto its stage", () => {
  const [mirror] = michelson();
  const { root } = makeAssembly(mirror, false);
  const boxes = platforms(root);
  dispose(root);
  const p = spawn([mirror], 0, 105, boxes);
  jump(p);
  walk(p, new Set(["KeyW"]), 0.35, boxes);
  jump(p);
  walk(p, new Set(["KeyW"]), 1.05, boxes);
  assert.ok(p.grounded);
  assert.equal(p.position.z, 105 + 124);
  jump(p);
  walk(p, new Set(), 0.2, boxes);
  assert.ok(p.feet > 124);
  const speed = p.speedZ;
  jump(p);
  assert.ok(p.speedZ > speed);
  walk(p, new Set(), 2, boxes);
  assert.equal(p.feet, 124);
  walk(p, new Set(["KeyC"]), 0.1, boxes);
  assert.equal(p.position.z, 124 + 0.46 * 105);
  walk(p, new Set(["KeyS"]), 0.25, boxes);
  assert.ok(!p.grounded);
  walk(p, new Set(), 1, boxes);
  assert.ok(Math.abs(p.feet - 20.3) < 1e-5);
  walk(p, new Set(["KeyS"]), 1, boxes);
  assert.equal(p.feet, 0);
});

test("grabbing preserves the starting position and turns the whole assembly without drift", () => {
  const part = leafOct().find((a) => a.centered);
  const p = spawn([part], 0, part.heightMm);
  const held = grab(p, part);
  assert.deepEqual(held.candidate(false), part);
  p.position.x += table.pitch;
  held.angle = Math.PI / 2;
  const next = held.candidate(false);
  assert.deepEqual(next, {
    ...rotate(part, held.angle),
    xMm: part.xMm + table.pitch,
  });
  const model = makeAssembly(part, false);
  const optic = model.root.getObjectByName("optic");
  const original = optic.position.clone();
  for (let i = 0; i < 10; i++) model.update(next);
  model.update(part);
  assert.ok(original.distanceTo(optic.position) < 1e-8);
  dispose(model.root);
});

test("aiming up and down carries an assembly away and back without changing its height", () => {
  const [part] = michelson();
  const player = spawn([part], 0, part.heightMm);
  const held = grab(player, part);
  const distance = (a) =>
    Math.hypot(a.xMm - player.position.x, a.yMm - player.position.y);
  look(player, 0, -0.07);
  const farther = held.candidate(false);
  assert(distance(farther) > distance(part));
  assert.equal(farther.heightMm, part.heightMm);
  look(player, 0, 0.07);
  assert.deepEqual(held.candidate(false), part);
  look(player, 0, 0.1);
  assert(distance(held.candidate(false)) < distance(part));
});

test("first-person knob changes share the editor scales and preview both OCT mirrors", () => {
  const parts = oct();
  const index = parts.findIndex((a) => a.role === "Reference 2");
  const start = parts[index];
  const session = adjustment(
    start,
    ["pitchRad", "yawRad", "stageMm"],
    "yawRad",
  );
  session.turn(-1, true);
  session.select();
  session.turn(1, false);
  session.turn(1, true);
  session.select(0);
  session.turn(2, false, "px");
  assert.equal(knobReading(session.part, "pitchRad"), "0.010 mrad");
  assert.equal(knobReading(session.part, "yawRad"), "-0.002 mrad");
  assert.equal(knobReading(session.part, "stageMm"), "25.4254 µm");
  const next = replaceAssembly(parts, index, session.part);
  const other = next.find((a) => a.role === "Reference 1");
  assert.equal(other.stageMm, session.part.stageMm);
  assert.equal(other.pitchRad ?? 0, 0);
  assert.deepEqual(parts, oct());
});
