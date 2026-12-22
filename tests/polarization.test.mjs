import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import {
  adaptiveOct,
  aoTable,
  assemblyFor,
  confocal,
  leafOct,
  lineOct,
  michelson,
  oct,
} from "../src/builder.ts";
import { defaultTable, overlaps } from "../src/catalog.ts";
import {
  beamPath,
  incident,
  lensAlignment,
  pattern,
  screenData,
  trace,
  traceBranches,
} from "../src/interference.ts";
import { polarizationOverlap } from "../src/polarization.ts";
import { defaults, sld } from "../src/source.ts";
import { simulate } from "../src/simulation.ts";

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

test("screens sum three coherent fields but add independent sources in power", () => {
  const rig = michelson(),
    source = rig[2],
    screen = rig[4];
  const beam = traceBranches(source, rig, defaultTable).find(
    (b) => b.receiver === screen,
  );
  const power = (...beams) =>
    pattern(incident(screen, beams), new Uint8ClampedArray(128 * 128 * 4), 128);
  const p = power(beam);
  assert(p > 0);
  near(power(beam, beam, beam), 9 * p);
  const other = {
    ...beam,
    source: { ...source },
    light: { ...beam.light, wavelengthNm: 633 },
  };
  const data = screenData(incident(screen, [beam, beam, other]));
  assert.deepEqual(
    data.lights.map((light) => light.wavelengthNm),
    [532, 633],
  );
  assert.equal(data.pairs.length, 1);
  near(power(beam, beam, { ...beam, source: { ...source } }), 5 * p);
  const delayed = {
    ...beam,
    opticalLength: beam.opticalLength + beam.light.wavelengthNm * 5e-7,
  };
  near(power(beam, beam, delayed), p);
});

test("a finite passband changes screen coherence at a 10 µm delay", () => {
  const rig = michelson(),
    source = rig[2],
    screen = rig[4];
  const beam = traceBranches(source, rig, defaultTable).find(
    (b) => b.receiver === screen,
  );
  const light = { ...defaults, bandwidthNm: 25 },
    a = { ...beam, light, passband: [529, 542] };
  const area = { spanMm: 1e-5, xMm: 0, zMm: 0 };
  const power = (...beams) =>
    pattern(incident(screen, beams), new Uint8ClampedArray(4), 1, area);
  const b = { ...a, opticalLength: a.opticalLength + 0.01 };
  let norm = 0,
    integral = 0;
  for (let i = 0; i < 13000; i++) {
    const nm = 529 + (i + 0.5) / 1000;
    const w = Math.exp(
      -4 * Math.LN2 * ((nm - light.wavelengthNm) / light.bandwidthNm) ** 2,
    );
    norm += w;
    integral += w * Math.cos((2 * Math.PI * 10000) / nm);
  }
  assert(Math.abs(power(a, b) / (2 * power(a)) - 1 - integral / norm) < 0.0001);
});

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
  optic.plateDeg = 22.5;
  near(read(), (1 + Math.SQRT1_2) / 2);
  optic.plateDeg = 45;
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

test("the splitter sets reflection phase before the beams reach a detector", () => {
  const [, , source, cube] = michelson();
  const pickoff = {
    ...assemblyFor("Pickoff", "direct"),
    xMm: cube.xMm,
    yMm: cube.yMm,
    rotationRad: Math.PI / 4,
  };
  for (const [part, reflectance] of [
    [cube, 0.5],
    [pickoff, 0.04],
  ]) {
    const [t, r] = traceBranches(source, [source, part], defaultTable);
    near(r.weight, reflectance);
    near(t.weight + r.weight, 1);
    near(polarizationOverlap(r, t).phase, Math.PI / 2);
  }
});

