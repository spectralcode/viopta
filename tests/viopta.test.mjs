import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3, Raycaster, Vector3 } from "three";
import {
  dispose,
  makeAssembly,
  makeIsolationBase,
  makeTable,
} from "../src/hardware.ts";
import { collectedPower } from "../src/simulation.ts";
import { formatPower, zoomDetector } from "../src/detector.ts";
import { plotLine } from "../src/plot.ts";
import thumbnails from "../src/thumbnails.json" with { type: "json" };
import {
  bases,
  directions,
  diodeRadiusMm,
  nudge,
  holders,
  optics,
  overlaps,
  rotate,
  gridCorrection,
  isolationTable,
  fitsTable,
  translation,
  snap,
  standardAssembly,
  starters,
  defaultTable as table,
  travel,
  turnAssembly,
  footprint,
  micrometer,
  mirrorOffsetMm,
  carriage,
} from "../src/catalog.ts";
import {
  trace,
  traceFree,
  pattern,
  throughLens,
  fullDetector,
  lensAlignment,
} from "../src/interference.ts";
import { spatialField } from "../src/wave.ts";
import { defaults, glassIndex, visibility, spectrum } from "../src/source.ts";
import {
  assemblyFor,
  exampleLayout,
  examples,
  michelson,
  instruments,
} from "../src/builder.ts";
import {
  partList,
  partOwner,
  previewId,
  previewKey,
  previewPart,
} from "../src/parts.ts";
import { secondChannel } from "../src/channels.ts";
import { kitIds } from "../src/kit.ts";

test("the catalog and example inspectors have offline previews for every part", () => {
  const ids = [
    ...Object.keys(optics).map(previewKey),
    ...Object.keys(instruments),
    ...kitIds,
    ...starters.map(([id]) => id),
  ];
  const assemblies = [
    ...Object.keys(examples).flatMap(exampleLayout),
    ...secondChannel(exampleLayout("Confocal microscope"), table),
    ...Object.keys(optics).map((optic) => assemblyFor(optic, "BA1/M")),
    ...starters.map(([, a]) => a),
  ];
  for (const a of assemblies)
    for (const { key } of partList(a))
      ids.push(a.kit ?? previewId(a, previewPart(a, key)));
  for (const id of ids)
    assert.match(thumbnails[id], /^data:image\/webp;base64,UklGR/, id);
});

test("each sidebar part lights only its own meshes, including shared OCT hardware", () => {
  for (const example of Object.keys(examples)) {
    const items = exampleLayout(example);
    const models = items.map((a) => makeAssembly(a, false));
    for (const [i, a] of items.entries()) {
      for (const { key } of partList(a)) {
        const owner = partOwner(items, i, key);
        const { root, colors } = models[owner];
        const glow = colors.get(key);
        assert.ok(glow, `${example} · ${a.optic ?? a.role ?? a.kit} · ${key}`);
        glow.set(0x0e639c);
        for (const group of root.children) {
          const lit =
            group.name === key ||
            key === "kit" ||
            (key === "head" && ["mount", "optic"].includes(group.name));
          group.traverse((mesh) => {
            const color = mesh.material?.emissive;
            if (color)
              assert.equal(color.getHex() !== 0, lit, `${key} → ${group.name}`);
          });
        }
        glow.set(0);
      }
    }
    for (const { root } of models) dispose(root);
  }
});

test("first-person isolators follow the full-size drawing and fit compact tables in either orientation", () => {
  const ref = isolationTable({ width: 2500, depth: 1200, pitch: 25 });
  assert.deepEqual(
    [1250 - ref.x, 600 - ref.y, ref.thickness, ref.skin, ref.floorZ],
    [562.5, 145, 310, 5, -910],
  );
  for (const [width, depth] of [
    [150, 150],
    [450, 600],
    [600, 450],
    [1200, 2400],
  ]) {
    const { x, y, radius } = isolationTable({ width, depth, pitch: 25 });
    assert.ok(x > radius && y > radius);
    assert.ok(x + radius < width / 2 && y + radius < depth / 2);
  }
  const { floorZ, skin } = isolationTable(table);
  for (const real of [true, false]) {
    const stand = makeIsolationBase(real, false);
    const bounds = new Box3().setFromObject(stand, true);
    assert.ok(Math.abs(bounds.min.z) < 1e-4);
    assert.ok(Math.abs(bounds.max.z + floorZ + skin) < 1e-4);
    dispose(stand);
  }
});

