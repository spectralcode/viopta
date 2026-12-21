import FFT from "fft.js";
import { focalLength, isLens, type Assembly } from "./catalog.ts";
import type { Beam } from "./interference.ts";
import { leafSection } from "./leaf.ts";
import { shotNoise } from "./shot-noise.ts";
import {
  sensor,
  spectralDefaults,
  cosine,
  period,
  slitFraction,
  slitHeight,
} from "./spectral.ts";
import { output } from "./source.ts";

const { columns: n, rows } = sensor;
const fft = new FFT(n);
let noise: Float32Array;
const tau = 2 * Math.PI;
const gaussian = (x: number) => Math.exp(-2 * x * x);
const energy = (b?: Beam) =>
  b ? output(b.light) * b.weight * b.transverse.power : 0;
export const cameraPower = (camera: Assembly, beams: Beam[]) =>
  beams.reduce((p, b) => p + (b.receiver === camera ? energy(b) : 0), 0);

// Propagate the vertical stop to each sensor row. Gaussian coordinates at
// the two planes have correlation cos(ΔGouy), ±1 at conjugate planes.
function rowPower(b: Beam, y: number, pitch: number) {
  const vertical = b.line ? b.vertical : b.wave;
  const u = (y + b.receiver!.heightMm - b.spot.z) / vertical.radius;
  const power = energy(b) * gaussian(u);
  const slit = b.slit;
  if (!slit || slit.along === 1) return power;
  const phase = vertical.gouy - slit.verticalGouy;
  const offset = slit.z + slit.height * u * Math.cos(phase);
  const blur =
    slit.height *
    Math.hypot(Math.sin(phase), pitch / (Math.sqrt(3) * vertical.radius));
  return (power * slitFraction(slitHeight / 2, offset, blur)) / slit.along;
}

// At fringe frequency ω (rad/mm), the two copies of the slit field in
// the optical transfer function separate by λBω/(2π). Only their common
// opening contributes. B vanishes when the camera images the slit.
function slitResponse(b: Beam) {
  const { slit, wave } = b;
  if (!slit) return () => 1;
  const shear =
    (slit.radius * wave.radius * Math.abs(Math.sin(wave.gouy - slit.gouy))) / 4;
  return (omega: number) =>
    slitFraction(slit.half - omega * shear, slit.x, slit.radius) / slit.across;
}

