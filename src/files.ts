import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { maxTriangles, mechanicalPart } from "./project.ts";
import type { assemblyPlan } from "./parts.ts";

export const maxStlMB = 5;
export const triangleLimit =
  maxTriangles.toLocaleString("en-US") + " triangles";
export function stlPart(name: string, buffer: ArrayBuffer) {
  const binary =
    buffer.byteLength >= 84 &&
    84 + 50 * new DataView(buffer).getUint32(80, true) === buffer.byteLength;
  if (
    binary
      ? buffer.byteLength > 84 + 50 * maxTriangles
      : !new TextDecoder()
          .decode(buffer.slice(0, 80))
          .trimStart()
          .startsWith("solid")
  )
    throw new Error("Choose a valid STL with at most " + triangleLimit + ".");
  const mesh = new STLLoader().parse(buffer);
  mesh.computeBoundingBox();
  const { min, max } = mesh.boundingBox!;
  const size = max.clone().sub(min);
  const positions = mesh.getAttribute("position");
  if (positions.count > 3 * maxTriangles || !positions.count)
    throw new Error(
      "Use a solid STL in mm with at most " + triangleLimit + ".",
    );
  const offset = [min.x + size.x / 2, min.y + size.y / 2, min.z];
  const vertices = Array.from(positions.array, (v, i) => v - offset[i % 3]);
  return mechanicalPart(name, size.x, size.y, size.z, vertices);
}

// CSV uses full precision. Only the inspector rounds display values.
export function csv<T extends Record<string, number | string | null>>(
  rows: T[],
) {
  if (!rows.length) return "";
  const columns = Object.keys(rows[0]) as (keyof T)[];
  const cell = (value: number | string | null) =>
    typeof value === "string" ? '"' + value.replaceAll('"', '""') + '"' : value;
  return (
    [
      columns.join(","),
      ...rows.map((row) => columns.map((key) => cell(row[key])).join(",")),
    ].join("\r\n") + "\r\n"
  );
}

export function drawing({
  table,
  steps,
  warnings,
}: ReturnType<typeof assemblyPlan>) {
  const { width, depth, pitch } = table;
  const scale = Math.min(920 / width, 640 / depth);
  const right = 70 + width * scale,
    bottom = 100 + depth * scale;
  const height = bottom + 146 + steps.length * 26 + warnings.length * 24;
  const escape = (s: string) =>
    s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const text = (x: number, y: number, s: string) =>
    `<text x="${x}" y="${y}">${escape(s)}</text>`;
  const grid = pitch * scale;
  const parts = steps
    .map(({ a, base, width: w, depth: d, shift, holes, number }) => {
      const x = 70 + a.xMm * scale,
        y = bottom - a.yMm * scale;
      return `<g transform="translate(${x} ${y})">
    <rect transform="translate(${shift.x * scale} ${-shift.y * scale}) rotate(${-base})" x="${(-w * scale) / 2}" y="${(-d * scale) / 2}" width="${w * scale}" height="${d * scale}" stroke="#0e639c" fill="#0e639c" fill-opacity=".09"/>
    <g transform="rotate(${-base})">${holes.map((p) => `<circle cx="${p.x * scale}" cy="${-p.y * scale}" r="3"/>`).join("")}</g>
    <circle r="11" fill="#0e639c"/><text fill="white" text-anchor="middle" y="5">${number}</text></g>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1060" height="${height}" viewBox="0 0 1060 ${height}" font-family="Arial,sans-serif" font-size="15" fill="#18354b">
 <rect width="100%" height="100%" fill="white"/>
 <pattern id="grid" patternUnits="userSpaceOnUse" x="70" y="100" width="${grid}" height="${grid}"><circle cx="${grid / 2}" cy="${grid / 2}" r="1" fill="#b3c4ce"/></pattern>
 <text x="70" y="36" font-size="23" font-weight="bold">viopta · Assembly plan</text>
 ${text(70, 62, "Top view · " + pitch + " mm grid · Reserved space in blue · Origin at lower left · Angles counterclockwise from +X")}
 <rect x="70" y="100" width="${right - 70}" height="${bottom - 100}" fill="url(#grid)" stroke="#18354b"/>
 ${text((right + 70) / 2 - 25, 92, width + " mm")}<text transform="translate(48 ${(bottom + 100) / 2}) rotate(-90)">${depth} mm</text>
 ${parts}
 ${text(70, bottom + 34, "Set base position and angle first. Fit the listed supports and heads. Check height, fastener engagement and full travel.")}
 ${text(70, bottom + 60, "Z is the assembly reference height. Stacked anchors can share a label position. Check the coordinates below.")}
 ${steps
   .map(({ number, name, position, turn }, i) => {
     const y = bottom + 99 + 26 * i;
     return (
       text(70, y, number + ". " + name) +
       text(430, y, position) +
       text(714, y, turn)
     );
   })
   .join("")}
 <g fill="#9a4400">${warnings.map((s, i) => text(70, bottom + 120 + 26 * steps.length + i * 24, s)).join("")}</g>
 </svg>`;
}
