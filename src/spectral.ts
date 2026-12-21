import { Vector3 as V } from "three";
import { axis, cdf, type envelope } from "./source.ts";
import type { Assembly } from "./catalog.ts";

export const spectralDefaults = {
  grooves: 1200,
  scanDeg: 0,
  slitUm: 30,
  pixelUm: 10,
  scatterDeg: 2,
};
export const sensor = { columns: 512, rows: 128 };
export const frameHalfMm = 17;
export const slitHeight = 10;
export const slitWidth = (a: Assembly) =>
  (a.slitUm ?? spectralDefaults.slitUm) / 1000;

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
  const along = slitFraction(slitHeight / 2, z, vertical.radius);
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
export const prismHalfMm = 18;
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
  if (!roof) ridge.addScaledVector(front, prismHalfMm / 2);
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
      x <= prismHalfMm &&
      Math.abs(d.z * distance - delta.z) <= 12.5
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
