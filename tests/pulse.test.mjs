import { test } from "node:test";
import assert from "node:assert/strict";
import { Raycaster, Vector3 as V } from "three";
import * as C from "cannon-es";
import { assemblyFor, leafOct, michelson } from "../src/builder.ts";
import { defaultTable } from "../src/catalog.ts";
import { makeAssembly, makeTable, dispose } from "../src/hardware.ts";
import { mechanicalPart } from "../src/project.ts";
import { pulseTable } from "../src/pulse.ts";
import { reactions } from "../src/jokes.ts";
import { mirrorPoint } from "../src/interference.ts";
import { simulate } from "../src/simulation.ts";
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

test("knocking away the stage mirror leaves one arm illuminated and the other open", () => {
  const items = michelson();
  const roots = items.map((a) => makeAssembly(a, false).root);
  let changes = 0;
  const sandbox = pulseTable(C, items, roots, [], () => changes++);
  sandbox.strike(strikes(items).find((h) => h.hit === items[0]));
  for (let i = 0; i < 5; i++) sandbox.step(1 / 60);
  sandbox.needsTrace();
  const arm = { tip: new V(325, 187.5, 105), aim: new V(1, 0, 0) };
  const [grazing] = shine(arm, sandbox.optics());
  for (let i = 5; i < 30; i++) sandbox.step(1 / 60);
  assert.ok(changes > 1, "the trace follows the moving face");
  assert.ok(
    sandbox.needsTrace([{ beam: grazing, index: 1 }]),
    "clear the last partial reflection",
  );
  const { paths, screens } = simulate({
    table: defaultTable,
    assemblies: sandbox.optics(),
  });
  assert.equal(screens[0].paths.length, 1);
  assert.equal(screens[0].pairs.length, 0);
  assert.ok(paths.some((b) => b.path.at(-1).x === defaultTable.width));
  const [open] = shine(arm, sandbox.optics());
  const segments = [{ beam: open, index: 1 }];
  assert.equal(
    sandbox.needsTrace(segments),
    false,
    "reuse the unobstructed path",
  );
  for (let i = 0; i < 180; i++) sandbox.step(1 / 60);
  assert.ok(sandbox.needsTrace(segments), "restore the reflection on re-entry");
  const landed = { table: defaultTable, assemblies: sandbox.optics() };
  const full = simulate(landed);
  assert.equal(full.screens[0].pairs.length, 1);
  assert.deepEqual(
    simulate({ ...landed, sceneOnly: true }).screens,
    full.screens,
  );
  roots.forEach(dispose);
});

