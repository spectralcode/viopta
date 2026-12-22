import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3, Vector3 } from "three";
import {
  defaultTable,
  fitsTable,
  labels,
  overlaps,
  snap,
  travel,
  footprint,
  rotate,
  xyzStage,
} from "../src/catalog.ts";
import { nextPart } from "../src/alignment.ts";
import { confocal } from "../src/builder.ts";
import { focusingChoices } from "../src/parts.ts";
import { dispose, makeAssembly } from "../src/hardware.ts";
import {
  fluorescence,
  lensAlignment,
  refocus,
  traceFree,
} from "../src/interference.ts";
import { detectorScans, microscope } from "../src/microscope.ts";
import { band, matchLabel, secondChannel } from "../src/channels.ts";
import { rootPlane, scanPixels, volumeScan } from "../src/samples.ts";
import { response, transmission } from "../src/pinhole.ts";

function scan(items) {
  const beam = traceFree(items[0], items, defaultTable);
  return microscope(beam, fluorescence(beam, items));
}
function readings(items) {
  const source = items.find((a) => a.optic === "Source");
  return detectorScans(traceFree(source, items, defaultTable), items).scans;
}
function matureRoot() {
  const items = confocal();
  Object.assign(items[4], { specimen: "mature", chlorophyll: true });
  return items;
}

test("the source, excitation filter, dichroic and label have independent spectra", () => {
  const items = confocal();
  items[0].light.wavelengthNm = 532;
  assert.match(scan(items).status, /Excitation filter blocks 532/);
  items[1].bandNm = [510, 540];
  assert.equal(scan(items).signal, 0);
  items[2].bandNm = [545, 560];
  assert.match(scan(items).status, /Sample not excited/);
  items[4].labelNm = 532;
  assert.match(scan(items).status, /Emission filter blocks 580/);
  items[5].bandNm = [580, 610];
  assert(scan(items).signal > 0);
  items[5].bandNm = [581, 610];
  assert.equal(scan(items).signal, 0);
});

test("the confocal example starts with one detector and one return path", () => {
  const items = confocal();
  const { paths, scans } = detectorScans(
    traceFree(items[0], items, defaultTable),
    items,
  );
  assert.equal(items.filter((a) => a.optic === "Photodiode").length, 1);
  assert(!items.some((a) => a.optic === "Channel" || a.chlorophyll));
  assert.equal(paths.length, 1);
  assert.equal(scans.length, 1);
  assert.equal(scans[0].wavelengthNm, 520);
  assert(scans[0].signal > 0);
});

test("adding a detector preserves the specimen, stage and first scan", () => {
  for (const settings of [
    {},
    {
      specimen: "root",
      stageYUm: 5,
      stageZUm: 42,
      focusUm: 2,
      scanWidthUm: 100,
    },
    { specimen: "mature", chlorophyll: false },
    { specimen: "beads" },
    { specimen: "points" },
  ]) {
    const items = confocal();
    Object.assign(items[4], settings);
    const slide = { ...items[4] };
    const [before] = readings(items);
    const dual = secondChannel(items, defaultTable);
    assert.deepEqual(dual[4], slide);
    const [first, second] = readings(dual);
    assert.equal(first.span, before.span);
    assert(Math.abs(first.signal - before.signal) < 1e-6);
    assert.equal(first.image.length, before.image.length);
    assert(first.image.every((v, i) => Math.abs(v - before.image[i]) < 1e-6));
    assert.equal(second.signal, 0);
    if ((settings.specimen ?? "root") === "root")
      assert.match(second.status, /Negligible chlorophyll/);
  }
});

test("the second channel routes two wavelengths to separate detectors for every filter set", () => {
  const base = matureRoot();
  const dual = secondChannel(base, defaultTable);
  assert.deepEqual(base, matureRoot());
  assert.equal(secondChannel(dual, defaultTable), undefined);
  for (const a of dual) {
    assert(fitsTable(a, defaultTable) && travel(a).fits);
    assert(
      !overlaps(
        a,
        dual.filter((b) => b !== a),
      ),
    );
  }
  for (const nm of Object.keys(labels)) {
    const items = matchLabel(dual, +nm);
    const [label, red] = readings(items);
    assert.equal(label.wavelengthNm, labels[nm].emissionNm);
    assert.equal(red.wavelengthNm, 680);
    assert(label.signal > 0 && red.signal > 0);
    assert.notDeepEqual(label.image, red.image);
  }
});

