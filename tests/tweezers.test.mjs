import { test } from "node:test";
import assert from "node:assert/strict";
import { Raycaster, Vector3 as V } from "three";
import { nearest } from "../src/interference.ts";
import { nextPart } from "../src/alignment.ts";
import { automaticMeasurement, exampleLayout } from "../src/builder.ts";
import {
  directions,
  fitsTable,
  nudge,
  overlaps,
  replaceAssembly,
  rotate,
  snap,
  standardAssembly,
  translation,
} from "../src/catalog.ts";
import { dispose, makeAssembly } from "../src/hardware.ts";
import {
  cagePlane,
  cagePlate,
  cageSlide,
  kitIds,
  kitPart,
  kitTable,
  seatPlate,
  turningBlock,
  tweezers,
} from "../src/kit.ts";
import { grab, spawn } from "../src/walk.ts";
import { adjustKnob } from "../src/knobs.ts";
import { parseProject, serializeProject } from "../src/project.ts";
import { fieldUm, moveBead } from "../src/trap.ts";
import { simulate } from "../src/simulation.ts";

test("the moving slide clears the objective until its coverslip reaches the nose", () => {
  const stage = kitPart("stage"),
    lens = kitPart("objective");
  const raised = { ...stage, trapZUm: 131 };
  assert(!overlaps({ ...stage, trapZUm: 129 }, [lens]));
  assert(overlaps(raised, [lens]));
  assert(overlaps(lens, [raised]));
  assert(!overlaps({ ...lens, heightMm: lens.heightMm + 1 }, [raised]));
  assert(!overlaps({ ...lens, xMm: lens.xMm + 75 }, [raised]));
});

test("cage rays distinguish glass, solid frame and free space at either orientation", () => {
  for (const id of ["long", "tube", "stop"]) {
    const a = kitPart(id);
    const { point, normal: d } = cagePlane(a);
    const { root } = makeAssembly(a, false);
    root.updateMatrixWorld(true);
    for (const [offset, expected] of [
      [2, "Cage optic"],
      [11, "Cage optic"],
      [16, "Cage plate"],
      [23, "clear"],
    ]) {
      const p = point.clone().addScaledVector(d, -15);
      p.y += offset;
      assert.equal(nearest(p, d, 30, [a]).kind, expected, id + " " + offset);
      assert.equal(
        new Raycaster(p, d, 0, 30).intersectObject(root).length > 0,
        expected !== "clear",
        id + " " + offset,
      );
    }
    dispose(root);
  }
});

test("the tweezers objective and dichroic also stop light on their mounts", () => {
  for (const id of ["objective", "splitter"]) {
    const a = kitPart(id);
    const beam = (y) =>
      nearest(new V(a.xMm, a.yMm + y, a.heightMm + 35), new V(0, 0, -1), 70, [
        a,
      ]);
    assert.equal(beam(0).kind, "Cage optic");
    assert.equal(beam(16).hit, a);
    assert(!beam(16).normal);
    assert.equal(beam(25).kind, "clear");
  }
});

test("beam readings locate partial clipping and distinguish it from a blocked beam", () => {
  const plate = kitPart("long");
  const reading = (offset) =>
    run([
      {
        ...standardAssembly("direct", "Source", plate.heightMm),
        xMm: 100,
        yMm: plate.yMm + offset,
      },
      plate,
    ]).readings[0];
  const partial = reading(10.9),
    blocked = reading(16);
  assert(partial.clipped > 0 && partial.clipped < partial.total);
  assert.equal(blocked.stop, "Cage plate");
  assert.match(blocked.endPart, /Expander output lens/);
  assert.equal(partial.deviationAt, blocked.endPart);
  assert(partial.incidentMw < reading(23).incidentMw);
});

const run = (assemblies) =>
  simulate({ assemblies, table: kitTable, measurement: "Trap camera" });
const trapOptics = (items) => run(items).trap;

const solve = (id, patch) =>
  trapOptics(tweezers().map((a) => (a.kit === id ? { ...a, ...patch } : a)));
const without = (id) => trapOptics(tweezers().filter((a) => a.kit !== id));
const reload = (assemblies) =>
  parseProject(
    serializeProject({
      beamHeightMm: 105,
      table: kitTable,
      measurement: "Trap camera",
      assemblies,
    }),
  ).assemblies;

