import { Box3, Ray, Vector3 as V } from "three";
import type { Assembly } from "./catalog.ts";
import { axis } from "./source.ts";

type Node = {
  bounds: Box3;
  faces: number[] | [Node, Node];
};

// A mesh's vertices stay in part coordinates through placement and rotation.
// Split triangle offsets, never the saved vertex array.
const meshes = new WeakMap<number[], Node>();
function indexMesh(vertices: number[]) {
  const point = new V();
  function split(faces: number[]): Node {
    const bounds = new Box3();
    for (const i of faces)
      for (let j = i; j < i + 9; j += 3)
        bounds.expandByPoint(point.fromArray(vertices, j));
    if (faces.length <= 12) return { bounds, faces };
    const { x, y, z } = bounds.getSize(point);
    const k = x >= y && x >= z ? 0 : y >= z ? 1 : 2;
    const center = (i: number) =>
      vertices[i + k] + vertices[i + k + 3] + vertices[i + k + 6];
    faces.sort((a, b) => center(a) - center(b));
    const mid = faces.length >> 1;
    return {
      bounds,
      faces: [split(faces.slice(0, mid)), split(faces.slice(mid))],
    };
  }
  const tree = split(
    Array.from({ length: vertices.length / 9 }, (_, i) => 9 * i),
  );
  meshes.set(vertices, tree);
  return tree;
}

export function mechanicalHit(a: Assembly, p: V, d: V, limit: number) {
  const { width, depth, vertices } = a.custom!;
  const angle = -(a.baseRotationRad ?? 0);
  const ray = new Ray(
    p
      .clone()
      .sub(new V(a.xMm, a.yMm, 0))
      .applyAxisAngle(axis, angle),
    d.clone().applyAxisAngle(axis, angle),
  );
  const point = new V();
  const bounds = new Box3(
    new V(-width / 2, -depth / 2, 0),
    new V(width / 2, depth / 2, a.heightMm),
  );
  if (!ray.intersectBox(bounds, point)) return Infinity;
  const entry = point.distanceTo(ray.origin);
  if (!vertices) return entry;
  if (entry >= limit && !bounds.containsPoint(ray.origin)) return Infinity;
  const u = new V(),
    v = new V(),
    w = new V();
  let distance = limit;
  function visit(node: Node) {
    if (!ray.intersectsBox(node.bounds)) return;
    for (const face of node.faces) {
      if (typeof face !== "number") visit(face);
      else if (
        ray.intersectTriangle(
          u.fromArray(vertices!, face),
          v.fromArray(vertices!, face + 3),
          w.fromArray(vertices!, face + 6),
          false,
          point,
        )
      )
        distance = Math.min(distance, point.distanceTo(ray.origin));
    }
  }
  visit(meshes.get(vertices) ?? indexMesh(vertices));
  return distance;
}