test("four M4 setscrews lean in separate bores with one fixed near the bottom right", () => {
  for (const real of [false, true]) {
    const { root, screws } = makeTable(real);
    assert.equal(screws.length, 4);
    const [screw] = screws;
    assert.equal(screw.position.x, table.width - 2.5 * table.pitch + 0.62);
    assert.equal(screw.position.y, 2.5 * table.pitch - 0.46);
    assert.equal(
      new Set(screws.map((s) => s.position.toArray().join())).size,
      4,
    );
    for (const { position: p } of screws) {
      assert.ok(p.x > 0 && p.x < table.width && p.y > 0 && p.y < table.depth);
      assert.ok(
        Math.abs(((p.x - 0.62) % table.pitch) - table.pitch / 2) < 1e-8,
      );
      assert.ok(
        Math.abs(((p.y + 0.46) % table.pitch) - table.pitch / 2) < 1e-8,
      );
    }
    root.updateMatrixWorld();
    const bounds = new Box3().setFromObject(screw, true);
    assert(bounds.min.z > -7 && bounds.min.z < -6.97 && bounds.max.z < 0);
    const tilt = screw
      .getWorldDirection(new Vector3())
      .angleTo(new Vector3(0, 0, 1));
    assert(tilt > 0.1 && tilt < 0.4);
    const origin = screw.position.clone();
    origin.z = 10;
    const ray = new Raycaster(origin, new Vector3(0, 0, -1));
    const hit = () => ray.intersectObject(root)[0].object.parent;
    assert.equal(hit(), screw);
    ray.ray.origin.x -= table.pitch;
    assert.notEqual(hit(), screw);

    // Measure the actual mesh along its own axes, including any scaling.
    screw.rotation.set(0, 0, 0);
    const size = bounds.setFromObject(screw, true).getSize(new Vector3());
    assert(size.distanceTo(new Vector3(4, 4, 5)) < 1e-5);
    const socket = new Raycaster(
      screw.position.clone().setZ(screw.position.z - 0.5),
      new Vector3(0, 1, 0),
    );
    assert(Math.abs(socket.intersectObject(screw)[0].distance - 1) < 1e-5);
    dispose(root);
  }
});
test("every catalog optic builds a mesh and responds to a centered ray", () => {
  const source = { ...standardAssembly("direct", "Source", 105), xMm: 62.5 };
  const align = lensAlignment([source], table);
  for (const id of Object.keys(optics)) {
    const part = align(standardAssembly("direct", id, 105));
    const { root } = makeAssembly(part, false);
    assert.ok(root.getObjectByName("optic")?.children.length, id);
    dispose(root);
    const beam = traceFree(source, [part], table, true);
    assert.equal(beam.route[0], part, id);
    assert.ok(Number.isFinite(beam.opticalLength) && beam.length > 0, id);
    if (!["Coupler", "Spectrometer", "SLD", "FsLaser"].includes(id))
      assert.notEqual(beam.stop, "Housing", id);
  }
});

test("every mounted optic reaches the standard beam height with each support", () => {
  for (const id of Object.keys(optics))
    for (const base of Object.keys(bases)) {
      const a = standardAssembly(base, id, 105);
      assert.equal(travel(a).fits, true);
      assert.equal(travel(a).height, 105);
    }
});
test("each post holder has a single rim surface and an open bore", () => {
  for (const postHolder of holders) {
    const { root } = makeAssembly(
      { ...standardAssembly("direct"), xMm: 0, yMm: 0, postHolder },
      false,
    );
    root.updateMatrixWorld();
    const holder = root.getObjectByName("postHolder");
    const ray = new Raycaster(
      new Vector3(9, 0.5, postHolder + 2),
      new Vector3(0, 0, -1),
    );
    const hits = ray.intersectObject(holder);
    assert.equal(hits.length, 1);
    assert.ok(Math.abs(hits[0].point.z - postHolder) < 1e-6);
    ray.ray.origin.x = 0;
    assert.equal(ray.intersectObject(holder).length, 0);
    dispose(root);
  }
});
test("repeated hardware shares geometry but moves and highlights independently", () => {
  const part = michelson()[1];
  const a = makeAssembly(part, false);
  const b = makeAssembly(part, false);
  const shared = [];
  for (const key of ["base", "post", "postHolder", "screws"]) {
    const first = a.root.getObjectByName(key).children[0];
    const second = b.root.getObjectByName(key).children[0];
    assert.equal(first.geometry, second.geometry);
    shared.push(first.geometry);
    a.colors.get(key).set(0x0e639c);
    assert.equal(second.material.emissive.getHex(), 0);
  }
  a.update({ ...part, xMm: part.xMm + table.pitch });
  assert.equal(b.root.position.x, part.xMm);
  for (const shape of shared) shape.addEventListener("dispose", assert.fail);
  dispose(a.root);
  for (const shape of shared) shape.removeEventListener("dispose", assert.fail);
  dispose(b.root);
});
test("socket heads and the PT1 end cap stay round between vertices", () => {
  const { root } = makeAssembly(michelson()[0], false);
  root.updateMatrixWorld();
  function checkRadius(name, origin, radius) {
    const part = root.getObjectByName(name);
    const center = part.localToWorld(origin.clone());
    for (let i = 0; i < 24; i++) {
      const angle = (i * Math.PI) / 12;
      const start = part.localToWorld(
        origin
          .clone()
          .add(new Vector3(7 * Math.cos(angle), 7 * Math.sin(angle), 0)),
      );
      const ray = new Raycaster(start, center.clone().sub(start).normalize());
      const [hit] = ray.intersectObject(part);
      assert.ok(Math.abs(hit.point.distanceTo(center) - radius) < 0.025);
    }
  }
  checkRadius("screws", new Vector3(25.4, 0.2, 14.6), 5);
  checkRadius("stageMm", new Vector3(0, 0, 49), 4.5);
  dispose(root);
});
test("post replacements preserve height or expose the closest limit", () => {
  const a = standardAssembly("BA1/M", "PF10-03-P01", 105);
  assert.equal(travel({ ...a, post: 40 }).height, 105);
  assert.deepEqual(travel({ ...a, post: 75 }), {
    min: 120.4,
    max: 145.4,
    height: 120.4,
    fits: false,
  });
  for (const heightMm of [95.4, 120.4])
    assert.equal(travel({ ...a, heightMm }).fits, true);
  assert.equal(travel({ ...a, heightMm: 120.5 }).fits, false);
  assert.equal(travel(standardAssembly("BA2/M", "LB1471", 270)).fits, false);
});
test("the hole grid, snap limits and ray endpoints follow a resized table", () => {
  const size = { ...table, width: 2400, depth: 300 };
  const source = standardAssembly("BA1/M", "Source", 105);
  const edge = snap(source, 3000, 900, size);
  assert.notDeepEqual(edge, snap(source, 3000, 900, table));
  assert.equal(edge.xMm, 2362.5);
  assert.equal(edge.yMm, 287.5);
  assert.equal(traceFree(source, [source], size).spot.x, size.width);
  const {
    root,
    screws: [screw],
  } = makeTable(false, false, [], size);
  assert.equal(root.children.find((o) => o.isInstancedMesh).count, 96 * 12);
  assert.ok(screw.position.x > 2300);
  dispose(root);
});

