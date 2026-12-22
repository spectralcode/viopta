import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3, Vector3 } from "three";
import { nextPart, alignmentDiffuser } from "../src/alignment.ts";
import { lineOct, automaticMeasurement } from "../src/builder.ts";
import {
  lensAlignment,
  traceBranches,
  traceFree,
} from "../src/interference.ts";
import { parseProject, serializeProject } from "../src/project.ts";
import { lineImage, cameraPower } from "../src/line-oct.ts";
import { defaults } from "../src/source.ts";
import { leafSection } from "../src/leaf.ts";
import { makeAssembly, dispose } from "../src/hardware.ts";
import { defaultTable, sensor, standardAssembly } from "../src/catalog.ts";

const near = (a, b, tolerance = 1e-7) =>
  assert.ok(Math.abs(a - b) < tolerance, `${a} vs ${b}`);
const optic = (items, id) => items.find((a) => a.optic === id);
const capture = (items, section) => {
  const beams = traceBranches(optic(items, "Source"), items, defaultTable);
  const camera = optic(items, "Camera");
  return {
    beams,
    power: cameraPower(camera, beams),
    ...lineImage(camera, beams, section),
  };
};

function sectionPower(image, from, to, start = 0, width = sensor.rows) {
  const step = image.rangeMm / (sensor.columns / 2);
  let power = 0;
  for (let z = Math.ceil(from / step); z * step < to; z++)
    for (let i = start; i < start + width; i++)
      power += image.depth[z * sensor.rows + i] ** 2;
  return power;
}

test("grating alignment uses the wavelength of the intercepted beam", () => {
  const source = standardAssembly("direct", "Source", 105);
  const blue = { ...source, xMm: 87.5, yMm: 87.5 };
  const red = {
    ...blue,
    yMm: 237.5,
    light: { ...defaults, wavelengthNm: 658 },
  };
  const part = {
    ...standardAssembly("direct", "Grating", 105),
    xMm: 212.5,
    yMm: red.yMm,
  };
  const angle = (...items) =>
    lensAlignment(items, defaultTable)(part).rotationRad;
  near(angle(blue, red), angle(red));
  assert.notEqual(angle(red), angle({ ...blue, yMm: red.yMm }));
});

test("a centered beam splits at the knife edge and retraces from a hollow roof", () => {
  const source = {
    ...standardAssembly("direct", "Source", 105),
    yMm: 62.5,
    rotationRad: Math.PI / 2,
  };
  const send = (id) =>
    traceBranches(
      source,
      [source, standardAssembly("direct", id, 105)],
      defaultTable,
    );
  const [left, right] = send("Knife");
  near(left.exit.x, -1);
  near(right.exit.x, 1);
  near(left.weight + right.weight, 1);
  const [back] = send("Roof");
  near(back.exit.y, -1);
  assert.equal(back.clipped, 0);
});

test("a guided line-field build fits the table and both arms reach the same 2D sensor", () => {
  const measurement = "Line-field OCT";
  let assemblies = [];
  assert.equal(lineOct().length, 18);
  for (const _ of lineOct()) {
    const next = nextPart(measurement, assemblies, 105);
    const { root } = makeAssembly(next, false);
    assert.ok(root.getObjectByName("screws").children.every((s) => s.visible));
    dispose(root);
    assemblies = parseProject(
      serializeProject({
        beamHeightMm: 105,
        assemblies: [...assemblies, next],
        measurement,
      }),
    ).assemblies;
  }
  assert.equal(nextPart(measurement, assemblies, 105), undefined);
  assert.equal(automaticMeasurement(assemblies), measurement);
  const { beams, raw, depth, status, rangeMm, lowNm, highNm } =
    capture(assemblies);
  assert.equal(status, "");
  const hits = beams.filter((b) => b.receiver);
  assert.equal(hits.length, 2);
  for (const b of hits) {
    assert.equal(b.receiver, optic(assemblies, "Camera"));
    assert.equal(b.route[0].optic, "Cylinder");
    assert.equal(b.route[1].role, "Beam splitter");
    assert(!b.route.some((a) => a.optic === "Knife" || a.optic === "Roof"));
    assert.equal(b.clipped, 0);
    assert.ok(b.vertical.radius > 50 * b.wave.radius);
    near(b.spot.x, b.receiver.xMm);
    near(b.spot.y, b.receiver.yMm);
  }
  assert.equal(raw.length, sensor.columns * sensor.rows);
  assert.equal(depth.length, raw.length / 2);
  assert.ok(raw.some((v) => v > 0) && depth.some((v) => v > 0));
  assert.ok(lowNm < 830 && highNm > 870 && rangeMm > 1);
});

