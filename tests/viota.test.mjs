import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import {
  bases,
  michelson,
  optics,
  overlaps,
  snap,
  standardAssembly,
  travel,
  turnAssembly,
  footprint,
} from "../src/catalog.ts";
import { trace, pattern, throughLens } from "../src/interference.ts";

test("every mounted optic reaches the standard beam height with each support", () => {
  for (const id of Object.keys(optics))
    for (const base of Object.keys(bases)) {
      const a = standardAssembly(base, id, 105);
      assert.equal(travel(a).fits, true);
      assert.equal(travel(a).height, 105);
    }
});
test("post replacements preserve height or expose the closest limit", () => {
  const a = standardAssembly("BA1/M", "PF10-03-P01", 105);
  assert.equal(travel({ ...a, post: 40 }).height, 105);
  assert.deepEqual(travel({ ...a, post: 75 }), {
    min: 120.4,
    max: 145.4,
    height: 120.4,
    fits: false,
  });
  for (const heightMm of [95.4, 120.4])
    assert.equal(travel({ ...a, heightMm }).fits, true);
  assert.equal(travel({ ...a, heightMm: 120.5 }).fits, false);
  assert.equal(travel(standardAssembly("BA2/M", "LB1471", 270)).fits, false);
});
test("grid snapping respects table edges and touching bases", () => {
  const a = michelson()[0],
    b = snap(a, 0, 500);
  assert.equal(b.xMm, 37.5);
  assert.equal(b.yMm, 437.5);
  assert.equal(overlaps(snap(b, 87, 437), [b]), true);
  assert.equal(overlaps(snap(b, 112, 437), [b]), false);
});
test("turning the base carries the mount, bolt spacing and collision footprint", () => {
  const a = michelson()[0],
    b = turnAssembly(a, 1);
  assert.equal(b.rotationRad, 0);
  assert.equal(b.baseRotationRad, Math.PI / 2);
  assert.deepEqual(footprint(b), { width: 25, depth: 75 });
  assert.equal(snap(b, 0, 0).yMm, 37.5);
  const neighbor = { ...a, yMm: a.yMm + 25 };
  assert.equal(overlaps(a, [neighbor]), false);
  assert.equal(overlaps(b, [neighbor]), true);
  assert.equal(turnAssembly(b, -1).rotationRad, a.rotationRad);
});
function picture(result) {
  const size = 128,
    image = new Uint8ClampedArray(size * size * 4);
  pattern(result, image, size);
  return image;
}
test("aligned unequal arms produce circular fringes and two centered hits", () => {
  const result = trace(michelson());
  for (const arm of [result.a, result.b]) {
    assert.equal(arm.lost, 0);
    assert.equal(arm.hits.length, 317);
    assert.ok(arm.path.at(-1).distanceTo(result.screen) < 1e-8);
  }
  const pixels = picture(result);
  const samples = Array.from(
    { length: 35 },
    (_, x) => pixels[(64 * 128 + 64 + x) * 4 + 1],
  );
  assert.ok(Math.max(...samples) - Math.min(...samples) > 200);
  samples.forEach((g, i) =>
    assert.equal(g, pixels[((64 + i) * 128 + 64) * 4 + 1]),
  );
});
test("equal arm lengths remove the rings", () => {
  const rig = michelson();
  rig[1].yMm -= 50;
  const result = trace(rig);
  assert.ok(result.a.image.distanceTo(result.b.image) < 1e-8);
  const pixels = picture(result);
  assert.equal(
    pixels[(64 * 128 + 64) * 4 + 1],
    pixels[(64 * 128 + 92) * 4 + 1],
  );
});
test("mirror tilt doubles the angular deviation and shifts the pattern", () => {
  const rig = michelson();
  const initial = picture(trace(rig));
  rig[0].pitchRad = 0.001;
  const result = trace(rig);
  const exit = result.a.path.at(-1).clone().sub(result.a.path.at(-2));
  assert.ok(Math.abs(Math.atan2(-exit.z, -exit.y) - 0.002) < 1e-10);
  assert.notDeepEqual(initial, picture(result));
});
test("clipping can affect the edge while passing the center", () => {
  const rig = michelson();
  rig[2].divergenceMrad = 30;
  const { a } = trace(rig);
  assert.equal(a.centerLoss, "");
  assert.ok(a.lost > 0 && a.lost < a.total);
  assert.ok(a.losses.includes("Return at splitter"));
  rig[0].heightMm += 30;
  assert.equal(trace(rig).a.lost, a.total);
});
test("an opaque post before the beam splitter removes both contributions", () => {
  const rig = michelson();
  rig.push({
    ...standardAssembly("direct", undefined, 135),
    xMm: 212.5,
    yMm: 187.5,
  });
  const { a, b, screen } = trace(rig);
  for (const arm of [a, b]) {
    assert.equal(arm.lost, arm.total);
    assert.equal(arm.amplitude(screen), 0);
  }
});
test("Zemax singlets refract parallel light to their nominal focal lengths", () => {
  for (const [id, f] of [
    ["LB1471", 50],
    ["LB1676", 100],
  ]) {
    const a = standardAssembly("direct", id, 105);
    const p = new Vector3(a.xMm + 0.1, 0, 105),
      d = new Vector3(0, 1, 0);
    assert.ok(throughLens(p, d, a));
    assert.ok(Math.abs(-0.1 / d.x - f) < 1);
  }
});
