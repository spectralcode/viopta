import type { Assembly } from "./catalog.ts";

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

// A longitudinal section of a synthetic Arabidopsis root. Three weighted
// planes approximate the axial extent of the confocal point response.
export function rootScan(
  slide: Assembly,
  radiusUm: number,
  axialUm: number,
  size = scanPixels,
) {
  const pitch = (slide.scanWidthUm ?? 200) / size;
  const pixels = new Float32Array(size * size);
  const variance = 0.26 ** 2 + (radiusUm / 2) ** 2 + pitch ** 2 / 12;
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
    const depth = -(slide.focusUm ?? 0) + 1.8 * cos(h / 47);
    const cap = Math.max(0, 1 - h / 60) ** 2 * 490;
    const tilt = exp(-Math.max(0, h - 40) / 24);
    for (let i = 0; i < size; i++) {
      const x = (i - size / 2) * pitch - (slide.stageYUm ?? 0) - bend;
      if (abs(x) > 80) continue;
      const warp =
        0.55 * sin(h * 0.16 + x * 0.28) +
        0.18 * cos(h * 0.62 - x * 0.34) +
        0.1 * sin(x * 1.6 + h * 0.87);
      const u = x + warp;
      const ripple =
        0.65 * sin(0.25 * x + 0.31 * h) +
        0.18 * cos(0.71 * x - 0.43 * h) +
        0.028 * x;
      let total = 0;
      for (let plane = -1; plane <= 1; plane++) {
        const d = depth + plane * axialUm,
          r2 = u * u + d * d;
        const ring = (r2 * r2) / (r2 + cap + 1e-6);
        let k = 0;
        while (k < layers.length && ring > edge[k] + slope[k] * ripple) k++;
        if (k === layers.length) continue;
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
          (0.76 +
            0.18 * sin(k * 7.3 + (k ? file : 0) + Math.floor(row) * 2.1)) *
          (k > 7 ? 1.18 : 1);
        const signal =
          0.009 +
          (brightness * exp((-0.5 * wall * wall) / variance) * 0.4) / sigma;
        total += (plane ? 0.22 : 0.56) * signal;
      }
      pixels[j * size + i] = total;
    }
  }
  return pixels;
}