test("the return relay and camera set the field of view independently of beam diameter", () => {
  const items = lineOct();
  const initial = capture(items);
  const magnification = (50 / 75) * (Math.hypot(25, 50) / 50);
  near(initial.spanMm, (sensor.rows * 0.01) / magnification);
  const source = optic(items, "Source");
  for (const diameter of [0.1, 2, 8]) {
    source.light.diameterMm = diameter;
    const scan = capture(items);
    near(scan.spanMm, initial.spanMm);
    assert.notEqual(scan.illuminationMm, initial.illuminationMm);
    if (diameter === 2)
      near(scan.illuminationMm, initial.illuminationMm / 2, 0.001);
  }
  source.light.diameterMm = 4;
  optic(items, "Camera").pixelUm = 6.5;
  near(capture(items).spanMm, initial.spanMm * 0.65);
  items.find((a) => a.focalLengthMm === 50).focalLengthMm = 60;
  assert.ok(capture(items).spanMm < initial.spanMm * 0.65);
});

test("the OCT leaf spans the vertical scan with its midrib along the table", () => {
  const sample = lineOct().find((a) => a.role === "Sample");
  const { root, update } = makeAssembly(sample, false);
  const leaf = root.getObjectByName("optic");
  const size = () =>
    new Box3().setFromObject(leaf, true).getSize(new Vector3());
  const { x, y, z } = size();
  assert.ok(x > z && z > y);
  update({ ...sample, rotationRad: Math.PI / 2 });
  near(size().y, x);
  near(size().z, z);
  dispose(root);
});

test("the same leaf section has a thicker vascular midrib and weaker deep interfaces", () => {
  const blade = leafSection(0, 0, true);
  const rib = leafSection(0, 0.21, true);
  const untreated = leafSection(0, 0);
  near(blade[0][0], 0);
  near(blade.at(-1)[0], 0.25);
  near(untreated[0][0], blade[0][0]);
  // Long scattered paths extend beyond the physical lower wall.
  assert.ok(untreated.some(([z]) => z > blade.at(-1)[0]));
  assert.ok(rib.at(-1)[0] - rib[0][0] > 0.4);
  for (const echoes of [blade, rib]) {
    near(
      echoes.reduce((sum, [, a]) => sum + a * a, 0),
      1,
    );
    assert.ok(Math.abs(echoes.at(-1)[1]) < echoes[0][1]);
    assert.ok(
      echoes.every(([z]) => z >= echoes[0][0] && z <= echoes.at(-1)[0]),
    );
  }
  assert.notDeepEqual(leafSection(0.04, 0), untreated);
  assert.deepEqual(leafSection(0, 0), untreated);
});

test("water infiltration reveals a localized deep midrib in the reconstructed B-scan", () => {
  const items = lineOct();
  const untreated = capture(items);
  items.find((a) => a.role === "Sample").infiltrated = true;
  const project = {
    assemblies: items,
    beamHeightMm: 105,
    measurement: "Line-field OCT",
  };
  const wet = capture(parseProject(serializeProject(project)).assemblies);
  near(wet.spanMm, untreated.spanMm);
  near(wet.leafExtentMm, untreated.leafExtentMm);
  assert.notDeepEqual(wet.raw, untreated.raw);
  assert.deepEqual(wet.depth, capture(items).depth);
  // Integrate 400–600 µm of optical depth over equal widths on and off the rib.
  const deep = (image, start) => sectionPower(image, 0.4, 0.6, start, 12);
  assert.ok(deep(wet, 44) > 5 * deep(untreated, 44));
  assert.ok(deep(wet, 44) > 5 * deep(wet, 70));
});

test("moving the sample lens trades surface signal for deeper leaf echoes", () => {
  const items = lineOct();
  items.find((a) => a.role === "Sample").infiltrated = true;
  optic(items, "Source").light.diameterMm = 8;
  const lens = capture(items).sampleLens;
  assert.equal(lens.focalLengthMm, 75);
  lens.yMm = 162.36;
  const surface = capture(items);
  lens.yMm -= 0.16;
  const deeper = capture(items);
  near(surface.focusMm, 0, 0.001);
  near(deeper.focusMm - surface.focusMm, 0.16, 0.001);
  near(deeper.spanMm, surface.spanMm);
  assert.notDeepEqual(deeper.raw, surface.raw);
  const shallow = (image) => sectionPower(image, 0, 0.2);
  const deep = (image) => sectionPower(image, 0.38, 0.6);
  assert.ok(shallow(deeper) < 0.75 * shallow(surface));
  assert.ok(deep(deeper) > 1.5 * deep(surface));
});