test("editing a fixed mirror preserves a previous hit and updates the next pulse", () => {
  const items = michelson();
  const models = items.map((a) => makeAssembly(a, false));
  const roots = models.map((m) => m.root);
  const sandbox = pulseTable(C, items, roots);
  sandbox.strike(strikes(items).find((h) => h.hit === items[0]));
  sandbox.step(1 / 30);
  const before = roots[0].position.clone();
  const moved = { ...items[1], yMm: items[1].yMm - 25 };
  models[1].update(moved);
  const edited = roots[1].position.clone();
  const next = items.with(1, moved);
  sandbox.sync(next, roots);
  assert.deepEqual(sandbox.optics().slice(1), next.slice(1));
  sandbox.step(1 / 30);
  assert.ok(roots[0].position.x > before.x);
  const shot = { tip: new V(145, 187.5, 105), aim: new V(1, 0, 0) };
  const hit = sandbox.fire(shot).hits.find((h) => h.hit === moved);
  assert.ok(hit);
  sandbox.strike(hit);
  sandbox.step(1 / 30);
  assert.ok(roots[1].position.z > edited.z);
  sandbox.restore();
  assert.deepEqual(roots[1].position, edited);
  roots.forEach(dispose);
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
  assert.ok(sandbox.fire(shot).hits.every((h) => h.hit !== items[5]));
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

test("the setup and pointer reflect from both OCT mirror faces after the stage lands", () => {
  const items = leafOct();
  const roots = items.map((a) => makeAssembly(a, false).root);
  const mirrors = items.filter((a) => a.stageMm !== undefined);
  const sandbox = pulseTable(C, items, roots);
  const shot = {
    tip: mirrorPoint(mirrors[0]).add(new V(-45, 0, 0)),
    aim: new V(1, 0, 0),
  };
  sandbox.strike(sandbox.fire(shot).hits[0]);
  for (let i = 0; i < 300; i++) if (!sandbox.step(1 / 60)) break;
  const optics = structuredClone(sandbox.optics());
  const project = {
    assemblies: optics,
    table: defaultTable,
    measurement: "Off",
  };
  const { paths } = simulate({ ...project, sceneOnly: true });
  assert.deepEqual(paths, simulate(project).paths);
  const pulse = sandbox.fire(shot);
  const pointer = shine(shot, optics);
  for (const [i, mirror] of mirrors.entries()) {
    const disk = roots[items.indexOf(mirror)]
      .getObjectByName("optic")
      .getObjectsByProperty("isMesh", true)
      .find((m) => m.geometry.type === "CircleGeometry");
    const center = disk.getWorldPosition(new V());
    const normal = disk.getWorldDirection(new V());
    assert.ok(center.distanceTo(mirrorPoint(mirror)) > 0.1);
    assert.equal(pulse.hits[i].hit, mirror);
    for (const beams of [paths, pointer, pulse.rays]) {
      const path = beams.find((b) =>
        b.path.some((p) => center.distanceTo(p) < 2),
      )?.path;
      assert.ok(path, "beam reaches the displaced mirror");
      const j = path.findIndex((p) => center.distanceTo(p) < 2);
      const spot = new V().copy(path[j]);
      assert.ok(Math.abs(spot.clone().sub(center).dot(normal)) < 1e-8);
      const incoming = spot
        .clone()
        .sub(path[j - 1])
        .normalize();
      const outgoing = new V().subVectors(path[j + 1], spot).normalize();
      assert.ok(incoming.reflect(normal).distanceTo(outgoing) < 1e-8);
    }
  }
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
  assert.deepEqual(sandbox.optics(), []);
  assert.deepEqual(sandbox.fallen, new Set(mirrors));
  assert.ok(roots.every((r) => !r.visible));
  sandbox.restore();
  assert.ok(roots.every((r) => r.visible));
  roots.forEach(dispose);
});

test("a pulse vaporizes only the screw in its path and restoring preserves hand pickups", () => {
  const { root, screws } = makeTable(false);
  screws[1].visible = false;
  const sandbox = pulseTable(C, [], [], screws);
  assert.equal(screws[1].visible, false);
  screws[2].visible = false;
  const fire = (s, offset = 0) =>
    sandbox.fire({
      tip: s.position.clone().setZ(105).addScalar(offset),
      aim: new V(0.001, 0, -1).normalize(),
    }).hits[0].kind;
  assert.equal(fire(screws[0], 8), "Table");
  assert.equal(fire(screws[1]), "Table");
  for (const [i, screw] of [screws[0], screws[3]].entries()) {
    assert.equal(fire(screw), "Screw");
    assert.equal(fire(screw), "Table");
    assert.equal(sandbox.vaporized, i === 1);
    assert.equal(screws.filter((s) => s.visible).length, 1 - i);
  }
  assert.ok(!sandbox.empty, "a blank table cannot win by itself");
  sandbox.restore();
  assert.deepEqual(
    screws.map((s) => s.visible),
    [true, false, false, true],
  );
  dispose(root);
});
test("a combo follows one body until a miss, target change or landing", () => {
  const items = [150, 375].map((xMm) => ({
    ...mechanicalPart("Spacer", 50, 50, 50),
    xMm,
    yMm: 200,
  }));
  const roots = items.map((a) => makeAssembly(a, false).root);
  const sandbox = pulseTable(C, items, roots);
  const lines = reactions(items);
  function shoot(index) {
    const root = roots[index];
    root.updateMatrixWorld(true);
    const tip = root.position.clone().add(new V(0, 0, 100));
    const aim = new V(0, 0, -1);
    const hit = new Raycaster(tip, aim).intersectObject(root)[0];
    const { hits, combo } = sandbox.fire(
      { tip, aim },
      { index, part: "mount", hit },
      hit,
    );
    hits.forEach(sandbox.strike);
    for (let i = 0; i < 24; i++) sandbox.step(1 / 60);
    return lines.shot(hits, sandbox.loose.size, combo);
  }
  assert.equal(typeof shoot(0), "string");
  for (const title of [
    "Two-photon absorption",
    "Third-harmonic generation",
    "Four-wave mixing",
    "High-impact research",
  ]) {
    const award = shoot(0);
    assert.equal(award[0], title);
    assert.ok(award[1]);
  }
  assert.equal(shoot(0), undefined, "the secret unlocks once per flight");
  assert.equal(typeof shoot(1), "string", "different target");
  assert.ok(sandbox.airborne);
  sandbox.fire({ tip: new V(5, 5, 50), aim: new V(0, 0, 1) });
  assert.equal(typeof shoot(1), "string", "miss");
  for (let i = 0; i < 240; i++) sandbox.step(1 / 60);
  assert.ok(!sandbox.airborne);
  assert.equal(typeof shoot(1), "string", "after landing");
  roots.forEach(dispose);
});

test("pulse jokes distinguish missed shots, chain reactions and the two interferometer mirrors", () => {
  const rig = michelson();
  const lines = reactions(rig);
  for (let i = 0; i < 4; i++) assert.equal(lines.shot([], 0), undefined);
  assert.match(lines.shot([], 0), /aligning/);
  const boost = () => lines.shot([{ kind: "Table" }], 0, 0, true);
  assert.notEqual(boost(), boost());
  const hits = strikes(rig);
  assert.match(lines.shot(hits, 4), /Multiphoton/);
  assert.match(lines.motion(new Set(), 5), /energy transfer/);
  const mirrors = new Set(rig.slice(0, 2));
  assert.equal(lines.motion(mirrors, 5), "No more interference.");
  assert.equal(lines.motion(mirrors, 5), undefined);
});
