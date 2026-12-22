import { drawing, stlPart } from "../src/files.ts";
import { assemblyPlan } from "../src/parts.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fitLayout,
  standardAssembly,
  starters,
  defaultTable as table,
} from "../src/catalog.ts";
import {
  confocal,
  examples,
  exampleLayout,
  exampleTable,
  michelson,
  oct,
} from "../src/builder.ts";
import { matchLabel, secondChannel } from "../src/channels.ts";
import { scan } from "../src/oct.ts";
import { Vector3 as V, Ray, Raycaster, Mesh, SphereGeometry } from "three";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { makeAssembly, dispose } from "../src/hardware.ts";
import { nearest } from "../src/interference.ts";
import { footprint, rotate, overlaps } from "../src/catalog.ts";
import {
  mechanicalPart,
  parseProject,
  serializeProject,
} from "../src/project.ts";

function roundTrip(assemblies, measurement) {
  const project = { table, beamHeightMm: 101.2, measurement, assemblies };
  const file = serializeProject(project);
  const loaded = parseProject(file);
  assert.deepEqual(
    JSON.parse(JSON.stringify(loaded)),
    JSON.parse(JSON.stringify(project)),
  );
  assert.equal(serializeProject(loaded), file);
  return loaded.assemblies;
}

test("the screen and its backing stop rays at the rendered surfaces", () => {
  const part = michelson()[4];
  for (const angle of [0, 0.7]) {
    part.rotationRad = angle;
    const { root } = makeAssembly(part, false);
    root.updateMatrixWorld(true);
    const d = new V(Math.sin(angle), -Math.cos(angle), 0);
    for (const [x, z, kind] of [
      [0, 0, "Screen"],
      [0, 20, "Housing"],
      [16, 24, "Housing"],
      [17, 20, "clear"],
      [0, 26, "clear"],
    ]) {
      const p = new V(part.xMm, part.yMm, part.heightMm + z)
        .addScaledVector(d, -40)
        .add(new V(-d.y * x, d.x * x, 0));
      const hit = nearest(p, d, 80, [part]);
      const mesh = new Raycaster(p, d).intersectObject(root)[0];
      assert.equal(hit.kind, kind);
      assert(Math.abs(hit.distance - (mesh?.distance ?? 80)) < 1e-6);
    }
    dispose(root);
  }
});

test("custom parts survive saving, rotate and block rays at the rendered face", () => {
  const a = mechanicalPart("Spacer", 50, 20, 45);
  const [b] = roundTrip([rotate(a, Math.PI / 2)]);
  assert.deepEqual(footprint(b), { width: 20, depth: 50 });
  assert(overlaps(b, [{ ...a, xMm: a.xMm + 34 }]));
  const p = new V(0, a.yMm, 25),
    d = new V(1, 0, 0);
  for (const part of [a, b]) {
    const { root } = makeAssembly(part, false);
    root.updateMatrixWorld(true);
    const traced = nearest(p, d, 300, [part]);
    assert.equal(traced.kind, "Mechanical part");
    assert(
      Math.abs(
        traced.distance - new Raycaster(p, d).intersectObject(root)[0].distance,
      ) < 1e-6,
    );
    dispose(root);
  }
  assert.throws(() => mechanicalPart("<img>", 1, 1, 1));
  assert.throws(() => mechanicalPart("part", 0, 1, 1));
});
test("local STL keeps its triangles and open space in a saved project", () => {
  const data = new ArrayBuffer(134),
    view = new DataView(data);
  view.setUint32(80, 1, true);
  [0, 0, 0, 0, 20, 0, 10, 0, 20].forEach((v, i) =>
    view.setFloat32(96 + 4 * i, v, true),
  );
  const [part] = roundTrip([stlPart("Bracket", data)]);
  const ray = (y, z) =>
    nearest(new V(0, part.yMm + y, z), new V(1, 0, 0), 200, [part]);
  assert.equal(ray(-5, 5).hit, part);
  assert.equal(ray(5, 15).kind, "clear");
  assert.throws(() => stlPart("Broken", data.slice(0, 110)));
  part.custom.vertices[0] = 1e6;
  assert.throws(() => roundTrip([part]));
});

