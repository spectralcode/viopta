import {
  Box3,
  Euler,
  Line3,
  Quaternion,
  Ray,
  Vector3 as V,
  type Vector3Like,
} from "three";
import {
  type Jones,
  fringeAmplitude,
  linear,
  polarizationOverlap,
  project,
  reflected,
  retard,
  splitField,
} from "./polarization.ts";
import { mechanicalHit } from "./mechanical.ts";
import { amplitudeAt, spatialField } from "./wave.ts";
import {
  ghostPlane,
  ghostPump,
  pairSources,
  type Pair,
  type GhostPlane,
} from "./ghost.ts";
import {
  cagePlane,
  onPlate,
  turningBlock,
  kit,
  objectiveF,
  trapLaser,
  cageSplitNm,
  cageStopNm,
} from "./kit.ts";
import {
  diffract,
  fractionIn,
  spectralBins,
  intersectBand,
  prismHit,
  scanAngle,
  slitField,
  slitWidth,
  spectralDefaults,
  pixelPitch,
  gratingAngle,
} from "./spectral.ts";
import { band, chlorophyllNm } from "./channels.ts";
import { transmission, type Aperture } from "./pinhole.ts";
import {
  type Band,
  type Table,
  defaultTable,
  clamp,
  round,
  carriage,
  mountRotation,
  receiverFor,
  centeredMirror,
  modelEye,
  retinaDistanceMm,
  apertureFor,
  pinholeUm,
  pickoffReflection,
  photonPort,
  pinholeMountRadiusMm,
  holderRadiusMm,
  sampleClearRadiusMm,
  sampleMountRadiusMm,
  screenMount,
  delayMount,
  delayMirror,
  spectralFrame,
  sensor,
  slitHeightMm,
  shackSensor,
  ndThicknessMm,
  cubeWidthMm,
  splitterClearRadiusMm,
  ndTransmission,
  type DetectorPort,
  screenWidthMm,
  galvo,
  lensData,
  lensMount,
  isDetector,
  isDetectorHead,
  isLens,
  wrapAngle,
  focalLength,
  isMicroscopy,
  labels,
  objectives,
  opticType,
  defaultLabel,
  defaultObjective,
  isObjective,
  type Objective,
  xyzStage,
  sampleRadiusUm,
  settingLimits,
  mirrorMount,
  mirrorOffsetMm,
  type Assembly,
  type Optic,
} from "./catalog.ts";
import {
  axis,
  type Light,
  defaults,
  launch,
  emitAt,
  horizontalAxis,
  lightFor,
  output,
  throughput,
  beamPower,
  envelope,
  spectrum,
  glassIndex,
  visibility,
} from "./source.ts";

const splitterNormal = (a: Assembly) =>
  new V(1, -1, 0).normalize().applyAxisAngle(axis, a.rotationRad);
function center(a: Assembly) {
  const { x, y } = carriage(a);
  const c = new V(a.xMm + x, a.yMm + y, a.heightMm);
  if (a.offsetUm) c.addScaledVector(facing(a).cross(axis), -a.offsetUm / 1000);
  if (a.axialUm) c.addScaledVector(facing(a), a.axialUm / 1000);
  if (a.verticalUm) c.z += a.verticalUm / 1000;
  return c;
}
const facing = (a: Assembly) =>
  new V(0, -1, 0).applyAxisAngle(axis, a.rotationRad);

// Deflect a paraxial ray and transport its transverse axes. Glass singlets
// and standalone lens traces advance the field separately at the entrance.
function focusRay(
  d: V,
  normal: V,
  offset: V,
  f: number,
  beam?: Path,
  horizontal?: boolean,
) {
  const incident = beam && d.clone();
  d.divideScalar(Math.abs(d.dot(normal)))
    .addScaledVector(offset, -1 / f)
    .normalize();
  if (beam && incident) {
    beam.turn(incident, d);
    beam.thinLens(f, offset.lengthSq(), horizontal);
  }
}

// The curved face of a plano lens is on the incident side when traveling along facing(a).
export function throughLens(
  p: V,
  d: V,
  a: Assembly,
  index = glassIndex(532),
  entry?: V,
  reference = false,
) {
  const normalAxis = facing(a);
  const forward = normalAxis.dot(d) > 0;
  if (!forward) normalAxis.negate();
  const vertex = center(a);
  if (a.optic === "Generic") {
    p.addScaledVector(d, intersection(p, d, vertex, normalAxis));
    entry?.copy(p);
    const offset = p.clone().sub(vertex);
    if (!reference && offset.length() > lensMount.clearRadiusMm) return false;
    focusRay(d, normalAxis, offset, focalLength(a));
    return true;
  }
  const { radiusMm: r, thicknessMm: t, plano } = lensData(a)!;
  for (const side of [1, -1]) {
    const curved = !plano || (side === 1) === forward;
    const c = vertex.clone().addScaledVector(normalAxis, (-side * t) / 2);
    let distance = intersection(p, d, c, normalAxis);
    const sign = side * Math.sign(r);
    if (curved) {
      c.addScaledVector(normalAxis, side * r);
      const delta = c.clone().sub(p),
        b = delta.dot(d);
      const disc = b * b - delta.lengthSq() + r * r;
      if (disc < 0) return false;
      distance = b - sign * Math.sqrt(disc);
    }
    if (distance <= 0) return false;
    p.addScaledVector(d, distance);
    if (side === 1) entry?.copy(p);
    const radial = p.clone().sub(vertex);
    if (
      !reference &&
      radial.addScaledVector(normalAxis, -normalAxis.dot(radial)).length() >
        lensMount.clearRadiusMm
    )
      return false;
    const normal = curved
      ? p.clone().sub(c).normalize().multiplyScalar(sign)
      : normalAxis.clone().negate();
    const ratio = side === 1 ? 1 / index : index,
      cos = -d.dot(normal),
      k = 1 - ratio * ratio * (1 - cos * cos);
    if (k < 0) return false;
    d.multiplyScalar(ratio)
      .addScaledVector(normal, ratio * cos - Math.sqrt(k))
      .normalize();
  }
  return true;
}

// A displaced mount has a full 3D orientation. Keep that temporary pose out of
// the saved assembly and use plain coordinates so a scan worker sees it too.
type TraceAssembly = Assembly & {
  mirrorPose?: { point: Vector3Like; mount: [number, number, number, number] };
};
export const mirrorPoint = (a: TraceAssembly) =>
  a.mirrorPose
    ? new V().copy(a.mirrorPose.point)
    : center(a).addScaledVector(
        facing(a),
        centeredMirror(a) ? 0 : mirrorOffsetMm,
      );

const mountTurn = (a: Assembly) =>
  new Quaternion().setFromAxisAngle(axis, a.rotationRad);
export function displacedMirror(
  a: Assembly,
  position: V,
  rotation: Quaternion,
): TraceAssembly {
  const point = mirrorPoint(a)
    .sub(new V(a.xMm, a.yMm, 0))
    .applyQuaternion(rotation)
    .add(position);
  const mount = mountTurn(a).premultiply(rotation).toArray();
  return { ...a, mirrorPose: { point: xyz(point), mount } };
}

// Use plain coordinates for geometry that crosses the worker boundary.
export const xyz = ({ x, y, z }: V) => ({ x, y, z });

type Medium = "air" | "glass" | "objective";
// Free-space propagation measured from the current plane, before the next optic.
function beamFocus(wave: ReturnType<typeof envelope>) {
  const { focus, radiusAt, slopeSquared } = wave;
  return {
    distance: focus,
    waist: radiusAt(focus),
    slope: Math.sqrt(slopeSquared),
  };
}
// Rectangular openings use their in-plane half-width and vertical half-height.
// A single dimension describes a circular opening.
// A 45° circular port projects to an ellipse with a √2 longer major axis.
function edgeDistance(
  q: V,
  normal: V,
  clear: number,
  halfWidth?: number,
  major?: V,
) {
  return halfWidth === undefined
    ? Math.sqrt(q.lengthSq() - (major ? 0.5 * q.dot(major) ** 2 : 0)) - clear
    : Math.max(
        Math.abs(q.z) - clear,
        Math.abs(q.x * normal.y - q.y * normal.x) - halfWidth,
      );
}

