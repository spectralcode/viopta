import FFT from "fft.js";
import { sampleRadiusUm, scanWidthUm, type Assembly } from "./catalog.ts";
import type { response } from "./pinhole.ts";

// Approximate longitudinal sections. Rows give the outer radius, typical
// cell length, file count, start above the apex and taper length in µm.
const tip = [
  [5, 7, 1, 58, 12],
  [10, 7, 6, 58, 14],
  [16, 8, 10, 58, 17],
  [23, 8, 12, 58, 20], // stele, including pericycle
  [32, 9, 8, 52, 33], // endodermis
  [46, 10, 8, 45, 50], // cortex
  [58, 11, 20, 36, 67], // epidermis
  [65, 16, 24, 26, 78],
  [71, 20, 26, 14, 88],
  [76, 26, 28, 0, 98], // lateral root cap
];
const steleRadius = 31;
const halfLength = 300;
const matureRoot = [
  [6, 95, 1],
  [13, 82, 6],
  [22, 65, 12],
  [steleRadius, 86, 16],
  [41, 143, 8],
  [61, 175, 8],
  [75, 141, 20],
];
const { sin, cos, exp, sqrt, abs, PI } = Math;
const distanceToBoundary = (t: number) => abs(t - Math.round(t));
export const scanPixels = 400;

// Each depth samples the same lateral cell deformation on a subset of
// the finest grid. Evaluate it once per position in the field of view.
function rootGrid(size: number) {
  const u = new Float64Array(size * size);
  return { size, ripple: u.slice(), u: u.fill(NaN) };
}

