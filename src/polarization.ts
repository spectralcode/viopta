// Unit Jones vector in the beam's horizontal and vertical axes. Power stays
// in the path weight, so apertures and polarization losses count only once.
const radians = Math.PI / 180;
export function linear(deg: number) {
  return {
    hr: Math.cos(deg * radians),
    hi: 0,
    vr: Math.sin(deg * radians),
    vi: 0,
  };
}
export type Jones = ReturnType<typeof linear>;
type Field = { polarization?: Jones; weight: number };

// The normalized Stokes components give the ellipse axes and orientation.
export function ellipse(p?: Jones) {
  if (!p) return;
  const horizontal = p.hr ** 2 + p.hi ** 2;
  const q = 2 * horizontal - 1;
  const u = 2 * (p.hr * p.vr + p.hi * p.vi);
  const v = 2 * (p.hr * p.vi - p.hi * p.vr);
  const major = Math.sqrt((1 + Math.hypot(q, u)) / 2);
  return {
    horizontal,
    major,
    minor: Math.abs(v) / (2 * major),
    angleDeg: Math.atan2(u, q) / (2 * radians),
    phaseDeg: Math.atan2(v, u) / radians,
  };
}

// Ideal reflection reverses handedness. At normal incidence the H basis
// reverses with the ray, so only the V component changes sign.
export function reflected(p: Jones | undefined, c = 1, s = 0) {
  if (!p) return;
  return {
    hr: c * p.hr + s * p.vr,
    hi: c * p.hi + s * p.vi,
    vr: s * p.hr - c * p.vr,
    vi: s * p.hi - c * p.vi,
  };
}

// A symmetric lossless splitter puts reflection in quadrature with transmission.
export function splitField(beam: Field, reflect: boolean, reflectance: number) {
  beam.weight *= reflect ? reflectance : 1 - reflectance;
  const p = beam.polarization;
  if (reflect && p)
    beam.polarization = { hr: -p.hi, hi: p.hr, vr: -p.vi, vi: p.vr };
}

export function retard(
  p: Jones,
  deg: number,
  plate: "QuarterWave" | "HalfWave",
) {
  const { hr: c, vr: s } = linear(deg);
  // Project onto the slow axis and multiply that component by i or -1.
  const re = c * p.vr - s * p.hr,
    im = c * p.vi - s * p.hi;
  const dr = plate === "QuarterWave" ? -im - re : -2 * re;
  const di = plate === "QuarterWave" ? re - im : -2 * im;
  return {
    hr: p.hr - s * dr,
    hi: p.hi - s * di,
    vr: p.vr + c * dr,
    vi: p.vi + c * di,
  };
}

export function project({ polarization: p, weight }: Field, deg: number) {
  const axis = linear(deg);
  if (!p) return { polarization: axis, weight: weight / 2 };
  const { hr: c, vr: s } = axis;
  const re = c * p.hr + s * p.vr,
    im = c * p.hi + s * p.vi;
  const amplitude = Math.hypot(re, im);
  if (amplitude < 1e-14) return { polarization: axis, weight: 0 };
  return {
    weight: weight * amplitude ** 2,
    polarization: {
      hr: (c * re) / amplitude,
      hi: (c * im) / amplitude,
      vr: (s * re) / amplitude,
      vi: (s * im) / amplitude,
    },
  };
}

// The cross term uses E₁ · conj(E₂). Orthogonal fields still contribute DC.
export function polarizationOverlap(a?: Field, b?: Field) {
  if (!a?.polarization || !b?.polarization) return { magnitude: 0, phase: 0 };
  const u = a.polarization,
    v = b.polarization;
  const re = u.hr * v.hr + u.hi * v.hi + u.vr * v.vr + u.vi * v.vi;
  const im = u.hi * v.hr - u.hr * v.hi + u.vi * v.vr - u.vr * v.vi;
  const magnitude = Math.hypot(re, im);
  return {
    magnitude: magnitude < 1e-14 ? 0 : Math.min(1, magnitude),
    phase: Math.atan2(im, re),
  };
}

export function fringeAmplitude(
  a: number,
  b: number,
  overlap: ReturnType<typeof polarizationOverlap>,
) {
  return 2 * Math.sqrt(a * b) * overlap.magnitude;
}

export const orthogonalReturns =
  "Orthogonal polarizations. Adjust a wave plate in one arm.";
