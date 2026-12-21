import type { Vector3 as V } from "three";
import { clamp, sorghumTilt, title, type Assembly } from "./catalog.ts";
import { texture } from "./leaf.ts";
import type { Beam } from "./interference.ts";
import { axis, cdf, defaults, output } from "./source.ts";
import { blur } from "./samples.ts";
import { shotNoise } from "./shot-noise.ts";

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

// Convolve an elliptical Gaussian opening with the idler point spread.
// At large defocus the measurement approaches the mean over many openings.
function pore(
  x: number,
  y: number,
  variance: number,
  width: number,
  strength: number,
  background: number,
  mean: number,
) {
  const w = width ** 2 + variance,
    h = 10 ** 2 + variance;
  const spot =
    (strength * Math.exp(-0.5 * ((x * x) / w + (y * y) / h))) /
    Math.sqrt(w * h);
  return Math.max(
    0,
    mean + (background + spot - mean) * Math.exp(-variance / 1200),
  );
}

// Synthetic sorghum. A 145 × 55 µm pitch gives ~125 pores/mm². The weak
// elongated texture represents transmission variations along cell files.
function sorghum(x: number, y: number, variance: number) {
  const c = Math.cos(sorghumTilt),
    s = Math.sin(sorghumTilt);
  const across = c * x - s * y;
  const along = s * x + c * y;
  const u = across + 5 * texture(across / 54, along / 53, 1);
  const i = Math.round((u - 68) / 145);
  const row = along + 18 * texture(i, 0, 2);
  const j = Math.round(row / 55);
  const dx = u - (145 * i + 68) - 3 * texture(i, j, 3);
  const dy = row - 55 * j - 5 * texture(i, j, 4);
  const frequency = (2 * Math.PI) / 29;
  const files =
    Math.cos(frequency * u) * Math.exp(-0.5 * variance * frequency ** 2);
  const background =
    0.007 +
    0.004 * files +
    0.005 * texture(u / 15, along / 39, 5) * Math.exp(-variance / 200);
  return pore(
    dx,
    dy,
    variance,
    4,
    3.2 + 2.4 * texture(i, j, 7),
    background,
    0.0095,
  );
}

function fern(x: number, y: number, variance: number) {
  const background =
    0.004 +
    0.001 * Math.sin(x / 14) * Math.cos(y / 11) * Math.exp(-variance / 300);
  const i = Math.round(x / 78),
    j = Math.round(y / 86);
  const angle = 3.9 * i + 2.5 * j;
  const a = x - 78 * i - 16 * Math.cos(angle);
  const b = y - 86 * j - 20 * Math.sin(angle + 1);
  const dx = a * Math.cos(angle) - b * Math.sin(angle);
  const dy = a * Math.sin(angle) + b * Math.cos(angle);
  return pore(dx, dy, variance, 6, 4.4 + Math.sin(angle), background, 0.0065);
}

export const bins = 160;
const fieldUm = 137.5; // Camera field referred to the input of its 40× relay.
const pitch = fieldUm / bins;
const dark = 4000;
// The camera relay has a circular field. Spread the dark rate over its active area.
const xAt = (k: number) => (k % bins) + 0.5 - bins / 2;
const yAt = (k: number) => bins / 2 - Math.floor(k / bins) - 0.5;
const active = Uint8Array.from({ length: bins * bins }, (_, i) =>
  Number(Math.hypot(xAt(i), yAt(i)) < bins / 2),
);
const darkPerBin = dark / active.reduce((sum, n) => sum + n, 0);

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
  const count = active.length;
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
    const patch = leaf?.part.sorghum ? sorghum : fern;
    const transmission = (u: number, v: number) =>
      leaf
        ? patch(
            leaf.x + u * leaf.scale - (leaf.part.leafXUm ?? 0),
            leaf.y + v * leaf.scale - (leaf.part.leafYUm ?? 0),
            (leaf.radius / 2) ** 2,
          )
        : 1;
    for (let k = 0; k < count; k++) {
      const x = xAt(k),
        y = yAt(k);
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
    (n, i) => active[i] * (n * scale + (camera ? darkPerBin : 0)) * exposureS,
  );
  const cameraRate = singles.reduce((a, b) => a + b, 0) / exposureS;
  // Effective spectral and spatial overlap, chosen for ~80:1 peak to
  // baseline at the default leaf flux (Ryan et al., Fig. 1b).
  const pairedScale = scale * eta * 0.063 * accepted * exposureS;
  const counts = (n: number, i: number) => active[i] * n * pairedScale;
  const matches = joint.map(counts);
  const trueRate = matches.reduce((a, b) => a + b, 0) / exposureS;
  const chance = bucketRate * gatePs * 1e-12;
  // Both displays use this same exposure. Measure the accidental background
  // in an independent window of equal duration away from the timing peak.
  const { poisson } = shotNoise();
  const raw = matches.map((n, i) => poisson(n + singles[i] * chance));
  const background = singles.map((s) => poisson(s * chance));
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
                ? "Open beam · Insert a leaf before the bucket."
                : title(leaf.part) + " · 1527 nm probe";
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
    raw,
    background,
    field:
      sensor && leaf && Math.abs(sensor.scale) > 1e-6
        ? fieldUm * Math.abs(leaf.scale / sensor.scale)
        : 0,
    reference: project(blank).map(counts),
  };
}

export function ghostPixels(
  result: ReturnType<typeof ghostImage>,
  mode: string,
) {
  const { singles, raw, background, reference } = result;
  const corrected = mode === "transmission";
  let image: Float32Array =
    mode === "singles" ? singles.map(shotNoise().poisson) : raw;
  if (corrected) {
    // Smooth both histograms below the optical resolution before division.
    const smooth = (data: Float32Array) => blur(data, bins, 0.85);
    const flat = smooth(reference);
    image = smooth(raw.map((n, i) => n - background[i]));
    for (let i = 0; i < image.length; i++)
      image[i] = active[i] && flat[i] >= 1 ? image[i] / flat[i] : 0;
  }
  const max = corrected ? (result.leaf ? 0.06 : 1) : Math.max(1, ...image);
  return { max, image: image.map((n) => clamp(n / max, 0, 1)) };
}
