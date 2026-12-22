import type { Light } from "./source.ts";
import {
  cageHeights,
  cageSlide,
  sampleGap,
  kit,
  plateMm,
  type CageSlide,
  type KitPart,
} from "./kit.ts";
import type { Knob } from "./knobs.ts";

export const defaultHeightMm = 105;
export const beamHeightLimits = [1, 300] as const;
export const maxDepthMm = 2;
export const settingLimits = {
  trapMw: [0, 40],
  illuminationPercent: [0, 100],
  exposurePercent: [1, 300],
  beadUm: [1, 10],
  viscosityMpaS: [0.5, 10],
  speedUmPerS: [1, 500],
  lensShiftMm: [-5, 5],
  cameraShiftMm: [-10, 10],
  sensorXMm: [-2, 2],
  sensorYMm: [-2, 2],
  trapXUm: [-6000, 6000],
  trapYUm: [-6000, 6000],
  opticalDensity: [0, 4],
  grooves: [100, 1800],
  scanDeg: [-3, 3],
  slitUm: [5, 500],
  scatterDeg: [0.1, 20],
  pixelUm: [2, 20],
  gatePs: [25, 15000],
  delayPs: [-5000, 5000],
  exposureS: [1, 2400],
  leafXUm: [-500, 500],
  leafYUm: [-500, 500],
  pinholeUm: [1, 100],
  axialUm: [-1000, 1000],
  analyzerDeg: [-180, 180],
  correctionPct: [0, 100],
  defocusUm: [-50, 50],
  wheelD: [-3, 3],
  plateDeg: [-90, 90],
  fiberTrimMm: [-2000, 2000],
  membraneUm: [20, 400],
} as const;
export const scanWidths = [200, 100, 50];
export const sampleRadiusUm = 80;
export const defaultMirror = "PF10-03-P01";
export const defaultTable = { width: 600, depth: 450, pitch: 25 } as const;
export type Table = Readonly<{
  width: number;
  depth: number;
  pitch: typeof defaultTable.pitch;
}>;

// Leg centers follow a 2500 × 1200 mm isolation table. On compact boards
// narrow the cylinders and body together, leaving room between the feet.
export function isolationTable({ width, depth }: Table) {
  const short = Math.min(width, depth);
  const inset = Math.min(145, short / 5);
  const scale = inset / 145;
  const thickness = 310 * scale,
    legHeight = 600;
  const along = Math.max(width, depth) * (0.5 - 562.5 / 2500);
  const across = short / 2 - inset;
  return {
    thickness,
    skin: 5,
    legHeight,
    radius: 136.5 * scale,
    x: width >= depth ? along : across,
    y: width >= depth ? across : along,
    floorZ: -legHeight - thickness,
  };
}

export const tableLimits = [150, 2400] as const;
export function validDimension(mm: unknown): mm is number {
  const [min, max] = tableLimits;
  return (
    typeof mm === "number" &&
    mm >= min &&
    mm <= max &&
    mm % defaultTable.pitch === 0
  );
}
// Placement and rendering use the active table. The tracer receives each project’s size directly.
export let table: Table = defaultTable;
export function useTable(size: Table) {
  table = size;
}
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
export const defaultFocalLengthMm = 100;
export const lensMount = { radiusMm: 15.25, clearRadiusMm: 11.45 };
export const modelEye = {
  focalLengthMm: 17,
  index: 1.33,
  pupilRadiusMm: 4,
  condenserMm: 25.4,
};
export const retinaDistanceMm = modelEye.focalLengthMm * modelEye.index;
export const dmRadiusMm = 7.5;
export const shackSensor = { widthMm: 4.8, heightMm: 3.6 };
export const ndThicknessMm = 2;
export const cubeWidthMm = 25.4;
export const splitterClearRadiusMm = 11.45;
export const sampleClearRadiusMm = 12;
export const sampleMountRadiusMm = 16;
export const screenMount = { widthMm: 33, heightMm: 50, depthMm: 5, yMm: -3 };
export const delayMount = { widthMm: 124, heightMm: 35, depthMm: 10, yMm: 9 };
export const diodeRadiusMm = 2;
export const pinholeMountRadiusMm = 18;
export const plateRadiusMm = 12;
export const wheelRadiusMm = 9;
export const compensatorRadiusMm = 11;
export const dichroicHalfWidthMm = 16.5;
export const pickoffReflection = 0.04;
export const delayMirror = { widthMm: 120, heightMm: 24 };
export const spectralFrame = { halfMm: 17, clearHalfMm: 11.5 };
export const slitHeightMm = 10;
export const sensor = { columns: 512, rows: 128 };
export const prism = { halfWidthMm: 18, heightMm: 25 };
export const opticalDensity = (a: Assembly) => a.opticalDensity ?? 2.4;
export const ndTransmission = (a: Assembly) => 10 ** -opticalDensity(a);
type Profile = {
  radiusMm: number;
  thicknessMm: number;
  plano: boolean;
};
const lens = (name: string, focalLengthMm?: number, profile?: Profile) =>
  ({
    name,
    type: "Lens",
    profile: profile && { diameterMm: 25.4, ...profile },
    focalLengthMm,
    mount: "Ref. LMR1/M",
    offset: 22.1,
    description: focalLengthMm
      ? focalLengthMm + " mm focal length"
      : "Adjustable focal length",
  }) as const;