test("grid snapping respects table edges and touching bases", () => {
  const a = standardAssembly("BA1/M"),
    b = snap(a, 0, 500, table);
  assert.equal(b.xMm, 37.5);
  assert.equal(b.yMm, 437.5);
  assert.equal(overlaps(snap(b, 87, 437, table), [b]), true);
  assert.equal(overlaps(snap(b, 112, 437, table), [b]), false);
});
test("fine translation starts at the displayed position and preserves the offset on release", () => {
  const a = standardAssembly("BA1/M");
  const move = translation(a, { x: 0, y: 0 }, table);
  const coarse = move({ x: 19, y: 3 }, false);
  assert.equal(coarse.xMm, a.xMm + 25);
  assert.deepEqual(move({ x: 19, y: 3 }, true), coarse);
  const fine = move({ x: 21, y: 2.99 }, true);
  assert.equal(fine.xMm, coarse.xMm + 0.2);
  assert.equal(fine.yMm, 212.499);
  assert.deepEqual(move({ x: 21, y: 2.99 }, false), fine);
  assert.deepEqual(move({ x: 46, y: 2.99 }, false), {
    ...fine,
    xMm: fine.xMm + 25,
  });
  assert.deepEqual(snap(fine, fine.xMm, fine.yMm, table), coarse);
});
test("translation arrows follow table axes and retain fine offsets on a rotated base", () => {
  const a = rotate(standardAssembly("BA1/M"), Math.PI / 4);
  const [right, left, up, down] = directions;
  const fine = nudge(a, up, true, table);
  assert.deepEqual(fine, { ...a, yMm: 212.501 });
  const moved = nudge(fine, right, false, table);
  assert.deepEqual(moved, { ...fine, xMm: 312.5 });
  assert.deepEqual(
    nudge(nudge(moved, down, true, table), left, false, table),
    a,
  );
  const edge = snap(a, 0, 0, table, "fine");
  assert.deepEqual(nudge(edge, left, true, table), edge);
});
test("fine positions respect the footprint at a table edge and a neighboring base", () => {
  const a = standardAssembly("BA1/M");
  const edge = snap(a, 0, 34.5678, table, "fine");
  assert.equal(edge.xMm, 37.5);
  assert.equal(edge.yMm, 34.568);
  assert(fitsTable(edge, table));
  assert(!fitsTable(turnAssembly(edge, 1), table));
  assert(!overlaps(snap(a, 112.5, edge.yMm, table, "fine"), [edge]));
  assert(overlaps(snap(a, 112.499, edge.yMm, table, "fine"), [edge]));
});
test("turning the base carries the mount, bolt spacing and collision footprint", () => {
  const a = {
      ...standardAssembly("BA1/M", "PF10-03-P01", 105),
      rotationRad: -Math.PI / 2,
    },
    b = turnAssembly(a, 1);
  assert.equal(b.rotationRad, 0);
  assert.equal(b.baseRotationRad, Math.PI / 2);
  assert.deepEqual(footprint(b), { width: 25, depth: 75 });
  assert.equal(snap(b, 0, 0, table).yMm, 37.5);
  const neighbor = { ...a, yMm: a.yMm + 25 };
  assert.equal(overlaps(a, [neighbor]), false);
  assert.equal(overlaps(b, [neighbor]), true);
  assert.equal(turnAssembly(b, -1).rotationRad, a.rotationRad);
});
test("turning a post leaves the holder, base and mounting hardware fixed", () => {
  const a = turnAssembly(standardAssembly("BA1/M", "PF10-03-P01", 105), 1);
  const b = rotate(a, Math.PI / 6, true);
  const { root, update } = makeAssembly(a, false);
  update(b);
  for (const name of ["post", "mount", "optic"])
    assert.equal(root.getObjectByName(name).rotation.z, b.rotationRad);
  for (const name of ["postHolder", "base", "screws", "washers"])
    assert.equal(root.getObjectByName(name).rotation.z, a.baseRotationRad);
  assert.ok(Math.abs(b.rotationRad - (2 * Math.PI) / 3) < 1e-10);
  dispose(root);
});
test("angled bases check their own edges and can realign both screws", () => {
  const a = rotate(standardAssembly("BA1/M"), Math.PI / 4);
  const b = { ...a, xMm: a.xMm + 50 };
  assert.ok(footprint(a).width > 50);
  assert.equal(overlaps(a, [b]), false);
  assert.equal(overlaps(a, [{ ...b, yMm: a.yMm + 25 }]), true);
  assert.equal(snap(a, 0, 0, table).yMm, 37.5);
  assert.equal(gridCorrection(a), Math.PI / 4);
  assert.equal(gridCorrection(rotate(a, gridCorrection(a))), 0);
  assert.equal(gridCorrection({ ...a, base: "direct" }), 0);
});
test("each base slot keeps its screw and washer only over a reachable hole", () => {
  for (const base of ["BA1/M", "BA2/M"]) {
    const a = standardAssembly(base);
    const { root, update } = makeAssembly(a, false);
    function check(assembly, count) {
      update(assembly);
      root.updateMatrixWorld();
      for (const name of ["washers", "screws"]) {
        const parts = root
          .getObjectByName(name)
          .children.filter((p) => p.visible);
        assert.equal(parts.length, count * (name === "washers" ? 1 : 3));
        for (const part of parts) {
          const { x, y } = part.getWorldPosition(new Vector3());
          for (const n of [x, y])
            assert.ok(Math.abs((n % table.pitch) - table.pitch / 2) < 1e-8);
        }
      }
    }
    check(a, 2);
    check(rotate(a, Math.PI / 4), 0);
    // Pivot about the right screw. The left slot misses the grid.
    check(
      {
        ...rotate(a, Math.PI / 6),
        xMm: 312.5 - 25 * Math.cos(Math.PI / 6),
        yMm: 200,
      },
      1,
    );
    check(turnAssembly(a, 1), 2);
    check({ ...a, xMm: a.xMm + 6 }, 2);
    check({ ...a, xMm: a.xMm + 7 }, 0);
    check({ ...a, yMm: a.yMm + 2 }, 0);
    check(rotate(a, Math.PI / 4, true), 2);
    dispose(root);
  }
});
test("turning a PT1 keeps the carriage bolts and only the aligned table anchor", () => {
  const [a] = michelson();
  const { root, update } = makeAssembly(a, false);
  update(rotate(a, Math.PI / 4));
  for (const name of ["washers", "screws"])
    assert.ok(
      root.getObjectByName(name).children.every((part) => part.visible),
    );
  const stage = root.getObjectByName("stage");
  const hidden = () => stage.children.filter((part) => !part.visible);
  assert.equal(hidden().length, 2);
  assert.ok(hidden().every((part) => part.position.x === table.pitch));
  update(turnAssembly(a, 1));
  assert.equal(hidden().length, 0);
  dispose(root);
});
function picture(result, size = 128, area) {
  const image = new Uint8ClampedArray(size * size * 4);
  pattern(result, image, size, area);
  return image;
}
test("the live plot holds readings until they change and drops expired peaks", () => {
  const points = [
    { time: 0, value: 5 },
    { time: 6000, value: 2 },
    { time: 11000, value: 0 },
  ];
  const first = plotLine(points, 12000);
  assert.ok(first.scale >= 5);
  assert.match(first.path, /^M0\.00 .*H80\.00V.*H180\.00V60\.00H200$/);
  const next = plotLine(points, 16000);
  assert.equal(points.length, 2);
  assert.ok(next.scale >= 2 && next.scale < 5);
  assert.match(next.path, /^M0\.00 .*H100\.00V60\.00H200$/);
  const dark = plotLine(points, 25000);
  assert.equal(points.length, 1);
  assert.equal(dark.path, "M0.00 60.00H200");
  assert.ok(dark.scale > 0);
});