test("chlorophyll, the red filter, pinhole and detector can change independently", () => {
  const items = secondChannel(matureRoot(), defaultTable);
  const slide = items.find((a) => a.optic === "Slide");
  const filter = items.findLast((a) => a.optic === "Emission");
  const hole = items.findLast((a) => a.optic === "Pinhole");
  const detector = items.findLast((a) => a.optic === "Photodiode");
  const [green, red] = readings(items);
  const redSignal = () => {
    const [first, second] = readings(items);
    assert.equal(first.signal, green.signal);
    return second.signal;
  };
  slide.chlorophyll = false;
  assert.equal(redSignal(), 0);
  slide.chlorophyll = true;
  filter.bandNm = [690, 710];
  assert.equal(redSignal(), 0);
  filter.bandNm = [660, 679];
  assert.equal(redSignal(), 0);
  filter.bandNm = [660, 680];
  assert.equal(redSignal(), red.signal);
  filter.bandNm = [660, 710];
  hole.pinholeUm = 2;
  assert(redSignal() < red.signal / 5);
  hole.pinholeUm = 20;
  detector.xMm -= 25;
  assert.equal(redSignal(), 0);
  detector.xMm += 25;
  assert.equal(redSignal(), red.signal);
  assert.deepEqual(
    readings([...items].reverse()).map((r) => r.signal),
    [red.signal, green.signal],
  );
  const noGreenFilter = items.filter(
    (a) => a.optic !== "Emission" || a === filter,
  );
  assert.deepEqual(
    band(matchLabel(noGreenFilter, 532).find((a) => a.optic === "Emission")),
    [660, 710],
  );
});

test("a single unfiltered sensor adds both signals before display gain", () => {
  const items = confocal();
  items[4].specimen = "mature";
  const [green] = readings(items);
  items[4].chlorophyll = true;
  assert.equal(readings(items)[0].signal, green.signal);
  items[5].bandNm = [660, 710];
  const [red] = readings(items);
  assert.equal(red.wavelengthNm, 680);
  const [mixed] = readings(items.filter((a) => a.optic !== "Emission"));
  assert.match(mixed.status, /combined/);
  assert.match(mixed.detail, /cell outlines \+ chlorophyll/);
  assert.equal(mixed.signal, green.signal + red.signal);
  assert(Math.abs(mixed.power * mixed.image[80200] - mixed.signal) < 1e-6);
});
test("a confocal microscope assembles from standard supports aligned to the two beams", () => {
  const items = [];
  for (const a of confocal()) {
    assert(travel(a).fits);
    assert.deepEqual(snap(a, a.xMm, a.yMm, defaultTable), a);
    assert(!overlaps(a, items));
    items.push(
      a.optic === "Source"
        ? a
        : lensAlignment(items, defaultTable)({ ...a, rotationRad: 0 }),
    );
  }
  const beam = traceFree(items[0], items, defaultTable);
  assert.equal(beam.stop, "Fluorescent sample");
  const emission = fluorescence(beam, items);
  assert.deepEqual(
    emission.route.map((a) => a.optic),
    ["MY20X-824", "Dichroic", "Emission", "Generic", "Pinhole", "Photodiode"],
  );
  assert.equal(emission.stop, "Photodetector");
  assert.equal(emission.light.wavelengthNm, 520);
  assert(emission.spots[4].radius < 0.005);
  assert.match(scan(items).detail, /10×.*0.95 Airy/);
});

