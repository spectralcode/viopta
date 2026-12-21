import FFT from "fft.js";
import {
  focalLength,
  isLens,
  sensor,
  slitHeightMm,
  type Assembly,
} from "./catalog.ts";
import {
  fringeAmplitude,
  orthogonalReturns,
  polarizationOverlap,
} from "./polarization.ts";
import type { Beam } from "./interference.ts";
import { leafSection } from "./leaf.ts";
import { shotNoise } from "./shot-noise.ts";
import {
  octSpectrum,
  pixelPitch,
  fractionIn,
  intersectBand,
  spectralGain,
  slitFraction,
  weights,
} from "./spectral.ts";
import { output, beamPower } from "./source.ts";

const { columns: n, rows } = sensor;
const fft = new FFT(n);
// Oversample the complex envelope in both delay (4×) and wavenumber (2×).
// This keeps the cost of a broad point spread independent of the number of
// wavelengths. Interpolate the envelope, retaining the exact carrier phase.
const size = n * 8;
const synth = new FFT(size);
let fields: Float64Array;
const harmonics = new Float64Array(2 * size);

let noise: Float32Array;
const tau = 2 * Math.PI;
const gaussian = (x: number) => Math.exp(-2 * x * x);

const center = (b: Beam) => {
  const camera = b.receiver!;
  return (
    (b.spot.x - camera.xMm) * Math.cos(camera.rotationRad) +
    (b.spot.y - camera.yMm) * Math.sin(camera.rotationRad)
  );
};

// Invert the first-order grating equation at the sensor.
function wavelengthAt(beam: Beam) {
  const lens = beam.route
    .slice(beam.route.findIndex((a) => a.optic === "Grating") + 1)
    .find(isLens);
  const f = lens
    ? Math.abs(focalLength(lens))
    : beam.spot.distanceTo(beam.path[beam.gratingIndex]);
  const { sinIn, sinOut, grooves } = beam.dispersion!;
  const angle = Math.asin(sinOut),
    offset = center(beam);
  const pitch = pixelPitch(beam.receiver!);
  return (j: number) =>
    ((Math.sin(angle + Math.atan(((j - (n - 1) / 2) * pitch - offset) / f)) -
      sinIn) *
      1e6) /
    grooves;
}

export function cameraPower(camera: Assembly, beams: Beam[]) {
  let total = 0;
  for (const b of beams) {
    if (b.receiver !== camera) continue;
    if (b.dispersion && b.light.bandwidthNm && !b.light.sweepNm) {
      const nm = wavelengthAt(b);
      const range = intersectBand([nm(-0.5), nm(n - 0.5)], b.passband);
      total +=
        (beamPower(b) * fractionIn(b.light, range)) /
        fractionIn(b.light, b.passband);
    } else total += beamPower(b);
  }
  return total;
}

// Propagate the vertical stop to each sensor row. Gaussian coordinates at
// the two planes have correlation cos(ΔGouy), ±1 at conjugate planes.
function rowPower(b: Beam, y: number, pitch: number) {
  const vertical = b.line ? b.vertical : b.wave;
  const u = (y + b.receiver!.heightMm - b.spot.z) / vertical.radius;
  const power = beamPower(b) * gaussian(u);
  const slit = b.slit;
  if (!slit || slit.along === 1) return power;
  const phase = vertical.gouy - slit.verticalGouy;
  const offset = slit.z + slit.height * u * Math.cos(phase);
  const blur =
    slit.height *
    Math.hypot(Math.sin(phase), pitch / (Math.sqrt(3) * vertical.radius));
  return (power * slitFraction(slitHeightMm / 2, offset, blur)) / slit.along;
}

// At fringe frequency ω (rad/mm), the two copies of the slit field in
// the optical transfer function separate by λBω/(2π). Only their common
// opening contributes. B vanishes when the camera images the slit.
function slitResponse(b: Beam) {
  const { slit, wave } = b;
  if (!slit) return () => 1;
  const shear =
    (slit.radius * wave.radius * Math.abs(Math.sin(wave.gouy - slit.gouy))) / 4;
  return (omega: number, radius = slit.radius) =>
    slitFraction(slit.half - omega * shear, slit.x, radius) / slit.across;
}

// Gaussian pupil matched to the incident beam. Across the line, illumination
// and collection overlap in one confocal dimension. Along the line, propagate
// the field to neighboring pixels through the actual return relay.
function lineFocus(sample: Beam, pixelMm: number) {
  if (!sample.lineFocus || !sample.line) return;
  const { distance, waist, slope } = sample.lineFocus;
  const { vertical, slit } = sample;
  const conjugate = -vertical.angleTransfer / vertical.magnification;
  const rayleigh = waist / slope;
  // Approximate the rectangular pixel by a Gaussian of equal variance.
  const width2 = waist ** 2 + pixelMm ** 2 / 6;
  function response(depth: number) {
    const illumination = (depth - distance) / rayleigh;
    const collection = (depth - conjugate) / rayleigh;
    const gain = (1 + (illumination ** 2 + collection ** 2) / 2) ** -0.25;
    const defocus = (collection * waist ** 2) / width2;
    const radius = Math.sqrt(width2 * (1 + defocus ** 2));
    // A layer displaced by d adds 2d of propagation before the return optics.
    // Recompute slit loss and spectral blur at each layer.
    function spot({
      magnification,
      angleTransfer,
    }: typeof vertical | NonNullable<typeof slit>) {
      return Math.hypot(
        magnification * waist,
        slope * (angleTransfer + magnification * (2 * depth - distance)),
      );
    }
    return {
      gain,
      defocus,
      radius,
      slitRadius: slit && spot(slit),
      cameraRadius: spot(sample.wave),
    };
  }
  return { distance, response };
}

