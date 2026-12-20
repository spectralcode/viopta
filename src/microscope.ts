import {
  defaultLabel,
  focalLength,
  objectives,
  isObjective,
  optics,
  pinholeUm,
  scanWidthUm,
  round,
  type Assembly,
  type Optic,
} from "./catalog.ts";
import { fluorescence, type traceFree } from "./interference.ts";
import { output, spectrum } from "./source.ts";
import { band } from "./channels.ts";
import { volumeScan, scanPixels } from "./samples.ts";
import { response } from "./pinhole.ts";

type Beam = ReturnType<typeof traceFree>;
// Coordinates of the point targets on the test slide, in µm from its center.
const targets = [
  [0, 0],
  [-6, 3],
  [-3, 1],
  [-2.2, 1],
  [1, 2.6],
  [5, 2],
  [6.5, 2],
  [4, -2],
  [-4, -3],
  [0, -2.2],
  [0.6, -2.2],
];
const dark = (status: string) => ({
  status,
  wavelengthNm: 0,
  outside: false,
  power: 0,
  signal: 0,
  peak: 0,
  image: undefined,
  span: 0,
  radiusUm: 0,
  detail: "",
});
export function microscope(
  excitation?: Beam,
  emission?: ReturnType<typeof fluorescence>,
) {
  if (!excitation)
    return dark(`Add a light source and set it to ${defaultLabel} nm.`);
  const { light, route, stop } = excitation;
  if (!output(light)) return dark("Turn on the light source.");
  if (stop === "Excitation filter" || stop === "Dichroic mirror")
    return dark(
      `${stop} blocks ${light.wavelengthNm} nm. Check the filter set.`,
    );
  const index = (route: Assembly[], id: Optic) =>
    route.findIndex((a) => a.optic === id);
  if (stop === "Emission filter")
    return dark(
      "Emission filter blocks excitation. Move it to the return beam.",
    );
  const splitter = index(route, "Dichroic");
  if (splitter < 0)
    return dark("Place a dichroic mirror on the excitation beam.");
  if (light.wavelengthNm >= band(route[splitter])![1])
    return dark(
      `The dichroic transmits ${light.wavelengthNm} nm. Choose a matching filter set.`,
    );
  const lens = route.findIndex((a) => isObjective(a.optic));
  if (lens < splitter)
    return dark(
      "Place the objective on the reflected beam. Try 75 mm from the dichroic mirror.",
    );
  if (stop !== "Fluorescent sample")
    return dark(
      "Center the fluorescent sample 50 mm beyond the objective post.",
    );
  if (!emission)
    return dark("Sample not excited. Check the wavelength and label.");
  const path = emission.route;
  const wavelengthNm = emission.light.wavelengthNm;
  if (
    emission.stop === "Emission filter" ||
    emission.stop === "Dichroic mirror"
  )
    return dark(
      `${emission.stop} blocks ${wavelengthNm} nm. Check the filter set.`,
    );
  if (emission.stop === "Excitation filter")
    return dark(
      "Excitation filter blocks fluorescence. Move it before the dichroic mirror.",
    );
  const dichroic = path.indexOf(route[splitter]);
  const id = path[0]?.optic;
  if (!isObjective(id) || path[0] !== route[lens] || dichroic < 0)
    return dark(
      "Align the objective and slide to return light through the dichroic mirror.",
    );
  const tube = path.findIndex(
    (a) => a.optic && optics[a.optic].type === "Lens",
  );
  if (tube <= dichroic || focalLength(path[tube]) <= 0)
    return dark(
      "Add a positive tube lens on the return beam after the dichroic mirror. Try a 100 mm generic lens.",
    );
  const objective = objectives[id];
  const [low, high] = objective.designNm;
  const f = focalLength(path[tube]),
    magnification = f / objective.focalLengthMm;
  const hole = emission.pinhole;
  const stopIndex = index(path, "Pinhole");
  const diameter = hole ? pinholeUm(path[stopIndex]) : 0;
  const airy =
    (((1.22 * emission.light.wavelengthNm) / 1000) * magnification) /
    objective.na;
  const detail =
    magnification +
    "× system · " +
    (hole
      ? diameter + " µm · " + (diameter / airy).toFixed(2) + " Airy units"
      : stopIndex < 0
        ? "No pinhole in beam"
        : "Pinhole outside image plane") +
    (emission.overfilled
      ? ` · Beam overfills the Ø${round(objective.pupilMm)} mm pupil`
      : "") +
    (light.wavelengthNm < low || wavelengthNm > high
      ? " · Outside objective design range"
      : "");
  const slide = emission.sample;
  const span = scanWidthUm(slide);
  // The trace supplies collection losses through the other optics, including
  // the finite photodiode. Apply the pinhole once per emitting point.
  const power =
    emission.stop === "Photodetector"
      ? (output(emission.light) * emission.transverse.power) / 5
      : 0;
  const section = (depth: number) =>
    response(
      hole,
      depth,
      1000 * emission.excitationRadius(emission.focusMm + depth / 1000),
    );
  const focus = section(0);
  const peak = power * focus.point(0, 0);
  const image = span
    ? power
      ? volumeScan(
          slide,
          (z) => (z === 0 ? focus : section(z)),
          emission.chlorophyll,
        )
      : new Float32Array(scanPixels ** 2)
    : pointScan(slide, focus.point, emission.excitationRadius(0) * 1000);
  const width = span ? scanPixels : 432;
  const signal = power * image[(image.length + width) / 2];
  const steps = [slide.focusUm, slide.stageYUm, slide.stageZUm].map((um) =>
    round(-um),
  );
  const outside =
    power > 0 &&
    focus.fraction > 0 &&
    steps.some(Boolean) &&
    !image.some(Boolean);
  let status = light.wavelengthNm + " → " + emission.light.wavelengthNm + " nm";
  if (!power)
    status = emission.stop
      ? "Return beam blocked. Check the pinhole and detector."
      : "Place a photodetector on the return beam.";
  else if (outside) {
    const moves = steps.map((step, i) =>
      step ? "XYZ"[i] + " by " + step + "\u00a0µm" : "",
    );
    status =
      (emission.chlorophyll || slide.specimen === "beads"
        ? "Outside the fluorescent region."
        : span
          ? "Outside the root."
          : "The targets are outside the scan.") +
      " Move " +
      moves.filter(Boolean).join(", ") +
      ".";
  } else if (stopIndex < 0) status = "Open detection · More out-of-focus light";
  else if (!hole || Math.abs(hole.defocus) > 20)
    status =
      "Check focus. Place the pinhole about " + f + " mm beyond the tube lens.";
  else if (Math.hypot(hole.y, hole.z) > hole.radius)
    status = "Pinhole off center · Reduced in-focus light";
  return {
    wavelengthNm,
    signal,
    outside,
    peak,
    power,
    span,
    image,
    radiusUm: focus.radius,
    detail,
    status,
  };
}

