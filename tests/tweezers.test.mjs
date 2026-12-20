import { test } from "node:test";
import assert from "node:assert/strict";
import {
  automaticMeasurement,
  exampleLayout,
  nextPart,
} from "../src/builder.ts";
import { fitsTable, overlaps, snap, standardAssembly } from "../src/catalog.ts";
import { dispose, makeAssembly } from "../src/hardware.ts";
import { kitIds, kitPart, kitTable, tweezers } from "../src/kit.ts";
import { adjustKnob } from "../src/knobs.ts";
import { parseProject, serializeProject } from "../src/project.ts";
import { fieldUm, moveBead, trapOptics } from "../src/trap.ts";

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
    assert.deepEqual(snap(part, part.xMm, part.yMm, "grid", kitTable), part);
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

test("the expanded beam folds twice, enters the objective and focuses at the sample", () => {
  const { beam, light, issue, image, stiffness } = trapOptics(
    tweezers().reverse(),
  );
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

test("the Z micrometer moves the slide and each adjustable optic has two attached knobs", () => {
  for (const a of tweezers()) {
    const { root, knobs, update } = makeAssembly(a, false);
    if (a.kit === "stage") {
      const next = adjustKnob(a, "trapZUm")(2 * Math.PI, "rad", false);
      assert.equal(next.trapZUm, 150);
      update(next);
      assert.equal(root.getObjectByName("trapZUm").position.z, 114);
      assert.equal(
        root.getObjectByName("mount").getObjectByName("optic").position.z,
        0.15,
      );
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
