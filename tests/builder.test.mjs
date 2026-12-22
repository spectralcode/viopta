import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultTable,
  heightPlan,
  travel,
  mirrorOffsetMm,
  standardAssembly,
} from "../src/catalog.ts";
import { matchArms, nextPart } from "../src/alignment.ts";
import { michelson, oct, assemblyFor, placement } from "../src/builder.ts";
import {
  incident,
  pattern,
  trace,
  traceBranches,
} from "../src/interference.ts";
import { collectedPower, simulate } from "../src/simulation.ts";
import { balanced, scan } from "../src/oct.ts";
import { detectorScans } from "../src/microscope.ts";
import { parseProject, serializeProject } from "../src/project.ts";
import { alternatives, partList } from "../src/parts.ts";

test("batch height preview reuses compatible posts and leaves unreachable parts alone", () => {
  const items = michelson();
  const copy = structuredClone(items);
  const plan = heightPlan(items, 125);
  assert.equal(plan.moved, items.length);
  assert(plan.assemblies.every((a) => a.heightMm === 125 && travel(a).fits));
  assert.deepEqual(items, copy);
  const fixed = heightPlan(items, 300);
  assert.equal(fixed.moved, 0);
  assert.deepEqual(fixed.assemblies, items);
  assert(fixed.preview.every((line) => line.endsWith("out of range or fixed")));
  assert.equal(heightPlan(items, items[0].heightMm).moved, 0);
});

test("matching optical paths offers only feasible single-mirror moves and accounts for the stage", () => {
  const items = michelson();
  const original = structuredClone(items);
  const match = () => matchArms(items, defaultTable, items[4]);
  const options = match();
  assert.deepEqual(items, original);
  assert.equal(options.length, 1);
  const [{ mirror, next, residual }] = options;
  assert.equal(mirror, items[1]);
  assert.equal(next.yMm, 337.5);
  assert.ok(residual < 1e-9);
  items[1] = next;
  assert.deepEqual(match(), []);
  items[0].stageMm = 0.000133;
  const stage = match().find((o) => o.mirror === items[0]);
  assert.ok(Math.abs(stage.next.stageMm) < 1e-9);
  items[1].heightMm += 50;
  assert.deepEqual(match(), []);
});

test("replacing a mount support preserves the optic settings and alignment", () => {
  const lens = {
    ...standardAssembly("BA1/M", "Generic", 105),
    rotationRad: 0.1,
    baseRotationRad: 0.4,
    focalLengthMm: -50,
  };
  const direct = alternatives(lens, "mount").find((a) => a.base === "direct");
  const { post, postHolder } = standardAssembly("direct", "Generic", 105);
  assert.deepEqual(direct, { ...lens, base: "direct", post, postHolder });
  assert.ok(!partList(direct).some((p) => p.key === "base"));
  assert.ok(partList(lens).some((p) => p.key === "washers"));
});

function build(measurement) {
  let project = { beamHeightMm: 105, assemblies: [], measurement };
  for (let i = 0; i < 12; i++) {
    const a = nextPart(measurement, project.assemblies, 105);
    if (!a) return project.assemblies;
    project.assemblies.push(...placement(a));
    project = parseProject(serializeProject(project));
    assert.equal(project.measurement, measurement);
    assert.ok(!project.example);
  }
  assert.fail("Unfinished build");
}
const paths = (items) =>
  traceBranches(
    items.find((a) => a.optic === "Source"),
    items,
    defaultTable,
  );
function image(fields) {
  const pixels = new Uint8ClampedArray(128 * 128 * 4);
  pattern(fields, pixels, 128);
  return Buffer.from(pixels);
}

test("a guided polarization build distinguishes diagonal and circular light at equal power", () => {
  const assemblies = build("Polarization");
  const [source, quarter, half, splitter] = assemblies;
  const measure = () => simulate({ assemblies, table: defaultTable });
  const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, `${x} ≠ ${y}`);
  function check(horizontal) {
    const {
      polarization,
      sensors: [h, v],
    } = measure();
    near(polarization.horizontal, horizontal);
    near(h.powerMw, 5 * horizontal);
    near(v.powerMw, 5 * (1 - horizontal));
    return polarization;
  }
  const diagonal = check(0.5);
  near(diagonal.minor, 0);
  near(diagonal.angleDeg, 45);
  for (const angle of [0, 13.7, 45]) {
    half.plateDeg = angle;
    quarter.plateDeg = 0;
    check(Math.cos((2 * angle * Math.PI) / 180) ** 2);
    for (const sign of [-1, 1]) {
      quarter.plateDeg = sign * 45;
      const circle = check(0.5);
      near(circle.major, circle.minor);
      near(circle.phaseDeg, 90 * sign);
    }
  }
  half.plateDeg = 0;
  quarter.plateDeg = 22.5;
  near(check(0.75).minor, Math.sin(Math.PI / 8));
  source.light.enabled = false;
  assert.equal(measure().polarization, undefined);
  source.light.enabled = true;
  splitter.yMm += 75;
  assert.equal(measure().polarization, undefined);
});