// Each physical detector sums incident intensity. Only separate detectors
// can distinguish the two contributions without changing filters.
export function detectorScans(beam: Beam, items: Assembly[]) {
  const paths = [];
  const readings = new Map<Assembly, ReturnType<typeof microscope>>();
  let blocked;
  for (const red of [false, true]) {
    const emission = fluorescence(beam, items, red);
    if (!emission) continue;
    const result = microscope(beam, emission);
    if (!result.outside) paths.push(emission);
    const detector = emission.route.at(-1);
    if (detector?.optic !== "Photodiode" || !result.image) {
      blocked ??= result;
      continue;
    }
    const prior = readings.get(detector);
    if (prior?.image) {
      const pixels = result.image;
      for (let i = 0; i < pixels.length; i++)
        pixels[i] = pixels[i] * result.power + prior.image[i] * prior.power;
      result.power = 1;
      result.signal += prior.signal;
      result.status = `${prior.wavelengthNm} + ${result.wavelengthNm} nm combined`;
      result.wavelengthNm = 0;
    }
    readings.set(detector, result);
  }
  const missing =
    blocked ??
    (readings.size
      ? dark("No light reaches this detector. Check the sample and splitter.")
      : microscope(beam));
  const scans = items
    .filter((a) => a.optic === "Photodiode")
    .map((a) => readings.get(a) ?? missing);
  if (!scans.length) scans.push(missing);
  return { scans, paths };
}

// Evaluate the same displaced point response for the calibration slide.
function pointScan(
  slide: Assembly,
  point: (y: number, z: number) => number,
  waist: number,
) {
  const scale = 27,
    width = 432,
    height = 270;
  const image = new Float32Array(width * height);
  for (const [x, z] of targets) {
    const u = (8 + x + (slide.stageYUm ?? 0)) * scale;
    const v = (5 - z - (slide.stageZUm ?? 0)) * scale;
    const limit = 2 * waist * scale;
    for (
      let j = Math.max(0, Math.floor(v - limit));
      j < Math.min(height, v + limit);
      j++
    )
      for (
        let i = Math.max(0, Math.floor(u - limit));
        i < Math.min(width, u + limit);
        i++
      )
        image[j * width + i] += point((i - u) / scale, (v - j) / scale);
  }
  return image;
}

export function drawSlide(
  canvas: HTMLCanvasElement,
  result: ReturnType<typeof microscope>,
  gain: number,
) {
  canvas.width = result.span ? scanPixels : 432;
  canvas.height = result.span ? scanPixels : 270;
  const ctx = canvas.getContext("2d")!;
  if (!result.image) {
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return;
  }
  const bitmap = ctx.createImageData(canvas.width, canvas.height);
  const data = bitmap.data;
  const nm = result.wavelengthNm;
  const tint = !nm
    ? [1, 1, 1]
    : nm === 520
      ? [0.14, 1, 0.37]
      : spectrum(nm).rgb.map((value) => Math.max(0.1, value / 255));
  let seed = 1209;
  for (let i = 0; i < result.image.length; i++) {
    // Fixed exposure with a soft highlight roll-off. Never renormalize a dim scan.
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const texture = result.span ? 0.86 + (0.28 * seed) / 4294967296 : 1;
    const v =
      255 *
      (1 -
        Math.exp(
          -1.35 * Math.sqrt(gain * result.power * result.image[i]) * texture,
        ));
    data[4 * i] = v * tint[0];
    data[4 * i + 1] = v * tint[1];
    data[4 * i + 2] = v * tint[2];
    data[4 * i + 3] = 255;
  }
  ctx.putImageData(bitmap, 0, 0);
  if (result.span) {
    ctx.fillStyle = "white";
    ctx.fillRect(16, scanPixels - 18, scanPixels / 8, 4);
    ctx.font = "bold 17px system-ui";
    ctx.fillText(result.span / 8 + " µm", 16, scanPixels - 26);
  }
  ctx.beginPath();
  ctx.arc(
    canvas.width / 2,
    canvas.height / 2,
    result.span ? 6 : 14,
    0,
    Math.PI * 2,
  );
  ctx.strokeStyle = "#ffffffaa";
  ctx.stroke();
}