export function lineImage(camera: Assembly | undefined, beams: Beam[]) {
  const raw = new Float32Array(rows * n),
    depth = new Float32Array((rows * n) / 2);
  const image = {
    raw,
    depth,
    rangeMm: 0,
    leafExtentMm: 0,
    scanMm: 0,
    spanMm: 0,
    illuminationMm: 0,
    lowNm: 0,
    highNm: 0,
    peakMm: 0,
    peak: 0,
    status: "",
  };
  const warn = (status: string) => ({ ...image, status });
  if (!camera) return warn("Add a 2D camera at the spectrometer output.");
  const hits = beams
    .filter((b) => b.receiver === camera && energy(b) > 0)
    .sort((a, b) => energy(b) - energy(a));
  const beam = hits[0];
  if (!beam && beams.some((b) => b.stop === "Slit blades" && output(b.light)))
    return warn("Slit blades block the beam. Center the slit on the return.");
  if (!beam)
    return warn(
      beams.some((b) => output(b.light))
        ? "No light on the camera. Check the path, slit and grating."
        : "Turn on a broadband source.",
    );
  const { light, dispersion } = beam;
  const sample = hits.find((b) => b.source === beam.source && b.octSample);
  const ref = hits.find((b) => b.source === beam.source && !b.octSample);
  const pitch = (camera.pixelUm ?? spectralDefaults.pixelUm) / 1000;
  const center = (b: Beam) =>
    (b.spot.x - camera.xMm) * Math.cos(camera.rotationRad) +
    (b.spot.y - camera.yMm) * Math.sin(camera.rotationRad);
  const yAt = (row: number) => ((rows - 1) / 2 - row) * pitch;
  const xAt = (col: number) => (col - (n - 1) / 2) * pitch;
  if (!dispersion || !light.bandwidthNm || light.sweepNm) {
    for (const b of hits)
      for (let r = 0; r < rows; r++) {
        const level = rowPower(b, yAt(r), pitch);
        for (let j = 0; j < n; j++)
          raw[r * n + j] +=
            level *
            gaussian((xAt(j) - center(b)) / Math.max(pitch / 2, b.wave.radius));
      }
    return warn(
      !dispersion
        ? "Camera intensity · Add a grating to resolve wavelengths."
        : "Use a broadband source with a nonzero bandwidth.",
    );
  }

  // Invert the first-order grating equation at each pixel. Wavelength increases
  // across columns, so the uniformly spaced k grid runs in descending order.
  const lens = beam.route
    .slice(beam.route.findIndex((a) => a.optic === "Grating") + 1)
    .find(isLens);
  const f = lens
    ? Math.abs(focalLength(lens))
    : beam.spot.distanceTo(beam.path[beam.gratingIndex]);
  const { sinIn, sinOut, grooves } = dispersion;
  const angle = Math.asin(sinOut),
    offset = center(beam);
  const lambda = (j: number) =>
    ((Math.sin(angle + Math.atan((xAt(j) - offset) / f)) - sinIn) * 1e6) /
    grooves;
  image.lowNm = lambda(0);
  image.highNm = lambda(n - 1);
  if (image.lowNm <= 0 || image.highNm <= image.lowNm)
    return warn("Check grating and camera alignment.");
  const k = Float64Array.from({ length: n }, (_, i) => (tau * 1e6) / lambda(i));
  const phase = k.map((w) => (w * period) / tau);
  const dk = (k[0] - k[n - 1]) / (n - 1);
  const bin = Math.PI / (n * dk);
  image.rangeMm = (n / 2) * bin;
  image.scanMm = sample?.scanMm ?? 0;
  const magnification = sample?.vertical.magnification ?? 0;
  if (sample && Math.abs(magnification) < 1e-8)
    return warn("The camera cannot resolve the line. Check the relay lenses.");
  const scale = sample ? 1 / magnification : 0;
  image.spanMm = rows * pitch * Math.abs(scale);
  image.illuminationMm = sample ? 2 * sample.lineRadius : 0;
  const envelope = k.map((v) =>
    gaussian(
      (Math.sqrt(2 * Math.LN2) * ((tau * 1e6) / v - light.wavelengthNm)) /
        light.bandwidthNm,
    ),
  );
  const grid = new Float64Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    const target = k[0] - dk * i;
    while (j < n - 2 && k[j + 1] > target) j++;
    grid[i] = j + Math.min(1, (k[j] - target) / (k[j] - k[j + 1]));
  }
  const opd = sample && ref ? sample.opticalLength - ref.opticalLength : 0;
  // Approximate the lateral radius of diffuse leaf returns by their optical
  // depth. The slit selects a smaller fraction of this halo than of the core.
  const slit = sample?.slit;
  function diffuseField(depth: number) {
    if (!slit) return 1;
    const radius = Math.hypot(slit.radius, depth * slit.magnification);
    return Math.sqrt(slitFraction(slit.half, slit.x, radius) / slit.across);
  }
  const sampleResponse = slitResponse(sample ?? beam);
  const refResponse = slitResponse(ref ?? beam);
  const sigma = Math.hypot(
    pitch / Math.sqrt(12),
    (sample ?? beam).wave.radius / Math.sqrt(8),
    (ref ?? beam).wave.radius / Math.sqrt(8),
  );
  const overlap =
    sample && ref
      ? gaussian(
          (center(sample) - center(ref)) /
            Math.hypot(sample.wave.radius, ref.wave.radius),
        )
      : 0;
  const ac = new Float64Array(n),
    quadrature = new Float64Array(n),
    line = new Float64Array(n),
    spectrum = new Float64Array(2 * n);
  // Reuse a standard normal frame and scale the variance with photon flux.
  noise ??= Float32Array.from({ length: raw.length }, shotNoise().normal);
  const gain = 50000; // Illustrative photoelectrons per unit of spectral intensity.
  function addEcho(delay: number, strength: number) {
    const rounding = delay < 0 ? -0.5 : 0.5;
    for (let i = 0; i < n; i++) {
      const angle = (phase[i] * delay + rounding) & (period - 1);
      ac[i] += strength * cosine[angle];
      quadrature[i] += strength * cosine[(angle - period / 4) & (period - 1)];
    }
  }
  for (let row = 0; row < rows; row++) {
    const y = yAt(row);
    const s = sample ? rowPower(sample, y, pitch) : 0;
    const r = ref ? rowPower(ref, y, pitch) : 0;
    const contrast = 2 * Math.sqrt(s * r) * overlap;
    ac.fill(0);
    quadrature.fill(0);
    let incoherent = 0,
      resolved = false;
    if (s > 0) {
      const layers = sample?.octSample?.leaf
        ? leafSection(
            image.scanMm,
            sample.lineCenterMm + (y + camera.heightMm - sample.spot.z) * scale,
            sample.octSample.infiltrated,
            diffuseField,
          )
        : [[0, 1]];
      for (const [z, amplitude] of layers) {
        const delay = opd + 2 * z;
        if (sample?.octSample?.leaf)
          image.leafExtentMm = Math.max(
            image.leafExtentMm,
            Math.abs(delay) / 2,
          );
        const omega = Math.abs(dk * delay) / pitch;
        const strength =
          amplitude *
          gaussian((sigma * omega) / 2) *
          Math.sqrt(sampleResponse(omega) * refResponse(omega));
        // Unresolved fringes lose contrast but still contribute mean power.
        incoherent += amplitude ** 2 - strength ** 2;
        if (strength) {
          resolved = true;
          addEcho(delay, strength);
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const base = r + s * (ac[i] ** 2 + quadrature[i] ** 2 + incoherent);
      const pixel = row * n + i;
      const expected = Math.max(0, envelope[i] * (base + ac[i] * contrast));
      raw[pixel] = Math.max(
        0,
        expected + noise[pixel] * Math.sqrt(expected / gain),
      );
      ac[i] = raw[pixel] - envelope[i] * base;
    }
    if (!contrast || !resolved) continue;
    for (let i = 0; i < n; i++) {
      const j = Math.min(n - 2, Math.floor(grid[i]));
      line[i] =
        (ac[j] + (grid[i] - j) * (ac[j + 1] - ac[j])) *
        (0.5 - 0.5 * Math.cos((tau * i) / (n - 1)));
    }
    fft.realTransform(spectrum, line);
    for (let i = 0; i < n / 2; i++) {
      const amplitude =
        (Math.hypot(spectrum[i * 2], spectrum[i * 2 + 1]) * 2) / n;
      depth[i * rows + row] = amplitude;
      if (amplitude > image.peak) {
        image.peak = amplitude;
        image.peakMm = i * bin;
      }
    }
  }
  if (!sample || !ref)
    return warn("Only one arm reaches the sensor. Check both returns.");
  if (!beam.line)
    return warn("Point illumination · Add a cylindrical lens for a line.");
  if (Math.abs(opd) / 2 >= image.rangeMm)
    return warn(
      "Outside the depth range. Move the reference stage toward equal paths.",
    );
  if (!sample.slit || !ref.slit)
    return warn(
      "Unfiltered return. Place the slit at the line focus before the grating.",
    );
  const percent = (t: number) =>
    t < 0.001 ? "<0.1%" : (100 * t).toFixed(1) + "%";
  if (Math.min(sample.slit.transmission, ref.slit.transmission) < 0.99)
    return warn(
      `Slit transmission · Sample ${percent(sample.slit.transmission)} · Reference ${percent(ref.slit.transmission)}. Check centering and focus.`,
    );
  if (!overlap || image.peak < 1e-10)
    return warn("Low visibility. Check focus, attenuation and alignment.");
  if (sample.clipped || ref.clipped)
    return warn("Some rays miss the sensor. Check focus and apertures.");
  return image;
}