test("the guided build reproduces the portable table without an example flag", () => {
  const items = [];
  for (const id of kitIds) {
    const part = nextPart("Trap camera", items, 105);
    assert.equal(part.kit, id);
    assert(fitsTable(part, kitTable));
    assert(!overlaps(part, items));
    assert.deepEqual(snap(part, part.xMm, part.yMm, kitTable), part);
    items.push(part);
    assert.deepEqual(reload(items), items);
  }
  assert.equal(automaticMeasurement(items), "Trap camera");
  assert.equal(nextPart("Trap camera", items, 105), undefined);
  assert.deepEqual(items, exampleLayout("Optical tweezers"));
  const stage = items.find((a) => a.kit === "stage");
  Object.assign(stage, {
    trapXUm: 6000,
    trapYUm: -6000,
    trapZUm: 1.25,
    beadUm: 2.06,
    cream: true,
    viscosityMpaS: 1.6,
    speedUmPerS: 30,
  });
  assert.deepEqual(reload(items), items);
  assert.throws(() => reload([...items, kitPart("handles")]));
  stage.trapZUm = 6501;
  assert.throws(() => reload(items));
});

test("expander plates slide along the rods and follow their support when turned", () => {
  const items = ["long", "short", "laser"].map(kitPart);
  const [support, lens, laser] = items;
  const slide = cageSlide(lens, items);
  const [right, left, up] = directions;
  assert.equal(nudge(lens, up, false, kitTable, slide), lens);
  assert.equal(nudge(lens, left, true, kitTable, slide).xMm, lens.xMm - 0.001);
  const move = translation(lens, { x: 0, y: 0 }, kitTable, slide);
  assert.equal(move({ x: 0, y: 75 }, false), lens);
  assert.equal(move({ x: -50, y: 75 }, true).xMm, lens.xMm - 5);
  assert.equal(move({ x: 500, y: 0 }, false).xMm, support.xMm + slide.max);
  assert.equal(cageSlide(laser, items).at(999), laser);
  const shifted = replaceAssembly(items, 1, slide.at(80));
  const turned = replaceAssembly(
    shifted,
    0,
    rotate({ ...support, yMm: 37.5 }, Math.PI / 2),
  );
  assert.deepEqual(reload(turned), turned);
  const next = cageSlide(turned[1], turned);
  assert.equal(next.value, 80);
  assert.equal(turned[2].yMm, 262.5);
  assert.equal(turned[1].xMm, support.xMm);
  assert.equal(nudge(turned[1], right, false, kitTable, next), turned[1]);
  assert.equal(nudge(turned[1], up, false, kitTable, next).yMm, 118.5);
  assert.equal(seatPlate(lens, [turned[0]]).yMm, 157.5);
  assert(!cageSlide(lens, turned));
  assert(!cageSlide(lens, [lens]));
});

test("vertical cage plates stop at their neighbors and shift the optics with the mount", () => {
  const items = tweezers();
  const part = (id) => items.find((a) => a.kit === id);
  const tube = part("tube"),
    stop = part("stop");
  const slide = cageSlide(tube, items);
  const move = translation(tube, { x: 0, y: 0, z: 0 }, kitTable, slide);
  assert.equal(move({ x: 50, y: 50, z: 0 }, false), tube);
  const low = move({ x: 10, y: 20, z: -50 }, false);
  assert.equal(low.heightMm, stop.heightMm + 10);
  assert.equal(low.xMm, tube.xMm);
  assert.equal(low.yMm, tube.yMm);
  const changed = replaceAssembly(items, items.indexOf(tube), low);
  assert.equal(cageSlide(stop, changed).at(300), stop);
  assert.deepEqual(reload(changed), changed);
  assert.throws(() =>
    reload([
      ...changed.filter((a) => a !== stop),
      { ...stop, heightMm: stop.heightMm + 0.001 },
    ]),
  );
  assert(trapOptics(changed).focalPlane > 0);
  const model = makeAssembly(tube, false);
  model.update(low);
  for (const id of ["mount", "optic"])
    assert.equal(
      model.root.getObjectByName(id).position.z,
      low.heightMm - tube.heightMm,
    );
  dispose(model.root);
  const objective = part("objective");
  const raised = cageSlide(objective, items).at(objective.heightMm + 0.001);
  assert(Math.abs(solve("objective", raised).focus - solve().focus - 1) < 1e-8);
  const player = spawn(items, items.indexOf(tube), 105);
  const held = grab(player, tube, slide);
  held.angle = Math.PI;
  player.position.z += 1;
  assert.deepEqual(held.candidate(false), slide.at(246));
});