// Fluorophore density in a longitudinal slice, before optical blur.
export function rootPlane(
  slide: Assembly,
  depthUm: number,
  size = scanPixels,
  chlorophyll = false,
  grid = rootGrid(size),
) {
  const stride = grid.size / size;
  const pitch = scanWidthUm(slide) / size;
  const pixels = new Float32Array(size * size);
  const mature = slide.specimen === "mature";
  const layers = mature ? matureRoot : tip;
  const variance = 0.21 ** 2 + pitch ** 2 / 12;
  const sigma = sqrt(variance);
  const edge = new Float64Array(layers.length),
    normal = edge.slice(),
    slope = edge.slice();
  for (let j = 0; j < size; j++) {
    const z = (size / 2 - j) * pitch - (slide.stageZUm ?? 0);
    const h = mature ? z : z + 90;
    if (mature ? abs(h) > halfLength : h < -2 || h > 600) continue;
    const d = depthUm - (slide.focusUm ?? 0) + 1.8 * cos(h / 47);
    if (abs(d) > sampleRadiusUm) continue;
    const axis =
      (slide.stageYUm ?? 0) +
      (mature ? 0.02 * h : 0.08 * z) +
      1.4 * sin(h / 31);
    if (chlorophyll) {
      if (mature) chloroplastRow(pixels, j, size, pitch, h, d, axis);
      continue;
    }
    // The radial gradient converts the implicit boundary to wall distance.
    for (let k = 0; k < layers.length; k++) {
      const [r, , , start, taper] = layers[k];
      const curve = mature ? 0 : r * r * exp((start - h) / taper);
      edge[k] = r * r - curve;
      slope[k] = mature ? 0 : curve / taper;
      normal[k] = 1 / sqrt(4 * Math.max(0, edge[k]) + slope[k] ** 2);
    }
    for (let i = 0; i < size; i++) {
      const x = (i - size / 2) * pitch - axis;
      if (abs(x) > sampleRadiusUm) continue;
      const index = (j * grid.size + i) * stride;
      if (Number.isNaN(grid.u[index])) {
        const warp =
          0.42 * sin(h * 0.14 + x * 0.28) +
          0.16 * cos(h * 0.42 - x * 0.34) +
          0.07 * sin(x * 1.6 + h * 0.87);
        grid.u[index] = x + warp;
        grid.ripple[index] =
          0.65 * sin(0.25 * x + 0.31 * h) +
          0.18 * cos(0.71 * x - 0.43 * h) +
          0.028 * x;
      }
      const u = grid.u[index],
        ripple = grid.ripple[index];
      const r2 = u * u + d * d;
      let k = 0;
      while (k < layers.length && r2 > edge[k] + slope[k] * ripple) k++;
      if (k === layers.length) continue;
      const [width, length, files, start] = layers[k];
      const r = sqrt(r2);
      const outer = (edge[k] + slope[k] * ripple - r2) * normal[k],
        inner = k
          ? (r2 - edge[k - 1] - slope[k - 1] * ripple) * normal[k - 1]
          : 100;
      const radial = Math.min(outer, inner);
      const sector =
        (Math.atan2(d, u) * files) / (2 * PI) + 0.5 + 0.06 * sin(h / 25 + k);
      const file = (Math.floor(sector) + files) % files;
      // Cross walls turn with the file as it curves around the apex.
      const t = mature ? h : Math.max(0, h - start + ripple);
      const arc = mature
        ? h + ripple
        : 240 * Math.log1p(t / 240) + (r - width) * exp(-t / 33);
      const row =
        arc / length +
        0.32 * sin(k * 7.9 + file * 1.8) +
        0.08 * cos((2 * arc) / length + k);
      const side = ((2 * r * PI) / files) * distanceToBoundary(sector);
      let seam = distanceToBoundary(row) * length * (mature ? 1 : 1 + t / 240);
      if (!mature && h < 60 && r < Math.min(20, width * 0.52)) {
        // Short columella columns below the quiescent center.
        const spacing = 7 + 0.11 * (60 - h);
        const column = (u + 0.6 * sin(k)) / spacing;
        const depth = d / spacing + 0.45;
        seam =
          Math.min(distanceToBoundary(column), distanceToBoundary(depth)) *
          spacing;
      } else if (k) seam = Math.min(seam, side);
      const wall =
        Math.min(radial, seam) -
        Math.max(0, 1 - abs(radial - seam)) ** 2 * 0.28;
      const brightness =
        0.44 +
        0.5 * (r / 70) +
        0.12 * sin(k * 7.3 + file + Math.floor(row) * 2.1);
      pixels[j * size + i] =
        0.002 +
        (brightness * exp((-0.5 * wall * wall) / variance) * 0.4) / sigma;
    }
  }
  return pixels;
}

// Fixed slide coordinates [X, Y, Z, radius] in µm. The first shell crosses
// the scan center. Pack the rest once so zoom and stage motion preserve them.
const beads = [
  [0, 12, 0, 12],
  [-18, -7, 4, 9],
];
let seed = 193;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < 160; i++) {
  const x = 60 * random() - 30,
    y = 200 * random() - 100,
    z = 200 * random() - 100,
    radius = 4 + 10 * random();
  if (
    beads.every(([a, b, c, r]) => Math.hypot(x - a, y - b, z - c) > radius + r)
  )
    beads.push([x, y, z, radius]);
}

// A fixed 3D population in the outer stele of the light-exposed mature
// root. Store by height so a scan row only visits nearby chloroplasts.
seed = 59;
const density = 7;
const chloroplasts = Array.from(
  { length: 2 * halfLength * density },
  (_, i) => {
    const angle = 2 * PI * random();
    const r = steleRadius - 3 - 15 * random() ** 1.6;
    return {
      x: r * cos(angle),
      depth: r * sin(angle),
      z: (i + random()) / density - halfLength,
      width: 1.1 + 1.1 * random(),
      height: 1.4 + 1.6 * random(),
      intensity: 0.9 + 1.8 * random(),
    };
  },
);

