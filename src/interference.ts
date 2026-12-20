import { Vector3 as V } from "three";
import { table, type Assembly } from "./catalog.ts";
import {
  axis,
  launch,
  lightFor,
  output,
  envelope,
  spectrum,
  glassIndex,
  visibility,
  type Light,
} from "./source.ts";
import lenses from "./lenses.json" with { type: "json" };

const center = (a: Assembly) => new V(a.xMm, a.yMm, a.heightMm);
const facing = (a: Assembly) =>
  new V(0, -1, 0).applyAxisAngle(axis, a.rotationRad);
const lensData = (a: Assembly) => lenses[a.optic as keyof typeof lenses];

// Intersect both spherical surfaces and apply Snell's law in either direction.
export function throughLens(
  p: V,
  d: V,
  a: Assembly,
  index = glassIndex(532),
  entry?: V,
) {
  const { radiusMm: r, thicknessMm: t } = lensData(a);
  const normalAxis = facing(a);
  if (normalAxis.dot(d) < 0) normalAxis.negate();
  const vertex = center(a);
  for (const side of [1, -1]) {
    const c = vertex.clone().addScaledVector(normalAxis, side * (r - t / 2));
    const delta = c.clone().sub(p),
      b = delta.dot(d);
    const disc = b * b - delta.lengthSq() + r * r;
    if (disc < 0) return false;
    const distance = b - side * Math.sqrt(disc);
    if (distance <= 0) return false;
    p.addScaledVector(d, distance);
    if (side === 1) entry?.copy(p);
    const radial = p.clone().sub(vertex);
    if (
      radial.addScaledVector(normalAxis, -normalAxis.dot(radial)).length() >
      11.45
    )
      return false;
    const normal = p.clone().sub(c).normalize().multiplyScalar(side);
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

export function mirrorPlane(a: Assembly) {
  const normal = new V(0, -1, 0)
    .applyAxisAngle(new V(1, 0, 0), a.pitchRad ?? 0)
    .applyAxisAngle(axis, a.rotationRad + (a.yawRad ?? 0));
  return { point: center(a).addScaledVector(facing(a), 15.04), normal };
}

function beamPath(start: V, light: Light) {
  const wave = envelope(light),
    path = [start.clone()],
    radii = [wave.radius];
  const spots: { point: V; radius: number; normal: V }[] = [];
  let length = 0,
    opticalLength = 0,
    lensCount = 0;
  function add(p: V) {
    path.push(p.clone());
    radii.push(wave.radius);
  }
  function advance(p: V, normal?: V) {
    const last = path[path.length - 1],
      distance = last.distanceTo(p);
    length += distance;
    opticalLength += distance;
    const focus = wave.focus;
    if (focus > 0.001 && focus < distance - 0.001) {
      wave.travel(focus);
      add(last.clone().lerp(p, focus / distance));
      wave.travel(distance - focus);
    } else wave.travel(distance);
    add(p);
    if (normal)
      spots.push({
        point: p.clone(),
        radius: wave.radius,
        normal: normal.clone(),
      });
  }
  function lens(a: Assembly, entry: V, p: V, n: number) {
    advance(entry, facing(a));
    wave.lens(lensData(a).radiusMm, lensData(a).thicknessMm, n);
    length += entry.distanceTo(p);
    opticalLength += entry.distanceTo(p) * n;
    lensCount++;
    add(p);
  }
  return {
    path,
    radii,
    spots,
    wave,
    advance,
    lens,
    get length() {
      return length;
    },
    get opticalLength() {
      return opticalLength;
    },
    get lensCount() {
      return lensCount;
    },
  };
}

type Path = ReturnType<typeof beamPath>;
const intersection = (p: V, d: V, point: V, normal: V) =>
  (point.dot(normal) - p.dot(normal)) / d.dot(normal);

// Find the nearest additional optic or obstruction on a flight to the next plane.
function nearest(p: V, d: V, max: number, items: Assembly[], skip?: Assembly) {
  let distance = max,
    hit: Assembly | undefined,
    normal: V | undefined;
  let kind = "clear";
  if (d.z < 0 && -p.z / d.z < distance) {
    distance = -p.z / d.z;
    kind = "Table";
    normal = axis;
  }
  for (const a of items) {
    if (a === skip) continue;
    const u =
      ((a.xMm - p.x) * d.x + (a.yMm - p.y) * d.y) / (d.x * d.x + d.y * d.y);
    const h = p.z + u * d.z,
      r = Math.hypot(p.x + u * d.x - a.xMm, p.y + u * d.y - a.yMm);
    if (a.optic && a.optic !== "Source") {
      const lens = !!lensData(a);
      const plane = lens
        ? { point: center(a), normal: facing(a) }
        : mirrorPlane(a);
      const t = intersection(p, d, plane.point, plane.normal);
      if (t > 0.001 && t < distance) {
        const radial = p.clone().addScaledVector(d, t).distanceTo(plane.point);
        if (radial < (lens ? 15.25 : 22)) {
          kind = lens
            ? radial <= 11.45
              ? "lens"
              : "Lens mount"
            : radial <= 12 && d.dot(plane.normal) < 0
              ? "mirror"
              : "Mirror mount";
          distance = t;
          hit = a;
          normal = plane.normal;
          continue;
        }
      }
    }
    if (u <= 0.001 || u >= distance) continue;
    if (a.optic && r < 15 && Math.abs(h - a.heightMm) < 15) {
      kind = a.optic === "Source" ? "Source housing" : "Housing";
    } else if (r < 12.5 && h < a.heightMm - (a.optic ? 12 : 0)) {
      kind = "Post in path";
    } else continue;
    distance = u;
    hit = a;
    normal = undefined;
  }
  return { kind, hit, normal, distance };
}

type Flight = {
  beam?: Path;
  target?: { point: V; normal: V };
  route?: Assembly[];
  source?: Assembly;
};
function flight(
  p: V,
  d: V,
  items: Assembly[],
  n: number,
  { beam, target, route, source }: Flight,
) {
  let previous = source;
  for (let bounce = 0; bounce < 24; bounce++) {
    const limit = target
      ? intersection(p, d, target.point, target.normal)
      : Infinity;
    const edge = (x: number, v: number, max: number) =>
      v === 0 ? Infinity : ((v > 0 ? max : 0) - x) / v;
    const boundary = Math.min(
      edge(p.x, d.x, table.width),
      edge(p.y, d.y, table.depth),
      1500,
    );
    const missed = !(limit > 0.001 && limit <= boundary);
    const { hit, kind, distance, normal } = nearest(
      p,
      d,
      missed ? boundary : limit,
      items,
      previous,
    );
    previous = hit;
    if (hit) route?.push(hit);
    if (kind === "lens") {
      const entry = new V();
      if (!throughLens(p, d, hit!, n, entry)) {
        beam?.advance(p);
        return "Lens mount";
      }
      beam?.lens(hit!, entry, p, n);
      continue;
    }
    p.addScaledVector(d, distance);
    beam?.advance(
      p,
      normal ?? (kind === "clear" && !missed ? target?.normal : undefined),
    );
    if (kind === "mirror" && !target) {
      d.reflect(normal!);
      continue;
    }
    if (kind !== "clear") return kind === "mirror" ? "Added mirror" : kind;
    return missed && target ? "Missed path" : "";
  }
  return "Bounce limit";
}

function sample(source: Assembly, walk: (p: V, d: V) => void) {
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
        .addScaledVector(offset, light.divergenceMrad / 1000)
        .normalize();
      walk(p, d);
      total++;
    }
  return total;
}

export function traceFree(source: Assembly, items: Assembly[]) {
  const p = center(source),
    light = lightFor(source),
    beam = beamPath(p, light);
  const n = glassIndex(light.wavelengthNm),
    route: Assembly[] = [];
  // Skip the emitting aperture only on departure. A return can hit its housing.
  const stop = flight(p, launch(source).direction, items, n, {
    beam,
    route,
    source,
  });
  let clipped = 0;
  const total = sample(source, (p, d) => {
    const other: Assembly[] = [];
    const loss = flight(p, d, items, n, { route: other, source });
    if (
      stop !== loss ||
      route.length !== other.length ||
      route.some((a, i) => a !== other[i])
    )
      clipped++;
  });
  return { ...beam, stop, light, clipped, total };
}

// Follow the two contributions reaching the detector port of an ideal 50/50 splitter.
export function trace(assemblies: Assembly[]) {
  const station = (role: Assembly["role"]) =>
    assemblies.find((a) => a.role === role)!;
  const source = station("Source"),
    light = lightFor(source),
    start = center(source);
  const { direction } = launch(source);
  const detector = station("Screen"),
    screen = center(detector);
  const horizontal = new V(1, 0, 0).applyAxisAngle(axis, detector.rotationRad);
  const end = { point: screen, normal: facing(detector).negate() };
  const cube = station("Beam splitter");
  const splitter = {
    point: center(cube),
    normal: new V(1, -1, 0).normalize().applyAxisAngle(axis, cube.rotationRad),
  };
  const items = assemblies.filter((a) => !a.role);
  const n = glassIndex(light.wavelengthNm);
  function arm(id: "A" | "B") {
    const mirror = mirrorPlane(station(id));
    const surfaces = [
      { ...splitter, reflect: id === "B", name: "Beam splitter" },
      { ...mirror, reflect: true, name: "Mirror " + id },
      { ...splitter, reflect: id === "A", name: "Return at splitter" },
    ];
    const reverse = surfaces.slice().reverse();
    let splitIndex = 0;
    function walk(p: V, d: V, back = false, beam?: Path) {
      for (const s of back ? reverse : surfaces) {
        const fail = flight(p, d, items, n, { beam, target: s });
        if (fail) return fail;
        if (s.point === mirror.point && d.dot(s.normal) >= 0) return s.name;
        const radius =
          s.point === mirror.point
            ? p.distanceTo(s.point)
            : Math.hypot(
                (p.x - s.point.x) * s.normal.y - (p.y - s.point.y) * s.normal.x,
                p.z - s.point.z,
              );
        if (radius > (s.point === mirror.point ? 12 : 11.45)) return s.name;
        if (beam && s === surfaces[0]) splitIndex = beam.path.length - 1;
        if (s.reflect) d.reflect(s.normal);
      }
      if (back)
        return flight(p, d, items, n, {
          target: { point: start, normal: direction },
        });
      const fail = flight(p, d, items, n, { beam, target: end });
      if (fail) return fail;
      if (
        d.dot(end.normal) >= 0 ||
        Math.max(
          Math.abs(p.clone().sub(screen).dot(horizontal)),
          Math.abs(p.z - screen.z),
        ) > 12.7
      )
        return "Screen";
      return "";
    }
    const beam = beamPath(start, light),
      exit = direction.clone(),
      spot = start.clone();
    const centerLoss = walk(spot, exit, false, beam);
    const losses = new Set<string>(),
      hits: V[] = [];
    let lost = 0;
    const total = sample(source, (p, d) => {
      const loss = walk(p, d);
      if (loss) {
        lost++;
        losses.add(loss);
      } else hits.push(p);
    });
    const { radius, curvature, gouy } = beam.wave;
    const delta = new V();
    function field(p: V) {
      delta.copy(p).sub(spot);
      const axial = delta.dot(exit);
      delta.addScaledVector(exit, -axial);
      const r2 = delta.lengthSq();
      const path = beam.opticalLength + axial + (curvature * r2) / 2;
      const rho2 = r2 / (radius * radius);
      let amplitude = 0;
      if (lost < total && !centerLoss && rho2 <= (light.gaussian ? 5 : 1)) {
        const blocked =
          lost &&
          walk(
            p.clone(),
            delta.clone().multiplyScalar(-curvature).sub(exit).normalize(),
            true,
          );
        if (!blocked)
          amplitude = (light.gaussian ? Math.exp(-rho2) : 1) / radius;
      }
      const dx = exit.dot(horizontal) + curvature * delta.dot(horizontal);
      const dz = exit.z + curvature * delta.z;
      return { amplitude, path, dx, dz };
    }
    return {
      ...beam,
      splitIndex,
      centerLoss,
      spot,
      exit,
      lost,
      total,
      losses: [...losses],
      hits,
      gouy,
      field,
    };
  }
  const a = arm("A"),
    b = arm("B");
  const analyzer = detector.analyzerDeg;
  const transmission =
    analyzer === undefined
      ? 1
      : Math.cos(((analyzer - light.polarizationDeg) * Math.PI) / 180) ** 2;
  const rayHits =
    a.lensCount > 1 ||
    b.lensCount > 1 ||
    [a, b].some((arm) => arm.centerLoss && arm.lost < arm.total);
  return { a, b, light, screen, horizontal, transmission, rayHits };
}

export function pattern(
  result: ReturnType<typeof trace>,
  pixels: Uint8ClampedArray,
  size: number,
) {
  const { a, b, screen, light, horizontal, transmission } = result;
  const p = new V(),
    { rgb } = spectrum(light.wavelengthNm);
  const power = output(light) * transmission;
  const k = (2 * Math.PI * 1e6) / light.wavelengthNm;
  for (let j = 0, iPixel = 0; j < size; j++)
    for (let i = 0; i < size; i++, iPixel += 4) {
      p.copy(screen).addScaledVector(
        horizontal,
        ((i + 0.5) / size - 0.5) * 25.4,
      );
      p.z += (0.5 - (j + 0.5) / size) * 25.4;
      const u = a.field(p),
        v = b.field(p),
        diff = u.path - v.path;
      const phase = k * diff - a.gouy + b.gouy;
      // Average fine fringes over a finite detector pixel to suppress aliasing.
      const gradient2 = (u.dx - v.dx) ** 2 + (u.dz - v.dz) ** 2;
      const contrast = Math.exp(
        -0.5 * gradient2 * ((0.5 * 25.4 * k) / size) ** 2,
      );
      const cross =
        2 *
        u.amplitude *
        v.amplitude *
        visibility(light, diff) *
        contrast *
        Math.cos(phase);
      const signal = Math.max(0, u.amplitude ** 2 + v.amplitude ** 2 + cross);
      // Fixed display exposure, soft highlight compression.
      const intensity = 1 - Math.exp(-power * signal * 13);
      pixels[iPixel] = 4 + intensity * rgb[0];
      pixels[iPixel + 1] = 8 + intensity * rgb[1];
      pixels[iPixel + 2] = 10 + intensity * rgb[2];
      pixels[iPixel + 3] = 255;
    }
}
