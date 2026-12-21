import {
  defaultLabel,
  focalLength,
  objectives,
  isObjective,
  lensMount,
  pinholeUm,
  scanWidthUm,
  sampleRadiusUm,
  round,
  type Assembly,
  type Optic,
} from "./catalog.ts";
import {
  emissions,
  focusingOptic,
  tubeLens,
  type fluorescence,
  type Beam,
} from "./interference.ts";
import { beamPower, output } from "./source.ts";
import { band } from "./channels.ts";
import { volumeScan, scanPixels } from "./samples.ts";
import { response } from "./pinhole.ts";

const pixelsPerUm = 27;
export const scanSize = (span: number) =>
  span
    ? { width: scanPixels, height: scanPixels }
    : { width: 16 * pixelsPerUm, height: 10 * pixelsPerUm };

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
  if (stop === "Objective overlap" || emission?.stop === "Objective overlap")
    return dark(
      "An optic overlaps the objective barrel. Move it outside the objective.",
    );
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
  const lens = focusingOptic(route);
  if (!lens)
    return dark(
      "Focus the reflected beam with an objective or a positive lens.",
    );
  if (stop !== "Fluorescent sample")
    return dark(
      "Center the fluorescent sample at the focus of the reflected beam.",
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
  if (dichroic < 0 || !path.slice(0, dichroic).includes(lens))
    return dark(
      "Align the focusing optic and slide to return light through the dichroic mirror.",
    );
  const tube = tubeLens(path);
  if (!tube || focalLength(tube) <= 0)
    return dark(
      "Add a positive tube lens on the return beam after the dichroic mirror. Try a 100 mm generic lens.",
    );
  const objective = isObjective(lens.optic)
    ? objectives[lens.optic]
    : undefined;
  const { na, magnification, pinhole: hole } = emission;
  const stopIndex = index(path, "Pinhole");
  const diameter = hole ? pinholeUm(hole.part) : 0;
  const airy = (1.22 * wavelengthNm * magnification) / (1000 * na);
  const slide = emission.sample;
  let detail =
    Number(magnification.toFixed(2)) +
    "× system · " +
    (objective ? "" : `NA ${na.toFixed(3)} · `) +
    (hole
      ? diameter + " µm · " + (diameter / airy).toFixed(2) + " Airy units"
      : stopIndex < 0
        ? "No pinhole in beam"
        : "Pinhole outside image plane") +
    (emission.overfilled
      ? ` · Beam overfills the Ø${round(objective?.pupilMm ?? 2 * lensMount.clearRadiusMm)} mm pupil`
      : "") +
    (objective &&
    (light.wavelengthNm < objective.designNm[0] ||
      wavelengthNm > objective.designNm[1])
      ? " · Outside objective design range"
      : "");
  const specimen = slide.specimen ?? "root";
  if (emission.chlorophyll) detail += " · Chlorophyll in the stele";
  else if (specimen === "root" || specimen === "mature")
    detail += " · Labeled cell outlines";
  const span = scanWidthUm(slide);
  // The trace supplies collection losses through the other optics, including
  // the finite photodiode. Apply the pinhole once per emitting point.
  const power = emission.stop === "Photodetector" ? beamPower(emission) / 5 : 0;
  const section = (depth: number) =>
    response(
      hole,
      depth,
      1000 * emission.excitationRadius(emission.focusMm + depth / 1000),
    );
  const focus = section(0);
  const peak = power * focus.point(0, 0);
  const { width } = scanSize(span);
  const image = span
    ? power
      ? volumeScan(
          slide,
          (z) => (z === 0 ? focus : section(z)),
          emission.chlorophyll,
        )
      : new Float32Array(width ** 2)
    : pointScan(slide, focus.point, emission.excitationRadius(0) * 1000);
  const signal = power * image[(image.length + width) / 2];
  const steps = [-emission.focusShiftUm, slide.stageYUm, slide.stageZUm].map(
    (um) => round(-um),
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
  else if (
    outside ||
    (span && Math.abs(emission.focusShiftUm) > sampleRadiusUm)
  ) {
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
  else if (!hole) status = "Place the pinhole after the tube lens.";
  else if (Math.abs(hole.defocus) > 20) {
    const distance = (
      (Math.abs(hole.defocus) * magnification ** 2) /
      1000
    ).toFixed(3);
    status =
      hole.axialUm !== undefined
        ? `Set the pinhole axial offset to ${hole.axialUm} µm or choose Refocus.`
        : `Move the pinhole mount ${distance} mm ${hole.defocus > 0 ? "toward" : "away from"} the ${focalLength(tube)} mm tube lens.`;
  } else if (Math.hypot(hole.y, hole.z) > hole.radius)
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
  type Scan = ReturnType<typeof microscope>;
  const paths: ReturnType<typeof emissions> = [];
  const readings = new Map<Assembly, Scan>();
  let blocked: Scan | undefined;
  for (const emission of emissions(beam, items)) {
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
      if (prior.wavelengthNm !== result.wavelengthNm) {
        result.status = `${prior.wavelengthNm} + ${result.wavelengthNm} nm combined`;
        result.detail = prior.detail + " + chlorophyll";
        result.wavelengthNm = 0;
      }
    }
    readings.set(detector, result);
  }
  const missing = () => {
    if (blocked) return blocked;
    if (!readings.size) return microscope(beam);
    const slide = paths.find((p) =>
      p.route.some((a) => a.optic === "Channel"),
    )?.sample;
    if (slide && (slide.specimen ?? "root") === "root")
      return dark(
        "Negligible chlorophyll at the tip. Choose Mature Arabidopsis root on the XYZ stage.",
      );
    if (slide?.specimen === "mature" && !slide.chlorophyll)
      return dark("Chlorophyll autofluorescence is off on the XYZ stage.");
    return dark(
      "No light reaches this detector. Check the sample and splitter.",
    );
  };
  const scans = items
    .filter((a) => a.optic === "Photodiode")
    .map((a) => readings.get(a) ?? missing());
  if (!scans.length) scans.push(missing());
  return { scans, paths };
}

// Evaluate the same displaced point response for the calibration slide.
function pointScan(
  slide: Assembly,
  point: (y: number, z: number) => number,
  waist: number,
) {
  const { width, height } = scanSize(0);
  const image = new Float32Array(width * height);
  for (const [x, z] of targets) {
    const u = width / 2 + (x + (slide.stageYUm ?? 0)) * pixelsPerUm;
    const v = height / 2 - (z + (slide.stageZUm ?? 0)) * pixelsPerUm;
    const limit = 2 * waist * pixelsPerUm;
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
        image[j * width + i] += point(
          (i - u) / pixelsPerUm,
          (v - j) / pixelsPerUm,
        );
  }
  return image;
}
