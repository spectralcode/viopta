import { test } from "node:test";
import assert from "node:assert/strict";
import { adaptiveOct, aoTable, nextPart, placement } from "../src/builder.ts";
import { snap, useTable, defaultTable } from "../src/catalog.ts";
import { adaptiveImage, pixels } from "../src/adaptive.ts";
import { adaptivePaths } from "../src/interference.ts";
import { parseProject, serializeProject } from "../src/project.ts";

function setup(t) {
  useTable(aoTable);
  t.after(() => useTable(defaultTable));
  const items = adaptiveOct();
  const part = (id) => items.find((a) => a.optic === id);
  return { items, part, read: () => adaptiveImage(items) };
}

test("AO OCT builds from individual assemblies on the metric grid and reopens without the example", (t) => {
  const { items, read } = setup(t);
  const assemblies = [];
  for (let i = 0; i < items.length; i++) {
    const a = nextPart("AO spectral OCT", assemblies, 105);
    if (!a) break;
    assemblies.push(...placement(a));
  }
  assert.equal(assemblies.length, items.length);
  for (const a of assemblies) {
    const p = snap(a, a.xMm, a.yMm, "grid");
    assert.equal(p.xMm, a.xMm);
    assert.equal(p.yMm, a.yMm);
  }
  const file = serializeProject({
    assemblies,
    measurement: "AO spectral OCT",
    beamHeightMm: 105,
    table: aoTable,
  });
  const project = parseProject(file);
  assert(!project.example);
  assert.deepEqual(
    adaptiveImage(project.assemblies.reverse()).depth,
    read().depth,
  );
});

test("folded OCT reference returns through the same fiber and a 100 µm stage motion moves the peak by 200 µm", (t) => {
  const { items, read, part } = setup(t);
  const paths = adaptivePaths(items);
  const ref = paths.find((b) => b.receiver === part("Reference"));
  assert.equal(ref.route.filter((a) => a.optic === "DelayMirror").length, 12);
  assert(paths.some((b) => b.receiver === part("Probe")));
  assert.equal(
    paths.filter((b) => b.receiver?.optic === "Photodiode").length,
    2,
  );
  const a = read();
  assert.equal(pixels, 2048);
  assert(a.raw.every((x) => Number.isFinite(x) && x >= 0));
  assert(a.peak > 0 && Math.abs(a.peakMm - 0.613) < 0.002);
  for (const stage of items.filter((a) => a.stageMm !== undefined))
    stage.stageMm = 0.1;
  assert(Math.abs(read().peakMm - a.peakMm + 0.2) < 0.002);
  part("ND").opticalDensity = 2;
  assert(read().peak < a.peak * 0.15);
  part("DelayMirror").heightMm += 25;
  assert.equal(read().peak, 0);
});

test("the flip mirror selects one source and the wavefront sensor requires a real return", (t) => {
  const { items, part, read } = setup(t);
  const dm = part("DM"),
    corrected = read();
  dm.pitchRad = 0.001;
  assert.equal(read().peak, 0);
  dm.pitchRad = 0;
  dm.correctionPct = 0;
  assert(read().peak < corrected.peak * 0.3);
  part("Flip").flipOut = true;
  const flat = read();
  assert(flat.sensor && !flat.peak && !flat.raw.some(Boolean));
  assert(
    Math.abs(flat.rms - 0.27) < 0.001 && Math.abs(flat.strehl - 0.11) < 0.005,
  );
  dm.correctionPct = 100;
  const held = read();
  assert.equal(held.rms, 0.064);
  assert(Math.abs(held.strehl - 0.78) < 0.005);
  part("Shack").heightMm += 5;
  assert(!read().sensor);
  part("Shack").heightMm -= 5;
  part("HalfWave").plateDeg = 45;
  assert(!read().sensor);
  part("Flip").flipOut = false;
  assert.deepEqual(read().depth, corrected.depth);
  assert.equal(
    adaptiveImage(items.filter((a) => a.optic !== "Spectrometer")).peak,
    0,
  );
});

test("axial and lateral controls move the sampled section and preserve fiber coupling", (t) => {
  const { items, read, part } = setup(t);
  const a = read();
  part("DM").defocusUm = -20;
  assert(Math.abs(read().focusUm + 20) < 0.5);
  part("Wheel").wheelD = 1;
  assert(Math.abs(read().focusUm) > 200);
  part("Wheel").wheelD = 0;
  part("DM").defocusUm = 0;
  part("Eye").membraneUm = 200;
  assert(Math.abs(read().peakMm - a.peakMm - 0.0532) < 0.003);
  const galvos = items.filter((a) => a.optic === "Galvo");
  for (const g of galvos) g.scanDeg = 1;
  const b = read();
  assert(b.peak > 0 && Math.abs(b.x) > 0.5 && Math.abs(b.y) > 0.35);
  assert.notDeepEqual(a.section, b.section);
  part("DM").heightMm += 20;
  assert.equal(read().peak, 0);
});
