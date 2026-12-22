import { Euler, Vector3 as V } from "three";
import type { Assembly } from "./catalog.ts";
import { axis, defaults } from "./source.ts";

// Portable tweezers. Position, footprint and occupied height are in mm.
// The vertical intervals let independently removable optics share one axis.
type Pair = [number, number];
const part = (
  name: string,
  reference: string,
  [x, y, z]: [number, number, number],
  [width, depth]: Pair,
  [bottom, top] = [0, z + 20],
) => ({ name, reference, x, y, z, width, depth, bottom, top });
const tower = (name: string, reference: string, z: number, span: Pair) =>
  part(name, reference, [162.5, 162.5, z], [45, 45], span);
export const turningBlock = {
  size: 48.3,
  clearRadius: 11.2,
  mirrorRadius: 12.7,
  rodDepth: 6.4,
};
export const cagePlate = {
  pitch: 30,
  width: 40.6,
  chamfer: 2.4,
  thickness: 8.9,
  clearRadius: 11.45,
};
export const sampleStage = {
  width: 61,
  height: 20.6,
  base: 11.8,
  dialRadius: 8.9,
  slideWidth: 76,
  slideDepth: 26,
  cover: 18,
  coverThickness: 0.16,
  gap: 0.01,
  noseRadius: 6,
};
const mirror = (name: string, z: number, span: Pair) =>
  part(
    name,
    `KCB1EC/M · ${2 * turningBlock.mirrorRadius} mm elliptical mirror`,
    [242.5, 162.5, z],
    [turningBlock.size, turningBlock.size],
    span,
  );
const workingDistanceMm = 0.3;
const na = 0.8;
export const objectiveF = 165 / 63;
export const trapPupilMm = na * objectiveF;
export const tubeF = 100;
export const cageSplitNm = 605;
export const cageSplitterRadius = 11;
export const cageStopNm = 650;
export const kit = {
  handles: part(
    "Portable breadboard",
    "MB3060/M · BBH1 handles · RDF1 feet",
    [300, 150, 30],
    [600, 300],
    [0, 45],
  ),
  mast: part(
    "Damped support post",
    "DP14A/M · C1498/M clamps",
    [162.5, 237.5, 180],
    [75, 75],
    [0, 356],
  ),
  led: tower("White LED", "MCWHL7 · DG10-600 diffuser", 60, [0, 85]),
  stage: part(
    "Sample stage",
    "2 × MT1/M-Z9 · MT402 · MT1B/M · slide holder",
    [162.5, 87.5, 100],
    [125, 90],
    [0, 158],
  ),
  objective: tower(
    "63× objective",
    `63× · NA ${na} · WD ${workingDistanceMm} mm`,
    145,
    [100 + workingDistanceMm, 168],
  ),
  splitter: tower(
    "Shortpass dichroic",
    "DMSP605R · CM1-DCH/M",
    190,
    [168, 212],
  ),
  stop: tower(
    "Laser rejection filter",
    "FES0650 · 650 nm shortpass · CP33T/M",
    222,
    [212, 230],
  ),
  tube: tower("Tube lens", "LB1676 · 100 mm · CP33/M", 245, [230, 256]),
  camera: tower(
    "Color camera",
    "CS165CU/M · SPT1C/M · 1440 × 1080",
    345,
    [256, 370],
  ),
  upper: mirror("Upper turning mirror", 190, [153, 220]),
  lower: mirror("Lower turning mirror", 115, [90, 153]),
  long: part(
    "Expander output lens",
    "LA1509-A · 100 mm · CP45/M · PH75/M",
    [287.5, 162.5, 115],
    [35, 40],
  ),
  short: part(
    "Expander input lens",
    "LA1074-A · 20 mm · CP45/M",
    [407.5, 162.5, 115],
    [32, 40],
    [90, 140],
  ),
  laser: part(
    "Trap laser",
    "L658P040 · LTN330-A · KC1T/M",
    [512.5, 162.5, 115],
    [60, 55],
  ),
  lamp: part("LED driver", "LEDD1B", [62.5, 62.5, 25], [60, 92]),
  motorX: part("X motor controller", "KDC101", [287.5, 62.5, 25], [64, 100]),
  motorY: part("Y motor controller", "KDC101", [362.5, 62.5, 25], [64, 100]),
  driver: part("Laser driver", "KLD101", [487.5, 62.5, 25], [120, 100]),
};
export const kitDefaults = {
  trapMw: 40,
  illuminationPercent: 65,
  exposurePercent: 100,
  beadUm: 3,
  viscosityMpaS: 1,
  speedUmPerS: 20,
  lensShiftMm: 0,
  cameraShiftMm: 0,
  sensorXMm: 0,
  sensorYMm: 0,
};
export const ledLevel = (a: Assembly) =>
  (a.illuminationPercent ?? kitDefaults.illuminationPercent) /
  kitDefaults.illuminationPercent;
