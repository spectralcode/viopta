import { defaults, sweptSource, type Light } from "./source.ts";
import zemax from "./lenses.json" with { type: "json" };

export const table = { width: 600, depth: 450, pitch: 25 };
export const cageScrew = { diameterMm: 4, pitchMm: 0.7, lengthMm: 5, hexMm: 2 };
export const fineStepMm = 0.001;
export const fineScale = 0.1;
export const directions = [
  { key: "ArrowRight", axis: "x", sign: 1 },
  { key: "ArrowLeft", axis: "x", sign: -1 },
  { key: "ArrowUp", axis: "y", sign: 1 },
  { key: "ArrowDown", axis: "y", sign: -1 },
] as const;
export type Direction = (typeof directions)[number];
const lens = (name: string, focalLengthMm?: number) =>
  ({
    name,
    type: "Lens",
    focalLengthMm,
    mount: "LMR1/M",
    offset: 22.1,
    description: focalLengthMm
      ? focalLengthMm + " mm focal length"
      : "Adjustable focal length",
  }) as const;
const plano = (radiusMm: number, thicknessMm: number) => ({
  radiusMm,
  thicknessMm,
  diameterMm: 25.4,
});
const prescriptions = {
  ...zemax,
  LA1422: plano(20.6, 6.4),
  LA1131: plano(25.8, 5.3),
  LA1608: plano(38.6, 4.1),
  LA1509: plano(51.5, 3.6),
  LA1433: plano(77.3, 3.1),
  LA1708: plano(103, 2.8),
  LC1715: plano(-25.7, 3.5),
  LC1120: plano(-51.5, 4),
};
const microscopy = (
  name: string,
  mount: string,
  description: string,
  offset = 25.4,
) => ({ name, type: "Microscopy", mount, offset, description }) as const;
export type Band = [number, number];
// The common shoulder is 95 mm from the focus and 45 mm behind the post.
function objective(
  magnification: number,
  na: number,
  workingDistanceMm: number,
  stripe: number,
  designNm: Band,
) {
  const focalLengthMm = 200 / magnification;
  return {
    ...microscopy(
      "Microscope objective",
      "Objective clamp",
      `${magnification}× · NA ${na} · ${workingDistanceMm} mm working distance`,
    ),
    magnification,
    na,
    workingDistanceMm,
    focalLengthMm,
    pupilMm: 2 * na * focalLengthMm,
    designNm,
    lengthMm: 95 - workingDistanceMm,
    frontMm: 50 - workingDistanceMm,
    stripe,
  };
}
export const objectives = {
  "MY10X-803": objective(10, 0.28, 34, 0xe9b52d, [436, 656]),
  "MY20X-824": objective(20, 0.4, 20, 0x429c54, [480, 1800]),
  "MY50X-805": objective(50, 0.55, 13, 0x2674bc, [436, 656]),
};
export const defaultObjective = "MY20X-824";
export type Objective = keyof typeof objectives;
export function isObjective(id?: string): id is Objective {
  return !!id && Object.hasOwn(objectives, id);
}
// Ideal filter edges and representative emission lines, in nm.
const filterSet = (
  emissionNm: number,
  excitation: Band,
  dichroic: Band,
  emission: Band,
) => ({
  emissionNm,
  Excitation: excitation,
  Dichroic: dichroic,
  Emission: emission,
});
export const labels = {
  405: filterSet(450, [395, 415], [415, 435], [435, 465]),
  488: filterSet(520, [473, 491], [488, 502], [506, 534]),
  532: filterSet(580, [522, 542], [542, 560], [565, 595]),
  561: filterSet(610, [551, 571], [571, 590], [595, 625]),
  640: filterSet(665, [630, 648], [648, 655], [655, 675]),
};
export type Label = keyof typeof labels;
export const specimens = {
  root: "Arabidopsis root",
  beads: "Fluorescent beads",
  points: "Point targets",
};
export type Specimen = keyof typeof specimens;
// The 60 mm deck is flush with one corner of the NanoMax base.
export const xyzStage = {
  id: "MAX311D/M",
  limitUm: 2000,
  deckMm: 62.5,
  driveMm: 158.2 - 30 + 2,
  clampMm: 39 + 2 + 0.4,
};
export const optics = {
  Source: {
    name: "Light source",
    type: "Source",
    mount: "Barrel clamp",
    offset: 25.4,
    description: "Adjustable beam",
  },
  "PF10-03-P01": {
    name: "Silver mirror",
    type: "Mirror",
    mount: "KM100",
    offset: 25.4,
    description: "Protected silver",
  },
  "PF10-03-M01": {
    name: "Gold mirror",
    type: "Mirror",
    mount: "KM100",
    offset: 25.4,
    description: "Protected gold",
  },
  LB1471: lens("Biconvex lens", 50),
  LB1676: lens("Biconvex lens", 100),
  LA1422: lens("Plano-convex lens", 40),
  LA1131: lens("Plano-convex lens", 50),
  LA1608: lens("Plano-convex lens", 75),
  LA1509: lens("Plano-convex lens", 100),
  LA1433: lens("Plano-convex lens", 150),
  LA1708: lens("Plano-convex lens", 200),
  LC1715: lens("Plano-concave lens", -50),
  LC1120: lens("Plano-concave lens", -100),
  Generic: lens("Generic lens"),
  Excitation: microscopy(
    "Excitation filter",
    "Filter holder",
    "MDF-GFP2 · 482/18 nm",
  ),
  Dichroic: microscopy(
    "Dichroic mirror",
    "Plate holder",
    "MDF-GFP2 · 45° dichroic filter",
  ),
  ...objectives,
  Slide: microscopy(
    "Fluorescent sample",
    xyzStage.id,
    "Fluorescent label · XYZ stage · MAX311D/M",
    0,
  ),
  Emission: microscopy(
    "Emission filter",
    "Filter holder",
    "MDF-GFP2 · 520/28 nm",
  ),
  Channel: microscopy(
    "Channel splitter",
    "Plate holder",
    "Shortpass dichroic filter · 600 nm",
  ),
  Pinhole: microscopy("Pinhole", "XY mount", "Adjustable aperture"),
  Photodiode: microscopy(
    "Photodetector",
    "Detector bracket",
    "Silicon photodiode · Ø4 mm",
  ),
} as const;
export type Optic = keyof typeof optics;
export const bases = {
  "BA1/M": { name: "Standard base", width: 25 },
  "BA2/M": { name: "Wide base", width: 50 },
  direct: { name: "Direct mount", width: 25 },
};
export type Base = keyof typeof bases;
export const holders = [50, 40, 75, 30, 100];
export const posts = [...holders, 150];
export const washer = { innerMm: 6.4, outerMm: 12, thicknessMm: 1.6 };
export const baseSlot = { halfLength: 9.8, halfWidth: 3.9, corner: 3.8 };
// Thorlabs PT1, drawing 2824-E0W. The table anchor is the inboard screw.
export const micrometer = {
  id: "PT1",
  limitMm: 12.7,
  pitchMm: 0.635,
  divisions: 25,
  heightMm: 20.3,
  lengthMm: 101.6,
  widthMm: 76.2,
  totalMm: 177.3,
  driveHeightMm: 9.7,
  holePitchMm: 12.7,
};
export type Assembly = {
  xMm: number;
  yMm: number;
  heightMm: number;
  rotationRad: number;
  baseRotationRad?: number;
  stageMm?: number;
  base: Base;
  post: number;
  postHolder: number;
  optic?: Optic;
  focalLengthMm?: number;
  pinholeUm?: number;
  offsetUm?: number;
  verticalUm?: number;
  axialUm?: number;
  focusUm?: number;
  stageYUm?: number;
  stageZUm?: number;
  specimen?: Specimen;
  labelNm?: Label;
  chlorophyll?: boolean;
  bandNm?: Band;
  scanWidthUm?: number;
  role?:
    | "Source"
    | "Beam splitter"
    | "Screen"
    | "A"
    | "B"
    | "Reference 1"
    | "Reference 2"
    | "Recombiner"
    | "Sample"
    | "Detector +"
    | "Detector −";
  depthMm?: number;
  reflectivity?: number;
  pitchRad?: number;
  yawRad?: number;
  light?: Light;
  analyzerDeg?: number;
};
export const lensData = (a: Assembly) =>
  prescriptions[a.optic as keyof typeof prescriptions];