export function beamPath(start: V, source: Emitter, skip = 0) {
  const light = lightFor(source);
  const fiberSystem =
    source.optic === "Probe" ||
    source.optic === "Reference" ||
    source.optic === "FsLaser" ||
    source.optic === "Eye";
  const transverse = spatialField(light.gaussian);
  const { right, up } = launch(source);
  const wave = envelope(light),
    vertical = envelope(light),
    heights = [vertical.radius],
    path = [start.clone()],
    radii = [wave.radius];
  const spots: {
    point: Vector3Like;
    radius: number;
    normal: Vector3Like;
    index: number;
  }[] = [];
  const sections: {
    endMm: number;
    opticalEndMm: number;
    refractiveIndex: number;
    incidentMw: number | null;
    focus?: ReturnType<typeof beamFocus>;
    verticalFocus?: ReturnType<typeof beamFocus>;
    verticalSpread: number;
    weight: number;
    spread: number;
    fraction: number;
    medium: Medium;
    profile: ReturnType<typeof transverse.profile>;
    right: Vector3Like;
    up: Vector3Like;
  }[] = [];
  const beam = {
    path,
    radii,
    sections,
    spots,
    wave,
    vertical,
    heights,
    line: false,
    dispersion: undefined as ReturnType<typeof diffract>,
    gratingIndex: 0,
    scanMm: 0,
    lineCenterMm: 0,
    lineRadius: 0,
    lineFocus: undefined as ReturnType<typeof beamFocus> | undefined,
    slit: undefined as ReturnType<typeof slitField> | undefined,
    transverse,
    receiver: undefined as Assembly | undefined,
    specimen: undefined as GhostPlane | undefined,
    sensorPlane: undefined as GhostPlane | undefined,
    port: undefined as DetectorPort | undefined,
    splitterInput: undefined as Jones | undefined,
    splitterLength: 0,
    octSample: undefined as Assembly | undefined,
    passband: undefined as Band | undefined,
    onAxis: 1,
    pinhole: undefined as
      | (Aperture & { part: Assembly; axialUm?: number; magnification: number })
      | undefined,
    right,
    up,
    aperture,
    reflect,
    // Record a new sampling grid in the same plane, with zero propagation.
    rescale(point: V, ratio: number, horizontalOnly = false) {
      wave.rescale(ratio);
      if (horizontalOnly) beam.line = true;
      else vertical.rescale(ratio);
      add(point);
    },
    turn(incident: V, exit: V) {
      const turn = new Quaternion().setFromUnitVectors(incident, exit);
      right.applyQuaternion(turn);
      up.applyQuaternion(turn);
    },
    thinLens(f: number, radiusSquared = 0, horizontal?: boolean) {
      beam.opticalLength -= radiusSquared / (2 * f);
      if (horizontal !== undefined) beam.line = true;
      if (horizontal !== false) wave.thinLens(f);
      if (horizontal !== true) vertical.thinLens(f);
    },
    shadow,
    advance,
    inside,
    lens,
    polarization:
      source.polarization === null
        ? undefined
        : (source.polarization ?? linear(light.polarizationDeg)),
    weight: 1,
    length: 0,
    opticalLength: 0,
    lensCount: 0,
  };
  function add(p: V, medium: Medium = "air", index = 1, remaining = 0) {
    const endMm = beam.length - remaining;
    const length = endMm - (sections.at(-1)?.endMm ?? 0);
    sections.push({
      endMm,
      opticalEndMm: beam.opticalLength - remaining * index,
      refractiveIndex: index,
      incidentMw: source.relativePower
        ? null
        : output(light) * throughput(beam),
      focus: medium === "air" ? beamFocus(wave) : undefined,
      verticalFocus:
        medium === "air" && beam.line ? beamFocus(vertical) : undefined,
      verticalSpread: vertical.slopeSquared * length ** 2,
      weight: beam.weight * beam.onAxis,
      spread: medium === "air" ? wave.slopeSquared * length ** 2 : 0,
      fraction: transverse.power,
      medium,
      // Forks replay the incoming field. The first path already drew these segments.
      profile:
        medium === "air" && length > 0 && sections.length >= skip
          ? transverse.profile(
              wave.gouyAt(-length / 2),
              vertical.gouyAt(-length / 2),
            )
          : undefined,
      right: xyz(right),
      up: xyz(up),
    });
    path.push(p.clone());
    radii.push(wave.radius);
    heights.push(vertical.radius);
  }
  // Follow the chief ray even if a stop covers its center. The aperture
  // acts on the entire complex field at this plane, before the next flight.
  function aperture(
    p: V,
    d: V,
    point: V,
    normal: V,
    clear: number,
    halfWidth?: number,
    major?: V,
  ) {
    const offset = p.clone().sub(point);
    const project = (v: V) =>
      v
        .clone()
        .addScaledVector(d, -v.dot(normal) / d.dot(normal))
        .multiplyScalar(wave.radius);
    const h = project(right),
      v = project(up).multiplyScalar(
        beam.line ? vertical.radius / wave.radius : 1,
      );
    const span = Math.max(h.length(), v.length());
    if (offset.length() + 2.5 * span < Math.min(clear, halfWidth ?? clear))
      return;
    const q = new V();
    const distance = (x: number, y: number) =>
      edgeDistance(
        q.copy(offset).addScaledVector(h, x).addScaledVector(v, y),
        normal,
        clear,
        halfWidth,
        major,
      ) / span;
    // The AO model propagates a single Gaussian mode through the pupil
    // relays. Integrate clipped power without retaining a second phase grid.
    if (fiberSystem && light.gaussian) {
      if (
        !halfWidth &&
        offset.length() < 1e-6 &&
        Math.abs(h.length() - v.length()) < 1e-6
      ) {
        beam.weight *= 1 - Math.exp(-2 * (clear / span) ** 2);
        return;
      }
      let total = 0,
        passed = 0;
      for (let i = -16; i <= 16; i++)
        for (let j = -16; j <= 16; j++) {
          const x = i / 8,
            y = j / 8,
            weight = Math.exp(-2 * (x * x + y * y));
          total += weight;
          if (distance(x, y) <= 0) passed += weight;
        }
      beam.weight *= passed / total;
      return;
    }
    transverse.advance(wave.gouy, vertical.gouy);
    transverse.pupil(distance, Math.min(clear, halfWidth ?? clear) / span);
  }
  function reflect(normal: V, direction: V) {
    right.reflect(normal);
    up.reflect(normal);
    // Express the reflected horizontal field in the outgoing beam frame.
    const h = horizontalAxis(direction).reflect(normal).negate();
    direction.reflect(normal);
    const out = horizontalAxis(direction);
    beam.polarization = reflected(
      beam.polarization,
      h.dot(out),
      h.dot(direction.clone().cross(out)),
    );
  }
  function shadow(p: V, d: V, post: Assembly) {
    const side = axis.clone().cross(d).normalize(),
      q = new V(),
      offset = p.clone().sub(center(post));
    transverse.advance(wave.gouy, vertical.gouy);
    transverse.sampleMask((x, y) => {
      q.copy(offset)
        .addScaledVector(right, x * wave.radius)
        .addScaledVector(up, y * vertical.radius);
      return q.z <= 0 && Math.abs(q.dot(side)) < holderRadiusMm ? 0 : 1;
    });
  }
  function advance(p: V, normal?: V, delayMm = 0) {
    const last = path.at(-1)!,
      distance = last.distanceTo(p);
    beam.length += distance;
    // The model eye distributes its specified optical delay over the pupil-to-retina path.
    beam.opticalLength += distance + delayMm;
    const index = distance ? 1 + delayMm / distance : 1;
    const focus =
      beam.line && vertical.focus > 0.001 && vertical.focus < distance - 0.001
        ? vertical.focus
        : wave.focus;
    if (focus > 0.001 && focus < distance - 0.001) {
      wave.travel(focus);
      vertical.travel(focus);
      add(
        last.clone().lerp(p, focus / distance),
        "air",
        index,
        distance - focus,
      );
      wave.travel(distance - focus);
      vertical.travel(distance - focus);
    } else {
      wave.travel(distance);
      vertical.travel(distance);
    }
    add(p, "air", index);
    if (normal)
      spots.push({
        index: path.length - 1,
        point: xyz(p),
        radius: wave.radius,
        normal: xyz(normal),
      });
  }
  function inside(p: V, medium: Exclude<Medium, "air">, n = 1) {
    const distance = path.at(-1)!.distanceTo(p);
    beam.length += distance;
    beam.opticalLength += distance * n;
    add(p, medium, n);
  }
  function lens(a: Assembly, entry: V, p: V, n: number, incident: V, exit: V) {
    const normal = facing(a);
    advance(entry, normal);
    const data = lensData(a);
    const forward = incident.dot(normal) > 0;
    const front = center(a).addScaledVector(
      normal,
      ((forward ? -1 : 1) * (data?.thicknessMm ?? 0)) / 2,
    );
    aperture(entry, incident, front, normal, lensMount.clearRadiusMm);
    beam.turn(incident, exit);
    beam.lensCount++;
    if (!data) return beam.thinLens(focalLength(a), p.distanceToSquared(front));
    for (const plane of [wave, vertical])
      plane.lens(
        data.radiusMm,
        data.thicknessMm,
        n,
        forward || !data.plano,
        !forward || !data.plano,
      );
    inside(p, "glass", n);
  }
  return beam;
}

export type Path = ReturnType<typeof beamPath>;
const intersection = (p: V, d: V, point: V, normal: V) =>
  (point.dot(normal) - p.dot(normal)) / d.dot(normal);

// The adjustment screws are on the wide side of the mount. A circular
// cutoff would reflect light in air on one side and miss metal on the other.
function onFrontPlate(x: number, z: number) {
  const { front } = mirrorMount;
  let inside = false;
  let [u, v] = front.at(-1)!;
  for (const [a, b] of front) {
    if (b > z !== v > z && x < a + ((u - a) * (z - b)) / (v - b))
      inside = !inside;
    u = a;
    v = b;
  }
  return inside;
}

const back = mirrorMount.back;
const mirrorBack = new Box3(
  new V(back.x, mirrorOffsetMm - back.depth / 2, back.z),
  new V(
    back.x + back.width,
    mirrorOffsetMm + back.depth / 2,
    back.z + back.height,
  ),
);
function mirrorPlane(a: TraceAssembly) {
  const point = mirrorPoint(a);
  const mount = a.mirrorPose
    ? new Quaternion().fromArray(a.mirrorPose.mount)
    : mountTurn(a);
  const rotation = new Quaternion()
    .setFromEuler(new Euler(a.pitchRad ?? 0, 0, a.yawRad ?? 0, "ZXY"))
    .premultiply(mount);
  const normal = new V(0, -1, 0).applyQuaternion(rotation);
  return { point, normal, inverse: rotation.invert(), back: mount.invert() };
}
function mirrorHit(
  { point, normal, inverse, back }: ReturnType<typeof mirrorPlane>,
  p: V,
  d: V,
  beam?: Path,
) {
  const t = intersection(p, d, point, normal);
  const incidence = -d.dot(normal);
  if (t > 0.001 && incidence > 0) {
    const offset = p.clone().addScaledVector(d, t).sub(point);
    const radius = offset.length();
    const { clearRadiusMm, rimRadiusMm, insetMm } = mirrorMount;
    if (radius <= clearRadiusMm) return { distance: t, normal };
    const inset = insetMm / incidence;
    offset.addScaledVector(d, inset).applyQuaternion(inverse);
    if (radius <= rimRadiusMm || onFrontPlate(offset.x, offset.z)) {
      // The beam center can strike metal while part of the footprint reflects.
      if (beam && (radius - clearRadiusMm) * incidence <= beam.wave.radiusAt(t))
        return { distance: t, normal };
      return {
        front: t,
        distance: radius <= rimRadiusMm ? t : t + inset,
        normal: undefined,
      };
    }
  }
  const q = p.clone().sub(point).applyQuaternion(back);
  const v = d.clone().applyQuaternion(back);
  const hit = new Ray(q, v).intersectBox(mirrorBack, new V());
  if (hit) return { distance: q.distanceTo(hit), normal: undefined };
}

