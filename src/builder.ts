import {
  confocal,
  foldMirror,
  isObjective,
  michelson,
  oct,
  optics,
  standardAssembly,
  title,
  type Assembly,
  type Base,
} from "./catalog.ts";
import { sweptSource } from "./source.ts";

export const measurements = {
  Interferogram: "Screen intensity and interference fringes",
  "OCT signal": "Balanced detector signal and depth profile",
  "Confocal image": "Fluorescence scan from each photodetector",
};
export type Measurement = keyof typeof measurements | "Off";
export const fixedStations = (items: Assembly[]) =>
  items.some((a) => a.role === "Source");
export function automaticMeasurement(items: Assembly[]): Measurement {
  if (items.some((a) => a.role === "Screen")) return "Interferogram";
  if (items.some((a) => a.role?.startsWith("Detector"))) return "OCT signal";
  if (
    items.some((a) => a.optic === "Slide") ||
    (items.some((a) => isObjective(a.optic)) &&
      items.some((a) => a.optic === "Dichroic"))
  )
    return "Confocal image";
  return "Off";
}

export const instruments = {
  "Beam splitter": "50/50 cube · Split or recombine beams",
  Screen: "25.4 mm · Spot and interferogram",
  "Swept source": "850 nm · 30 nm sweep · 20 kHz",
  Sample: "OCT reflector · Adjustable depth and reflectivity",
  "Detector +": "Balanced photodetector · Positive input",
  "Detector −": "Balanced photodetector · Negative input",
  "Reference 1": "Two right-angle mirrors · Shared PT1 stage",
};
export type Instrument = keyof typeof instruments;
export const instrumentName = (id: Instrument) =>
  id === "Reference 1"
    ? "Reference mirror pair"
    : id === "Sample"
      ? "Reflective sample"
      : id;
export const uniquePart = (a: Assembly) =>
  foldMirror(a) || !!a.role?.startsWith("Detector");
export const alignToBeam = (a: Assembly) =>
  !foldMirror(a) &&
  a.role !== "Beam splitter" &&
  a.optic !== "Source" &&
  !!(a.optic || a.role);
export function instrument(
  id: Instrument,
  base: Base,
  heightMm: number,
): Assembly {
  if (id === "Swept source")
    return {
      ...standardAssembly(base, "Source", heightMm),
      light: { ...sweptSource },
    };
  if (id === "Reference 1")
    return {
      ...standardAssembly("direct", "PF10-03-P01", heightMm, {
        role: id,
        stageMm: 0,
      }),
      rotationRad: -Math.PI / 4,
    };
  const part = standardAssembly(base, undefined, heightMm, { role: id });
  return id === "Sample" ? { ...part, depthMm: 0.2, reflectivity: 0.04 } : part;
}
export function placement(a: Assembly): Assembly[] {
  return a.role === "Reference 1"
    ? [
        a,
        { ...a, role: "Reference 2", rotationRad: a.rotationRad - Math.PI / 2 },
      ]
    : [a];
}

// Keep physical heads and shared hardware, remove the demo's fixed path assignments.
export function freeLayout(items: Assembly[]) {
  return items.map((a): Assembly => {
    if (a.role === "Recombiner") return { ...a, role: "Beam splitter" };
    if (a.role === "Source" || a.role === "A" || a.role === "B")
      return { ...a, role: undefined };
    return a;
  });
}

function kind(a: Assembly) {
  if (a.role) return a.role;
  if (isObjective(a.optic)) return "Objective";
  if (a.optic === "Source") return title(a);
  if (a.optic && optics[a.optic].type !== "Microscopy")
    return optics[a.optic].type;
  return a.optic;
}
export function stepName(a: Assembly) {
  if (foldMirror(a)) return "Reference mirror pair";
  if (a.stageMm !== undefined) return "Mirror on PT1";
  if (a.role === "Sample") return "Reflective sample";
  if (a.optic && optics[a.optic].type === "Lens") return a.optic + " lens";
  return title(a);
}

// Suggestions are individual placements. The simulation never consults this list.
export function nextPart(
  measurement: Measurement,
  items: Assembly[],
  heightMm: number,
) {
  if (measurement === "Off") return;
  const plan =
    measurement === "Interferogram"
      ? michelson()
      : measurement === "OCT signal"
        ? oct()
        : confocal();
  const remaining = [...items];
  const order = (a: Assembly) =>
    a.optic === "Source" ? 0 : a.role === "Beam splitter" ? 1 : 2;
  for (const part of freeLayout(plan.sort((a, b) => order(a) - order(b)))) {
    if (part.role === "Reference 2") continue;
    const index = remaining.findIndex((a) => kind(a) === kind(part));
    if (index >= 0) {
      remaining.splice(index, 1);
      continue;
    }
    const { base, optic, role, stageMm } = part;
    const { post, postHolder } = standardAssembly(base, optic, heightMm, {
      role,
      stageMm,
    });
    return { ...part, post, postHolder, heightMm };
  }
}
