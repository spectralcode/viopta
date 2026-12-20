import { test } from "node:test";
import assert from "node:assert/strict";
import { standardAssembly, starters, table } from "../src/catalog.ts";
import { confocal, michelson, oct } from "../src/builder.ts";
import { matchLabel, secondChannel } from "../src/channels.ts";
import { scan } from "../src/oct.ts";
import { parseProject, serializeProject } from "../src/project.ts";

function roundTrip(assemblies, example) {
  const project = { beamHeightMm: 101.2, example, assemblies };
  const file = serializeProject(project);
  const loaded = parseProject(file);
  assert.deepEqual(
    JSON.parse(JSON.stringify(loaded)),
    JSON.parse(JSON.stringify(project)),
  );
  assert.equal(serializeProject(loaded), file);
  return loaded.assemblies;
}

test("project files keep fine positions, signed focal lengths and bare supports", () => {
  roundTrip([]);
  for (const [, a] of starters) roundTrip([a]);
  roundTrip([
    {
      ...standardAssembly("BA1/M", "Generic", 105),
      xMm: 237.501,
      baseRotationRad: Math.PI / 7,
      rotationRad: -Math.PI / 5,
      focalLengthMm: -42.125,
    },
  ]);
});

test("sharing an edited Michelson leaves the other table and display preferences private", () => {
  const assemblies = michelson();
  assemblies.pop();
  Object.assign(assemblies[0], {
    optic: "PF10-03-M01",
    stageMm: 0.000133,
    yawRad: -0.000023,
  });
  assemblies[4].analyzerDeg = 37;
  const file = serializeProject({
    example: "Michelson",
    beamHeightMm: 105,
    assemblies,
    theme: "dark",
    workspace: { beamHeightMm: 95, assemblies: confocal() },
  });
  assert.deepEqual(JSON.parse(file), {
    format: "viota",
    version: 1,
    table,
    example: "Michelson",
    beamHeightMm: 105,
    assemblies: JSON.parse(JSON.stringify(assemblies)),
  });
  assert.equal(serializeProject(parseProject(file)), file);
});

test("both PT1 mirrors and the swept source reproduce the same balanced signal", () => {
  const items = oct();
  items[3].stageMm = items[4].stageMm = -0.125;
  Object.assign(items[1].light, {
    sweepNm: 52,
    reverse: true,
    linearK: false,
    samplesPerSweep: 1024,
  });
  const loaded = roundTrip(items, "Swept-source OCT");
  assert.deepEqual(scan(loaded).signal, scan(items).signal);
});

test("the confocal project preserves a second channel and a removed pinhole", () => {
  const items = secondChannel(matchLabel(confocal(), 561));
  const slide = items.find((a) => a.optic === "Slide");
  Object.assign(slide, { stageZUm: -15.1, focusUm: 1.3, scanWidthUm: 50 });
  items.splice(
    items.findIndex((a) => a.optic === "Pinhole"),
    1,
  );
  roundTrip(items, "Confocal microscope");
});

test("unsupported versions, invalid parts and broken stations cannot load", () => {
  const file = {
    format: "viota",
    version: 1,
    table,
    beamHeightMm: 105,
    example: "Swept-source OCT",
    assemblies: oct(),
  };
  const bad = (patch) =>
    assert.throws(() => parseProject(JSON.stringify({ ...file, ...patch })));
  assert.throws(() => parseProject("{"));
  for (const patch of [
    { format: "other" },
    { version: 2 },
    { table: { ...table, pitch: 20 } },
    { example: "constructor" },
    { beamHeightMm: null },
    { assemblies: file.assemblies.slice(1) },
  ])
    bad(patch);

  for (const [index, edit] of [
    [0, { base: "__proto__" }],
    [0, { post: 99 }],
    [0, { reflectivity: 2 }],
    [0, { bandNm: [400, "600"] }],
    [0, { bandNm: [600, 400] }],
    [0, { scanWidthUm: 55 }],
    [0, { pinholeUm: 101 }],
    [0, { xMm: -1 }],
    [0, { xMm: 112.5, yMm: 237.5 }],
    [1, { light: { ...file.assemblies[1].light, samplesPerSweep: 1e9 } }],
    [1, { light: undefined }],
    [2, { role: "Screen" }],
    [3, { stageMm: 0.1 }],
    [3, { optic: "missing" }],
    [3, { yawRad: "0" }],
    [4, { stageMm: undefined }],
  ]) {
    const assemblies = oct();
    Object.assign(assemblies[index], edit);
    bad({ assemblies });
  }
});