test("the live plot leaves time before the first reading blank", () => {
  const points = [{ time: 5000, value: 0.0007 }];
  const result = plotLine(points, 6000);
  assert.match(result.path, /^M180\.00 /);
  assert.ok(result.scale < 0.001);
});

test("the chief ray respects rectangular and circular clear apertures", () => {
  function ray(id, y, z = 0) {
    const optic = standardAssembly("direct", id, 105);
    optic.rotationRad = id === "DelayMirror" ? -Math.PI / 2 : Math.PI / 2;
    const source = standardAssembly("direct", "Source", optic.heightMm + z);
    source.xMm = optic.xMm - 5;
    const wavelengthNm =
      { Bucket: 1527, TimeCamera: 543 }[id] ?? defaults.wavelengthNm;
    source.light = { ...defaults, diameterMm: 0.1, wavelengthNm };
    source.yMm = optic.yMm + y;
    return traceFree(source, [optic], table, true);
  }
  assert.ok(ray("DelayMirror", 59.9, 11.9).exit.x < 0);
  assert.equal(ray("DelayMirror", 60.1).stop, "Mirror bracket");
  assert.equal(ray("DelayMirror", 0, 12.1).stop, "Mirror bracket");
  assert.equal(ray("Cylinder", 11.4, 11.4).stop, "");
  assert.equal(ray("Cylinder", 11.6).stop, "Mount");
  assert.equal(ray("ND", 11.4, 11.4).stop, "Filter mount");
  assert.equal(ray("Isolator", 3.9).stop, "");
  assert.equal(ray("Isolator", 4.1).stop, "Filter mount");
  for (const id of ["Window", "Diffuser", "QuarterWave", "Polarizer", "Flip"])
    assert.match(ray(id, 9, 9).stop, /mount/i, id);
  assert.equal(ray("Dichroic", 15).stop, "");
  assert.equal(ray("Dichroic", 17).stop, "Mount");
  for (const id of ["TimeCamera", "Bucket"]) {
    assert.equal(ray(id, 5.9).receiver?.optic, id);
    assert.equal(ray(id, 6.1).stop, "Housing");
  }
});

test("a finite beam can pass a round window even when its center is on the rim", () => {
  const window = rotate(standardAssembly("direct", "Window"), Math.PI / 2);
  const source = {
    ...standardAssembly("direct", "Source"),
    xMm: 112.5,
    yMm: window.yMm + 11.6,
  };
  const b = traceFree(source, [window], table);
  assert.equal(b.stop, "");
  assert.ok(b.transverse.power > 0.3 && b.transverse.power < 0.5);
});

test("the photodetector integrates the front aperture even when the beam center misses", () => {
  const source = {
    ...standardAssembly("direct", "Source"),
    xMm: 112.5,
    light: { ...defaults, diameterMm: 6 },
  };
  const sensor = rotate(standardAssembly("direct", "Photodiode"), Math.PI / 2);
  const beam = () => traceFree(source, [source, sensor], table);
  const read = () => collectedPower(sensor, [beam()]).powerMw;
  const expected =
    defaults.powerMw *
    (1 - Math.exp(-2 * (diodeRadiusMm / beam().wave.radius) ** 2));
  assert.ok(Math.abs(read() - expected) < 0.02);
  source.light.diameterMm = 1.8;
  assert.equal(formatPower(read()), "5 mW");
  sensor.yMm += diodeRadiusMm + 0.1;
  assert.ok(read() > 0 && read() < defaults.powerMw / 2);
  sensor.yMm += 25;
  assert.equal(read(), 0);
  sensor.yMm = source.yMm;
  sensor.rotationRad += Math.PI;
  assert.equal(read(), 0);
});