test("a 6 mm rod clears the beveled seats in both fixed and removable cage plates", () => {
  for (const id of ["tube", "short"]) {
    const a = kitPart(id);
    const { root } = makeAssembly(a, true);
    root.updateMatrixWorld(true);
    const half = cagePlate.pitch / 2;
    const d = id === "tube" ? new V(0, 0, 1) : new V(1, 0, 0);
    for (const x of [-half, half])
      for (const y of [-half, half]) {
        for (let k = 0; k < 24; k++) {
          const angle = (k * Math.PI) / 12;
          const u = x + 3 * Math.cos(angle),
            v = y + 3 * Math.sin(angle);
          const p = new V(a.xMm, a.yMm, a.heightMm);
          p.add(id === "tube" ? new V(u, v, -10) : new V(-10, u, v));
          assert.equal(
            new Raycaster(p, d, 0, 20).intersectObject(root).length,
            0,
          );
        }
      }
    dispose(root);
  }
});

test("the expanded beam folds twice, enters the objective and focuses at the sample", () => {
  const {
    paths: [beam],
    trap: { light, issue, image, stiffness },
  } = run(tweezers().reverse());
  assert.equal(issue + image, "");
  assert.equal(light.wavelengthNm, 658);
  assert.equal(light.powerMw, 40);
  assert(Math.abs(fieldUm - 130) < 1);
  assert(Math.abs(beam.radii[3] / beam.radii[1] - 5) < 0.02);
  for (const id of ["lower", "upper", "splitter", "objective", "stage"]) {
    const { xMm, yMm, heightMm } = kitPart(id);
    assert(
      beam.path.some(
        (p) =>
          Math.hypot(
            p.x - xMm,
            p.y - (id === "stage" ? kitPart("objective").yMm : yMm),
            p.z - heightMm,
          ) < 0.001,
      ),
      id,
    );
  }
  assert(stiffness > 0);
  assert.equal(solve("laser", { trapMw: 20 }).stiffness, stiffness / 2);
  assert.equal(solve("laser", { trapMw: 20, laserOff: true }).stiffness, 0);
  assert(Math.abs(solve("stage", { xMm: 162.501 }).slideOffsetUm.x - 1) < 1e-8);
  assert(solve("short", { lensShiftMm: 5 }).focus < -3);
  assert(Math.abs(solve("upper", { yawRad: 0.001 }).y) > 2);
  assert(Math.abs(solve("lower", { pitchRad: 0.002 }).x) > 10);
  assert.equal(solve("laser", { yawRad: 0.01 }).stiffness, 0);
  const blocker = {
    ...standardAssembly("direct", "Photodiode", 115),
    xMm: 337.5,
    yMm: 162.5,
  };
  assert.equal(trapOptics([...tweezers(), blocker]).stiffness, 0);
});

test("a filter attenuates the trap and a pickoff sends real power to a detector", () => {
  const part = (optic, yMm, rotationRad) => ({
    ...standardAssembly("direct", optic, 115),
    xMm: 437.5,
    yMm,
    rotationRad,
  });
  const items = tweezers();
  const baseline = run(items);
  const filter = part("ND", 162.5, -Math.PI / 2);
  const attenuated = run([...items, { ...filter, opticalDensity: 1 }]);
  assert.ok(
    Math.abs(attenuated.trap.stiffness / baseline.trap.stiffness - 0.1) < 1e-9,
  );
  assert.equal(
    run([...items, { ...filter, optic: "Excitation" }]).trap.stiffness,
    0,
  );
  const detector = part("Photodiode", 237.5, Math.PI);
  const pickoff = part("Pickoff", 162.5, -Math.PI / 4);
  const split = run([...items, pickoff, detector]);
  assert.ok(
    Math.abs(split.trap.stiffness / baseline.trap.stiffness - 0.96) < 1e-9,
  );
  assert.equal(split.sensors[0].powerMw, 1.6);
  assert.equal(split.readings[1].incidentMw, split.sensors[0].powerMw);
});

