import { test } from "node:test";
import assert from "node:assert/strict";
import { assemblyFor, lineOct, michelson, oct } from "../src/builder.ts";
import { defaultTable, sensor } from "../src/catalog.ts";
import { trace, traceBranches, traceFree } from "../src/interference.ts";
import { kitPart, kitTable } from "../src/kit.ts";
import { lineImage } from "../src/line-oct.ts";
import { scan } from "../src/oct.ts";
import { defaults } from "../src/source.ts";

const filter = (xMm, bandNm) => ({
  ...assemblyFor("Excitation", "BA1/M"),
  xMm,
  yMm: 237.5,
  rotationRad: Math.PI / 2,
  bandNm,
});
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, `${x} ≠ ${y}`);

test("stacked filters pass the intersection once and a dichroic sends each wavelength to one port", () => {
  const source = {
    ...michelson()[2],
    yMm: 237.5,
    light: { ...defaults, bandwidthNm: 10 },
  };
  const a = filter(187.5, [400, 532]),
    b = { ...filter(262.5, [400, 532]), optic: "Emission" };
  near(traceFree(source, [a, b], defaultTable).weight, 0.5);
  b.bandNm = [533, 600];
  assert.equal(traceFree(source, [a, b], defaultTable).stop, "Emission filter");
  const splitter = {
    ...a,
    optic: "Dichroic",
    bandNm: [530, 534],
    rotationRad: Math.PI / 4,
  };
  const [red, blue] = traceBranches(source, [splitter], defaultTable);
  near(red.weight, blue.weight);
  near(red.exit.x, 1);
  near(blue.exit.y, 1);
  assert.ok(red.weight > 0.3 && red.weight < 0.4);
});

test("disjoint spectral bands cannot interfere at a screen", () => {
  const rig = michelson().slice(0, 5);
  rig[2].light = { ...defaults, bandwidthNm: 20 };
  rig.push(
    { ...filter(287.5, [450, 532]), rotationRad: 0, yMm: 262.5 },
    { ...filter(362.5, [532, 600]), yMm: 187.5 },
  );
  const { a, b, overlap } = trace(rig);
  near(a.weight, 0.125);
  near(b.weight, 0.125);
  near(overlap.magnitude, 0);
});

test("a swept filter gates the beat without scaling in-band samples", () => {
  const items = oct();
  const before = scan(items).signal;
  items.push(filter(187.5, [850, 900]));
  const { signal } = scan(items);
  for (let i = 0; i < signal.length; i++) {
    const nm =
      1 / ((1 - i / (signal.length - 1)) / 865 + i / (signal.length - 1) / 835);
    near(signal[i], nm >= 850 ? before[i] : 0);
  }
});

test("a line camera loses only the filtered spectral columns", () => {
  const items = lineOct();
  items.push(filter(137.5, [850, 900]));
  const beams = traceBranches(items[0], items, defaultTable);
  const image = lineImage(
    items.find((a) => a.optic === "Camera"),
    beams,
  );
  const cols = sensor.columns;
  assert.ok(image.peak > 0);
  assert.ok(image.raw.every((value, i) => i % cols > cols / 3 || value === 0));
  assert.ok(
    image.raw.some((value, i) => i % cols > (2 * cols) / 3 && value > 0),
  );
});

test("detector filters integrate the surviving spectrum even when the center misses", () => {
  const source = {
    ...michelson()[2],
    yMm: 237.5,
    light: { ...defaults, wavelengthNm: 848, sweepNm: 20, linearK: false },
  };
  const sensor = { ...filter(262.5), optic: "Bucket" };
  const read = (...parts) =>
    traceFree(source, [...parts, sensor], defaultTable);
  near(read().weight, 0.4);
  near(read(filter(187.5, [841, 854])).weight, 0.2);
  assert.equal(read(filter(187.5, [840, 846])).stop, "Detector filter");
  source.light.wavelengthNm = 548;
  sensor.optic = "TimeCamera";
  near(read().weight, 0.3);
});

test("the cage dichroic separates a sweep and its rejection filter blocks the trap laser", () => {
  const splitter = kitPart("splitter");
  const source = {
    ...michelson()[2],
    xMm: 237.5,
    yMm: splitter.yMm,
    heightMm: splitter.heightMm,
    rotationRad: Math.PI,
    light: { ...defaults, wavelengthNm: 605, sweepNm: 20, linearK: false },
  };
  const [low, high] = traceBranches(source, [splitter], kitTable);
  near(low.weight, 0.5);
  near(high.weight, 0.5);
  near(high.exit.z, -1);
  source.light.sweepNm = 0;
  assert.equal(traceBranches(source, [splitter], kitTable).length, 1);
  source.xMm = splitter.xMm;
  source.light = { ...defaults, wavelengthNm: 658, elevationDeg: 90 };
  assert.equal(
    traceFree(source, [kitPart("stop")], kitTable).stop,
    "Laser rejection filter",
  );
});
