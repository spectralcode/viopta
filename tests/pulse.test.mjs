import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3 as V } from "three";
import * as C from "cannon-es";
import { assemblyFor, leafOct, michelson } from "../src/builder.ts";
import { makeAssembly, dispose } from "../src/hardware.ts";
import { pulseTable } from "../src/pulse.ts";
import { shine } from "../src/walk.ts";

function strikes(items) {
  const hits = [];
  shine(
    { tip: new V(145, 187.5, 105), aim: new V(1, 0, 0) },
    items,
    undefined,
    (h) => hits.push(h),
  );
  return hits;
}

test("a pulse visits the lens and splitter once before splitting equally between mirrors", () => {
  const rig = michelson();
  const hits = strikes(rig);
  const incoming = hits.filter((h) => h.direction.x > 0.99);
  assert.deepEqual(
    incoming.map((h) => h.kind),
    ["lens", "Beam splitter", "mirror"],
  );
  const mirrors = hits.filter((h) => h.kind === "mirror");
  assert.deepEqual(
    mirrors.map((h) => h.hit),
    rig.slice(0, 2),
  );
  for (const hit of mirrors) assert.ok(Math.abs(hit.fraction - 0.5) < 1e-6);
  const filter = {
    ...assemblyFor("Excitation", "BA1/M"),
    xMm: 225,
    yMm: 187.5,
    rotationRad: Math.PI / 2,
    bandNm: [400, 520],
  };
  assert.deepEqual(
    strikes([...rig, filter]).map((h) => h.hit),
    [rig[5], filter],
  );
});

test("an off-center pulse tumbles the lens into its neighbors without editing the project", () => {
  const items = michelson();
  const original = structuredClone(items);
  const roots = items.map((a) => makeAssembly(a, false).root);
  const poses = () =>
    roots.map((r) => [...r.position, ...r.quaternion, r.visible]);
  const start = poses();
  const sandbox = pulseTable(C, items, roots);
  sandbox.strike(strikes(items)[0]);
  for (let i = 0; i < 60; i++) sandbox.step(1 / 240);
  assert.ok(roots[5].position.x > items[5].xMm);
  assert.ok(Math.abs(roots[5].quaternion.y) > 0.01);
  assert.ok(sandbox.loose.size > 1);
  const shot = { tip: new V(145, 187.5, 105), aim: new V(1, 0, 0) };
  assert.ok(sandbox.fire(shot).hits.every((h) => !sandbox.loose.has(h.hit)));
  const metal = {
    point: roots[5].position.clone(),
    face: { normal: new V(-1, 0, 0) },
    object: roots[5],
  };
  const direct = sandbox.fire(
    shot,
    { index: 5, part: "mount", hit: metal },
    metal,
  );
  assert.equal(direct.rays[0].stop, "Hardware");
  assert.equal(direct.hits[0].hit, items[5]);
  sandbox.restore();
  assert.deepEqual(poses(), start);
  assert.deepEqual(items, original);
  roots.forEach(dispose);
});

test("both reference mirrors on the same stage move together and can fall off the table", () => {
  const mirrors = leafOct().filter((a) => a.role?.startsWith("Reference"));
  const roots = mirrors.map((a) => makeAssembly(a, false).root);
  const sandbox = pulseTable(C, mirrors, roots);
  sandbox.strike({
    hit: mirrors[1],
    point: roots[1].position.clone().setZ(105),
    direction: new V(1, 0, 0),
    fraction: 1,
    kind: "Steel",
  });
  sandbox.step(1 / 30);
  assert.equal(sandbox.loose.size, 2);
  assert.ok(roots[0].quaternion.equals(roots[1].quaternion));
  assert.deepEqual(roots[0].position, roots[1].position);
  for (let i = 0; i < 360; i++) sandbox.step(1 / 60);
  assert.ok(sandbox.empty);
  assert.ok(roots.every((r) => !r.visible));
  sandbox.restore();
  assert.ok(roots.every((r) => r.visible));
  roots.forEach(dispose);
});