function opticPlane(a: Assembly, incident?: V) {
  const point = center(a),
    normal = a.role === "Beam splitter" ? splitterNormal(a) : facing(a);
  if (a.role === "Screen") normal.negate();
  if (a.optic === "DM") normal.copy(mirrorPlane(a).normal);
  if (a.depthMm) point.addScaledVector(normal, -a.depthMm);
  if (a.optic === "Galvo")
    normal.applyAxisAngle(
      a.verticalScan ? axis.clone().cross(normal) : axis,
      scanAngle(a),
    );
  if (a.optic === "Slide") {
    const { x, y } = carriage(
      a,
      (a.focusUm ?? 0) / 1000,
      (a.stageYUm ?? 0) / 1000,
    );
    point.add(new V(x, y, (a.stageZUm ?? 0) / 1000));
  }
  if (incident && isObjective(a.optic)) {
    const objective = objectives[a.optic];
    const rear = incident.dot(normal) > 0;
    point.addScaledVector(
      normal,
      objective.frontMm - (rear ? objective.lengthMm : 0),
    );
  }
  return { point, normal };
}

// The effective lens plane is outside the barrel. Transfer the ray and wave
// through that plane, but record only the physical faces, in either direction.
function throughObjective(
  id: Objective,
  p: V,
  d: V,
  entry: V,
  normal: V,
  beam?: Path,
) {
  const { workingDistanceMm, focalLengthMm, lengthMm, pupilMm } =
    objectives[id];
  const forward = d.dot(normal) > 0;
  const toPlane = workingDistanceMm - focalLengthMm + (forward ? lengthMm : 0);
  const plane = entry.clone().addScaledVector(normal, toPlane);
  const before = toPlane / d.dot(normal);
  p.addScaledVector(d, before);
  const offset = p.clone().sub(plane);
  const radius = pupilMm / 2;
  if (offset.length() > radius) return false;
  beam?.wave.travel(before);
  beam?.vertical.travel(before);
  beam?.aperture(p, d, plane, normal, radius);
  focusRay(d, normal, offset, focalLengthMm, beam);
  const after = ((forward ? lengthMm : -lengthMm) - toPlane) / d.dot(normal);
  p.addScaledVector(d, after);
  beam?.wave.travel(after);
  beam?.vertical.travel(after);
  beam?.inside(p, "objective");
  return true;
}

function trapFocus(beam: Path, c: V, d: V, clear: number) {
  // Estimate the Gaussian power entering the objective, including its transmission.
  const offset = c.distanceTo(beam.path.at(-1)!);
  beam.weight *=
    0.78 *
    (1 - Math.exp(-2 * (clear / beam.wave.radius) ** 2)) *
    Math.exp(-2 * (offset / clear) ** 2);
  const focus =
    c.z -
    kit.objective.z +
    clamp(objectiveF ** 2 * beam.wave.curvature, -0.02, 0.02);
  const waist = new V(
    c.x + d.x * objectiveF,
    c.y + d.y * objectiveF,
    kit.stage.z + focus,
  );
  const workingDistance = kit.objective.bottom - kit.stage.z;
  beam.inside(waist.clone().add(new V(0, 0, workingDistance)), "objective");
  beam.radii[beam.radii.length - 1] = (workingDistance * clear) / objectiveF;
  beam.inside(waist, "glass");
  beam.radii[beam.radii.length - 1] = 0.0004;
}

function diskCenter(a: Assembly, port?: DetectorPort) {
  const { diskYMm, spacingMm } = receiverFor(a);
  const x = ((port === "Detector −" ? -1 : 1) * spacingMm) / 2;
  return new V(x, diskYMm, 0)
    .applyAxisAngle(axis, a.rotationRad)
    .add(center(a));
}

// In head coordinates, +Y goes into the detector. A side or rear hit
// stops at the casing, even when the ray is parallel to the active disk.
function detectorHit(
  a: Assembly,
  p: V,
  d: V,
  beam?: Path,
): { distance: number; normal?: V; port?: DetectorPort } {
  const {
    widthMm,
    heightMm,
    frontMm,
    depthMm,
    collarRadiusMm,
    rimRadiusMm,
    rimProjectionMm,
    radiusMm,
    spacingMm,
    diskYMm,
  } = receiverFor(a);
  const angle = mountRotation(a);
  const q = p.clone().sub(center(a)).applyAxisAngle(axis, -angle);
  q.y -= diskYMm;
  const v = d.clone().applyAxisAngle(axis, -angle);
  const k = v.x ** 2 + v.z ** 2;
  const t = -q.y / v.y;
  const x = q.x + t * v.x;
  const radial = Math.hypot(Math.abs(x) - spacingMm / 2, q.z + t * v.z);
  // The rim hides the entire disk once the lateral shift across its depth
  // exceeds the diameter of the opening.
  if (
    rimProjectionMm * Math.sqrt(k) < 2 * radiusMm * v.y &&
    t > 0.001 &&
    radial <= collarRadiusMm &&
    (radial <= radiusMm ||
      (beam && (radial - radiusMm) * v.y <= 3 * beam.wave.radiusAt(t)))
  )
    return {
      distance: t,
      normal: new V(0, -1, 0).applyAxisAngle(axis, angle),
      port: spacingMm ? (x > 0 ? "Detector +" : "Detector −") : undefined,
    };

  const housing = new Box3(
    new V(-widthMm / 2, frontMm, -heightMm / 2),
    new V(widthMm / 2, frontMm + depthMm, heightMm / 2),
  ).expandByScalar(1e-9);
  const hit = new Ray(q, v).intersectBox(housing, new V());
  let distance = hit ? q.distanceTo(hit) : Infinity;
  // The retaining rim projects in front of the disk, so a beam parallel
  // to the face can still hit metal before reaching the main collar.
  for (const offset of spacingMm ? [-spacingMm / 2, spacingMm / 2] : [0]) {
    const dx = q.x - offset;
    const b = dx * v.x + q.z * v.z;
    function cylinder(radius: number, front: number, back: number) {
      // At a shallow angle the ray can enter through the end and leave
      // through the side without ever crossing the detector plane.
      const end = ((v.y > 0 ? front : back) - q.y) / v.y;
      if (
        end > 0.001 &&
        end < distance &&
        (dx + end * v.x) ** 2 + (q.z + end * v.z) ** 2 <= radius ** 2
      )
        distance = end;
      const disc = b * b - k * (dx ** 2 + q.z ** 2 - radius ** 2);
      if (!k || disc < 0) return;
      const side = (-b - Math.sqrt(disc)) / k;
      const y = q.y + side * v.y;
      if (side > 0.001 && y >= front - 1e-8 && y <= back + 1e-8)
        distance = Math.min(distance, side);
    }
    cylinder(collarRadiusMm, 0, frontMm);
    cylinder(rimRadiusMm, -rimProjectionMm, 0);
  }
  return { distance };
}

// Prepare the fixed surfaces once for all rays in this trace.
function surface(a: TraceAssembly) {
  const type = opticType(a.optic);
  const shift = carriage(a);
  const x = a.mirrorPose?.point.x ?? a.xMm + shift.x,
    y = a.mirrorPose?.point.y ?? a.yMm + shift.y;
  const mirror = type === "Mirror" ? mirrorPlane(a) : undefined;
  const detector = isDetectorHead(a);
  const cage = a.kit && cagePlane(a);
  const plane =
    isObjective(a.optic) || mirror || detector || a.kit
      ? undefined
      : opticPlane(a);
  const mount =
    a.role === "Screen"
      ? screenMount
      : a.optic === "DelayMirror"
        ? delayMount
        : undefined;
  const backing =
    mount &&
    new Box3().setFromCenterAndSize(
      new V(0, mount.yMm, 0),
      new V(mount.widthMm, mount.depthMm, mount.heightMm),
    );
  let radius = isMicroscopy(a)
    ? Infinity
    : mount
      ? Math.hypot(mount.widthMm / 2, Math.abs(mount.yMm) + mount.depthMm / 2)
      : 22 + mirrorOffsetMm;
  if (detector) {
    const { widthMm, frontMm, depthMm } = receiverFor(a);
    radius = Math.hypot(widthMm / 2, frontMm + depthMm);
  }
  return { a, x, y, type, mirror, detector, plane, cage, radius, backing };
}

export function nearest(p: V, d: V, max: number, items: Assembly[]) {
  return nextHit(p, d, max, items.map(surface));
}