export const isPlano = (a: Assembly) => !!lensData(a) && !(a.optic! in zemax);
export function focalLength(a: Assembly) {
  const o = a.optic && optics[a.optic];
  return o?.type === "Lens" && o.focalLengthMm !== undefined
    ? o.focalLengthMm
    : (a.focalLengthMm ?? 100);
}
export const pinholeUm = (a: Assembly) => a.pinholeUm ?? 15;
export const scanWidthUm = (a: Assembly) =>
  a.specimen === "points" ? 0 : (a.scanWidthUm ?? 200);
export const isMicroscopy = (a: Assembly) =>
  !!a.optic && optics[a.optic].type === "Microscopy";
export const isOct = (items: Assembly[]) =>
  items.some((a) => a.role === "Recombiner");
export const foldMirror = (a: Assembly) =>
  a.role === "Reference 1" || a.role === "Reference 2";
export const adapter = { width: 75, depth: 140, height: 10, spacing: 100 };
export const mirrorOffsetMm = 15.04;
export const diodeRadiusMm = 2;
// The active disk is at the origin. The housing extends behind it.
export const detectorHead = {
  widthMm: 38,
  heightMm: 36,
  depthMm: 23,
  frontMm: 6,
  collarRadiusMm: 13,
};
export const screenWidthMm = 25.4;
export function title(a: Assembly) {
  if (a.optic === "Source")
    return a.light?.sweepNm ? "Swept source" : "Light source";
  if (foldMirror(a)) return "Reference mirror " + a.role!.slice(-1);
  if (a.role === "Recombiner") return "Recombining splitter";
  if (a.role) return a.optic ? "Mirror " + a.role : a.role;
  if (isMicroscopy(a)) return optics[a.optic!].name;
  if (a.optic) return "Mounted " + optics[a.optic].type.toLowerCase();
  if (!a.post) return "Base";
  return a.base === "direct" ? "Post with holder" : "Post assembly";
}
export const baseHeight = (a: Assembly) =>
  (foldMirror(a) ? adapter.height : a.base === "direct" ? 0 : 10) +
  (a.stageMm === undefined ? 0 : micrometer.heightMm);
