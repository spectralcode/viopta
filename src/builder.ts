import {
  adapter,
  balancedReceiver,
  cubeWidthMm,
  defaultHeightMm,
  defaultLabel,
  defaultMirror,
  defaultTable,
  defaultObjective,
  carriage,
  fineStepMm,
  fitsTable,
  overlaps,
  snap,
  foldMirror,
  focalLength,
  isObjective,
  isDetector,
  isLens,
  lensData,
  micrometer,
  ndThicknessMm,
  opticType,
  postToFocusMm,
  standardAssembly,
  title,
  type Assembly,
  type Table,
  type Base,
  type Optic,
} from "./catalog.ts";
import { broadband, defaults, glassIndex, sweptSource } from "./source.ts";
import { focusingOptic, trace, traceFree } from "./interference.ts";
import {
  gratingAngle,
  spectralDefaults,
  spectrometerBend,
} from "./spectral.ts";
import { kitTable, seatPlate, tweezers } from "./kit.ts";
import { ghostPump } from "./ghost.ts";

export const measurements = {
  "AO spectral OCT": {
    detail: "Deformable mirror · Spectral-domain OCT · Model eye",
    build: adaptiveOct,
  },
  "Trap camera": {
    detail: "Optical tweezers · Trap and move microbeads",
    build: tweezers,
  },
  Polarization: {
    detail: "Electric field and power split at a polarizing beam splitter",
    build: polarization,
  },
  Interferogram: {
    detail: "Screen intensity and interference fringes",
    build: michelson,
  },
  "OCT signal": {
    detail: "Balanced detector signal and depth profile",
    build: oct,
  },
  "Line-field OCT": {
    detail: "2D spectrometer · Raw spectrum and B-scan",
    build: lineOct,
  },
  "Confocal image": {
    detail: "Fluorescence scan from each photodetector",
    build: confocal,
  },
  "Ghost image": {
    detail: "Quantum ghost imaging · Time-correlated photon pairs",
    build: ghostImaging,
  },
};
export type Measurement = keyof typeof measurements | "Off";
export const examples = {
  "Adaptive optics OCT": "AO spectral OCT",
  "Optical tweezers": "Trap camera",
  Polarization: "Polarization",
  Michelson: "Interferogram",
  "Swept-source OCT": "OCT signal",
  "Swept-source OCT 2": "OCT signal",
  "Line-field OCT": "Line-field OCT",
  "Confocal microscope": "Confocal image",
  "Quantum ghost imaging": "Ghost image",
} as const;
export type Example = keyof typeof examples;
export const aoTable = { ...defaultTable, width: 1325, depth: 1050 };
export const exampleTable = (name: Example) =>
  name === "Adaptive optics OCT"
    ? aoTable
    : name === "Optical tweezers"
      ? kitTable
      : defaultTable;
export const exampleLayout = (name: Example) =>
  name === "Swept-source OCT 2"
    ? leafOct()
    : measurements[examples[name]].build();
export function automaticMeasurement(items: Assembly[]): Measurement {
  if (items.some((a) => a.optic === "Spectrometer" || a.optic === "Shack"))
    return "AO spectral OCT";
  if (items.some((a) => a.optic === "TimeCamera" || a.optic === "Bucket"))
    return "Ghost image";
  if (items.some((a) => a.kit)) return "Trap camera";
  if (items.some((a) => a.optic === "Camera")) return "Line-field OCT";
  if (items.some((a) => a.role === "Screen")) return "Interferogram";
  if (items.some(isDetector)) return "OCT signal";
  if (
    items.some((a) => a.optic === "Slide") ||
    (items.some((a) => isObjective(a.optic)) &&
      items.some((a) => a.optic === "Dichroic"))
  )
    return "Confocal image";
  if (items.some((a) => a.optic === "PBS")) return "Polarization";
  return "Off";
}

export const instruments = {
  "Broadband source": "850 nm · 35 nm bandwidth · Line-field OCT",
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
  role: Assembly["role"] | Instrument,
) {
  if (role === "Swept source" || role === "Broadband source") return false;
  return items.some((a) => {
    if (a.role === role) return uniquePart(a);
    // A common housing occupies both inputs of the balanced readout.
    return role === "Balanced detector"
      ? isDetector(a)
      : a.role === "Balanced detector" && isDetector({ role });
  });
}
export const alignToBeam = (a: Assembly) =>
  a.optic !== "FsLaser" &&
  a.optic !== "SLD" &&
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
  if (id === "Swept source" || id === "Broadband source")
    return {
      ...standardAssembly(base, "Source", heightMm),
      light: { ...(id === "Swept source" ? sweptSource : broadband) },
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
  // Leave a mounting position in the common excitation and collection path.
  const objectiveX = 412.5;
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
    row(defaultObjective, objectiveX, Math.PI / 2),
    row("Slide", objectiveX + postToFocusMm, Math.PI / 2),
    row("Emission", 262.5),
    row("Generic", 212.5),
    row("Pinhole", 112.5),
    row("Photodiode", 62.5),
  ];
}