// Catalog dimensions in mm. The second face is flat or has the opposite radius.
const plano = (f: number, radiusMm: number, thicknessMm: number) =>
  lens(f > 0 ? "Plano-convex lens" : "Plano-concave lens", f, {
    radiusMm,
    thicknessMm,
    plano: true,
  });
const biconvex = (f: number, radiusMm: number, thicknessMm: number) =>
  lens("Biconvex lens", f, { radiusMm, thicknessMm, plano: false });
// An opening is circular unless it also specifies a horizontal half-width.
const opening = (clearMm: number, halfWidthMm?: number, stop = "Mount") => ({
  clearMm,
  halfWidthMm,
  stop,
});
const plateOpening = opening(plateRadiusMm);
const frameOpening = opening(
  spectralFrame.clearHalfMm,
  spectralFrame.clearHalfMm,
);
const filterOpening = opening(11.5);
const dichroicOpening = opening(filterOpening.clearMm, dichroicHalfWidthMm);
const windowOpening = opening(filterOpening.clearMm, undefined, "Filter mount");
const mounted =
  <T extends "Microscopy" | "Spectral" | "Filter">(type: T) =>
  (
    name: string,
    mount: string,
    description: string,
    aperture?: ReturnType<typeof opening>,
    offset = 25.4,
  ) => ({ name, type, mount, description, aperture, offset });
