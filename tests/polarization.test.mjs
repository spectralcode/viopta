import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { assemblyFor, michelson, oct } from "../src/builder.ts";
import { defaultTable, overlaps } from "../src/catalog.ts";
import {
  beamPath,
  incident,
  lensAlignment,
  pattern,
  trace,
  traceBranches,
} from "../src/interference.ts";
import { scan } from "../src/oct.ts";
import { defaults } from "../src/source.ts";

const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-6, `${x} ≠ ${y}`);
const power = (fields) =>
  pattern(fields, new Uint8ClampedArray(128 * 128 * 4), 128);
const plate = (optic, xMm, yMm, plateDeg = 45) => ({
  ...assemblyFor(optic, "BA1/M"),
  xMm,
  yMm,
  plateDeg,
});
const quarter = defaults.wavelengthNm / 4e6;

test("both Michelson outputs conserve power as the stage shifts the phase", () => {
  const rig = michelson().slice(0, 5);
  rig[1].yMm = 337.5;
  const [stage, , source, , screen] = rig;
  // Collect the second output behind an ideal source without its housing.
  const back = {
    ...screen,
    xMm: 62.5,
    yMm: source.yMm,
    rotationRad: -Math.PI / 2,
  };
  const items = rig.filter((a) => a !== source).concat(back);
  for (const fraction of [0, 0.5, 1, 2]) {
    stage.stageMm = fraction * quarter;
    const paths = traceBranches(source, items, defaultTable);
    const front = power(incident(screen, paths));
    near(front, defaults.powerMw * Math.cos((Math.PI * fraction) / 2) ** 2);
    near(front + power(incident(back, paths)), defaults.powerMw);
  }
});

test("double pass through a quarter-wave plate erases fringes and opposite analyzers restore complementary outputs", () => {
  const rig = michelson().slice(0, 5);
  rig[1].yMm = 337.5;
  const optic = lensAlignment(
    rig,
    defaultTable,
  )(plate("QuarterWave", 287.5, 262.5));
  assert.ok(!overlaps(optic, rig));
  rig.push(optic);
  function read(analyzerDeg) {
    rig[4].analyzerDeg = analyzerDeg;
    return power(trace(rig)) / defaults.powerMw;
  }
  for (const step of [0, 1]) {
    rig[0].stageMm = step * quarter;
    optic.optic = "QuarterWave";
    near(read(), 0.5);
    near(read(45), 0.5 * step);
    near(read(-45), 0.5 * (1 - step));
    optic.optic = "HalfWave";
    near(read(), 1 - step);
  }
});

test("a polarizing splitter separates both components and preserves their total power", () => {
  const source = michelson()[2];
  const split = lensAlignment(
    [source],
    defaultTable,
  )(plate("PBS", 287.5, source.yMm));
  const parts = [source, split];
  const weights = () =>
    traceBranches(source, parts, defaultTable).map((b) => b.weight);
  source.light = { ...defaults, polarizationDeg: 30 };
  const [vertical, horizontal] = weights();
  near(vertical, 0.25);
  near(horizontal, 0.75);
  source.light.polarizationDeg = 0;
  const wave = {
    ...plate("QuarterWave", 187.5, source.yMm),
    rotationRad: Math.PI / 2,
  };
  parts.push(wave);
  for (const w of weights()) near(w, 0.5);
  wave.optic = "Polarizer";
  for (const w of weights()) near(w, 0.25);
  wave.plateDeg = 90;
  for (const w of weights()) near(w, 0);
});

// McWilliam et al., Appendix B, Eqs. B11–B13 with the initial ray along X.
test("a four-mirror non-planar loop rotates linear polarization by π/2 − α", () => {
  for (const alpha of [0, Math.PI / 6, Math.PI / 4, Math.PI / 2]) {
    const beam = beamPath(new Vector3(), michelson()[2]);
    const d = new Vector3(1, 0, 0);
    for (const to of [
      new Vector3(-Math.cos(alpha), Math.sin(alpha), 0),
      new Vector3(0, 0, 1),
      new Vector3(0, 1, 0),
      new Vector3(1, 0, 0),
    ]) {
      beam.reflect(d.clone().sub(to).normalize(), d);
      near(d.distanceTo(to), 0);
    }
    near(beam.polarization.hr, Math.sin(alpha));
    near(beam.polarization.vr, Math.cos(alpha));
  }
});

test("a screen analyzer agrees with a separate polarizer after a mirror turn", () => {
  const [mirror, , source, , screen] = michelson();
  source.light = { ...defaults, polarizationDeg: 45 };
  const turn = {
    ...mirror,
    stageMm: undefined,
    centered: true,
    xMm: screen.xMm,
    rotationRad: (-3 * Math.PI) / 4,
  };
  const detector = { ...screen, rotationRad: Math.PI, yMm: 362.5 };
  for (const angle of [45, 15, -45]) {
    const polarizer = {
      ...plate("Polarizer", turn.xMm, 262.5, angle),
      rotationRad: Math.PI,
    };
    const builtIn = trace([source, turn, { ...detector, analyzerDeg: angle }]);
    const separate = trace([source, turn, polarizer, detector]);
    near(builtIn.a.weight, separate.a.weight);
    near(builtIn.a.weight, Math.cos(((45 + angle) * Math.PI) / 180) ** 2);
  }
  source.light.polarizationDeg = 0;
  turn.pitchRad = 0.01;
  detector.analyzerDeg = 90;
  const vertical = Math.sin(2 * turn.pitchRad) ** 2 / 2;
  near(trace([source, turn, detector]).a.weight, vertical / (1 - vertical));
});

test("orthogonal OCT returns keep both diode backgrounds but lose the beat", () => {
  const items = oct();
  assert.ok(Math.max(...scan(items).signal) > 0.1);
  items.push(plate("QuarterWave", 262.5, 312.5));
  const { plusMw, minusMw, signal } = scan(items);
  assert.ok(plusMw > 0 && minusMw > 0);
  assert.ok(signal.every((x) => Math.abs(x) < 1e-10));
});
