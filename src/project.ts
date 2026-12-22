import { STLLoader } from "three/addons/loaders/STLLoader.js";
import {
  bases,
  beamHeightLimits,
  maxDepthMm,
  scanWidths,
  settingLimits,
  validFocalLength,
  fitsTable,
  foldMirror,
  holders,
  labels,
  optics,
  opticType,
  overlaps,
  posts,
  specimens,
  defaultTable,
  validDimension,
  type Table,
  travel,
  type Assembly,
} from "./catalog.ts";
import { validBand } from "./channels.ts";
import { cageHeights, kit } from "./kit.ts";
import { isKnob, knobs } from "./knobs.ts";
import {
  examples,
  instruments,
  measurements,
  instrumentUsed,
  type Example,
  type Measurement,
} from "./builder.ts";
import { defaults, lightLimits, sweepSamples } from "./source.ts";

export type Project = {
  table: Table;
  beamHeightMm: number;
  assemblies: Assembly[];
  measurement?: Measurement;
  example?: Example;
  workspace?: Project;
};

const format = "viopta";
const version = 1;

// The example name and previous table are navigation state only.
export function serializeProject(project: Project) {
  const {
    table = defaultTable,
    beamHeightMm,
    measurement,
    assemblies,
  } = project;
  const file = {
    format,
    version,
    table,
    beamHeightMm,
    measurement,
    assemblies,
  };
  return (
    JSON.stringify(
      file,
      null,
      assemblies.some((a) => a.custom?.vertices) ? 0 : 2,
    ) + "\n"
  );
}

const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const keyOf = <T extends object>(obj: T, v: unknown): v is keyof T =>
  typeof v === "string" && Object.hasOwn(obj, v);
const between = (
  v: unknown,
  [min, max]: readonly [number, number],
): v is number => typeof v === "number" && v >= min && v <= max;

const partName = /^[\p{L}\p{N}][\p{L}\p{N} ._()-]{0,59}$/u;
const dimension = (n: unknown) => between(n, [0.01, 3000]);
const maxVertices = 90000;
export function mechanicalPart(
  name: string,
  width: number,
  depth: number,
  heightMm: number,
  vertices?: number[],
): Assembly {
  const a: Assembly = {
    custom: { name: name.trim(), width, depth, vertices },
    base: "direct",
    post: 0,
    postHolder: 0,
    rotationRad: 0,
    xMm: 112.5,
    yMm: 112.5,
    heightMm,
  };
  if (!validAssembly(a))
    throw new Error("Use a short name and dimensions from 0.01 to 3000 mm.");
  return a;
}
export function stlPart(name: string, buffer: ArrayBuffer) {
  const binary =
    buffer.byteLength >= 84 &&
    84 + 50 * new DataView(buffer).getUint32(80, true) === buffer.byteLength;
  if (
    binary
      ? buffer.byteLength > 500084
      : !new TextDecoder()
          .decode(buffer.slice(0, 80))
          .trimStart()
          .startsWith("solid")
  )
    throw new Error("Choose a valid STL with at most 10,000 triangles.");
  const mesh = new STLLoader().parse(buffer);
  mesh.computeBoundingBox();
  const { min, max } = mesh.boundingBox!;
  const size = max.clone().sub(min);
  const positions = mesh.getAttribute("position");
  if (
    !dimension(size.x) ||
    !dimension(size.y) ||
    !dimension(size.z) ||
    positions.count * 3 > maxVertices
  )
    throw new Error("Use a solid STL in mm with at most 10,000 triangles.");
  const offset = [min.x + size.x / 2, min.y + size.y / 2, min.z];
  const vertices = Array.from(positions.array, (v, i) => v - offset[i % 3]);
  return mechanicalPart(name, size.x, size.y, size.z, vertices);
}

function validLight(v: unknown) {
  if (!record(v) || Object.keys(v).length !== Object.keys(defaults).length)
    return false;
  const limits = lightLimits(!!v.sweepNm);
  return Object.keys(defaults).every((key) => {
    const value = v[key];
    if (key === "samplesPerSweep")
      return typeof value === "number" && sweepSamples.includes(value);
    if (!keyOf(limits, key)) return typeof value === "boolean";
    return between(value, limits[key]);
  });
}

function validSetting(key: string, value: unknown) {
  if (isKnob(key)) return between(value, [-knobs[key].limit, knobs[key].limit]);
  if (keyOf(settingLimits, key)) return between(value, settingLimits[key]);
  if (key === "baseRotationRad") return Number.isFinite(value);
  if (key === "focalLengthMm") return validFocalLength(value);
  if (key === "specimen") return keyOf(specimens, value);
  if (key === "labelNm")
    return typeof value === "number" && Object.hasOwn(labels, value);
  if (
    [
      "chlorophyll",
      "cream",
      "laserOff",
      "horizontal",
      "flipOut",
      "verticalScan",
    ].includes(key)
  )
    return typeof value === "boolean";
  if (key === "scanWidthUm")
    return typeof value === "number" && scanWidths.includes(value);
  return key === "bandNm" && validBand(value);
}

