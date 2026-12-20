import { readFileSync } from "node:fs";
import { optics } from "../src/catalog.ts";
import assert from "node:assert/strict";

// Optional local comparison. Never feed downloaded files into the public build.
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
  const profile = optics[id].profile;
  console.log(id, "viopta minus local file (mm)", {
    radius: profile.radiusMm - 1 / curvature,
    thickness: profile.thicknessMm - thicknessMm,
  });
}
