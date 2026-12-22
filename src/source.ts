import { Vector3 as V, type Vector3Like } from "three";
import type { Assembly } from "./catalog";

// Approximate the standard normal cumulative distribution.
// Normal CDF, Abramowitz & Stegun 26.2.17. Absolute error below 8e-8.
export function cdf(z: number) {
  if (!z) return z === 0 ? 0.5 : NaN;
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail =
    (Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI)) *
    t *
    (0.31938153 +
      t *
        (-0.356563782 +
          t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z < 0 ? tail : 1 - tail;
}

export const defaults = {
  wavelengthNm: 532,
  sweepNm: 0,
  sweepRateKhz: 20,
  dutyPercent: 100,
  samplesPerSweep: 8192,
  linearK: true,
  reverse: false,
  powerMw: 5,
  diameterMm: 1.8,
  divergenceMrad: 0,
  bandwidthNm: 0,
  elevationDeg: 0,
  polarizationDeg: 0,
  gaussian: true,
  enabled: true,
};
export const broadband = {
  ...defaults,
  wavelengthNm: 850,
  bandwidthNm: 35,
  diameterMm: 4,
};
export const sld = {
  ...broadband,
  wavelengthNm: 897.2,
  bandwidthNm: 151.7,
  diameterMm: 3.75,
};
export const fsLaser = {
  ...defaults,
  wavelengthNm: 800,
  diameterMm: 12,
  bandwidthNm: 3.8,
  powerMw: 1,
};
export const sweptSource = {
  ...defaults,
  wavelengthNm: 850,
  sweepNm: 30,
  bandwidthNm: 0.01,
};
export type Light = typeof defaults;
export const sweepSamples = [512, 1024, 2048, 4096, 8192, 16384];
export const wavelengthLimits = [350, 2000] as const;
export const diameterLimits = [0.1, 12] as const;
export const lightLimits = (swept: boolean) =>
  ({
    wavelengthNm: swept ? ([700, 1800] as const) : wavelengthLimits,
    powerMw: [0, 1000],
    diameterMm: diameterLimits,
    divergenceMrad: [-100, 100],
    elevationDeg: [-30, 30],
    bandwidthNm: [0, swept ? 20 : 200],
    polarizationDeg: [-180, 180],
    sweepNm: swept ? ([1, 300] as const) : ([0, 0] as const),
    sweepRateKhz: [0.1, 2000],
    dutyPercent: [1, 100],
  }) as const;
export const lightFor = (a: Assembly) =>
  a.light ??
  (a.optic === "SLD" ? sld : a.optic === "FsLaser" ? fsLaser : defaults);
export const output = (light: Light) => (light.enabled ? light.powerMw : 0);
// Aperture loss and component throughput are independent of display brightness.
type BeamPower = { weight: number; transverse: { power: number } };
export const throughput = (beam?: BeamPower) =>
  beam ? beam.weight * beam.transverse.power : 0;
export const beamPower = (beam: BeamPower & { light: Light }) =>
  output(beam.light) * throughput(beam);
export const axis = new V(0, 0, 1);

export function horizontalAxis(direction: V) {
  const horizontal = axis.clone().cross(direction);
  // A vertical intermediate leg needs a stable transverse reference.
  return horizontal.lengthSq() < 1e-20
    ? horizontal.set(1, 0, 0)
    : horizontal.normalize();
}
// Secondary sources and the handheld pointer start at a point along a unit ray.
export function emitAt(
  point: Vector3Like,
  d: Vector3Like,
  light: Partial<Light>,
) {
  return {
    xMm: point.x,
    yMm: point.y,
    heightMm: point.z,
    rotationRad: Math.atan2(d.y, d.x),
    light: {
      ...defaults,
      ...light,
      elevationDeg: (Math.asin(d.z) * 180) / Math.PI,
    },
  };
}
export function launch(a: Assembly) {
  const { elevationDeg } = lightFor(a);
  const direction = new V(1, 0, 0)
    .applyAxisAngle(new V(0, 1, 0), (-elevationDeg * Math.PI) / 180)
    .applyAxisAngle(axis, a.rotationRad);
  const right = horizontalAxis(direction);
  return { direction, right, up: direction.clone().cross(right) };
}

// Display colors, including false colors outside the visible band.
export function spectrum(nm: number) {
  const stops = [
    [350, 188, 100, 255],
    [405, 128, 60, 255],
    [455, 48, 103, 255],
    [490, 27, 230, 255],
    [515, 25, 255, 96],
    [532, 45, 255, 65],
    [565, 188, 255, 24],
    [590, 255, 192, 15],
    [615, 255, 88, 16],
    [650, 255, 39, 23],
    [780, 255, 40, 58],
    [2000, 255, 93, 152],
  ];
  const i = stops.findIndex(([n]) => nm <= n);
  const a = stops[Math.max(i - 1, 0)],
    b = stops[Math.max(i, 1)];
  const rgb = [1, 2, 3].map((k) =>
    Math.round(a[k] + ((nm - a[0]) / (b[0] - a[0])) * (b[k] - a[k])),
  );
  return {
    rgb,
    color: (rgb[0] << 16) + (rgb[1] << 8) + rgb[2],
    falseColor: nm < 380 || nm > 780,
  };
}

// Crown glass Sellmeier coefficients from the CC0 database in thirdparty/README.md.
export function glassIndex(nm: number) {
  const s = (nm / 1000) ** 2;
  return Math.sqrt(
    1 +
      (1.03961212 * s) / (s - 0.00600069867) +
      (0.231792344 * s) / (s - 0.0200179144) +
      (1.01046945 * s) / (s - 103.560653),
  );
}

// A complex marginal ray gives the Gaussian radius, wavefront curvature and
// Gouy phase. In glass the slopes are reduced angles (index times angle).
export function envelope(light: Light) {
  let x = light.diameterMm / 2,
    y = 0,
    u = light.divergenceMrad / 1000;
  let v = (light.wavelengthNm * 1e-6) / (Math.PI * x);
  // Trace unit height and unit angle from the sample. The first row
  // (A, B) of the ray matrix maps object position and slope to the sensor.
  let height = 0,
    slope = 0,
    b = 0,
    d = 0;
  function travel(distance: number) {
    x += distance * u;
    y += distance * v;
    height += distance * slope;
    b += distance * d;
  }
  function refract(power: number) {
    u -= power * x;
    v -= power * y;
    slope -= power * height;
    d -= power * b;
  }
  return {
    travel,
    startImage() {
      height = d = 1;
      slope = b = 0;
    },
    get angleTransfer() {
      return b;
    },
    get magnification() {
      return height;
    },
    // Change the reference radius without changing wavefront curvature or phase.
    rescale(ratio: number) {
      const curvature = this.curvature;
      u = (u - curvature * x) / ratio + curvature * x * ratio;
      v = (v - curvature * y) / ratio + curvature * y * ratio;
      x *= ratio;
      y *= ratio;
    },
    scatter(slope: number) {
      // Approximate a diffuser by adding angular variance to the beam.
      const scale = Math.hypot(u, v, slope) / Math.max(1e-12, Math.hypot(u, v));
      u *= scale;
      v *= scale;
    },
    thinLens(focalLengthMm: number) {
      refract(1 / focalLengthMm);
    },
    lens(
      radius: number,
      thickness: number,
      index: number,
      front: boolean,
      back: boolean,
    ) {
      const power = (index - 1) / radius;
      if (front) refract(power);
      travel(thickness / index);
      if (back) refract(power);
    },
    get radius() {
      return Math.max(0.00001, Math.hypot(x, y));
    },
    radiusAt(distance: number) {
      return Math.hypot(x + u * distance, y + v * distance);
    },
    gouyAt(distance: number) {
      return Math.atan2(y + v * distance, x + u * distance);
    },
    get slopeSquared() {
      return u * u + v * v;
    },
    get focus() {
      return -(x * u + y * v) / (u * u + v * v);
    },
    get curvature() {
      return (x * u + y * v) / this.radius ** 2;
    },
    get gouy() {
      return Math.atan2(y, x);
    },
  };
}

export function visibility(light: Light, differenceMm: number) {
  // Magnitude of the Fourier transform of a narrow Gaussian spectrum (FWHM).
  const a =
    (Math.PI * differenceMm * 1e6 * light.bandwidthNm) /
    light.wavelengthNm ** 2;
  return Math.exp((-a * a) / (4 * Math.LN2));
}