const microscopy = mounted("Microscopy");
const spectral = mounted("Spectral");
const filter = mounted("Filter");
export type Band = [number, number];
// The common shoulder is 95 mm from the focus and 45 mm behind the post.
export const postToFocusMm = 50;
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
    frontMm: postToFocusMm - workingDistanceMm,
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
export const defaultLabel = 488;
export type Label = keyof typeof labels;
export const specimens = {
  root: "Arabidopsis root tip",
  mature: "Mature Arabidopsis root",
  beads: "Fluorescent beads",
  points: "Point targets",
};
export type Specimen = keyof typeof specimens;
// The 60 mm deck is flush with one corner of the XYZ stage base.
export const xyzStage = {
  id: "MAX311D/M",
  limitUm: 2000,
  deckMm: 62.5,
  driveMm: 158.2 - 30 + 2,
  clampMm: 39 + 2 + 0.4,
};
// Single-axis scanner, Ref. GVS011/M drawing 20383-E0W. The shaft points
// up for horizontal scanning. The offset plate centers the pivot on the post.
export const galvo = {
  bracketMm: 46,
  bracketHeightMm: 57,
  lengthMm: 86,
  axisMm: 16.2,
  rightMm: 32,
  backMm: 30.5,
  motorMm: 31,
  mirrorWidthMm: 18.6,
  mirrorHeightMm: 14.4,
  thicknessMm: 1.5,
  chamferMm: 4.5,
};
export const plates = {
  HalfWave: spectral(
    "Half-wave plate",
    "Rotation mount",
    "Rotate linear polarization by twice the angle to the fast axis",
    plateOpening,
  ),
  QuarterWave: spectral(
    "Quarter-wave plate",
    "Rotation mount",
    "Convert linear to circular polarization at 45° to the fast axis",
    plateOpening,
  ),
  Polarizer: spectral(
    "Linear polarizer",
    "Rotation mount",
    "Transmit the field along one axis",
    plateOpening,
  ),
};
export const isPlate = (id?: string) => !!id && Object.hasOwn(plates, id);
export const polarizationOptics = {
  ...plates,
  PBS: spectral(
    "Polarizing beam splitter",
    "Cube platform",
    "Reflect horizontal and transmit vertical polarization",
    opening(splitterClearRadiusMm),
  ),
};
export const aoOptics = {
  SLD: spectral(
    "Fiber SLD",
    "SLD cradle",
    "Broadband diode · 897.2 nm · 151.7 nm FWHM",
  ),
  Coupler: spectral(
    "50/50 fiber coupler",
    "Coupler clamp",
    "2 × 2 · Single-mode fiber",
  ),
  Probe: spectral(
    "Sample collimator",
    "Fiber barrel",
    "OCT probe · Fiber delay trim",
  ),
  Reference: spectral(
    "Reference collimator",
    "Fiber barrel",
    "OCT reference · Double pass",
  ),
  Spectrometer: spectral(
    "Fiber spectrometer",
    "Spectrometer cradle",
    "2048 pixels · 800–1030 nm",
  ),
  DelayMirror: spectral(
    "Multipass mirror",
    "Long mirror bracket",
    `${delayMirror.widthMm} mm clear width · Folded reference`,
  ),
  Compensator: spectral(
    "Dispersion compensator",
    "Glass holder",
    "Matched glass stack · Reference arm",
    opening(compensatorRadiusMm),
  ),
  Flip: spectral(
    "Flip mirror",
    "Flip mount",
    "Select OCT or femtosecond laser",
    plateOpening,
  ),
  FsLaser: spectral(
    "Femtosecond laser",
    "Laser cradle",
    "800 nm · 250 fs · 5 kHz",
  ),
  DM: spectral(
    "Deformable mirror",
    "Membrane mount",
    `${2 * dmRadiusMm} mm pupil · 52 actuators · Modal control`,
    opening(dmRadiusMm, undefined, "Membrane mount"),
  ),
  Shack: spectral(
    "Shack–Hartmann sensor",
    "Sensor cradle",
    `40 × 32 lenslets · ${shackSensor.widthMm} × ${shackSensor.heightMm} mm`,
  ),
  Pickoff: spectral(
    "Monitor pickoff",
    "Plate holder",
    `${100 * pickoffReflection}% reflection · Power monitor`,
    plateOpening,
  ),
  Wheel: spectral(
    "Lens wheel",
    "Indexed wheel",
    "Stepped vergence · −3 to +3 D",
    opening(wheelRadiusMm),
  ),
  Eye: spectral(
    "Model eye",
    "Chamber cradle",
    `${modelEye.focalLengthMm} mm asphere · Water · Retinal phantom`,
    opening(modelEye.pupilRadiusMm, undefined, "Eye pupil"),
  ),
};
export const sorghumTilt = 0.2; // radians from vertical in the leaf clip
export const photonPort = {
  radiusMm: 6,
  cameraNm: 543,
  bandwidthNm: 6,
  bucketNm: 850,
};
const photonOpening = opening(photonPort.radiusMm, undefined, "Housing");
export const ghostOptics = {
  SPDC: microscopy(
    "Photon-pair source",
    "Crystal oven",
    "Type-0 ppKTP · 401 nm pump · Pump rejection filter",
  ),
  GhostLeaf: microscopy(
    "Leaf sample",
    "Leaf clip",
    "Sorghum or fern · Near-infrared transmission · XY adjustment",
    opening(sampleClearRadiusMm, undefined, "Housing"),
  ),
  Bucket: microscopy(
    "Bucket detector",
    "SPAD bracket",
    `InGaAs SPAD · ${photonPort.bucketNm} nm longpass · Single pixel`,
    photonOpening,
  ),
  TimeCamera: microscopy(
    "Time-tagging camera",
    "Camera relay",
    `40× relay · ${photonPort.cameraNm}/${photonPort.bandwidthNm} nm bandpass · Photon positions and times`,
    photonOpening,
  ),
};
export const optics = {
  ...ghostOptics,
  ...polarizationOptics,
  ...aoOptics,
  Cylinder: spectral(
    "Cylindrical lens",
    "Rotating rectangular holder",
    "Focus one axis · Adjustable focal length",
    frameOpening,
  ),
  Knife: spectral(
    "Knife-edge right-angle prism mirror",
    "Prism platform",
    "Two coated faces · 90° ridge",
  ),
  Roof: spectral(
    "Hollow roof prism mirror",
    "Roof mirror cradle",
    "Two reflections · Parallel return",
  ),
  Galvo: spectral(
    "Galvo scanner",
    "M4 bracket · Split clamp · Offset plate",
    "Single axis · Ø10 mm beam · Ref. GVS011/M",
  ),
  Slit: spectral(
    "Spectrometer slit",
    "Slit holder",
    "Vertical entrance slit · Adjustable width",
  ),
  Grating: spectral(
    "Transmission grating",
    "Grating holder",
    "Vertical grooves · First diffraction order",
    frameOpening,
  ),
  Camera: spectral(
    "2D camera",
    "Camera bracket",
    `Area sensor · ${sensor.columns} × ${sensor.rows} pixels`,
  ),
  Diffuser: spectral(
    "Ground glass diffuser",
    "Diffuser ring",
    "Adjustable scattering angle",
    filterOpening,
  ),
  Window: spectral(
    "Compensation window",
    "Window holder",
    `${ndThicknessMm} mm crown glass · Match the ND substrate`,
    windowOpening,
  ),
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
    mount: "Ref. KM100",
    offset: 25.4,
    description: "Protected silver",
  },
  "PF10-03-M01": {
    name: "Gold mirror",
    type: "Mirror",
    mount: "Ref. KM100",
    offset: 25.4,
    description: "Protected gold",
  },
  LB1471: biconvex(50, 50.6, 5.2),
  LB1676: biconvex(100, 102.4, 3.6),
  LA1422: plano(40, 20.6, 6.4),
  LA1131: plano(50, 25.8, 5.3),
  LA1608: plano(75, 38.6, 4.1),
  LA1509: plano(100, 51.5, 3.6),
  LA1433: plano(150, 77.3, 3.1),
  LA1708: plano(200, 103, 2.8),
  LC1715: plano(-50, -25.7, 3.5),
  LC1120: plano(-100, -51.5, 4),
  Generic: lens("Generic lens"),
  ND: filter(
    "Neutral density filter",
    "ND filter holder",
    "Adjustable optical density · 0–4 OD",
    windowOpening,
  ),
  Isolator: filter(
    "Optical isolator",
    "Isolator clamp",
    "Blocks light returning to the source",
    opening(4, undefined, "Filter mount"),
  ),
  Excitation: microscopy(
    "Excitation filter",
    "Filter holder",
    "482/18 nm",
    filterOpening,
  ),
  Dichroic: microscopy(
    "Dichroic mirror",
    "Plate holder",
    "45° dichroic filter",
    dichroicOpening,
  ),
  ...objectives,
  Slide: microscopy(
    "Fluorescent sample",
    "Ref. " + xyzStage.id,
    "Fluorescent label · XYZ stage",
    filterOpening,
    0,
  ),
  Emission: microscopy(
    "Emission filter",
    "Filter holder",
    "520/28 nm",
    filterOpening,
  ),
  Channel: microscopy(
    "Channel splitter",
    "Plate holder",
    "Shortpass dichroic filter · 600 nm",
    dichroicOpening,
  ),
  Pinhole: microscopy("Pinhole", "XY mount", "Adjustable aperture"),
  Photodiode: microscopy(
    "Photodetector",
    "Detector bracket",
    `Silicon photodiode · Ø${2 * diodeRadiusMm} mm`,
  ),
} as const;
export type Optic = keyof typeof optics;
export const bases = {
  "BA1/M": { name: "Standard base", width: 25 },
  "BA2/M": { name: "Wide base", width: 50 },
  direct: { name: "Direct mount", width: 25 },
};
export type Base = keyof typeof bases;
export const holderRadiusMm = 12.5;
export const holders = [50, 40, 75, 30, 100];
export const posts = [...holders, 150];
export const washer = { innerMm: 6.4, outerMm: 12, thicknessMm: 1.6 };
export function tableAnchors(a: Assembly, size: Table) {
  if (a.stageMm !== undefined)
    return [
      [0, 0],
      [size.pitch, 0],
    ];
  if (a.optic === "Slide")
    return [
      [75, 0],
      [75, -50],
      [0, -75],
      [50, -75],
    ];
  return a.base === "direct"
    ? []
    : [
        [-25, 0],
        [25, 0],
      ];
}
export const bevelMm = 0.36;

