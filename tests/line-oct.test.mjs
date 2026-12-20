import { test } from "node:test";
import assert from "node:assert/strict";
import {
  lineOct,
  nextPart,
  automaticMeasurement,
  alignmentDiffuser,
} from "../src/builder.ts";
import { traceBranches, traceFree } from "../src/interference.ts";
import { parseProject, serializeProject } from "../src/project.ts";
import { lineImage, cameraPower } from "../src/line-oct.ts";
import { makeAssembly, dispose } from "../src/hardware.ts";
import { sensor } from "../src/spectral.ts";
import { standardAssembly } from "../src/catalog.ts";

const near = (a, b, tolerance = 1e-7) =>
  assert.ok(Math.abs(a - b) < tolerance, `${a} vs ${b}`);
const optic = (items, id) => items.find((a) => a.optic === id);
const capture = (items) => {
  const beams = traceBranches(optic(items, "Source"), items);
  const camera = optic(items, "Camera");
  return {
    beams,
    power: cameraPower(camera, beams),
    ...lineImage(camera, beams),
  };
};

test("a centered beam splits at the knife edge and retraces from a hollow roof", () => {
  const source = {
    ...standardAssembly("direct", "Source", 105),
    yMm: 62.5,
    rotationRad: Math.PI / 2,
  };
  const send = (id) =>
    traceBranches(source, [source, standardAssembly("direct", id, 105)]);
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
    assert.deepEqual(
      b.route.slice(0, 4).map((a) => a.optic),
      ["Knife", "Roof", "Roof", "Knife"],
    );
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

test("the camera samples a stationary broadband source and a mirror moves the recovered depth one for one", () => {
  const items = lineOct();
  items.find((a) => a.role === "Sample").leaf = false;
  const before = capture(items);
  near(before.peakMm, 0.14, 0.003);
  items.find((a) => a.stageMm !== undefined).stageMm = 0.05;
  near(capture(items).peakMm, 0.09, 0.003);
  optic(items, "ND").opticalDensity = 2;
  const attenuated = capture(items);
  near(attenuated.power / before.power, 0.505);
  assert.ok(attenuated.peak < before.peak * 0.2);
  const withoutRef = capture(items.filter((a) => a.stageMm === undefined));
  assert.ok(withoutRef.raw.some((v) => v > 0));
  assert.equal(withoutRef.peak, 0);
  assert.match(withoutRef.status, /one arm/);
});

test("the galvo scans twice its mechanical angle and the return is descanned", () => {
  const items = lineOct();
  const start = capture(items);
  optic(items, "Galvo").scanDeg = 0.5;
  const moved = capture(items);
  near(Math.abs(moved.scanMm), 75 * Math.tan(Math.PI / 180));
  assert.notDeepEqual(moved.depth, start.depth);
  assert.equal(moved.status, "");
  const diffuser = alignmentDiffuser(items);
  const diffuse = capture([...items, diffuser]);
  assert.ok(diffuse.peak < moved.peak && diffuse.power < moved.power);
});

test("wavelength shifts the spot across the camera and a blocked slit cannot give a B-scan", () => {
  const items = lineOct();
  const source = items[0],
    camera = optic(items, "Camera");
  const spots = [833, 867].map((wavelengthNm) => {
    const beam = traceFree(
      { ...source, light: { ...source.light, wavelengthNm } },
      items,
      "TR",
      undefined,
      true,
    );
    assert.equal(beam.receiver, camera);
    return beam.spot;
  });
  assert.ok(spots[0].distanceTo(spots[1]) > 2);
  optic(items, "Slit").yMm += 1;
  const blocked = capture(items);
  assert.equal(blocked.power, 0);
  assert.equal(blocked.peak, 0);
  assert.ok(blocked.beams.some((b) => b.stop === "Slit blades"));
});