export type KitPart = keyof typeof kit;
export const controlledPart: Partial<Record<KitPart, KitPart>> = {
  driver: "laser",
  lamp: "led",
  motorX: "stage",
  motorY: "stage",
};
export const kitIds = Object.keys(kit) as KitPart[];
export const kitTable = {
  width: kit.handles.width,
  depth: kit.handles.depth,
  pitch: 25,
} as const;
export const turningMirror = (a: Assembly) =>
  a.kit === "upper" || a.kit === "lower";

// Minimum center spacing for the two sliding plates, including retaining hardware.
export const plateMm = 10;
export function cageHeights(id: KitPart): Pair {
  if (id === "tube" || id === "stop")
    return [211 + plateMm / 2, 260 - plateMm / 2];
  if (id === "objective") return [kit.objective.z, 154];
  return [kit[id].z, kit[id].z];
}

export const rodSupport: Partial<Record<KitPart, KitPart>> = {
  short: "long",
  laser: "long",
  stop: "camera",
  tube: "camera",
  objective: "splitter",
};
const mm = (v: number) => Number(v.toFixed(3));
const along = (angle: number) => new V(Math.cos(angle), Math.sin(angle), 0);

// Infer engagement from the installed hardware, including rotated cages.
export function cageSlide(a: Assembly, items: Assembly[], installing = false) {
  const id = a.kit;
  if (!id) return;
  const owner = rodSupport[id];
  if (!owner) return;
  const support = items.find((b) => b.kit === owner);
  if (!support || (!installing && a.rotationRad !== support.rotationRad))
    return;
  const vertical = owner !== "long";
  const direction = vertical ? axis : along(support.rotationRad);
  const dx = a.xMm - support.xMm,
    dy = a.yMm - support.yMm;
  const home = vertical ? kit[id].z : kit[id].x - kit.long.x;
  let [min, max] = cageHeights(id);
  let value = a.heightMm;
  if (vertical) {
    if (!installing && (dx || dy)) return;
    const neighbor = items.find(
      (b) =>
        b.kit === (id === "tube" ? "stop" : "tube") &&
        b.xMm === support.xMm &&
        b.yMm === support.yMm,
    );
    if (neighbor && id === "tube") min = mm(neighbor.heightMm + plateMm);
    if (neighbor && id === "stop") max = mm(neighbor.heightMm - plateMm);
  } else {
    if (!installing && Math.abs(dx * direction.y - dy * direction.x) > 0.001)
      return;
    // Fixed spacers at 14–22 and 136–145 mm, then the end of the rods.
    [min, max] = id === "short" ? [34, 125] : [171, home];
    value = mm(dx * direction.x + dy * direction.y + (a.lensShiftMm ?? 0));
  }
  // Projecting rounded table coordinates can add a micrometer at a stop.
  if (
    min > max ||
    (!installing && (value < min - 0.001 || value > max + 0.001))
  )
    return;
  value = Math.max(min, Math.min(max, value));
  const at = (position: number, base = support) => {
    const v = mm(Math.max(min, Math.min(max, position)));
    if (!installing && v === value && base === support) return a;
    const d = vertical ? 0 : v;
    const { rotationRad, baseRotationRad } = base;
    const next = {
      ...a,
      rotationRad,
      xMm: mm(base.xMm + d * Math.cos(rotationRad)),
      yMm: mm(base.yMm + d * Math.sin(rotationRad)),
      heightMm: vertical ? v : a.heightMm,
    };
    if (baseRotationRad === undefined) delete next.baseRotationRad;
    else next.baseRotationRad = baseRotationRad;
    if (id === "short") delete next.lensShiftMm;
    return next;
  };
  const keyAxis =
    !vertical && Math.abs(direction.x) >= Math.abs(direction.y) ? "x" : "y";
  return {
    support,
    direction,
    keyAxis,
    sign: direction[keyAxis] < 0 && !vertical ? -1 : 1,
    vertical,
    min,
    max,
    value,
    home,
    at,
  };
}
export type CageSlide = NonNullable<ReturnType<typeof cageSlide>>;
export function seatPlate(a: Assembly, items: Assembly[]) {
  const slide = cageSlide(a, items, true);
  return slide ? slide.at(slide.home) : a;
}