// Each opening is shorter than one pitch. Only the nearest table hole
// can fit. Test the M6 shank in plate coordinates, including the bevel.
export function tableHole(a: Assembly, size: Table, x: number, y: number) {
  const angle = a.baseRotationRad ?? 0;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const nearest = (n: number) =>
    (Math.floor(n / size.pitch) + 0.5) * size.pitch;
  const hx = nearest(a.xMm + c * x - s * y);
  const hy = nearest(a.yMm + s * x + c * y);
  if (hx < 0 || hx > size.width || hy < 0 || hy > size.depth) return;
  const u = c * (hx - a.xMm) + s * (hy - a.yMm);
  const v = c * (hy - a.yMm) - s * (hx - a.xMm);
  const dx = Math.abs(u - x),
    dy = Math.abs(v - y);
  if (
    a.base === "direct" &&
    a.post &&
    a.stageMm === undefined &&
    Math.hypot(dx, dy) > 1e-8
  )
    return;
  if (a.stageMm !== undefined || a.optic === "Slide") {
    // The PT1 screw head sits in a recess. The XYZ base has round bores.
    const clearance = a.stageMm !== undefined ? 5.8 - 4.8 : 4 - 3 - bevelMm;
    if (Math.hypot(dx, dy) > clearance + 1e-8) return;
  } else {
    const { halfLength, halfWidth, corner } = baseSlot;
    const r = Math.hypot(
      Math.max(0, dx - halfLength + corner),
      Math.max(0, dy - halfWidth + corner),
    );
    if (r > corner - 3 - bevelMm + 1e-8) return;
  }
  return { x: u, y: v };
}