function chloroplastRow(
  pixels: Float32Array,
  j: number,
  size: number,
  pitch: number,
  h: number,
  d: number,
  axis: number,
) {
  if (abs(d) > steleRadius) return;
  const first = Math.max(0, Math.floor((h + halfLength - 3) * density));
  const end = Math.min(chloroplasts.length, (h + halfLength + 3) * density);
  for (let k = first; k < end; k++) {
    const { x, depth, z, width, height, intensity } = chloroplasts[k];
    const section = 1 - ((h - z) / height) ** 2 - ((d - depth) / width) ** 2;
    if (section <= 0) continue;
    const center = size / 2 + (axis + x) / pitch;
    const radius = (width * sqrt(section)) / pitch;
    for (
      let i = Math.max(0, Math.ceil(center - radius));
      i < Math.min(size, center + radius);
      i++
    )
      pixels[j * size + i] +=
        intensity *
        sqrt(Math.max(0, section - (((i - center) * pitch) / width) ** 2));
  }
}

function beadPlane(
  slide: Assembly,
  depthUm: number,
  size: number,
  thickness: number,
) {
  const pitch = scanWidthUm(slide) / size;
  const pixels = new Float32Array(size * size);
  for (const [x, y, z, radius] of beads) {
    const dx = depthUm - (slide.focusUm ?? 0) - x;
    // Average a fluorescent shell over the voxel along its surface normal.
    const axial = Math.min(1, (dx / radius) ** 2);
    const sigma = sqrt(
      0.5 ** 2 + (axial * thickness ** 2 + (1 - axial) * pitch ** 2) / 12,
    );
    const outer = radius + 4 * sigma;
    if (abs(dx) > outer) continue;
    const extent = sqrt(outer ** 2 - dx ** 2) / pitch;
    const u = size / 2 + (y + (slide.stageYUm ?? 0)) / pitch;
    const v = size / 2 - (z + (slide.stageZUm ?? 0)) / pitch;
    for (
      let j = Math.max(0, Math.ceil(v - extent));
      j < Math.min(size, v + extent);
      j++
    ) {
      const d2 = dx ** 2 + ((j - v) * pitch) ** 2;
      for (
        let i = Math.max(0, Math.ceil(u - extent));
        i < Math.min(size, u + extent);
        i++
      ) {
        const distance = sqrt(d2 + ((i - u) * pitch) ** 2) - radius;
        if (abs(distance) <= 4 * sigma)
          pixels[j * size + i] += exp(-0.5 * (distance / sigma) ** 2) / sigma;
      }
    }
  }
  return pixels;
}

// Gaussian convolution in two one-dimensional passes. Transpose the first
// result so both passes have the same memory layout.
// A strongly defocused spot covers many pixels. Convolve with the same
// symmetric Gaussian in frequency space, padding both ends with edge values.
function wideBlur(size: number, kernel: Float64Array) {
  const radius = kernel.length - 1;
  const n = 2 ** Math.ceil(Math.log2(size + 2 * radius));
  const fft = new FFT(n);
  const row = new Float64Array(n),
    filter = new Float64Array(2 * n);
  const spectrum = filter.slice(),
    result = filter.slice();
  row[0] = 1;
  for (let i = 1; i <= radius; i++) row[i] = row[n - i] = kernel[i];
  fft.realTransform(filter, row);
  return (data: Float32Array, start: number) => {
    row.fill(data[start], 0, radius);
    row.set(data.subarray(start, start + size), radius);
    row.fill(data[start + size - 1], radius + size);
    fft.realTransform(spectrum, row);
    // The transform of the even kernel is real.
    for (let i = 0; i <= n; i += 2) {
      spectrum[i] *= filter[i];
      spectrum[i + 1] *= filter[i];
    }
    fft.completeSpectrum(spectrum);
    fft.inverseTransform(result, spectrum);
    return result;
  };
}
export function blur(data: Float32Array, size: number, sigma: number) {
  if (sigma < 0.2) return data;
  const radius = Math.min(size, Math.ceil(3 * sigma));
  const kernel = Float64Array.from({ length: radius + 1 }, (_, i) =>
    exp(-0.5 * (i / sigma) ** 2),
  );
  const norm = 2 * kernel.reduce((a, b) => a + b) - 1;
  const convolve = radius >= 48 ? wideBlur(size, kernel) : undefined;
  for (let pass = 0; pass < 2; pass++) {
    const result = new Float32Array(data.length);
    for (let row = 0; row < size; row++) {
      const start = row * size;
      if (convolve) {
        const values = convolve(data, start);
        for (let i = 0; i < size; i++)
          result[i * size + row] = Math.max(0, values[2 * (i + radius)] / norm);
        continue;
      }
      for (let i = 0; i < size; i++) {
        let sum = data[start + i];
        for (let j = 1; j <= radius; j++)
          sum +=
            kernel[j] *
            (data[start + Math.max(0, i - j)] +
              data[start + Math.min(size - 1, i + j)]);
        result[i * size + row] = sum / norm;
      }
    }
    data = result;
  }
  return data;
}