test("detailed STL rays skip distant triangles without changing the nearest surface", (t) => {
  const mesh = new Mesh(new SphereGeometry(60, 100, 50));
  const data = new STLExporter().parse(mesh, { binary: true });
  const part = stlPart("Sphere", data.buffer);
  const vertices = part.custom.vertices.slice();
  const ray = (y, x = 0) =>
    nearest(new V(x, part.yMm + y, 105), new V(1, 0, 0), 300, [part]);
  const calls = t.mock.method(Ray.prototype, "intersectTriangle");
  assert.equal(ray(52.5).kind, "clear");
  assert.ok(
    Math.abs(ray(0).distance - (part.xMm - Math.sqrt(60 ** 2 - 45 ** 2))) < 0.1,
  );
  assert.ok(ray(0, part.xMm).distance < 40);
  part.xMm += 50;
  part.baseRotationRad = Math.PI / 2;
  assert.ok(
    Math.abs(ray(0).distance - (part.xMm - Math.sqrt(60 ** 2 - 45 ** 2))) < 0.1,
  );
  assert.ok(
    calls.mock.callCount() < 1000,
    "four rays through a 9,800-triangle bounding box",
  );
  assert.deepEqual(part.custom.vertices, vertices);
});

test("a build plan counts shared hardware once and locates missing fasteners", () => {
  const project = { assemblies: oct(), table };
  const { rows, steps } = assemblyPlan(project);
  assert.equal(rows.filter((p) => p.part === "Shared stage").length, 1);
  assert.equal(rows.filter((p) => p.part === "Adapter plate").length, 1);
  assert.equal(rows.find((p) => p.part === "Recessed table screw").quantity, 2);
  assert.equal(
    rows.find((p) => p.part === "Flat washers" && p.specification === "1/4 in")
      .quantity,
    4,
  );
  assert.equal(steps.length, project.assemblies.length);
  project.assemblies = [
    rotate(standardAssembly("BA1/M", "Generic"), Math.PI / 4),
  ];
  const plan = assemblyPlan(project);
  assert.equal(plan.steps[0].holes.length, 0);
  assert.match(plan.warnings[0], /0 of 2/);
  assert.equal(plan.rows.find((p) => p.part === "Socket screws").quantity, 2);
  const svg = drawing(plan);
  assert(
    svg.includes(table.width + " mm") && svg.includes(table.depth + " mm"),
  );
  assert(svg.includes("rotate(-45)") && svg.includes("0 of 2"));
});

test("legacy station names load as ordinary editable parts without changing the layout", () => {
  for (const [example, roles, legacyName = example] of [
    ["Michelson", ["A", "B", "Source"]],
    ["Swept-source OCT", [null, "Source", null, null, null, "Recombiner"]],
    ["Swept-source OCT 2", [], "Leaf OCT"],
  ]) {
    const assemblies = exampleLayout(example);
    const file = serializeProject({
      table,
      beamHeightMm: 105,
      assemblies,
      measurement: examples[example],
    });
    const legacy = {
      ...JSON.parse(file),
      format: "viota",
      example: legacyName,
      measurement: undefined,
    };
    roles.forEach((role, i) => {
      if (role) legacy.assemblies[i].role = role;
    });
    const loaded = parseProject(JSON.stringify(legacy));
    assert.equal(serializeProject(loaded), file);
    loaded.assemblies.splice(0, 1);
    roundTrip(loaded.assemblies, loaded.measurement);
  }
});

