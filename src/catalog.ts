import type { Light } from "./source";

export const table = { width: 600, depth: 450, pitch: 25 };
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
  LB1471: {
    name: "Biconvex lens",
    type: "Lens",
    mount: "LMR1/M",
    offset: 22.1,
    description: "50 mm focal length",
  },
  LB1676: {
    name: "Biconvex lens",
    type: "Lens",
    mount: "LMR1/M",
    offset: 22.1,
    description: "100 mm focal length",
  },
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
  role?: "Source" | "Beam splitter" | "Screen" | "A" | "B";
  pitchRad?: number;
  yawRad?: number;
  light?: Light;
  analyzerDeg?: number;
};
export function title(a: Assembly) {
  if (a.optic === "Source") return "Light source";
  if (a.role) return a.optic ? "Mirror " + a.role : a.role;
  if (a.optic) return "Mounted " + optics[a.optic].type.toLowerCase();
  if (!a.post) return "Base";
  return a.base === "direct" ? "Post with holder" : "Post assembly";
}
export const baseHeight = (a: Assembly) =>
  (a.base === "direct" ? 0 : 10) +
  (a.stageMm === undefined ? 0 : micrometer.heightMm);
export function carriage(a: Assembly, travelMm = a.stageMm ?? 0) {
  const angle = a.baseRotationRad ?? 0;
  return { x: Math.cos(angle) * travelMm, y: Math.sin(angle) * travelMm };
}
export const offset = (a: Assembly) =>
  a.optic ? optics[a.optic].offset : a.role ? 25.4 : 0;
export const round = (n: number) => Math.round(n * 10) / 10;
export const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));

// Planning allowance: at least 15 mm engaged, 10 mm reserved at the bore floor.
export function travel(a: Assembly) {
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
): Assembly {
  const seed = {
    base,
    optic,
    xMm: 287.5,
    yMm: 212.5,
    heightMm,
    rotationRad: 0,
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
export function turnAssembly(a: Assembly, steps: number) {
  const turn = (angle = 0) => {
    const r = angle + (steps * Math.PI) / 2;
    return Math.atan2(Math.sin(r), Math.cos(r));
  };
  return {
    ...a,
    rotationRad: turn(a.rotationRad),
    baseRotationRad: turn(a.baseRotationRad),
  };
}
export function footprint(a: Assembly) {
  const width =
    a.stageMm !== undefined
      ? micrometer.totalMm + 2 * micrometer.limitMm
      : a.base === "direct"
        ? 25
        : 75;
  const depth =
    a.stageMm === undefined ? bases[a.base].width : micrometer.widthMm;
  return Math.abs(Math.sin(a.baseRotationRad ?? 0)) > 0.5
    ? { width: depth, depth: width }
    : { width, depth };
}
// Reserve the barrel at full extension and the carriage at both travel limits.
export const footprintOffset = (a: Assembly) =>
  carriage(
    a,
    a.stageMm === undefined
      ? 0
      : (table.pitch + micrometer.totalMm - micrometer.lengthMm) / 2,
  );
export function snap(a: Assembly, xMm: number, yMm: number) {
  const { width, depth } = footprint(a);
  const shift = footprintOffset(a);
  function axis(n: number, length: number, size: number, offset: number) {
    const pitch = table.pitch;
    const first = (edge: number) =>
      (Math.ceil(edge / pitch - 0.5 - 1e-9) + 0.5) * pitch;
    return clamp(
      Math.round((n - pitch / 2) / pitch) * pitch + pitch / 2,
      first(size / 2 - offset),
      length - first(size / 2 + offset),
    );
  }
  return {
    ...a,
    xMm: axis(xMm, table.width, width, shift.x),
    yMm: axis(yMm, table.depth, depth, shift.y),
  };
}

export function overlaps(a: Assembly, others: Assembly[]) {
  const { width, depth } = footprint(a);
  const shift = footprintOffset(a);
  return others.some((b) => {
    const other = footprintOffset(b);
    return (
      Math.abs(a.xMm + shift.x - b.xMm - other.x) * 2 <
        width + footprint(b).width - 1e-8 &&
      Math.abs(a.yMm + shift.y - b.yMm - other.y) * 2 <
        depth + footprint(b).depth - 1e-8
    );
  });
}
export function michelson(): Assembly[] {
  const support = standardAssembly("BA1/M", "PF10-03-P01", 105);
  const station = { ...support, optic: undefined };
  return [
    {
      ...support,
      role: "A",
      post: 30,
      postHolder: 40,
      stageMm: 0,
      xMm: 437.5,
      yMm: 187.5,
      rotationRad: -Math.PI / 2,
    },
    {
      ...support,
      role: "B",
      xMm: 287.5,
      yMm: 387.5,
    },
    { ...support, optic: "Source", role: "Source", xMm: 112.5, yMm: 187.5 },
    { ...station, role: "Beam splitter", xMm: 287.5, yMm: 187.5 },
    { ...station, role: "Screen", xMm: 287.5, yMm: 62.5 },
    {
      ...standardAssembly("BA1/M", "LB1471", 105),
      xMm: 187.5,
      yMm: 187.5,
      rotationRad: Math.PI / 2,
    },
  ];
}