test("both confocal cones span the full gap between the objective face and sample", () => {
  const items = confocal();
  const excitation = traceFree(items[0], items, defaultTable);
  const emission = fluorescence(excitation, items);
  const { root } = makeAssembly(items[3], false);
  root.updateMatrixWorld();
  const barrel = new Box3().setFromObject(root.getObjectByName("optic"), true);
  const sample = items[4].xMm;
  assert(Math.abs(sample - barrel.max.x - 20) < 1e-6);
  for (const [beam, step, radius] of [
    [excitation, 1, 6],
    [emission, -1, 8],
  ]) {
    const inside = beam.sections.findIndex((s) => s.medium === "objective");
    const face = step === 1 ? inside + 1 : inside;
    assert(Math.abs(beam.path[face - step].x - barrel.min.x) < 1e-6);
    assert(Math.abs(beam.path[face].x - barrel.max.x) < 1e-6);
    assert(Math.abs(beam.path[face + step].x - sample) < 0.001);
    assert(Math.abs(beam.radii[face] - radius) < 0.001);
    assert(beam.radii[face + step] < 0.001);
    assert(
      !beam.spots.some(
        ({ point }) => point.x > barrel.max.x + 0.001 && point.x < sample,
      ),
    );
  }
  dispose(root);
});

test("swapping objectives keeps focus and changes the working distance, spot and pinhole scale", () => {
  const items = confocal();
  const [source, , , lens, slide] = items;
  const sizes = [];
  for (const [id, gap, na, magnification, airy] of [
    ["MY10X-803", 34, 0.28, 5, "1.32"],
    ["MY20X-824", 20, 0.4, 10, "0.95"],
    ["MY50X-805", 13, 0.55, 25, "0.52"],
  ]) {
    lens.optic = id;
    const { root } = makeAssembly(lens, false);
    root.updateMatrixWorld();
    const barrel = new Box3().setFromObject(
      root.getObjectByName("optic"),
      true,
    );
    assert(Math.abs(slide.xMm - barrel.max.x - gap) < 1e-6);
    assert(Math.abs(slide.xMm - barrel.min.x - 95) < 1e-6);
    dispose(root);

    const beam = traceFree(source, items, defaultTable);
    const emission = fluorescence(beam, items);
    assert(Math.abs(beam.wave.focus) < 0.001);
    assert(Math.abs(beam.path.at(-2).x - barrel.max.x) < 1e-6);
    assert(Math.abs(emission.path[1].x - barrel.max.x) < 1e-6);
    assert.equal(emission.pinhole.na, na);
    const scan = microscope(beam, emission);
    assert(scan.signal > 0);
    assert(scan.detail.startsWith(magnification + "× system"));
    assert(scan.detail.includes(airy + " Airy units"));
    sizes.push(scan.radiusUm);
  }
  assert(sizes[0] > sizes[1] && sizes[1] > sizes[2]);
});

test("a positive lens focuses and collects in either orientation at its actual working distance", () => {
  const items = confocal();
  const [source, , , lens, slide] = items;
  slide.specimen = "points";
  const objective = scan(items);
  for (const f of [50, 75, 100]) {
    Object.assign(lens, { optic: "Generic", focalLengthMm: f });
    slide.xMm = lens.xMm + f;
    lens.rotationRad *= -1;
    const beam = traceFree(source, items, defaultTable);
    const emission = fluorescence(beam, items);
    const result = microscope(beam, emission);
    assert.equal(emission.route[0], lens);
    assert.equal(emission.stop, "Photodetector");
    // A collimated 6 mm beam, an 11.45 mm clear radius and a 100 mm tube lens.
    assert(Math.abs(beam.wave.radius - (0.000488 * f) / (Math.PI * 3)) < 1e-8);
    assert(Math.abs(emission.na - Math.sin(Math.atan(11.45 / f))) < 1e-8);
    assert(Math.abs(emission.magnification - 100 / f) < 1e-6);
    assert(result.signal > 0 && result.peak < objective.peak);
    assert(result.radiusUm > objective.radiusUm);
    if (f === 50) assert.match(result.detail, /2× system.*2\.64 Airy/);
  }
  lens.focalLengthMm = -50;
  assert.equal(scan(items).signal, 0);
});

