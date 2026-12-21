import type { Vector3 as V } from "three";
import { clamp, type Assembly } from "./catalog.ts";
import type { Beam } from "./interference.ts";
import { axis, defaults, output } from "./source.ts";
import { blur } from "./samples.ts";

// Ryan et al., Optica 11, 1261 (2024). Nominal wavelengths in nm,
// full coincidence window in ps and exposure in seconds.
// Focus the Gaussian pump to a 137.5 µm diameter at the crystal 75 mm away.
export const ghostPump = {
  ...defaults,
  wavelengthNm: 401,
  diameterMm: 0.31,
  divergenceMrad: -1.67,
};
export const ghostDefaults = {
  gatePs: 500,
  delayPs: 1167,
  exposureS: 300,
  leafXUm: 0,
  leafYUm: 0,
};
export const signalNm = 543;
const idlerNm = 1527;
export type Pair = { rate: number; widthUm: number; gaussian: boolean };
export type GhostPlane = {
  part: Assembly;
  x: number;
  y: number;
  scale: number;
  radius: number;
};

export function pairSources(pump: Beam) {
  const { light, spot, exit } = pump;
  if (pump.stop !== "SPDC" || !output(light)) return [];
  // One shared emission distribution per pump path. The effective pair yield
  // is illustrative. The two powers count the energy of each photon once.
  const pair: Pair = {
    rate: 2e5 * output(light) * pump.weight * pump.transverse.power,
    widthUm: Math.min(1000, pump.wave.radius * 2000),
    gaussian: light.gaussian,
  };
  return [signalNm, idlerNm].map((wavelengthNm) => ({
    ...pump.route.at(-1)!,
    xMm: spot.x,
    yMm: spot.y,
    heightMm: spot.z,
    rotationRad: Math.atan2(exit.y, exit.x),
    light: {
      ...defaults,
      wavelengthNm,
      powerMw: (pair.rate * 1.98644586e-13) / wavelengthNm,
      elevationDeg: (Math.asin(exit.z) * 180) / Math.PI,
      // One correlated point. The cone gives ~14 µm FWHM at 2×.
      diameterMm: (2 * wavelengthNm * 1e-6) / (Math.PI * 0.082),
    },
    pair,
  }));
}

export function ghostPlane(
  part: Assembly,
  delta: V,
  normal: V,
  scale: number,
  radius: number,
): GhostPlane {
  return {
    part,
    x: delta.dot(axis.clone().cross(normal)) * 1000,
    y: delta.z * 1000,
    scale,
    radius: radius * 1000,
  };
}

// A synthetic patch of rabbit's foot fern. Sparse transmissive features
// represent possible stomata. Coordinates and blur standard deviation are in µm.
function fern(leaf: GhostPlane, u: number, v: number) {
  const x = leaf.x + u * leaf.scale - (leaf.part.leafXUm ?? 0);
  const y = leaf.y + v * leaf.scale - (leaf.part.leafYUm ?? 0);
  const variance = (leaf.radius / 2) ** 2;
  const background =
    0.004 +
    0.001 * Math.sin(x / 14) * Math.cos(y / 11) * Math.exp(-variance / 300);
  // Integrate an elliptical Gaussian opening against the idler point spread.
  if (variance > 8000) return 0.0065;
  const i = Math.round(x / 78),
    j = Math.round(y / 86);
  const angle = 3.9 * i + 2.5 * j;
  const a = x - 78 * i - 16 * Math.cos(angle);
  const b = y - 86 * j - 20 * Math.sin(angle + 1);
  const dx = a * Math.cos(angle) - b * Math.sin(angle);
  const dy = a * Math.sin(angle) + b * Math.cos(angle);
  const w = 36 + variance,
    h = 100 + variance;
  const spot =
    ((4.4 + Math.sin(angle)) *
      Math.exp(-0.5 * ((dx * dx) / w + (dy * dy) / h))) /
    Math.sqrt(w * h);
  // When the blur spans many pores, approach their mean transmission.
  return 0.0065 + (background + spot - 0.0065) * Math.exp(-variance / 1200);
}

// Approximate the normal CDF for the measured 215 ps FWHM timing peak.
const cdf = (z: number) =>
  0.5 + 0.5 * Math.tanh(0.797885 * (z + 0.044715 * z ** 3));
export const bins = 64;
const fieldUm = 137.5; // Camera field referred to the input of its 40× relay.
const pitch = fieldUm / bins;
const dark = 4000;