// A beam can partially reflect at the front plane even when the central ray
// hits the recessed metal. Include both faces when checking motion.
export function mirrorCrossing(mirrors: Assembly[]) {
  const planes = mirrors.map(mirrorPlane);
  return (p: V, d: V, length: number) =>
    planes.some((plane) => {
      const hit = mirrorHit(plane, p, d);
      return hit && (hit.front ?? hit.distance) <= length + 1e-6;
    });
}
function nextHit(
  p: V,
  d: V,
  max: number,
  surfaces: ReturnType<typeof surface>[],
  skip?: Assembly,
  reference?: Path,
) {
  let distance = max,
    hit: Assembly | undefined,
    normal: V | undefined;
  let kind = "clear";
  let port: DetectorPort | undefined, point: V | undefined;
  function select(
    part: Assembly,
    t: number,
    name: string,
    face?: V,
    channel?: DetectorPort,
    origin?: V,
  ) {
    hit = part;
    distance = t;
    kind = name;
    normal = face;
    port = channel;
    point = origin;
  }
  if (d.z < 0 && -p.z / d.z < distance) {
    distance = -p.z / d.z;
    kind = "Table";
    normal = axis;
  }
  const horizontal = d.x * d.x + d.y * d.y;
  const speed = Math.sqrt(horizontal);
  for (const s of surfaces) {
    const { a, type } = s;
    if (a === skip && a.optic !== "Roof") continue;
    if (a.optic === "Flip" && a.flipOut) continue;
    if (a.custom) {
      const t = mechanicalHit(a, p, d, distance);
      if (t > 0.001 && t < distance) select(a, t, "Mechanical part");
      continue;
    }
    if (a.kit) {
      const face = s.cage;
      if (!face) continue;
      const t = intersection(p, d, face.point, face.normal);
      if (t > 0.001 && t < distance) {
        const offset = p.clone().addScaledVector(d, t).sub(face.point);
        const plate = face.f || a.kit === "stop";
        const margin =
          plate && reference
            ? reference.wave.radiusAt(t) / Math.abs(d.dot(face.normal))
            : 0;
        if (
          edgeDistance(
            offset,
            face.normal,
            face.clear,
            undefined,
            face.major,
          ) <= margin
        )
          select(a, t, "Cage optic", face.normal);
        else if ((plate || a.kit === "objective") && onPlate(a, offset))
          select(a, t, "Cage plate");
        else if (
          a.kit === "splitter" &&
          Math.max(Math.hypot(offset.x, offset.y), Math.abs(offset.z)) <=
            kit.splitter.width / 2
        )
          select(a, t, "Dichroic housing");
        else if (
          face.major &&
          Math.max(Math.hypot(offset.x, offset.y), Math.abs(offset.z)) <=
            turningBlock.size / 2
        )
          select(a, t, "Turning mirror housing");
      }
      continue;
    }
    const x = s.x - p.x,
      y = s.y - p.y;
    const along = x * d.x + y * d.y;
    const across = Math.abs(x * d.y - y * d.x);
    // Reject parts beside or beyond the current segment before solving for
    // the exact hit. A broad beam can also be clipped by an off-axis post.
    const reach = s.radius * speed;
    if (
      (!reference || a.optic || a.role) &&
      (across > reach ||
        along < -reach ||
        along > horizontal * distance + reach)
    )
      continue;
    const u = along / horizontal;
    const h = p.z + u * d.z,
      r = across / speed;
    if (s.backing) {
      // The active face and its backing have different extents and depths.
      const { normal: face, point } = s.plane!;
      const angle = -a.rotationRad;
      const ray = new Ray(
        p.clone().sub(point).applyAxisAngle(axis, angle),
        d.clone().applyAxisAngle(axis, angle),
      );
      const screen = a.role === "Screen";
      const back = ray.intersectBox(s.backing, new V());
      const t = intersection(p, d, point, face);
      const width = screen ? screenWidthMm : delayMirror.widthMm;
      const height = screen ? screenWidthMm : delayMirror.heightMm;
      if (back) {
        const at = ray.origin.distanceTo(back);
        if (at > 0.001 && at < distance)
          select(a, at, screen ? "Housing" : "Mirror bracket");
      }
      if (
        t > 0.001 &&
        t < distance &&
        Math.abs(ray.origin.x + t * ray.direction.x) <= width / 2 &&
        Math.abs(ray.origin.z + t * d.z) <= height / 2
      )
        select(
          a,
          t,
          screen ? (d.dot(face) < 0 ? "Screen" : "Housing") : "optic",
          face,
          undefined,
          point,
        );
      if (hit === a || h >= a.heightMm - s.backing.max.z) continue;
    } else if (a.role === "Beam splitter" || a.role === "Sample") {
      const splitter = a.role === "Beam splitter";
      const { normal: face, point } = s.plane!;
      const t = intersection(p, d, point, face);
      if (t > 0.001 && t < distance) {
        const radius = p.clone().addScaledVector(d, t).distanceTo(point);
        if (
          radius < (splitter ? cubeWidthMm / Math.SQRT2 : sampleMountRadiusMm)
        ) {
          const active =
            splitter || (d.dot(face) < 0 && radius <= sampleClearRadiusMm);
          select(a, t, active ? a.role : "Housing", face, undefined, point);
          continue;
        }
      }
    }
    if (s.detector) {
      const { heightMm } = receiverFor(a);
      const head = detectorHit(a, p, d, reference);
      if (head.distance < distance) {
        const name = head.normal
          ? "Detector"
          : (a.role ?? "Photodetector") + " housing";
        select(a, head.distance, name, head.normal, head.port);
      }
      if (h >= a.heightMm - heightMm / 2) continue;
    } else if (a.optic === "Roof" || a.optic === "Knife") {
      const face = prismHit(a, p, d);
      if (face && face.distance < distance) {
        const edge = a.optic === "Knife" ? "Knife edge" : "Roof ridge";
        select(a, face.distance, face.ridge ? edge : "Prism", face.normal);
      }
      continue;
    } else if (s.mirror) {
      const face = mirrorHit(s.mirror, p, d, reference);
      if (face && face.distance < distance) {
        const name = face.normal ? "mirror" : "Mirror mount";
        select(a, face.distance, name, face.normal, undefined, s.mirror.point);
      }
      if (a.mirrorPose || h >= a.heightMm - 12) continue;
    } else if (!s.backing && type && type !== "Source") {
      const lens = type === "Lens";
      const plane = s.plane ?? opticPlane(a, d);
      const t = intersection(p, d, plane.point, plane.normal);
      if (t > 0.001 && t < distance) {
        const delta = p.clone().addScaledVector(d, t).sub(plane.point);
        const radial = delta.length();
        const radius = lens
          ? lensMount.radiusMm
          : a.optic === "Pinhole"
            ? pinholeMountRadiusMm
            : 22;
        if (
          a.optic === "Slit" || a.optic === "Cylinder" || a.optic === "Grating"
            ? Math.max(Math.hypot(delta.x, delta.y), Math.abs(delta.z)) <=
              spectralFrame.halfMm
            : radial < radius
        ) {
          const name = lens
            ? radial <= lensMount.clearRadiusMm
              ? "lens"
              : "Lens mount"
            : "optic";
          select(a, t, name, plane.normal, undefined, plane.point);
          continue;
        }
      }
    }
    if (u <= 0.001 || u >= distance) continue;
    if (reference && !a.optic && !a.role) {
      const margin = 2.5 * reference.wave.radiusAt(u);
      if (r < holderRadiusMm + margin && h < a.heightMm + margin)
        select(a, u, "shadow");
    } else if (a.optic && r < 15 && Math.abs(h - a.heightMm) < 15) {
      select(a, u, a.optic === "Source" ? "Source housing" : "Housing");
    } else if (r < holderRadiusMm && h < a.heightMm - (a.optic ? 12 : 0)) {
      select(a, u, "Post in path");
    }
  }
  return { kind, hit, normal, distance, port, point };
}

type Emitter = Assembly & {
  relativePower?: true;
  polarization?: Jones | null; // null denotes unpolarized emission.
  collectionNa?: number;
  pair?: Pair;
};
type Flight = {
  p: V;
  d: V;
  n: number;
  light: Light;
  beam?: Path;
  size: Table;
  route: Assembly[];
  source: Emitter;
  scatter?: V;
  passband?: Band;
  split: () => boolean | undefined;
};
function reflectRay({ d, beam }: Flight, normal: V): undefined {
  if (beam) beam.reflect(normal, d);
  else d.reflect(normal);
}

// Wavelength selection acts on the surviving spectrum, including on return passes.
function passFilter(ray: Flight, range: Band, stop: string) {
  const field = ray.beam ?? ray;
  const pass = intersectBand(range, field.passband);
  const fraction = fractionIn(ray.light, pass);
  if (!fraction) return stop;
  if (ray.beam)
    ray.beam.weight *= fraction / fractionIn(ray.light, field.passband);
  field.passband = pass;
}

function dichroic(ray: Flight, normal: V, [lo, hi]: Band, shortpass: boolean) {
  const low: Band = [0, lo],
    high: Band = [hi, Infinity];
  const reflected = shortpass ? high : low,
    transmitted = shortpass ? low : high;
  const passes = (range: Band) =>
    fractionIn(ray.light, intersectBand(range, (ray.beam ?? ray).passband)) > 0;
  // A single line exactly on a shared edge goes to transmission only.
  const broadband = ray.light.sweepNm > 0 || ray.light.bandwidthNm > 0;
  const reflect =
    !passes(transmitted) || (broadband && passes(reflected) && ray.split());
  if (reflect === undefined) return "Split limit";
  const stop = passFilter(
    ray,
    reflect ? reflected : transmitted,
    "Dichroic mirror",
  );
  if (stop) return stop;
  if (reflect) reflectRay(ray, normal);
}

function splitBeam(ray: Flight, normal: V, reflectance: number | "PBS") {
  const reflect = ray.split();
  if (reflect === undefined) return "Split limit";
  const { beam, light } = ray;
  if (beam) {
    if (reflectance !== "PBS") splitField(beam, reflect, reflectance);
    else {
      if (throughput(beam) && output(light))
        beam.splitterInput ??= beam.polarization;
      Object.assign(beam, project(beam, reflect ? 0 : 90));
    }
  }
  if (reflect) reflectRay(ray, normal);
}

