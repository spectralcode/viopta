import {
  bases,
  confocal,
  fitsTable,
  foldMirror,
  holders,
  labels,
  michelson,
  oct,
  optics,
  overlaps,
  posts,
  specimens,
  table,
  travel,
  type Assembly,
} from "./catalog.ts";
import { isKnob, knobs } from "./knobs.ts";
import {
  instruments,
  measurements,
  uniquePart,
  type Measurement,
} from "./builder.ts";
import { defaults, lightLimits, sweepSamples } from "./source.ts";

export const examples = {
  Michelson: michelson,
  "Swept-source OCT": oct,
  "Confocal microscope": confocal,
};

export type Project = {
  beamHeightMm: number;
  assemblies: Assembly[];
  measurement?: Measurement;
  example?: keyof typeof examples;
  workspace?: Project;
};

const version = 1;

// A demo's workspace is the user's other table. Keep it out of shared files.
export function serializeProject({
  beamHeightMm,
  example,
  assemblies,
  measurement,
}: Project) {
  const file = {
    format: "viota",
    version,
    table,
    beamHeightMm,
    example,
    measurement,
    assemblies,
  };
  return JSON.stringify(file, null, 2) + "\n";
}

const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const keyOf = <T extends object>(obj: T, v: unknown): v is keyof T =>
  typeof v === "string" && Object.hasOwn(obj, v);
const between = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && v >= min && v <= max;

function validLight(v: unknown, swept: boolean) {
  if (!record(v) || Object.keys(v).length !== Object.keys(defaults).length)
    return false;
  const limits = lightLimits(swept);
  return Object.keys(defaults).every((key) => {
    const value = v[key];
    if (key === "samplesPerSweep")
      return typeof value === "number" && sweepSamples.includes(value);
    if (!keyOf(limits, key)) return typeof value === "boolean";
    const [min, max] = limits[key];
    return between(value, min, max);
  });
}

function validSetting(key: string, value: unknown) {
  if (isKnob(key)) return between(value, -knobs[key].limit, knobs[key].limit);
  switch (key) {
    case "baseRotationRad":
      return Number.isFinite(value);
    case "focalLengthMm":
      return Number.isFinite(value) && value !== 0;
    case "pinholeUm":
      return between(value, 1, 100);
    case "axialUm":
      return between(value, -1000, 1000);
    case "analyzerDeg":
      return between(value, -180, 180);
    case "specimen":
      return keyOf(specimens, value);
    case "labelNm":
      return typeof value === "number" && Object.hasOwn(labels, value);
    case "chlorophyll":
      return typeof value === "boolean";
    case "scanWidthUm":
      return value === 50 || value === 100 || value === 200;
    case "bandNm":
      return (
        Array.isArray(value) &&
        value.length === 2 &&
        between(value[0], 350, 2000) &&
        between(value[1], 350, 2000) &&
        value[0] < value[1]
      );
    default:
      return false;
  }
}

function validAssembly(
  v: unknown,
  fixed: boolean,
  station?: Assembly,
): v is Assembly {
  if (!record(v)) return false;
  const {
    base,
    post,
    postHolder,
    optic,
    xMm,
    yMm,
    heightMm,
    rotationRad,
    role,
    light,
    depthMm,
    reflectivity,
    ...settings
  } = v;
  if (
    !keyOf(bases, base) ||
    (optic !== undefined && !keyOf(optics, optic)) ||
    ![xMm, yMm, heightMm, rotationRad].every(Number.isFinite)
  )
    return false;

  if (fixed) {
    if (
      role !== station?.role ||
      (v.stageMm !== undefined) !== (station?.stageMm !== undefined)
    )
      return false;
  } else {
    const pair = role === "Reference 1" || role === "Reference 2";
    if (pair && (v.stageMm === undefined || base !== "direct")) return false;
    if (v.stageMm !== undefined && (!optic || optics[optic].type !== "Mirror"))
      return false;
    if (
      role !== undefined &&
      !pair &&
      (optic || !keyOf(instruments, role) || role === "Swept source")
    )
      return false;
  }
  if (
    station &&
    (optic && optics[optic].type) !==
      (station.optic && optics[station.optic].type)
  )
    return false;
  if (
    role === "Sample"
      ? !between(depthMm, 0, 2) || !between(reflectivity, 0, 1)
      : depthMm !== undefined || reflectivity !== undefined
  )
    return false;
  const swept = fixed
    ? !!station?.light?.sweepNm
    : record(light) && !!light.sweepNm;
  if (
    (light !== undefined || swept) &&
    (optic !== "Source" || !validLight(light, swept))
  )
    return false;
  if (!Object.entries(settings).every(([k, value]) => validSetting(k, value)))
    return false;
  if (optic === "Slide")
    return base === "direct" && post === 0 && postHolder === 0;
  if (post === 0) return !optic && !role && postHolder === 0 && heightMm === 10;
  return (
    typeof post === "number" &&
    posts.includes(post) &&
    typeof postHolder === "number" &&
    holders.includes(postHolder)
  );
}

export function parseProject(text: string): Project {
  const file: unknown = JSON.parse(text);
  if (!record(file) || file.format !== "viota")
    throw new Error("Choose a viota project (.viota.json).");
  if (file.version !== version)
    throw new Error(
      "Unsupported project version. Open it in a compatible version of viota.",
    );
  const { table: size, example, beamHeightMm, assemblies, measurement } = file;
  if (
    !record(size) ||
    size.width !== table.width ||
    size.depth !== table.depth ||
    size.pitch !== table.pitch
  )
    throw new Error("This project needs a different optical table.");
  if (
    !between(beamHeightMm, 1, 300) ||
    !Array.isArray(assemblies) ||
    (measurement !== undefined &&
      measurement !== "Off" &&
      !keyOf(measurements, measurement)) ||
    (example !== undefined && !keyOf(examples, example))
  )
    throw new Error("Invalid project settings. Choose another file.");

  // Interferometers depend on fixed stations. Lenses and other additions are optional.
  const stations = example ? examples[example]().filter((a) => a.role) : [];
  if (assemblies.length < stations.length)
    throw new Error("The project is missing required assemblies.");
  const items: Assembly[] = [];
  for (const a of assemblies) {
    if (
      !validAssembly(a, !!stations.length, stations[items.length]) ||
      (uniquePart(a) && items.some((b) => b.role === a.role)) ||
      !fitsTable(a) ||
      overlaps(a, items) ||
      ((a.post || a.optic === "Slide") && !travel(a).fits)
    )
      throw new Error(
        "Check assembly " +
          (items.length + 1) +
          " for invalid parts, settings or placement.",
      );
    items.push(a);
  }
  const [first, second] = items.filter(foldMirror);
  if (
    first &&
    (!second ||
      first.xMm !== second.xMm ||
      first.yMm !== second.yMm ||
      first.stageMm !== second.stageMm ||
      (first.baseRotationRad ?? 0) !== (second.baseRotationRad ?? 0))
  )
    throw new Error("Both OCT reference mirrors must share one stage.");
  return { beamHeightMm, example, measurement, assemblies: items };
}