test("the power scale is independent of the polarization of an emitter", () => {
  const [, , source] = michelson();
  const polarizer = {
    ...plate("Polarizer", 237.5, source.yMm, 0),
    rotationRad: Math.PI / 2,
  };
  for (const relativePower of [true, undefined]) {
    const read = (polarization) =>
      traceBranches(
        { ...source, relativePower, polarization },
        [polarizer],
        defaultTable,
        true,
      )[0];
    near(read(undefined).weight, 1);
    near(read(null).weight, 0.5);
    assert.equal(
      read(null).sections.at(-1).incidentMw,
      relativePower ? null : defaults.powerMw / 2,
    );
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

// Each plate is crossed twice. The return rotates by twice the fast axis angle.
for (const [build, xMm, yMm, rotationRad] of [
  [oct, 262.5, 312.5, 0],
  [leafOct, 187.5, 387.5, Math.PI / 2],
  [lineOct, 337.5, 337.5, Math.PI / 2],
  [adaptiveOct, 287.5, 437.5, Math.PI / 2],
])
  test(`${build.name} loses only interference as the returns become orthogonal`, () => {
    const assemblies = build();
    const table = build === adaptiveOct ? aoTable : defaultTable;
    const optic = {
      ...assemblyFor("QuarterWave", "direct"),
      xMm,
      yMm,
      rotationRad,
    };
    assert.ok(!overlaps(optic, assemblies));
    assemblies.push(optic);
    function capture(plateDeg) {
      optic.plateDeg = plateDeg;
      const { adaptive, line, receivers } = simulate({ assemblies, table });
      const { scan } = receivers;
      if (scan) {
        assert.ok(scan.plusMw > 0 && scan.minusMw > 0);
        if (plateDeg === 45) {
          assert.ok(scan.signal.every((x) => Math.abs(x) < 1e-10));
          assert.match(receivers.warnings.join(" "), /orthogonal/i);
        }
        return Math.max(...scan.profile);
      }
      const image = adaptive ?? line;
      assert.ok(image.raw.some((v) => v > 0));
      if (plateDeg === 45) assert.match(image.status, /orthogonal/i);
      return image.peak;
    }
    const aligned = capture(0);
    assert.ok(aligned > 0);
    // Line-field camera pixels include shot noise.
    const tolerance = build === lineOct ? 0.005 : 1e-6;
    assert.ok(Math.abs(capture(22.5) / aligned - Math.SQRT1_2) < tolerance);
    near(capture(45) / aligned, 0);
  });

test("AO OCT follows a polarized return reflected into the sample fiber", () => {
  const assemblies = adaptiveOct();
  const turn = assemblies.find((a) => a.yMm === 537.5 && a.xMm === 462.5);
  turn.optic = "PBS";
  delete turn.centered;
  const capture = () => simulate({ assemblies, table: aoTable }).adaptive;
  assert.ok(capture().peak > 0);
  assemblies.find((a) => a.optic === "SLD").light = {
    ...sld,
    polarizationDeg: 90,
  };
  assert.equal(capture().peak, 0);
});

test("a polarizing splitter sends half the unpolarized fluorescence to each detector", () => {
  const assemblies = confocal();
  const capture = () =>
    simulate({ assemblies, table: defaultTable }).results.map((s) => s.signal);
  const [total] = capture();
  const split = {
    ...assemblyFor("PBS", "direct"),
    xMm: 162.5,
    yMm: 212.5,
    rotationRad: Math.PI / 4,
  };
  const reflected = (part, yMm) => ({
    ...part,
    xMm: split.xMm,
    yMm,
    rotationRad: 0,
    baseRotationRad: 0,
  });
  assemblies.push(
    split,
    reflected(assemblies[7], 162.5),
    reflected(assemblies[8], 112.5),
  );
  const [a, b] = capture();
  assert.ok(total > 0);
  near(a / total, 0.5);
  near(b / total, 0.5);
});

test("AO OCT preserves phase, background and the sample field on both passes", () => {
  const assemblies = adaptiveOct();
  const wave = (yMm) => ({
    ...assemblyFor("QuarterWave", "direct"),
    xMm: 287.5,
    yMm,
    rotationRad: Math.PI / 2,
  });
  const ref = wave(437.5),
    sample = wave(537.5);
  assemblies.push(ref, sample);
  function capture(angle) {
    sample.plateDeg = angle;
    return simulate({ assemblies, table: aoTable }).adaptive;
  }
  const aligned = capture(0),
    blocked = capture(45),
    reversed = capture(90);
  assert.ok(aligned.peak > 0 && !blocked.section.some(Boolean));
  assert.notDeepEqual(aligned.raw, reversed.raw);
  // A π phase change inverts the fringes around the same incoherent background.
  for (let i = 0; i < aligned.raw.length; i++)
    near((aligned.raw[i] + reversed.raw[i]) / 2, blocked.raw[i]);
  ref.plateDeg = 45;
  near(capture(45).peak / aligned.peak, 1);
  assemblies.find((a) => a.optic === "SLD").light = {
    ...sld,
    polarizationDeg: 45,
  };
  sample.optic = ref.optic = "Polarizer";
  ref.plateDeg = 0;
  assert.ok(capture(0).peak > 0);
  assert.equal(capture(90).peak, 0);
});