export function ghostImaging(heightMm = defaultHeightMm): Assembly[] {
  const place = layout(heightMm);
  const y = 62.5;
  const alongX = (id: Optic, x: number) => ({
    ...place(id, x, y),
    baseRotationRad: Math.PI / 2,
    rotationRad: Math.PI / 2,
  });
  const alongY = (id: Optic, x: number, y: number) => ({
    ...place(id, x, y),
    rotationRad: Math.PI,
  });
  // Both relays image the crystal. The fold keeps the 2× sample arm on the table.
  return [
    { ...alongX("Source", 87.5), light: { ...ghostPump }, rotationRad: 0 },
    alongX("SPDC", 162.5),
    { ...alongX("Generic", 237.5), focalLengthMm: 75 },
    {
      ...alongX("Dichroic", 312.5),
      bandNm: [945, 955],
      rotationRad: Math.PI / 4,
    },
    { ...alongY("Generic", 312.5, 137.5), focalLengthMm: 75 },
    { ...alongY("TimeCamera", 312.5, 212.5), exposureS: 2400 },
    { ...alongX("Generic", 462.5), focalLengthMm: 150 },
    {
      ...alongX(defaultMirror, 512.5),
      centered: true,
      rotationRad: (-3 * Math.PI) / 4,
    },
    alongY("GhostLeaf", 512.5, 162.5),
    { ...alongY("Generic", 512.5, 237.5), focalLengthMm: 75 },
    { ...alongY("Generic", 512.5, 337.5), focalLengthMm: 25 },
    alongY("Bucket", 512.5, 362.5),
  ];
}

export function polarization(heightMm = defaultHeightMm): Assembly[] {
  const place = layout(heightMm);
  const row = (id: Optic, x: number, rotationRad = Math.PI / 2) => ({
    ...place(id, x, 312.5),
    rotationRad,
    baseRotationRad: Math.PI / 2,
  });
  const splitter = 362.5,
    fold = 512.5;
  return [
    { ...row("Source", 62.5, 0), light: { ...defaults, diameterMm: 1.2 } },
    row("QuarterWave", 162.5),
    { ...row("HalfWave", 262.5), plateDeg: 22.5 },
    row("PBS", splitter, -Math.PI / 4),
    { ...row(defaultMirror, fold, -Math.PI / 4), centered: true },
    place("Photodiode", splitter, 112.5),
    place("Photodiode", fold, 112.5),
  ];
}

export function michelson(heightMm = defaultHeightMm): Assembly[] {
  const place = layout(heightMm);
  const beamY = 187.5;
  const mirror = standardAssembly("BA1/M", defaultMirror, heightMm, {
    stageMm: 0,
  });
  // Set the plates across the input beam with the holder knobs toward the front.
  const row = (id: Optic | Instrument, x: number) => ({
    ...place(id, x, beamY),
    baseRotationRad: -Math.PI / 2,
  });
  return [
    { ...mirror, xMm: 437.5, yMm: beamY, rotationRad: -Math.PI / 2 },
    place(defaultMirror, 287.5, 387.5),
    row("Source", 112.5),
    row("Beam splitter", 287.5),
    place("Screen", 287.5, 62.5),
    { ...row("LB1471", 187.5), rotationRad: Math.PI / 2 },
  ];
}

// A normal end mirror changes the round trip by twice its displacement.
// Re-trace each proposed edit before offering it, keeping every other part fixed.
export function matchArms(items: Assembly[], size: Table, screen: Assembly) {
  const returns = (layout: Assembly[]) => trace(layout, size, screen, true);
  const fields = returns(items);
  if (!fields?.b || fields.count !== 2) return [];
  const { a, b } = fields;
  const splitter = a.route.find((p) => p.role === "Beam splitter");
  if (
    !splitter ||
    ![a, b].every(
      (p) => p.route.indexOf(splitter) !== p.route.lastIndexOf(splitter),
    )
  )
    return [];
  const options = [];
  for (const [arm, other] of [
    [a, b],
    [b, a],
  ]) {
    const mirrors = arm.route.filter(
      (p) => opticType(p.optic) === "Mirror" && !other.route.includes(p),
    );
    if (mirrors.length !== 1 || foldMirror(mirrors[0])) continue;
    const mirror = mirrors[0];
    const shift = (arm.opticalLength - other.opticalLength) / 2;
    const dx = Math.sin(mirror.rotationRad) * shift,
      dy = -Math.cos(mirror.rotationRad) * shift;
    const axis = carriage(mirror, 1);
    const travel = (mirror.stageMm ?? 0) + dx * axis.x + dy * axis.y;
    const stage =
      mirror.stageMm !== undefined &&
      Math.abs(travel) <= micrometer.limitMm &&
      Math.abs(dx * axis.y - dy * axis.x) < 1e-8;
    const next = stage
      ? { ...mirror, stageMm: Number(travel.toFixed(6)) }
      : snap(mirror, mirror.xMm + dx, mirror.yMm + dy, "fine", size);
    const rest = items.filter((p) => p !== mirror);
    if (!fitsTable(next, size) || overlaps(next, rest)) continue;
    const trial = returns(items.map((p) => (p === mirror ? next : p)));
    if (
      !trial?.b ||
      trial.count !== 2 ||
      trial.a.source !== a.source ||
      ![trial.a, trial.b].some((path) => path.route.includes(next))
    )
      continue;
    const residual = Math.abs(trial.a.opticalLength - trial.b.opticalLength);
    if (residual <= 2 * fineStepMm && residual < 2 * Math.abs(shift) - 1e-9)
      options.push({ mirror, next, residual });
  }
  return options;
}

