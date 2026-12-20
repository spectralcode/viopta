import { sampleRadiusUm, scanWidthUm, type Assembly } from "./catalog.ts";
import type { response } from "./pinhole.ts";

// Nested cell files curve around the apex. Each row gives the mature radius,
// height above the tip, taper length and typical cell length, all in µm.
const layers = [
  [5, 60, 14, 7],
  [10, 56, 17, 7],
  [15, 52, 21, 8],
  [20, 48, 25, 8],
  [26, 44, 31, 9],
  [34, 39, 36, 9],
  [47, 34, 44, 11],
  [58, 29, 53, 12],
  [65, 21, 61, 15],
  [70, 11, 69, 18],
  [74, 0, 76, 21],
];
const { sin, cos, exp, sqrt, abs, PI } = Math;
export const scanPixels = 400;

// Fluorophore density in a longitudinal slice, before optical blur.
export function rootPlane(
  slide: Assembly,
  depthUm: number,
  size = scanPixels,
  chlorophyll = false,
) {
  const pitch = scanWidthUm(slide) / size;
  const pixels = new Float32Array(size * size);
  const variance = 0.26 ** 2 + pitch ** 2 / 12;
  const sigma = sqrt(variance);
  const edge = new Float64Array(layers.length),
    normal = edge.slice(),
    slope = edge.slice();
  for (let j = 0; j < size; j++) {
    const h = 90 + (size / 2 - j) * pitch - (slide.stageZUm ?? 0);
    if (h < -2 || h > 600) continue;
    // At height h each file is a ring. The gradient converts its implicit
    // surface equation to an approximate perpendicular wall distance.
    for (let k = 0; k < layers.length; k++) {
      const [r, b, l] = layers[k],
        curve = r * r * exp((b - h) / l);
      edge[k] = r * r - curve;
      normal[k] = 1 / sqrt(4 * Math.max(0, edge[k]) + (curve / l) ** 2);
      slope[k] = curve / l;
    }
    const bend = 0.08 * (h - 90) + 1.4 * sin(h / 31);
    const d = depthUm - (slide.focusUm ?? 0) + 1.8 * cos(h / 47);
    if (abs(d) > sampleRadiusUm) continue;
    const cap = Math.max(0, 1 - h / 60) ** 2 * 490;
    const tilt = exp(-Math.max(0, h - 40) / 24);
    for (let i = 0; i < size; i++) {
      const x = (i - size / 2) * pitch - (slide.stageYUm ?? 0) - bend;
      if (abs(x) > sampleRadiusUm) continue;
      const warp =
        0.55 * sin(h * 0.16 + x * 0.28) +
        0.18 * cos(h * 0.62 - x * 0.34) +
        0.1 * sin(x * 1.6 + h * 0.87);
      const u = x + warp;
      const ripple =
        0.65 * sin(0.25 * x + 0.31 * h) +
        0.18 * cos(0.71 * x - 0.43 * h) +
        0.028 * x;
      const r2 = u * u + d * d;
      const ring = (r2 * r2) / (r2 + cap + 1e-6);
      let k = 0;
      while (k < layers.length && ring > edge[k] + slope[k] * ripple) k++;
      if (k === layers.length) continue;
      if (chlorophyll) {
        // Illustrative chloroplasts in the inner tissue of a greened root.
        // Sample the same 3D pattern at every magnification and stage position.
        if (k > 5 || h < 62) continue;
        const dx = sin((PI * (u + 2 * sin(h / 7 + d / 4))) / 7);
        const dz = sin((PI * (h + 4 * cos(u / 6 + d / 5))) / 11);
        const dy = sin((PI * (d + 2 * cos(h / 9 + u / 3))) / 6);
        const density = 1.6 + 1.3 * sin(u / 4 + h / 5 + cos(d));
        pixels[j * size + i] =
          density * exp(-4 * (dx * dx + dz * dz + dy * dy));
        continue;
      }
      const [width, b, , length] = layers[k];
      const r = sqrt(r2),
        t = Math.max(0, h - b + ripple);
      const outer = (edge[k] + slope[k] * ripple - ring) * normal[k],
        inner = k
          ? (ring - edge[k - 1] - slope[k - 1] * ripple) * normal[k - 1]
          : 100;
      const radial = Math.min(outer, inner);
      const angle = Math.atan2(d, u);
      const files = Math.max(2, Math.round((PI * width) / length));
      const sector = (angle * files) / PI + 0.5 + 0.19 * sin(t * 0.086 + k);
      const side =
        ((r * PI) / files) * abs(sector - Math.round(sector)) +
        Math.max(0, width * 0.57 - r);
      const file = (Math.floor(sector) + files * 2) % (files * 2);
      // Uneven cross walls and a gradual increase in cell length away from the cap.
      const v = width * 0.87 + (r - width * 0.87) * tilt;
      const arc = sqrt(v * v + t * t) + (v * t * 0.31) / (v + t + 1);
      const row =
        (145 * Math.log1p(arc / 145)) / length +
        0.3 * sin(k * 7.9 + file * 1.8) +
        0.14 * cos(arc * 0.19 + k * 1.6) +
        warp * 0.035;
      const cross = abs(row - Math.round(row)) * length * (1 + arc / 145);
      let seam = Math.min(side, cross);
      if (r < width * 0.48 || !k) {
        // Near the root axis the cap has short columns, above it a narrow central file.
        const column = (u + sin(k * 1.5) + 0.6 * warp) / (8 + 0.7 * k);
        seam = k
          ? abs(column - Math.round(column)) * (8 + 0.7 * k)
          : abs(((t / 7) % 1) - 0.5) * 7;
      }
      const wall =
        Math.min(radial, seam) -
        Math.max(0, 1 - abs(radial - seam)) ** 2 * 0.28;
      const brightness =
        (0.76 + 0.18 * sin(k * 7.3 + (k ? file : 0) + Math.floor(row) * 2.1)) *
        (k > 7 ? 1.18 : 1);
      const signal =
        0.009 +
        (brightness * exp((-0.5 * wall * wall) / variance) * 0.4) / sigma;
      pixels[j * size + i] = signal;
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
function blur(data: Float32Array, size: number, sigma: number) {
  if (sigma < 0.2) return data;
  const radius = Math.min(size, Math.ceil(3 * sigma));
  const kernel = Float64Array.from({ length: radius + 1 }, (_, i) =>
    exp(-0.5 * (i / sigma) ** 2),
  );
  const norm = 2 * kernel.reduce((a, b) => a + b) - 1;
  for (let pass = 0; pass < 2; pass++) {
    const result = new Float32Array(data.length);
    for (let row = 0; row < size; row++)
      for (let i = 0; i < size; i++) {
        const start = row * size;
        let sum = data[start + i];
        for (let j = 1; j <= radius; j++)
          sum +=
            kernel[j] *
            (data[start + Math.max(0, i - j)] +
              data[start + Math.min(size - 1, i + j)]);
        result[i * size + row] = sum / norm;
      }
    data = result;
  }
  return data;
}

// Reuse the sample when only the optics change. Coarser samples suffice
// for distant, strongly defocused slices.
let lastView = "";
const slices = new Map<number, Float32Array>();
export function volumeScan(
  slide: Assembly,
  section: (depth: number) => ReturnType<typeof response>,
  chlorophyll = false,
) {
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
  const image = new Float32Array(scanPixels ** 2);
  for (let i = -17; i <= 17; i++) {
    const k = abs(i),
      depth = (i * (k + 2)) / 2;
    if (abs(depth - (slide.focusUm ?? 0)) > sampleRadiusUm) continue;
    const { fraction, dy, dz, radius } = section(depth);
    if (!fraction) continue;
    const stride = k < 2 ? 1 : k < 4 ? 2 : k < 7 ? 4 : 8,
      size = scanPixels / stride,
      pitch = span / size;
    const thickness = k === 0 ? 1.5 : k + 1;
    const key = chlorophyll ? i + 35 : i;
    if (!slices.has(key))
      slices.set(
        key,
        slide.specimen === "beads"
          ? beadPlane(slide, depth, size, thickness)
          : rootPlane(slide, depth, size, chlorophyll),
      );
    const plane = blur(slices.get(key)!, size, radius / (2 * pitch));
    // Integrated Gaussian excitation is conserved across depth. Weight by
    // the collected fraction and slice thickness, with a 5 µm reference layer.
    const weight = (fraction * thickness) / 5;
    for (let y = 0; y < scanPixels; y++) {
      const v = Math.max(0, Math.min(size - 1, y / stride + dz / pitch));
      const j = Math.floor(v),
        a = j * size,
        b = Math.min(j + 1, size - 1) * size;
      for (let x = 0; x < scanPixels; x++) {
        const u = Math.max(0, Math.min(size - 1, x / stride - dy / pitch));
        const l = Math.floor(u),
          r = Math.min(l + 1, size - 1),
          t = u - l;
        const top = plane[a + l] * (1 - t) + plane[a + r] * t;
        const bottom = plane[b + l] * (1 - t) + plane[b + r] * t;
        image[y * scanPixels + x] += weight * (top + (bottom - top) * (v - j));
      }
    }
  }
  return image;
}
