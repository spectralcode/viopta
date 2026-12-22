import test from "node:test";
import assert from "node:assert/strict";
import { nextPart } from "../src/alignment.ts";
import { automaticMeasurement, ghostImaging } from "../src/builder.ts";
import { defaultTable, fitsTable, overlaps, travel } from "../src/catalog.ts";
import { bins, ghostImage, ghostPixels } from "../src/ghost.ts";
import { traceBranches } from "../src/interference.ts";
import { parseProject, serializeProject } from "../src/project.ts";

function paths(items) {
  return traceBranches(
    items.find((a) => a.optic === "Source"),
    items,
    defaultTable,
  );
}
const expose = (items) => ghostImage(items, paths(items));
const read = (items, mode = "transmission") =>
  ghostPixels(expose(items), mode).image;

test("the guided ghost imaging build is an editable, saveable table", () => {
  const items = [];
  for (const part of ghostImaging()) {
    const next = nextPart("Ghost image", items, 105);
    assert.deepEqual(next, part);
    assert.ok(
      fitsTable(next, defaultTable) &&
        travel(next).fits &&
        !overlaps(next, items),
    );
    items.push(next);
  }
  assert.equal(automaticMeasurement(items), "Ghost image");
  assert.equal(nextPart("Ghost image", items, 105), undefined);
  Object.assign(
    items.find((a) => a.optic === "TimeCamera"),
    { gatePs: 250, delayPs: 950, exposureS: 60 },
  );
  Object.assign(
    items.find((a) => a.optic === "GhostLeaf"),
    { leafXUm: 50, leafYUm: -30 },
  );
  const project = {
    assemblies: items,
    beamHeightMm: 105,
    measurement: "Ghost image",
  };
  const file = serializeProject(project);
  assert.deepEqual(read(parseProject(file).assemblies), read(items));
  assert.throws(() =>
    parseProject(file.replace('"gatePs": 250', '"gatePs": -1')),
  );
});

test("the crystal and relays produce separate position-correlated optical paths", () => {
  const items = ghostImaging();
  const [pump, signal, idler] = paths(items);
  assert.deepEqual(
    [pump, signal, idler].map((b) => b.light.wavelengthNm),
    [401, 543, 1527],
  );
  assert.equal(signal.source.pair, idler.source.pair);
  assert.equal(signal.receiver.optic, "TimeCamera");
  assert.equal(signal.specimen, undefined);
  assert.equal(idler.receiver.optic, "Bucket");
  assert.equal(idler.specimen.part.optic, "GhostLeaf");
  assert.equal(idler.specimen.scale, -2);
  assert.ok(
    Math.abs(idler.specimen.radius * Math.sqrt(2 * Math.log(2)) - 14) < 0.2,
  );
  const image = expose(items);
  assert.equal(image.field, 275);
  assert.equal(Math.round(image.delay), 1167);
  // Fig. 1b compares the height of the 215 ps FWHM peak with the baseline.
  // Integrating a 500 ps gate includes more accidental counts than peak bins.
  const peak = image.trueRate / (Math.sqrt(2 * Math.PI) * (215 / 2.355));
  const baseline = image.accidentalRate / image.gatePs;
  assert.ok(peak / baseline > 70 && peak / baseline < 90);
  assert.ok(Math.max(...read(items)) > 0.5);
});

test("the circular field resolves two rows over a faint, uneven sorghum background", () => {
  const items = ghostImaging();
  const leaf = items.find((a) => a.optic === "GhostLeaf");
  const { matches, reference, singles, field } = expose(items);
  assert.equal(leaf.sorghum, true);
  assert.equal(singles[0], 0);
  assert.equal(matches[0], 0);
  const transmission = matches.map((n, i) => n / (reference[i] || 1));
  const middle = [];
  let left = 0,
    right = 0;
  transmission.forEach((value, i) => {
    const x = (((i % bins) + 0.5) / bins - 0.5) * field;
    if (!reference[i]) return;
    if (Math.abs(x) < 30) middle.push(value);
    if (x < -40 && value > 0.025) left++;
    if (x > 40 && value > 0.025) right++;
  });
  const mean = middle.reduce((s, n) => s + n, 0) / middle.length;
  assert.ok(mean > 0 && mean < 0.01);
  assert.ok(Math.max(...middle) - Math.min(...middle) > 0.003);
  assert.ok(left > 0 && right > 0);
  // Compare expected transmission before shot noise, including the faint background.
  const shift = 20;
  leaf.leafXUm = (shift * field) / bins;
  const moved = expose(items);
  for (let i = 0; i < reference.length; i++) {
    if (
      !reference[i] ||
      (i % bins) + shift >= bins ||
      !moved.reference[i + shift]
    )
      continue;
    const shifted = moved.matches[i + shift] / moved.reference[i + shift];
    assert.ok(Math.abs(shifted - transmission[i]) < 0.001);
  }
  // Files saved before the species selector used the fern.
  delete leaf.leafXUm;
  delete leaf.sorghum;
  const fern = expose(items);
  assert.match(fern.status, /Fern/);
  assert.notDeepEqual(fern.matches, matches);
  assert.deepEqual(fern.singles, singles);
});

