import {
  adapter,
  balancedReceiver,
  cubeWidthMm,
  defaultHeightMm,
  defaultLabel,
  defaultMirror,
  defaultObjective,
  foldMirror,
  focalLength,
  isObjective,
  isDetector,
  isLens,
  lensData,
  micrometer,
  ndThicknessMm,
  opticType,
  standardAssembly,
  title,
  type Assembly,
  type Base,
  type Optic,
} from "./catalog.ts";
import { defaults, glassIndex, sweptSource } from "./source.ts";
import { tweezers } from "./kit.ts";

export const measurements = {
  "Trap camera": {
    detail: "Optical tweezers · Trap and move microbeads",
    build: tweezers,
  },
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
  "Optical tweezers": "Trap camera",
  Michelson: "Interferogram",
  "Swept-source OCT": "OCT signal",
  "Leaf OCT": "OCT signal",
  "Confocal microscope": "Confocal image",
} as const;
export type Example = keyof typeof examples;
export const exampleLayout = (name: Example) =>
  name === "Leaf OCT" ? leafOct() : measurements[examples[name]].build();
export function automaticMeasurement(items: Assembly[]): Measurement {
  if (items.some((a) => a.kit)) return "Trap camera";
  if (items.some((a) => a.role === "Screen")) return "Interferogram";
  if (items.some(isDetector)) return "OCT signal";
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
  Sample: "OCT reflector or plant leaf · Adjustable depth and return",
  "Balanced detector": `Two inputs in one housing · Ref. ${balancedReceiver.id}`,
  "Detector +": "Balanced photodetector · Positive input",
  "Detector −": "Balanced photodetector · Negative input",
  "Reference 1": `Two right-angle mirrors · Shared stage · Ref. ${micrometer.id}`,
};
export type Instrument = keyof typeof instruments;
export const instrumentName = (id: Instrument) =>
  id === "Reference 1"
    ? "Reference mirror pair"
    : id === "Sample"
      ? "OCT sample"
      : id;
export const uniquePart = (a: Assembly) =>
  !!a.kit || foldMirror(a) || isDetector(a);
export function instrumentUsed(
  items: Assembly[],
  role: Assembly["role"] | "Swept source",
) {
  if (role === "Swept source") return false;
  return items.some((a) => {
    if (a.role === role) return uniquePart(a);
    // A common housing occupies both inputs of the balanced readout.
    return role === "Balanced detector"
      ? isDetector(a)
      : a.role === "Balanced detector" && isDetector({ role });
  });
}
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

// Trace this layout as an ordinary editable table, including the output folds.
export function leafOct(heightMm = defaultHeightMm): Assembly[] {
  const place = layout(heightMm);
  const quarter = Math.PI / 2;
  const steer = (
    x: number,
    y: number,
    rotationRad: number,
    baseRotationRad = quarter,
  ) => ({
    ...place(defaultMirror, x, y),
    centered: true,
    rotationRad,
    baseRotationRad,
  });
  const row = (id: Optic | Instrument, x: number, y: number) => ({
    ...place(id, x, y),
    baseRotationRad: quarter,
  });
  const x = 237.5,
    y = 212.5;
  const inputY = y + adapter.spacing;
  const stageX = 437.5,
    shift = 50;
  // Fold the sample arm west to match the extra distance on either side of the PT1.
  const sampleY = 387.5;
  const armLengthMm = stageX - x + shift;
  const sampleX = x - (armLengthMm - (sampleY - inputY));
  const lens = { ...row("LA1608", sampleX, sampleY), rotationRad: -quarter };
  lens.xMm += focalLength(lens);
  // The sample makes two lens passes and an extra cube pass. The reference
  // crosses one ND plate and gains twice the PT1 displacement.
  const extraGlass =
    2 * lensData(lens)!.thicknessMm + cubeWidthMm - ndThicknessMm;
  const stageMm = (extraGlass * (glassIndex(sweptSource.wavelengthNm) - 1)) / 2;
  const pair = {
    ...place("Reference 1", stageX, (y + inputY) / 2 - shift),
    stageMm,
  };

  const receiver = {
    ...row("Balanced detector", 12.5, 87.5),
    rotationRad: quarter,
  };
  const spacing = balancedReceiver.spacingMm;
  const upper = receiver.yMm + spacing / 2,
    lower = receiver.yMm - spacing / 2;
  // The diagonal saves one port spacing since run + drop − hypot(run, drop)
  // equals the spacing. Mount positions resolve to 1 µm.
  const run = 100;
  const drop =
    Math.round(1000 * (spacing + spacing ** 2 / (2 * (run - spacing)))) / 1000;
  const angle = Math.atan2(drop, run);
  // Stay within both base slots, 0.26 mm short of paraxial focus at 850 nm.
  const focus = (y: number) => ({
    ...place("LA1422", receiver.xMm - balancedReceiver.diskYMm + 39.25, y),
    rotationRad: -quarter,
  });
  const entryX = x + 50,
    exitX = entryX + 50;
  return [
    {
      ...row("Swept source", 87.5, 262.5),
      light: { ...sweptSource, powerMw: 2.5 },
    },
    steer(187.5, 262.5, -1.25 * quarter, 0),
    steer(137.5, inputY, 0.75 * quarter, 0),
    { ...row("Isolator", 187.5, inputY), rotationRad: quarter },
    { ...row("Beam splitter", x, inputY), glassCube: true },
    steer(x, sampleY, -quarter / 2),
    lens,
    {
      ...row("Sample", sampleX, sampleY),
      rotationRad: quarter,
      leaf: true,
      depthMm: 0.12,
      reflectivity: 0.008,
    },
    steer(entryX, inputY, -quarter / 2, 0),
    steer(entryX, inputY - shift, 1.5 * quarter, -quarter),
    { ...row("ND", stageX - 75, inputY - shift), rotationRad: quarter },
    ...placement(pair),
    steer(exitX, y - shift, 1.5 * quarter),
    steer(exitX, y, -quarter / 2, 0),
    { ...place("Beam splitter", x, y), glassCube: true },
    steer(162.5, y, quarter / 2, 0),
    steer(162.5, upper, -1.5 * quarter),
    steer(x, lower + drop, -1.5 * quarter + angle / 2),
    steer(x - run, lower, -Math.PI + angle / 2),
    focus(upper),
    focus(lower),
    receiver,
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
  if (a.kit) return a.kit;
  if (a.role) return a.role;
  if (isObjective(a.optic)) return "Objective";
  if (a.optic === "Source") return title(a);
  const type = opticType(a.optic);
  return type === "Microscopy" || type === "Filter" ? a.optic : type;
}
export function stepName(a: Assembly) {
  if (foldMirror(a)) return instrumentName("Reference 1");
  if (a.stageMm !== undefined) return "Mirror on micrometer stage";
  if (a.role === "Sample") return instrumentName(a.role);
  if (isLens(a)) return focalLength(a) + " mm lens";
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
    measurement === "OCT signal" &&
    items.some((a) => a.role === "Balanced detector")
      ? leafOct(heightMm)
      : measurements[measurement].build(heightMm);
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