test("every example can be extended, reordered and saved as a regular project", () => {
  for (const [example, measurement] of Object.entries(examples)) {
    const size = exampleTable(example);
    const assemblies = exampleLayout(example);
    const project = {
      example,
      table: size,
      beamHeightMm: 105,
      assemblies,
      measurement,
    };
    const opened = parseProject(serializeProject(project));
    assert.equal(opened.example, undefined);
    assert.equal(opened.measurement, measurement);
    assert.deepEqual(opened.assemblies, JSON.parse(JSON.stringify(assemblies)));
    opened.assemblies.reverse();
    opened.assemblies.splice(
      opened.assemblies.findIndex(
        (a) => a.optic === "Source" || a.optic === "SLD" || a.kit === "laser",
      ),
      1,
    );
    opened.table = { ...size, width: size.width + 200 };
    opened.assemblies.push({
      ...standardAssembly("BA1/M", "Grating", 105),
      xMm: size.width + 87.5,
      yMm: 112.5,
    });
    assert.deepEqual(
      parseProject(serializeProject(opened)),
      JSON.parse(JSON.stringify(opened)),
    );
  }
});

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

test("a project validates its own table without resizing the open project", () => {
  const size = { ...table, width: 2400, depth: 725 };
  const source = { ...standardAssembly("BA1/M", "Source", 105), xMm: 1925.125 };
  const project = { table: size, beamHeightMm: 105, assemblies: [source] };
  assert.deepEqual(parseProject(serializeProject(project)).table, size);
  for (const width of [125, 600, 2401, 2425, 2100.5, "2250"]) {
    const file = serializeProject({ ...project, table: { ...size, width } });
    assert.throws(() => parseProject(file));
  }
  assert.equal(table.width, 600);
});

test("shrinking shifts all bases by the fewest grid steps and preserves fine offsets", () => {
  const items = [212.501, 387.501].map((xMm) => ({
    ...standardAssembly("BA1/M", "Generic", 105),
    xMm,
    yMm: 287.502,
  }));
  assert.equal(fitLayout(items, table).assemblies, items);
  const size = { ...table, width: 300, depth: 225 };
  const { assemblies, dx, dy } = fitLayout(items, size);
  assert.equal(dx, 150);
  assert.equal(dy, 100);
  assert.deepEqual(
    assemblies.map((a) => [a.xMm, a.yMm]),
    [
      [62.501, 187.502],
      [237.501, 187.502],
    ],
  );
  assert.equal(fitLayout(items, { ...size, width: 225 }), undefined);
  assert.equal(fitLayout(oct(), size), undefined);
  assert.equal(items[0].xMm, 212.501);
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
    measurement: "Interferogram",
    beamHeightMm: 105,
    assemblies,
    theme: "dark",
    workspace: { beamHeightMm: 95, assemblies: confocal() },
  });
  assert.deepEqual(JSON.parse(file), {
    format: "viopta",
    version: 1,
    table,
    measurement: "Interferogram",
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
  const loaded = roundTrip(items, "OCT signal");
  assert.deepEqual(scan(loaded).signal, scan(items).signal);
});

test("the confocal project preserves a second channel and a removed pinhole", () => {
  const items = secondChannel(matchLabel(confocal(), 561), table);
  const slide = items.find((a) => a.optic === "Slide");
  Object.assign(slide, { stageZUm: -15.1, focusUm: 1.3, scanWidthUm: 50 });
  items.splice(
    items.findIndex((a) => a.optic === "Pinhole"),
    1,
  );
  roundTrip(items, "Confocal image");
});

test("legacy greened roots reopen as mature sections and keep their detector path", () => {
  const assemblies = secondChannel(confocal(), table);
  Object.assign(assemblies[4], { specimen: "mature", chlorophyll: true });
  const file = serializeProject({ assemblies, beamHeightMm: 105 });
  const old = JSON.parse(file);
  old.assemblies.find((a) => a.optic === "Slide").specimen = "root";
  assert.equal(serializeProject(parseProject(JSON.stringify(old))), file);
});

test("unsupported versions, invalid parts and broken shared hardware cannot load", () => {
  const file = {
    format: "viopta",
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
    { assemblies: file.assemblies.filter((a) => a.role !== "Reference 2") },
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
    [1, { light: null }],
    [2, { role: "Invalid" }],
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