test("a point reflector broadens in the B-scan on either side of focus", () => {
  const items = lineOct();
  optic(items, "Camera").pixelUm = 2;
  // Use a bright calibration target to measure the width above shot noise.
  optic(items, "Source").light.powerMw = 50;
  const { sampleLens: lens, spanMm } = capture(items);
  const pitch = spanMm / sensor.rows;
  const point = (_, y) => [[0, Number(y > 0 && y < pitch)]];
  function measuredWidth(image) {
    const bin = Math.round(
      (image.peakMm * sensor.columns) / (2 * image.rangeMm),
    );
    const line = image.depth.subarray(
      bin * sensor.rows,
      (bin + 1) * sensor.rows,
    );
    return pitch * line.filter((a) => a ** 2 >= image.peak ** 2 / 2).length;
  }
  lens.yMm = 162.36;
  const surface = capture(items, point);
  const { wavelengthNm, diameterMm } = optic(items, "Source").light;
  const waist =
    (2 * wavelengthNm * 1e-6 * lens.focalLengthMm) / (Math.PI * diameterMm);
  near(
    surface.lateralMm,
    Math.sqrt(2 * Math.LN2 * (waist ** 2 + pitch ** 2 / 6)),
    0.0001,
  );
  near(measuredWidth(surface), surface.lateralMm, pitch);
  for (const shift of [-1, 1]) {
    lens.yMm = 162.36 + shift;
    const blurred = capture(items, point);
    near(measuredWidth(blurred), blurred.lateralMm, pitch);
    assert.ok(blurred.lateralMm > 2 * surface.lateralMm);
    assert.ok(blurred.peak < surface.peak);
    near(blurred.spanMm, surface.spanMm);
  }
  lens.yMm = 162.36;
  assert.deepEqual(capture(items, point).depth, surface.depth);
});

test("a far defocused leaf gives light on the camera without a false noise peak", () => {
  const items = lineOct();
  capture(items).sampleLens.yMm += 10;
  const faint = capture(items);
  assert.ok(faint.raw.some(Boolean));
  assert.equal(faint.peak, 0);
});

test("the camera samples a stationary broadband source and a mirror moves the recovered depth one for one", () => {
  const items = lineOct();
  items.find((a) => a.role === "Sample").leaf = false;
  const before = capture(items);
  near(before.peakMm, 0.14, 0.003);
  items.find((a) => a.stageMm !== undefined).stageMm = 0.05;
  const moved = capture(items);
  near(moved.peakMm, 0.09, 0.003);
  near(moved.focusMm, before.focusMm);
  near(moved.lateralMm, before.lateralMm);
  optic(items, "ND").opticalDensity = 2;
  const attenuated = capture(items);
  // The arms have slightly different spot sizes and slit transmissions.
  const sample = cameraPower(
    optic(items, "Camera"),
    moved.beams.filter((b) => b.octSample),
  );
  near((attenuated.power - sample) / (moved.power - sample), 0.01);
  assert.ok(attenuated.peak < before.peak * 0.2);
  const withoutRef = capture(items.filter((a) => a.stageMm === undefined));
  assert.ok(withoutRef.raw.some((v) => v > 0));
  assert.equal(withoutRef.peak, 0);
  assert.match(withoutRef.status, /one arm/);
});

test("the line camera spreads fixed power across wavelengths and resolves a narrower echo", () => {
  const items = lineOct();
  items.find((a) => a.role === "Sample").leaf = false;
  function scan(bandwidthNm) {
    optic(items, "Source").light.bandwidthNm = bandwidthNm;
    const { raw, depth, power } = capture(items);
    const profile = depth.filter((_, i) => i % sensor.rows === sensor.rows / 2);
    const peak = Math.max(...profile);
    const width = profile.filter((a) => a >= peak / 2).length;
    return { peak, width, power, total: raw.reduce((sum, v) => sum + v, 0) };
  }
  const narrow = scan(10),
    wide = scan(20);
  near(wide.total / narrow.total, 1, 0.01);
  near(wide.peak / narrow.peak, 1, 0.02);
  assert.ok(wide.width < narrow.width);
  const clipped = scan(150);
  assert.ok(clipped.total < wide.total / 2);
  near(clipped.power / wide.power, clipped.total / wide.total, 0.01);
});

test("the galvo sits on the post and only the rotor turns during a scan", () => {
  const a = optic(lineOct(), "Galvo");
  const { root, update } = makeAssembly(a, false);
  const box = (name) =>
    new Box3().setFromObject(root.getObjectByName(name), true);
  root.updateMatrixWorld(true);
  const body = box("scanner");
  near(body.max.z - body.min.z, 86, 0.02);
  near(body.min.z, a.heightMm - 16.2);
  near(body.max.x, a.xMm + 32);
  near(body.max.y, a.yMm + 30.5);
  near(box("mount").min.z, box("post").max.z);
  update({ ...a, scanDeg: 3 });
  root.updateMatrixWorld(true);
  assert.ok(body.equals(box("scanner")));
  near(root.getObjectByName("optic").rotation.z, a.rotationRad + Math.PI / 60);
  dispose(root);
});