// Equal air paths to the recombiner at zero sample depth.
export function oct(heightMm = defaultHeightMm): Assembly[] {
  const place = layout(heightMm);
  return [
    place("Sample", 262.5, 412.5),
    place("Swept source", 112.5, 237.5),
    place("Beam splitter", 262.5, 237.5),
    ...placement(place("Reference 1", 437.5, 187.5)),
    place("Beam splitter", 262.5, 137.5),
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
  // Keep both bases within their slots, just short of paraxial focus at 850 nm.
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

// Matthias, Fig. 5.20. Relay spacings are a grid-aligned reconstruction.
export function adaptiveOct(heightMm = defaultHeightMm): Assembly[] {
  const q = Math.PI / 2,
    slope = Math.atan(1 / 3);
  const at = (
    id: Optic | Instrument,
    xMm: number,
    yMm: number,
    rotationRad = 0,
    base: Base = "BA1/M",
  ) => ({ ...assemblyFor(id, base, heightMm), xMm, yMm, rotationRad });
  const lens = (x: number, y: number, focalLengthMm: number, angle = q) => ({
    ...at("Generic", x, y, angle, "direct"),
    focalLengthMm,
  });
  const stop = (x: number, y: number, angle = q) => ({
    ...at("Pinhole", x, y, angle, "direct"),
    pinholeUm: 100,
  });
  // Parallel flats walk the ray down 100 mm in three round trips.
  const tilt = Math.atan(4 / (45 + Math.sqrt(2057)));
  const f = Math.hypot(75, 25);
  return [
    at("SLD", 62.5, 562.5, q),
    at("Spectrometer", 62.5, 412.5, q),
    at("Coupler", 137.5, 487.5, q),
    at("Probe", 237.5, 537.5, q),
    at("Reference", 237.5, 437.5, q),
    { ...at("ND", 337.5, 437.5, q), opticalDensity: 1 },
    at("DelayMirror", 812.5, 412.5, -q + tilt),
    at("DelayMirror", 437.5, 362.5, q + tilt),
    ...placement(at("Reference 1", 1012.5, 287.5, -q / 2)),
    at("Compensator", 862.5, 237.5, q),
    { ...at(defaultMirror, 612.5, 237.5, q), centered: true },
    // Galilean expander and source selector.
    lens(312.5, 537.5, -25),
    lens(387.5, 537.5, 100),
    { ...at(defaultMirror, 462.5, 537.5, -1.5 * q), centered: true },
    at("Flip", 462.5, 737.5, (slope - q) / 2),
    at("FsLaser", 562.5, 937.5, slope - q),
    at("HalfWave", 587.5, 862.5, slope),
    at("PBS", 612.5, 787.5, slope - 1.5 * q),
    at("DM", 312.5, 687.5, q + slope / 2),
    lens(612.5, 687.5, 300),
    stop(912.5, 687.5),
    lens(1062.5, 687.5, 150),
    { ...at("Galvo", 1212.5, 687.5, -q / 2), verticalScan: true },
    lens(1212.5, 562.5, 125, 0),
    lens(1212.5, 312.5, 125, 0),
    at("Galvo", 1212.5, 187.5, -1.5 * q),
    lens(1087.5, 187.5, 125),
    lens(837.5, 187.5, 125),
    at("Pickoff", 762.5, 187.5, q / 2, "direct"),
    at("Photodiode", 762.5, 112.5, 0),
    at("Wheel", 712.5, 187.5, -q, "direct"),
    lens(612.5, 187.5, 100),
    lens(412.5, 187.5, 100),
    at("Eye", 312.5, 187.5, -q),
    at("Photodiode", 212.5, 187.5, -q),
    // Conjugate the 15 mm pupil to a 3 mm pupil on the wavefront sensor.
    lens(687.5, 812.5, 5 * f, q + slope),
    stop(1062.5, 937.5, q + slope),
    lens(1137.5, 962.5, f, q + slope),
    at("Shack", 1212.5, 987.5, q + slope),
  ];
}

// Vertical line, horizontal dispersion. The two 250 mm arms share the cube.
export function lineOct(heightMm = defaultHeightMm): Assembly[] {
  const place = layout(heightMm);
  const q = Math.PI / 2;
  const at = (
    id: Optic | Instrument,
    x: number,
    y: number,
    rotationRad = 0,
    baseRotationRad = 0,
  ) => ({ ...place(id, x, y), rotationRad, baseRotationRad });
  const lens = (x: number, y: number, focalLengthMm: number, angle = 0) => ({
    ...at("Generic", x, y, angle, angle === 0 ? 0 : q),
    focalLengthMm,
  });
  const steer = (x: number, y: number, rotationRad: number) => ({
    ...at(defaultMirror, x, y, rotationRad),
    centered: true,
  });
  // Two grid steps down for each step left, so both lens and sensor bolt down.
  const cameraAngle = spectrometerBend - q;
  const grating =
    gratingAngle(broadband.wavelengthNm, spectralDefaults.grooves) - q;
  return [
    at("Broadband source", 62.5, 237.5),
    { ...at("Cylinder", 212.5, 237.5, q), focalLengthMm: 175 },
    at("Beam splitter", 287.5, 237.5),
    at("Window", 337.5, 237.5, q, q),
    at("Galvo", 387.5, 237.5, -q / 2),
    lens(387.5, 162.5, 75),
    {
      ...at("Sample", 387.5, 87.5, Math.PI),
      leaf: true,
      depthMm: 0.14,
      reflectivity: 0.01,
    },
    { ...at("ND", 287.5, 287.5), opticalDensity: 1 },
    steer(287.5, 337.5, q / 2),
    lens(362.5, 337.5, 75, q),
    {
      ...standardAssembly("BA1/M", defaultMirror, heightMm, {
        stageMm: 0,
        centered: true,
      }),
      xMm: 437.5,
      yMm: 337.5,
      rotationRad: -q,
    },
    steer(287.5, 187.5, -1.5 * q),
    lens(237.5, 187.5, 50, -q),
    at("Slit", 187.5, 187.5, -q, q),
    lens(137.5, 187.5, 50, -q),
    at("Grating", 87.5, 187.5, grating, q),
    {
      ...at("Generic", 62.5, 137.5, cameraAngle),
      focalLengthMm: Math.hypot(25, 50),
    },
    at("Camera", 37.5, 87.5, cameraAngle),
  ];
}

export function alignmentDiffuser(items: Assembly[], size: Table) {
  const source = items.find(
    (a) => a.optic === "Source" && a.light?.bandwidthNm && !a.light.sweepNm,
  );
  if (!source || items.some((a) => a.optic === "Diffuser")) return;
  const first = traceFree(source, items, size, true).route[0];
  if (first?.optic !== "Cylinder") return;
  return {
    ...standardAssembly("BA1/M", "Diffuser", source.heightMm),
    scatterDeg: 0.1,
    xMm: (source.xMm + first.xMm) / 2,
    yMm: (source.yMm + first.yMm) / 2,
    rotationRad: first.rotationRad,
  };
}

function kind(a: Assembly) {
  if (a.kit) return a.kit;
  if (a.role) return a.role;
  if (isObjective(a.optic)) return "Objective";
  if (a.optic === "Source") return title(a);
  const type = opticType(a.optic);
  return type === "Microscopy" || type === "Filter" || type === "Spectral"
    ? a.optic
    : type;
}
export function stepName(a: Assembly) {
  if (foldMirror(a)) return instrumentName("Reference 1");
  if (a.role === "Sample") return instrumentName(a.role);
  if (a.optic === "Source" && a.light?.bandwidthNm && !a.light.sweepNm)
    return "Broadband source";
  if (isLens(a)) return Number(focalLength(a).toFixed(2)) + " mm lens";
  return title(a);
}

// Suggestions are individual placements. The simulation never consults this list.
export function nextPart(
  measurement: Measurement,
  items: Assembly[],
  heightMm: number,
  size: Table = defaultTable,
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
  for (const part of plan.sort((a, b) => order(a) - order(b))) {
    if (part.role === "Reference 2") continue;
    let index = remaining.findIndex((a) => kind(a) === kind(part));
    if (index < 0 && isObjective(part.optic) && remaining.some(isLens)) {
      const source = items.find((a) => a.optic === "Source")!;
      const lens = focusingOptic(traceFree(source, items, size, true).route);
      if (lens) index = remaining.indexOf(lens);
    }
    if (index < 0) return part.kit ? seatPlate(part, items) : part;
    remaining.splice(index, 1);
  }
}
