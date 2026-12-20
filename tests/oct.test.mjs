import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import {
  overlaps,
  replaceAssembly,
  rotate,
  snap,
  travel,
  turnAssembly,
} from "../src/catalog.ts";
import { oct } from "../src/builder.ts";
import { dispose, makeAssembly } from "../src/hardware.ts";
import { scan } from "../src/oct.ts";

function near(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≠ ${expected}`);
}

test("two right-angle folds bring both arms to each balanced detector head", () => {
  const rig = oct();
  for (const a of rig) {
    assert.ok(travel(a).fits);
    assert.deepEqual(snap(a, a.xMm, a.yMm), a);
    assert.ok(
      !overlaps(
        a,
        rig.filter((b) => a !== b),
      ),
    );
  }
  const { plus, minus } = scan(rig);
  for (const { a, b, screen } of [plus, minus]) {
    for (const arm of [a, b]) {
      assert.equal(arm.lost, 0);
      near(arm.spot.distanceTo(screen), 0);
    }
    const legs = b.path
      .slice(1)
      .map((p, i) => p.clone().sub(b.path[i]).normalize());
    near(legs[1].dot(legs[2]), 0);
    near(legs[2].dot(legs[3]), 0);
    near(a.opticalLength - b.opticalLength, 0.4);
    near(a.weight, 0.04 / 8);
    near(b.weight, 1 / 4);
  }
  near(plus.b.exit.dot(minus.b.exit), 0);
});

test("a detector before the first splitter absorbs the input only once", () => {
  const rig = oct();
  Object.assign(rig[6], { xMm: 187.5, yMm: 237.5, rotationRad: -Math.PI / 2 });
  const { plus, minus, plusMw, minusMw, peakMm } = scan(rig);
  for (const arm of [plus.a, plus.b, minus.a, minus.b]) {
    assert.equal(arm.path.length, 2);
    near(arm.spot.x, 187.5);
    assert.equal(arm.splitIndex, 0);
  }
  near(plusMw, rig[1].light.powerMw, 0.001);
  near(minusMw, 0);
  assert.equal(peakMm, null);
});

test("the side and back of a detector block the sample arm without collecting light", () => {
  const rig = oct();
  const head = rig[7];
  head.yMm = 312.5;
  for (const [rotationRad, y] of [
    [Math.PI, 283.5],
    [Math.PI / 2, 299.5],
  ]) {
    head.rotationRad = rotationRad;
    const { plus, minus, plusMw, minusMw, peakMm } = scan(rig);
    for (const arm of [plus.a, minus.a]) {
      near(arm.spot.y, y);
      assert.equal(arm.centerLoss, "Detector − housing");
      assert.equal(arm.returnIndex, 0);
    }
    near(plusMw, 1.25, 0.001);
    near(minusMw, 0);
    assert.equal(peakMm, null);
  }
  head.rotationRad = 0;
  const front = scan(rig);
  near(front.plus.a.spot.y, head.yMm);
  near(front.minusMw, 2.5, 0.001);
  assert.equal(front.peakMm, null);
  head.xMm += 2;
  const partial = scan(rig);
  assert.ok(partial.minusMw > 0 && partial.minusMw < front.minusMw);
  head.xMm += 50;
  const clear = scan(rig);
  near(clear.peakMm, 0.2, 0.001);
  near(clear.minusMw, 0);
  near(clear.minus.a.spot.y, 0);
});

test("a detector body in the beam blocks it even when its disk is off the path", () => {
  const rig = oct();
  Object.assign(rig[6], { xMm: 282.5, yMm: 312.5 });
  const { plus, plusMw, peakMm } = scan(rig);
  near(plus.a.spot.y, 293.5);
  assert.equal(plus.a.centerLoss, "Detector + housing");
  near(plusMw, 0);
  assert.equal(peakMm, null);
});

test("the reference arm stops at a moved head and swapped outputs reverse the difference", () => {
  const rig = oct();
  const initial = scan(rig);
  const moved = {
    ...rig[6],
    xMm: 337.5,
    yMm: 237.5,
    rotationRad: -Math.PI / 2,
  };
  const blocked = scan(replaceAssembly(rig, 6, moved));
  near(blocked.plus.b.spot.x, moved.xMm);
  near(blocked.plusMw, 2.5, 0.001);
  near(blocked.minusMw, 0.025, 0.001);
  assert.equal(blocked.peakMm, null);
  [rig[6].role, rig[7].role] = [rig[7].role, rig[6].role];
  const swapped = scan(rig);
  near(swapped.plusMw, initial.minusMw);
  near(swapped.minusMw, initial.plusMw);
  near(swapped.signal[0], -initial.signal[0]);
  near(swapped.peakMm, initial.peakMm);
});

test("one PT1 drives both mirror posts and changes the reference length twice as fast", () => {
  const rig = oct();
  const models = rig.slice(3, 5).map((a) => makeAssembly(a, false));
  assert.equal(
    models.filter((m) => m.root.getObjectByName("stageMm")).length,
    1,
  );
  for (const stageMm of [-12.7, 0.2, 1, 12.7]) {
    const moved = replaceAssembly(rig, 4, { ...rig[4], stageMm });
    const { plus, minus, peakMm, outOfRange } = scan(moved);
    assert.equal(outOfRange, false);
    for (const { a, b } of [plus, minus]) {
      near(a.opticalLength, 700.4);
      near(b.opticalLength, 700 + 2 * stageMm);
      assert.equal(b.lost, 0);
    }
    near(peakMm, Math.abs(0.2 - stageMm), 0.001);
    models.forEach(({ root, update }, i) => {
      update(moved[3 + i]);
      const p = root.getObjectByName("post").getWorldPosition(new Vector3());
      near(p.x, 437.5 + stageMm);
      near(p.y, 237.5 - 100 * i);
    });
  }
  const turned = replaceAssembly(rig, 3, turnAssembly(rig[3], 1));
  near(turned[4].rotationRad, -Math.PI / 4);
  const post = replaceAssembly(turned, 4, rotate(turned[4], 0.1, true));
  near(post[4].rotationRad, -Math.PI / 4 + 0.1);
  assert.deepEqual(post[3], turned[3]);
  for (const { root } of models) dispose(root);
});

test("sweep timing changes beat frequency while k resampling preserves depth", () => {
  const rig = oct(),
    light = rig[1].light;
  const first = scan(rig);
  assert.deepEqual(
    [light.wavelengthNm, light.sweepNm, light.sweepRateKhz],
    [850, 30, 20],
  );
  near(first.sweepUs, 50);
  near(first.beatMhz, (0.4 * 1e6 * (1 / 835 - 1 / 865)) / 50);
  near(first.peakMm, 0.2, 0.001);
  light.sweepRateKhz = 40;
  light.dutyPercent = 50;
  light.linearK = false;
  light.reverse = true;
  const next = scan(rig);
  near(next.beatMhz, 4 * first.beatMhz);
  near(next.peakMm, 0.2, 0.001);
  near(next.signal.at(-1), first.signal[0]);
  light.samplesPerSweep = 512;
  const aliased = scan(replaceAssembly(rig, 3, { ...rig[3], stageMm: 12 }));
  assert.ok(aliased.outOfRange);
  assert.equal(aliased.peakMm, null);
});

test("balanced subtraction cancels a lone arm and loses contrast under tilt", () => {
  const rig = oct();
  const initial = scan(rig);
  near(initial.plusMw + initial.minusMw, 5 * (0.5 + 0.04 / 4), 0.002);
  rig[3].yawRad = 0.001;
  assert.ok(
    Math.max(...scan(rig).profile) < 0.05 * Math.max(...initial.profile),
  );
  rig[3].yawRad = 0;
  rig[0].reflectivity = 0;
  const dark = scan(rig);
  near(dark.plusMw, dark.minusMw);
  near(Math.max(...dark.signal), 0);
  assert.equal(dark.peakMm, null);
  rig[1].light.enabled = false;
  assert.equal(scan(rig).plusMw, 0);
});
