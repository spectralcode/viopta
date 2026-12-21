import { type Assembly, type Table, isDetectorHead, title } from "./catalog.ts";
import { automaticMeasurement } from "./builder.ts";
import type { Project } from "./project.ts";
import {
  traceBranches,
  traceFree,
  incident,
  screenData,
  adaptivePaths,
  focusingOptic,
  type Beam,
  type Path,
  type Fields,
} from "./interference.ts";
import { detectorScans, microscope } from "./microscope.ts";
import { adaptiveImage } from "./adaptive.ts";
import { ghostImage } from "./ghost.ts";
import { trapOptics } from "./trap.ts";
import { balanced, diodePower, receiverChannels } from "./oct.ts";
import { cameraPower, lineImage } from "./line-oct.ts";
import { output, beamPower, type Light } from "./source.ts";

// The solver keeps its mutable ray and wave state. Return only measured values and geometry.
type TracedPath = Path &
  Partial<Pick<Beam, "stop" | "source" | "clipped" | "total" | "branch">> & {
    skip?: number;
    light: Light;
  };
export function pathData(beam: TracedPath, size: Table, guideNm?: number) {
  const {
    path,
    radii,
    heights,
    sections,
    spots,
    line,
    stop,
    source,
    light,
    skip = 0,
  } = beam;
  const fade = stop === "" ? Math.hypot(size.width, size.depth) / 2 : 0;
  return {
    path,
    radii,
    heights,
    sections,
    spots,
    line,
    light,
    skip: guideNm ? beam.gratingIndex : skip,
    guideNm,
    reference: source?.optic === "Reference",
    pair: !!source?.pair,
    fade,
    endRadius: beam.wave.radiusAt(fade),
    endHeight: beam.vertical.radiusAt(fade),
  };
}
export type BeamPath = ReturnType<typeof pathData>;

function receivers(items: Assembly[], beams: Beam[], sweep: boolean) {
  const swept = items.find((a) => a.optic === "Source" && a.light?.sweepNm);
  const { plus, minus } = receiverChannels(items, beams, swept);
  if (swept && plus && minus && sweep) {
    const warnings = new Set<string>();
    for (const beam of beams) {
      const last = beam.route.at(-1);
      if (
        beam.source === swept &&
        !beam.receiver &&
        last &&
        isDetectorHead(last)
      )
        warnings.add(`${beam.stop} blocks the beam.`);
    }
    for (const port of [plus, minus]) {
      const name = port === plus ? "PD+" : "PD−";
      if (!port.b)
        warnings.add(
          name + (port.a ? " receives only one path." : " receives no light."),
        );
      if (port.count > 2) warnings.add("Using two strongest paths at " + name);
      if (port.a?.lost || port.b?.lost) warnings.add(name + " beam clipped.");
      if (port.detector.role === "Balanced detector" && port.a) {
        const distance = Math.max(
          port.a.spot.distanceTo(port.screen),
          port.b?.spot.distanceTo(port.screen) ?? 0,
        );
        const separationMm = port.b ? port.a.spot.distanceTo(port.b.spot) : 0;
        if (
          port.b &&
          separationMm > 0.1 * Math.min(port.a.wave.radius, port.b.wave.radius)
        )
          warnings.add(
            `${name} spots ${(separationMm * 1000).toFixed(1)} µm apart.`,
          );
        else if (distance > 0.01)
          warnings.add(`${name} off center by ${distance.toFixed(3)} mm.`);
      }
    }

    return {
      scan: balanced(plus, minus),
      light: plus.light,
      warnings: [...warnings],
    };
  }
  const port = (p?: Fields) =>
    p && {
      index: items.indexOf(p.detector),
      light: p.light,
      hit: !!p.a,
      power: diodePower(p),
    };
  return { plus: port(plus), minus: port(minus) };
}

// Independent sources add in power. The trace has already applied the
// photodiode's finite aperture to the field, including off-center hits.
export function collectedPower(sensor: Assembly, beams: Beam[]) {
  let powerMw = 0,
    sourceMw = 0,
    swept = false;
  const wavelengths = new Set<number>();
  const sources = new Set<Assembly>();
  for (const beam of beams) {
    if (beam.stop !== "Photodetector" || beam.route.at(-1) !== sensor) continue;
    const power = output(beam.light);
    if (!power || sources.has(beam.source)) continue;
    sources.add(beam.source);
    sourceMw += power;
    swept ||= beam.light.sweepNm > 0;
    const shared = beams.some(
      (b) => b !== beam && b.source === beam.source && b.receiver === sensor,
    );
    powerMw += shared
      ? diodePower(incident(sensor, beams, beam.source))
      : beamPower(beam);
    wavelengths.add(beam.light.wavelengthNm);
  }
  return { powerMw, sourceMw, wavelengths: [...wavelengths], swept };
}

