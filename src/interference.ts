import { Vector3 as V } from "three";
import type { Assembly } from "./catalog";
import lenses from "./lenses.json" with { type: "json" };

const zAxis = new V(0, 0, 1);
const splitNormal = new V(1, -1, 0).normalize();
const screenNormal = new V(0, 1, 0);
const center = (a: Assembly) => new V(a.xMm, a.yMm, a.heightMm);
const wavelengthMm = 0.000532;

// Spherical N-BK7 singlets in air. The two faces have equal and opposite radii.
export function throughLens(p: V, d: V, a: Assembly) {
  const { radiusMm: r, thicknessMm: t } =
    lenses[a.optic as keyof typeof lenses];
  const axis = new V(0, -1, 0).applyAxisAngle(zAxis, a.rotationRad);
  if (axis.dot(d) < 0) axis.negate();
  const vertex = center(a);
  for (const side of [1, -1]) {
    const c = vertex.clone().addScaledVector(axis, side * (r - t / 2));
    const delta = c.clone().sub(p),
      b = delta.dot(d);
    const disc = b * b - delta.lengthSq() + r * r;
    if (disc < 0) return false;
    const distance = b - side * Math.sqrt(disc);
    if (distance <= 0) return false;
    p.addScaledVector(d, distance);
    const radial = p.clone().sub(vertex);
    if (radial.addScaledVector(axis, -axis.dot(radial)).length() > 11.45)
      return false;
    const normal = p.clone().sub(c).normalize().multiplyScalar(side);
    const ratio = side === 1 ? 1 / 1.51947 : 1.51947;
    const cos = -d.dot(normal),
      k = 1 - ratio * ratio * (1 - cos * cos);
    if (k < 0) return false;
    d.multiplyScalar(ratio)
      .addScaledVector(normal, ratio * cos - Math.sqrt(k))
      .normalize();
  }
  return true;
}

export function mirrorPlane(a: Assembly) {
  const outward = new V(0, -1, 0).applyAxisAngle(zAxis, a.rotationRad);
  const normal = new V(0, -1, 0)
    .applyAxisAngle(new V(1, 0, 0), a.pitchRad ?? 0)
    .applyAxisAngle(zAxis, a.rotationRad + (a.yawRad ?? 0));
  return { point: center(a).addScaledVector(outward, 15.04), normal };
}