test("power follows each detector, filter and enabled source independently", () => {
  const source = { ...standardAssembly("direct", "Source"), xMm: 112.5 };
  const sensor = rotate(standardAssembly("direct", "Photodiode"), Math.PI / 2);
  const other = { ...sensor, xMm: 387.5 };
  const filter = {
    ...standardAssembly("direct", "Excitation"),
    xMm: 212.5,
    rotationRad: Math.PI / 2,
  };
  const beam = (wavelengthNm, enabled = true) =>
    traceFree(
      { ...source, light: { ...defaults, wavelengthNm, enabled } },
      [filter, sensor, other],
      table,
    );
  const beams = [beam(488), beam(480), beam(532), beam(485, false)];
  const reading = collectedPower(sensor, beams);
  assert.deepEqual(reading.wavelengths, [488, 480]);
  const expected = beams
    .slice(0, 2)
    .reduce(
      (sum, b) =>
        sum +
        defaults.powerMw *
          (1 - Math.exp(-2 * (diodeRadiusMm / b.wave.radius) ** 2)),
      0,
    );
  assert(Math.abs(reading.powerMw - expected) < 1e-5);
  assert.equal(collectedPower(other, beams).powerMw, 0);
  assert.equal(collectedPower(sensor, []).powerMw, 0);
  assert.equal(formatPower(0.0025), "2.5 µW");
  assert.equal(formatPower(1e-6), "1 nW");
});

test("the full screen integrates both incoherent arms before display exposure", () => {
  const rig = michelson().slice(0, 5);
  rig.find((a) => a.optic === "Source").light = {
    ...defaults,
    bandwidthNm: 10,
  };
  const screen = rig.find((a) => a.role === "Screen");
  const power = () =>
    pattern(trace(rig), new Uint8ClampedArray(128 * 128 * 4), 128);
  assert.ok(Math.abs(power() - defaults.powerMw / 2) < 1e-6);
  screen.analyzerDeg = 45;
  assert.ok(Math.abs(power() - defaults.powerMw / 4) < 1e-6);
  screen.analyzerDeg = 90;
  assert.equal(formatPower(power()), "0 mW");
});