test("the collection lens cannot stand in for the tube lens and the pinhole still sections the sample", () => {
  const items = matureRoot();
  items[3] = focusingChoices(items[3]).find((a) => a.optic === "Generic");
  assert.equal(nextPart("Confocal image", items, 105), undefined);
  const shifted = items.slice();
  shifted[3] = { ...items[3], focalLengthMm: 75, xMm: items[3].xMm - 25 };
  assert.equal(nextPart("Confocal image", shifted, 105), undefined);
  const result = scan(items);
  assert(result.signal > 0);
  assert(
    readings(secondChannel(items, defaultTable)).every((s) => s.signal > 0),
  );
  items[7].pinholeUm = 2;
  assert(scan(items).signal < result.signal);
  items.splice(7, 1);
  assert(scan(items).signal > result.signal);
  items.splice(6, 1);
  assert.match(scan(items).status, /tube lens/);
  assert.equal(scan(items).signal, 0);
});

test("glass singlets need distinct stage and pinhole settings at 488 and 520 nm", () => {
  for (const [id, focus, pinhole] of [
    ["LB1471", 175.81, 782.8],
    ["LA1131", -1429.16, 780.9],
  ]) {
    const items = confocal();
    items[3] = focusingChoices(items[3]).find((a) => a.optic === id);
    const initial = scan(items);
    const aligned = refocus(
      traceFree(items[0], items, defaultTable),
      items,
      defaultTable,
    );
    assert.equal(items[4].focusUm, undefined);
    assert(Math.abs(aligned[4].focusUm - focus) < 0.02);
    assert(Math.abs(aligned[7].axialUm - pinhole) < 0.2);
    const beam = traceFree(aligned[0], aligned, defaultTable);
    const emission = fluorescence(beam, aligned);
    assert(Math.abs(beam.wave.focus) < 0.00001);
    assert(Math.abs(emission.pinhole.defocus) < 0.02);
    const sharp = microscope(beam, emission);
    assert(initial.signal > 0 && initial.signal < sharp.signal / 10);
    aligned[7].axialUm = 0;
    assert(scan(aligned).signal < sharp.signal / 10);
    assert.match(scan(aligned).status, /Refocus/);
  }
});

test("refocusing respects the stage and pinhole travel limits", () => {
  const items = confocal();
  items[3].optic = "LB1676";
  assert.equal(
    refocus(traceFree(items[0], items, defaultTable), items, defaultTable),
    items,
  );
  items[3].optic = "LB1471";
  items[6].focalLengthMm = 125;
  const moved = refocus(
    traceFree(items[0], items, defaultTable),
    items,
    defaultTable,
  );
  assert(moved[4].focusUm > 0);
  assert.equal(moved[7], items[7]);
  assert.match(
    scan(moved).status,
    /Move the pinhole mount .*away from the 125 mm tube lens/,
  );
});

test("the 50× pupil limits the excitation cone and a narrower beam clears it", () => {
  const items = matureRoot();
  items[3].optic = "MY50X-805";
  const beam = traceFree(items[0], items, defaultTable);
  const emission = fluorescence(beam, items);
  assert(beam.clipped > 0);
  assert.match(microscope(beam, emission).detail, /overfills.*4\.4 mm/);
  assert(
    Math.abs(
      emission.excitationRadius(emission.focusMm) - 0.000488 / (Math.PI * 0.55),
    ) < 1e-10,
  );
  items[0].light.diameterMm = 4;
  assert.equal(traceFree(items[0], items, defaultTable).clipped, 0);
  assert.doesNotMatch(scan(items).detail, /overfills/);
  const [green, red] = readings(secondChannel(items, defaultTable));
  assert(green.signal > 0 && red.signal > 0);
  assert.doesNotMatch(green.detail, /Outside objective/);
  assert.match(red.detail, /Outside objective design range/);
});

test("moving the slide leaves the focus fixed and the objective still clips an oversized beam", () => {
  const items = confocal();
  const slide = items[4];
  for (const focusUm of [-500, 500]) {
    slide.focusUm = focusUm;
    const beam = traceFree(items[0], items, defaultTable);
    assert.equal(beam.stop, "Fluorescent sample");
    assert(Math.abs(beam.path.at(-1).x + beam.wave.focus - slide.xMm) < 0.0001);
    assert(Math.abs(beam.wave.radius - 0.15) < 0.001);
    assert.equal(beam.clipped, 0);
  }
  items[0].light.diameterMm = 10;
  const wide = traceFree(items[0], items, defaultTable);
  assert(wide.clipped > 0 && wide.clipped < wide.total);
  assert(wide.transverse.power > 0 && wide.transverse.power < 1);
});

