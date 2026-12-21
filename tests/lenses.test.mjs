import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { defaultTable, optics, standardAssembly } from "../src/catalog.ts";
import { throughLens, traceFree } from "../src/interference.ts";
import { glassIndex } from "../src/source.ts";

test("rounded singlet profiles match nominal focal lengths within 1% and published edge thicknesses", () => {
  const n = glassIndex(587.6);
  for (const [id, lens] of Object.entries(optics)) {
    if (!lens.profile) continue;
    const { radiusMm: r, thicknessMm: t, diameterMm: d, plano } = lens.profile;
    const power = (n - 1) / r;
    const inverseF = plano ? power : 2 * power - (t * power ** 2) / n;
    assert(Math.abs(1 / inverseF / lens.focalLengthMm - 1) < 0.01, id);
    const sag = r - Math.sign(r) * Math.sqrt(r * r - (d / 2) ** 2);
    const edge = t - (plano ? 1 : 2) * sag;
    assert.equal(
      Number(edge.toFixed(1)),
      { LC1715: 6.9, LC1120: 5.6 }[id] ?? 2,
      id,
    );
  }
});

test("plano singlets have the correct signed power and retrace through both faces", () => {
  for (const [id, f] of [
    ["LA1422", 40],
    ["LA1131", 50],
    ["LA1608", 75],
    ["LA1509", 100],
    ["LA1433", 150],
    ["LA1708", 200],
    ["LC1715", -50],
    ["LC1120", -100],
  ]) {
    const lens = { ...standardAssembly("direct", id), xMm: 0, yMm: 0 };
    for (const side of [1, -1]) {
      const p = new Vector3(0.1, side * 20, lens.heightMm),
        d = new Vector3(0, -side, 0);
      assert(throughLens(p, d, lens, glassIndex(587.6)));
      assert(Math.abs(-0.1 / d.x - f) < 1);
      p.addScaledVector(d, 10);
      d.negate();
      assert(throughLens(p, d, lens, glassIndex(587.6)));
      assert(Math.abs(d.x) < 1e-10 && Math.abs(p.x - 0.1) < 1e-10);
    }
  }
});
test("the generic lens focuses parallel rays at the entered distance in mm", () => {
  const source = { ...standardAssembly("direct", "Source"), xMm: 62.5 };
  for (const f of [37.5, 100, 200, -50]) {
    const lens = {
      ...standardAssembly("direct", "Generic"),
      rotationRad: Math.PI / 2,
      focalLengthMm: f,
    };
    const p = new Vector3(source.xMm, source.yMm + 1, source.heightMm),
      d = new Vector3(1, 0, 0);
    assert(throughLens(p, d, lens));
    assert(Math.abs(p.y + (f * d.y) / d.x - source.yMm) < 1e-9);
    const beam = traceFree(source, [source, lens], defaultTable);
    assert.equal(beam.lensCount, 1);
    if (f > 0) assert(Math.abs(beam.path[2].x - lens.xMm - f) < 0.2);
    else assert(beam.radii.at(-1) > beam.radii[1]);
  }
});

test("off-axis thin lenses agree on ray slope, field orientation and optical path", () => {
  const source = { ...standardAssembly("direct", "Source"), xMm: 62.5 };
  for (const f of [-500, 500])
    for (const optic of ["Generic", "Wheel", "Cylinder"]) {
      const lens = {
        ...standardAssembly("direct", optic),
        rotationRad: Math.PI / 2,
        focalLengthMm: f,
        wheelD: 1000 / f,
        horizontal: true,
      };
      const b = traceFree(
        { ...source, yMm: lens.yMm + 3 },
        [lens],
        defaultTable,
        true,
      );
      assert(Math.abs(b.exit.y / b.exit.x + 3 / f) < 1e-10, optic);
      assert(Math.abs(b.exit.dot(b.right)) < 1e-10, optic);
      assert(Math.abs(b.opticalLength - b.length + 9 / (2 * f)) < 1e-10, optic);
    }
});