test("detector zoom anchors the pointer and panning stops at the screen edges", () => {
  const spot = { x: 0.25, z: -0.125 };
  const area = zoomDetector(fullDetector, 2, spot);
  assert.equal(area.spanMm, 12.7);
  assert.equal(area.xMm + spot.x * area.spanMm, spot.x * fullDetector.spanMm);
  assert.equal(area.zMm + spot.z * area.spanMm, spot.z * fullDetector.spanMm);
  const edge = zoomDetector(area, 1, spot, { x: -0.5, z: 0.5 });
  assert.deepEqual(edge, { spanMm: 12.7, xMm: 6.35, zMm: -6.35 });
  assert.deepEqual(zoomDetector(edge, 0.25, spot), fullDetector);
  assert.equal(zoomDetector(area, 1e6).spanMm, 0.01);
});
test("a zoomed detector samples the corresponding part of the high-resolution screen", () => {
  const r = trace(michelson());
  const full = picture(r, 256);
  const area = zoomDetector(fullDetector, 2, { x: 0.5, z: 0.5 });
  const zoomed = picture(r, 128, area);
  for (let j = 0; j < 128; j++) {
    const start = 4 * (j * 256 + 128);
    assert.deepEqual(
      zoomed.slice(j * 512, (j + 1) * 512),
      full.slice(start, start + 512),
    );
  }
});
test("fine fringes average out until the detector can resolve them", () => {
  const rig = michelson();
  rig[1].yMm = 337.5;
  rig[0].pitchRad = 0.002;
  const r = trace(rig);
  const shifted = { ...r, paths: [r.a, { ...r.b, gouy: r.b.gouy + Math.PI }] };
  // About 0.62 cycles per pixel at full width. A phase shift must not reveal false bands.
  assert.deepEqual(picture(r), picture(shifted));
  assert.notDeepEqual(picture(r, 320), picture(shifted, 320));
  const area = zoomDetector(fullDetector, 2);
  assert.notDeepEqual(picture(r, 128, area), picture(shifted, 128, area));
});
test("aligned unequal arms produce circular fringes and two centered hits", () => {
  const result = trace(michelson());
  for (const arm of [result.a, result.b]) {
    assert.equal(arm.clipped, 0);
    assert.equal(arm.total - arm.clipped, 317);
    assert.ok(arm.path.at(-1).distanceTo(result.screen) < 1e-8);
  }
  const pixels = picture(result, 216);
  const samples = Array.from(
    { length: 35 },
    (_, x) => pixels[(108 * 216 + 108 + x) * 4 + 1],
  );
  assert.ok(Math.max(...samples) - Math.min(...samples) > 200);
  samples.forEach((g, i) =>
    assert.equal(g, pixels[((108 + i) * 216 + 108) * 4 + 1]),
  );
});
test("equal arm lengths remove the rings", () => {
  const rig = michelson();
  rig[1].yMm -= 50;
  const result = trace(rig);
  assert.ok(result.a.spot.distanceTo(result.b.spot) < 1e-8);
  for (const x of [0, 2, 6]) {
    const p = result.screen.clone().add(new Vector3(x, 0, 0));
    assert.ok(Math.abs(result.a.field(p).path - result.b.field(p).path) < 1e-9);
  }
  // A finite uniform disk can diffract. Equal paths still give equal fields.
  rig[2].light = { ...defaults, gaussian: false };
  const { a, b, screen } = trace(rig);
  for (const x of [0, 2, 6]) {
    const p = screen.clone().add(new Vector3(x, 0, 0));
    assert.ok(Math.abs(a.field(p).re - b.field(p).re) < 1e-8);
    assert.ok(Math.abs(a.field(p).im - b.field(p).im) < 1e-8);
  }
});
test("the full circular mirror face stays visible at grazing angles", () => {
  for (const id of ["PF10-03-P01", "PF10-03-M01"]) {
    const a = standardAssembly("BA1/M", id, 105);
    const { root } = makeAssembly(a, false);
    root.updateMatrixWorld();
    const center = new Vector3(a.xMm, a.yMm - mirrorOffsetMm, a.heightMm);
    // Sample 3 µm inside the polished edge, including between vertices.
    for (let i = 0; i < 31; i++) {
      const angle = (2 * Math.PI * i) / 31;
      const radial = new Vector3(Math.cos(angle), 0, Math.sin(angle));
      const point = center.clone().addScaledVector(radial, 12.447);
      const eye = point.clone().addScaledVector(radial, 40);
      eye.y -= 8;
      const ray = new Raycaster(eye, point.clone().sub(eye).normalize());
      const [hit] = ray.intersectObject(root);
      assert.ok(hit.point.distanceTo(point) < 1e-5);
    }
    dispose(root);
  }
});
test("both mirror shafts bridge the gap from collar to knob", () => {
  const a = standardAssembly("BA1/M", "PF10-03-P01", 105);
  const { root } = makeAssembly({ ...a, pitchRad: 0.01, yawRad: -0.01 }, false);
  root.updateMatrixWorld();
  const mount = root.getObjectByName("mount");
  for (const name of ["pitchRad", "yawRad"]) {
    const knob = mount.getObjectByName(name);
    for (const y of [9.1, 10, 10.9]) {
      const p = mount.localToWorld(
        new Vector3(knob.position.x + 8, y, knob.position.z),
      );
      const ray = new Raycaster(p, new Vector3(-1, 0, 0), 0, 8);
      assert.ok(ray.intersectObject(mount).length > 0);
    }
  }
  dispose(root);
});
test("mirror tilt doubles the angular deviation and shifts the pattern", () => {
  const rig = michelson();
  const initial = picture(trace(rig));
  rig[0].pitchRad = 0.001;
  const result = trace(rig);
  const exit = result.a.path.at(-1).clone().sub(result.a.path.at(-2));
  assert.ok(Math.abs(Math.atan2(-exit.z, -exit.y) - 0.002) < 1e-10);
  assert.notDeepEqual(initial, picture(result));
});
test("Michelson bases sit across the beam and use separate mounting holes", () => {
  const rig = michelson();
  const source = rig.find((a) => a.optic === "Source");
  const holes = new Set();
  for (const a of rig) {
    assert.ok(fitsTable(a, table));
    const others = rig.filter((b) => b !== a);
    assert.ok(!overlaps(a, others));
    const { root } = makeAssembly(a, false);
    root.updateMatrixWorld();
    const washers = root.getObjectByName("washers").children;
    const bolts = washers.map((w) => w.getWorldPosition(new Vector3()));
    const axis = a.yMm === source.yMm ? "x" : "y";
    assert.equal(bolts[0][axis], bolts[1][axis]);
    // Mirror A bolts to the imperial carriage.
    if (a.stageMm === undefined)
      for (const { x, y } of bolts) {
        assert.equal(x % table.pitch, table.pitch / 2);
        assert.equal(y % table.pitch, table.pitch / 2);
        assert.ok(!holes.has(`${x},${y}`));
        holes.add(`${x},${y}`);
      }
    dispose(root);
  }
});
test("the PT1 moves mirror A along the beam and changes only its round trip", () => {
  const rig = michelson(),
    a = rig[0];
  assert.ok(travel(a).fits);
  const initial = trace(rig);
  assert.equal(a.stageMm, 0);
  assert.equal(rig[1].stageMm, undefined);
  for (const mm of [-micrometer.limitMm, 0.000133, micrometer.limitMm]) {
    rig[0] = { ...a, stageMm: mm };
    const result = trace(rig);
    assert.equal(result.b.opticalLength, initial.b.opticalLength);
    assert.ok(
      Math.abs(result.a.opticalLength - initial.a.opticalLength - 2 * mm) <
        1e-9,
    );
    assert.deepEqual(footprint(rig[0]), footprint(a));
    assert.equal(carriage(rig[0]).x, mm);
    assert.equal(rig[0].xMm, a.xMm);
  }
  const sideways = turnAssembly(rig[0], 1);
  assert.equal(carriage(sideways).y, micrometer.limitMm);
  assert.equal(snap(sideways, 450, 450, table).yMm, 287.5);
  assert.equal(snap(a, 600, 0, table).xMm, a.xMm);
  assert.equal(overlaps(a, rig.slice(1)), false);
  const lens = { ...rig[5], xMm: a.xMm - 75 };
  assert.equal(overlaps(a, [lens]), false);
  assert.equal(overlaps(a, [turnAssembly(lens, 1)]), true);
  assert.equal(overlaps(a, [{ ...lens, base: "direct" }]), false);
});
test("moving the PT1 clear leaves the same open arm as removing it", () => {
  const rig = michelson();
  const [stage, fixed, source] = rig;
  const open = traceFree(source, rig.slice(1), table);
  assert.equal(open.stop, "");
  assert.equal(open.spot.x, table.width);
  for (const shift of [20, table.pitch, -table.pitch]) {
    stage.yMm = source.yMm + shift;
    const beam = traceFree(source, rig, table);
    assert.deepEqual(beam.path, open.path);
    assert.deepEqual(beam.spots, open.spots);
    assert.equal(trace(rig).count, 1);
  }
  stage.yMm = source.yMm + 20;
  stage.xMm -= 50;
  const mirror = {
    ...fixed,
    xMm: 562.5,
    yMm: source.yMm,
    rotationRad: stage.rotationRad,
    baseRotationRad: Math.PI / 2,
  };
  rig.push(mirror);
  const beam = traceFree(source, rig, table);
  assert.ok(!beam.route.includes(stage));
  assert.ok(beam.route.includes(mirror));
  assert.equal(trace(rig).count, 2);
});
test("the PT1 mount stops the beam at the visible front or back plate", () => {
  const rig = michelson();
  const [stage, , source, splitter] = rig;
  const ray = new Raycaster(
    new Vector3(splitter.xMm, source.yMm, source.heightMm),
    new Vector3(1, 0, 0),
  );
  const model = makeAssembly(stage, false);
  for (const shift of [-20, 17]) {
    stage.yMm = source.yMm + shift;
    model.update(stage);
    model.root.updateMatrixWorld();
    const [surface] = ray.intersectObject(model.root);
    const beam = traceFree(source, rig, table);
    assert.equal(beam.stop, "Mirror mount");
    assert.ok(beam.spot.distanceTo(surface.point) < 1e-5);
    assert.ok(beam.spots.every((s) => s.point.x <= splitter.xMm));
    assert.equal(trace(rig).count, 1);
  }
  dispose(model.root);
});
test("the PT1 drum stays beyond mirror A toward the right edge at both stops", () => {
  const [a, , , splitter] = michelson();
  const model = makeAssembly(a, false);
  const part = (name) => model.root.getObjectByName(name);
  assert.ok(splitter.xMm < a.xMm);
  for (const mm of [-12.7, 0, 12.7]) {
    model.update({ ...a, stageMm: mm });
    model.root.updateMatrixWorld();
    const drum = new Box3().setFromObject(part("stageMm"));
    assert.ok(drum.min.x > a.xMm + mm);
    assert.ok(Math.abs(drum.max.x - (576.5 + mm)) < 1e-4);
    assert.equal(drum.getCenter(new Vector3()).y, a.yMm);
    for (const name of [
      "base",
      "washers",
      "screws",
      "postHolder",
      "post",
      "mount",
      "optic",
    ])
      assert.equal(part(name).position.x, mm);
  }
  dispose(model.root);
});
test("quarter-wave travel switches the equal-arm center from bright to dark", () => {
  for (const wavelengthNm of [405, 532, 632.8, 1064]) {
    const rig = michelson();
    rig[1].yMm = 337.5;
    rig[2].light = { ...defaults, wavelengthNm };
    function brightness(mm) {
      rig[0].stageMm = mm;
      return Math.max(...picture(trace(rig), 1).slice(0, 3));
    }
    const quarter = (wavelengthNm * 1e-6) / 4;
    assert.ok(brightness(0) > 220);
    assert.ok(brightness(quarter) <= 11);
    assert.ok(brightness(quarter * 2) > 220);
  }
});
test("clipping can affect the edge while passing the center", () => {
  const rig = michelson();
  rig[2].light = { ...defaults, divergenceMrad: 30 };
  const { a } = trace(rig);
  assert.equal(a.stop, "Screen");
  assert.ok(a.clipped > 0 && a.clipped < a.total);
  assert.equal(a.route.filter((p) => p === rig[3]).length, 2);
  rig[0].heightMm += 30;
  assert.equal(trace(rig).count, 1);
  assert.equal(traceFree(rig[2], rig, table).stop, "Post in path");
});
test("a distant off-axis post still clips the edge of a diverging beam", () => {
  const source = michelson()[2];
  source.light = { ...defaults, divergenceMrad: 100 };
  const post = {
    ...standardAssembly("direct", undefined, 135),
    xMm: source.xMm + 350,
    yMm: source.yMm + 40,
  };
  const beam = traceFree(source, [source, post], table);
  assert.equal(beam.spot.x, table.width);
  assert.ok(beam.clipped > 0 && beam.clipped < beam.total);
  assert.ok(beam.transverse.power > 0 && beam.transverse.power < 1);
  post.yMm += 70;
  assert.equal(traceFree(source, [source, post], table).transverse.power, 1);
});
test("an opaque post before the beam splitter removes both contributions", () => {
  const rig = michelson();
  rig.push({
    ...standardAssembly("direct", undefined, 135),
    xMm: 212.5,
    yMm: 187.5,
  });
  const beam = traceFree(rig[2], rig, table);
  assert.equal(beam.stop, "Post in path");
  assert.equal(beam.transverse.power, 0);
  const result = trace(rig);
  assert.equal(result.count, 0);
  assert.equal(pattern(result, new Uint8ClampedArray(128 * 128 * 4), 128), 0);
});
test("clipping the center leaves a diffracted beam and a visible contribution", () => {
  const rig = michelson();
  rig[0].heightMm = 117.4;
  const result = trace(rig);
  const a = [result.a, result.b].find((arm) => arm.route.includes(rig[0]));
  assert.ok(a.clipped > 0);
  assert.ok(a.clipped < a.total);
  const section = a.sections.at(-1);
  assert.ok(section.fraction > 0 && section.fraction < 0.5);
  assert.ok(section.profile.amplitude.some((v) => v > 0));
  assert.ok(section.profile.amplitude.some((v) => v === 0));
  const initial = picture(result);
  rig[0].stageMm = (defaults.wavelengthNm * 1e-6) / 4;
  assert.notDeepEqual(initial, picture(trace(rig)));
});
test("symmetric singlets refract parallel light to their nominal focal lengths", () => {
  for (const [id, f] of [
    ["LB1471", 50],
    ["LB1676", 100],
  ]) {
    const a = standardAssembly("direct", id, 105);
    const p = new Vector3(a.xMm + 0.1, 0, 105),
      d = new Vector3(0, 1, 0);
    assert.ok(throughLens(p, d, a));
    assert.ok(Math.abs(-0.1 / d.x - f) < 1);
  }
});