// Follow the detector port of each arm. The other port goes back to the source.
export function trace(assemblies: Assembly[]) {
  const station = (role: Assembly["role"]) =>
    assemblies.find((a) => a.role === role)!;
  const source = station("Source");
  const start = center(source),
    screen = center(station("Screen")),
    cube = center(station("Beam splitter"));
  const slope = (source.divergenceMrad ?? 16) * 0.001;
  const obstacles = assemblies.filter((a) => !a.role);
  let refracted = false;
  const splitter = { point: cube, normal: splitNormal };
  function arm(id: "A" | "B") {
    const mirror = mirrorPlane(station(id));
    const surfaces = [
      { ...splitter, reflect: id === "B", name: "Beam splitter" },
      { ...mirror, reflect: true, name: "Mirror " + id },
      { ...splitter, reflect: id === "A", name: "Return at splitter" },
    ];
    const reverse = surfaces.slice().reverse();
    const image = start.clone();
    for (const s of surfaces)
      if (s.reflect)
        image.addScaledVector(
          s.normal,
          2 * (s.point.dot(s.normal) - image.dot(s.normal)),
        );

    const hits: V[] = [];
    function walk(origin: V, direction: V, back = false, path?: V[]) {
      const p = origin.clone();
      function step(point: V, n: V, visited?: Set<Assembly>): string {
        const t = (point.dot(n) - p.dot(n)) / direction.dot(n);
        if (!(t > 0 && Number.isFinite(t))) return "Missed path";
        let nearest = t;
        let lens: Assembly | undefined;
        let blocked = "";
        for (const a of obstacles) {
          if (visited?.has(a)) continue;
          const u =
            ((a.xMm - p.x) * direction.x + (a.yMm - p.y) * direction.y) /
            (1 - direction.z ** 2);
          if (u <= 0 || u >= nearest) continue;
          const height = p.z + u * direction.z;
          const distance = Math.hypot(
            p.x + u * direction.x - a.xMm,
            p.y + u * direction.y - a.yMm,
          );
          if (
            a.optic &&
            a.optic in lenses &&
            Math.hypot(distance, height - a.heightMm) < 15.25
          ) {
            lens = a;
            nearest = u;
            continue;
          }
          if (
            (distance < 12.5 && height < a.heightMm) ||
            (a.optic &&
              !(a.optic in lenses) &&
              distance < 22 &&
              Math.abs(height - a.heightMm) < 23)
          ) {
            nearest = u;
            lens = undefined;
            blocked = a.optic ? "Added optic in path" : "Post in path";
          }
        }
        if (lens) {
          refracted = true;
          if (!throughLens(p, direction, lens)) return "Lens mount";
          path?.push(p.clone());
          return step(point, n, (visited ?? new Set()).add(lens));
        }
        if (blocked) {
          path?.push(p.clone().addScaledVector(direction, nearest));
          return blocked;
        }
        p.addScaledVector(direction, t);
        path?.push(p.clone());
        if (p.z <= 0) return "Table";
        return "";
      }
      for (const surface of back ? reverse : surfaces) {
        const fail = step(surface.point, surface.normal);
        if (fail) return fail;
        if (
          surface.point === mirror.point &&
          direction.dot(surface.normal) >= 0
        )
          return surface.name;
        const r =
          surface.point === cube
            ? Math.hypot((p.x - cube.x + p.y - cube.y) * 0.5, p.z - cube.z)
            : p.distanceTo(surface.point);
        if (r > (surface.point === cube ? 11.45 : 12)) return surface.name;
        if (surface.reflect) direction.reflect(surface.normal);
      }
      if (back) {
        if (
          direction.x >= 0 ||
          Math.hypot(direction.y, direction.z) > -direction.x * slope
        )
          return "Outside beam";
        return obstacles.length ? step(start, new V(1, 0, 0)) : "";
      }
      const fail = step(screen, screenNormal);
      if (fail) return fail;
      if (Math.max(Math.abs(p.x - screen.x), Math.abs(p.z - screen.z)) > 12.7)
        return "Screen";
      if (!path) hits.push(p);
      return "";
    }
    const path = [start];
    const centerLoss = walk(start, new V(1, 0, 0), false, path);
    const losses = new Set<string>();
    let total = 0,
      lost = 0;
    for (let i = -10; i <= 10; i++)
      for (let j = -10; j <= 10; j++) {
        if (i * i + j * j > 100) continue;
        const hit = walk(
          start,
          new V(1, (i * slope) / 10, (j * slope) / 10).normalize(),
        );
        total++;
        if (hit) {
          lost++;
          losses.add(hit);
        }
      }
    return {
      path,
      image,
      lost,
      total,
      losses: [...losses],
      centerLoss,
      hits,
      amplitude(p: V) {
        const direction = image.clone().sub(p).normalize();
        return walk(p, direction, true) ? 0 : 500 / p.distanceTo(image);
      },
    };
  }
  return { a: arm("A"), b: arm("B"), screen, refracted };
}

// Exact distance from each reflected point source supplies the spherical phase.
// Back-tracing masks each detector sample at both splitter passes and the mirror.
export function pattern(
  result: ReturnType<typeof trace>,
  pixels: Uint8ClampedArray,
  size: number,
) {
  const { a, b, screen } = result,
    p = new V();
  for (let j = 0, k = 0; j < size; j++)
    for (let i = 0; i < size; i++, k += 4) {
      p.copy(screen);
      p.x += ((i + 0.5) / size - 0.5) * 25.4;
      p.z += (0.5 - (j + 0.5) / size) * 25.4;
      const u = a.amplitude(p),
        v = b.amplitude(p);
      const phase =
        (2 * Math.PI * (p.distanceTo(a.image) - p.distanceTo(b.image))) /
        wavelengthMm;
      const intensity = Math.min(
        1,
        (u * u + v * v + 2 * u * v * Math.cos(phase)) * 0.38,
      );
      pixels[k] = 6 + intensity * 85;
      pixels[k + 1] = 20 + intensity * 235;
      pixels[k + 2] = 21 + intensity * 105;
      pixels[k + 3] = 255;
    }
}
