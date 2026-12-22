import FFT from "fft.js";

// Transverse coordinates are in beam radii. The reference Gaussian carries
// the rapidly changing quadratic phase and scale, even through a focus.
const extent = 8,
  fine = 256;
const plans = new Map<number, ReturnType<typeof plan>>();
function plan(size: number) {
  return {
    fft: new FFT(size),
    scratch: new Float64Array(2 * size * size),
    spectrum: new Float64Array(2 * size),
  };
}

function phaseTable(size: number, angle: (i: number) => number) {
  const values = new Float64Array(2 * size);
  for (let i = 0; i < size; i++) {
    const a = angle(i);
    values[2 * i] = Math.cos(a);
    values[2 * i + 1] = Math.sin(a);
  }
  return values;
}

function rotate(row: Float64Array, phase: Float64Array) {
  for (let i = 0; i < row.length; i += 2) {
    const re = row[i],
      im = row[i + 1];
    row[i] = re * phase[i] - im * phase[i + 1];
    row[i + 1] = im * phase[i] + re * phase[i + 1];
  }
}

// Scaled Fresnel propagation is a fractional Fourier transform in the
// Gaussian frame. Apply a phase, a convolution and a phase along each axis.
// Transposing after each axis keeps all transforms contiguous.
function propagate(data: Float64Array, horizontal: number, vertical: number) {
  const size = Math.sqrt(data.length / 2),
    pitch = extent / size,
    half = size / 2;
  if (!plans.has(size)) plans.set(size, plan(size));
  const { fft, scratch, spectrum } = plans.get(size)!;
  function axis(src: Float64Array, dest: Float64Array, angle: number) {
    const turns = Math.round(angle / Math.PI);
    const a = angle - turns * Math.PI;
    const before = phaseTable(
      size,
      (i) => -Math.tan(a / 2) * ((i - half) * pitch) ** 2,
    );
    const kernel = phaseTable(
      size,
      (i) =>
        a / 2 -
        Math.sin(a) * ((Math.PI * Math.min(i, size - i)) / (size * pitch)) ** 2,
    );
    for (let i = 0; i < size; i++) {
      const row = src.subarray(i * size * 2, (i + 1) * size * 2);
      rotate(row, before);
      fft.transform(spectrum, row);
      rotate(spectrum, kernel);
      fft.inverseTransform(row, spectrum);
      rotate(row, before);
      for (let j = 0; j < size; j++) {
        const k = 2 * (i + size * (turns % 2 ? (size - j) % size : j));
        dest[k] = row[j * 2];
        dest[k + 1] = row[j * 2 + 1];
      }
    }
  }
  axis(data, scratch, horizontal);
  axis(scratch, data, vertical);
}

export function spatialField(gaussian: boolean, resolution?: number) {
  let size = resolution ?? (gaussian ? 128 : fine);

  let data: Float64Array | undefined;
  let previous = 0,
    previousVertical = 0;
  let power = 1;
  function sampleMask(
    transmission: (x: number, y: number) => number,
    feature = 1,
  ) {
    // Refine at the first restrictive pupil, before any phase samples exist.
    if (!data && !resolution && feature < 0.6) size = fine;
    const pitch = extent / size,
      half = size / 2;
    const initial = !data;
    data ??= new Float64Array(2 * size * size);
    let total = 0;
    for (let j = 0, k = 0; j < size; j++)
      for (let i = 0; i < size; i++, k += 2) {
        const x = (i - half) * pitch,
          y = (j - half) * pitch;
        if (initial) data[k] = Math.exp(-x * x - y * y);
        const t = transmission(x, y);
        data[k] *= t;
        data[k + 1] *= t;
        total += data[k] ** 2 + data[k + 1] ** 2;
      }
    power = Math.min(1, (total * pitch * pitch * 2) / Math.PI);
  }
  // Resolve partial coverage only at an edge. Amplitude scales as √area.
  function pupil(inside: (x: number, y: number) => boolean, feature: number) {
    sampleMask((x, y) => {
      const h = extent / (2 * size);
      const center = inside(x, y);
      if (
        inside(x - h, y - h) === center &&
        inside(x + h, y - h) === center &&
        inside(x - h, y + h) === center &&
        inside(x + h, y + h) === center
      )
        return Number(center);
      let count = 0;
      for (let i = -7; i <= 7; i += 2)
        for (let j = -7; j <= 7; j += 2)
          if (inside(x + (h * i) / 8, y + (h * j) / 8)) count++;
      return Math.sqrt(count / 64);
    }, feature);
  }
  // Use the central half of the grid. An odd number of cells puts both
  // edges of a centered slit between samples, avoiding partial edge cells.
  function slit(halfWidth: number, offset: number) {
    const pitch = extent / size;
    const edge = (size / 4 - 0.5) * pitch;
    const ratio = Math.min(1, (halfWidth + Math.abs(offset)) / edge);
    sampleMask((x) => {
      const covered =
        (halfWidth - Math.abs(x * ratio + offset)) / (pitch * ratio) + 0.5;
      return (
        Math.sqrt(ratio * Math.max(0, Math.min(1, covered))) *
        Math.exp((1 - ratio ** 2) * x * x)
      );
    });
    return ratio;
  }
  if (!gaussian)
    sampleMask((x, y) =>
      x * x + y * y <= 1 ? Math.exp(x * x + y * y) / Math.SQRT2 : 0,
    );
  function advance(gouy: number, vertical = gouy) {
    if (
      data &&
      (Math.abs(gouy - previous) > 1e-10 ||
        Math.abs(vertical - previousVertical) > 1e-10)
    )
      propagate(data, gouy - previous, vertical - previousVertical);
    previous = gouy;
    previousVertical = vertical;
  }
  // Sample a display plane without changing the field used by the detector.
  function profile(gouy: number, vertical = gouy) {
    if (!data) return;
    const slice = data.slice();
    propagate(slice, gouy - previous, vertical - previousVertical);
    const amplitude = new Uint8Array(size * size);
    for (let i = 0; i < amplitude.length; i++) {
      amplitude[i] = Math.min(
        255,
        Math.round(192 * Math.sqrt(slice[2 * i] ** 2 + slice[2 * i + 1] ** 2)),
      );
    }
    return { amplitude, size, width: extent };
  }
  return {
    advance,
    profile,
    sampleMask,
    pupil,
    slit,
    at: (x: number, y: number) => amplitudeAt(data, x, y),
    get samples() {
      return data;
    },
    get power() {
      return power;
    },
  };
}

export function amplitudeAt(
  data: Float64Array | undefined,
  x: number,
  y: number,
) {
  if (!data) return { re: Math.exp(-x * x - y * y), im: 0 };
  const size = Math.sqrt(data.length / 2),
    pitch = extent / size,
    half = size / 2;
  x = x / pitch + half;
  y = y / pitch + half;
  if (x < 0 || y < 0 || x >= size - 1 || y >= size - 1) return { re: 0, im: 0 };
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j;
  const k = 2 * (i + j * size);
  const mix = (l: number) => data[l] * (1 - u) + data[l + 2] * u;
  return {
    re: mix(k) * (1 - v) + mix(k + 2 * size) * v,
    im: mix(k + 1) * (1 - v) + mix(k + 2 * size + 1) * v,
  };
}
