import { beamCsv } from "../src/detector.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  examples,
  exampleLayout,
  exampleTable,
  michelson,
} from "../src/builder.ts";
import { defaultTable } from "../src/catalog.ts";
import { defaults } from "../src/source.ts";
import { simulate } from "../src/simulation.ts";
import { pattern, trace } from "../src/interference.ts";

test("the simulation returns transferable data for every example without editing the project", () => {
  for (const [name, measurement] of Object.entries(examples)) {
    const project = {
      assemblies: exampleLayout(name),
      measurement,
      table: exampleTable(name),
    };
    const original = structuredClone(project);
    const result = structuredClone(simulate(project));
    assert.deepEqual(project, original, name);
    assert.ok(result.readings.length, name);
    assert.ok(
      result.readings.every(
        (r) =>
          r.wavelengthNm > 0 &&
          r.lengthMm > 0 &&
          Number.isFinite(r.opticalPathLengthMm),
      ),
      name,
    );
    if (result.line)
      assert.equal(result.paths.length, result.readings.length + 2);
  }
});

test("copied screen fields reproduce the original detector at different zoom levels", () => {
  const assemblies = michelson();
  const expected = trace(assemblies);
  const { screens } = structuredClone(
    simulate({ assemblies, table: defaultTable }),
  );
  for (const spanMm of [25.4, 1, 0.05]) {
    const area = { spanMm, xMm: 0.02, zMm: 0 };
    const pixels = () => new Uint8ClampedArray(128 * 128 * 4);
    const a = pixels(),
      b = pixels();
    assert.equal(
      pattern(screens[0], a, 128, area),
      pattern(expected, b, 128, area),
    );
    assert.deepEqual(a, b);
  }
});

test("a free beam ends at its own table edge, independently of other projects", () => {
  const source = michelson().find((a) => a.optic === "Source");
  const input = { assemblies: [source], table: defaultTable };
  for (const width of [800, 600]) {
    const {
      readings: [beam],
    } = simulate({ ...input, table: { ...defaultTable, width } });
    assert.equal(beam.stop, "Table edge");
    assert.equal(beam.lengthMm, width - source.xMm);
    assert.equal(beam.opticalPathLengthMm, beam.lengthMm);
    assert.equal(beam.incidentMw, defaults.powerMw);
    // Independent Gaussian waist law in mm.
    const waist = defaults.diameterMm / 2;
    const range = (Math.PI * waist ** 2) / (defaults.wavelengthNm * 1e-6);
    assert.ok(
      Math.abs(
        beam.endWidthMm - 2 * waist * Math.hypot(1, beam.lengthMm / range),
      ) < 1e-9,
    );
    assert.equal(beam.endHeightMm, beam.endWidthMm);
  }
  source.light = { ...defaults, enabled: false };
  assert.deepEqual(simulate(input).readings, []);
});

test("beam readings use the modeled envelope and optical length before display rounding", () => {
  const assemblies = michelson();
  const input = { assemblies, table: defaultTable };
  const screen = () =>
    simulate(input).readings.filter((r) => r.stop === "Screen");
  const before = screen();
  assert.equal(before.length, 2);
  const stage = assemblies.find((a) => a.stageMm !== undefined);
  stage.stageMm = 0.000133;
  const after = screen();
  const changes = after.map(
    (r, i) => r.opticalPathLengthMm - before[i].opticalPathLengthMm,
  );
  assert.ok(Math.abs(Math.max(...changes) - 0.000266) < 1e-9);
  assert.equal(Math.min(...changes), 0);
  const [header, ...rows] = beamCsv(after).trim().split("\r\n");
  assert.equal(rows.length, 2);
  const column = header.split(",").indexOf("opticalPathLengthMm");
  for (const [i, row] of rows.entries())
    assert.equal(Number(row.split(",")[column]), after[i].opticalPathLengthMm);
  assert.equal(beamCsv([]), "");
});

test("confocal previews follow the optical path and preserve the final scan", () => {
  const assemblies = exampleLayout("Confocal microscope");
  const slide = assemblies.find((a) => a.optic === "Slide");
  const scan = (preview = false) =>
    simulate({ assemblies, table: defaultTable }, -1, preview).results[0];
  const final = scan();
  const live = scan(true);
  assert.equal(live.span, final.span);
  assert.ok(live.image.length < final.image.length);
  const pinhole = assemblies.find((a) => a.optic === "Pinhole");
  pinhole.offsetUm = 15;
  assert.ok(scan(true).signal < live.signal / 2);
  assert.ok(scan().signal < final.signal / 2);
  pinhole.offsetUm = 0;
  // Add a second lens between the tube lens and the pinhole.
  const tube = assemblies.find((a) => a.optic === "Generic");
  const extra = {
    ...tube,
    xMm: (tube.xMm + pinhole.xMm) / 2,
    focalLengthMm: 200,
  };
  assemblies.push(extra);
  assert.ok(scan(true).signal < live.signal / 2);
  assert.ok(scan().signal < final.signal / 2);
  extra.yMm += 50;
  assert.deepEqual(scan(true), live);
  assert.deepEqual(scan(), final);
  // A positive lateral translation moves the center of fluorescence right.
  function center({ image, span }) {
    const width = Math.sqrt(image.length);
    let sum = 0,
      moment = 0;
    for (let i = 0; i < image.length; i++) {
      sum += image[i];
      moment += (i % width) * image[i];
    }
    return (span * moment) / (sum * width);
  }
  slide.stageYUm = 10;
  assert.ok(Math.abs(center(scan(true)) - center(live) - 10) < 0.5);
});