test("correction subtracts the offset gate and divides the same counts by the open beam", () => {
  const exposure = expose(ghostImaging());
  const { raw, reference, background } = exposure;
  const center = (bins * bins + bins) / 2;
  for (let i = 0; i < raw.length; i++) {
    reference[i] = i % bins < bins / 2 ? 200 : 400;
    background[i] = 2;
    raw[i] = reference[i] * 0.01 + background[i];
  }
  const counts = ghostPixels(exposure, "pairs");
  const corrected = ghostPixels(exposure, "transmission");
  for (const i of [center - 12, center + 12]) {
    assert.ok(Math.abs(counts.image[i] * counts.max - raw[i]) < 1e-5);
    assert.ok(Math.abs(corrected.image[i] * corrected.max - 0.01) < 1e-6);
  }
  assert.deepEqual(ghostPixels(exposure, "pairs"), counts);
  reference.fill(0);
  assert.ok(!ghostPixels(exposure, "transmission").image.some(Boolean));
});

test("leaf contrast requires coincidences and the single-pixel detector", () => {
  const items = ghostImaging();
  const singles = read(items, "singles"),
    image = read(items);
  items.find((a) => a.optic === "GhostLeaf").leafXUm = 37;
  assert.notDeepEqual(read(items), image);
  assert.deepEqual(read(items, "singles"), singles);
  const open = items.filter((a) => a.optic !== "GhostLeaf");
  assert.ok(expose(open).trueRate > 50 * expose(items).trueRate);
  assert.deepEqual(read(open, "singles"), singles);
  for (const name of [
    "SPDC",
    "Dichroic",
    "TimeCamera",
    "Bucket",
    "PF10-03-P01",
  ]) {
    const broken = items.filter((a) => a.optic !== name);
    assert.equal(expose(broken).trueRate, 0, name);
  }
  assert.deepEqual(
    read(
      items.filter((a) => a.optic !== "Bucket"),
      "singles",
    ),
    singles,
  );
});

test("the camera samples a wider pump smoothly without changing the image scale", () => {
  const items = ghostImaging();
  items[0].light.diameterMm = 0.6;
  const { singles, field } = expose(items);
  assert.equal(field, 275);
  const size = Math.sqrt(singles.length);
  const center = (size / 2) * size + size / 2;
  for (let i = center; i < center + 10; i++)
    assert.ok(singles[i] >= singles[i + 1]);
  // Changing the last camera lens cannot change the bucket singles.
  const defocused = items.filter(
    (a) => !(a.optic === "Generic" && a.xMm === 312.5),
  );
  assert.equal(expose(defocused).bucketRate, expose(items).bucketRate);
  assert.ok(expose(defocused).trueRate < expose(items).trueRate / 10);
});

test("timing, pump and exposure control pair counts independently", () => {
  const items = ghostImaging(),
    camera = items.find((a) => a.optic === "TimeCamera");
  const good = expose(items);
  camera.exposureS = good.exposureS / 2;
  assert.equal(expose(items).trueRate, good.trueRate);
  assert.deepEqual(
    expose(items).matches,
    good.matches.map((n) => n / 2),
  );
  camera.delayPs = 0;
  assert.ok(expose(items).trueRate < 1e-6);
  assert.equal(expose(items).accidentalRate, good.accidentalRate);
  camera.delayPs = 1167;
  camera.gatePs = 15000;
  const wide = expose(items);
  assert.ok(Math.abs(wide.accidentalRate / good.accidentalRate - 30) < 0.001);
  assert.ok(wide.trueRate < good.trueRate * 1.01);
  camera.gatePs = 50;
  assert.ok(expose(items).trueRate < good.trueRate / 2);
  items[0].light.enabled = false;
  assert.equal(expose(items).trueRate, 0);
  items[0].light.enabled = true;
  items[0].light.wavelengthNm = 532;
  assert.equal(expose(items).trueRate, 0);
});