export const baseSlot = { halfLength: 9.8, halfWidth: 3.9, corner: 3.8 };
// Travel reference PT1, drawing 2824-E0W. The table anchor is the inboard screw.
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
type Setting = keyof typeof settingLimits | Knob;
export type Assembly = Partial<Record<Setting, number>> & {
  kit?: KitPart;
  custom?: { name: string; width: number; depth: number; vertices?: number[] };
  cream?: boolean;
  laserOff?: boolean;
  flipOut?: boolean;
  verticalScan?: boolean;
  xMm: number;
  yMm: number;
  heightMm: number;
  rotationRad: number;
  baseRotationRad?: number;
  base: Base;
  post: number;
  postHolder: number;
  optic?: Optic;
  centered?: boolean;
  leaf?: boolean;
  infiltrated?: boolean;
  sorghum?: boolean;
  glassCube?: boolean;
  focalLengthMm?: number;
  horizontal?: boolean;
  specimen?: Specimen;
  labelNm?: Label;
  chlorophyll?: boolean;
  bandNm?: Band;
  scanWidthUm?: number;
  role?:
    | "Beam splitter"
    | "Screen"
    | "Reference 1"
    | "Reference 2"
    | "Sample"
    | "Balanced detector"
    | DetectorPort;
  depthMm?: number;
  reflectivity?: number;
  light?: Light;
};
export const opticType = (id?: Optic) => id && optics[id].type;
export const isLens = (a: Assembly) => opticType(a.optic) === "Lens";
export type DetectorPort = "Detector +" | "Detector −";
export const isDetector = (a: Pick<Assembly, "role">) =>
  a.role === "Balanced detector" ||
  a.role === "Detector +" ||
  a.role === "Detector −";
export const isDetectorHead = (a: Assembly) =>
  isDetector(a) || a.optic === "Photodiode";
function lensFor(a: Assembly) {
  const optic = a.optic && optics[a.optic];
  return optic?.type === "Lens" ? optic : undefined;
}
export const lensData = (a: Assembly) => lensFor(a)?.profile;
export const focalLength = (a: Assembly) =>
  lensFor(a)?.focalLengthMm ?? a.focalLengthMm ?? defaultFocalLengthMm;
export const pinholeUm = (a: Assembly) => a.pinholeUm ?? 15;
export function apertureFor(a: Assembly) {
  const part = a.optic && optics[a.optic];
  return part && "aperture" in part ? part.aperture : undefined;
}
export const scanWidthUm = (a: Assembly) =>
  a.specimen === "points" ? 0 : (a.scanWidthUm ?? scanWidths[0]);