test("the root has distinct optical sections and tracks stage motion in micrometers", () => {
  const section = (slide) => rootPlane(slide, 0, 200);
  const center = section({}),
    side = section({ focusUm: 55 });
  const count = (image) => image.filter((pixel) => pixel > 0).length;
  assert(count(center) > count(side) && count(side) > 1000);
  assert.equal(count(section({ focusUm: 100 })), 0);
  const moved = section({ stageYUm: 5, stageZUm: 4 });
  for (let j = 10; j < 180; j += 4)
    for (let i = 10; i < 180; i += 4)
      assert.equal(moved[(j - 4) * 200 + i + 5], center[j * 200 + i]);
  assert(count(section({ scanWidthUm: 50 })) > count(center));
});

test("mature root chloroplasts stay inside the stele and move with the cell outlines", () => {
  const slide = { specimen: "mature" };
  const red = (settings) => rootPlane(settings, 0, 200, true);
  const center = red(slide);
  const moved = red({ ...slide, stageYUm: 5, stageZUm: 4 });
  const zoom = red({ ...slide, scanWidthUm: 100 });
  assert(!red({ specimen: "root" }).some(Boolean));
  assert(!red({ ...slide, focusUm: 45 }).some(Boolean));
  assert(rootPlane({ ...slide, focusUm: 45 }, 0, 200).some(Boolean));
  let spots = 0;
  for (let j = 50; j < 150; j++)
    for (let i = 50; i < 150; i++) {
      const value = center[j * 200 + i];
      assert.equal(moved[(j - 4) * 200 + i + 5], value);
      assert.equal(zoom[(2 * j - 100) * 200 + 2 * i - 100], value);
      if (!value) continue;
      assert(Math.abs(i - 100) < 34 && Math.abs(i - 100) > 7);
      spots++;
    }
  assert(spots > 100);
});

test("a wide defocused spot matches direct Gaussian integration at the center and edges", () => {
  const slide = { specimen: "root", scanWidthUm: 200, stageYUm: 65 };
  const sigma = 25;
  const image = volumeScan(slide, (depth) => ({
    fraction: depth === 0 ? 1 : 0,
    radius: (2 * sigma * slide.scanWidthUm) / scanPixels,
    dy: 0,
    dz: 0,
  }));
  const plane = rootPlane(slide, 0);
  const limit = (x) => Math.max(0, Math.min(x, scanPixels - 1));
  for (const [x, y] of [
    [200, 200],
    [399, 150],
    [330, 0],
  ]) {
    let sum = 0,
      norm = 0;
    for (let j = -3 * sigma; j <= 3 * sigma; j++)
      for (let i = -3 * sigma; i <= 3 * sigma; i++) {
        const weight = Math.exp(-(i * i + j * j) / (2 * sigma ** 2));
        sum += weight * plane[limit(y + j) * scanPixels + limit(x + i)];
        norm += weight;
      }
    assert.ok(sum > 0);
    assert.ok(
      Math.abs(image[y * scanPixels + x] - (1.5 * sum) / (5 * norm)) < 1e-7,
    );
  }
});

test("the root scan responds to aperture, focus and a blocked return", () => {
  const items = confocal(),
    original = scan(items);
  assert.equal(original.span, 200);
  assert(original.signal > 0);
  items[4].focusUm = 30;
  assert.notDeepEqual(
    scan(items).image.subarray(80000, 80400),
    original.image.subarray(80000, 80400),
  );
  items[7].pinholeUm = 2;
  const small = scan(items);
  assert(small.peak < original.peak && small.radiusUm < original.radiusUm);
  items[4].focusUm = 300;
  assert.match(scan(items).status, /Outside the root/);
  items[4].focusUm = 0;
  items[8].yMm -= 25;
  assert.equal(scan(items).signal, 0);
});

