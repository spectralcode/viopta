import test from "node:test";
import assert from "node:assert/strict";
import {
  automaticMeasurement,
  ghostImaging,
  nextPart,
} from "../src/builder.ts";
import { fitsTable, overlaps, travel } from "../src/catalog.ts";
import { ghostImage, ghostPixels } from "../src/ghost.ts";
import { traceBranches } from "../src/interference.ts";
import { parseProject, serializeProject } from "../src/project.ts";

function paths(items) {
  return traceBranches(
    items.find((a) => a.optic === "Source"),
    items,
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
    assert.ok(fitsTable(next) && travel(next).fits && !overlaps(next, items));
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
  assert.ok(image.trueRate > image.accidentalRate * 50);
  assert.ok(Math.max(...read(items)) > 0.5);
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
  camera.exposureS = 150;
  assert.equal(expose(items).trueRate, good.trueRate);
  assert.deepEqual(
    expose(items).matches,
    good.matches.map((n) => n / 2),
  );
  camera.delayPs = 0;
  assert.ok(expose(items).trueRate < 1e-6);
  assert.equal(expose(items).accidentalRate, good.accidentalRate);
  camera.delayPs = 1167;
  camera.gatePs = 5000;
  assert.ok(expose(items).accidentalRate > 9 * good.accidentalRate);
  camera.gatePs = 50;
  assert.ok(expose(items).trueRate < good.trueRate / 2);
  items[0].light.enabled = false;
  assert.equal(expose(items).trueRate, 0);
  items[0].light.enabled = true;
  items[0].light.wavelengthNm = 532;
  assert.equal(expose(items).trueRate, 0);
});
