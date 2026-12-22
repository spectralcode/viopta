import { Vector3 as V } from "three";
import { axis, cdf, type envelope, type Light } from "./source.ts";
import { inBand } from "./channels.ts";
import { prism, slitHeightMm, type Assembly, type Band } from "./catalog.ts";

// Integrate a filtered spectrum over finite wavenumber bins. The sinc of
// each bin avoids a spurious revival at delays beyond the coherence length.
export function spectralBins(light: Light, band?: Band, steps = 24) {
  const { wavelengthNm: nm, sweepNm, bandwidthNm } = light;
  const half = sweepNm / 2 || 3 * bandwidthNm;
  if (!half || (!band && !sweepNm && bandwidthNm < nm * 0.03)) return;
  const [lo, hi] = intersectBand([Math.max(1, nm - half), nm + half], band);
  if (hi <= lo) return [];
  const count = sweepNm && light.linearK ? 1 : steps;
  const dk = (2e6 * Math.PI * (1 / lo - 1 / hi)) / count;
  const first = (2e6 * Math.PI) / hi;
  return Array.from({ length: count }, (_, j) => {
    const k = first + j * dk;
    return {
      k: k + dk / 2,
      half: dk / 2,
      power:
        fractionIn(light, [(2e6 * Math.PI) / (k + dk), (2e6 * Math.PI) / k]) /
        fractionIn(light, [lo, hi]),
    };
  });
}

export const spectralDefaults = {
  grooves: 1200,
  scanDeg: 0,
  slitUm: 30,
  pixelUm: 10,
  scatterDeg: 2,
};
export const pixelPitch = (camera: Assembly) =>
  (camera.pixelUm ?? spectralDefaults.pixelUm) / 1000;
export const slitWidth = (a: Assembly) =>
  (a.slitUm ?? spectralDefaults.slitUm) / 1000;

// Six-point Lagrange weights about a fractional grid position.
export function weights(t: number, out: Float64Array, offset = 0) {
  for (let j = -2; j <= 3; j++) {
    let v = 1;
    for (let k = -2; k <= 3; k++) if (k !== j) v *= (t - k) / (j - k);
    out[offset + j + 2] = v;
  }
}

// Fraction of a Gaussian source's total power below a wavelength in nm.
function spectralIntegral(light: Light) {
  const sigma = light.bandwidthNm / Math.sqrt(8 * Math.LN2);
  return (nm: number) => cdf((nm - light.wavelengthNm) / sigma);
}

export function intersectBand([lo, hi]: Band, previous?: Band): Band {
  return previous
    ? [Math.max(lo, previous[0]), Math.min(hi, previous[1])]
    : [lo, hi];
}

// A swept source spends equal time per k or per wavelength interval.
// A stationary broadband source has a Gaussian power spectrum.
export function fractionIn(light: Light, band?: Band) {
  if (!band) return 1;
  const [lo, hi] = band;
  if (hi < lo) return 0;
  const { wavelengthNm: nm, sweepNm, linearK } = light;
  if (sweepNm) {
    const start = nm - sweepNm / 2,
      end = nm + sweepNm / 2;
    const a = Math.max(start, lo),
      b = Math.min(end, hi);
    if (b <= a) return 0;
    return linearK
      ? (1 / a - 1 / b) / (1 / start - 1 / end)
      : (b - a) / sweepNm;
  }
  if (!light.bandwidthNm) return Number(inBand(nm, band));
  const below = spectralIntegral(light);
  return below(hi) - below(lo);
}

// Path weights already include the integrated transmission. Restore the
// in-band spectral density when resolving individual wavelengths.
export function spectralGain(beam?: { light: Light; passband?: Band }) {
  if (!beam?.passband) return () => 1;
  const band = beam.passband,
    gain = 1 / fractionIn(beam.light, band);
  return (k: number) => (inBand((2 * Math.PI * 1e6) / k, band) ? gain : 0);
}