test("the bead shell comes into focus at its pole and fills in with open detection", () => {
  const items = confocal(),
    slide = items[4];
  slide.specimen = "beads";
  const rim = scan(items);
  // The 12 µm radius bead is centered 12 µm to the right of the readout.
  slide.stageYUm = -12;
  const center = scan(items);
  assert(center.signal > 0 && center.signal < rim.signal / 10);
  slide.scanWidthUm = 50;
  const zoom = scan(items);
  assert.equal(zoom.span, 50);
  assert(Math.abs(zoom.signal / center.signal - 1) < 0.05);
  slide.focusUm = 12;
  assert(scan(items).signal > 5 * zoom.signal);
  slide.focusUm = 0;
  items.splice(7, 1);
  assert(scan(items).signal > 5 * zoom.signal);
  slide.focusUm = 300;
  assert.match(scan(items).status, /Outside the fluorescent region/);
});

test("switching samples replaces cached slices and limits chlorophyll to mature roots", () => {
  const items = confocal(),
    slide = items[4];
  const root = scan(items);
  slide.specimen = "beads";
  slide.chlorophyll = true;
  assert.notEqual(scan(items).signal, root.signal);
  assert.equal(
    fluorescence(traceFree(items[0], items, defaultTable), items, true),
    undefined,
  );
  slide.specimen = "root";
  assert.equal(
    fluorescence(traceFree(items[0], items, defaultTable), items, true),
    undefined,
  );
  assert.deepEqual(scan(items).image, root.image);
});

test("moving the XYZ stage base scans the same tissue as moving its deck", () => {
  const items = confocal(),
    slide = items[4];
  const initial = scan(items);
  for (const [dx, dy] of [
    [0, 1],
    [35, 0],
    [-25, 50],
    [0, 100],
  ]) {
    items[4] = snap(
      slide,
      slide.xMm + dx / 1000,
      slide.yMm + dy / 1000,
      defaultTable,
      "fine",
    );
    const moved = scan(items);
    assert(moved.image?.some((value) => value > 0));
    assert.notDeepEqual(moved.image, initial.image);
    if (dy === 100) assert.equal(moved.signal, 0);
    items[4] = { ...slide, focusUm: dx, stageYUm: dy };
    const adjusted = scan(items);
    assert.deepEqual(moved.image, adjusted.image);
    assert.equal(moved.power, adjusted.power);
  }
  items[4] = { ...slide, yMm: slide.yMm + 0.2 };
  assert.match(scan(items).status, /Outside the root.*Y by -200\sµm/);
  items[4].stageYUm = -200;
  assert.deepEqual(scan(items).image, initial.image);
});

test("point targets follow the stage base and can be brought back with the micrometers", () => {
  const items = confocal(),
    slide = items[4];
  slide.specimen = "points";
  const initial = scan(items);
  slide.yMm += 0.003;
  slide.heightMm -= 0.001;
  assert(scan(items).signal > 0.95 * initial.signal);
  slide.xMm += 0.005;
  assert(scan(items).signal < 0.1 * initial.signal);
  Object.assign(slide, { focusUm: -5, stageYUm: -3, stageZUm: 1 });
  assert.deepEqual(scan(items).image, initial.image);
});

