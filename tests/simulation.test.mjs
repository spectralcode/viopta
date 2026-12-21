import { beamCsv } from "../src/detector.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assemblyFor,
  examples,
  exampleLayout,
  exampleTable,
  michelson,
} from "../src/builder.ts";
import { defaultTable } from "../src/catalog.ts";
import { defaults, glassIndex } from "../src/source.ts";
import { inspectBeam, simulate } from "../src/simulation.ts";
import { scanPixels } from "../src/samples.ts";
import { pattern, trace } from "../src/interference.ts";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);

test("a thin lens focuses one or both axes with the expected waist and divergence", () => {
  const rig = michelson();
  const r = defaults.diameterMm / 2,
    theta = (defaults.wavelengthNm * 1e-6) / (Math.PI * r);
  const d = rig[5].xMm - rig[2].xMm,
    f = 100;
  // At the back focal plane the radius is f times the incident angular spread.
  const slope = Math.hypot(r / f, theta * (1 - d / f));
  for (const optic of ["Generic", "Cylinder"]) {
    const lens = { ...rig[5], optic, horizontal: true, focalLengthMm: f };
    const {
      paths: [p],
    } = structuredClone(
      simulate({ assemblies: [rig[2], lens], table: defaultTable }),
    );
    const plane = inspectBeam(p, d + f);
    near(plane.point.x, lens.xMm + f);
    near(plane.horizontal.diameterMm, 2 * f * theta);
    near(plane.horizontal.farFieldMrad, 1000 * slope);
    near(plane.horizontal.waistDiameterMm, (2 * r * theta) / slope);
    near(
      plane.vertical.diameterMm,
      optic === "Generic" ? 2 * f * theta : 2 * Math.hypot(r, (d + f) * theta),
    );
    const waist = inspectBeam(p, d + f + plane.horizontal.waistOffsetMm);
    near(waist.horizontal.diameterMm, plane.horizontal.waistDiameterMm);
    near(waist.horizontal.waistOffsetMm, 0);
    near(inspectBeam(p, d).horizontal.farFieldMrad, 1000 * theta);
  }
});

test("a slit gives the expected single-slit minima on an ordinary screen", () => {
  const part = (id, xMm) => ({
    ...assemblyFor(id, "BA1/M"),
    xMm,
    rotationRad: Math.PI / 2,
  });
  const source = {
    ...part("Source", 87.5),
    rotationRad: 0,
    light: { ...defaults, diameterMm: 3 },
  };
  const slit = part("Slit", 187.5),
    screen = part("Screen", 487.5);
  for (const width of [50, 100]) {
    slit.slitUm = width;
    const { a, screen: origin, horizontal } = trace([source, slit, screen]);
    const first =
      (source.light.wavelengthNm * 1e-3 * (screen.xMm - slit.xMm)) / width;
    function irradiance(order) {
      const field = a.field(
        origin.clone().addScaledVector(horizontal, first * order),
      );
      return field.re ** 2 + field.im ** 2;
    }
    const center = irradiance(0);
    assert.ok(Math.abs(irradiance(0.5) / center - 4 / Math.PI ** 2) < 0.02);
    for (const order of [-1, 1, 2])
      assert.ok(irradiance(order) < 0.003 * center);
    assert.ok(irradiance(1.43) > 0.03 * center);
    const fraction = (Math.sqrt(2 / Math.PI) * width) / 1500;
    assert.ok(Math.abs(a.transverse.power / fraction - 1) < 0.002);
    // Across a narrow slit the illumination follows the local Gaussian intensity.
    const shifted = { ...slit, yMm: slit.yMm + a.slit.radius / 2 };
    const moved = trace([source, shifted, screen]).a;
    assert.ok(
      Math.abs(moved.transverse.power / a.transverse.power - Math.exp(-0.5)) <
        0.001,
    );
  }
});

test("a standalone pinhole resolves Gaussian power below the original sampling pitch", () => {
  const source = { ...assemblyFor("Source", "direct"), xMm: 62.5 };
  const stop = {
    ...assemblyFor("Pinhole", "direct"),
    xMm: 262.5,
    yMm: source.yMm,
    rotationRad: Math.PI / 2,
  };
  const read = () =>
    simulate({ assemblies: [source, stop], table: defaultTable }).paths[0];
  for (const pinholeUm of [1, 5, 15, 50, 100]) {
    stop.pinholeUm = pinholeUm;
    const beam = read();
    const expected = -Math.expm1(-2 * (pinholeUm / 2000 / beam.radii[1]) ** 2);
    const power = beam.sections.at(-1).incidentMw;
    assert.ok(Math.abs(power / defaults.powerMw / expected - 1) < 0.01);
  }
  stop.pinholeUm = 5;
  const centered = read();
  stop.yMm += centered.radii[1] / 2;
  const shifted = read();
  assert.ok(
    Math.abs(
      shifted.sections.at(-1).incidentMw / centered.sections.at(-1).incidentMw -
        Math.exp(-0.5),
    ) < 1e-4,
  );
  near(shifted.sections[1].endMm, shifted.sections[0].endMm);
  near(shifted.path[2].y, stop.yMm);
});