function throughOptic(ray: Flight, hit: Assembly, point: V, normal: V) {
  const { p, d, beam, light, scatter } = ray;
  if (isObjective(hit.optic)) {
    if (!throughObjective(hit.optic, p, d, point, normal, beam)) return "Mount";
    return;
  }
  const offset = p.clone().sub(point);
  const side = axis.clone().cross(normal);
  const x = offset.dot(side),
    z = offset.z;
  const incidence = d.dot(normal);
  const outside = (width: number, height: number) => {
    if (Math.abs(x) > width / 2 || Math.abs(z) > height / 2) return true;
    // The line camera integrates the illuminated area pixel by pixel.
    if (!beam || hit.optic === "Camera") return false;
    beam.aperture(p, d, point, normal, height / 2, width / 2);
    return !beam.transverse.power || !beam.weight;
  };

  const opening = apertureFor(hit);
  if (opening) {
    const { clearMm, halfWidthMm, stop } = opening;
    // As on an end mirror, keep a grazing hit if the projected beam overlaps.
    const margin = beam
      ? Math.max(beam.wave.radius, beam.vertical.radius) / Math.abs(incidence)
      : 0;
    if (edgeDistance(offset, normal, clearMm, halfWidthMm) > margin)
      return stop;
    beam?.aperture(p, d, point, normal, clearMm, halfWidthMm);
    if (beam && !beam.transverse.power) return stop;
  }

  if (hit.optic === "DelayMirror") {
    if (incidence >= 0 || outside(delayMirror.widthMm, delayMirror.heightMm))
      return "Mirror bracket";
    return reflectRay(ray, normal);
  }
  if (hit.optic === "Camera") {
    const pitch = pixelPitch(hit);
    if (incidence <= 0 || outside(pitch * sensor.columns, pitch * sensor.rows))
      return "Camera housing";
    if (beam) beam.receiver = hit;
    return "2D camera";
  }
  if (hit.optic === "Galvo") {
    const dx = galvo.mirrorWidthMm / 2 - Math.abs(x);
    const dz = galvo.mirrorHeightMm / 2 - Math.abs(z);
    if (
      incidence >= 0 ||
      outside(galvo.mirrorWidthMm, galvo.mirrorHeightMm) ||
      dx + dz < galvo.chamferMm
    )
      return "Scanner mount";
    return reflectRay(ray, normal);
  }
  switch (hit.optic) {
    case "Probe":
    case "Reference":
      if (incidence > -0.99999 || offset.length() > 1) return "Missed receiver";
      if (beam) beam.receiver = hit;
      return "Fiber return";
    case "Shack":
      if (
        incidence < 0.99 ||
        outside(shackSensor.widthMm, shackSensor.heightMm)
      )
        return "Missed receiver";
      if (beam) beam.receiver = hit;
      return "Shack–Hartmann sensor";
    case "Coupler":
    case "Spectrometer":
    case "SLD":
    case "FsLaser":
      return "Housing";
    case "HalfWave":
    case "QuarterWave":
    case "Polarizer": {
      if (!beam) return;
      // Use the physical mount axis on both passes through a folded arm.
      const angle = (hit.plateDeg ?? 0) * (incidence < 0 ? -1 : 1);
      if (hit.optic === "Polarizer") Object.assign(beam, project(beam, angle));
      else if (beam.polarization)
        beam.polarization = retard(beam.polarization, angle, hit.optic);
      return;
    }
    case "PBS":
      return splitBeam(ray, normal, "PBS");
    case "Pickoff":
      return splitBeam(ray, normal, pickoffReflection);
    case "Flip":
      return reflectRay(ray, normal);
    case "Compensator":
      return; // The spectrometer applies the residual dispersion.
    case "DM":
      if (incidence >= 0) return "Membrane mount";
      if (hit.defocusUm) {
        // The nominal 2:1 pupil relay quadruples the mirror's vergence.
        const f = (-4000 * retinaDistanceMm ** 2) / hit.defocusUm;
        focusRay(d, normal, offset, f, beam);
      }
      return reflectRay(ray, normal);
    case "Wheel":
      if (hit.wheelD) focusRay(d, normal, offset, 1000 / hit.wheelD, beam);
      return;
    case "Eye": {
      const { focalLengthMm, index, condenserMm } = modelEye;
      if (incidence < 0.95) return "Eye pupil";
      const target = point
        .clone()
        .addScaledVector(normal, focalLengthMm * (index - 1))
        .addScaledVector(d, focalLengthMm / incidence);
      if (beam) {
        beam.scanMm = target.clone().sub(point).dot(side);
        beam.lineCenterMm = target.z - hit.heightMm;
        beam.thinLens(retinaDistanceMm);
        beam.advance(target, undefined, retinaDistanceMm * (index - 1));
      }
      p.copy(target);
      if (!ray.split()) return "Retinal phantom";
      // The exit condenser collects transmitted light onto the monitor.
      p.addScaledVector(normal, condenserMm);
      beam?.advance(p);
      beam?.thinLens(condenserMm);
      if (beam) beam.weight *= 0.25;
      d.copy(normal);
      return;
    }
    case "Cylinder": {
      const horizontal = hit.horizontal ?? false;
      const height = horizontal
        ? side.multiplyScalar(x)
        : axis.clone().multiplyScalar(z);
      focusRay(d, normal, height, focalLength(hit), beam, horizontal);
      return;
    }
    case "Slit": {
      const width = slitWidth(hit);
      if (!beam)
        return outside(width, slitHeightMm) ? "Slit blades" : undefined;
      const projection = Math.abs(incidence);
      const slit = slitField(
        (width / 2) * projection,
        x * projection,
        z,
        beam.wave,
        beam.line ? beam.vertical : beam.wave,
      );
      if (!beam.dispersion) beam.slit = slit;
      if (slit.transmission < 1e-8) return "Slit blades";
      // Line imaging uses the integrated slit transfer function. For a round
      // Gaussian, resolve the aperture before propagating to the next optic.
      if (!beam.line && !beam.transverse.samples) {
        const { half, radius, gouy } = slit;
        beam.transverse.advance(gouy);
        const ratio = beam.transverse.slit(
          half / radius,
          (slit.x * Math.sign(side.dot(beam.right))) / radius,
        );
        beam.weight *= slit.along;
        beam.rescale(p, ratio, true);
      } else beam.weight *= slit.transmission;
      return;
    }
    case "Grating": {
      const dispersion = diffract(
        d,
        normal,
        light.wavelengthNm,
        hit.grooves ?? spectralDefaults.grooves,
      );
      if (!dispersion) return "No transmitted first order";
      if (beam) {
        beam.dispersion = dispersion;
        beam.gratingIndex = beam.path.length - 1;
        beam.weight *= 0.75;
        beam.right.copy(axis).cross(d).normalize();
      }
      return;
    }
    case "Diffuser": {
      const slope = Math.tan(
        ((hit.scatterDeg ?? spectralDefaults.scatterDeg) * Math.PI) / 180,
      );
      if (beam) {
        beam.weight *= 0.8;
        beam.wave.scatter(slope);
        beam.vertical.scatter(slope);
      } else if (scatter)
        d.addScaledVector(side, slope * scatter.x)
          .addScaledVector(axis, slope * scatter.y)
          .normalize();
      return;
    }
    case "SPDC":
      if (Math.abs(z) > 0.5 || offset.length() > 1 || incidence < 0.999)
        return "Align ppKTP crystal";
      if (
        Math.abs(light.wavelengthNm - ghostPump.wavelengthNm) > 0.5 ||
        light.sweepNm
      )
        return "Set pump to 401 nm";
      return "SPDC";
    case "TimeCamera":
    case "Bucket":
    case "GhostLeaf": {
      if (incidence < 0.9) return "Housing";
      const plane =
        beam &&
        ghostPlane(
          hit,
          offset,
          normal,
          beam.wave.magnification,
          beam.wave.radius,
        );
      if (hit.optic === "GhostLeaf") {
        if (beam) beam.specimen = plane;
        return;
      }
      const camera = hit.optic === "TimeCamera";
      const { cameraNm, bandwidthNm, bucketNm } = photonPort;
      const stop = passFilter(
        ray,
        camera
          ? [cameraNm - bandwidthNm / 2, cameraNm + bandwidthNm / 2]
          : [bucketNm, Infinity],
        "Detector filter",
      );
      if (stop) return stop;
      if (beam) {
        beam.receiver = hit;
        beam.sensorPlane = plane;
      }
      return camera ? "Time-tagging camera" : "Bucket detector";
    }
    case "Pinhole":
      return throughPinhole(ray, hit, point, normal);
    case "Dichroic":
    case "Channel":
      return dichroic(ray, normal, band(hit)!, hit.optic === "Channel");
    case "Excitation":
    case "Emission":
      return passFilter(ray, band(hit)!, hit.optic + " filter");
    case "Isolator":
      if (incidence <= 0) return "Optical isolator";
      return;
    case "ND":
    case "Window":
      if (beam) {
        if (hit.optic === "ND") beam.weight *= ndTransmission(hit);
        beam.opticalLength += (ray.n - 1) * ndThicknessMm;
      }
      return;
    case "Slide":
      return "Fluorescent sample";
    default:
      return "Housing";
  }
}

function throughPinhole(ray: Flight, hit: Assembly, point: V, normal: V) {
  const { p, d, beam, source, route, light } = ray;
  const radius = pinholeUm(hit) / 2000;
  if (beam && source.collectionNa && tubeLens(route) && !beam.pinhole) {
    // Keep tracing the collection path to the detector. Each emitting
    // point sees a different portion of this stop, including off-axis light.
    const m = imageScale(source.collectionNa, beam);
    const shift = point
      .clone()
      .sub(p)
      .multiplyScalar(1000 / m);
    const axialUm = round(
      (hit.axialUm ?? 0) + 1000 * beam.wave.focus * normal.dot(d),
    );
    const [min, max] = settingLimits.axialUm;
    const hole = (beam.pinhole = {
      part: hit,
      magnification: m,
      axialUm: axialUm >= min && axialUm <= max ? axialUm : undefined,
      na: source.collectionNa,
      radius: ((radius * 1000) / m) * Math.sqrt(Math.abs(normal.dot(d))),
      y: shift.dot(axis.clone().cross(d)),
      z: -shift.z,
      defocus: (-1000 * beam.wave.focus) / (m * m),
      wavelength: light.wavelengthNm / 1000,
    });
    // The beam overlay shows the on-axis point. The scan integrates the volume separately.
    beam.onAxis = transmission(hole)(Math.hypot(hole.y, hole.z));
    return;
  }
  if (!beam) return p.distanceTo(point) > radius ? "Pinhole" : undefined;
  const { wave, transverse, right, up } = beam;
  if (
    !beam.line &&
    !transverse.samples &&
    2 * radius < wave.radius &&
    Math.abs(normal.dot(d)) > 0.99999
  ) {
    // Resolve a small circular hole on its own grid. Translate the Gaussian
    // and its local wavefront slope to the center of the opening.
    const delta = point.clone().sub(p);
    const scale = radius / (2 * wave.radius);
    const x = delta.dot(right) / wave.radius,
      y = delta.dot(up) / wave.radius;
    transverse.advance(wave.gouy);
    transverse.sampleMask((u, v) => {
      const r2 = u * u + v * v;
      return r2 <= 4
        ? scale * Math.exp(r2 - (scale * u + x) ** 2 - (scale * v + y) ** 2)
        : 0;
    });
    if (transverse.power < 1e-10) return "Pinhole";
    beam.opticalLength += (wave.curvature * delta.lengthSq()) / 2;
    const outgoing = d
      .clone()
      .addScaledVector(delta, wave.curvature)
      .normalize();
    beam.turn(d, outgoing);
    d.copy(outgoing);
    beam.rescale(p.copy(point), scale);
  } else beam.aperture(p, d, point, normal, radius);
  if (!transverse.power) return "Pinhole";
}