function validAssembly(v: unknown): v is Assembly {
  if (!record(v)) return false;
  const {
    kit: part,
    custom,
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
    centered,
    glassCube,
    leaf,
    infiltrated,
    sorghum,
    opticalDensity,
    ...settings
  } = v;
  if (
    !keyOf(bases, base) ||
    (optic !== undefined && !keyOf(optics, optic)) ||
    ![xMm, yMm, heightMm, rotationRad].every(Number.isFinite)
  )
    return false;

  const pair = role === "Reference 1" || role === "Reference 2";
  if (pair && (v.stageMm === undefined || base !== "direct")) return false;
  if (v.stageMm !== undefined && opticType(optic) !== "Mirror") return false;
  if (
    role !== undefined &&
    !pair &&
    (optic ||
      !keyOf(instruments, role) ||
      role === "Swept source" ||
      role === "Broadband source")
  )
    return false;
  if (
    glassCube !== undefined &&
    (role !== "Beam splitter" || typeof glassCube !== "boolean")
  )
    return false;
  if (
    centered !== undefined &&
    (typeof centered !== "boolean" || opticType(optic) !== "Mirror")
  )
    return false;
  if (
    sorghum !== undefined &&
    (typeof sorghum !== "boolean" || optic !== "GhostLeaf")
  )
    return false;
  if (leaf !== undefined && (typeof leaf !== "boolean" || role !== "Sample"))
    return false;
  if (infiltrated !== undefined && (!leaf || typeof infiltrated !== "boolean"))
    return false;
  if (
    opticalDensity !== undefined &&
    (optic !== "ND" || !between(opticalDensity, settingLimits.opticalDensity))
  )
    return false;
  if (
    role === "Sample"
      ? !between(depthMm, [0, maxDepthMm]) || !between(reflectivity, [0, 1])
      : depthMm !== undefined || reflectivity !== undefined
  )
    return false;
  if (
    light !== undefined &&
    ((optic !== "Source" && optic !== "SLD" && optic !== "FsLaser") ||
      !validLight(light))
  )
    return false;
  if (!Object.entries(settings).every(([k, value]) => validSetting(k, value)))
    return false;
  if (custom !== undefined) {
    if (
      !record(custom) ||
      part !== undefined ||
      role ||
      optic ||
      post !== 0 ||
      postHolder !== 0 ||
      base !== "direct" ||
      rotationRad !== (v.baseRotationRad ?? 0)
    )
      return false;
    const { name, width, depth, vertices } = custom;
    if (
      typeof name !== "string" ||
      !partName.test(name) ||
      !dimension(width) ||
      !dimension(depth) ||
      !dimension(heightMm)
    )
      return false;
    const limits = [width / 2, depth / 2, heightMm];
    return (
      vertices === undefined ||
      (Array.isArray(vertices) &&
        vertices.length > 0 &&
        vertices.length <= maxVertices &&
        vertices.length % 9 === 0 &&
        vertices.every((x, i) =>
          between(x, [i % 3 === 2 ? 0 : -limits[i % 3], limits[i % 3] + 1e-5]),
        ))
    );
  }
  if (part !== undefined)
    return (
      keyOf(kit, part) &&
      !role &&
      !optic &&
      base === "direct" &&
      post === 0 &&
      postHolder === 0 &&
      between(heightMm, cageHeights(part)) &&
      rotationRad === (v.baseRotationRad ?? 0)
    );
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
  if (!record(file) || (file.format !== format && file.format !== "viota"))
    throw new Error("Choose a viopta project (.viopta.json).");
  if (file.version !== version)
    throw new Error(
      "Unsupported project version. Open it in a compatible version of viopta.",
    );
  const { table: size, beamHeightMm, assemblies, measurement } = file;
  const example =
    file.example === "Leaf OCT" ? "Swept-source OCT 2" : file.example;
  if (
    !record(size) ||
    !validDimension(size.width) ||
    !validDimension(size.depth) ||
    size.pitch !== defaultTable.pitch
  )
    throw new Error("This project needs a different optical table.");
  const table: Table = {
    width: size.width,
    depth: size.depth,
    pitch: size.pitch,
  };
  if (
    !between(beamHeightMm, beamHeightLimits) ||
    !Array.isArray(assemblies) ||
    (measurement !== undefined &&
      measurement !== "Off" &&
      !keyOf(measurements, measurement)) ||
    (example !== undefined && !keyOf(examples, example))
  )
    throw new Error("Invalid project settings. Choose another file.");

  const items: Assembly[] = [];
  for (const a of assemblies) {
    // Older examples named the stations in a prescribed beam path.
    if (example && record(a)) {
      if (a.role === "Recombiner") a.role = "Beam splitter";
      if (
        (a.role === "Source" && a.optic === "Source") ||
        ((a.role === "A" || a.role === "B") &&
          keyOf(optics, a.optic) &&
          opticType(a.optic) === "Mirror")
      )
        delete a.role;
    }
    if (
      !validAssembly(a) ||
      (a.kit && items.some((b) => b.kit === a.kit)) ||
      (a.role && instrumentUsed(items, a.role)) ||
      !fitsTable(a, table) ||
      overlaps(a, items) ||
      ((a.post || a.optic === "Slide") && !travel(a).fits)
    )
      throw new Error(
        `Check assembly ${items.length + 1} for invalid parts, settings or placement.`,
      );
    // Older files used the tip for the greened root as well.
    if (
      a.optic === "Slide" &&
      a.chlorophyll &&
      (a.specimen ?? "root") === "root"
    )
      a.specimen = "mature";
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
  return {
    table,
    beamHeightMm,
    measurement: measurement ?? (example && examples[example]),
    assemblies: items,
  };
}

// CSV uses full precision. Only the inspector rounds display values.
export function csv<T extends Record<string, number | string | null>>(
  rows: T[],
) {
  if (!rows.length) return "";
  const columns = Object.keys(rows[0]) as (keyof T)[];
  const cell = (value: number | string | null) =>
    typeof value === "string" ? '"' + value.replaceAll('"', '""') + '"' : value;
  return (
    [
      columns.join(","),
      ...rows.map((row) => columns.map((key) => cell(row[key])).join(",")),
    ].join("\r\n") + "\r\n"
  );
}