export function carriage(
  a: Assembly,
  travelMm = a.stageMm ?? 0,
  lateralMm = foldMirror(a)
    ? ((a.role === "Reference 1" ? 1 : -1) * adapter.spacing) / 2
    : 0,
) {
  const angle = a.baseRotationRad ?? 0;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return { x: c * travelMm - s * lateralMm, y: s * travelMm + c * lateralMm };
}
// Two independently adjustable heads share the PT1 anchor, orientation and travel.
export function replaceAssembly(
  items: Assembly[],
  index: number,
  next: Assembly,
) {
  return items.map((part, i) => {
    if (i === index) return next;
    if (!foldMirror(next) || !foldMirror(part)) return part;
    const turn = (next.baseRotationRad ?? 0) - (part.baseRotationRad ?? 0);
    const { xMm, yMm, baseRotationRad, stageMm } = next;
    const angle = part.rotationRad + turn;
    return {
      ...part,
      xMm,
      yMm,
      baseRotationRad,
      stageMm,
      rotationRad: turn
        ? Math.atan2(Math.sin(angle), Math.cos(angle))
        : part.rotationRad,
    };
  });
}
export const offset = (a: Assembly) =>
  (a.optic ? optics[a.optic].offset : a.role ? 25.4 : 0) +
  (foldMirror(a) ? 5 : 0);
export const round = (n: number) => Math.round(n * 10) / 10;
export const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));

// Planning allowance: at least 15 mm engaged, 10 mm reserved at the bore floor.
export function travel(a: Assembly) {
  if (a.optic === "Slide")
    return {
      min: 85,
      max: 125,
      height: clamp(a.heightMm, 85, 125),
      fits: a.heightMm >= 85 && a.heightMm <= 125,
    };
  const top = baseHeight(a) + a.postHolder + offset(a);
  const min = round(top + Math.max(2, a.post - a.postHolder + 10));
  const max = round(top + a.post - 15);
  return {
    min,
    max,
    height: clamp(a.heightMm, min, max),
    fits: a.heightMm >= min && a.heightMm <= max,
  };
}

export function standardAssembly(
  base: Base,
  optic?: Optic,
  heightMm = 85,
  support?: Pick<Assembly, "role" | "stageMm">,
): Assembly {
  const seed = {
    ...support,
    base,
    optic,
    xMm: 287.5,
    yMm: 212.5,
    heightMm,
    rotationRad: 0,
  };
  if (optic === "Slide")
    return {
      ...seed,
      base: "direct",
      post: 0,
      postHolder: 0,
      rotationRad: Math.PI / 2,
    };
  // Prefer the common 50 mm holder and post, then the closest reachable height.
  const choices = holders.flatMap((postHolder) =>
    posts.map((post) => ({ ...seed, post, postHolder })),
  );
  const error = (a: Assembly) => Math.abs(heightMm - travel(a).height);
  return choices.sort((a, b) => error(a) - error(b))[0];
}
export const starter = (base: Base, post: boolean): Assembly => ({
  ...standardAssembly(base),
  ...(!post ? { post: 0, postHolder: 0, heightMm: 10 } : {}),
});
export const starters = [
  ["postAssembly", starter("BA1/M", true)],
  ["postWithHolder", starter("direct", true)],
  ["base", starter("BA1/M", false)],
] as const;
export function turnAssembly(a: Assembly, steps: number) {
  return rotate(a, (steps * Math.PI) / 2);
}
const directMount = (a: Assembly) =>
  a.base === "direct" && a.stageMm === undefined && a.optic !== "Slide";