export function simulate(
  {
    assemblies: items,
    table,
    measurement = automaticMeasurement(items),
  }: Pick<Project, "assemblies" | "table" | "measurement">,
  selectedCamera = -1,
) {
  const sources = items.filter((a) => a.optic === "Source");
  const sample = items.find((a) => a.optic === "Slide");
  const sensors = items.filter((a) => a.optic === "Photodiode");
  const cameras = items.filter((a) => a.optic === "Camera");
  const kit = items.find((a) => a.kit === "laser");
  const ao = items.some(
    (a) => a.optic === "SLD" || a.optic === "FsLaser" || a.optic === "Coupler",
  );
  const paths: BeamPath[] = [];
  const readings: BeamReading[] = [];
  function record(beam: TracedPath, start: string) {
    if (!output(beam.light)) return;
    paths.push(pathData(beam, table));
    readings.push(beamReading(beam, start));
  }
  const trap =
    kit || measurement === "Trap camera" ? trapOptics(items) : undefined;
  if (trap?.beam && kit)
    record(
      { ...trap.beam, light: trap.light, stop: trap.issue || "Sample" },
      title(kit),
    );
  const launches = sources.map((source) =>
    traceBranches(source, items, false, table),
  );
  const direct = launches.flat();
  const adaptive = ao ? adaptivePaths(items, table) : [];
  direct.push(...adaptive);
  let results = [microscope()];
  let best = -1;
  let focus:
    | { source: number; branch: string; lens: number; stop: string }
    | undefined;
  const dispersed = new Set<Assembly>();
  for (const beam of direct) {
    const { light, source, stop, branch } = beam;
    record(
      beam,
      sources.length > 1 && sources.includes(source)
        ? title(source) + " " + (sources.indexOf(source) + 1)
        : title(source),
    );
    // The two spectral guides only illustrate dispersion. Exclude them from measurements.
    if (beam.dispersion && light.bandwidthNm) {
      const grating = beam.route.find((a) => a.optic === "Grating")!;
      if (!dispersed.has(grating)) {
        dispersed.add(grating);
        for (const sign of [-1, 1]) {
          const ray = traceFree(
            {
              ...source,
              light: {
                ...light,
                wavelengthNm:
                  light.wavelengthNm + (sign * light.bandwidthNm) / 2,
              },
            },
            items,
            branch,
            undefined,
            true,
            table,
          );
          if (ray.gratingIndex && output(ray.light))
            paths.push(pathData(ray, table, sign < 0 ? 475 : 640));
        }
      }
    }
    if (!sample && measurement !== "Confocal image") continue;
    const { scans, paths: emissions } = detectorScans(beam, items);
    for (const e of emissions) record(e, "Fluorescence");
    const score =
      (scans.some((s) => s.image) ? 100 : 0) +
      beam.route.length +
      Math.max(0, ...emissions.map((p) => p.route.length));
    if (score > best) {
      results = scans;
      focus = {
        source: items.indexOf(source),
        branch,
        lens: items.indexOf(focusingOptic(beam.route)!),
        stop,
      };
      best = score;
    }
  }
  const calibrated = direct.filter((beam) => !beam.source.relativePower);
  const maxPower = calibrated.reduce((p, b) => Math.max(p, output(b.light)), 0);
  const line =
    measurement === "Line-field OCT"
      ? lineImage(
          cameras.find((c) => c === items[selectedCamera]) ?? cameras[0],
          direct,
        )
      : undefined;
  const status = launches.map((branches) => {
    const [beam] = branches;
    return {
      index: items.indexOf(beam.source),
      on: !!output(beam.light),
      count: branches.length,
      reached: branches.filter((b) => b.receiver).length,
      stop: beam.stop,
      length: beam.length,
      clipped: beam.clipped,
      total: beam.total,
    };
  });
  return {
    paths,
    readings,
    status,
    hasSource: !!sources.length || ao,
    ao,
    hasKit: !!kit,
    focus,
    results,
    maxPower,
    sensors: sensors.map((sensor) => ({
      index: items.indexOf(sensor),
      ...collectedPower(sensor, calibrated),
    })),
    cameras: cameras.map((camera) => ({
      index: items.indexOf(camera),
      power: cameraPower(camera, calibrated),
    })),
    screens: items
      .filter((a) => a.role === "Screen")
      .map((screen) => ({
        index: items.indexOf(screen),
        ...screenData(incident(screen, calibrated)),
      })),
    receivers: receivers(items, calibrated, measurement === "OCT signal"),
    ghost:
      measurement === "Ghost image" ? ghostImage(items, direct) : undefined,
    adaptive:
      measurement === "AO spectral OCT"
        ? adaptiveImage(items, adaptive)
        : undefined,
    trap:
      trap && measurement === "Trap camera"
        ? { ...trap, beam: undefined }
        : undefined,
    line: line && { ...line, sampleLens: items.indexOf(line.sampleLens!) },
  };
}
export type Simulation = ReturnType<typeof simulate>;
function beamReading(beam: TracedPath, start: string) {
  const { light, stop, branch = "", clipped = 0, total = 0 } = beam;
  const last = beam.sections.at(-1);
  return {
    source: start,
    branch,
    stop: stop || "Table edge",
    wavelengthNm: light.wavelengthNm,
    lengthMm: beam.length,
    opticalPathLengthMm: beam.opticalLength,
    endWidthMm: 2 * beam.radii.at(-1)!,
    endHeightMm: 2 * (beam.line ? beam.heights : beam.radii).at(-1)!,
    incidentMw:
      last && !beam.source?.relativePower
        ? output(light) * last.weight * last.fraction
        : null,
    clipped,
    total,
  };
}
export type BeamReading = ReturnType<typeof beamReading>;
