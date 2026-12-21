import FFT from "fft.js";
import { modelEye, type Assembly } from "./catalog.ts";
import {
  fringeAmplitude,
  orthogonalReturns,
  polarizationOverlap,
} from "./polarization.ts";
import { throughput } from "./source.ts";
import { type Beam, laserSelected } from "./interference.ts";
import { cosine, octSpectrum, period, spectralGain } from "./spectral.ts";
import { texture } from "./leaf.ts";

export const aoDefaults = {
  correctionPct: 100,
  defocusUm: 0,
  wheelD: 0,
  // Fixed one-way optical length difference of the two patch cords.
  fiberTrimMm: 622.087,
  membraneUm: 160,
};
const tau = 2 * Math.PI;
export const fiberPorts = [
  "SLD",
  "Spectrometer",
  "Probe",
  "Reference",
] as const;

// Equivalent Zernike mix calibrated to the two RMS and 800 nm Strehl
// endpoints (Matthias 2019, p. 103). Defocus is controlled separately.
function pupil(correctionPct: number, nm: number) {
  const residual = 0.064;
  const amplitude =
    Math.sqrt(0.27 ** 2 - residual ** 2) * (1 - correctionPct / 100);
  const rms = Math.hypot(amplitude, residual);
  const map = new Float32Array(40 * 32);
  let re = 0,
    im = 0,
    count = 0;
  for (let i = 0; i < map.length; i++) {
    const x = ((i % 40) - 19.5) / 12.5,
      y = (Math.floor(i / 40) - 15.5) / 13.333;
    const r = x * x + y * y;
    if (r > 1) continue;
    const astig = Math.sqrt(6) * (x * x - y * y),
      coma = Math.sqrt(8) * (3 * r - 2) * x;
    const spherical = Math.sqrt(5) * (6 * r * r - 6 * r + 1),
      trefoil = Math.sqrt(8) * y * (3 * x * x - y * y);
    const horizontalTrefoil = Math.sqrt(8) * x * (x * x - 3 * y * y);
    const w = (map[i] =
      (amplitude * (5 * astig + coma + 2 * spherical + 4 * horizontalTrefoil)) /
        Math.sqrt(46) +
      residual * trefoil);
    re += Math.cos((tau * 1000 * w) / nm);
    im += Math.sin((tau * 1000 * w) / nm);
    count++;
  }
  return { map, rms, strehl: (re * re + im * im) / (count * count) };
}

export const pixels = 2048,
  columns = 161;
const fft = new FFT(pixels);
const low = 800,
  high = 1030;
const k = Float64Array.from(
  { length: pixels },
  (_, i) => (tau * 1e6) / (low + ((high - low) * i) / (pixels - 1)),
);
const dk = (k[0] - k[pixels - 1]) / (pixels - 1);
const pitch = Math.PI / (pixels * dk);

// Width of an isolated reflector's amplitude at half maximum in air.
// Zero padding samples the main lobe between depth bins.
const padded = new FFT(8 * pixels);
function axialWidth(
  spectrum: ReturnType<typeof octSpectrum>,
  power: Float64Array,
) {
  const line = new Float64Array(padded.size);
  const out = new Float64Array(2 * padded.size);
  spectrum.resample(power, line);
  padded.realTransform(out, line);
  const half = out[0] / 2;
  let prev = out[0];
  for (let i = 1; i < padded.size / 2; i++) {
    const v = Math.hypot(out[2 * i], out[2 * i + 1]);
    if (v <= half)
      return (
        (2 * (i - 1 + (prev - half) / (prev - v)) * pitch * 1000 * pixels) /
        padded.size
      );
    prev = v;
  }
  return 0;
}