export function gridCorrection(a: Assembly) {
  if (directMount(a)) return 0;
  const angle = a.baseRotationRad ?? 0;
  const quarter = Math.PI / 2;
  const delta = Math.round(angle / quarter) * quarter - angle;
  return Math.abs(delta) < 1e-10 ? 0 : delta;
}
export const degrees = (angleRad: number) =>
  Number(((angleRad * 180) / Math.PI).toFixed(2));
export function rotate(a: Assembly, deltaRad: number, postOnly = false) {
  if (!deltaRad) return a;
  const turn = (angle = 0) => {
    const r = angle + deltaRad;
    return Math.atan2(Math.sin(r), Math.cos(r));
  };
  return {
    ...a,
    rotationRad: turn(a.rotationRad),
    baseRotationRad: postOnly ? a.baseRotationRad : turn(a.baseRotationRad),
  };
}
export function footprint(a: Assembly, axesRad = 0) {
  if (directMount(a)) return { width: 25, depth: 25 };
  const width =
    a.optic === "Slide"
      ? xyzStage.driveMm + 30
      : a.stageMm !== undefined
        ? micrometer.totalMm + 2 * micrometer.limitMm
        : 75;
  const depth =
    a.optic === "Slide"
      ? xyzStage.driveMm + xyzStage.clampMm
      : foldMirror(a)
        ? adapter.depth
        : a.stageMm === undefined
          ? bases[a.base].width
          : micrometer.widthMm;
  const angle = (a.baseRotationRad ?? 0) - axesRad;
  const c = Math.abs(Math.cos(angle)),
    s = Math.abs(Math.sin(angle));
  if (s < 1e-10) return { width, depth };
  if (c < 1e-10) return { width: depth, depth: width };
  return { width: c * width + s * depth, depth: s * width + c * depth };
}
// Reserve the barrel at full extension and the carriage at both travel limits.
export const footprintOffset = (a: Assembly) =>
  a.optic === "Slide"
    ? carriage(
        a,
        (xyzStage.driveMm - 30) / 2,
        (xyzStage.clampMm - xyzStage.driveMm) / 2,
      )
    : carriage(
        a,
        a.stageMm === undefined
          ? 0
          : (table.pitch + micrometer.totalMm - micrometer.lengthMm) / 2,
        0,
      );
// New parts snap to the holes. Whole steps preserve a fine adjustment.
export function snap(
  a: Assembly,
  xMm: number,
  yMm: number,
  mode: "grid" | "step" | "fine" = "grid",
) {
  const { width, depth } = footprint(a);
  const shift = footprintOffset(a);
  const pitch = mode === "fine" ? fineStepMm : table.pitch;
  function axis(
    n: number,
    length: number,
    size: number,
    offset: number,
    start: number,
  ) {
    const origin = mode === "step" ? start : mode === "grid" ? pitch / 2 : 0;
    const step = clamp(
      Math.round((n - origin) / pitch),
      Math.ceil((size / 2 - offset - origin) / pitch - 1e-8),
      Math.floor((length - size / 2 - offset - origin) / pitch + 1e-8),
    );
    return Number((origin + step * pitch).toFixed(3));
  }
  return {
    ...a,
    xMm: axis(xMm, table.width, width, shift.x, a.xMm),
    yMm: axis(yMm, table.depth, depth, shift.y, a.yMm),
  };
}

export function fitsTable(a: Assembly) {
  const p = snap(a, a.xMm, a.yMm, "fine");
  return p.xMm === a.xMm && p.yMm === a.yMm;
}

export function nudge(a: Assembly, { axis, sign }: Direction, fine: boolean) {
  const step = sign * (fine ? fineStepMm : table.pitch);
  return snap(
    a,
    a.xMm + (axis === "x" ? step : 0),
    a.yMm + (axis === "y" ? step : 0),
    fine ? "fine" : "step",
  );
}

export function translation(a: Assembly, start: { x: number; y: number }) {
  let last = start,
    next = a,
    fine = false;
  return (point: typeof start, shift: boolean) => {
    // Change speed from the last displayed position, discarding any unsnapped motion.
    if (fine !== shift) {
      start = last;
      a = next;
      fine = shift;
    }
    last = point;
    const scale = fine ? fineScale : 1;
    next = snap(
      a,
      a.xMm + (point.x - start.x) * scale,
      a.yMm + (point.y - start.y) * scale,
      fine ? "fine" : "step",
    );
    return next;
  };
}