// Return a stop reason, or continue with the outgoing ray and wave.
function interact(
  ray: Flight,
  { hit, kind, distance, normal, port, point }: ReturnType<typeof nextHit>,
) {
  const { p, d, n, beam, route } = ray;
  if (hit && kind !== "shadow") route.push(hit);
  if (hit && (kind === "lens" || (beam && kind === "Lens mount"))) {
    const entry = new V();
    const incident = beam && d.clone();
    if (!throughLens(p, d, hit, n, entry, !!beam)) {
      beam?.advance(p);
      return "Lens mount";
    }
    if (beam && incident) {
      beam.lens(hit, entry, p, n, incident, d);
      if (beam.transverse.power < 1e-10) return "Lens mount";
    }
    return;
  }
  p.addScaledVector(d, distance);
  if (kind === "mirror" && normal && point) {
    if (beam) {
      const clear = mirrorMount.clearRadiusMm;
      beam.advance(p, p.distanceTo(point) <= clear ? normal : undefined);
      beam.aperture(p, d, point, normal, clear);
      if (beam.transverse.power < 1e-10) return "Mirror mount";
    }
    return reflectRay(ray, normal);
  }
  beam?.advance(p, normal);
  if (kind === "shadow" && beam && hit) {
    beam.shadow(p, d, hit);
    if (beam.transverse.power < 1e-10) return "Post in path";
    return;
  }
  if (!hit || !normal) return kind === "clear" ? "" : kind;

  switch (kind) {
    case "Cage optic": {
      const { point, f, clear, major } = cagePlane(hit)!;
      if (hit.kit === "objective") {
        if (d.z < 0) {
          if (beam) trapFocus(beam, point, d, clear);
          return "Sample";
        }
        return "Objective";
      }
      beam?.aperture(p, d, point, normal, clear, undefined, major);
      if (beam && !beam.transverse.power)
        return major ? "Turning mirror housing" : "Cage plate";
      if (f) {
        focusRay(d, normal, p.clone().sub(point), f, beam);
        if (beam) beam.lensCount++;
        return;
      }
      if (hit.kit === "stop")
        return passFilter(ray, [0, cageStopNm], "Laser rejection filter");
      if (hit.kit === "splitter")
        return dichroic(ray, normal, [cageSplitNm, cageSplitNm], true);
      return reflectRay(ray, normal);
    }
    case "Beam splitter":
    case "Sample": {
      const cube = kind === "Beam splitter";
      if (!point) return "Housing";
      const clear = cube ? splitterClearRadiusMm : sampleClearRadiusMm;
      if (!beam && p.distanceTo(point) > clear) return "Mount";
      beam?.aperture(p, d, point, normal, clear);
      if (beam && !beam.transverse.power) return "Mount";
      if (cube) {
        if (beam) {
          // Measure the output path from the coating halfway through the cube.
          const extra = hit.glassCube ? (n - 1) * cubeWidthMm : 0;
          beam.splitterLength = beam.opticalLength + extra / 2;
          beam.opticalLength += extra;
        }
        return splitBeam(ray, normal, 0.5);
      }
      if (beam) {
        beam.octSample = hit;
        beam.scanMm = p.clone().sub(point).dot(axis.clone().cross(normal));
        beam.lineCenterMm = p.z - point.z;
        beam.lineRadius = beam.vertical.radius;
        if (beam.line) beam.lineFocus = beamFocus(beam.wave);
        beam.wave.startImage();
        beam.vertical.startImage();
        beam.weight *= hit.reflectivity!;
      }
      return reflectRay(ray, normal);
    }
    case "Screen":
      if (beam) beam.receiver = hit;
      return "Screen";
    case "Detector":
      if (beam) {
        // OCT integrates both fields together at the disk.
        if (hit.optic === "Photodiode") {
          beam.aperture(p, d, center(hit), normal, receiverFor(hit).radiusMm);
          if (!beam.transverse.power) return "Photodetector housing";
        }
        beam.receiver = hit;
        beam.port = port;
      }
      return port ?? hit.role ?? "Photodetector";
    case "Roof ridge":
      // Limit of the two reflections when the path between them shrinks to zero.
      route.push(hit);
      d.x *= -1;
      d.y *= -1;
      beam?.right.applyAxisAngle(axis, Math.PI);
      beam?.up.applyAxisAngle(axis, Math.PI);
      return;
    case "Knife edge": {
      const other = ray.split();
      if (other === undefined) return "Split limit";
      if (other) normal.applyAxisAngle(axis, Math.PI / 2);
      if (beam) beam.weight *= 0.5;
      return reflectRay(ray, normal);
    }
    case "Prism":
      return reflectRay(ray, normal);
    case "optic":
      return throughOptic(ray, hit, point!, normal);
    default:
      return kind;
  }
}

export type SurfaceHit = {
  hit?: Assembly;
  kind: string;
  point: V;
  direction: V;
  fraction: number;
};

function flight(
  surfaces: ReturnType<typeof surface>[],
  ray: Flight,
  visit?: (step: ReturnType<typeof nextHit>) => void,
) {
  const { p, d, beam, source, size } = ray;
  let previous: Assembly | undefined = source;
  const limit = source.optic === "Reference" ? 40 : 24;
  const edge = (x: number, v: number, max: number) =>
    v === 0 ? Infinity : ((v > 0 ? max : 0) - x) / v;
  for (let bounce = 0; bounce < limit; bounce++) {
    const boundary = Math.min(
      edge(p.x, d.x, size.width),
      edge(p.y, d.y, size.depth),
      Math.max(1500, size.width + size.depth),
    );
    const step = nextHit(p, d, boundary, surfaces, previous, beam);
    // An objective transfers the ray between its two faces in one step.
    // Reject a part inside the barrel instead of jumping over its surface.
    if (step.hit && isObjective(step.hit.optic) && step.normal) {
      const length =
        objectives[step.hit.optic].lengthMm / Math.abs(d.dot(step.normal));
      const entry = p.clone().addScaledVector(d, step.distance);
      if (nextHit(entry, d, length, surfaces, step.hit).hit) {
        beam?.advance(entry);
        return "Objective overlap";
      }
    }
    visit?.(step);
    const stop = interact(ray, step);
    if (stop !== undefined) return stop;
    previous = step.hit;
  }
  return "Bounce limit";
}

function sample(
  source: Emitter,
  walk: (p: V, d: V, i: number, j: number) => void,
) {
  const { right, up, direction } = launch(source),
    light = lightFor(source);
  let total = 0;
  for (let i = -10; i <= 10; i++)
    for (let j = -10; j <= 10; j++) {
      if (i * i + j * j > 100) continue;
      const offset = right
        .clone()
        .multiplyScalar(i / 10)
        .addScaledVector(up, j / 10);
      const p = center(source).addScaledVector(offset, light.diameterMm / 2);
      const d = direction
        .clone()
        .addScaledVector(
          offset,
          source.collectionNa ?? light.divergenceMrad / 1000,
        )
        .normalize();
      walk(p, d, i, j);
      total++;
    }
  return total;
}

export function traceFree(
  source: Emitter,
  items: Assembly[],
  size: Table,
  chiefOnly = false,
  choices = "",
  fork?: (choices: string, skip: number) => void,
  onHit?: (hit: SurfaceHit) => void,
  skip = 0,
) {
  const p = center(source),
    light = lightFor(source),
    beam = beamPath(p, source, skip);
  const n = glassIndex(light.wavelengthNm),
    route: Assembly[] = [];
  const exit = launch(source).direction;
  if (source.pair) beam.wave.startImage();
  let branch = "";
  function split() {
    // Bound feedback loops between splitters. Replay the incident field for
    // each reflected branch so the two outputs never share mutable wave data.
    if (branch.length === 6) return;
    if (branch.length >= choices.length)
      fork?.(branch + "R", beam.path.length - 1);
    const reflect = choices[branch.length] === "R";
    branch += reflect ? "R" : "T";
    return reflect;
  }
  // Skip the emitting aperture only on departure. A return can hit its housing.
  const surfaces = items.map(surface);
  const initial = { n, light, size, source };
  const stop = flight(
    surfaces,
    { ...initial, p, d: exit, beam, route, split },
    onHit &&
      (({ hit, kind, distance }) => {
        // A fork replays its incoming segments. Count each strike only once.
        if (branch.length < choices.length || (!hit && kind !== "Table"))
          return;
        const fraction = throughput(beam);
        if (fraction > 1e-8)
          onHit({
            hit,
            kind,
            point: p.clone().addScaledVector(exit, distance),
            direction: exit.clone(),
            fraction,
          });
      }),
  );
  let clipped = 0;
  let deviation: Assembly | undefined;
  const diffuse = route.some((a) => a.optic === "Diffuser");
  const total = chiefOnly
    ? 0
    : sample(source, (p, d, i, j) => {
        const other: Assembly[] = [];
        let pass = 0;
        const loss = flight(surfaces, {
          ...initial,
          p,
          d,
          scatter: diffuse
            ? new V(i / 10, j / 10, 0).applyAxisAngle(axis, i * 7 + j * 3)
            : undefined,
          route: other,
          split: () =>
            pass < branch.length ? branch[pass++] === "R" : undefined,
        });
        const index = route.findIndex((a, i) => a !== other[i]);
        if (stop !== loss || route.length !== other.length || index >= 0) {
          deviation ??=
            index >= 0
              ? (other[index] ?? route[index])
              : (other[route.length] ?? other.at(-1));
          clipped++;
        }
      });
  return {
    ...beam,
    route,
    deviation,
    stop,
    light,
    clipped,
    total,
    exit,
    spot: p,
    size,
    branch,
    source,
  };
}

export function lightSources(items: Assembly[]) {
  return items
    .filter((a) => a.optic === "Source" || a.kit === "laser")
    .map((a) => (a.kit === "laser" ? trapLaser(a, items) : a));
}

export function traceBranches(
  source: Emitter,
  items: Assembly[],
  size: Table,
  chiefOnly = false,
  onHit?: (hit: SurfaceHit) => void,
): (Beam & { skip: number })[] {
  const pending = [{ choices: "", skip: 0 }];
  const fork = (choices: string, skip: number) =>
    pending.push({ choices, skip });
  const beams = [];
  for (const { choices, skip } of pending) {
    const pump = traceFree(
      source,
      items,
      size,
      chiefOnly,
      choices,
      fork,
      onHit,
      skip,
    );
    beams.push({ ...pump, skip });
    if (pump.stop === "SPDC" && !source.pair)
      for (const partner of pairSources(pump))
        beams.push(...traceBranches(partner, items, size, true));
  }
  return beams;
}