// Integrate over each pixel, keeping only the power inside the camera band.
export function octSpectrum(k: Float64Array, light: Light, taper = 1) {
  const n = k.length;
  const nm = k.map((w) => (2 * Math.PI * 1e6) / w);
  const integral = spectralIntegral(light);
  let left = integral(nm[0] - (nm[1] - nm[0]) / 2);
  const power = nm.map((v, i) => {
    const width = i < n - 1 ? nm[i + 1] - v : v - nm[i - 1];
    const right = integral(v + width / 2);
    const fraction = right - left;
    left = right;
    return fraction;
  });
  const total = (a: Float64Array) => a.reduce((sum, v) => sum + v, 0);
  const captured = total(power);

  // Convert pixel power to power per uniform k bin and taper the edges.
  // A full cosine taper is a Hann window.
  const dk = (k[0] - k[n - 1]) / (n - 1);
  const start = new Uint16Array(n),
    kernel = new Float64Array(n * 6);
  for (let i = 0, j = 0; i < n; i++) {
    const target = k[0] - dk * i;
    while (j < n - 2 && k[j + 1] > target) j++;
    const width = k[j] - k[j + 1];
    const pixel = j + (k[j] - target) / width;
    start[i] = Math.max(0, Math.min(n - 6, j - 2));
    weights(pixel - start[i] - 2, kernel, 6 * i);
    const edge = Math.min(i, n - 1 - i) / (n - 1);
    const window = Math.sin(Math.PI * Math.min(0.5, edge / taper)) ** 2;
    for (let r = 0; r < 6; r++) kernel[6 * i + r] *= (window * dk) / width;
  }
  function resample(input: Float64Array, out: Float64Array) {
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let r = 0; r < 6; r++)
        sum += kernel[6 * i + r] * input[start[i] + r];
      out[i] = sum;
    }
  }
  // Calibrate the coherent gain from the source alone, before introducing
  // sample reflections, path losses, phase errors or detector noise.
  const response = new Float64Array(n);
  resample(power, response);
  const gain = captured / (total(response) || 1);
  // Contributions from the same camera pixel share its shot noise.
  const noiseWeight = new Float64Array(n);
  for (let i = 0; i < n; i++)
    for (let r = 0; r < 6; r++) {
      kernel[6 * i + r] *= gain;
      noiseWeight[start[i] + r] += kernel[6 * i + r];
    }
  const status =
    captured < 1e-6
      ? "Source outside the spectrometer band."
      : 2 * Math.max(...power) >= captured
        ? "Spectrum too narrow to resolve depth. Increase the bandwidth."
        : "";
  return { power, captured, dk, resample, noiseWeight, status };
}

// The 1/e² intensity radius is twice the standard deviation.
export function slitFraction(half: number, offset: number, radius: number) {
  if (half <= 0) return 0;
  return (
    cdf((2 * (half - offset)) / radius) - cdf((-2 * (half + offset)) / radius)
  );
}

type Wave = ReturnType<typeof envelope>;
export function slitField(
  half: number,
  x: number,
  z: number,
  wave: Wave,
  vertical: Wave,
) {
  const { radius, gouy } = wave;
  const across = slitFraction(half, x, radius);
  const along = slitFraction(slitHeightMm / 2, z, vertical.radius);
  return {
    half,
    x,
    z,
    radius,
    gouy,
    magnification: wave.magnification,
    angleTransfer: wave.angleTransfer,
    height: vertical.radius,
    verticalGouy: vertical.gouy,
    across,
    along,
    transmission: across * along,
  };
}

// Quantize phase to within 0.1 mrad when summing millions of OCT phasors.
export const period = 32768;
export const cosine = Float64Array.from({ length: period }, (_, i) =>
  Math.cos((2 * Math.PI * i) / period),
);
export const spectrometerBend = Math.atan2(2, 1);
export const scanAngle = (a: Assembly) =>
  ((a.scanDeg ?? spectralDefaults.scanDeg) * Math.PI) / 180;
export const gratingAngle = (nm: number, grooves: number) =>
  spectrometerBend / 2 +
  Math.acos(
    Math.min(1, (nm * 1e-6 * grooves) / (2 * Math.sin(spectrometerBend / 2))),
  );

// Opposite faces of a convex pickoff and a concave roof. The ridge runs along Z.
export function prismHit(a: Assembly, p: V, d: V) {
  const front = new V(0, -1, 0).applyAxisAngle(axis, a.rotationRad);
  const side = axis.clone().cross(front);
  const ridge = new V(a.xMm, a.yMm, a.heightMm);
  const roof = a.optic === "Roof";
  if (!roof) ridge.addScaledVector(front, prism.halfWidthMm / 2);
  const delta = ridge.sub(p);
  for (const sign of [-1, 1]) {
    const normal = front
      .clone()
      .addScaledVector(side, roof ? -sign : sign)
      .normalize();
    const dot = d.dot(normal);
    if (dot >= -1e-9) continue;
    const distance = delta.dot(normal) / dot;
    if (distance <= 0.001) continue;
    const x = sign * (d.dot(side) * distance - delta.dot(side));
    if (
      x >= -1e-8 &&
      x <= prism.halfWidthMm &&
      Math.abs(d.z * distance - delta.z) <= prism.heightMm / 2
    )
      return { distance, normal, ridge: Math.abs(x) < 1e-8 };
  }
}

// Conserve tangential wavevector plus one reciprocal grating vector.
export function diffract(d: V, normal: V, nm: number, grooves: number) {
  const side = axis.clone().cross(normal);
  const sinIn = d.dot(side);
  const sinOut = sinIn + nm * 1e-6 * grooves;
  const cos2 = 1 - sinOut ** 2 - d.z ** 2;
  if (cos2 <= 0 || d.dot(normal) <= 0) return;
  const z = d.z;
  d.copy(normal).multiplyScalar(Math.sqrt(cos2)).addScaledVector(side, sinOut);
  d.z = z;
  return { sinIn, sinOut, grooves };
}