export function adaptiveImage(items: Assembly[], paths: Beam[]) {
  const laser = laserSelected(items);
  const probe = paths.find((b) => b.stop === "Retinal phantom");
  const back = paths.find((b) => b.source.optic === "Eye");
  const ref = paths.find(
    (b) => b.source.optic === "Reference" && b.receiver?.optic === "Reference",
  );
  const dm = probe?.route.find((a) => a.optic === "DM");
  const sensor = back?.receiver?.optic === "Shack" && throughput(back) > 0;
  const wave = pupil(
    dm ? (dm.correctionPct ?? aoDefaults.correctionPct) : 0,
    probe?.light.wavelengthNm ?? 800,
  );
  const result = {
    ...wave,
    laser,
    sensor,
    illuminated: throughput(probe) > 1e-9,
    status: "",
    peakMm: 0,
    peak: 0,
    resolutionUm: 0,
    focusUm: (probe?.wave.focus ?? 0) * 1000,
    x: probe?.scanMm ?? 0,
    y: probe?.lineCenterMm ?? 0,
    rangeMm: (pitch * pixels) / 2,
    raw: new Float32Array(pixels),
    depth: new Float32Array(pixels / 2),
    section: new Float32Array((columns * pixels) / 2),
  };
  const warn = (status: string) => ({ ...result, status });
  if (!laser && !items.some((a) => a.optic === "Coupler"))
    return warn("Connect a 50/50 fiber coupler.");
  if (!paths.length)
    return warn(
      laser
        ? "Enable the femtosecond laser or insert the flip mirror."
        : "Check the SLD and fiber collimators.",
    );
  if (!probe || throughput(probe) < 1e-9)
    return warn("No light at the target. Check the sample arm.");
  if (laser)
    return warn(
      sensor
        ? "Laser mode · Return at wavefront sensor"
        : "Check the return path to the wavefront sensor.",
    );
  if (!items.some((a) => a.optic === "Spectrometer"))
    return warn("Connect a fiber spectrometer.");
  if (!ref || !throughput(ref))
    return warn("No reference return. Check the folds and end mirror.");
  if (back?.receiver?.optic !== "Probe" || !throughput(back))
    return warn("No return at the sample fiber.");
  const { wavelengthNm, bandwidthNm, powerMw } = probe.light;
  if (!bandwidthNm) return warn("Set a nonzero SLD bandwidth.");
  const delay =
    probe.opticalLength +
    (probe.source.fiberTrimMm ?? aoDefaults.fiberTrimMm) -
    ref.opticalLength / 2;
  const gap =
    ((probe.route.at(-1)!.membraneUm ?? aoDefaults.membraneUm) *
      modelEye.index) /
    1000;
  const compensated = ref.route.some((a) => a.optic === "Compensator");
  // Taper the outer 10% at each end to suppress ringing from the band edges.
  const spectrum = octSpectrum(k, probe.light, 0.2);
  if (!spectrum.captured) return warn(spectrum.status);
  const refGain = k.map(spectralGain(ref)),
    returnGain = spectralGain(back);
  const sampleGain = k
    .map(spectralGain(probe))
    .map((g, i) => g * returnGain(k[i]));
  const overlap = polarizationOverlap(back, ref);
  const refPower = throughput(ref);
  const samplePower = throughput(probe) * throughput(back) * wave.strehl ** 2;
  const gain = fringeAmplitude(samplePower, refPower, overlap);
  const shared = spectrum.power.map(
    (p, i) => p * gain * Math.sqrt(refGain[i] * sampleGain[i]),
  );
  if (!spectrum.status && compensated && shared.some(Boolean))
    result.resolutionUm = axialWidth(spectrum, shared);
  const ac = new Float64Array(pixels),
    quad = new Float64Array(pixels),
    line = new Float64Array(pixels),
    out = new Float64Array(2 * pixels);
  const center = (columns - 1) / 2;
  const scale = powerMw / 2;
  const phaseScale = k.map((w) => (2 * w * period) / tau);
  const phase = k.map((w) => {
    const chirp = compensated
      ? 0
      : 80 * ((w - (tau * 1e6) / wavelengthNm) / 1000) ** 2;
    return ((overlap.phase + chirp) * period) / tau;
  });
  // A line camera acquires one spectrum per position. Approximate the fast
  // scan around the traced center with a 2.2 mm telecentric field.
  for (let col = 0; col < columns; col++) {
    if ((spectrum.status || !gain) && col !== center) continue;
    const x = result.x + (1.1 * (col - center)) / center,
      y = result.y;
    const film = 0.014 * x + 0.006 * Math.sin(5 * x + 3 * y);
    const retina = gap + 0.025 * x * x + 0.013 * Math.sin(5 * x + 4 * y);
    ac.fill(0);
    function echo(offset: number, strength: number) {
      const z = delay + offset;
      if (Math.abs(z) >= result.rangeMm) return;
      const radius = probe!.wave.radiusAt(offset / modelEye.index);
      const coupling = 1 / Math.sqrt(1 + (radius / 0.009) ** 2);
      const amplitude = strength * coupling;
      for (let j = 0; j < pixels; j++) {
        const index = Math.round(phaseScale[j] * z + phase[j]);
        ac[j] += amplitude * cosine[index & (period - 1)];
        if (col === center)
          quad[j] += amplitude * cosine[(index - period / 4) & (period - 1)];
      }
    }
    // Two surfaces of the 11 µm film and synthetic scattering behind it.
    echo(film, 0.07);
    echo(film + 0.011 * 1.5, -0.05);
    echo(retina, 0.28);
    for (let i = 1; i <= 12; i++) {
      const grain = texture(x * 73, y * 73, i);
      const scatter = texture(x * 56, y * 56, i + 12);
      echo(
        retina + 0.014 * i + 0.007 * grain,
        (0.11 + 0.09 * scatter) * Math.exp(-0.15 * i),
      );
    }
    for (let i = 0; i < pixels; i++) {
      const cross = ac[i] * shared[i];
      if (col === center)
        result.raw[i] =
          scale *
          (cross +
            spectrum.power[i] *
              (refGain[i] * refPower +
                sampleGain[i] * samplePower * (ac[i] ** 2 + quad[i] ** 2)));
      ac[i] = cross;
    }
    if (spectrum.status) return warn(spectrum.status);
    if (!overlap.magnitude) return warn(orthogonalReturns);
    spectrum.resample(ac, line);
    fft.realTransform(out, line);
    for (let j = 0; j < pixels / 2; j++) {
      const value = scale * Math.sqrt(out[2 * j] ** 2 + out[2 * j + 1] ** 2);
      result.section[j * columns + col] = value;
      if (col === center) {
        result.depth[j] = value;
        if (value > result.peak) {
          result.peak = value;
          result.peakMm = j * pitch;
        }
      }
    }
  }
  if (!result.peak)
    return warn(
      "Outside the depth range. Move the reference stage toward zero delay.",
    );
  if (!compensated)
    result.status = "Uncompensated dispersion · Broadened echoes";
  return result;
}