export function lineImage(
  camera: Assembly | undefined,
  beams: Beam[],
  section = leafSection,
) {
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
    sampleLens: undefined as Assembly | undefined,
    focusMm: undefined as number | undefined,
    lateralMm: 0,
    lowNm: 0,
    highNm: 0,
    peakMm: 0,
    peak: 0,
    status: "",
  };
  const warn = (status: string) => ({ ...image, status });
  if (!camera) return warn("Add a 2D camera at the spectrometer output.");
  const hits = beams
    .filter((b) => b.receiver === camera && beamPower(b) > 0)
    .sort((a, b) => beamPower(b) - beamPower(a));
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
  const pitch = pixelPitch(camera);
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

  const lambda = wavelengthAt(beam);
  image.lowNm = lambda(0);
  image.highNm = lambda(n - 1);
  if (image.lowNm <= 0 || image.highNm <= image.lowNm)
    return warn("Check grating and camera alignment.");
  const k = Float64Array.from({ length: n }, (_, i) => (tau * 1e6) / lambda(i));
  const {
    power: envelope,
    dk,
    resample,
    noiseWeight,
    status,
  } = octSpectrum(k, light);
  const bin = Math.PI / (n * dk);
  image.rangeMm = (n / 2) * bin;
  image.scanMm = sample?.scanMm ?? 0;
  const magnification = sample?.vertical.magnification ?? 0;
  if (sample && Math.abs(magnification) < 1e-8)
    return warn("The camera cannot resolve the line. Check the relay lenses.");
  const scale = sample ? 1 / magnification : 0;
  image.spanMm = rows * pitch * Math.abs(scale);
  image.illuminationMm = sample ? 2 * sample.lineRadius : 0;
  const opd = sample && ref ? sample.opticalLength - ref.opticalLength : 0;
  const carrier = (k[0] + k[n - 1]) / 2;
  const step = dk / 2;
  const frequency = k.map((w) => (carrier - w) / step);
  const window = new Float64Array(n * 6);
  for (let i = 0; i < n; i++)
    weights(frequency[i] - Math.floor(frequency[i]), window, 6 * i);
  const polarization = polarizationOverlap(sample, ref);
  const sampleGain = k.map(spectralGain(sample)),
    refGain = k.map(spectralGain(ref)),
    shared = sampleGain.map((s, i) => Math.sqrt(s * refGain[i]));
  const cos = k.map((w) => Math.cos(w * opd + polarization.phase));
  const sin = k.map((w) => Math.sin(w * opd + polarization.phase));
  const kernel = new Float64Array(6);
  fields ??= new Float64Array(2 * size * rows);
  fields.fill(0);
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
  const variance = pitch ** 2 / 12 + (ref ?? beam).wave.radius ** 2 / 8;
  const overlap =
    sample && ref
      ? gaussian(
          (center(sample) - center(ref)) /
            Math.hypot(sample.wave.radius, ref.wave.radius),
        )
      : 0;
  const pixelMm = pitch * Math.abs(scale);
  const focus = sample && lineFocus(sample, pixelMm);
  if (focus && sample) {
    image.sampleLens = sample.route
      .slice(0, sample.route.indexOf(sample.octSample!))
      .reverse()
      .find(isLens);
    image.focusMm = focus.distance;
    image.lateralMm = focus.response(0).radius * Math.sqrt(2 * Math.LN2);
  }
  const ac = new Float64Array(n),
    unresolved = new Float64Array(rows),
    line = new Float64Array(n),
    spectrum = new Float64Array(2 * n);
  // Reuse a standard normal frame and scale the variance with photon flux.
  noise ??= Float32Array.from({ length: raw.length }, shotNoise().normal);
  const gain = 12.5e6; // Illustrative photoelectrons per unit of integrated power.
  // Sum complex fields before mixing with the reference or sampling shot noise.
  // Normalize over the full line, so light outside the camera stays lost.
  function addEcho(
    row: number,
    delay: number,
    amplitude: number,
    depth: number,
  ) {
    const psf = focus?.response(depth);
    const leaf = sample?.octSample?.leaf;
    const radius = leaf && psf ? psf.radius / pixelMm : 0;
    const defocus = leaf && psf ? psf.defocus : 0;
    const limit = Math.min(rows - 1, Math.floor(2.5 * radius));
    let norm = 1;
    for (let j = 1; j <= limit; j++) norm += 2 * gaussian(j / radius);
    if (radius > rows / 2.5) norm = radius * Math.sqrt(Math.PI / 2);
    const omega = Math.abs(dk * delay) / pitch;
    const field = amplitude / Math.sqrt(norm);
    const power = field ** 2 * sampleResponse(0, psf?.slitRadius);
    const sigma2 =
      variance + (psf?.cameraRadius ?? (sample ?? beam).wave.radius) ** 2 / 8;
    const strength =
      field *
      (psf?.gain ?? 1) *
      Math.exp(-0.5 * sigma2 * omega ** 2) *
      Math.sqrt(sampleResponse(omega, psf?.slitRadius) * refResponse(omega));
    const z = delay - opd;
    const bin = (z * size * step) / tau;
    const start = Math.floor(bin);
    const resolved = Math.abs(strength) > 1e-12;
    if (resolved) weights(bin - start, kernel);
    const phase = carrier * z - 0.5 * Math.atan(defocus);
    for (
      let j = Math.max(0, row - limit);
      j <= Math.min(rows - 1, row + limit);
      j++
    ) {
      const u2 = radius ? ((row - j) / radius) ** 2 : 0;
      const weight = Math.exp(-u2);
      // Unresolved fringes still contribute mean power.
      unresolved[j] += weight ** 2 * (power - strength ** 2);
      if (!resolved) continue;
      const angle = defocus * u2 + phase;
      const c = weight * strength * Math.cos(angle),
        s = weight * strength * Math.sin(angle);
      for (let i = 0; i < 6; i++) {
        const index = 2 * (j * size + ((start + i - 2) & (size - 1)));
        fields[index] += c * kernel[i];
        fields[index + 1] += s * kernel[i];
      }
    }
  }
  if (sample)
    for (let row = 0; row < rows; row++) {
      if (!sample.octSample?.leaf) {
        addEcho(row, opd, 1, 0);
        continue;
      }
      const layers = section(
        image.scanMm,
        sample.lineCenterMm +
          (yAt(row) + camera.heightMm - sample.spot.z) * scale,
        sample.octSample.infiltrated,
        diffuseField,
      );
      // The phantom stores optical depth n·z. Paraxial propagation uses z/n.
      const surface = layers[0][0];
      for (const [z, amplitude] of layers) {
        const delay = opd + 2 * z;
        image.leafExtentMm = Math.max(image.leafExtentMm, Math.abs(delay) / 2);
        addEcho(row, delay, amplitude, surface + (z - surface) / 1.345 ** 2);
      }
    }
  for (let row = 0; row < rows; row++) {
    const y = yAt(row);
    const s = sample ? rowPower(sample, y, pitch) : 0;
    const r = ref ? rowPower(ref, y, pitch) : 0;
    const contrast = fringeAmplitude(s, r, polarization) * overlap;
    synth.transform(
      harmonics,
      fields.subarray(row * size * 2, (row + 1) * size * 2),
    );
    let resolved = false,
      shotVariance = 0;
    for (let i = 0; i < n; i++) {
      const pixel = row * n + i;
      const start = Math.floor(frequency[i]);
      let re = 0,
        im = 0;
      for (let j = 0; j < 6; j++) {
        const index = 2 * ((start + j - 2) & (size - 1));
        const coeff = window[6 * i + j];
        re += harmonics[index] * coeff;
        im += harmonics[index + 1] * coeff;
      }
      ac[i] = re * cos[i] - im * sin[i];
      if (ac[i] && shared[i]) resolved = true;
      const base =
        r * refGain[i] +
        s * sampleGain[i] * (re * re + im * im + unresolved[row]);
      const expected = Math.max(
        0,
        envelope[i] * (base + ac[i] * contrast * shared[i]),
      );
      shotVariance += (expected / gain) * noiseWeight[i] ** 2;
      raw[pixel] = Math.max(
        0,
        expected + noise[pixel] * Math.sqrt(expected / gain),
      );
      ac[i] = raw[pixel] - envelope[i] * base;
    }
    if (status || !contrast || !resolved) continue;
    resample(ac, line);
    fft.realTransform(spectrum, line);
    // Only label peaks above five times the estimated RMS shot noise.
    const threshold = 5 * Math.sqrt(shotVariance) * 2;
    for (let i = 0; i < n / 2; i++) {
      const amplitude = Math.hypot(spectrum[i * 2], spectrum[i * 2 + 1]) * 2;
      depth[i * rows + row] = amplitude;
      if (amplitude > threshold && amplitude > image.peak) {
        image.peak = amplitude;
        image.peakMm = i * bin;
      }
    }
  }
  if (status) return warn(status);
  if (!sample || !ref)
    return warn("Only one arm reaches the sensor. Check both returns.");
  if (!polarization.magnitude) return warn(orthogonalReturns);
  if (!sample.lineFocus)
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
