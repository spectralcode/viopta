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
type Jones = ReturnType<typeof linear>;
type Field = { polarization?: Jones; weight: number };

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
    magnitude: magnitude < 1e-14 ? 0 : magnitude,
    phase: Math.atan2(im, re),
  };
}