export const isMicroscopy = (a: Assembly) =>
  opticType(a.optic) === "Microscopy";
export const foldMirror = (a: Assembly) =>
  a.role === "Reference 1" || a.role === "Reference 2";
export const centeredMirror = (a: Assembly) => foldMirror(a) || a.centered;
export const adapter = { width: 75, depth: 140, height: 10, spacing: 100 };
export const mirrorOffsetMm = 15.04;
export const mirrorMount = {
  clearRadiusMm: 12,
  rimRadiusMm: 14.55,
  insetMm: 0.5,
  back: { x: -24.6, z: -25, width: 43.6, height: 44, depth: 10.2 },
  front: [
    [-24.6, -21],
    [-24.6, 15],
    [-22, 18],
    [-18, 18],
    [-16, 15],
    [-16, 11],
    [-14, 10],
    [-8, 16],
    [7, 16],
    [16, 7],
    [16, -8],
    [11, -14],
    [11, -16],
    [16, -16],
    [18, -19],
    [18, -22],
    [15, -24.6],
    [-21, -24.6],
  ],
} as const;
// The active disk is at the origin. The housing extends behind it.
const detectorHead = {
  widthMm: 38,
  heightMm: 36,
  depthMm: 23,
  frontMm: 6,
  collarRadiusMm: 13,
  rimRadiusMm: 6,
  rimProjectionMm: 0.5,
  radiusMm: diodeRadiusMm,
  spacingMm: 0,
  diskYMm: 0,
};
// The two active disks share one post and enclosure. Local +Y points into it.
export const balancedReceiver = {
  id: "PDB210A/M",
  widthMm: 83.8,
  heightMm: 36.8,
  depthMm: 23,
  frontMm: 6,
  collarRadiusMm: 13,
  rimRadiusMm: 7,
  rimProjectionMm: 0.1,
  radiusMm: 2.5,
  spacingMm: 50.8,
  diskYMm: -17,
  bandwidthMhz: 1,
  saturationUwAt920: 33,
  bandNm: [320, 1060],
};
export const receiverFor = (a: Assembly) =>
  a.role === "Balanced detector" ? balancedReceiver : detectorHead;
// Standalone photodiodes use the same head with the opposite mounting direction.
export const mountRotation = (a: Assembly) =>
  a.rotationRad + (a.optic === "Photodiode" ? Math.PI : 0);
export const screenWidthMm = 25.4;
export function title(a: Assembly) {
  if (a.custom) return a.custom.name;
  if (a.kit) return kit[a.kit].name;
  if (a.optic === "Source")
    return a.light?.sweepNm ? "Swept source" : "Light source";
  if (foldMirror(a)) return "Reference mirror " + a.role!.slice(-1);
  if (a.stageMm !== undefined) return "Mirror on micrometer stage";
  if (a.centered) return "Steering mirror";
  if (a.leaf) return "Plant leaf";
  if (a.optic === "GhostLeaf") return a.sorghum ? "Sorghum leaf" : "Fern leaf";
  if (a.role) return a.role;
  if (
    isMicroscopy(a) ||
    opticType(a.optic) === "Filter" ||
    opticType(a.optic) === "Spectral"
  )
    return optics[a.optic!].name;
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
// Carry seated cage plates and the second PT1 mirror with their supports.
export function replaceAssembly(
  items: Assembly[],
  index: number,
  next: Assembly,
) {
  const previous = items[index];
  return items.map((part, i) => {
    if (i === index) return next;
    if (next.kit && part.kit && previous) {
      const slide = cageSlide(part, items);
      if (slide?.support === previous) return slide.at(slide.value, next);
    }
    if (!foldMirror(next) || !foldMirror(part)) return part;
    const turn = (next.baseRotationRad ?? 0) - (part.baseRotationRad ?? 0);
    const { xMm, yMm, baseRotationRad, stageMm } = next;
    return {
      ...part,
      xMm,
      yMm,
      baseRotationRad,
      stageMm,
      rotationRad: turn ? wrapAngle(part.rotationRad + turn) : part.rotationRad,
    };
  });
}
export const offset = (a: Assembly) =>
  (a.optic ? optics[a.optic].offset : a.role ? 25.4 : 0) +
  (centeredMirror(a) ? 5 : 0);
export const round = (n: number) => Math.round(n * 10) / 10;
export const validFocalLength = (n: unknown) => Number.isFinite(n) && n !== 0;
export const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));

