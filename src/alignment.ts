import {
  defaultTable,
  carriage,
  fineStepMm,
  fitsTable,
  overlaps,
  snap,
  foldMirror,
  focalLength,
  isObjective,
  isLens,
  micrometer,
  opticType,
  standardAssembly,
  title,
  type Assembly,
  type Table,
} from "./catalog.ts";
import { seatPlate } from "./kit.ts";
import {
  instrumentName,
  leafOct,
  measurements,
  type Measurement,
} from "./builder.ts";
import { focusingOptic, trace, traceFree } from "./interference.ts";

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
