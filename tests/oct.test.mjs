import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import {
  defaultTable,
  balancedReceiver,
  overlaps,
  replaceAssembly,
  rotate,
  snap,
  standardAssembly,
  travel,
  turnAssembly,
} from "../src/catalog.ts";
import { nextPart } from "../src/alignment.ts";
import { leafOct, oct, placement } from "../src/builder.ts";
import { parseProject, serializeProject } from "../src/project.ts";
import { glassIndex } from "../src/source.ts";
import { plotLine } from "../src/plot.ts";
import { dispose, makeAssembly } from "../src/hardware.ts";
import { scan } from "../src/oct.ts";
import { nearest } from "../src/interference.ts";

function near(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≠ ${expected}`);
}

test("matched lenses focus both Swept-source OCT 2 outputs on the balanced receiver", () => {
  const items = leafOct();
  const file = serializeProject({
    example: "Swept-source OCT 2",
    assemblies: items,
    beamHeightMm: 105,
  });
  const { assemblies } = parseProject(file);
  const { beams, plus, minus, plusPathMm, minusPathMm, maxBeatMhz } =
    scan(assemblies);
  assert.equal(plus.detector, minus.detector);
  near(plus.screen.distanceTo(minus.screen), 50.8);
  near(plusPathMm, 307.6 + (12.7 + 6.4) * (glassIndex(850) - 1));
  near(minusPathMm, plusPathMm, 0.00001);
  assert.notEqual(plus.a.route.at(-2), minus.a.route.at(-2));
  assert.ok(maxBeatMhz < 1);
  for (const { a, b, count, screen } of [plus, minus]) {
    assert.equal(count, 2);
    for (const path of [a, b]) {
      assert.equal(path.route.at(-2).optic, "LA1422");
      assert.ok(path.wave.radius < 0.02);
      near(path.spot.distanceTo(screen), 0);
      assert.equal(path.clipped, 0);
    }
    assert.equal(a.lensCount, 3);
    assert.equal(b.lensCount, 1);
    near(a.opticalLength - b.opticalLength, 0.24);
    near(b.weight, 10 ** -2.4 / 4);
  }
  assert.equal(beams.filter((b) => b.stop === "Optical isolator").length, 1);
  const withoutLens = scan(assemblies.filter((a) => a !== plus.a.route.at(-2)));
  assert.ok(withoutLens.plus.a.wave.radius > 0.8);
  near(withoutLens.plusPathMm, plusPathMm - 6.4 * (glassIndex(850) - 1));
  near(withoutLens.minusPathMm, minusPathMm);
  for (const a of items) {
    assert.ok(travel(a).fits);
    assert.ok(
      !overlaps(
        a,
        items.filter((b) => a !== b),
      ),
    );
    const { root } = makeAssembly(a, false);
    const screws = root.getObjectByName("screws");
    if (screws)
      assert.ok(
        screws.children.every((s) => s.visible),
        a.role ?? a.optic,
      );
    dispose(root);
  }
});

test("two steering mirrors on each side of the PT1 align the reference independently", () => {
  const items = leafOct();
  const { plus } = scan(items);
  const reference = plus.b.route.filter((a) => !plus.a.route.includes(a));
  const mirrors = reference.filter(
    (a) => a.centered || a.stageMm !== undefined,
  );
  assert.deepEqual(
    mirrors.map((a) => a.role ?? "steer"),
    ["steer", "steer", "Reference 1", "Reference 2", "steer", "steer"],
  );
  for (const mirror of mirrors.filter((a) => a.centered)) {
    mirror.yawRad = 0.001;
    const tilted = scan(items);
    for (const { a, b, screen } of [tilted.plus, tilted.minus]) {
      near(a.spot.distanceTo(screen), 0);
      assert.ok(b.spot.distanceTo(screen) > 0.08);
    }
    assert.equal(tilted.peakMm, null);
    mirror.yawRad = 0;
  }
  near(scan(items).peakMm, 0.12, 0.001);
});

test("leaf backscatter produces multiple peaks that follow the PT1 and ND filter", () => {
  const items = leafOct();
  const sample = items.find((a) => a.role === "Sample");
  const untreated = scan(items);
  sample.infiltrated = true;
  const initial = scan(items);
  near(initial.peakMm, 0.12, 0.001);
  const at = (result, z) => result.profile[Math.round(z / result.binMm)];
  const surface = at(initial, 0.12);
  near(untreated.peakMm, 0.12, 0.001);
  assert.ok(at(initial, 0.37) > 3 * at(untreated, 0.37));
  for (const z of [0.146, 0.225, 0.37])
    assert.ok(at(initial, z) > 0.1 * surface && at(initial, z) < surface);
  const stage = items.findIndex((a) => a.role === "Reference 1");
  const moved = scan(
    replaceAssembly(items, stage, {
      ...items[stage],
      stageMm: items[stage].stageMm + 0.05,
    }),
  );
  near(moved.peakMm, 0.07, 0.001);
  near(at(moved, 0.32) / at(initial, 0.37), 1, 0.1);
  const nd = items.find((a) => a.optic === "ND");
  nd.opticalDensity = 3.4;
  const dim = scan(items);
  near(dim.plus.b.weight / initial.plus.b.weight, 0.1);
  near(at(dim, 0.12) / at(initial, 0.12), Math.sqrt(0.1), 0.0001);
  sample.leaf = false;
  delete sample.infiltrated;
  assert.ok(at(scan(items), 0.37) < 1e-6);
  sample.reflectivity = 0;
  const dark = scan(items);
  near(dark.plusMw, dark.minusMw);
  assert.equal(dark.peakMm, null);
});

test("moving the shared detector and removing one steering mirror change physical hits", () => {
  const items = leafOct();
  const { plus, minus, plusMw, minusMw } = scan(items);
  const last = plus.a.route.findLast((a) => a.centered);
  last.yawRad = 0.005;
  const tilted = scan(items);
  near(tilted.plus.a.spot.distanceTo(plus.screen), 0.4, 0.01);
  near(tilted.minus.a.spot.distanceTo(minus.screen), 0);
  near(tilted.plusMw, plusMw);
  near(tilted.minusMw, minusMw);
  const removed = scan(items.filter((a) => a !== last));
  assert.equal(removed.plusMw, 0);
  assert.ok(removed.minusMw > 0);
  plus.detector.yMm += 5;
  const shifted = scan(items);
  assert.ok(shifted.plusMw + shifted.minusMw < 1e-7);
});

test("starting with a balanced receiver guides a complete editable leaf setup", () => {
  const items = [leafOct().find((a) => a.role === "Balanced detector")];
  const count = leafOct().length;
  for (let i = 0; i < count; i++) {
    const next = nextPart("OCT signal", items, 105);
    if (!next) break;
    items.push(...placement(next));
  }
  assert.equal(items.length, count);
  const { assemblies } = parseProject(
    serializeProject({ beamHeightMm: 105, assemblies: items }),
  );
  near(scan(assemblies).peakMm, 0.12, 0.001);
});

test("the balanced live plot spans both signs and centers zero", () => {
  const points = [
    { time: 0, value: -2 },
    { time: 1, value: 1 },
    { time: 2, value: 0 },
  ];
  const { path, scale, end } = plotLine(points, 2, true);
  near(scale, 2.2);
  assert.match(path, / 57\.27H.*V16\.36/);
  assert.equal(end, "30.00");
});

test("receiver bandwidth attenuates fast sweeps and the cube delay shifts the echo", () => {
  const rig = leafOct();
  const slow = scan(rig);
  rig[0].light.sweepRateKhz = 200;
  const fast = scan(rig);
  assert.ok(fast.maxBeatMhz > 1);
  assert.ok(Math.max(...fast.profile) < 0.6 * Math.max(...slow.profile));
  rig.find((a) => a.role === "Beam splitter").glassCube = false;
  near(scan(rig).pathDifferenceMm, 0.24 - 25.4 * (glassIndex(850) - 1));
});

test("two right-angle folds bring both arms to each balanced detector head", () => {
  const rig = oct();
  for (const a of rig) {
    assert.ok(travel(a).fits);
    assert.deepEqual(snap(a, a.xMm, a.yMm, defaultTable), a);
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
      assert.equal(arm.clipped, 0);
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

test("a nearer filter cannot inherit a balanced detector port", () => {
  const head = standardAssembly("direct");
  head.role = "Balanced detector";
  const filter = standardAssembly("direct", "ND");
  filter.xMm = head.xMm + balancedReceiver.spacingMm / 2;
  filter.yMm = 120;
  const start = new Vector3(filter.xMm, 40, head.heightMm);
  const ray = (...items) => nearest(start, new Vector3(0, 1, 0), 300, items);
  assert.equal(ray(head).port, "Detector +");
  assert.equal(ray(head, filter).hit, filter);
  assert.deepEqual(ray(head, filter), ray(filter, head));
});

test("a detector before the first splitter absorbs the input only once", () => {
  const rig = oct();
  Object.assign(rig[6], { xMm: 187.5, yMm: 237.5, rotationRad: -Math.PI / 2 });
  const { beams, plus, minus, plusMw, minusMw, peakMm } = scan(rig);
  assert.equal(beams.length, 1);
  assert.equal(plus.count, 1);
  assert.equal(minus.count, 0);
  assert.deepEqual(plus.a.route, [rig[6]]);
  assert.equal(plus.a.path.length, 2);
  near(plus.a.spot.x, 187.5);
  near(plusMw, rig[1].light.powerMw, 0.001);
  near(minusMw, 0);
  assert.equal(peakMm, null);
  rig[6].yMm += 8;
  const collar = scan(rig);
  assert.equal(collar.beams.length, 1);
  assert.equal(collar.beams[0].stop, "Detector + housing");
  assert.equal(collar.plus.count, 0);
  near(collar.plusMw + collar.minusMw, 0);
});

test("the metal rim stops a beam skimming either detector face", () => {
  const rig = oct();
  for (const [index, xMm, yMm, axis, edge] of [
    [7, 187.5, 237.25, "x", 181.5],
    [6, 262.25, 312.5, "y", 306.5],
  ]) {
    const head = { ...rig[index], xMm, yMm };
    const result = scan(replaceAssembly(rig, index, head));
    const hit = result.beams.find((beam) => beam.route.at(-1) === head);
    assert.equal(hit?.stop, head.role + " housing");
    near(hit.spot[axis], edge);
    assert.equal(hit.receiver, undefined);
    assert.equal(result.peakMm, null);
    if (index === 7) near(result.plusMw + result.minusMw, 0);
  }
});

test("a standalone photodetector blocks the OCT input across its housing", () => {
  const head = {
    ...standardAssembly("BA1/M", "Photodiode", 105),
    xMm: 187.5,
    yMm: 262.5,
  };
  const rig = [...oct(), head];
  const blocked = scan(rig);
  assert.equal(blocked.beams.length, 1);
  assert.equal(blocked.beams[0].route.at(-1), head);
  assert.equal(blocked.beams[0].receiver, undefined);
  near(blocked.beams[0].spot.x, 168.5);
  near(blocked.plusMw + blocked.minusMw, 0);
  assert.equal(blocked.peakMm, null);
  head.yMm += 25;
  near(scan(rig).peakMm, 0.2, 0.001);
});

test("a grazing beam cannot pass through the rim or reach the recessed disk", () => {
  const rig = oct();
  const head = rig[7];
  head.xMm = 187.5;
  head.rotationRad = Math.PI + 0.06;
  for (const y of [236.7, 237.5]) {
    head.yMm = y;
    const { beams, plusMw, minusMw } = scan(rig);
    assert.equal(beams.length, 1);
    assert.equal(beams[0].stop, "Detector − housing");
    near(plusMw + minusMw, 0);
  }
  head.yMm = 235;
  near(scan(rig).peakMm, 0.2, 0.001);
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
    const { beams, plus, minus, plusMw, minusMw, peakMm } = scan(rig);
    const intercepted = beams.find((b) => b.route.at(-1) === head);
    near(intercepted.spot.y, y);
    assert.equal(intercepted.stop, "Detector − housing");
    assert.deepEqual(intercepted.route, [rig[2], head]);
    assert.equal(plus.count, 1);
    assert.equal(minus.count, 0);
    near(plusMw, 1.25, 0.001);
    near(minusMw, 0);
    assert.equal(peakMm, null);
  }
  head.rotationRad = 0;
  const front = scan(rig);
  near(front.minus.a.spot.y, head.yMm);
  near(front.minusMw, 2.5, 0.001);
  assert.equal(front.peakMm, null);
  head.xMm += 2;
  const partial = scan(rig);
  assert.ok(partial.minusMw > 0 && partial.minusMw < front.minusMw);
  head.xMm += 50;
  const clear = scan(rig);
  near(clear.peakMm, 0.2, 0.001);
  near(clear.minusMw, 0);
  assert.equal(clear.minus.count, 0);
  assert.equal(clear.beams.filter((b) => b.spot.y === 0).length, 2);
});

test("a detector body in the beam blocks it even when its disk is off the path", () => {
  const rig = oct();
  Object.assign(rig[6], { xMm: 282.5, yMm: 312.5 });
  const { beams, plus, plusMw, peakMm } = scan(rig);
  const intercepted = beams.find((b) => b.route.at(-1) === rig[6]);
  near(intercepted.spot.y, 293.5);
  assert.equal(intercepted.stop, "Detector + housing");
  assert.equal(plus.count, 0);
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
  assert.equal(blocked.plus.count, 1);
  near(blocked.plus.a.spot.x, moved.xMm);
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
      assert.equal(b.clipped, 0);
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