test("camera and trapping paths fail independently", () => {
  for (const id of [
    "laser",
    "driver",
    "long",
    "short",
    "lower",
    "upper",
    "splitter",
  ]) {
    const t = without(id);
    assert.equal(t.stiffness, 0, id);
    assert.equal(t.image, "", id);
  }
  for (const id of ["camera", "lamp", "led", "tube"]) {
    const t = without(id);
    assert(t.image, id);
    assert(t.stiffness > 0, id);
  }
  assert(without("stop").glare);
  assert(!without("motorX").motorX);
  assert(solve("camera", { cameraShiftMm: 4 }).focalPlane > 2);
  assert.equal(solve("stage", { xMm: 187.5 }).stiffness, 0);
});

test("both ports of each turning mirror expose the traced ellipse and follow the adjusters", () => {
  for (const id of ["upper", "lower"]) {
    const a = kitPart(id);
    const { root, update } = makeAssembly(a, true);
    root.updateMatrixWorld(true);
    const { point } = cagePlane(a);
    const sign = id === "upper" ? 1 : -1;
    for (const d of [new V(sign, 0, 0), new V(0, 0, sign)]) {
      const edge = turningBlock.clearRadius - 0.1;
      for (const offset of [-edge, 0, edge]) {
        const p = point.clone().addScaledVector(d, -32);
        p.add(new V(d.z, 0, -d.x).multiplyScalar(offset));
        const [visible] = new Raycaster(p, d).intersectObject(root);
        const traced = nearest(p, d, 60, [a]);
        assert.equal(visible.object.name, "mirror");
        assert.equal(traced.hit, a);
        assert(Math.abs(visible.distance - traced.distance) < 1e-6);
      }
      const outside = point.clone().addScaledVector(d, -32);
      outside.y += turningBlock.clearRadius + 0.1;
      assert.equal(nearest(outside, d, 60, [a]).kind, "Turning mirror housing");
    }
    const tilted = { ...a, yawRad: 0.007, pitchRad: -0.005, rotationRad: 0.4 };
    update(tilted);
    const normal = root.getObjectByName("mirror").getWorldDirection(new V());
    assert(Math.abs(normal.dot(cagePlane(tilted).normal)) > 1 - 1e-10);
    dispose(root);
  }
});

test("the Z micrometer moves the slide and each adjustable optic has two attached knobs", () => {
  for (const a of tweezers()) {
    const { root, knobs, update } = makeAssembly(a, false);
    if (a.kit === "stage") {
      const next = adjustKnob(a, "trapZUm")(2 * Math.PI, "rad", false);
      assert.equal(next.trapZUm, 150);
      update(next);
      const deck = root.getObjectByName("mount").getObjectByName("optic");
      assert.equal(deck.position.z, 0.15);
      const dial = root.getObjectByName("trapZUm");
      const start = dial.getWorldPosition(new V());
      update({ ...next, trapXUm: 6000, trapYUm: -6000 });
      assert.deepEqual(
        dial.getWorldPosition(new V()).sub(start).toArray(),
        [6, -6, 0],
      );
      assert.deepEqual(deck.getWorldPosition(new V()).toArray(), [
        a.xMm + 6,
        a.yMm - 6,
        0.15,
      ]);
    }
    if (["upper", "lower", "laser"].includes(a.kit)) {
      assert.deepEqual(knobs.map((k) => k.key).sort(), ["pitchRad", "yawRad"]);
      assert(knobs.every((k) => k.group.parent && k.group.children.length));
    }
    dispose(root);
  }
});

test("Stokes drag, diffusion, capture and escape respond to the stage and sample", () => {
  const t = solve();
  assert(Math.abs(t.diffusion - 0.145) < 0.001);
  assert.equal(solve("stage", { viscosityMpaS: 2 }).diffusion, t.diffusion / 2);
  assert(
    Math.abs(solve("stage", { beadUm: 1 }).diffusion / t.diffusion - 3) < 1e-8,
  );
  const b = { x: 0, y: 0, z: 0 };
  const step = (state, v) =>
    moveBead(b, state, { x: v / 30, y: 0, z: 0 }, 1 / 30, 0, () => 0);
  for (let i = 0; i < 30; i++) assert(step(t, 20));
  assert(Math.abs(b.x * t.stiffness - 20 * t.drag) < 1e-8);
  assert(!step(t, 300));
  const off = solve("laser", { trapMw: 0 });
  b.x = 0;
  assert(!step(off, 30));
  assert.equal(b.x, 1);
  const cream = solve("stage", { cream: true });
  b.x = 0;
  assert(step(cream, 0));
  for (let i = 0; i < 30; i++) step({ ...cream, stiffness: 0 }, 0);
  assert(b.z > 1.5);
});
