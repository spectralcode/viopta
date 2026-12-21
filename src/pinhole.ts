// Coordinates in the specimen plane, in µm. Defocus includes the offset
// between the pinhole plane and the paraxial image of the scanned point.
export type Aperture = {
  na: number;
  radius: number;
  y: number;
  z: number;
  defocus: number;
  wavelength: number;
};

const { PI, sqrt, cos, sin, abs } = Math;
const pupil = 80,
  step = 0.16,
  bins = 512;
let rings: Float64Array | undefined;

// The angular average of a plane wave is J0. Cache the radial diffraction
// kernel for a circular pupil, with dimensionless radius u = 2π NA r / λ.
function kernel() {
  const values = new Float64Array(pupil * bins);
  const directions = Float64Array.from({ length: 64 }, (_, k) =>
    cos((PI * (k + 0.5)) / 64),
  );
  for (let i = 0; i < bins; i++) {
    const u = (i + 0.5) * step;
    for (let j = 0; j < pupil; j++) {
      const rho = (j + 0.5) / pupil;
      let sum = 0;
      for (let k = 0; k < directions.length; k++)
        sum += cos(u * rho * directions[k]);
      values[i * pupil + j] = (2 * rho * sum) / (directions.length * pupil);
    }
  }
  return values;
}

// Integrate the defocused pupil field in concentric annuli. Far from
// focus the geometrical cone approximates the broad diffraction pattern.
function encircled(wavelength: number, depth: number, na: number) {
  const scale = (2 * PI * na) / (wavelength * step);
  const phase = (PI * depth * na ** 2) / wavelength;
  const blend = Math.min(1, Math.max(0, (abs(phase) - 16) / 8));
  const geometric = (r: number) => Math.min(1, (r / (na * depth)) ** 2);
  if (blend === 1) return geometric;
  rings ??= kernel();
  const energy = new Float64Array(bins + 1),
    re = new Float64Array(pupil),
    im = re.slice();
  for (let j = 0; j < pupil; j++) {
    const angle = phase * ((j + 0.5) / pupil) ** 2;
    re[j] = cos(angle);
    im[j] = sin(angle);
  }
  for (let i = 0; i < bins; i++) {
    let x = 0,
      y = 0;
    for (let j = 0; j < pupil; j++) {
      const v = rings[i * pupil + j];
      x += v * re[j];
      y += v * im[j];
    }
    energy[i + 1] = energy[i] + ((x * x + y * y) * (i + 0.5) * step * step) / 2;
  }
  return (r: number) => {
    const u = Math.min(bins, r * scale),
      i = Math.min(bins - 1, Math.floor(u));
    const t = (u * u - i * i) / (2 * i + 1);
    const wave = energy[i] + t * (energy[i + 1] - energy[i]);
    return blend ? wave + (geometric(r) - wave) * blend : wave;
  };
}

// A displaced circular stop cuts a chord along each radial direction.
// Integrating the energy between its two ends also handles subpixel holes.
export function transmission(hole?: Aperture, depth = 0) {
  if (!hole) return () => 1;
  const energy = encircled(hole.wavelength, hole.defocus + depth, hole.na);
  const a = hole.radius;
  return (distance: number) => {
    if (!distance) return energy(a);
    const angle = distance > a ? Math.asin(a / distance) : PI;
    let sum = 0;
    for (let i = 0; i < 32; i++) {
      const theta = ((i + 0.5) * angle) / 32;
      const center = distance * cos(theta);
      const half = sqrt(Math.max(0, a * a - (distance * sin(theta)) ** 2));
      sum +=
        energy(Math.max(0, center + half)) - energy(Math.max(0, center - half));
    }
    return Math.max(0, Math.min(1, (sum * angle) / (PI * 32)));
  };
}

// Multiply the illumination intensity by the collection probability.
// Tabulate radial transmission only over the illuminated area.
export function response(
  hole: Aperture | undefined,
  depth: number,
  waist: number,
) {
  const pass = transmission(hole, depth);
  const y = hole?.y ?? 0,
    z = hole?.z ?? 0,
    offset = Math.hypot(y, z);
  const start = Math.max(0, offset - 2 * waist),
    pitch = (4 * waist) / 160;
  const table = hole
    ? Float64Array.from({ length: 161 }, (_, i) => pass(start + i * pitch))
    : undefined;
  function detect(u: number, v: number) {
    if (!table) return 1;
    const t = Math.min(
      160,
      Math.max(0, (Math.hypot(u + y, v + z) - start) / pitch),
    );
    const i = Math.min(159, Math.floor(t));
    return table[i] + (table[i + 1] - table[i]) * (t - i);
  }
  const point = (u: number, v: number) =>
    Math.exp((-2 * (u * u + v * v)) / waist ** 2) * detect(u, v);
  // Match the integral, centroid and width for convolution with a tissue slice.
  let weight = 0,
    total = 0,
    dy = 0,
    dz = 0,
    r2 = 0;
  for (let i = -8; i <= 8; i++)
    for (let j = -8; j <= 8; j++) {
      const u = (i * waist) / 4,
        v = (j * waist) / 4;
      const light = Math.exp(-(i * i + j * j) / 8),
        w = light * detect(u, v);
      total += light;
      weight += w;
      dy += u * w;
      dz += v * w;
      r2 += (u * u + v * v) * w;
    }
  dy /= weight || 1;
  dz /= weight || 1;
  const radius = sqrt(
    Math.max(0, 2 * (r2 / (weight || 1) - dy * dy - dz * dz)),
  );
  return { point, fraction: weight / total, dy, dz, radius };
}