// Planning allowance: at least 15 mm engaged, 10 mm reserved at the bore floor.
export function travel(a: Assembly) {
  if (a.kit) {
    const [min, max] = cageHeights(a.kit);
    const height = clamp(a.heightMm, min, max);
    return { min, max, height, fits: a.heightMm === height };
  }
  const top = baseHeight(a) + a.postHolder + offset(a);
  const slide = a.optic === "Slide";
  const min = slide ? 85 : round(top + Math.max(2, a.post - a.postHolder + 10));
  const max = slide ? 125 : round(top + a.post - 15);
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
  support?: Pick<Assembly, "role" | "stageMm" | "centered">,
): Assembly {
  const seed = {
    ...support,
    ...(optic === "GhostLeaf" && { sorghum: true }),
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
  return fitSupport({ ...seed, post: holders[0], postHolder: holders[0] });
}

// Prefer the current support, then a single swap at the same height.
export function fitSupport(seed: Assembly) {
  if (!seed.post || travel(seed).fits) return seed;
  const { heightMm } = seed;
  let best: Assembly | undefined,
    error = Infinity;
  let swaps = Infinity;
  for (const postHolder of holders)
    for (const post of posts) {
      const part = { ...seed, post, postHolder };
      const distance = Math.abs(heightMm - travel(part).height);
      const count =
        Number(postHolder !== seed.postHolder) + Number(post !== seed.post);
      if (distance < error || (distance === error && count < swaps)) {
        swaps = count;
        best = part;
        error = distance;
      }
    }
  return best!;
}
export function heightPlan(items: Assembly[], heightMm: number) {
  const preview: string[] = [];
  let moved = 0;
  const assemblies = items.map((a, i) => {
    if (a.heightMm === heightMm) return a;
    const candidate = fitSupport({ ...a, heightMm });
    const fits = (a.post || a.optic === "Slide") && travel(candidate).fits;
    const changes = [];
    if (!fits) changes.push("unchanged · out of range or fixed");
    if (candidate.post !== a.post) changes.push(candidate.post + " mm post");
    if (candidate.postHolder !== a.postHolder)
      changes.push(candidate.postHolder + " mm holder");
    if (changes.length)
      preview.push(i + 1 + ". " + title(a) + " · " + changes.join(", "));
    if (!fits) return a;
    moved++;
    return candidate;
  });
  return { assemblies, moved, preview };
}

const starter = (base: Base, post: boolean): Assembly => ({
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
  a.base === "direct" &&
  a.stageMm === undefined &&
  a.optic !== "Slide" &&
  !a.custom &&
  !a.kit;
export function gridCorrection(a: Assembly) {
  if (directMount(a)) return 0;
  const angle = a.baseRotationRad ?? 0;
  const quarter = Math.PI / 2;
  const delta = Math.round(angle / quarter) * quarter - angle;
  return Math.abs(delta) < 1e-10 ? 0 : delta;
}
export const wrapAngle = (angle: number) =>
  Math.atan2(Math.sin(angle), Math.cos(angle));
export const degrees = (angleRad: number) =>
  Number(((angleRad * 180) / Math.PI).toFixed(2));
export function rotate(a: Assembly, deltaRad: number, postOnly = false) {
  if (!deltaRad) return a;
  const turn = (angle = 0) => wrapAngle(angle + deltaRad);
  return {
    ...a,
    rotationRad: turn(a.rotationRad),
    baseRotationRad: postOnly ? a.baseRotationRad : turn(a.baseRotationRad),
  };
}
export function footprint(a: Assembly, axesRad = 0) {
  if (directMount(a)) return { width: 25, depth: 25 };
  const body = a.custom ?? (a.kit && kit[a.kit]);
  const width = body
    ? body.width
    : a.optic === "Slide"
      ? xyzStage.driveMm + 30
      : a.stageMm !== undefined
        ? micrometer.totalMm + 2 * micrometer.limitMm
        : 75;
  const depth = body
    ? body.depth
    : a.optic === "Slide"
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
  size = table,
) {
  const { width, depth } = footprint(a);
  const shift = footprintOffset(a);
  const pitch = mode === "fine" ? fineStepMm : size.pitch;
  // Cage optics register to their supports, which can be between holes.
  const mount = a.kit && kit[a.kit];
  function axis(
    n: number,
    length: number,
    size: number,
    offset: number,
    start: number,
    reference = pitch / 2,
  ) {
    const origin = mode === "step" ? start : mode === "grid" ? reference : 0;
    const step = clamp(
      Math.round((n - origin) / pitch),
      Math.ceil((size / 2 - offset - origin) / pitch - 1e-8),
      Math.floor((length - size / 2 - offset - origin) / pitch + 1e-8),
    );
    return Number((origin + step * pitch).toFixed(3));
  }
  return {
    ...a,
    xMm: axis(xMm, size.width, width, shift.x, a.xMm, mount?.x),
    yMm: axis(yMm, size.depth, depth, shift.y, a.yMm, mount?.y),
  };
}

export function fitsTable(a: Assembly, size = table) {
  const { width, depth } = footprint(a);
  if (width > size.width || depth > size.depth) return false;
  const p = snap(a, a.xMm, a.yMm, "fine", size);
  return p.xMm === a.xMm && p.yMm === a.yMm;
}

// Keep absolute coordinates when possible. Otherwise translate the entire
// layout by whole grid steps so fine offsets and beam alignment survive.
export function fitLayout(items: Assembly[], size: Table) {
  const { width, depth, pitch } = size;
  let dx = 0,
    dy = 0;
  for (const a of items) {
    const base = footprint(a);
    const offset = footprintOffset(a);
    dx = Math.max(dx, a.xMm + offset.x + base.width / 2 - width);
    dy = Math.max(dy, a.yMm + offset.y + base.depth / 2 - depth);
  }
  const steps = (mm: number) =>
    Math.max(0, Math.ceil((mm - 1e-8) / pitch)) * pitch;
  dx = steps(dx);
  dy = steps(dy);
  if (!dx && !dy) return { assemblies: items, dx, dy };
  const assemblies = items.map((a) => ({
    ...a,
    xMm: Number((a.xMm - dx).toFixed(3)),
    yMm: Number((a.yMm - dy).toFixed(3)),
  }));
  if (assemblies.every((a) => fitsTable(a, size)))
    return { assemblies, dx, dy };
}

export function nudge(
  a: Assembly,
  { axis, sign }: Direction,
  fine: boolean,
  slide?: CageSlide,
) {
  if (slide)
    return axis === slide.keyAxis
      ? slide.at(slide.value + slide.sign * sign * (fine ? fineStepMm : 1))
      : a;
  const step = sign * (fine ? fineStepMm : table.pitch);
  return snap(
    a,
    a.xMm + (axis === "x" ? step : 0),
    a.yMm + (axis === "y" ? step : 0),
    fine ? "fine" : "step",
  );
}

export function translation(
  a: Assembly,
  start: { x: number; y: number; z?: number },
  slide?: CageSlide,
  sensitivity = fineScale,
) {
  let last = start,
    next = a,
    fine = false;
  let position = slide?.value ?? 0;
  return (point: typeof start, shift: boolean) => {
    if (slide) {
      const { x, y, z } = slide.direction;
      const delta =
        (point.x - last.x) * x +
        (point.y - last.y) * y +
        ((point.z ?? 0) - (last.z ?? 0)) * z;
      last = point;
      position = clamp(
        position + delta * (shift ? sensitivity : 1),
        slide.min,
        slide.max,
      );
      return slide.at(position);
    }
    // Change speed from the last displayed position, discarding any unsnapped motion.
    if (fine !== shift) {
      start = last;
      a = next;
      fine = shift;
    }
    last = point;
    const scale = fine ? sensitivity : 1;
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
    if (a.kit === "handles" || b.kit === "handles") return false;
    if (
      (a.custom && b.kit && a.heightMm <= kit[b.kit].bottom) ||
      (b.custom && a.kit && b.heightMm <= kit[a.kit].bottom)
    )
      return false;
    if (a.kit && b.kit) {
      if (sampleGap(a, b) < -1e-8) return true;
      const u = kit[a.kit],
        v = kit[b.kit];
      const [lower, upper] = a.kit === "stop" ? [a, b] : [b, a];
      if (lower.kit === "stop" && upper.kit === "tube") {
        if (upper.heightMm - lower.heightMm >= plateMm - 1e-8) return false;
      } else if (u.bottom >= v.top || v.bottom >= u.top) return false;
    }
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
