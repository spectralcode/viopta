import { test } from "node:test";
import assert from "node:assert/strict";
import { confocal, michelson } from "../src/catalog.ts";
import { makeAssembly, dispose } from "../src/hardware.ts";
import { adjustKnob, knobs } from "../src/knobs.ts";

test("a turn moves only the selected adjuster and rotates its 3D knob", () => {
  const [mirror] = michelson();
  const scope = confocal();
  for (const [part, travel] of [
    [mirror, { pitchRad: 1 / 650, yawRad: 1 / 650, stageMm: 0.635 }],
    [
      scope.find((a) => a.optic === "Slide"),
      { focusUm: 500, stageYUm: 500, stageZUm: 500 },
    ],
    [
      scope.find((a) => a.optic === "Pinhole"),
      { offsetUm: 50, verticalUm: 50 },
    ],
  ]) {
    const model = makeAssembly(part, false);
    assert.deepEqual(
      model.knobs.map((k) => k.key).sort(),
      Object.keys(travel).sort(),
    );
    for (const { key, group } of model.knobs) {
      const tilt = key.endsWith("Rad");
      const angle = tilt ? 1 : Math.PI / 2;
      const next = adjustKnob(part, key)(angle, "rad", false);
      assert.deepEqual(next, {
        ...part,
        [key]: tilt ? travel[key] : travel[key] / 4,
      });
      model.update(next);
      assert(Math.abs(group.rotation[tilt ? "y" : "z"] - angle) < 1e-10);
    }
    dispose(model.root);
  }
});

test("Shift scales new motion without jumping or losing small increments", () => {
  const turn = adjustKnob({}, "stageMm");
  assert.equal(turn(2 * Math.PI, "rad", false).stageMm, 0.635);
  assert.equal(turn(0, "rad", true).stageMm, 0.635);
  assert.equal(turn(Math.PI, "rad", true).stageMm, 0.6353175);
  assert.equal(turn(-1, "px", false).stageMm, 0.6303175);
  assert.equal(turn(1, "px", true).stageMm, 0.6303225);
  const focus = adjustKnob({}, "focusUm");
  for (let i = 0; i < 9; i++) focus(0.001, "rad", true);
  assert.equal(focus(0.001, "rad", true).focusUm, 0.01);
});

test("each knob stops at both limits and reverses immediately on a fine click", () => {
  for (const [key, { limit, step }] of Object.entries(knobs)) {
    const turn = adjustKnob({}, key);
    for (const sign of [-1, 1]) {
      assert.equal(turn(sign * 1000, "rad", false)[key], sign * limit);
      const back = sign * turn(-sign, "step", true)[key];
      assert(back < limit && back > limit - step, key);
    }
  }
});