test("a free Michelson matches the example and keeps working with one arm", () => {
  const items = build("Interferogram").reverse();
  const screen = items.find((a) => a.role === "Screen");
  const result = () => incident(screen, paths(items));
  const initial = image(result());
  assert.ok(initial.equals(image(trace(michelson()))));
  const stage = items.find((a) => a.stageMm !== undefined);
  stage.stageMm = 0.000133;
  assert.ok(!initial.equals(image(result())));
  items.splice(items.indexOf(stage), 1);
  assert.equal(result().count, 1);
  screen.rotationRad += Math.PI;
  assert.equal(result().count, 0);
});

test("OCT uses the physical balanced heads and the traveling reference pair", () => {
  const items = build("OCT signal").reverse();
  const read = () => {
    const beams = paths(items);
    const head = (role) =>
      incident(
        items.find((a) => a.role === role),
        beams,
        items.find((a) => a.optic === "Source"),
      );
    return balanced(head("Detector +"), head("Detector −"));
  };
  const expected = scan(oct()),
    initial = read();
  assert.ok(Math.abs(expected.peakMm - initial.peakMm) < 1e-8);
  assert.ok(
    initial.signal.every((x, i) => Math.abs(x - expected.signal[i]) < 1e-7),
  );
  for (const a of items) if (a.stageMm !== undefined) a.stageMm = 0.125;
  assert.ok(Math.abs(read().peakMm - 0.075) < 0.001);
  items.find((a) => a.role === "Detector +").yMm -= 75;
  assert.equal(read().plusMw, 0);
  assert.ok(read().minusMw > 0);
});

test("a user-built microscope produces a scan with or without the pinhole", () => {
  const items = build("Confocal image");
  const measure = () => detectorScans(paths(items)[0], items).scans[0];
  const closed = measure();
  assert.ok(closed.image && closed.signal > 0);
  items.splice(
    items.findIndex((a) => a.optic === "Pinhole"),
    1,
  );
  assert.ok(measure().signal > closed.signal);
});

test("a Mach-Zehnder with independent mirrors splits and recombines without a template", () => {
  const at = (a, xMm, yMm, rotationRad = 0) => ({
    ...a,
    xMm,
    yMm,
    rotationRad,
  });
  const cube = assemblyFor("Beam splitter", "direct", 105);
  const mirror = standardAssembly("direct", "PF10-03-P01", 105);
  const shift = +(mirrorOffsetMm / Math.sqrt(2)).toFixed(3);
  const screen = at(
    assemblyFor("Screen", "direct", 105),
    562.5,
    312.5,
    Math.PI / 2,
  );
  const diode = at(
    standardAssembly("direct", "Photodiode", 105),
    462.5,
    412.5,
    Math.PI,
  );
  const items = [
    screen,
    diode,
    at(cube, 462.5, 312.5),
    at(mirror, 162.5 - shift, 312.5 + shift, Math.PI / 4),
    at(mirror, 462.5 + shift, 112.5 - shift, (-3 * Math.PI) / 4),
    at(cube, 162.5, 112.5),
    at(standardAssembly("direct", "Source", 105), 62.5, 112.5),
  ];
  parseProject(serializeProject({ beamHeightMm: 105, assemblies: items }));
  const beams = paths(items);
  assert.equal(incident(screen, beams).count, 2);
  assert.ok(collectedPower(diode, beams).powerMw < 0.001);
  items[3].yawRad = 0.0007;
  assert.ok(collectedPower(diode, paths(items)).powerMw > 1);
});

test("shared hardware cannot be orphaned or duplicated in a saved layout", () => {
  const assemblies = oct();
  const check = () =>
    parseProject(serializeProject({ beamHeightMm: 105, assemblies }));
  check();
  assemblies.push({ ...assemblies[6], yMm: 62.5 });
  assert.throws(check);
  assemblies.pop();
  assemblies.splice(3, 1);
  assert.throws(check);
});