test("the input lens focuses the beam and sets the returning wavefronts", () => {
  const rig = michelson();
  const result = trace(rig);
  const { a, b } = result;
  assert.equal(a.lensCount, 1);
  assert.equal(b.lensCount, 1);
  const focus = a.path[a.radii.indexOf(Math.min(...a.radii))];
  assert.ok(Math.abs(focus.x - rig[5].xMm - 50) < 1);
  assert.ok(a.wave.radius > 8 && b.wave.radius > a.wave.radius);
  assert.ok(a.wave.curvature > b.wave.curvature);
  const noLens = trace(rig.slice(0, 5));
  assert.ok(noLens.a.wave.radius < 1);
  assert.notDeepEqual(picture(noLens), picture(result));
  rig[5].optic = "LB1676";
  assert.ok(trace(rig).a.wave.radius < a.wave.radius / 2);
});

test("light settings control wavelength, refraction, power and fringe visibility", () => {
  const rig = michelson();
  const green = trace(rig);
  assert.ok(Math.abs(glassIndex(532) - 1.51947) < 0.00001);
  assert.ok(glassIndex(405) > glassIndex(632.8));
  assert.equal(spectrum(1064).falseColor, true);
  assert.equal(spectrum(532).falseColor, false);
  rig[2].light = { ...defaults, wavelengthNm: 632.8 };
  const red = trace(rig);
  assert.notEqual(red.a.wave.radius, green.a.wave.radius);
  assert.ok(
    picture(red)[(64 * 128 + 64) * 4] > picture(red)[(64 * 128 + 64) * 4 + 1],
  );
  rig[2].light = { ...defaults, bandwidthNm: 0.1 };
  assert.equal(visibility(rig[2].light, 0), 1);
  assert.ok(visibility(rig[2].light, 100) < 1e-8);
  assert.notDeepEqual(picture(trace(rig)), picture(green));
  rig[2].light = { ...defaults, enabled: false };
  const dark = picture(trace(rig));
  assert.ok(dark.every((v, i) => i % 4 === 3 || v <= 10));
  rig[2].light = { ...defaults, polarizationDeg: 90 };
  rig[4].analyzerDeg = 0;
  assert.deepEqual(picture(trace(rig)), dark);
  rig[4].analyzerDeg = 90;
  assert.deepEqual(picture(trace(rig)), picture(green));
});