test("a cylindrical lens focuses only one axis on the screen", () => {
  const rig = michelson();
  const lens = {
    ...assemblyFor("Cylinder", "BA1/M"),
    xMm: 212.5,
    yMm: rig[2].yMm,
    rotationRad: Math.PI / 2,
    horizontal: true,
    focalLengthMm: 100,
  };
  const screen = {
    ...rig[4],
    xMm: 312.5,
    yMm: lens.yMm,
    rotationRad: Math.PI / 2,
  };
  const { a, screen: p, horizontal } = trace([rig[2], lens, screen]);
  const peak = a.field(p).re;
  assert.ok(
    a.field(p.clone().addScaledVector(horizontal, 0.1)).re < peak * 1e-4,
  );
  const above = p.clone();
  above.z += 0.1;
  assert.ok(a.field(above).re > peak * 0.98);
});

test("glass contributes optical distance and splitter power changes only after the coating", () => {
  const rig = michelson();
  const {
    paths: [path],
  } = simulate({ assemblies: rig, table: defaultTable });
  const [entry, exit] = path.sections;
  const mid = (entry.endMm + exit.endMm) / 2;
  const glass = inspectBeam(path, mid);
  assert.equal(glass.medium, "glass");
  assert.equal(glass.horizontal, undefined);
  near(
    glass.opticalPathLengthMm,
    entry.endMm + (mid - entry.endMm) * glassIndex(defaults.wavelengthNm),
  );
  const splitter =
    rig.find((a) => a.role === "Beam splitter").xMm -
    rig.find((a) => a.optic === "Source").xMm;
  near(inspectBeam(path, splitter).incidentMw, defaults.powerMw);
  near(inspectBeam(path, splitter + 1).incidentMw, defaults.powerMw / 2);
});

test("the simulation returns transferable data for every example without editing the project", () => {
  for (const [name, measurement] of Object.entries(examples)) {
    const project = {
      assemblies: exampleLayout(name),
      measurement,
      table: exampleTable(name),
    };
    const original = structuredClone(project);
    const result = simulate(project);
    assert.deepEqual(structuredClone(result), result, name);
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
    const paths = result.paths.filter((p) => !p.guideNm);
    assert.equal(paths.length, result.readings.length);
    for (const [i, row] of result.readings.entries()) {
      const end = inspectBeam(paths[i], row.lengthMm);
      near(end.opticalPathLengthMm, row.opticalPathLengthMm);
      near(end.horizontal.diameterMm, row.endWidthMm);
      near(end.vertical.diameterMm, row.endHeightMm);
      assert.equal(end.incidentMw, row.incidentMw);
      if (row.incidentMw === null)
        assert.equal(inspectBeam(paths[i], 0).incidentMw, null);
    }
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

test("both photons use the project table when a detector is removed", () => {
  const assemblies = exampleLayout("Quantum ghost imaging").filter(
    (a) => a.optic !== "TimeCamera",
  );
  for (const depth of [600, 450]) {
    const { readings } = simulate({
      assemblies,
      table: { ...defaultTable, depth },
    });
    const open = readings.find((r) => r.stop === "Table edge");
    // 150 mm to the fold, then from y = 62.5 mm to the far edge.
    assert.equal(open.lengthMm, 150 + depth - 62.5);
  }
});

test("relative emission and retinal returns have no incident power in mW", () => {
  for (const [name, source] of [
    ["Confocal microscope", "Fluorescence"],
    ["Adaptive optics OCT", "Model eye"],
  ]) {
    const { readings } = simulate({
      assemblies: exampleLayout(name),
      table: exampleTable(name),
    });
    const [header, ...rows] = beamCsv(readings).trim().split("\r\n");
    const column = header.split(",").indexOf("incidentMw");
    assert.ok(readings.some((r) => r.source === source));
    for (const [i, r] of readings.entries()) {
      if (r.source === source) assert.equal(r.incidentMw, null);
      else assert.ok(r.incidentMw > 0);
      assert.equal(rows[i].split(",")[column], String(r.incidentMw ?? ""));
    }
  }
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

test("confocal scans track optics and stage motion at full resolution", () => {
  const assemblies = exampleLayout("Confocal microscope");
  const slide = assemblies.find((a) => a.optic === "Slide");
  const scan = () => {
    const result = simulate({ assemblies, table: defaultTable }).results[0];
    assert.equal(result.image.length, scanPixels ** 2);
    return result;
  };
  const original = scan();
  const pinhole = assemblies.find((a) => a.optic === "Pinhole");
  pinhole.offsetUm = 15;
  assert.ok(scan().signal < original.signal / 2);
  pinhole.offsetUm = 0;
  // Add a second lens between the tube lens and the pinhole.
  const tube = assemblies.find((a) => a.optic === "Generic");
  const extra = {
    ...tube,
    xMm: (tube.xMm + pinhole.xMm) / 2,
    focalLengthMm: 200,
  };
  assemblies.push(extra);
  assert.ok(scan().signal < original.signal / 2);
  extra.yMm += 50;
  assert.deepEqual(scan(), original);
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
  assert.ok(Math.abs(center(scan()) - center(original) - 10) < 0.5);
});
