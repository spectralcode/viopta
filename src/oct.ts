import FFT from "fft.js";
import {
  balancedReceiver,
  receiverFor,
  type Assembly,
  type DetectorPort,
} from "./catalog.ts";
import { incident, trace, type Beam, type Fields } from "./interference.ts";
import { output, visibility, type Light } from "./source.ts";

let fft: FFT;

// Synthetic axial section. Optical depths in air already include tissue index.
// The two surfaces, palisade boundary and distributed mesophyll scatterers
// return into the same collected mode, with repeatable speckle during a sweep.
const leafDepthMm = 0.25;
const scatterers = [
  [0, 0.42],
  [0.026, 0.09],
  [0.105, 0.08],
  [leafDepthMm, 0.12],
  ...Array.from({ length: 28 }, (_, i) => {
    const z = 0.03 + 0.216 * ((i * 0.61803398875 + 0.3) % 1);
    return [z, (z < 0.105 ? 0.006 : 0.021) * Math.exp(-3 * z)];
  }),
];
const totalReturn = scatterers.reduce((sum, [, power]) => sum + power, 0);
const echoes = scatterers.map(([depth, power]) => ({
  delay: 2 * depth,
  amplitude: Math.sqrt(power / totalReturn),
}));
function leafField(k: number) {
  let re = 0,
    im = 0;
  for (const echo of echoes) {
    re += echo.amplitude * Math.cos(k * echo.delay);
    im += echo.amplitude * Math.sin(k * echo.delay);
  }
  return { re, im };
}

export function receiverChannels(
  items: Assembly[],
  beams: Beam[],
  source?: Assembly,
) {
  const receiver = items.find((a) => a.role === "Balanced detector");
  function channel(port: DetectorPort) {
    const sensor = receiver ?? items.find((a) => a.role === port);
    return (
      sensor && incident(sensor, beams, source, receiver ? port : undefined)
    );
  }
  return { plus: channel("Detector +"), minus: channel("Detector −") };
}

// Integrate the incident fields over the active disk. Hold transverse modes and
// dispersion fixed at the center wavelength during the sweep.
function diode(
  { horizontal, screen, light, detector }: Fields,
  a?: Fields["a"],
  b?: Fields["b"],
  sign = 1,
) {
  const dark = { re: 0, im: 0, path: 0 };
  // Project the disk area perpendicular to the incoming ray.
  const weight = (arm?: Fields["a"]) =>
    arm
      ? arm.weight *
        Math.abs(arm.exit.x * horizontal.y - arm.exit.y * horizontal.x)
      : 0;
  const wa = weight(a),
    wb = weight(b);
  const { radiusMm } = receiverFor(detector);
  const pitch = radiusMm / 24;
  const p = screen.clone();
  const difference = a && b && sign ? a.opticalLength - b.opticalLength : 0;
  const delay = Math.abs(difference) < 1e-10 ? 0 : difference;
  const k = (2 * Math.PI * 1e6) / light.wavelengthNm;
  let sample = 0,
    reference = 0,
    re = 0,
    im = 0;
  for (let i = -24; i < 24; i++)
    for (let j = -24; j < 24; j++) {
      const x = (i + 0.5) * pitch,
        z = (j + 0.5) * pitch;
      if (Math.hypot(x, z) > radiusMm) continue;
      p.copy(screen).addScaledVector(horizontal, x);
      p.z += z;
      const u = a?.field(p) ?? dark,
        v = b?.field(p) ?? dark;
      sample += wa * (u.re ** 2 + u.im ** 2);
      reference += wb * (v.re ** 2 + v.im ** 2);
      if (!a || !b || !sign) continue;
      const phase = k * (u.path - v.path - delay) - a.gouy + b.gouy;
      const c = u.re * v.re + u.im * v.im,
        s = u.im * v.re - u.re * v.im;
      re += c * Math.cos(phase) - s * Math.sin(phase);
      im += s * Math.cos(phase) + c * Math.sin(phase);
    }
  const scale = (output(light) * 2 * pitch ** 2) / Math.PI;
  const gain = sign * 2 * scale * Math.sqrt(wa * wb) * visibility(light, delay);
  const arm = a ?? b;
  const background = (sample + reference) * scale;
  return {
    background,
    leaf: a?.leaf,
    integrated: detector.role === "Balanced detector",
    outputMm: arm?.splitterLength
      ? arm.opticalLength - arm.splitterLength
      : undefined,
    delay,
    power(k: number, field?: ReturnType<typeof leafField>) {
      const c = Math.cos(k * delay),
        s = Math.sin(k * delay);
      if (!a?.leaf) return background + gain * (re * c - im * s);
      const { re: x, im: y } = field ?? leafField(k);
      return (
        scale * (sample * (x * x + y * y) + reference) +
        gain * (re * (x * c - y * s) - im * (x * s + y * c))
      );
    },
  };
}