test("sample translation changes the scanned target and focus independently", () => {
  const items = confocal(),
    slide = items[4];
  slide.specimen = "points";
  const initial = scan(items);
  assert(initial.signal > 0.5);
  slide.stageYUm = 3;
  assert(scan(items).signal < 0.001);
  slide.stageZUm = -1;
  assert(scan(items).signal > 0.95 * initial.signal);
  slide.focusUm = 5;
  assert(scan(items).signal < 0.1 * initial.signal);
  assert(scan(items).radiusUm > initial.radiusUm);
  const { root, update } = makeAssembly(slide, false);
  const optic = root.getObjectByName("optic"),
    mount = root.getObjectByName("mount");
  const relative = () => optic.position.clone().sub(mount.position);
  assert(relative().distanceTo(new Vector3(0.005, 0.003, 104.999)) < 1e-10);
  update({ ...slide, stageYUm: 0, focusUm: 0, stageZUm: 0 });
  assert.deepEqual(relative().toArray(), [0, 0, 105]);
  dispose(root);
});
test("the XYZ stage envelope includes the extended drives and rotates about the slide", () => {
  const items = confocal(),
    slide = items[4];
  const limit = xyzStage.limitUm;
  const model = makeAssembly(
    { ...slide, focusUm: limit, stageYUm: limit, stageZUm: limit },
    false,
  );
  const size = new Box3().setFromObject(model.root).getSize(new Vector3());
  assert(Math.abs(size.x - footprint(slide).width) < 0.1);
  assert(
    size.y <= footprint(slide).depth && footprint(slide).depth - size.y < 0.5,
  );
  assert(overlaps(rotate(slide, Math.PI), [items[3]]));
  assert(snap(slide, 600, 0, defaultTable).xMm < 475);
  dispose(model.root);
});
test("the return spot responds to focal length, pinhole alignment and diameter", () => {
  const items = confocal(),
    lens = items[6],
    pinhole = items[7];
  items[4].specimen = "points";
  const { signal } = scan(items);
  lens.focalLengthMm = 125;
  assert(scan(items).signal < signal / 20);
  assert.match(scan(items).status, /125 mm/);
  pinhole.xMm -= 25;
  assert(scan(items).signal > signal / 2);
  pinhole.pinholeUm = 2;
  assert(scan(items).signal < signal / 4);
  pinhole.offsetUm = 20;
  assert(scan(items).signal < signal / 100);
});
test("fine assembly moves shift the confocal lens and pinhole in the traced beam", () => {
  const items = confocal(),
    lens = items[6],
    pinhole = items[7];
  items[4].specimen = "points";
  const { signal } = scan(items);
  items[7] = snap(
    pinhole,
    pinhole.xMm,
    pinhole.yMm + 0.01,
    defaultTable,
    "fine",
  );
  const displaced = scan(items).signal;
  assert(displaced > 0 && displaced < signal / 2);
  items[7] = { ...pinhole, offsetUm: 10 };
  assert(Math.abs(scan(items).signal - displaced) < 1e-8);
  items[7] = pinhole;
  items[6] = snap(lens, lens.xMm + 0.5, lens.yMm, defaultTable, "fine");
  assert(scan(items).signal < signal);
  items[7] = snap(
    pinhole,
    pinhole.xMm + 0.5,
    pinhole.yMm,
    defaultTable,
    "fine",
  );
  assert(scan(items).signal > signal * 0.99);
});
test("the 488 nm scan survives removing either or both ideal filters", () => {
  const items = confocal();
  const reference = scan(items);
  assert(reference.signal > 0);
  for (const removed of [
    ["Excitation"],
    ["Emission"],
    ["Excitation", "Emission"],
  ]) {
    const result = scan(items.filter((a) => !removed.includes(a.optic)));
    assert(Math.abs(result.signal - reference.signal) < 1e-10);
    assert.ok(
      result.image.every((v, i) => Math.abs(v - reference.image[i]) < 1e-10),
    );
  }
});

test("a common-path filter sees excitation and fluorescence at their own wavelengths", () => {
  const items = confocal();
  const [source, filter, splitter, lens] = items;
  Object.assign(filter, {
    xMm: splitter.xMm + 50,
    yMm: splitter.yMm,
    rotationRad: Math.PI / 2,
    baseRotationRad: Math.PI / 2,
  });
  assert.ok(
    !overlaps(
      filter,
      items.filter((a) => a !== filter),
    ),
  );
  const beam = traceFree(source, items, defaultTable);
  assert.equal(beam.stop, "Fluorescent sample");
  const back = fluorescence(beam, items);
  assert.equal(back.stop, "Excitation filter");
  assert.equal(back.route.at(-1), filter);
  assert.equal(microscope(beam, back).signal, 0);
  filter.bandNm = [488, 520];
  assert.ok(scan(items).signal > 0);
  filter.bandNm = [490, 530];
  assert.equal(
    traceFree(source, items, defaultTable).stop,
    "Excitation filter",
  );
  // Saved layouts can fit a post under the barrel without clearing the optic.
  lens.xMm -= 25;
  assert.match(scan(items).status, /overlaps the objective/);
});

test("neutral density attenuates once per pass even after the confocal pinhole", () => {
  const items = confocal();
  items[4].specimen = "points";
  const initial = scan(items).signal;
  const filter = items[1];
  Object.assign(filter, { optic: "ND", opticalDensity: 1 });
  const check = (passes) =>
    assert.ok(Math.abs(scan(items).signal / initial - 10 ** -passes) < 1e-6);
  check(1);
  Object.assign(filter, { rotationRad: Math.PI / 2, xMm: 362.5, yMm: 212.5 });
  check(2);
  filter.xMm = 87.5;
  check(1);
});