export function ghostImage(items: Assembly[], beams: Beam[]) {
  const camera = items.find((a) => a.optic === "TimeCamera");
  const bucket = items.find((a) => a.optic === "Bucket");
  const paired = beams.filter((b) => b.source.pair);
  const signal = paired.find((b) => b.receiver && b.receiver === camera);
  const idler = paired.find(
    (b) =>
      b.receiver &&
      b.receiver === bucket &&
      (!signal || b.source.pair === signal.source.pair),
  );
  const pair = (signal ?? idler)?.source.pair;
  const sensor = signal?.sensorPlane,
    disk = idler?.sensorPlane,
    leaf = idler?.specimen;
  const { gatePs, delayPs, exposureS } = { ...ghostDefaults, ...camera };
  const delay =
    signal && idler
      ? (idler.opticalLength - signal.opticalLength) / 0.299792458
      : 0;
  const sigma = 215 / 2.355;
  const residual = delayPs - delay;
  const accepted =
    cdf((residual + gatePs / 2) / sigma) - cdf((residual - gatePs / 2) / sigma);
  const count = bins * bins;
  const illumination = new Float32Array(count),
    blank = new Float32Array(count),
    transmitted = new Float32Array(count);
  let total = 0,
    collected = 0;
  // Integrate over shared emission positions. Only the idler sees the leaf.
  // The bucket sums over its entire active area without reporting a position.
  if (pair) {
    const step = (2 * pair.widthUm) / bins;
    const diffuse = sensor && Math.abs(sensor.scale) * pair.widthUm < 4 * pitch;
    const density = (u: number, v: number) => {
      const r2 = (u * u + v * v) / pair.widthUm ** 2;
      return pair.gaussian ? Math.exp(-8 * r2) : Number(r2 < 0.25);
    };
    function aperture(u: number, v: number) {
      if (!disk) return 0;
      const r = Math.hypot(disk.x + u * disk.scale, disk.y + v * disk.scale);
      return (
        cdf((2 * (75 - r)) / disk.radius) *
        (1 - Math.exp(-2 * (75 / disk.radius) ** 2))
      );
    }
    const transmission = (u: number, v: number) =>
      leaf ? fern(leaf, u, v) : 1;
    for (let k = 0; k < count; k++) {
      const x = (k % bins) + 0.5 - bins / 2,
        y = bins / 2 - Math.floor(k / bins) - 0.5;
      const u = x * step,
        v = y * step;
      const flux = density(u, v);
      total += flux;
      collected += flux * aperture(u, v) * transmission(u, v);
      if (!sensor) continue;
      // Back-project the center of each camera bin to the crystal. Forward
      // rounding would leave a checkerboard when the pump spot widens.
      const a = diffuse ? u : (x * pitch - sensor.x) / sensor.scale;
      const b = diffuse ? v : (y * pitch - sensor.y) / sensor.scale;
      illumination[k] = diffuse
        ? flux
        : density(a, b) * (pitch / (step * sensor.scale)) ** 2;
      blank[k] = illumination[k] * aperture(a, b);
      transmitted[k] = blank[k] * transmission(a, b);
    }
  }
  const rate = pair && total ? pair.rate / total : 0;
  const efficiency = (beam?: Beam) =>
    beam ? beam.weight * beam.transverse.power : 0;
  const eta = 0.2 * efficiency(idler);
  const bucketRate = (bucket ? dark : 0) + collected * rate * eta;
  const width = (sensor?.radius ?? 0) / (2 * pitch);
  function project(flux: Float32Array) {
    if (width < bins / 2) return blur(flux, bins, width);
    // A very defocused spot spills past the camera and fills the active area.
    const captured = (2 * cdf(bins / (2 * width)) - 1) ** 2;
    return flux.fill((flux.reduce((a, b) => a + b, 0) * captured) / count);
  }
  const cameraFlux = project(illumination);
  const joint = project(transmitted);
  const scale = rate * 0.08 * efficiency(signal);
  const singles = cameraFlux.map(
    (n) => (n * scale + (camera ? dark / count : 0)) * exposureS,
  );
  const cameraRate = singles.reduce((a, b) => a + b, 0) / exposureS;
  const matches = joint.map((n) => n * scale * eta * accepted * exposureS);
  const trueRate = matches.reduce((a, b) => a + b, 0) / exposureS;
  const chance = bucketRate * gatePs * 1e-12;
  const status =
    !camera || !bucket
      ? "Add a time-tagging camera and bucket detector."
      : !paired.length
        ? "Aim a 401 nm pump at the ppKTP crystal."
        : !signal || cameraRate <= dark + 1
          ? "Align the 543 nm arm with the camera."
          : !idler || bucketRate <= dark + 1
            ? "Focus the 1527 nm arm on the bucket detector."
            : accepted < 0.01
              ? "Timing mismatch. Match the delay to recover pairs."
              : !leaf
                ? "Open beam · Insert a fern leaf before the bucket."
                : "Fern leaf · 1527 nm transmission";
  return {
    status,
    delay,
    gatePs,
    exposureS,
    delayPs,
    bucketRate,
    cameraRate,
    trueRate,
    leaf: !!leaf,
    accidentalRate: cameraRate * chance,
    singles,
    matches,
    chance,
    field:
      sensor && leaf && Math.abs(sensor.scale) > 1e-6
        ? fieldUm * Math.abs(leaf.scale / sensor.scale)
        : 0,
    reference: project(blank).map(
      (n) => n * scale * eta * accepted * exposureS,
    ),
  };
}

// Reproducible shot noise keeps a stationary exposure stable while orbiting.
export function ghostPixels(
  result: ReturnType<typeof ghostImage>,
  mode: string,
) {
  let seed = 193;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function poisson(mean: number) {
    if (mean > 40)
      return Math.max(
        0,
        Math.round(
          mean +
            Math.sqrt(-2 * mean * Math.log(random())) *
              Math.cos(2 * Math.PI * random()),
        ),
      );
    const limit = Math.exp(-mean);
    let n = 0;
    for (let p = random(); p > limit; p *= random()) n++;
    return n;
  }
  const { singles, matches, chance, reference } = result;
  const data = singles.map((s, i) => {
    if (mode === "singles") return poisson(s);
    const n = poisson(matches[i] + s * chance);
    return mode === "pairs" ? n : n - poisson(s * chance);
  });
  // Subtract an equal-duration offset gate. Smooth both histograms before
  // dividing by the expected blank exposure through the same collection optics.
  const corrected = mode === "transmission";
  const image = corrected ? blur(data, bins, 1.1) : data;
  if (corrected) {
    const flat = blur(reference, bins, 1.1);
    for (let i = 0; i < image.length; i++)
      image[i] = flat[i] >= 1 ? Math.max(0, image[i] / flat[i]) : 0;
  }
  const max = corrected ? (result.leaf ? 0.06 : 1) : Math.max(1, ...image);
  return { max, image: image.map((n) => clamp(n / max, 0, 1)) };
}
