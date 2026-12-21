import { test } from "node:test";
import assert from "node:assert/strict";
import {
  examples,
  exampleLayout,
  exampleTable,
  michelson,
} from "../src/builder.ts";
import { defaultTable } from "../src/catalog.ts";
import { defaults } from "../src/source.ts";
import { simulate } from "../src/simulation.ts";
import { pattern, trace } from "../src/interference.ts";

test("the simulation returns transferable data for every example without editing the project", () => {
  for (const [name, measurement] of Object.entries(examples)) {
    const project = {
      assemblies: exampleLayout(name),
      measurement,
      table: exampleTable(name),
    };
    const original = structuredClone(project);
    const result = structuredClone(simulate(project));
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
  }
  source.light = { ...defaults, enabled: false };
  assert.deepEqual(simulate(input).readings, []);
});