export const laserSelected = (items: Assembly[]) =>
  !items.some((a) => a.optic === "Flip" && !a.flipOut);

export const retinalBeam = (paths: Beam[]) =>
  paths.find(
    (b) =>
      (b.source.optic === "Probe" || b.source.optic === "FsLaser") &&
      b.stop === "Retinal phantom" &&
      throughput(b) > 1e-9,
  );

// One single-mode circuit. The flip mirror interlocks the two sources.
// Launch from the two fiber ends and trace the collected field back from the pupil.
export function adaptivePaths(items: Assembly[], size: Table) {
  const part = (id: Optic) => items.find((a) => a.optic === id);
  const laser = laserSelected(items);
  const source = part(laser ? "FsLaser" : "SLD");
  const paths: (Beam & { skip: number })[] = [];
  if (!source || (!laser && !part("Coupler"))) return paths;
  const light = lightFor(source);
  if (!output(light)) return paths;
  const sample = laser ? source : part("Probe");
  const ref = part("Reference");
  const launch = (a: Assembly) =>
    traceBranches(
      laser
        ? a
        : {
            ...a,
            rotationRad: a.rotationRad - Math.PI / 2,
            light: { ...light, powerMw: light.powerMw / 2 },
          },
      items,
      size,
      true,
    );
  if (!laser && ref) paths.push(...launch(ref));
  if (!sample) return paths;
  const outgoing = launch(sample);
  paths.push(...outgoing);
  const beam = retinalBeam(outgoing);
  if (beam) {
    const { point: p, radius } = beam.spots.at(-1)!;
    const eye: Emitter = {
      ...beam.route.at(-1)!,
      relativePower: true,
      // OCT collects the coherent echo. The wavefront sensor collects diffuse light.
      polarization: laser ? null : (reflected(beam.polarization) ?? null),
      ...emitAt(p, beam.exit.clone().negate(), {
        ...beam.light,
        diameterMm: 2 * radius,
      }),
    };
    paths.push(...traceBranches(eye, items, size, true));
  }
  return paths;
}

// In air, the ratio of object and image cone slopes gives the transverse scale.
const imageScale = (na: number, beam: Path) =>
  na / Math.sqrt(beam.wave.slopeSquared);

// The sample lens appears again on the return path, before the dichroic.
export function tubeLens(route: Assembly[]) {
  const splitter = route.findIndex((a) => a.optic === "Dichroic");
  if (splitter >= 0) return route.find((a, i) => i > splitter && isLens(a));
}

// The last lens on the sample arm also collects the fluorescence.
export function focusingOptic(route: Assembly[]) {
  const splitter = route.findIndex((a) => a.optic === "Dichroic");
  if (splitter < 0) return;
  for (let i = route.length - 1; i > splitter; i--) {
    const a = route[i];
    if (isObjective(a.optic)) return a;
    if (isLens(a)) return focalLength(a) > 0 ? a : undefined;
  }
}

// NA in air is sin of the marginal ray angle. For glass, both surfaces
// must clear the mount, so trace the limiting ray at the emission wavelength.
function collectionNa(lens: Assembly, start: V, nm: number) {
  if (isObjective(lens.optic)) return objectives[lens.optic].na;
  const towardLens = center(lens).sub(start);
  const distance = towardLens.length();
  const radius = lensMount.clearRadiusMm;
  if (!lensData(lens)) return radius / Math.hypot(radius, distance);
  const index = glassIndex(nm);
  let low = 0,
    high = Math.PI / 2;
  const side = axis.clone().cross(towardLens).normalize();
  towardLens.normalize();
  for (let i = 0; i < 18; i++) {
    const angle = (low + high) / 2;
    const ray = towardLens
      .clone()
      .addScaledVector(side, Math.tan(angle))
      .normalize();
    if (throughLens(start.clone(), ray, lens, index)) low = angle;
    else high = angle;
  }
  return Math.sin(low);
}

function fluorescencePaths(beam: Beam, items: Assembly[], chlorophyll = false) {
  const lens = focusingOptic(beam.route);
  const slide = beam.route.at(-1);
  if (
    !lens ||
    !slide ||
    beam.stop !== "Fluorescent sample" ||
    !beamPower(beam) ||
    (chlorophyll && (!slide.chlorophyll || slide.specimen !== "mature"))
  )
    return [];
  const labelNm = slide.labelNm ?? defaultLabel;
  const wavelengthNm = chlorophyll ? chlorophyllNm : labels[labelNm].emissionNm;
  const nm = beam.light.wavelengthNm;
  if (nm >= wavelengthNm) return [];
  // Illustrative excitation envelopes, independent of the installed filters.
  const peak = (center: number, width: number) =>
    Math.exp(-0.5 * ((nm - center) / width) ** 2);
  const efficiency = chlorophyll
    ? peak(450, 45) + 0.8 * peak(660, 25)
    : peak(labelNm, 14);
  if (efficiency < 0.001) return [];
  // Keep the integration window and return beam inside the sample, even
  // when the waist is in air. The calibration slide emits in one plane.
  const end = beam.path.at(-1)!;
  const incoming = beam.exit;
  const direction = incoming.clone().negate();
  const extent = slide.specimen === "points" ? 0 : sampleRadiusUm / 1000;
  const focusMm = clamp(beam.wave.focus, -extent, extent);
  const start = end.clone().addScaledVector(incoming, focusMm);
  const na = collectionNa(lens, start, wavelengthNm);
  if (!na) return [];
  const { point, normal } = opticPlane(slide, incoming);
  const offset = point.sub(start).multiplyScalar(1000);
  // The field already accounts for power lost at the pupil. Limit the
  // Gaussian scan model to the cone the focusing optic can deliver.
  const overfilled = beam.wave.slopeSquared > na ** 2;
  const excitationRadius = overfilled
    ? (z: number) =>
        Math.hypot((nm * 1e-6) / (Math.PI * na), na * (z - beam.wave.focus))
    : beam.wave.radiusAt;
  // Isotropic emission into the accepted solid angle, relative to the 20× setup.
  // The target responds to peak irradiance. A volume slice integrates over
  // the illuminated area, canceling the inverse square of the spot radius.
  const cone = (na: number) => 1 - Math.sqrt(1 - na * na);
  const powerMw =
    beamPower(beam) *
    efficiency *
    (cone(na) / cone(objectives[defaultObjective].na)) *
    (slide.specimen === "points" ? (0.0005 / excitationRadius(0)) ** 2 : 1);
  if (!powerMw) return [];
  const emitter: Emitter = {
    ...slide,
    relativePower: true,
    polarization: null,
    collectionNa: na,
    ...emitAt(start, direction, {
      powerMw,
      wavelengthNm,
      diameterMm: (2 * wavelengthNm * 1e-6) / (Math.PI * na),
    }),
  };
  return traceBranches(
    emitter,
    items.filter((a) => a !== slide),
    beam.size,
    beam.total === 0,
  ).map((emission) => ({
    ...emission,
    na,
    magnification: emission.pinhole?.magnification ?? imageScale(na, emission),
    focusMm,
    focusShiftUm: focusShift(beam, slide),
    excitationRadius,
    overfilled,
    chlorophyll,
    sample: {
      ...slide,
      focusUm: offset.dot(normal),
      stageYUm: offset.dot(axis.clone().cross(normal)),
      stageZUm: offset.z,
    },
  }));
}

export function fluorescence(
  beam: Beam,
  items: Assembly[],
  chlorophyll = false,
) {
  return fluorescencePaths(beam, items, chlorophyll).at(0);
}

export function emissions(beam: Beam, items: Assembly[]) {
  return [
    ...fluorescencePaths(beam, items),
    ...fluorescencePaths(beam, items, true),
  ];
}

function focusShift(beam: Beam, slide: Assembly) {
  return 1000 * beam.wave.focus * beam.exit.dot(facing(slide));
}

// Move only the two axial controls, and only within their actual travel.
export function refocus(
  { source, branch }: Pick<Beam, "source" | "branch">,
  items: Assembly[],
  size: Table,
) {
  const trace = (parts: Assembly[]) =>
    traceFree(source, parts, size, true, branch);
  const beam = trace(items);
  const slide = beam.route.at(-1);
  if (
    !slide ||
    beam.stop !== "Fluorescent sample" ||
    !focusingOptic(beam.route)
  )
    return items;
  const focusUm = Number(
    ((slide.focusUm ?? 0) + focusShift(beam, slide)).toFixed(2),
  );
  if (Math.abs(focusUm) > xyzStage.limitUm) return items;
  const next = items.map((a) => (a === slide ? { ...a, focusUm } : a));
  // The target slide emits at the slide itself, so retrace after moving it.
  for (const path of emissions(trace(next), next)) {
    if (path.pinhole?.axialUm === undefined) continue;
    const { part, axialUm } = path.pinhole;
    const index = next.indexOf(part);
    if (index >= 0) next[index] = { ...part, axialUm };
  }
  return next;
}

// Trace once before placement, so an edge-on preview cannot hide the beam.
export function lensAlignment(items: Assembly[], size: Table) {
  const paths = lightSources(items)
    .flatMap((a) => traceBranches(a, items, size, true))
    .concat(adaptivePaths(items, size))
    .flatMap((beam) => [beam, ...emissions(beam, items)]);
  const lines = paths.flatMap(({ path, sections, light }) =>
    sections.flatMap((s, i) =>
      s.endMm === sections[i - 1]?.endMm
        ? []
        : [{ line: new Line3(path[i], path[i + 1]), light }],
    ),
  );
  return (a: Assembly) => {
    const c = center(a),
      q = new V();
    let best = lensMount.clearRadiusMm,
      rotationRad = a.rotationRad;
    for (const { line, light } of lines) {
      const separation = line.closestPointToPoint(c, true, q).distanceTo(c);
      const gap = Math.abs(separation - receiverFor(a).spacingMm / 2);
      if (gap >= best - 1e-6) continue;
      const d = line.delta(q);
      best = gap;
      rotationRad = Math.atan2(d.x, -d.y);
      if (
        a.role === "Sample" ||
        isDetector(a) ||
        opticType(a.optic) === "Mirror" ||
        a.optic === "Roof" ||
        a.optic === "DM" ||
        a.optic === "DelayMirror" ||
        a.optic === "Galvo"
      )
        rotationRad += Math.PI;
      if (a.optic === "Dichroic" || a.optic === "PBS")
        rotationRad -= Math.PI / 4;
      if (a.optic === "Channel") rotationRad += Math.PI / 4;
      if (a.optic === "Knife") rotationRad += Math.PI / 2;
      if (a.optic === "Galvo") rotationRad += Math.PI / 4;
      if (a.optic === "Grating")
        rotationRad += gratingAngle(
          light.wavelengthNm,
          a.grooves ?? spectralDefaults.grooves,
        );
      if (rotationRad > Math.PI) rotationRad -= 2 * Math.PI;
      if (rotationRad < -Math.PI) rotationRad += 2 * Math.PI;
      if (
        isLens(a) &&
        !lensData(a)?.plano &&
        Math.abs(rotationRad) > Math.PI / 2
      )
        rotationRad -= Math.sign(rotationRad) * Math.PI;
    }
    if (a.optic === "Slide") {
      const angle = rotationRad - Math.PI / 2;
      return {
        ...a,
        rotationRad,
        baseRotationRad: wrapAngle(angle),
      };
    }
    return { ...a, rotationRad };
  };
}