export function scan(items: Assembly[]) {
  const plus = trace(items, "Detector +"),
    minus = trace(items, "Detector −");
  const outputs = [plus, minus];
  // Count each interception once. The phase follows the output of the
  // recombiner even when the two detector heads exchange positions.
  const [positive, negative] = outputs.map((head) => {
    const a = outputs.find(({ a }) => a.receiver === head.detector)?.a;
    const b = outputs.find(
      ({ b }) => b.splitIndex && b.receiver === head.detector,
    )?.b;
    const pair = outputs.find((port) => port.a === a && port.b === b);
    const mixed = pair && pair.a.returnIndex && pair.b.returnIndex;
    return diode(head, a, b, !mixed ? 0 : pair === plus ? 1 : -1);
  });
  return { plus, minus, ...sweep(plus.light, positive, negative) };
}

export function balanced(plus: Fields, minus: Fields) {
  return sweep(
    plus.light,
    diode(plus, plus.a, plus.b),
    diode(minus, minus.a, minus.b),
  );
}

export function diodePower(head: Fields) {
  return diode(head, head.a, head.b).power(
    (2 * Math.PI * 1e6) / head.light.wavelengthNm,
  );
}

function sweep(
  light: Light,
  positive: ReturnType<typeof diode>,
  negative: ReturnType<typeof diode>,
) {
  const {
    wavelengthNm,
    sweepNm,
    sweepRateKhz,
    dutyPercent,
    samplesPerSweep: samples,
    linearK,
    reverse,
  } = light;
  const size = 4 * samples;
  if (fft?.size !== size) fft = new FFT(size);
  const pathDifferenceMm = positive.delay || negative.delay;
  const tauNm = 2 * Math.PI * 1e6;
  const k = (nm: number) => tauNm / nm;
  const longest = wavelengthNm + sweepNm / 2,
    shortest = wavelengthNm - sweepNm / 2;
  const start = k(longest),
    span = k(shortest) - start;
  const step = span / (samples - 1);
  const sweepUs = ((1000 / sweepRateKhz) * dutyPercent) / 100;
  const cycles = (Math.abs(pathDifferenceMm) * span) / (2 * Math.PI);
  const beatMhz = cycles / sweepUs;
  const leaf = positive.leaf || negative.leaf;
  const integrated = positive.integrated;
  const maxDelay = Math.max(
    ...[positive, negative].flatMap(({ delay, leaf }) => [
      Math.abs(delay),
      Math.abs(delay + (leaf ? 2 * leafDepthMm : 0)),
    ]),
  );
  // A reflector at depth z contributes cos(2 k z). Reject aliased peaks.
  const binMm = Math.PI / (size * step);
  const maxStep = linearK
    ? step
    : k(shortest) - k(shortest + sweepNm / (samples - 1));
  const outOfRange = maxDelay * maxStep >= Math.PI;
  const signal = new Float64Array(samples),
    windowed = new Float64Array(size);
  const background = positive.background - negative.background;
  for (let i = 0; i < samples; i++) {
    const w = linearK
      ? start + i * step
      : k(longest - (sweepNm * i) / (samples - 1));
    const field = leaf ? leafField(w) : undefined;
    signal[reverse ? samples - 1 - i : i] =
      positive.power(w, field) - negative.power(w, field);
  }
  // Approximate the shared difference amplifier by a single 3 dB pole.
  if (integrated) {
    const decay = Math.exp(
      (-2 * Math.PI * balancedReceiver.bandwidthMhz * sweepUs) / (samples - 1),
    );
    for (let i = 1; i < samples; i++)
      signal[i] += decay * (signal[i - 1] - signal[i]);
  }
  // Interpolate the time samples onto a uniform k grid before windowing.
  for (let i = 0; i < samples; i++) {
    const j = linearK
      ? i
      : ((longest - tauNm / (start + step * i)) * (samples - 1)) / sweepNm;
    const pos = Math.max(
      0,
      Math.min(samples - 1, reverse ? samples - 1 - j : j),
    );
    const lo = Math.min(samples - 2, Math.floor(pos));
    const value = signal[lo] + (signal[lo + 1] - signal[lo]) * (pos - lo);
    windowed[i] =
      ((value - background) *
        (1 - Math.cos((2 * Math.PI * i) / (samples - 1)))) /
      2;
  }
  const spectrum = new Float64Array(size * 2);
  fft.realTransform(spectrum, windowed);
  const profile = new Float64Array(size / 2);
  let peak = 0;
  for (let i = 0; i < profile.length; i++) {
    profile[i] =
      (4 * Math.hypot(spectrum[2 * i], spectrum[2 * i + 1])) / (samples - 1);
    if (profile[i] > profile[peak]) peak = i;
  }
  // Interpolate the windowed peak between FFT bins.
  const left = profile[peak - 1] ?? 0,
    right = profile[peak + 1] ?? 0;
  const shift =
    peak && profile[peak]
      ? (right - left) / (2 * (2 * profile[peak] - left - right))
      : 0;
  return {
    leaf,
    integrated,
    plusPathMm: positive.outputMm,
    minusPathMm: negative.outputMm,
    maxBeatMhz: (maxDelay * span) / (2 * Math.PI * sweepUs),
    maxDelay,
    signal,
    profile,
    binMm,
    outOfRange,
    sweepUs,
    cycles,
    beatMhz,
    pathDifferenceMm,
    peakMm:
      outOfRange || profile[peak] <= 1e-4 * output(light)
        ? null
        : (peak + shift) * binMm,
    plusMw: positive.power(k(wavelengthNm)),
    minusMw: negative.power(k(wavelengthNm)),
  };
}