export function trapLaser(laser: Assembly, items: Assembly[]) {
  const powered = !laser.laserOff && items.some((a) => a.kit === "driver");
  return {
    ...laser,
    rotationRad: laser.rotationRad + Math.PI + (laser.yawRad ?? 0),
    light: {
      ...defaults,
      wavelengthNm: 658,
      diameterMm: 1.15,
      powerMw: powered ? (laser.trapMw ?? kitDefaults.trapMw) : 0,
      elevationDeg: ((laser.pitchRad ?? 0) * 180) / Math.PI,
    },
  };
}

export const turningRotation = (a: Assembly) =>
  new Euler(0, Math.PI / 4 + (a.pitchRad ?? 0), a.yawRad ?? 0, "ZYX");

// Coordinates on the plate, independent of the direction of approach.
export function onPlate(a: Assembly, offset: V) {
  const local = offset.clone().applyAxisAngle(axis, -a.rotationRad);
  const x = Math.abs(a.kit === "long" || a.kit === "short" ? local.z : local.x);
  const y = Math.abs(local.y);
  return (
    Math.max(x, y) <= cagePlate.width / 2 &&
    x + y <= cagePlate.width - cagePlate.chamfer
  );
}

export function cagePlane(a: Assembly) {
  const id = a.kit;
  const point = new V(a.xMm, a.yMm, a.heightMm);
  if (id === "objective")
    return { point, normal: axis, f: 0, clear: trapPupilMm };
  if (id === "stop")
    return { point, normal: axis, f: 0, clear: cagePlate.clearRadius };
  if (turningMirror(a)) {
    const rotation = turningRotation(a);
    rotation.z += a.rotationRad;
    return {
      point,
      normal: axis.clone().applyEuler(rotation),
      major: new V(1, 0, 0).applyEuler(rotation),
      f: 0,
      clear: turningBlock.clearRadius,
    };
  }
  const f = id === "short" ? 20 : id === "long" || id === "tube" ? tubeF : 0;
  if (!f && id !== "splitter") return;
  if (id === "short")
    point.addScaledVector(along(a.rotationRad), a.lensShiftMm ?? 0);
  const normal = (id === "tube" ? axis.clone() : new V(1, 0, f ? 0 : -1))
    .normalize()
    .applyAxisAngle(new V(0, 1, 0), a.pitchRad ?? 0)
    .applyAxisAngle(axis, a.rotationRad + (a.yawRad ?? 0));
  return {
    point,
    normal,
    f,
    clear:
      id === "short"
        ? 5.5
        : id === "splitter"
          ? cageSplitterRadius
          : cagePlate.clearRadius,
  };
}
export const slideOffset = kit.objective.y - kit.stage.y;
// Signed gap from the objective nose to the moving coverslip or slide.
export function sampleGap(a: Assembly, b: Assembly) {
  const [stage, lens] = a.kit === "stage" ? [a, b] : [b, a];
  if (stage.kit !== "stage" || lens.kit !== "objective") return Infinity;
  const p = new V(lens.xMm - stage.xMm, lens.yMm - stage.yMm, 0).applyAxisAngle(
    axis,
    -stage.rotationRad,
  );
  const x = Math.abs(p.x - (stage.trapXUm ?? 0) / 1000);
  const y = Math.abs(p.y - slideOffset - (stage.trapYUm ?? 0) / 1000);
  const { slideWidth, slideDepth, cover, coverThickness, gap, noseRadius } =
    sampleStage;
  const touches = (w: number, h: number) =>
    Math.hypot(Math.max(0, x - w / 2), Math.max(0, y - h / 2)) < noseRadius;
  if (!touches(slideWidth, slideDepth)) return Infinity;
  const bottom = kit.objective.bottom + (lens.heightMm - kit.objective.z);
  return (
    bottom -
    stage.heightMm -
    (stage.trapZUm ?? 0) / 1000 -
    (touches(cover, cover) ? gap + coverThickness : 0)
  );
}
export function kitPart(id: KitPart): Assembly {
  const { x, y, z } = kit[id];
  return {
    kit: id,
    xMm: x,
    yMm: y,
    heightMm: z,
    rotationRad: 0,
    base: "direct",
    post: 0,
    postHolder: 0,
  };
}
export const tweezers = () => kitIds.map(kitPart);