test("the free table follows a return to the source and samples the lens rim", () => {
  const [mirror, , source, , , lens] = michelson();
  const beam = traceFree(source, [source, lens, mirror], table);
  assert.equal(beam.stop, "Source housing");
  assert.equal(beam.lensCount, 2);
  assert.equal(beam.clipped, 0);
  assert.ok(beam.path.at(-1).distanceTo(beam.path[0]) < 1e-8);
  const edge = traceFree(source, [source, { ...lens, heightMm: 116.2 }], table);
  assert.ok(edge.clipped > 0 && edge.clipped < edge.total);
  const turned = turnAssembly(source, 1);
  const end = traceFree(turned, [turned, lens], table).path.at(-1);
  assert.ok(Math.abs(end.x - source.xMm) < 1e-8);
  assert.equal(end.y, 450);
  source.light = { ...defaults, elevationDeg: -25 };
  assert.equal(traceFree(source, [source], table).stop, "Table");
});
test("turning the source or screen breaks the path and turning the cube sends light directly to the screen", () => {
  for (const i of [2, 4]) {
    const rig = michelson();
    rig[i] = turnAssembly(rig[i], 1);
    assert.equal(trace(rig).count, 0);
  }
  const rig = michelson();
  rig[3] = turnAssembly(rig[3], 1);
  const result = trace(rig);
  const [direct, folded] = [result.a, result.b].sort(
    (a, b) => a.length - b.length,
  );
  assert.deepEqual(direct.route, [rig[5], rig[3], rig[4]]);
  assert.equal(direct.weight, 0.5);
  assert.ok(folded.route.includes(rig[0]) && folded.route.includes(rig[1]));
});
test("a narrow pupil refines the grid and converges to encircled Gaussian power", () => {
  const exact = 1 - Math.exp(-0.32);
  const measure = (n) => {
    const f = spatialField(true, n);
    f.pupil((x, y) => Math.sqrt(x * x + y * y) - 0.4, 0.4);
    return f.power;
  };
  assert.equal(measure(), measure(256));
  assert(Math.abs(measure() - exact) < 0.001);
  assert(Math.abs(measure() - exact) < Math.abs(measure(64) - exact));
  assert(Math.abs(measure() - measure(512)) < 0.001);
});

test("scaled diffraction preserves the fundamental mode and resolves the first Airy minimum", () => {
  const field = spatialField(true);
  field.sampleMask(() => 1);
  for (const angle of [0.2, 1.3, Math.PI, 4.2]) {
    field.advance(angle);
    assert.ok(Math.abs(field.at(1, 0).re - Math.exp(-1)) < 1e-5);
    assert.ok(Math.abs(field.at(1, 0).im) < 1e-5);
  }
  const disk = spatialField(false);
  disk.advance(Math.PI / 2);
  const amplitude = (x) => {
    const { re, im } = disk.at(x, 0);
    return Math.hypot(re, im);
  };
  assert.ok(
    amplitude(0) > 0.6 && amplitude(1.916) < 0.04 && amplitude(2.6) > 0.06,
  );
});
test("extra input, arm and detector lenses preserve interference and respond to tilt", () => {
  for (const [xMm, yMm, passes] of [
    [237.5, 187.5, 2],
    [362.5, 187.5, 3],
    [287.5, 262.5, 3],
    [287.5, 112.5, 2],
  ]) {
    const rig = michelson();
    const lens = lensAlignment(
      rig,
      table,
    )({
      ...standardAssembly("direct", "LB1676", 105),
      xMm,
      yMm,
    });
    assert.ok(
      Math.abs(lens.rotationRad - (xMm === 287.5 ? 0 : Math.PI / 2)) < 1e-8,
    );
    rig.push(lens);
    const r = trace(rig);
    assert.equal(Math.max(r.a.lensCount, r.b.lensCount), passes);
    const capture = (res) => picture(res, 128, zoomDetector(fullDetector, 8));
    const coherent = capture(r);
    assert.ok(coherent.some((v, i) => i % 4 === 1 && v > 100));
    rig[2].light = { ...defaults, bandwidthNm: 1 };
    assert.notDeepEqual(coherent, capture(trace(rig)));
    rig[2].light = defaults;
    rig[0].pitchRad = 0.0002;
    assert.notDeepEqual(coherent, capture(trace(rig)));
  }
});
