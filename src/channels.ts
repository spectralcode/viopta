import {
  defaultLabel,
  defaultTable,
  type Table,
  fitsTable,
  labels,
  optics,
  overlaps,
  standardAssembly,
  travel,
  type Assembly,
  type Band,
  type Label,
  type Optic,
} from "./catalog.ts";
import { lightFor, wavelengthLimits } from "./source.ts";

export const chlorophyllNm = 680;
export const inBand = (nm: number, [low, high]: Band) =>
  low <= nm && nm <= high;
export function validBand(value: unknown): value is Band {
  if (!Array.isArray(value) || value.length !== 2) return false;
  const [low, high] = value;
  return (
    typeof low === "number" &&
    typeof high === "number" &&
    low >= wavelengthLimits[0] &&
    low < high &&
    high <= wavelengthLimits[1]
  );
}
const splitBand = (nm: number): Band => {
  const edge = nm < 600 ? 600 : Math.round((nm + chlorophyllNm) / 2);
  return [edge - 5, edge + 5];
};

export function band(a: Assembly) {
  switch (a.optic) {
    case "Excitation":
    case "Emission":
    case "Dichroic":
      return a.bandNm ?? labels[defaultLabel][a.optic];
    case "Channel":
      return a.bandNm ?? splitBand(labels[defaultLabel].emissionNm);
  }
}

export function description(a: Assembly) {
  const limits = band(a);
  if (!limits) return optics[a.optic!].description;
  const [low, high] = limits;
  if (a.optic === "Dichroic") return `Reflect ≤${low} · Pass ≥${high} nm`;
  if (a.optic === "Channel") return `Pass ≤${low} · Reflect ≥${high} nm`;
  return `Pass ${low}–${high} nm`;
}

// Match the primary label and the existing optics without adding missing filters.
export function matchLabel(items: Assembly[], labelNm: Label) {
  const label = labels[labelNm];
  const source = items.find((a) => a.optic === "Source" && !a.light?.sweepNm);
  const splitter = items.find((a) => a.optic === "Channel");
  const primary = items.find(
    (a) => a.optic === "Emission" && (!splitter || band(a)![1] < chlorophyllNm),
  );
  return items.map((a) => {
    switch (a.optic) {
      case "Source":
        return a === source
          ? { ...a, light: { ...lightFor(a), wavelengthNm: labelNm } }
          : a;
      case "Slide":
        return { ...a, labelNm };
      case "Channel":
        return { ...a, bandNm: splitBand(label.emissionNm) };
      case "Emission":
        return a === primary ? { ...a, bandNm: label.Emission } : a;
      case "Excitation":
      case "Dichroic":
        return { ...a, bandNm: label[a.optic] };
      default:
        return a;
    }
  });
}

// Keep the original detector path. Split the collimated light before the
// tube lens and put each bandpass between its lens and pinhole.
export function secondChannel(items: Assembly[], table: Table = defaultTable) {
  const filter = items.find((a) => a.optic === "Emission");
  const slide = items.find((a) => a.optic === "Slide");
  if (!filter || !slide || items.some((a) => a.optic === "Channel")) return;
  const { rotationRad, xMm, yMm, heightMm } = filter;
  const dx = Math.sin(rotationRad),
    dy = -Math.cos(rotationRad);
  const primary = {
    ...filter,
    xMm: +(xMm + 100 * dx).toFixed(3),
    yMm: +(yMm + 100 * dy).toFixed(3),
  };
  const splitter: Assembly = {
    ...filter,
    optic: "Channel",
    bandNm: splitBand(labels[slide.labelNm ?? defaultLabel].emissionNm),
  };
  const existing = items.map((a) => (a === filter ? primary : a));
  for (const sign of [1, -1]) {
    const place = (id: Optic, distance: number) => ({
      ...standardAssembly("direct", id, heightMm),
      xMm: +(xMm + sign * distance * dy).toFixed(3),
      yMm: +(yMm - sign * distance * dx).toFixed(3),
      rotationRad: rotationRad - (sign * Math.PI) / 2,
    });
    const branch = [
      { ...splitter, rotationRad: rotationRad + (sign * Math.PI) / 4 },
      place("Generic", 50),
      { ...place("Emission", 100), bandNm: [660, 710] as Band },
      { ...place("Pinhole", 150), pinholeUm: 20 },
      place("Photodiode", 200),
    ];
    const next = [...existing, ...branch];
    if (
      [primary, ...branch].every(
        (a) =>
          fitsTable(a, table) &&
          travel(a).fits &&
          !overlaps(
            a,
            next.filter((b) => b !== a),
          ),
      )
    )
      return next;
  }
}