function fieldProfile({
  wave,
  vertical,
  line,
  transverse,
  spot,
  exit,
  right,
  up,
  opticalLength,
}: Beam) {
  const { radius, curvature, gouy } = wave;
  const height = line ? vertical : wave;
  transverse.advance(gouy, height.gouy);
  return {
    height: height.radius,
    verticalCurvature: height.curvature,
    spot: xyz(spot),
    exit: xyz(exit),
    right: xyz(right),
    up: xyz(up),
    opticalLength,
    radius,
    curvature,
    samples: transverse.samples,
  };
}
function detectorField(
  {
    spot,
    exit: direction,
    right,
    up,
    opticalLength,
    radius,
    height,
    curvature,
    verticalCurvature,
    samples,
  }: ReturnType<typeof fieldProfile>,
  horizontal: V,
) {
  const delta = new V();
  const exit = new V().copy(direction);
  const slope = exit.dot(horizontal);
  const scale = Math.sqrt(radius * height);
  const h = curvature * horizontal.dot(right),
    v = verticalCurvature * horizontal.dot(up);
  return function field(p: V) {
    delta.copy(p).sub(spot);
    const axial = delta.dot(exit);
    delta.addScaledVector(exit, -axial);
    const x = delta.dot(right),
      z = delta.dot(up);
    const path =
      opticalLength +
      axial +
      (curvature * x * x + verticalCurvature * z * z) / 2;
    const { re, im } = amplitudeAt(samples, x / radius, z / height);
    const dx = slope + h * x + v * z;
    const dz = exit.z + curvature * x * right.z + verticalCurvature * z * up.z;
    return { re: re / scale, im: im / scale, path, dx, dz };
  };
}

export type Beam = ReturnType<typeof traceFree>;

export function incident(
  detector: Assembly,
  beams: Beam[],
  source?: Assembly,
  port?: DetectorPort,
) {
  const hits = beams.filter(
    (b) =>
      b.receiver === detector &&
      b.port === port &&
      (!source || b.source === source),
  );
  hits.sort((a, b) => beamPower(b) - beamPower(a));
  source ??= hits[0]?.source;
  const light = source ? lightFor(source) : defaults;
  const horizontal = new V(1, 0, 0).applyAxisAngle(axis, detector.rotationRad);
  const arms = hits.filter((b) => b.source === source);
  // Keep the sample first for signed OCT delay.
  const primary = arms
    .slice(0, 2)
    .sort(
      (a, b) =>
        Number(!!b.octSample) - Number(!!a.octSample) ||
        b.branch.localeCompare(a.branch),
    );
  if (detector.role === "Screen")
    primary.push(...arms.slice(2), ...hits.filter((b) => b.source !== source));
  const paths = primary.map((beam) => {
    const profile = fieldProfile(beam);
    return {
      ...beam,
      ...(detector.analyzerDeg !== undefined &&
        project(beam, detector.analyzerDeg)),
      profile,
      gouy:
        (beam.line
          ? (beam.wave.gouy + beam.vertical.gouy) / 2
          : beam.wave.gouy) - (beam.octSample ? Math.PI : 0),
      field: detectorField(profile, horizontal),
    };
  });
  const a = paths[0],
    b = paths[1]?.source === a?.source ? paths[1] : undefined;
  const pairs = [];
  for (const [j, v] of paths.entries())
    for (let i = 0; i < j; i++) {
      const u = paths[i];
      if (u.source !== v.source) continue;
      const overlap = polarizationOverlap(u, v);
      const shared = u.passband
        ? intersectBand(u.passband, v.passband)
        : v.passband;
      // Swept receivers resolve their own spectrum at each time sample.
      if (shared && (!u.light.sweepNm || detector.role === "Screen")) {
        const denom = Math.sqrt(
          fractionIn(u.light, u.passband) * fractionIn(u.light, v.passband),
        );
        overlap.magnitude *= denom ? fractionIn(u.light, shared) / denom : 0;
      }
      pairs.push({ i, j, overlap, shared });
    }
  return {
    a,
    b,
    paths,
    pairs,
    count: hits.length,
    overlap: pairs[0]?.overlap ?? polarizationOverlap(),
    detector,
    light,
    screen: diskCenter(detector, port),
    horizontal,
  };
}

// A single readout uses the same physical paths as the interactive table.
export function trace(
  items: Assembly[],
  size: Table = defaultTable,
  detector = items.find((a) => a.role === "Screen"),
  chiefOnly = false,
) {
  if (!detector) return;
  return incident(
    detector,
    lightSources(items).flatMap((a) =>
      traceBranches(a, items, size, chiefOnly),
    ),
  );
}

export const fullDetector = { spanMm: screenWidthMm, xMm: 0, zMm: 0 };

export type Fields = ReturnType<typeof incident>;
// Keep just the field samples and geometry needed to resample a screen at any zoom.
export function screenData({ paths, pairs, screen, horizontal }: Fields) {
  return {
    pairs,
    screen: xyz(screen),
    horizontal: xyz(horizontal),
    lights: [...new Map(paths.map((p) => [p.source, p.light])).values()],
    paths: paths.map((p) => ({
      profile: p.profile,
      weight: p.weight,
      gouy: p.gouy,
      length: p.length,
      opticalLength: p.opticalLength,
      clipped: p.clipped,
      total: p.total,
      light: p.light,
    })),
  };
}
export type ScreenData = ReturnType<typeof screenData>;
const dark = { re: 0, im: 0, path: 0, dx: 0, dz: 0 };
export function pattern(
  result: Omit<ScreenData, "lights">,
  pixels: Uint8ClampedArray,
  size: number,
  { spanMm, xMm, zMm } = fullDetector,
) {
  const { paths, screen } = result;
  const horizontal = new V().copy(result.horizontal),
    p = new V();
  const radius = Math.min(
    ...paths.map((a) => (a.clipped < a.total ? a.profile.radius : Infinity)),
  );
  const exposure = Math.min(13, 0.22 * radius ** 2),
    pitch = spanMm / size;
  const arms = paths.map((a) => ({
    field: detectorField(a.profile, horizontal),
    value: dark,
    weight: a.weight * output(a.light),
    rgb: spectrum(a.light.wavelengthNm).rgb,
  }));
  const pairs = result.pairs.map(({ i, j, overlap, shared }) => {
    const a = paths[i],
      b = paths[j],
      light = a.light;
    return {
      i,
      j,
      light,
      wavelength: light.wavelengthNm * 1e-6,
      amplitude: fringeAmplitude(arms[i].weight, arms[j].weight, overlap),
      shift: b.gouy - a.gouy + overlap.phase,
      bins: spectralBins(light, shared),
    };
  });
  let total = 0;
  for (let j = 0, iPixel = 0; j < size; j++)
    for (let i = 0; i < size; i++, iPixel += 4) {
      p.copy(screen).addScaledVector(
        horizontal,
        xMm + ((i + 0.5) / size - 0.5) * spanMm,
      );
      p.z += zMm + (0.5 - (j + 0.5) / size) * spanMm;
      let signal = 0,
        red = 0,
        green = 0,
        blue = 0;
      for (const arm of arms) {
        const u = (arm.value = arm.field(p));
        const power = arm.weight * (u.re ** 2 + u.im ** 2);
        signal += power;
        red += power * arm.rgb[0];
        green += power * arm.rgb[1];
        blue += power * arm.rgb[2];
      }
      for (const { i, j, light, wavelength, amplitude, shift, bins } of pairs) {
        if (!amplitude) continue;
        const u = arms[i].value,
          v = arms[j].value,
          diff = u.path - v.path;
        const frequency =
          (Math.sqrt((u.dx - v.dx) ** 2 + (u.dz - v.dz) ** 2) * pitch) /
          wavelength;
        const t = clamp(2 - 4 * frequency, 0, 1);
        if (!t) continue;
        const contrast =
          t * t * (3 - 2 * t) * Math.exp(-0.5 * (Math.PI * frequency) ** 2);
        const re = u.re * v.re + u.im * v.im,
          im = u.im * v.re - u.re * v.im;
        const fringe = (phase: number) =>
          re * Math.cos(phase) - im * Math.sin(phase);
        let cross = 0;
        if (bins) {
          for (const bin of bins) {
            const x = bin.half * diff;
            cross +=
              bin.power *
              (x ? Math.sin(x) / x : 1) *
              fringe(bin.k * diff + shift);
          }
          if (light.sweepNm) cross *= visibility(light, diff);
        } else
          cross =
            visibility(light, diff) *
            fringe((2 * Math.PI * diff) / wavelength + shift);
        cross *= amplitude * contrast;
        signal += cross;
        const rgb = arms[i].rgb;
        red += cross * rgb[0];
        green += cross * rgb[1];
        blue += cross * rgb[2];
      }
      total += Math.max(0, signal);
      const scale =
        signal > 0 ? (1 - Math.exp(-4 * signal * exposure)) / signal : 0;
      pixels[iPixel] = 4 + scale * red;
      pixels[iPixel + 1] = 8 + scale * green;
      pixels[iPixel + 2] = 10 + scale * blue;
      pixels[iPixel + 3] = 255;
    }
  return (2 * total * pitch ** 2) / Math.PI;
}