export function overlaps(a: Assembly, others: Assembly[]) {
  const shift = footprintOffset(a);
  return others.some((b) => {
    if (foldMirror(a) && foldMirror(b) && a.role !== b.role) return false;
    const other = footprintOffset(b);
    const x = a.xMm + shift.x - b.xMm - other.x;
    const y = a.yMm + shift.y - b.yMm - other.y;
    // A separating edge can belong to either rotated base.
    return [a, b].every((part) => {
      const angle = directMount(part) ? 0 : (part.baseRotationRad ?? 0);
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const u = footprint(a, angle),
        v = footprint(b, angle);
      return (
        2 * Math.abs(c * x + s * y) < u.width + v.width - 1e-8 &&
        2 * Math.abs(c * y - s * x) < u.depth + v.depth - 1e-8
      );
    });
  });
}
export function confocal(heightMm = 105): Assembly[] {
  const place = (
    optic: Optic,
    xMm: number,
    yMm = 212.5,
    rotationRad = -Math.PI / 2,
  ) => ({
    ...standardAssembly("BA1/M", optic, heightMm),
    xMm,
    yMm,
    rotationRad,
    baseRotationRad: optic === "Slide" || xMm === 312.5 ? 0 : Math.PI / 2,
  });
  return [
    {
      ...place("Source", 312.5, 387.5),
      light: { ...defaults, wavelengthNm: 488, diameterMm: 6 },
    },
    place("Excitation", 312.5, 287.5, 0),
    place("Dichroic", 312.5, 212.5, -Math.PI / 4),
    place(defaultObjective, 387.5, 212.5, Math.PI / 2),
    place("Slide", 437.5, 212.5, Math.PI / 2),
    place("Emission", 262.5),
    place("Generic", 212.5),
    place("Pinhole", 112.5),
    place("Photodiode", 62.5),
  ];
}

export function michelson(): Assembly[] {
  const support = standardAssembly("BA1/M", "PF10-03-P01", 105);
  const station = { ...support, optic: undefined };
  // Set the plates across the input beam with the holder knobs toward the front.
  const inputRow = { yMm: 187.5, baseRotationRad: -Math.PI / 2 };
  return [
    {
      ...support,
      role: "A",
      post: 30,
      postHolder: 40,
      stageMm: 0,
      xMm: 437.5,
      yMm: inputRow.yMm,
      rotationRad: -Math.PI / 2,
    },
    {
      ...support,
      role: "B",
      xMm: 287.5,
      yMm: 387.5,
    },
    { ...support, ...inputRow, optic: "Source", role: "Source", xMm: 112.5 },
    { ...station, ...inputRow, role: "Beam splitter", xMm: 287.5 },
    { ...station, role: "Screen", xMm: 287.5, yMm: 62.5 },
    {
      ...standardAssembly("BA1/M", "LB1471", 105),
      ...inputRow,
      xMm: 187.5,
      rotationRad: Math.PI / 2,
    },
  ];
}

// Equal air paths to the recombiner at zero sample depth.
export function oct(): Assembly[] {
  const support = standardAssembly("BA1/M", "PF10-03-P01", 105);
  const station = { ...support, optic: undefined };
  const reference: Assembly = {
    ...support,
    base: "direct",
    post: 30,
    postHolder: 40,
    stageMm: 0,
    xMm: 437.5,
    yMm: 187.5,
  };
  return [
    {
      ...station,
      role: "Sample",
      xMm: 262.5,
      yMm: 412.5,
      depthMm: 0.2,
      reflectivity: 0.04,
    },
    {
      ...support,
      role: "Source",
      optic: "Source",
      light: { ...sweptSource },
      xMm: 112.5,
      yMm: 237.5,
    },
    { ...station, role: "Beam splitter", xMm: 262.5, yMm: 237.5 },
    { ...reference, role: "Reference 1", rotationRad: -Math.PI / 4 },
    { ...reference, role: "Reference 2", rotationRad: (-3 * Math.PI) / 4 },
    { ...station, role: "Recombiner", xMm: 262.5, yMm: 137.5 },
    {
      ...station,
      role: "Detector +",
      xMm: 162.5,
      yMm: 137.5,
      rotationRad: Math.PI / 2,
    },
    {
      ...station,
      role: "Detector −",
      xMm: 262.5,
      yMm: 37.5,
      rotationRad: Math.PI,
    },
  ];
}