test("a filter in the wrong beam blocks the scan", () => {
  const items = confocal();
  items[1].optic = "Emission";
  assert.equal(scan(items).signal, 0);
  assert.match(scan(items).status, /Emission filter/);
  items[1].optic = "Excitation";
  items[5].optic = "Excitation";
  assert.equal(scan(items).signal, 0);
  assert.match(scan(items).status, /Excitation filter/);
});

test("a blocked beam, disabled source or missing required component gives no signal", () => {
  const items = confocal(),
    source = items[0];
  for (let i = 1; i < items.length; i++) {
    if (["Excitation", "Emission", "Pinhole"].includes(items[i].optic))
      continue;
    assert.equal(scan(items.filter((_, j) => i !== j)).signal, 0);
  }
  source.light.enabled = false;
  assert.equal(scan(items).signal, 0);
  source.light.enabled = true;
  source.light.wavelengthNm = 532;
  assert.equal(
    traceFree(source, items, defaultTable).stop,
    "Excitation filter",
  );
  assert.equal(scan(items).signal, 0);
  source.light.wavelengthNm = 490;
  assert.equal(traceFree(source, items, defaultTable).stop, "Dichroic mirror");
});

test("a one Airy unit stop transmits the first diffraction disk and rejects defocused emission", () => {
  const aperture = {
    na: 0.4,
    radius: (0.61 * 0.52) / 0.4,
    wavelength: 0.52,
    defocus: 0,
    y: 0,
    z: 0,
  };
  const pass = transmission(aperture);
  assert(Math.abs(pass(0) - 0.8378) < 0.001);
  assert(transmission(aperture, 8)(0) < 0.08);
  assert.equal(transmission()(100), 1);
  const left = response({ ...aperture, y: -0.8 }, 0, 0.52);
  const right = response({ ...aperture, y: 0.8 }, 0, 0.52);
  assert(left.dy > 0 && right.dy < 0);
  assert(Math.abs(left.fraction - right.fraction) < 1e-9);
  assert(left.point(0.1, 0) > left.point(-0.1, 0));
});

test("removing the pinhole and moving it clear give the same unsectioned image", () => {
  const items = confocal(),
    original = scan(items);
  items[7].pinholeUm = 100;
  const wide = scan(items);
  items[7].yMm += 100;
  const clear = scan(items);
  items.splice(7, 1);
  const open = scan(items);
  assert.match(open.detail, /No pinhole/);
  assert.deepEqual(clear.image, open.image);
  const mean = (r) =>
    (r.power * r.image.reduce((a, b) => a + b)) / r.image.length;
  const contrast = (r) =>
    (Math.sqrt(r.image.reduce((a, b) => a + b * b, 0) / r.image.length) *
      r.power) /
    mean(r);
  assert(mean(open) > mean(wide) && mean(wide) > mean(original));
  assert(contrast(open) < contrast(original));
  // The change is spatial, even after normalizing the emitted power.
  assert(open.signal / mean(open) > original.signal / mean(original));
  items.at(-1).yMm -= 25;
  assert.equal(scan(items).signal, 0);
});

test("the image survives clipping, axial displacement and offset beyond the chief ray", () => {
  const items = confocal(),
    hole = items[7];
  const centered = scan(items);
  hole.offsetUm = 20;
  const offset = scan(items);
  assert(offset.signal > 0 && offset.peak < centered.peak / 10);
  hole.offsetUm = 0;
  hole.verticalUm = 20;
  assert.notDeepEqual(
    scan(items).image.subarray(79800, 80200),
    offset.image.subarray(79800, 80200),
  );
  hole.verticalUm = 0;
  hole.axialUm = 500;
  const shifted = scan(items);
  assert(shifted.peak > 0 && shifted.peak < centered.peak);
  hole.axialUm = 0;
  hole.xMm -= 25;
  assert(scan(items).peak < shifted.peak / 100);
});
