import {
  defaultHeightMm,
  defaultLabel,
  defaultMirror,
  defaultObjective,
  foldMirror,
  isObjective,
  optics,
  standardAssembly,
  title,
  type Assembly,
  type Base,
  type Optic,
} from "./catalog.ts";
import { defaults, sweptSource } from "./source.ts";

export const measurements = {
  Interferogram: {
    detail: "Screen intensity and interference fringes",
    build: michelson,
  },
  "OCT signal": {
    detail: "Balanced detector signal and depth profile",
    build: oct,
  },
  "Confocal image": {
    detail: "Fluorescence scan from each photodetector",
    build: confocal,
  },
};
export type Measurement = keyof typeof measurements | "Off";
export const examples = {
  Michelson: "Interferogram",
  "Swept-source OCT": "OCT signal",
  "Confocal microscope": "Confocal image",
} as const;
export type Example = keyof typeof examples;
export const exampleLayout = (name: Example) =>
  measurements[examples[name]].build();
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
  "Swept source": `${sweptSource.wavelengthNm} nm · ${sweptSource.sweepNm} nm sweep · ${sweptSource.sweepRateKhz} kHz`,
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
export const isInstrument = (id: Optic | Instrument): id is Instrument =>
  Object.hasOwn(instruments, id);
export function assemblyFor(
  id: Optic | Instrument,
  base: Base,
  heightMm = defaultHeightMm,
): Assembly {
  if (!isInstrument(id)) return standardAssembly(base, id, heightMm);
  if (id === "Swept source")
    return {
      ...standardAssembly(base, "Source", heightMm),
      light: { ...sweptSource },
    };
  if (id === "Reference 1")
    return {
      ...standardAssembly("direct", defaultMirror, heightMm, {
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

function layout(heightMm: number) {
  return (id: Optic | Instrument, xMm: number, yMm: number) => ({
    ...assemblyFor(id, "BA1/M", heightMm),
    xMm,
    yMm,
  });
}

export function confocal(heightMm = defaultHeightMm): Assembly[] {
  const place = layout(heightMm);
  const column = (id: Optic, y: number, rotationRad = 0) => ({
    ...place(id, 312.5, y),
    rotationRad,
    baseRotationRad: 0,
  });
  const row = (id: Optic, x: number, rotationRad = -Math.PI / 2) => ({
    ...place(id, x, 212.5),
    rotationRad,
    baseRotationRad: id === "Slide" ? 0 : Math.PI / 2,
  });
  return [
    {
      ...column("Source", 387.5, -Math.PI / 2),
      light: { ...defaults, wavelengthNm: defaultLabel, diameterMm: 6 },
    },
    column("Excitation", 287.5),
    column("Dichroic", 212.5, -Math.PI / 4),
    row(defaultObjective, 387.5, Math.PI / 2),
    row("Slide", 437.5, Math.PI / 2),
    row("Emission", 262.5),
    row("Generic", 212.5),
    row("Pinhole", 112.5),
    row("Photodiode", 62.5),
  ];
}

export function michelson(heightMm = defaultHeightMm): Assembly[] {
  const place = layout(heightMm);
  const beamY = 187.5;
  const mirror = standardAssembly("BA1/M", defaultMirror, heightMm, {
    role: "A",
    stageMm: 0,
  });
  // Set the plates across the input beam with the holder knobs toward the front.
  const row = (id: Optic | Instrument, x: number) => ({
    ...place(id, x, beamY),
    baseRotationRad: -Math.PI / 2,
  });
  return [
    { ...mirror, xMm: 437.5, yMm: beamY, rotationRad: -Math.PI / 2 },
    { ...place(defaultMirror, 287.5, 387.5), role: "B" },
    { ...row("Source", 112.5), role: "Source" },
    row("Beam splitter", 287.5),
    place("Screen", 287.5, 62.5),
    { ...row("LB1471", 187.5), rotationRad: Math.PI / 2 },
  ];
}

// Equal air paths to the recombiner at zero sample depth.
export function oct(heightMm = defaultHeightMm): Assembly[] {
  const place = layout(heightMm);
  return [
    place("Sample", 262.5, 412.5),
    { ...place("Swept source", 112.5, 237.5), role: "Source" },
    place("Beam splitter", 262.5, 237.5),
    ...placement(place("Reference 1", 437.5, 187.5)),
    { ...place("Beam splitter", 262.5, 137.5), role: "Recombiner" },
    { ...place("Detector +", 162.5, 137.5), rotationRad: Math.PI / 2 },
    { ...place("Detector −", 262.5, 37.5), rotationRad: Math.PI },
  ];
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
  if (foldMirror(a)) return instrumentName("Reference 1");
  if (a.stageMm !== undefined) return "Mirror on PT1";
  if (a.role === "Sample") return instrumentName(a.role);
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
  const plan = measurements[measurement].build(heightMm);
  const remaining = [...items];
  const order = (a: Assembly) =>
    a.optic === "Source" ? 0 : a.role === "Beam splitter" ? 1 : 2;
  for (const part of freeLayout(plan.sort((a, b) => order(a) - order(b)))) {
    if (part.role === "Reference 2") continue;
    const index = remaining.findIndex((a) => kind(a) === kind(part));
    if (index < 0) return part;
    remaining.splice(index, 1);
  }
}