test("the galvo reflects rays near each edge and clips the chamfered corner", () => {
  const a = optic(lineOct(), "Galvo");
  const ray = (x, z) => {
    const source = {
      ...standardAssembly("direct", "Source", a.heightMm + z),
      xMm: 100,
      yMm: a.yMm + x / Math.SQRT2,
      rotationRad: 0,
    };
    return traceFree(source, [source, a], defaultTable, true);
  };
  near(ray(8, 0).exit.y, -1);
  near(ray(0, 6).exit.y, -1);
  assert.equal(ray(8, 6).stop, "Scanner mount");
  assert.equal(ray(10, 0).stop, "Scanner mount");
});

test("the galvo scans twice its mechanical angle and the return is descanned", () => {
  const items = lineOct();
  const start = capture(items);
  optic(items, "Galvo").scanDeg = 0.5;
  const moved = capture(items);
  near(Math.abs(moved.scanMm), 75 * Math.tan(Math.PI / 180));
  near(moved.spanMm, start.spanMm);
  assert.notDeepEqual(moved.depth, start.depth);
  assert.equal(moved.status, "");
  const diffuser = alignmentDiffuser(items, defaultTable);
  const diffuse = capture([...items, diffuser]);
  near(diffuse.spanMm, start.spanMm);
  assert.ok(diffuse.beams.some((b) => b.receiver && b.route[0] === diffuser));
  assert.ok(diffuse.peak < moved.peak && diffuse.power < moved.power);
});

test("the slit passes half the power at a blade edge and clips the corresponding camera rows", () => {
  const items = lineOct(),
    slit = optic(items, "Slit");
  const aligned = capture(items);
  slit.yMm -= 0.015;
  const edge = capture(items);
  near(edge.power / aligned.power, 0.5, 0.001);
  near(edge.peak / aligned.peak, 0.5, 0.01);
  slit.yMm -= 0.001;
  const tail = capture(items);
  assert.ok(tail.power > 0 && tail.power < edge.power);
  slit.yMm += 0.016;
  slit.heightMm += 5;
  const raised = capture(items);
  near(raised.power / aligned.power, 0.5);
  for (const [i, value] of raised.depth.entries())
    if (i % sensor.rows < 60) assert.equal(value, 0);
  assert.ok(raised.peak > 0);
});

test("defocusing the slit suppresses high fringe frequencies before all light is lost", () => {
  const items = lineOct(),
    slit = optic(items, "Slit");
  items.find((a) => a.role === "Sample").leaf = false;
  const aligned = capture(items);
  slit.xMm += 25;
  const defocused = capture(items);
  assert.ok(defocused.power > 0 && defocused.power < 0.03 * aligned.power);
  assert.ok(defocused.raw.some(Boolean));
  assert.equal(defocused.peak, 0);
  assert.match(defocused.status, /Slit/);
  slit.slitUm = 500;
  assert.ok(capture(items).peak > 0);
  slit.xMm -= 25;
  near(capture(items).peak / aligned.peak, 1, 0.001);
});

test("clearing the holder restores unfiltered returns, including diffuse leaf echoes", () => {
  const items = lineOct(),
    slit = optic(items, "Slit");
  const aligned = capture(items);
  slit.yMm -= 25;
  const open = capture(items);
  const removed = capture(items.filter((a) => a !== slit));
  assert.match(open.status, /Unfiltered/);
  assert.deepEqual(open.raw, removed.raw);
  assert.deepEqual(open.depth, removed.depth);
  assert.ok(open.peak > 0);
  near(open.peakMm, aligned.peakMm);
  const tail = (image) =>
    image.depth
      .slice(
        Math.ceil((0.38 * sensor.columns) / (2 * image.rangeMm)) * sensor.rows,
      )
      .reduce((sum, a) => sum + a * a, 0);
  assert.ok(tail(open) > tail(aligned));
});

test("wavelength shifts the spot across the camera and a blocked slit cannot give a B-scan", () => {
  const items = lineOct();
  const source = items[0],
    camera = optic(items, "Camera");
  const spots = [833, 867].map((wavelengthNm) => {
    const beam = traceFree(
      { ...source, light: { ...source.light, wavelengthNm } },
      items,
      defaultTable,
      true,
      "TR",
    );
    assert.equal(beam.receiver, camera);
    return beam.spot;
  });
  assert.ok(spots[0].distanceTo(spots[1]) > 2);
  optic(items, "Slit").yMm -= 1;
  const blocked = capture(items);
  assert.equal(blocked.power, 0);
  assert.equal(blocked.peak, 0);
  assert.ok(!blocked.raw.some(Boolean) && !blocked.depth.some(Boolean));
  assert.ok(blocked.beams.some((b) => b.stop === "Slit blades"));
});