// Reuse the current specimen slices as the optics change.
let lastView = "";
const slices = new Map<string, Float32Array>();
export function volumeScan(
  slide: Assembly,
  section: (depth: number) => ReturnType<typeof response>,
  chlorophyll = false,
) {
  const pixels = scanPixels;
  const span = scanWidthUm(slide);
  const view = [
    slide.specimen,
    span,
    slide.focusUm,
    slide.stageYUm,
    slide.stageZUm,
  ].join();
  if (view !== lastView) {
    slices.clear();
    lastView = view;
  }
  let grid: ReturnType<typeof rootGrid> | undefined;
  const image = new Float32Array(pixels ** 2);
  let top = new Float64Array(pixels),
    bottom = top.slice();
  const left = new Uint16Array(pixels),
    mix = new Float64Array(pixels);
  for (let i = -17; i <= 17; i++) {
    const k = abs(i),
      depth = (i * (k + 2)) / 2;
    if (abs(depth - (slide.focusUm ?? 0)) > sampleRadiusUm) continue;
    const { fraction, dy, dz, radius } = section(depth);
    if (!fraction) continue;
    const stride = k < 2 ? 1 : k < 4 ? 2 : k < 7 ? 4 : 8,
      size = pixels / stride,
      pitch = span / size;
    const thickness = k === 0 ? 1.5 : k + 1;
    const key = [chlorophyll, i].join();
    if (!slices.has(key))
      slices.set(
        key,
        slide.specimen === "beads"
          ? beadPlane(slide, depth, size, thickness)
          : rootPlane(
              slide,
              depth,
              size,
              chlorophyll,
              (grid ??= rootGrid(pixels)),
            ),
      );
    const plane = blur(slices.get(key)!, size, radius / (2 * pitch));
    // Integrated Gaussian excitation is conserved across depth. Weight by
    // the collected fraction and slice thickness, with a 5 µm reference layer.
    const weight = (fraction * thickness) / 5;
    for (let x = 0; x < pixels; x++) {
      const u = Math.max(0, Math.min(size - 1, x / stride - dy / pitch));
      left[x] = Math.floor(u);
      mix[x] = u - left[x];
    }
    // Adjacent output rows share the two interpolated rows of a coarse slice.
    let next = 0;
    for (let y = 0; y < pixels; y++) {
      const v = Math.max(0, Math.min(size - 1, y / stride + dz / pitch));
      const j = Math.floor(v);
      while (next <= j + 1) {
        const row = Math.min(size - 1, next++) * size;
        [top, bottom] = [bottom, top];
        for (let x = 0; x < pixels; x++) {
          const l = left[x],
            r = Math.min(l + 1, size - 1),
            t = mix[x];
          bottom[x] = plane[row + l] * (1 - t) + plane[row + r] * t;
        }
      }
      for (let x = 0; x < pixels; x++)
        image[y * pixels + x] +=
          weight * (top[x] + (bottom[x] - top[x]) * (v - j));
    }
  }
  return image;
}
