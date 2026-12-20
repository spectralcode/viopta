import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

// Extract only the two known symmetric singlets from Thorlabs sequential files.
const lenses = {};
for (const id of ["LB1471", "LB1676"]) {
  const bytes = readFileSync(`${process.argv[2]}/${id}.zmx`);
  const text = bytes.toString(bytes.includes(0) ? "utf16le" : "utf8");
  const [header, , front, back, ...rest] = text.split(/^SURF\s+\d+/m);
  const read = (block, key) =>
    block.match(new RegExp("\\b" + key + "\\s+(\\S+)"))?.[1];
  assert.equal(read(header, "NAME"), id);
  assert.equal(read(header, "UNIT"), "MM");
  assert.equal(read(header, "MODE"), "SEQ");
  assert.equal(rest.length, 1);
  for (const face of [front, back]) {
    assert.equal(read(face, "TYPE"), "STANDARD");
    assert.equal(Number(read(face, "DIAM")), 12.7);
    assert.equal(Number(read(face, "CONI") ?? 0), 0);
  }
  const curvature = Number(read(front, "CURV"));
  assert(curvature > 0 && curvature === -Number(read(back, "CURV")));
  const thicknessMm = Number(read(front, "DISZ"));
  assert(thicknessMm > 0);
  const glass = read(front, "GLAS");
  assert.equal(glass, "N-BK7");
  lenses[id] = {
    glass,
    radiusMm: Number((1 / curvature).toFixed(8)),
    thicknessMm,
    diameterMm: Number(read(front, "DIAM")) * 2,
  };
}
writeFileSync("src/lenses.json", JSON.stringify(lenses, null, 2) + "\n");
