import * as T from "three";
import { scanAngle, slitWidth, pixelPitch } from "./spectral.ts";
import { Reflector } from "three/addons/objects/Reflector.js";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import {
  bases,
  isPlate,
  isolationTable,
  baseSlot,
  cageScrew,
  carriage,
  mountRotation,
  receiverFor,
  balancedReceiver,
  centeredMirror,
  dmRadiusMm,
  retinaDistanceMm,
  apertureFor,
  pinholeUm,
  plateRadiusMm,
  wheelRadiusMm,
  compensatorRadiusMm,
  dichroicHalfWidthMm,
  photonPort,
  pinholeMountRadiusMm,
  holderRadiusMm,
  sampleClearRadiusMm,
  delayMirror,
  spectralFrame,
  prism,
  sensor,
  slitHeightMm,
  shackSensor,
  ndThicknessMm,
  cubeWidthMm,
  diodeRadiusMm,
  screenWidthMm,
  sorghumTilt,
  lensData,
  lensMount,
  isDetectorHead,
  isMicroscopy,
  objectives,
  isObjective,
  xyzStage,
  focalLength,
  foldMirror,
  footprint,
  footprintOffset,
  galvo,
  adapter,
  mirrorMount,
  mirrorOffsetMm,
  micrometer,
  baseHeight,
  offset,
  opticType,
  table,
  washer,
  type Assembly,
} from "./catalog.ts";
import { lightFor, output, spectrum } from "./source.ts";
import { band } from "./channels.ts";
import { knobAngle, type Knob } from "./knobs.ts";
import {
  cagePlate,
  sampleStage,
  kit,
  ledLevel,
  plateMm,
  slideOffset,
  turningBlock,
  turningMirror,
  turningRotation,
} from "./kit.ts";

const turn = Math.PI * 2;

// Shared, mipmapped 16 mm tiles. The grain follows each part as it turns.
type Finish = "satin" | "blasted" | "turned";
const finishes = new Map<Finish, T.DataTexture>();
function grain(kind: Finish) {
  const cached = finishes.get(kind);
  if (cached) return cached;
  const n = kind === "blasted" ? 128 : 256,
    data = new Uint8Array(n * n * 4);
  let seed = 193;
  const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let y = 0; y < n; y++) {
    const line = kind === "turned" ? noise() * 38 : 0;
    for (let x = 0; x < n; x++) {
      const v = 204 + line + noise() * (kind === "turned" ? 42 : 100);
      data.set([v, v, v, 255], 4 * (y * n + x));
    }
  }
  const map = new T.DataTexture(data, n, n);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.setScalar(1 / 16);
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.anisotropy = 4;
  map.userData.shared = true;
  map.needsUpdate = true;
  finishes.set(kind, map);
  return map;
}

// Extrusions already use millimeters. Unwrap turned parts by distance
// along the profile, with a whole number of tiles around the circumference.
function unwrap(g: T.LatheGeometry) {
  const { points, segments } = g.parameters;
  const width =
    16 *
    Math.max(1, Math.round((turn * Math.max(...points.map((p) => p.x))) / 16));
  let v = 0;
  for (let j = 0; j < points.length; j++) {
    if (j) v += points[j].distanceTo(points[j - 1]);
    for (let i = 0; i <= segments; i++)
      g.attributes.uv.setXY(i * points.length + j, (width * i) / segments, v);
  }
}

function mesh(
  parent: T.Object3D,
  g: T.BufferGeometry,
  m: T.Material,
  x = 0,
  y = 0,
  z = 0,
) {
  if (
    g instanceof T.LatheGeometry &&
    m instanceof T.MeshStandardMaterial &&
    m.bumpMap &&
    !g.userData.unwrapped
  ) {
    unwrap(g);
    g.attributes.uv.needsUpdate = true;
    g.userData.unwrapped = true;
  }
  const obj = new T.Mesh(g, m);
  obj.position.set(x, y, z);
  obj.castShadow = obj.receiveShadow = true;
  parent.add(obj);
  return obj;
}

function finish(
  color: number,
  metalness: number,
  roughness: number,
  real: boolean,
  texture?: Finish,
) {
  if (!real) return new T.MeshLambertMaterial({ color });
  const material = new T.MeshStandardMaterial({ color, metalness, roughness });
  if (texture) {
    if (texture === "satin") material.envMapIntensity = 0.3;
    if (texture === "blasted") material.envMapIntensity = 0.36;
    material.map = material.roughnessMap = material.bumpMap = grain(texture);
    material.bumpScale = texture === "turned" ? 0.014 : 0.028;
  }
  return material;
}

// A single tile includes the tabletop, countersink and dark thread ridges.
export function makeTable(
  real: boolean,
  portable = false,
  items: Assembly[] = [],
) {
  const group = new T.Group();
  const positions: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  // Include a vertex on every diagonal so the square corners meet.
  const n = real ? 48 : 24,
    r = table.pitch / 2;
  const rings = [
    [r, 0, 1],
    [3.6, 0, 1],
    [3.48, -0.04, 1.6],
    [2.75, -0.8, 0.3],
    [2.7, -1, 0.06],
  ];
  if (real)
    for (let j = 1; j <= 4; j++)
      rings.push([2.6, -j - 0.23, 0.33], [2.82, -j - 0.58, 0.06]);
  rings.push([2.6, -7, 0.025], [0, -7, 0.025]);
  rings.forEach(([radius, z, shade], k) => {
    for (let i = 0; i < n; i++) {
      const x = Math.cos((turn * i) / n),
        y = Math.sin((turn * i) / n);
      const length = k === 0 ? r / Math.max(Math.abs(x), Math.abs(y)) : radius;
      positions.push(x * length, y * length, z);
      colors.push(shade, shade, shade);
      uv.push(
        0.5 + (x * length) / table.pitch,
        0.5 + (y * length) / table.pitch,
      );
      if (k) {
        const a = (k - 1) * n + i,
          b = (k - 1) * n + ((i + 1) % n);
        indices.push(a, b, a + n, b, b + n, a + n);
      }
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  const metal = portable
    ? finish(0x282b30, 0.46, 0.62, real)
    : finish(real ? 0x888b8e : 0x74797d, 0.81, 0.45, real);
  metal.vertexColors = true;
  if (real) {
    const data = new Uint8Array(512 * 512 * 4);
    let seed = 1;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let j = 0; j < 512; j++) {
      const line = rand() * 66;
      let streak = 0;
      for (let i = 0; i < 512; i++) {
        streak = streak * 0.97 + (rand() - 0.5) * 17;
        const v = T.MathUtils.clamp(138 + line + streak + rand() * 45, 50, 255);
        data.set([v, v, v, 255], (j * 512 + i) * 4);
      }
    }
    const grain = new T.DataTexture(data, 512, 512);
    grain.generateMipmaps = true;
    grain.minFilter = T.LinearMipmapLinearFilter;
    grain.magFilter = T.LinearFilter;
    grain.anisotropy = 8;
    grain.needsUpdate = true;
    metal.map = grain;
    if (metal instanceof T.MeshStandardMaterial) {
      metal.roughnessMap = grain;
      metal.roughness = 0.64;
      metal.envMapIntensity = 0.63;
    }
  }
  const tiles = new T.InstancedMesh(
    g,
    metal,
    (table.width * table.depth) / table.pitch ** 2,
  );
  let index = 0;
  for (let x = r; x < table.width; x += table.pitch)
    for (let y = r; y < table.depth; y += table.pitch)
      tiles.setMatrixAt(index++, new T.Matrix4().makeTranslation(x, y, 0));
  tiles.receiveShadow = true;
  group.add(tiles);
  const edge = finish(portable ? 0x202327 : 0x55595e, 0.7, 0.46, real);
  const { width, depth } = table;
  // The brushed surface also reflects the room. Keep hardware shadows
  // visible in that fill light without changing the table finish.
  if (real) {
    const shadow = mesh(
      group,
      new T.PlaneGeometry(width, depth),
      new T.ShadowMaterial({
        opacity: 0.17,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetUnits: -1,
      }),
      width / 2,
      depth / 2,
      0.04,
    );
    shadow.castShadow = false;
    shadow.raycast = () => {};
  }
  for (const x of [0, width])
    mesh(group, new T.BoxGeometry(0.15, depth, 8), edge, x, depth / 2, -4);
  for (const y of [0, depth])
    mesh(group, new T.BoxGeometry(width, 0.15, 8), edge, width / 2, y, -4);
  for (const [z, d, color] of [
    [-8.5, 1, 0x1d2126],
    [-11.5, 5, 0x484c50],
  ])
    mesh(
      group,
      new T.BoxGeometry(width, depth, d),
      finish(color, 0.65, 0.48, real),
      width / 2,
      depth / 2,
      z,
    );
  const screw = grubScrew(real);
  const screws = [screw, screw.clone(), screw.clone(), screw.clone()];
  scatterScrews(screws, items);
  group.add(...screws);
  return { root: group, screws, table, portable };
}

// Mounted beneath the existing tapped surface in first-person view only.
export function makeIsolationBase(real: boolean, portable: boolean) {
  const { width, depth } = table;
  const {
    x,
    y,
    skin,
    thickness,
    legHeight: h,
    radius: r,
  } = isolationTable(table);
  const group = new T.Group();
  const side = finish(0x191a1c, 0.19, 0.72, real, "blasted");
  const steel = finish(0x85878a, 0.72, 0.48, real);
  const panel = (inset: number, radius: number) =>
    rounded(
      -width / 2 + inset,
      -depth / 2 + inset,
      width - 2 * inset,
      depth - 2 * inset,
      radius,
    );
  // Wrap the existing thin edge without covering the bottoms of the tapped holes.
  const shell = panel(-0.55, 2.2);
  shell.holes.push(panel(4, 4));
  const top = portable ? 25 : 0;
  mesh(
    group,
    plate(shell, thickness - 2 * skin - top, 0.45),
    side,
    0,
    0,
    h + skin,
  );
  mesh(group, plate(panel(0.45, 3), skin, 0.45), steel, 0, 0, h);
  if (portable)
    mesh(
      group,
      plate(panel(0.45, 3), skin, 0.45),
      steel,
      0,
      0,
      h + thickness - skin - top,
    );

  // One turned shell per pneumatic isolator, including the foot, cap and load pad.
  const profile = [
    [0, 0],
    [r, 0],
    [r + 1, 1],
    [r + 1, 10],
    [r, 11],
    [r - 1, 11],
    [r - 1, 12],
    [r, 13],
    [r, h - 27],
    [r - 1, h - 26],
    [r - 1, h - 25],
    [r + 1, h - 25],
    [r + 2, h - 24],
    [r + 2, h - 15],
    [r + 1, h - 14],
    [r * 0.43, h - 14],
    [r * 0.4, h - 13],
    [r * 0.4, h],
    [0, h],
  ];
  const leg = new T.LatheGeometry(
    profile.map(([r, z]) => new T.Vector2(r, z)),
    real ? 96 : 48,
  ).rotateX(Math.PI / 2);
  const paint = finish(0x111215, 0.19, 0.64, real, "satin");
  for (const dx of [-x, x])
    for (const dy of [-y, y]) mesh(group, leg, paint, dx, dy);
  // Three leveling valves sense the underside. The fourth support shares air.
  if (real) {
    const valve = new T.Group();
    mesh(
      valve,
      plate(rounded(-1, -17, 18, 34, 2), 47, 0.5),
      paint,
      0,
      0,
      -61.5,
    );
    mesh(valve, new T.BoxGeometry(25, 7, 3), steel, 13, 0, -14);
    mesh(valve, turnedRing(3, 0, 13), steel, 22, 0, -13);
    const line = new T.CatmullRomCurve3([
      new T.Vector3(8, 0, -58),
      new T.Vector3(15, 0, -90),
      new T.Vector3(13, 0, -147),
      new T.Vector3(-3, 0, -150),
    ]);
    mesh(
      valve,
      new T.TubeGeometry(line, 24, 3, 8),
      finish(0x161719, 0, 0.68, real),
    );
    for (const [dx, dy] of [
      [-x, -y],
      [-x, y],
      [x, -y],
    ]) {
      const part = valve.clone();
      const direction = width >= depth ? Math.sign(dx) : Math.sign(dy);
      part.rotation.z =
        (width >= depth ? 0 : Math.PI / 2) + (direction < 0 ? Math.PI : 0);
      const s = Math.min(1, r / 120);
      part.scale.set(s, s, 1);
      part.position.set(dx, dy, h);
      part.translateX(r);
      group.add(part);
    }
  }
  group.traverse((part) => {
    part.layers.set(1);
    part.castShadow = part.receiveShadow = false;
  });
  return group;
}

// The corner screw always lands in the same bore. Draw the other holes
// without replacement, preferring clear space even on crowded tables.
export function scatterScrews(screws: T.Group[], items: Assembly[]) {
  const { width, depth, pitch } = table;
  const r = pitch / 2;
  const holes: T.Vector3[] = [];
  const occupied: T.Vector3[] = [];
  const bases = items
    .filter((a) => a.kit !== "handles")
    .map((a) => {
      const size = footprint(a),
        shift = footprintOffset(a);
      return { x: a.xMm + shift.x, y: a.yMm + shift.y, ...size };
    });
  const corner = new T.Vector3(width - 5 * r, 5 * r, 0);
  for (let x = r; x < width; x += pitch)
    for (let y = r; y < depth; y += pitch) {
      if (x === corner.x && y === corner.y) continue;
      const covered = bases.some(
        (b) =>
          Math.abs(x - b.x) <= b.width / 2 && Math.abs(y - b.y) <= b.depth / 2,
      );
      (covered ? occupied : holes).push(new T.Vector3(x, y, 0));
    }
  screws.forEach((screw, i) => {
    const pool = holes.length ? holes : occupied;
    const hole = i
      ? pool.splice(Math.floor(Math.random() * pool.length), 1)[0]
      : corner;
    screw.position.set(hole.x + 0.62, hole.y - 0.46, -1.77);
    screw.visible = true;
  });
}

// The tip rests on the bore floor with the socket leaning toward the rim.
function grubScrew(real: boolean) {
  const screw = new T.Group();
  screw.rotation.set(0.3, 0, 0.93, "ZXY");
  const steel = finish(0x696d71, 0.84, 0.39, real);
  const { diameterMm, pitchMm, lengthMm, hexMm } = cageScrew;
  const radius = diameterMm / 2,
    rimRadius = 1.5,
    socketDepth = 1.4,
    bevel = 0.08;
  const profile = [
    new T.Vector2(0, -lengthMm),
    new T.Vector2(rimRadius, -lengthMm),
  ];
  for (let z = -lengthMm + 0.4; z < 0; z += pitchMm) {
    profile.push(
      new T.Vector2(rimRadius + bevel, z - pitchMm / 2),
      new T.Vector2(radius, z - 0.04),
      new T.Vector2(radius, z + 0.04),
    );
  }
  profile.push(new T.Vector2(rimRadius + bevel, -bevel));
  const thread = new T.LatheGeometry(profile, real ? 48 : 24);
  // The bore shades the threads more deeply toward the tip.
  const colors = [];
  for (let i = 0; i < thread.attributes.position.count; i++) {
    const light = (1 + thread.attributes.position.getY(i) / lengthMm) ** 2;
    colors.push(light, light, light);
  }
  thread.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const shaded = steel.clone();
  shaded.vertexColors = true;
  mesh(
    screw,
    toCreasedNormals(thread, Math.PI / 6).rotateX(Math.PI / 2),
    shaded,
  );
  const rim = new T.Shape();
  rim.absarc(0, 0, rimRadius, 0, turn, false);
  // Extrusion bevels extend into the socket. Keep 2 mm between the flats.
  rim.holes.push(bore((hexMm + 2 * bevel) / Math.sqrt(3), 6));
  mesh(
    screw,
    plate(rim, socketDepth, bevel, real ? 24 : 12),
    steel,
    0,
    0,
    -socketDepth,
  );
  mesh(
    screw,
    new T.CircleGeometry(1.4, 6),
    finish(0x101215, 0.2, 0.7, real),
    0,
    0,
    -socketDepth,
  );
  return screw;
}

export function rounded(
  x: number,
  y: number,
  width: number,
  depth: number,
  r: number,
) {
  const s = new T.Shape();
  s.moveTo(x + r, y);
  s.lineTo(x + width - r, y);
  s.quadraticCurveTo(x + width, y, x + width, y + r);
  s.lineTo(x + width, y + depth - r);
  s.quadraticCurveTo(x + width, y + depth, x + width - r, y + depth);
  s.lineTo(x + r, y + depth);
  s.quadraticCurveTo(x, y + depth, x, y + depth - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function bore(radius: number, sides = 48, x = 0, y = 0) {
  const hole = new T.Path();
  for (let i = 0; i < sides; i++) {
    const angle = (i * turn) / sides;
    hole[i ? "lineTo" : "moveTo"](
      x + radius * Math.cos(angle),
      y + radius * Math.sin(angle),
    );
  }
  return hole;
}
function plate(
  s: T.Shape,
  thickness: number,
  bevel: number,
  curveSegments = 6,
) {
  const g = new T.ExtrudeGeometry(s, {
    depth: thickness - 2 * bevel,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments,
  });
  return g.translate(0, 0, bevel);
}
// Only fixed catalog dimensions belong here. Each copy keeps its own
// transforms, materials and hover state, but shares the same GPU buffers.
function sharedGeometry<Args extends unknown[]>(
  build: (...args: Args) => T.BufferGeometry,
) {
  const shapes = new Map<string, T.BufferGeometry>();
  return (...args: Args) => {
    const key = args.join();
    let shape = shapes.get(key);
    if (!shape) {
      shape = build(...args);
      shape.userData.shared = true;
      shapes.set(key, shape);
    }
    return shape;
  };
}

// The removable expander plates have two open rod seats with a split clamp.
const cageBody = sharedGeometry(
  (height: number, open: boolean, edge: number) => {
    const r = cagePlate.width / 2 - edge,
      pitch = cagePlate.pitch / 2;
    const side = new T.Path();
    side.moveTo(r - cagePlate.chamfer, r);
    side.lineTo(r, r - cagePlate.chamfer);
    if (open) {
      side.lineTo(r, -r + 0.5);
      side.absarc(pitch, -pitch, 3.1 + edge, -0.3, 1.3, false);
      side.lineTo(pitch + 0.94, -5.7);
      side.lineTo(17.7, -5.7);
      side.absarc(17.7, -4.2, 1.5, -Math.PI / 2, Math.PI / 2, false);
      side.lineTo(pitch + 0.4, -2.7);
      side.quadraticCurveTo(pitch - 0.94, -2.7, pitch - 0.94, -4.1);
      side.absarc(
        pitch,
        -pitch,
        3.1 + edge,
        Math.PI - 1.3,
        Math.PI + 0.25,
        false,
      );
      side.lineTo(9.4, -r);
    } else {
      side.lineTo(r, -r + cagePlate.chamfer);
      side.lineTo(r - cagePlate.chamfer, -r);
    }
    const points = side.getPoints(12);
    const shape = new T.Shape([
      ...points,
      ...points
        .slice()
        .reverse()
        .map((p) => new T.Vector2(-p.x, p.y)),
    ]);
    shape.holes.push(bore(13.15 + edge, 64));
    for (const x of [-pitch, pitch]) {
      shape.holes.push(bore(3.05 + edge, 32, x, pitch));
      if (!open) shape.holes.push(bore(3.05 + edge, 32, x, -pitch));
    }
    return plate(shape, height, edge);
  },
);

const boltHead = sharedGeometry(
  (r: number, h: number, socket: boolean, real: boolean) => {
    const bevel = real ? Math.min(0.32, h * 0.16) : 0;
    const shape = new T.Shape();
    shape.absarc(0, 0, r - bevel, 0, turn, false);
    if (socket) shape.holes.push(bore(r * 0.58 + bevel, 6));
    // Smooth the cylinder while keeping the six socket walls flat.
    const head = plate(shape, h, bevel, real ? 36 : 18);
    return toCreasedNormals(head, Math.PI / 10);
  },
);

const basePlate = sharedGeometry((w: number, post: boolean, edge: number) => {
  const shape = rounded(-37.1, -w / 2 + 0.4, 74.2, w - 0.8, 1.6);
  const { halfLength, halfWidth, corner } = baseSlot;
  for (const x of [-25, 25]) {
    shape.holes.push(
      rounded(
        x - halfLength,
        -halfWidth,
        2 * halfLength,
        2 * halfWidth,
        corner,
      ),
    );
  }
  if (!post) shape.holes.push(bore(3.9));
  return plate(shape, 10, edge);
});

const mirrorFront = sharedGeometry(
  (edge: number, sides: number, rear: number) => {
    const outline = new T.Shape();
    for (const [i, [x, z]] of mirrorMount.front.entries())
      outline[i ? "lineTo" : "moveTo"](x, z);
    outline.closePath();
    outline.holes.push(bore(13.1 + edge, sides));
    return plate(outline, rear - mirrorMount.insetMm, edge);
  },
);

const mirrorBack = sharedGeometry((edge: number, sides: number) => {
  const { x, z, width, height, depth } = mirrorMount.back;
  const back = rounded(x, z, width, height, 4);
  back.holes.push(bore(13.2, sides));
  return plate(back, depth, edge);
});

const ring = sharedGeometry(turnedRing);
function turnedRing(
  radius: number,
  inner: number,
  height: number,
  knurl = false,
  sides = knurl ? 144 : 56,
) {
  const g = new T.LatheGeometry(
    [
      [inner, 0],
      [radius - 0.3, 0],
      [radius, 0.3],
      [radius, height - 0.3],
      [radius - 0.3, height],
      [inner, height],
      [inner, 0],
    ].map(([x, y]) => new T.Vector2(x, y)),
    sides,
  );
  if (knurl) {
    const p = g.attributes.position;
    for (let i = 1; i < sides; i += 2)
      for (const j of [2, 3]) {
        const k = i * 7 + j;
        p.setXYZ(k, p.getX(k) * 0.95, p.getY(k), p.getZ(k) * 0.95);
      }
    g.computeVertexNormals();
  }
  return g.rotateX(Math.PI / 2);
}

// A single turned profile keeps the collar and body from sharing a top face.
const holderBody = sharedGeometry((h: number, real: boolean) => {
  const profile = [
    [6.45, 0],
    [12.2, 0],
    [holderRadiusMm, 0.3],
    [holderRadiusMm, 1.7],
    [12.15, 2],
    [12.15, 2.4],
    [12.35, 2.6],
    [12.35, h - 2.6],
    [12.15, h - 2.4],
    [12.15, h - 2],
    [12.45, h - 1.7],
    [12.45, h - 0.3],
    [12.15, h],
    [12, h],
    [6.9, h],
    [6.75, h],
    [6.45, h - 0.3],
    [6.45, 0],
  ];
  return new T.LatheGeometry(
    profile.map(([r, z]) => new T.Vector2(r, z)),
    real ? 96 : 56,
  ).rotateX(Math.PI / 2);
});

function marking(
  parent: T.Group,
  text: string,
  width: number,
  x: number,
  y: number,
  z: number,
  face: "front" | "top" = "front",
) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.font = "bold 70px Arial";
  ctx.textAlign = "center";
  ctx.fillStyle = "white";
  ctx.fillText(text, 256, 74, 500);
  const map = new T.CanvasTexture(canvas);
  const label = new T.Mesh(
    new T.PlaneGeometry(width, (width * 96) / 512),
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      opacity: 0.83,
      depthWrite: false,
    }),
  );
  label.position.set(x, y, z);
  if (face === "front") label.rotation.x = Math.PI / 2;
  parent.add(label);
}

function lensGeometry(a: Assembly) {
  const data = lensData(a),
    f = focalLength(a);
  // The generic thin lens has an illustrative profile within the mount.
  const r = data?.radiusMm ?? Math.sign(f) * Math.max(30, Math.abs(f));
  const sag = (x: number) =>
    (x * x) / (r + Math.sign(r) * Math.sqrt(r * r - x * x));
  const radius = (data?.diameterMm ?? 25.4) / 2;
  const t = data?.thicknessMm ?? 2 + 2 * Math.max(0, sag(radius));
  const front = Array.from({ length: 25 }, (_, i) => {
    const x = (radius * i) / 24;
    return new T.Vector2(x, t / 2 - sag(x));
  });
  const back = front.map(
    (p) => new T.Vector2(p.x, data?.plano ? -t / 2 : -p.y),
  );
  return new T.LatheGeometry([...back, ...front.reverse()], 72);
}

const bevelMm = 0.36;

// Each opening is shorter than one pitch. Only the nearest table hole
// can fit. Test the M6 shank in plate coordinates, including the bevel.
function tableHole(a: Assembly, x: number, y: number) {
  const angle = a.baseRotationRad ?? 0;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const nearest = (n: number) =>
    (Math.floor(n / table.pitch) + 0.5) * table.pitch;
  const hx = nearest(a.xMm + c * x - s * y);
  const hy = nearest(a.yMm + s * x + c * y);
  if (hx < 0 || hx > table.width || hy < 0 || hy > table.depth) return;
  const u = c * (hx - a.xMm) + s * (hy - a.yMm);
  const v = c * (hy - a.yMm) - s * (hx - a.xMm);
  const dx = Math.abs(u - x),
    dy = Math.abs(v - y);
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

// Keep shared finishes within a sidebar part. Each part gets one glow color
// so hovering a washer cannot also tint every steel screw on the assembly.
function partColors(root: T.Group, a: Assembly) {
  const colors = new Map<string, T.Color>();
  const materials = new Map<T.Material, T.Material & { emissive: T.Color }>();
  for (const group of root.children) {
    let key = group.name;
    if (a.kit) key = "kit";
    else if (!a.optic && a.role && (key === "mount" || key === "optic"))
      key = "head";
    const glow = colors.get(key) ?? new T.Color(0);
    group.traverse((mesh) => {
      if (!(mesh instanceof T.Mesh) || !mesh.material.emissive) return;
      const m = mesh.material;
      const previous = materials.get(m);
      if (previous?.emissive === glow) mesh.material = previous;
      else {
        if (previous) mesh.material = m.clone();
        mesh.material.emissive = glow;
        materials.set(m, mesh.material);
      }
      colors.set(key, glow);
    });
  }
  return colors;
}

// The pointer's origin is the aperture. Its barrel extends toward the camera.
export function makePointer(real: boolean, pulsed = false) {
  const root = new T.Group();
  const grip = finish(0x1c242c, 0.48, 0.52, real, "satin");
  const head = finish(0x384556, 0.66, 0.39, real);
  const steel = finish(0xb8c3ce, 0.85, 0.33, real);
  const led = new T.MeshBasicMaterial();
  mesh(root, ring(1.7, 0.45, 2), head, 0, 0, -2);
  mesh(root, ring(1.8, 0, 0.7), steel, 0, 0, -2.7);
  mesh(root, ring(1.9, 0, 0.85), led, 0, 0, -3.4);
  mesh(root, ring(2.1, 0, 5, true), grip, 0, 0, -8.3);
  mesh(root, ring(2, 0, 16), head, 0, 0, -24);
  if (pulsed) {
    const black = finish(0x171b22, 0.46, 0.58, real);
    const yellow = new T.MeshBasicMaterial({ color: 0xffbb25 });
    for (let i = 0; i < 4; i++)
      mesh(root, ring(2.55, 0, 0.62), black, 0, 0, -0.7 - i * 0.78);
    mesh(root, ring(2.42, 0, 0.65), led, 0, 0, -3.95);
    mesh(root, ring(2.38, 0, 4.2), black, 0, 0, -8.2);
    mesh(root, ring(2.32, 0, 7, true), black, 0, 0, -15.3);
    const label = new T.Group();
    label.rotation.z = -Math.PI * 0.29;
    root.add(label);
    mesh(label, new T.BoxGeometry(2.8, 0.44, 2.77), black, 0, 2.18, -6.12);
    mesh(label, new T.BoxGeometry(2.55, 0.05, 2.55), yellow, 0, 2.42, -6.12);
    for (const z of [-6.83, -6.12, -5.41])
      mesh(
        label,
        new T.BoxGeometry(2.22, 0.045, 0.34),
        black,
        0,
        2.46,
        z,
      ).rotation.y = 0.22;
  }
  root.traverse((part) => part.layers.set(1));
  function update(
    camera: T.Camera,
    tip: T.Vector3,
    scale: number,
    firing: boolean,
    charge = 1,
  ) {
    // Only the ray converges on the reticle. Keep the barrel fixed in hand.
    root.position.copy(tip);
    root.quaternion.copy(camera.quaternion);
    root.rotateY(Math.PI);
    root.scale.setScalar(scale);
    if (pulsed) led.color.set(0x51efff).multiplyScalar(0.04 + 0.96 * charge);
    else led.color.set(firing ? 0xff3d22 : 0x741717);
  }
  return { root, update };
}

export function makeAssembly(
  a: Assembly,
  real: boolean,
  view: "table" | "preview" = "table",
) {
  const root = new T.Group();
  function part(name: string, parent = root) {
    const group = new T.Group();
    group.name = name;
    parent.add(group);
    return group;
  }
  const base = part("base"),
    holder = part("postHolder"),
    post = part("post"),
    mount = part("mount"),
    optic = part("optic");
  const black = finish(real ? 0x2c2b2a : 0x202226, 0.2, 0.64, real, "satin"),
    anodized = finish(real ? 0x242323 : 0x151619, 0.22, 0.66, real, "satin");
  const steel = finish(0xb7b7b6, 0.8, 0.49, real, "turned"),
    brass = finish(0xcda060, 0.8, 0.51, real, "turned");
  const dark = finish(0x080a0c, 0.85, 0.76, real);
  const edge = real ? bevelMm : 0;
  const onStage = a.stageMm !== undefined;
  let positionOptic: ((data: Assembly) => void) | undefined;
  const stageOwner = onStage && a.role !== "Reference 2";
  const knobs: {
    key: Knob;
    group: T.Group;
    endMm: number;
    radiusMm: number;
  }[] = [];
  function model(
    update: (data: Assembly) => void,
    polished?: T.MeshStandardMaterial,
  ) {
    update(a);
    const colors = view === "table" ? partColors(root, a) : undefined;
    return { root, update, knobs, polished, post, holder, colors };
  }
  function addKnob(
    parent: T.Group,
    key: Knob,
    endMm: number,
    radiusMm: number,
  ) {
    const group = part(key, parent);
    knobs.push({ key, group, endMm, radiusMm });
    return group;
  }

  function bolt(
    body: T.Group,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    m: T.Material,
    socket = true,
  ) {
    const cap = mesh(body, boltHead(r, h, socket, real), m, x, y, z);
    if (socket) {
      const floor = z + h - Math.min(1.2, h * 0.45);
      return [
        cap,
        mesh(body, new T.CircleGeometry(r * 0.65, 6), dark, x, y, floor),
      ];
    }
    return [cap];
  }
  if (a.kit) {
    const id = a.kit,
      spec = kit[id],
      z = spec.z,
      half = Math.PI / 2;
    const red = finish(0x922438, 0.42, 0.58, real, "satin");
    const glass = new T.MeshPhongMaterial({
      color: 0x84b9d1,
      transparent: true,
      opacity: 0.36,
      shininess: 85,
      side: T.DoubleSide,
    });
    const pad = (
      g: T.Group,
      x: number,
      y: number,
      h: number,
      w: number,
      d: number,
      t: number,
      m: T.Material = black,
    ) =>
      mesh(
        g,
        plate(
          rounded(-w / 2, -d / 2, w, d, Math.min(2, w / 4, d / 4)),
          t,
          edge,
        ),
        m,
        x,
        y,
        h,
      );
    const tube = (
      g: T.Group,
      x: number,
      y: number,
      h: number,
      r: number,
      length: number,
      m: T.Material = anodized,
      inner = 0,
    ) => mesh(g, ring(r, inner, length), m, x, y, h);
    const sides = [-1, 1];
    const blockHalf = turningBlock.size / 2;
    const offsets = sides.map((i) => (i * cagePlate.pitch) / 2);
    const rodCenters = offsets.flatMap((x) => offsets.map((y) => [x, y]));
    function cage(g: T.Group, h: number, t: number, angle = 0, retain = false) {
      const body = part(g.name, g);
      body.position.z = h;
      body.rotation.z = angle;
      mesh(body, cageBody(t, !!angle, edge), black);
      for (const i of sides) {
        const side = part(g.name, body);
        side.position.set((i * cagePlate.width) / 2, 0, t / 2);
        side.rotation.y = i * half;
        for (const y of [10.7, -10.7]) {
          const lock = angle !== 0 && y < 0;
          tube(side, 0, y, -0.55, lock ? 2.7 : 2.35, 0.72, dark);
          bolt(side, 0, y, 0.1, lock ? 2.32 : 1.9, lock ? 1.05 : 0.55, steel);
        }
        if (angle) tube(side, 0, -10.7, -7.2, 1.13, 7.4, steel);
        if (retain) {
          const seat = t / 2 + (i > 0 ? 2 : -3.7);
          tube(body, 0, 0, seat, 13.3, 1.7, anodized, cagePlate.clearRadius);
          if (real)
            for (const j of sides)
              mesh(
                body,
                new T.BoxGeometry(1.7, 0.95, 0.2),
                dark,
                12.32 * j,
                0,
                seat + (i > 0 ? 1.7 : 0),
              );
        }
      }
      if (angle) {
        const tap = part(g.name, body);
        tap.position.set(0, cagePlate.width / 2, t / 2);
        tap.rotation.x = -half;
        tube(tap, 0, 0, -0.52, 2.4, 0.7, dark);
      }
    }
    function rods(g: T.Group, h: number, length: number) {
      for (const [x, y] of rodCenters) tube(g, x, y, h, 3, length, steel);
    }
    let updateKit: (data: Assembly) => void = () => {};
    if (id === "handles") {
      if (view === "preview") pad(base, 0, 0, -14, spec.width, spec.depth, 14);
      for (const i of sides) {
        const x = i * 287.5;
        pad(base, x, 0, 0, 21, 145, 5);
        for (const j of sides) {
          pad(base, x, j * 49, 4, 14, 16, 30);
          bolt(base, x, j * 62.5, 5, 4, 4, steel);
          tube(base, i * 262.5, j * 112.5, -25, 14, 11, dark);
        }
        pad(base, x, 0, 33, 15, 114, 11);
      }
    } else if (id === "mast") {
      tube(base, 0, 0, 0, 36, 13, steel);
      for (const i of sides) bolt(base, i * 25, 0, 13, 5, 6, black);
      tube(mount, 0, 0, 13, 19, 343, steel, 4);
      for (const h of [55, 143, 272]) {
        tube(mount, 0, 0, h, 24, 16, black, 19);
        pad(mount, 0, -36, h, 32, 42, 16);
        for (const i of sides) bolt(mount, i * 11, -29, h + 16, 3, 3, steel);
        tube(mount, 23, 0, h + 8, 5, 9, steel).rotation.y = half;
      }
    } else if (id === "stage") {
      const { width: w, height, base: foot, dialRadius } = sampleStage;
      const top = foot + 2 * height;
      const ySlide = part("mount", mount),
        xy = part("mount", ySlide),
        deck = part("optic", xy);
      function fasten(
        g: T.Group,
        x: number,
        y: number,
        h: number,
        small = false,
      ) {
        const t = small ? 0.8 : washer.thicknessMm;
        const radius = small ? 4.5 : washer.outerMm / 2;
        tube(g, x, y, h, radius, t, steel, small ? 2.1 : washer.innerMm / 2);
        bolt(g, x, y, h + t, small ? 3.5 : 5, small ? 4 : 6, steel);
      }
      // A raised center leaves the outer slots accessible under the carriages.
      const footplate = new T.Shape();
      for (const i of sides) {
        footplate[i < 0 ? "moveTo" : "lineTo"](i * 54, -i * 34);
        footplate.lineTo(i * 58, -i * 30);
        for (const j of sides) {
          const y = i * j * 25;
          footplate.lineTo(i * 58, y - i * 3.8);
          footplate.absarc(i * 41, y, 3.8, -i * half, i * half, true);
          footplate.lineTo(i * 58, y + i * 3.8);
          tube(base, i * 50, y, 0, 3, 6 + washer.thicknessMm, steel);
          fasten(base, i * 50, y, 6);
        }
        footplate.lineTo(i * 58, i * 30);
        footplate.lineTo(i * 54, i * 34);
      }
      mesh(base, plate(footplate, 6, edge), black);
      pad(base, 0, 0, 6, w, 65, foot - 6);

      // A slotted lock plate bridges the fixed bed and moving carriage.
      function lockPlate(
        g: T.Group,
        x: number,
        y: number,
        h: number,
        side = 0,
      ) {
        const panel = part("mount", g);
        panel.position.set(x, y, h);
        if (side) panel.rotation.y = side * half;
        else panel.rotation.x = -half;
        const slot = side ? 3 : -3;
        const s = rounded(-17.5, -8.5, 35, 17, 2);
        s.holes.push(rounded(-9.5, slot - 2.4, 19, 4.8, 2.4));
        mesh(panel, plate(s, 1.3, edge), steel);
        for (const u of [-13, 0, 13])
          bolt(panel, u, -1.5 * slot, 1.3, 1.65, 0.9, anodized);
      }
      // Each motor stays on its own lower plate. Only the anvil travels with the carriage.
      function motorStage(
        fixed: T.Group,
        moving: T.Group,
        h: number,
        angle: number,
      ) {
        const bed = part("mount", fixed),
          car = part("mount", moving);
        for (const g of [bed, car]) {
          g.position.z = h;
          g.rotation.z = angle;
        }
        pad(bed, 0, 0, 0, w, w, 5.4);
        for (const i of sides) pad(bed, 0, i * 20, 5.4, 49, 6, 1.4, steel);
        pad(car, 0, 0, 6.8, w, w, height - 6.8, anodized);
        lockPlate(bed, 0, w / 2 + edge, 10);
        tube(car, 0, w / 2, 13, 1.7, 2.1, steel).rotation.x = -half;
        for (const i of sides) {
          const end = part("mount", car);
          end.position.x = (i * w) / 2;
          end.rotation.y = i * half;
          for (const j of sides)
            for (const z of [10, 17])
              bolt(end, -i * z, j * 27, 0, 1.75, 0.85, black);
        }
        const motor = part("mount", bed);
        motor.position.set(0, -40, 11.5);
        motor.rotation.y = half;
        pad(motor, 0, 0, -12, 20, 19, 12);
        for (const i of sides) bolt(motor, i * 6.8, 5.4, 0, 1.8, 1, black);
        tube(motor, 0, 0, 0, 5.3, 4, brass);
        tube(motor, 0, 0, 3, 7.5, 78, anodized);
        tube(motor, 0, 0, 78, 7.65, 5, black);
        tube(motor, 0, 0, 83, 3.4, 7, dark);
        pad(car, -25, -39, 7, 9, 17, 13);
        tube(car, -20.5, -40, 11.5, 3.8, 2, steel).rotation.y = half;
        tube(car, -19, -40, 11.5, 2.2, 14, steel).rotation.y = half;
      }
      motorStage(mount, ySlide, foot, half);
      motorStage(ySlide, xy, foot + height, 0);

      // Right-angle bracket. The two washer pairs sit on perpendicular faces.
      pad(xy, 0, -4, top, w, 52, 8);
      const upright = part("mount", xy);
      upright.position.set(0, 3, top + w / 2);
      upright.rotation.x = half;
      const wall = rounded(-w / 2, -w / 2 + 8, w, w - 8, 1);
      for (const i of sides) {
        wall.holes.push(bore(3.2, 32, 0, i * 12.5));
        fasten(xy, i * 12.5, -12.5, top + 8);
        fasten(upright, i * 12.5, 0, 0);
      }
      mesh(upright, plate(wall, 7, edge), black, 0, 0, -7);
      const brace = new T.Shape();
      brace.moveTo(-30, top + 8);
      brace.quadraticCurveTo(2, top + 14, 3, top + w);
      brace.lineTo(9, top + w);
      brace.lineTo(9, top + 8);
      brace.closePath();
      const rib = toCreasedNormals(plate(brace, 4, edge, 30), Math.PI / 8);
      for (const i of sides)
        mesh(xy, rib, black, i * 28 - 2, 0, 0).rotation.set(
          half,
          0,
          half,
          "ZXY",
        );

      // Vertical slide, micrometer clamp and spindle.
      pad(xy, 0, 17, top, w, 14, w, anodized);
      pad(xy, 0, 20, top + w, 20, 20, 11);
      tube(xy, 0, 20, top + w + 11, 5.7, 2, steel);
      bolt(xy, 6.7, 14, top + w + 11, 1.8, 1, anodized);
      const dial = addKnob(deck, "trapZUm", 15, dialRadius);
      dial.position.set(0, 20, top + w + 21);
      tube(dial, 0, 0, -18, 3.2, 19, steel);
      mesh(dial, ring(dialRadius, 0, 15, true), black);
      bolt(dial, 0, 0, 14.9, 3, 0.9, anodized);
      mesh(dial, new T.BoxGeometry(0.7, 4, 0.2), steel, 0, -6, 15);

      for (const i of sides) {
        pad(xy, i * 21, 25, top + 10, 5, 2, 39, steel);
        lockPlate(xy, i * (w / 2 + edge), 23, top + w / 2, i);
        tube(
          deck,
          i * (w / 2 - 2),
          26,
          top + w / 2,
          1.7,
          4.1,
          steel,
        ).rotation.y = i * half;
      }
      pad(deck, 0, 29, 60, w, 6, 52);
      const adapter = part("optic", deck);
      adapter.position.set(0, 40, 75);
      adapter.rotation.x = -half;
      pad(adapter, 0, 0, -8, w, 40, 8);
      for (const i of sides) fasten(adapter, i * 12.5, 0, 0);
      const slot = rounded(-43, 32.4, 86, 58.6, 2);
      slot.holes.push(rounded(-33, slideOffset - 11, 66, 22, 1));
      mesh(deck, plate(slot, 4, edge), anodized, 0, 0, z - 5);
      for (const i of sides) {
        fasten(deck, i * 12.5, 37.5, z - 1, true);
        pad(deck, i * 39, slideOffset, z - 1, 1.8, 27, 1.2);
      }
      mesh(
        deck,
        new T.BoxGeometry(sampleStage.slideWidth, sampleStage.slideDepth, 0.98),
        glass,
        0,
        slideOffset,
        z - 0.49,
      );
      mesh(
        deck,
        new T.BoxGeometry(
          sampleStage.cover,
          sampleStage.cover,
          sampleStage.coverThickness,
        ),
        glass,
        0,
        slideOffset,
        z + sampleStage.gap + sampleStage.coverThickness / 2,
      );
      updateKit = (data) => {
        ySlide.position.y = (data.trapYUm ?? 0) / 1000;
        xy.position.x = (data.trapXUm ?? 0) / 1000;
        deck.position.z = (data.trapZUm ?? 0) / 1000;
      };
    } else if (id === "led") {
      tube(mount, 0, 0, 0, 16, 52, black, 11);
      for (let h = 3; h < 48; h += 4)
        tube(mount, 0, 0, h, 18, 1.8, anodized, 15);
      cage(mount, 53, 13);
      tube(mount, 0, 0, 52, 13.3, 12, black, 11.8);
      tube(optic, 0, 0, 64, 14, 18, anodized, 11.8);
      const diffuser = new T.MeshBasicMaterial();
      tube(optic, 0, 0, 80, 11.7, 1.5, diffuser);
      updateKit = (data) => diffuser.color.setScalar(ledLevel(data));
    } else if (id === "objective") {
      cage(mount, 143, 16);
      tube(mount, 0, 0, 143, 13.3, 16, anodized, 8);
      rods(base, 135, 35);
      tube(optic, 0, 0, 117, 13, 26, steel, 8);
      tube(optic, 0, 0, 107, 11, 10, steel, 5);
      tube(optic, 0, 0, 111, 11.2, 3, finish(0x2374b8, 0.5, 0.35, real), 9);
      tube(
        optic,
        0,
        0,
        kit.objective.bottom,
        sampleStage.noseRadius,
        7,
        steel,
        2.4,
      );
      tube(optic, 0, 0, 101, 2.4, 1, glass);
      tube(optic, 0, 0, 140, 14, 3, black, 8);
      if (real) marking(optic, "63× / 0.8", 15, 0, -13.1, 132);
    } else if (id === "splitter") {
      for (const i of sides) {
        pad(mount, 0, i * 20, z - 21, 42, 3, 42);
        const cover = part("mount", mount);
        cover.position.set(0, i * (21.5 + edge), z);
        cover.rotation.x = -i * half;
        for (const j of sides) {
          const x = j * 18;
          pad(mount, x, i * 15, z - 21, 6, 8, 42);
          for (const k of sides)
            bolt(cover, j * 17, k * 17, 0, 2, 0.9, anodized);
        }
        tube(mount, 0, 0, z + i * 18 - 3, 18, 6, anodized, 11);
      }
      const gap = kit.upper.x - spec.x - blockHalf - 20;
      tube(
        mount,
        20,
        0,
        z,
        15,
        gap,
        black,
        turningBlock.clearRadius,
      ).rotation.y = half;
      tube(mount, 31, 0, z, 16, 18, anodized, 14).rotation.y = half;
      tube(optic, 0, 0, z, 14, 1.6, glass).rotation.y = -Math.PI / 4;
      if (real) marking(mount, "DICHROIC", 32, 0, -21.6, z);
    } else if (id === "tube" || id === "stop") {
      const thickness = id === "tube" ? cagePlate.thickness : plateMm;
      cage(mount, z - thickness / 2, thickness, 0, true);
      tube(
        optic,
        0,
        0,
        z - 2,
        12.7,
        4,
        id === "stop"
          ? new T.MeshPhongMaterial({
              color: 0x5bc7bb,
              transparent: true,
              opacity: 0.7,
            })
          : glass,
      );
    } else if (id === "camera") {
      rods(mount, 210, 72);
      cage(mount, 260, 11);
      cage(mount, 272, 13);
      tube(mount, 0, 0, 260, 13.3, 24, anodized, 12);
      tube(mount, 0, 0, 284, 16, 24, black, 12);
      tube(optic, 0, 0, 295, 15, 39, anodized, 12);
      tube(optic, 0, 0, 325, 17, 5, black, 12);
      pad(optic, 0, 0, 334, 46, 46, 14, black);
      pad(optic, 0, 0, 348, 46, 46, 3, red);
      for (const i of sides)
        for (const j of sides) bolt(optic, i * 18, j * 18, 351, 2, 1.2, steel);
      if (real) marking(optic, "CMOS", 32, 0, 0, 351.1, "top");
      updateKit = (data) =>
        optic.position.set(
          data.sensorXMm ?? 0,
          data.sensorYMm ?? 0,
          data.cameraShiftMm ?? 0,
        );
    } else if (turningMirror(a)) {
      const { clearRadius, mirrorRadius, rodDepth } = turningBlock;
      const s = blockHalf,
        wall = 4;
      const housing = part("mount", mount);
      housing.position.z = z;
      if (id === "upper") housing.rotation.y = Math.PI;
      // The two ports face +X and +Z. Both sets of rod locks enter from the sides.
      for (const i of sides) {
        const side = part("mount", housing);
        side.position.y = i * s;
        side.rotation.x = half;
        side.scale.z = -i;
        const r = s - edge;
        const cheek = new T.Shape();
        cheek.moveTo(-r, r - 2);
        cheek.quadraticCurveTo(-r, r, -r + 2, r);
        cheek.lineTo(r - 2, r);
        cheek.quadraticCurveTo(r, r, r, r - 2);
        cheek.lineTo(r, -r + 2);
        cheek.quadraticCurveTo(r, -r, r - 2, -r);
        cheek.lineTo(r - rodDepth, -r);
        cheek.lineTo(-r, r - rodDepth);
        cheek.closePath();
        const hole = i > 0 ? 2 : 3;
        cheek.holes.push(bore(hole + edge, 32, 6.35, 6.35));
        tube(side, 6.35, 6.35, -wall - 1, hole + 0.6, 1, dark);
        const lock = s - rodDepth / 2;
        for (const offset of offsets) {
          for (const [x, y] of [
            [offset, lock],
            [lock, offset],
          ]) {
            cheek.holes.push(bore(1.85 + edge, 24, x, y));
            bolt(side, x, y, -wall, 1.87, wall - 0.3, steel);
          }
        }
        mesh(side, plate(cheek, wall, edge), black, 0, 0, -wall);
      }
      for (const angle of [0, half]) {
        const port = part("mount", housing);
        port.rotation.y = angle;
        port.translateZ(s);
        const inset = angle ? 5 : 0;
        const face = rounded(
          -s + inset + edge,
          wall - s + edge,
          2 * (s - edge) - inset,
          2 * (s - wall - edge),
          0.7,
        );
        face.holes.push(bore(13.15 + edge, 64));
        for (const [x, y] of rodCenters) {
          face.holes.push(bore(3.05 + edge, 32, x, y));
          tube(port, x, y, -rodDepth - 0.8, 3.55, 0.8, dark);
          tube(port, x, y, -rodDepth, 3.55, 1.8, anodized, 3.05);
        }
        mesh(port, plate(face, 5, edge), black, 0, 0, -5);
        tube(port, 0, 0, -5, 13.55, 1.2, anodized, clearRadius);
        if (real)
          for (let j = 1; j <= 4; j++)
            tube(port, 0, 0, -0.8 * j, 13.46, 0.64, anodized, 12.88);
      }
      if (id === "lower") {
        const gap = kit.upper.z - z - turningBlock.size;
        tube(housing, 0, 0, s, 15, gap, anodized, clearRadius);
        tube(housing, 0, 0, s + 5, 16, gap - 10, black, 14.9);
      }

      // Fixed diagonal rim and seats for the three kinematic contacts.
      const frame = part("mount", housing);
      frame.rotation.y = (-3 * Math.PI) / 4;
      const rim = rounded(-29.5, -23.6, 59, 47.2, 1.4);
      rim.holes.push(rounded(-22.5, -22.5, 45, 45, 5));
      mesh(frame, plate(rim, 6, edge), black, 0, 0, -1.5);
      for (const i of sides) {
        pad(frame, 0, i * 17.6, -5, 50, 7, 3.6, anodized);
        pad(frame, i * 28, 0, -3, 7, 41, 5);
      }

      const back = part("mount", mount);
      back.position.z = z;
      updateKit = (data) => {
        const tilt = turningRotation(data);
        if (id === "lower") tilt.y -= Math.PI;
        back.rotation.copy(tilt);
      };
      const seat = rounded(-21.3, -21.3, 42.6, 42.6, 4);
      const opening = new T.Path();
      opening.absellipse(
        0,
        0,
        mirrorRadius * Math.SQRT2 + 0.5,
        mirrorRadius + 0.5,
        0,
        turn,
        false,
        0,
      );
      seat.holes.push(opening);
      mesh(back, plate(seat, 5.6, edge, 24), anodized);
      tube(back, 0, 0, -1, 13.6, 1, black, mirrorRadius - 0.5).scale.x =
        Math.SQRT2;
      const blank = new T.Shape();
      blank.absarc(0, 0, mirrorRadius - edge, 0, turn, false);
      const substrate = finish(0x686f75, 0.28, 0.56, real, "satin");
      mesh(back, plate(blank, 5.55, edge, 48), substrate, 0, 0, 0.02).scale.x =
        Math.SQRT2;
      const face = mesh(
        back,
        new T.ShapeGeometry(blank, 48),
        finish(0xd0dfed, 0.94, 0.1, real),
      );
      face.rotation.x = Math.PI;
      face.scale.x = Math.SQRT2;
      face.name = "mirror";

      for (const i of sides) {
        const x = i * 15.3,
          y = i * 16.1;
        tube(back, x, y, -3, 2.35, 13.5, steel);
        tube(back, x, y, 5.6, 3.6, 1.4, brass, 2.36);
        const knob = addKnob(back, i > 0 ? "yawRad" : "pitchRad", 7, 4.6);
        knob.position.set(x, y, 10);
        mesh(knob, ring(4.6, 2.4, 7, real), black);
        bolt(knob, 0, 0, 0, 2.45, 6.85, anodized);
        if (real)
          mesh(knob, new T.BoxGeometry(0.55, 1.35, 0.25), steel, 0, 3.4, 7);
      }
      tube(back, -15.3, 16.1, -3, 2.35, 9, steel);
      tube(back, -15.3, 16.1, 5.6, 3.9, 1.3, brass, 2.4);
      bolt(back, -15.3, 16.1, 5.6, 2.6, 1.4, steel);
      // A bent spring clip grips the back of the optic.
      pad(back, 15, -14, 5.6, 7, 12, 1.4);
      pad(back, 15, -8.5, 5.8, 7, 2.2, 3.4);
      pad(back, 15, -4, 8, 7, 10, 1.2);
      pad(back, 15, 0, 5.55, 6, 4, 3);
      bolt(back, 15, -16, 7, 1.9, 1.2, steel);
    } else if (id === "short" || id === "long" || id === "laser") {
      optic.position.z = z;
      optic.rotation.y = half;
      const thickness = id === "laser" ? plateMm : cagePlate.thickness;
      cage(
        optic,
        -thickness / 2,
        thickness,
        id === "laser" ? 0 : half,
        id === "long",
      );
      if (id === "laser") {
        tube(base, 0, 0, 0, 13, 90, steel);
        tube(base, 0, 0, 90, 9, 5, black);
        tube(base, 0, 0, 0, 16, 6, steel);
        const diode = part("optic", optic);
        tube(optic, 0, 0, -4.9, 13.3, 9.8, anodized, 9);
        tube(diode, 0, 0, -26, 9, 39, black, 3);
        tube(diode, 0, 0, -22, 11, 8, anodized, 9);
        for (const i of sides) {
          const k = addKnob(optic, i > 0 ? "yawRad" : "pitchRad", 14, 5);
          k.position.set(i * 12, -10, 5);
          mesh(k, ring(5, 0, 14, true), black);
          tube(k, 0, 0, 14, 2, 1, steel);
        }
        updateKit = (data) =>
          diode.rotation.set(-(data.yawRad ?? 0), data.pitchRad ?? 0, 0);
        if (real)
          marking(mount, "658 nm", 20, 0, -cagePlate.width / 2 - 0.05, z);
      } else {
        const r = id === "short" ? 6 : 12.7;
        tube(optic, 0, 0, -2, r, 4, glass);
        if (id === "short") {
          tube(optic, 0, 0, -4, 13.3, 8, anodized, 7.8);
          tube(optic, 0, 0, -7, 8.2, 18, black, 6);
          updateKit = (data) => (optic.position.x = data.lensShiftMm ?? 0);
        } else {
          tube(base, 0, 0, 0, 15, 7, steel);
          tube(mount, 0, 0, 7, 12, 75);
          tube(mount, 0, 0, 82, 6.35, 13, steel);
          const start =
            kit.lower.x - spec.x + blockHalf - turningBlock.rodDepth;
          rods(optic, start, kit.laser.x - spec.x - start);
          cage(optic, 14, 8, -half);
          cage(optic, 136, 9, -half);
          pad(base, 18, 0, 5, 32, 14, 6, steel);
          bolt(base, 25, 0, 11, 4.5, 5, black);
          if (real) marking(mount, "75 mm", 14, 0, -12.1, 68);
        }
      }
    } else {
      const w = spec.width,
        d = spec.depth;
      pad(base, 0, 0, 0, w, d, 5);
      pad(mount, 0, 0, 5, w - 4, d - 16, 42, id === "lamp" ? black : red);
      pad(mount, 0, -d / 2 + 6, 5, w - 5, 5, 42, anodized);
      pad(mount, 0, 0, 47, w - 9, d - 20, 1, black);
      if (id === "lamp")
        mesh(optic, ring(13, 0, 14, true), anodized, 0, -12, 48);
      else {
        for (const i of sides)
          for (let h = 10; h < 45; h += 4)
            pad(mount, i * (w / 2 - 2), 0, h, 1.3, d - 22, 1, red);
        for (const i of sides)
          for (const j of sides)
            bolt(mount, i * (w / 2 - 9), j * (d / 2 - 16), 48, 2, 1, steel);
        if (id === "driver") {
          tube(optic, 18, 4, 48, 7, 3, steel);
          pad(optic, 18, 4, 51, 13, 4, 9, steel);
          pad(optic, -21, 0, 48, 35, 29, 0.8, dark);
        }
        pad(optic, 0, -13, 48, 33, 20, 0.8, dark);
        for (const i of sides) {
          tube(optic, 12 * i, -d / 2 + 4, 26, 5, 10, brass, 2).rotation.x =
            half;
          tube(optic, 12 * i, -d / 2 - 5, 26, 4, 3, steel, 2).rotation.x = half;
        }
        if (real)
          marking(
            optic,
            id === "driver" ? "LASER" : id === "motorX" ? "X" : "Y",
            24,
            0,
            -13,
            49,
            "top",
          );
      }
    }
    const update = (data: Assembly) => {
      root.position.set(data.xMm, data.yMm, 0);
      root.rotation.z = data.rotationRad;
      if (id === "tube" || id === "stop" || id === "objective")
        mount.position.z = optic.position.z = data.heightMm - z;
      for (const { key, group } of knobs)
        group.rotation.z = knobAngle(key, data[key] ?? 0);
      updateKit(data);
    };
    return model(update);
  }
  const baseParts = [base];
  const anchors: { x: number; y: number; parts: T.Mesh[] }[] = [];
  function baseFasteners() {
    const washers = part("washers"),
      screws = part("screws");
    baseParts.push(washers, screws);
    return (x: number, y: number, z: number) => {
      const disk = mesh(
        washers,
        ring(washer.outerMm / 2, washer.innerMm / 2, washer.thicknessMm),
        steel,
        x,
        y,
        z,
      );
      const length = onStage ? 19.05 : 20;
      const top = z + washer.thicknessMm;
      const shank = mesh(
        screws,
        ring(onStage ? 3.175 : 3, 0, length),
        steel,
        x,
        y,
        top - length,
      );
      const head = bolt(screws, x, y, top, 5, 6, steel);
      if (!onStage) anchors.push({ x, y, parts: [disk, shank, ...head] });
    };
  }
  const slide = new T.Group();
  let drum: T.Group | undefined;
  const drumLength = 51.5;
  let polished: T.MeshStandardMaterial | undefined;
  const tilting: T.Group[] = [];
  if (a.base !== "direct") addBase();
  if (stageOwner) addStage();
  if (a.post) addPost();

  if (a.optic === "Source" || a.optic === "FsLaser") addSource();
  else if (a.role === "Sample" || a.optic === "GhostLeaf" || isDetectorHead(a))
    addSensor();
  else if (
    a.optic === "SPDC" ||
    a.optic === "Bucket" ||
    a.optic === "TimeCamera"
  )
    addPhotonModule();
  else if (a.role === "Screen") addScreen();
  else if (a.role === "Beam splitter") addSplitter();
  else if (opticType(a.optic) === "Mirror") addMirror();
  else if (opticType(a.optic) === "Spectral") addSpectral();
  else if (isMicroscopy(a) || opticType(a.optic) === "Filter") addMicroscopy();
  else if (a.optic) addLens();

  function addBase() {
    const fasten = baseFasteners();
    const w = bases[a.base].width;
    for (const x of [-25, 25]) {
      // The transverse slots take 1/4-20 screws in the PT1 carriage.
      const u = onStage ? Math.sign(x) * 2 * micrometer.holePitchMm : x;
      const v = onStage ? micrometer.holePitchMm - table.pitch / 2 : 0;
      fasten(u, v, 10);
    }
    mesh(base, basePlate(w, !!a.post, edge), black);
    if (real) {
      const occlusion = document.createElement("canvas");
      occlusion.width = 256;
      occlusion.height = 192;
      const ctx = occlusion.getContext("2d")!;
      ctx.filter = "blur(9px)";
      ctx.fillRect(25, 27, 206, 138);
      const shadow = mesh(
        base,
        new T.PlaneGeometry(94, w * 1.35),
        new T.MeshBasicMaterial({
          map: new T.CanvasTexture(occlusion),
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
        }),
        0,
        0,
        0.07,
      );
      shadow.castShadow = shadow.receiveShadow = false;
    }
  }

  function addStage() {
    const stage = part("stage");
    const {
      lengthMm: l,
      widthMm: w,
      heightMm: h,
      holePitchMm: p,
      driveHeightMm: z,
      divisions,
    } = micrometer;
    const body = new T.Group();
    body.position.x = table.pitch / 2;
    stage.add(body);
    body.add(slide);
    drum = addKnob(body, "stageMm", drumLength, 9.15);

    // Fixed lower plate and the two recessed cap screws on the M6 grid.
    mesh(body, plate(rounded(-30.5, -26.4, 61, 52.8, 0.8), 2, edge), black);
    mesh(
      body,
      plate(
        rounded(-l / 2 + 0.4, -w / 2 + 0.4, l - 0.8, w - 0.8, 0.8),
        9,
        edge,
      ),
      anodized,
      0,
      0,
      2,
    );
    for (const x of [0, table.pitch]) {
      mesh(stage, new T.CircleGeometry(5.8, 48), dark, x, 0, 11.05);
      anchors.push({
        x,
        y: 0,
        parts: bolt(stage, x, 0, 11.1, 4.8, 2.4, steel),
      });
    }
    const deck = rounded(-l / 2 + 0.3, -w / 2 + 0.3, l - 0.6, w - 0.6, 0.9);
    function drill(x: number, y: number, r: number) {
      deck.holes.push(bore(r, real ? 36 : 20, x, y));
    }
    // Sixteen tapped holes, two pin holes and the screw access bores.
    for (let row = -2; row <= 2; row++) {
      const columns =
        row === 0 ? [-3, 3] : Math.abs(row) === 1 ? [-2, 0, 2] : [-3, -1, 1, 3];
      for (const column of columns) drill(column * p, row * p, 3.15);
    }
    for (const side of [-1, 1]) {
      drill(side * p, 0, 6.1);
      drill(0, side * 2 * p, 1.59);
      // The runners carry the base screws and leave the drive clear down the middle.
      mesh(
        slide,
        new T.BoxGeometry(l - 1, 19, 5.4),
        black,
        0,
        side * 23,
        h - 6.3,
      );
      mesh(
        body,
        new T.BoxGeometry(l - 0.8, 5, 5.3),
        anodized,
        0,
        side * (w / 2 - 2.9),
        13.65,
      );
      for (let j = -2; j <= 2; j++) {
        const screw = mesh(
          body,
          ring(1.7, 0.8, 0.65),
          black,
          j * p,
          side * (w / 2 - 0.5),
          7.4,
        );
        screw.rotation.x = (-side * Math.PI) / 2;
      }
    }
    mesh(slide, plate(deck, 3.6, real ? 0.25 : 0), black, 0, 0, h - 3.6);
    if (foldMirror(a)) {
      const { width, depth, height } = adapter;
      const plateCenter = -table.pitch / 2;
      const shape = rounded(
        plateCenter - width / 2 + edge,
        -depth / 2 + edge,
        width - 2 * edge,
        depth - 2 * edge,
        3,
      );
      for (const x of [-p, p])
        for (const y of [-2 * p, 2 * p]) {
          shape.holes.push(bore(3.6, 32, x, y));
          mesh(
            slide,
            ring(washer.outerMm / 2, washer.innerMm / 2, washer.thicknessMm),
            steel,
            x,
            y,
            h + height,
          );
          const top = h + height + washer.thicknessMm;
          mesh(slide, ring(3.175, 0, 19.05), steel, x, y, top - 19.05);
          bolt(slide, x, y, top, 5, 6, steel);
        }
      mesh(slide, plate(shape, height, edge), black, 0, 0, h);
    }

    // The drive projects from the outboard (+X) end.
    mesh(
      body,
      plate(rounded(l / 2 - 1, -12, 11.4, 24, 1.4), 14.6, edge),
      black,
      0,
      0,
      1.7,
    );
    for (const y of [-8, 8]) bolt(body, 56, y, 14, 2.1, 2.4, steel);
    const barrel = mesh(body, ring(6.7, 0, 32), steel, 61.2, 0, z);
    barrel.rotation.y = Math.PI / 2;
    drum.rotation.y = Math.PI / 2;
    mesh(drum, ring(8.7, 6.8, 25), steel);
    mesh(drum, ring(9.15, 6.8, 21, real), steel, 0, 0, 25);
    mesh(drum, ring(7.7, 0, 1.2), steel, 0, 0, 46);
    bolt(drum, 0, 0, drumLength - 4.3, 4.5, 4.3, steel, false);
    if (real) {
      const scale = document.createElement("canvas");
      scale.width = divisions * 48;
      scale.height = 256;
      const ctx = scale.getContext("2d")!;
      ctx.font = "bold 38px Arial";
      ctx.textAlign = "center";
      for (let i = 0; i < divisions; i++) {
        const x = i * 48 + 24;
        ctx.fillRect(x - 2, 0, 4, i % 5 ? 62 : 112);
        if (i % 5 === 0) ctx.fillText(String(i), x, 155);
      }
      const marks = mesh(
        drum,
        new T.CylinderGeometry(8.73, 8.73, 12, 96, 1, true),
        new T.MeshBasicMaterial({
          map: new T.CanvasTexture(scale),
          transparent: true,
          depthWrite: false,
        }),
        0,
        0,
        6.3,
      );
      marks.rotation.x = -Math.PI / 2;
      mesh(body, new T.BoxGeometry(27, 0.18, 0.12), dark, 75, 0, z + 6.7);
    }
  }

  function addPost() {
    const h = a.postHolder;
    mesh(holder, holderBody(h, real), anodized);
    if (real) marking(holder, h + " mm", 13, 0, -12.4, h - 9);
    const knob = new T.Group();
    knob.position.set(10, 0, h - 10);
    knob.rotation.y = Math.PI / 2;
    holder.add(knob);
    mesh(knob, ring(3, 0, 7), steel);
    mesh(knob, ring(7.7, 3, 8.5, real), black, 0, 0, 5);
    mesh(knob, ring(6.7, 3, 1), anodized, 0, 0, 13);
    bolt(knob, 0, 0, 12.8, 4.4, 1.6, black);
    const shaft = finish(
      real ? 0xe4e4e3 : 0xb7b7b6,
      0.84,
      0.48,
      real,
      "turned",
    );
    if (shaft instanceof T.MeshStandardMaterial) {
      polished = shaft;
      shaft.bumpScale = 0.008;
    }
    mesh(post, ring(6.35, 2, a.post), shaft, 0, 0, -a.post);
    if (!a.optic && !a.role) mesh(post, ring(2, 0, 5), steel);
    if (real) {
      const hole = mesh(
        post,
        new T.CircleGeometry(1.65, 32),
        dark,
        0,
        -6.36,
        -6,
      );
      hole.rotation.x = Math.PI / 2;
      const lip = mesh(
        post,
        new T.TorusGeometry(1.73, 0.14, 8, 36),
        steel,
        0,
        -6.35,
        -6,
      );
      lip.rotation.x = Math.PI / 2;
    }
  }

  function addSource() {
    const light = lightFor(a);
    function barrel(
      x: number,
      radius: number,
      bore: number,
      length: number,
      material: T.Material,
      grip = false,
      parent = optic,
    ) {
      const profile = ring(radius, bore, length, grip && real);
      mesh(parent, profile, material, x).rotation.y = Math.PI / 2;
    }
    barrel(-57, 11.9, 0, 54, anodized);
    barrel(-62, 9, 0, 5, black, true);
    barrel(-65, 6, 0, 3, steel);
    barrel(-67, 5.3, 3, 2, anodized);
    barrel(-54, 12, 11, 1, steel);
    barrel(-16, 15.2, 12, 11, black, false, mount);
    barrel(-5, 12.15, 6.1, 4, anodized, true);
    barrel(-1, 11, 6, 1, steel);
    barrel(-2.9, 9, 6.1, 2.7, dark);
    mesh(
      optic,
      new T.CircleGeometry(6.1, 48),
      finish(0x121f25, 0.65, 0.16, real),
      -2.85,
    ).rotation.y = Math.PI / 2;
    mesh(
      optic,
      new T.CircleGeometry(light.diameterMm / 2, 40),
      new T.MeshBasicMaterial({
        color: output(light) ? spectrum(light.wavelengthNm).color : 0x101419,
      }),
      -2.75,
    ).rotation.y = Math.PI / 2;
    mesh(
      mount,
      plate(rounded(-16, -8, 22, 16, 2), 13.5, edge),
      black,
      0,
      0,
      -25.4,
    );
    if (real) {
      marking(optic, light.wavelengthNm + " nm", 20, -35, 0, 11.96, "top");
      for (const y of [-5, 5]) bolt(mount, 1, y, -13, 2.4, 2.6, steel);
    }
  }

  function addPhotonModule() {
    const crystal = a.optic === "SPDC",
      camera = a.optic === "TimeCamera";
    const half = camera ? 19 : 15;
    const depth = crystal ? 20 : camera ? 47 : 29;
    const housing = rounded(-half, -half, half * 2, half * 2, 3);
    const port = photonPort.radiusMm;
    housing.holes.push(bore(port + 0.5));
    face(plate(housing, depth, edge), anodized, 0, 10, 0, optic);
    mesh(
      mount,
      plate(rounded(-12, -9, 24, 18, 2), 25.4 - half, edge),
      black,
      0,
      0,
      -25.4,
    );
    face(ring(11, port, 6, true), black, 0, 14, 0, optic);
    face(ring(8, port, 1), steel, 0, 14.2, 0, optic);
    face(
      ring(6.3, 0, 1),
      finish(
        crystal ? 0x7d56ae : camera ? 0x259565 : 0x542744,
        0.42,
        0.2,
        real,
      ),
      0,
      1,
      0,
      optic,
    );
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        face(
          ring(1.6, 0.7, 1),
          steel,
          x * (half - 3),
          10.6,
          z * (half - 3),
          optic,
        );
    if (crystal) face(ring(11, 6, 4), brass, 0, -9, 0, optic);
    else {
      face(ring(6.6, 0, 1), dark, 0, 10 - depth, 0, optic);
      for (let y = -5; y > 12 - depth; y -= 3)
        mesh(
          optic,
          new T.BoxGeometry(half * 2 - 5, 1.4, 1.4),
          black,
          0,
          y,
          half + 0.6,
        );
      face(ring(4, 2, 7, true), steel, 0, 10 - depth, 0, optic);
    }
    if (real)
      marking(
        optic,
        crystal ? "ppKTP" : camera ? "TIME TAG" : "InGaAs",
        20,
        0,
        3,
        half + 0.05,
        "top",
      );
  }
  function addSensor() {
    const sample = a.role === "Sample" || a.optic === "GhostLeaf";
    const port = sample ? sampleClearRadiusMm : diodeRadiusMm;
    mesh(
      mount,
      plate(rounded(-9, -5, 18, 16, 1.2), 12, edge),
      black,
      0,
      0,
      -25.4,
    );
    if (sample) {
      mesh(mount, ring(16, port, 9), black, 0, -4, 0).rotation.x = -Math.PI / 2;
      mesh(mount, ring(13.8, port, 1), steel, 0, -4.2, 0).rotation.x =
        -Math.PI / 2;
      if (a.leaf || a.optic === "GhostLeaf") return addLeaf();
      mesh(
        optic,
        new T.CircleGeometry(port, 80),
        finish(0x74b5b7, 0.42, 0.24, real),
      ).rotation.x = Math.PI / 2;
    } else if (a.role === "Balanced detector") {
      const {
        widthMm: w,
        heightMm: h,
        frontMm,
        diskYMm,
        depthMm,
        spacingMm,
        collarRadiusMm,
        rimRadiusMm,
        rimProjectionMm,
        radiusMm,
      } = balancedReceiver;
      const front = diskYMm + frontMm;
      face(
        plate(rounded(-w / 2, -h / 2, w, h, 2), depthMm, edge),
        anodized,
        0,
        front + depthMm,
        0,
        optic,
      );
      for (const x of [-spacingMm / 2, spacingMm / 2]) {
        face(
          ring(collarRadiusMm, radiusMm, frontMm, real),
          black,
          x,
          front,
          0,
          optic,
        );
        face(
          ring(rimRadiusMm, radiusMm, 1),
          steel,
          x,
          diskYMm + 1 - rimProjectionMm,
          0,
          optic,
        );
        face(
          new T.CircleGeometry(radiusMm, 64),
          finish(0x243065, 0.5, 0.14, real),
          x,
          diskYMm,
          0,
          optic,
        );
        if (real) {
          marking(
            optic,
            x > 0 ? "+" : "−",
            9,
            Math.sign(x) * 9,
            front - 0.05,
            0,
          );
          for (const z of [-14.5, 14.5])
            face(
              ring(1.7, 0.9, 1),
              steel,
              Math.sign(x) * (w / 2 - 4),
              front + 0.3,
              z,
              optic,
            );
        }
      }
      // Two monitor outputs and a differential RF output share one enclosure.
      for (const x of [-spacingMm / 2, 0, spacingMm / 2]) {
        mesh(optic, ring(6, 1, 2), black, x, 3, h / 2);
        mesh(optic, ring(4.8, 3.8, 10), steel, x, 3, h / 2 + 1);
        mesh(
          optic,
          ring(3.8, 1, 6),
          finish(0xe5dfcf, 0, 0.6, real),
          x,
          3,
          h / 2 + 1,
        );
        mesh(optic, ring(1, 0.5, 8), brass, x, 3, h / 2 + 1);
      }
      if (real) marking(optic, "Si", 23, 0, -6, h / 2 + 0.05, "top");
    } else {
      const {
        widthMm: w,
        heightMm: h,
        depthMm,
        frontMm,
        collarRadiusMm,
        rimRadiusMm,
        rimProjectionMm,
      } = receiverFor(a);
      const head = a.optic === "Photodiode" ? optic : mount;
      mesh(
        head,
        plate(rounded(-w / 2, -h / 2, w, h, 3), depthMm, edge),
        anodized,
        0,
        frontMm + depthMm,
      ).rotation.x = Math.PI / 2;
      mesh(
        head,
        ring(collarRadiusMm, port, frontMm + 0.4, real),
        black,
      ).rotation.x = -Math.PI / 2;
      mesh(
        head,
        ring(rimRadiusMm, port, 1.4),
        steel,
        0,
        -rimProjectionMm,
      ).rotation.x = -Math.PI / 2;
      mesh(
        optic,
        new T.CircleGeometry(port, 48),
        finish(0x253361, 0.6, 0.1, real),
      ).rotation.x = Math.PI / 2;
      mesh(head, ring(3.2, 1.6, 7), brass, -12, 18, 18);
      if (real) {
        const label = "PD  " + (a.role?.slice(-1) ?? "Si");
        marking(head, label, 17, 4, 17, 18.05, "top");
        for (const x of [-15, 15])
          for (const z of [-14, 14])
            mesh(head, ring(1.7, 0.9, 1), steel, x, 5.2, z).rotation.x =
              -Math.PI / 2;
      }
    }
  }

  function addLeaf() {
    if (a.sorghum) {
      // A section of a grass blade with nearly parallel longitudinal veins.
      const blade = rounded(-14, -17, 28, 46, 0.8);
      const strip = new T.Group();
      strip.rotation.y = sorghumTilt;
      optic.add(strip);
      face(
        plate(blade, 0.09, 0),
        finish(0x548531, 0, 0.78, real),
        0,
        0.09,
        0,
        strip,
      );
      const vein = finish(0x94ac4c, 0, 0.78, real);
      for (let x = -13; x <= 13; x++)
        mesh(strip, ring(x === 0 ? 0.34 : 0.07, 0, 46), vein, x, 0.04, -17);
      return;
    }
    // OCT scans vertically across the midrib. Turn the leaf before the mount's yaw.
    if (a.leaf) optic.rotation.set(0, Math.PI / 2, 0, "ZYX");
    const blade = new T.Shape();
    blade.moveTo(0, -16);
    blade.bezierCurveTo(-17, -11, -16, 5, 0, 21);
    blade.bezierCurveTo(16, 5, 17, -11, 0, -16);
    face(
      plate(blade, 0.18, 0),
      finish(0x4b822f, 0, 0.78, real),
      0,
      0.18,
      0,
      optic,
    );
    const vein = finish(0x90ad4a, 0, 0.75, real);
    mesh(optic, ring(0.35, 0, 36), vein, 0, 0.21, -19);
    for (const side of [-1, 1])
      for (let z = -11; z < 11; z += 4) {
        const length = 11 - 0.045 * (z + 2) ** 2;
        mesh(optic, ring(0.12, 0, length), vein, 0, -0.02, z).rotation.y =
          side * 1.05;
      }
  }

  function addScreen() {
    mesh(mount, new T.BoxGeometry(33, 5, 50), black, 0, -3, 0);
    mesh(
      optic,
      new T.BoxGeometry(screenWidthMm, 1, screenWidthMm),
      finish(0xffffff, 0, 0.8, false),
      0,
      -0.5,
      0,
    );
  }

  function addSplitter() {
    const cube = new T.MeshPhongMaterial({
      color: 0xb9d7de,
      shininess: 120,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });
    mesh(optic, new T.BoxGeometry(cubeWidthMm, cubeWidthMm, cubeWidthMm), cube);
    mesh(
      optic,
      new T.BoxGeometry(35, 0.12, 25),
      new T.MeshPhongMaterial({
        color: 0x82acc2,
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
      }),
    ).rotation.z = Math.PI / 4;
    for (const z of [-16, 16])
      mesh(
        mount,
        plate(rounded(-17.7, -17.7, 35.4, 35.4, 2), 7, edge),
        black,
        0,
        0,
        z - 3.5,
      );
    for (const x of [-16, 16])
      for (const y of [-16, 16]) {
        mesh(mount, new T.BoxGeometry(4, 4, 26), black, x, y, 0);
        if (real) bolt(mount, x * 0.88, y * 0.88, 19.5, 1.9, 1, steel);
      }
    if (real) marking(mount, "50 / 50", 16, 0, 0, 19.55, "top");
    mesh(mount, ring(10, 0, 6), black, 0, 0, -25.4);
  }

  function face(
    g: T.BufferGeometry,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    parent = mount,
  ) {
    const item = mesh(parent, g, m, x, y, z);
    item.rotation.x = Math.PI / 2;
    return item;
  }

  function addMirror() {
    const sides = 192;
    const front = new T.Group(),
      glass = new T.Group();
    // Both parts tilt about the reflecting plane. Keep the lip flush so it
    // doesn't clip the mirror or appear in its reflection at grazing angles.
    front.position.y = glass.position.y = -mirrorOffsetMm;
    mount.add(front);
    optic.add(glass);
    tilting.push(front, glass);
    const body = real ? finish(0x33312f, 0.28, 0.66, real, "blasted") : null;
    const rear = mirrorOffsetMm - 7.3;
    face(mirrorFront(edge, sides, rear), body ?? black, 0, rear, 0, front);
    face(
      mirrorBack(edge, sides),
      body ?? anodized,
      0,
      mirrorMount.back.depth / 2,
      0,
    );
    for (const [x, z] of [
      [-20, 13],
      [13, -20],
      [-20, -20],
    ]) {
      const adjustable = x > 0 || z > 0;
      // The shaft passes through the collar and seats inside the knob at y = 11.
      const end = adjustable ? 12 : 8;
      face(ring(3.25, 0, end + 8), steel, x, end, z);
      if (adjustable) {
        face(ring(4.6, 3.2, 5), brass, x, 9, z);
        const knob = addKnob(mount, z > 0 ? "pitchRad" : "yawRad", 0, 7);
        knob.position.set(x, 20, z);
        face(ring(7, 0, 9, real), black, 0, 0, 0, knob);
        face(ring(5.8, 2, 1.2), anodized, 0, 1, 0, knob);
        mesh(knob, new T.BoxGeometry(0.8, 2.4, 1.8), steel, 0, 0, 6);
      }
      face(ring(3.35, 1.6, 1), anodized, x, 0.6, z, front);
      face(new T.CircleGeometry(1.7, 6), dark, x, 0.34, z, front);
    }
    face(
      ring(mirrorMount.rimRadiusMm, 12.76, 1.15, false, sides),
      anodized,
      0,
      1.15,
      0,
      front,
    );
    face(ring(13.1, 11.9, 1.2, false, sides), black, 0, 7.2, 0, front);
    if (real) mesh(front, ring(2.2, 1.25, 1.1), dark, 0, 4, 15.7);
    const gold = a.optic === "PF10-03-M01";
    const radius = 12.45;
    const disk = new T.CircleGeometry(radius, sides);
    const substrate = new T.LatheGeometry(
      [
        new T.Vector2(0, 0),
        new T.Vector2(radius, 0),
        new T.Vector2(12.7, 0.25),
        new T.Vector2(12.7, 5.75),
        new T.Vector2(radius, 6),
        new T.Vector2(radius, 5.9),
        new T.Vector2(0, 5.9),
      ],
      sides,
    ).rotateX(Math.PI / 2);
    face(substrate, steel, 0, 6, 0, glass);
    const coating = finish(gold ? 0xffc15b : 0xd0dfed, 0.94, 0.09, real);
    // Only a live reflection needs a translucent coating. In previews the
    // opaque face reflects the studio and hides the machined substrate.
    if (real && view === "table") {
      // Only the main perspective camera sees this layer. Reflections stop at one bounce.
      const mirror = new Reflector(disk, {
        color: gold ? 0xf6b858 : 0xb9bdc1,
        textureWidth: 768,
        textureHeight: 768,
        multisample: 0,
      });
      mirror.layers.set(1);
      mirror.camera.layers.enable(2);
      // Glass draws the opaque scene twice. Both passes see the same reflection.
      const capture = mirror.onBeforeRender;
      let frame = -1;
      mirror.onBeforeRender = function (renderer, scene, ...args) {
        if (frame === scene.userData.frame) return;
        frame = scene.userData.frame;
        capture.call(this, renderer, scene, ...args);
      };
      mirror.rotation.x = Math.PI / 2;
      glass.add(mirror);
      coating.transparent = true;
      coating.opacity = 0.24;
      coating.emissiveIntensity = 1 / coating.opacity;
      // Separate the two depth values without shifting the coating's outline.
      coating.polygonOffset = true;
      coating.polygonOffsetUnits = -2;
      coating.depthWrite = false;
    }
    face(disk, coating, 0, 0, 0, glass);
    // An offset plate puts the reflecting surface over the post.
    if (centeredMirror(a))
      mesh(
        mount,
        plate(rounded(-10, -23, 20, 31, 2), 5, edge),
        black,
        0,
        0,
        -offset(a),
      );
  }

  function addGalvo(silver: T.Material) {
    // At nominal 90° deflection the bracket's open sides face both beams.
    const adapter = part("adapter", mount);
    adapter.rotation.z = Math.PI / 4;
    const body = part("scanner", adapter);
    const {
      bracketMm: size,
      axisMm,
      motorMm,
      rightMm: right,
      backMm: back,
    } = galvo;
    const foot = -axisMm,
      jaw = foot + galvo.bracketHeightMm - 20,
      top = foot + galvo.lengthMm;
    const left = right - size,
      front = back - size;
    const cx = left + size / 2,
      cy = front + size / 2;
    // The M4 thread in the foot is offset from the optical axis.
    const pad = rounded(-10, -10, 28, 26, 2);
    pad.holes.push(bore(3.9, 32, cx, cy));
    mesh(
      adapter,
      plate(pad, offset(a) + foot, edge),
      anodized,
      0,
      0,
      -offset(a),
    );
    const screw = part("fastener", adapter);
    screw.rotation.x = Math.PI;
    bolt(screw, cx, -cy, axisMm + 4, 3.5, 4, steel);
    mesh(screw, ring(2, 0, 4), steel, cx, -cy, axisMm);
    // Both mounting faces have an M4 post thread and two M3 holes.
    const base = rounded(
      left + edge,
      front + edge,
      size - 2 * edge,
      size - 2 * edge,
      0.6,
    );
    const web = rounded(-jaw, front, jaw - foot - 5, size, 0.4);
    for (const [x, y, z, r] of [
      [size / 2, size / 2, galvo.bracketHeightMm / 2, 2],
      [16.5, 19.5, 35, 1.5],
      [27.5, 10.5, 24, 1.5],
    ]) {
      base.holes.push(bore(r + edge, 32, right - x, back - y));
      web.holes.push(bore(r, 32, -foot - z, back - y));
    }
    mesh(body, plate(base, 5, edge), black, 0, 0, foot);
    mesh(body, plate(web, 5, 0), black, right - 5, 0, 0).rotation.y =
      Math.PI / 2;
    for (const sign of [-1, 1]) {
      const fillet = new T.Shape();
      fillet.moveTo(-5, 0);
      fillet.lineTo(0, 0);
      fillet.lineTo(0, sign * 5);
      fillet.quadraticCurveTo(0, 0, -5, 0);
      face(
        plate(fillet, size, 0),
        black,
        right - 5,
        back,
        sign < 0 ? jaw : foot + 5,
        body,
      );
    }

    // Split jaws around the stationary barrel, with a transverse cap screw.
    for (const side of [-1, 1]) {
      const shape = new T.Shape();
      const x = side < 0 ? left + edge : right - edge;
      const angle = Math.acos(side / (11 + edge));
      shape.moveTo(side, front + edge);
      shape.lineTo(x, front + edge);
      shape.lineTo(x, back - edge);
      shape.lineTo(side, back - edge);
      shape.absarc(0, 0, 11 + edge, angle, -angle, side > 0);
      shape.closePath();
      mesh(body, plate(shape, 20, edge), black, 0, 0, jaw);
    }
    const clamp = part("fastener", body);
    clamp.position.set(left, 16, jaw + 10);
    clamp.rotation.y = -Math.PI / 2;
    mesh(clamp, ring(2, 0, 19), steel, 0, 0, -19);
    mesh(clamp, ring(4.3, 3.5, 0.8), dark);
    bolt(clamp, 0, 0, 0, 3.5, 1, steel);
    mesh(body, ring(10, 3, 1.5), anodized, 0, 0, 14.5);
    mesh(body, ring(11, 0, top - 38.5), steel, 0, 0, 16);
    mesh(body, ring(motorMm / 2, 0, 22.5), anodized, 0, 0, top - 22.5);
    mesh(body, ring(motorMm / 2 + 0.1, 0, 1.1), steel, 0, 0, top - 21.5);
    mesh(
      body,
      new T.CircleGeometry(12, 48),
      finish(0x9b3730, 0.12, 0.6, real),
      0,
      0,
      top + 0.01,
    );

    // Only the shaft, hub and chamfered mirror turn with the scan angle.
    const w = galvo.mirrorWidthMm / 2,
      h = galvo.mirrorHeightMm / 2,
      c = galvo.chamferMm;
    mesh(optic, ring(2.6, 0, 16 - h), steel, 0, 0, h);
    mesh(optic, ring(4.3, 0, 3.5), anodized, 0, 0, h);
    face(ring(1.3, 0.7, 0.8), steel, 0, -4, h + 1.7, optic);
    const mirror = new T.Shape();
    mirror.moveTo(-w + c, -h);
    mirror.lineTo(w - c, -h);
    mirror.lineTo(w, -h + c);
    mirror.lineTo(w, h - c);
    mirror.lineTo(w - c, h);
    mirror.lineTo(-w + c, h);
    mirror.lineTo(-w, h - c);
    mirror.lineTo(-w, -h + c);
    mirror.closePath();
    face(
      plate(mirror, galvo.thicknessMm, 0),
      steel,
      0,
      galvo.thicknessMm,
      0,
      optic,
    );
    face(new T.ShapeGeometry(mirror), silver, 0, -0.01, 0, optic);
  }
  function addSpectral() {
    if (a.optic === "Diffuser" || a.optic === "Window") return addMicroscopy();
    const silver = finish(0xd0e2ee, 0.82, 0.13, real);
    if (a.optic === "Galvo" && !a.verticalScan) return addGalvo(silver);
    const glass = new T.MeshPhongMaterial({
      color: 0x9bd9e8,
      transparent: true,
      opacity: 0.46,
      shininess: 110,
    });
    const block = (
      parent: T.Group,
      w: number,
      d: number,
      h: number,
      x: number,
      y: number,
      z: number,
      m: T.Material = black,
    ) => mesh(parent, new T.BoxGeometry(w, d, h), m, x, y, z);
    block(mount, 15, 12, 10, 0, 0, -20.4);
    if (a.optic === "Galvo") {
      block(mount, 65, 28, 5, 21, 3, -17);
      block(mount, 21, 31, 31, 28, 2, 0);
      for (const [x, r, l, m] of [
        [9, 2, 10, steel],
        [17, 11, 45, anodized],
        [50, 15, 24, black],
        [71, 15.2, 1, steel],
      ] as const)
        mesh(mount, ring(r, 0, l), m, x).rotation.y = Math.PI / 2;
      block(
        optic,
        galvo.mirrorWidthMm,
        galvo.thicknessMm,
        galvo.mirrorHeightMm,
        0,
        galvo.thicknessMm / 2,
        0,
        silver,
      );
    } else if (a.optic === "DM" || a.optic === "Shack") {
      const dm = a.optic === "DM";
      const radius = dm ? dmRadiusMm : 5;
      block(mount, 38, 36, 6, 0, 14, -18);
      block(optic, 38, 34, 32, 0, 19, 0, anodized);
      face(ring(15, radius, 3), black, 0, 2, 0, optic);
      face(ring(radius, 0, 1), dm ? silver : dark, 0, 1, 0, optic);
      if (!dm)
        block(
          optic,
          shackSensor.widthMm,
          0.2,
          shackSensor.heightMm,
          0,
          -0.1,
          0,
          glass,
        );
      for (const i of [-1, 1])
        for (const j of [-1, 1])
          face(ring(1.7, 0.8, 1.5), steel, 15 * i, 2, 12 * j, optic);
      for (let x = -12; x <= 12; x += 6)
        block(optic, 2, 24, 0.5, x, 19, 16, dark);
      face(ring(6, 4, 7), steel, 0, 43, 0, optic);
      if (dm)
        for (const sign of [-1, 1]) {
          const dial = addKnob(mount, sign > 0 ? "pitchRad" : "yawRad", 0, 5);
          dial.position.set(12 * sign, 48, -10 * sign);
          face(ring(2.5, 0, 9), steel, 0, -6, 0, dial);
          face(ring(5, 0, 8, real), anodized, 0, 0, 0, dial);
          face(ring(4, 1.5, 1), steel, 0, 1, 0, dial);
        }
    } else if (a.optic === "DelayMirror") {
      block(mount, 124, 10, 35, 0, 9, 0);
      const { widthMm, heightMm } = delayMirror;
      block(optic, widthMm, 4, heightMm, 0, 2, 0, silver);
      for (const x of [-52, 52])
        for (const z of [-14, 14]) face(ring(2, 1, 2), steel, x, 4, z);
    } else if (a.optic === "Probe" || a.optic === "Reference") {
      face(ring(16, 12, 10), black, 0, 13, 0);
      face(ring(12, 9, 31, true), anodized, 0, 30, 0, optic);
      face(ring(9, 0, 3), glass, 0, 3, 0, optic);
      face(ring(11, 0, 4), steel, 0, 31, 0, optic);
      face(ring(5, 1.5, 10, true), steel, 0, 40, 0, optic);
    } else if (
      a.optic === "Coupler" ||
      a.optic === "Spectrometer" ||
      a.optic === "SLD"
    ) {
      const hub = a.optic === "Coupler",
        w = hub ? 34 : 52,
        d = hub ? 42 : 66;
      block(mount, w + 4, d, 4, 0, 0, -17);
      block(optic, w, d, 31, 0, 0, 0, anodized);
      block(optic, w + 0.5, d + 0.5, 2, 0, 0, 15, black);
      for (const i of [-1, 1])
        for (const j of [-1, 1])
          bolt(optic, i * (w / 2 - 4), j * (d / 2 - 4), 16, 1.6, 0.8, steel);
      if (hub)
        for (const x of [-8, 8]) face(ring(4, 1, 58), steel, x, 29, 0, optic);
      else {
        face(ring(5, 1.5, 9), steel, 0, -32, 0, optic);
        for (let i = -3; i <= 3; i++)
          block(optic, 2, 30, 0.6, 5 * i, 3, 16, dark);
        face(ring(2, 0, 1), finish(0x43ac8b, 0, 0.5, real), 16, -33, 0, optic);
      }
    } else if (a.optic === "Eye") {
      block(mount, 36, 55, 5, 0, -22, -18);
      face(ring(18, 14, 46), glass, 0, -1, 0, optic);
      for (const y of [0, -44]) {
        face(ring(18, 12, 5, true), anodized, 0, y, 0, optic);
        face(ring(12, 0, 3), glass, 0, y, 0, optic);
      }
      block(
        optic,
        22,
        0.6,
        21,
        0,
        -retinaDistanceMm,
        0,
        finish(0x995140, 0.1, 0.7, real),
      );
      block(optic, 19, 0.3, 17, 0, -21.5, 0, glass);
    } else if (a.optic === "Wheel") {
      const disk = new T.Shape();
      disk.absarc(0, 0, 37, 0, 2 * Math.PI, false);
      const wheel = part("wheel", optic);
      wheel.position.z = 25;
      positionOptic = (data) => {
        wheel.rotation.y = ((data.wheelD ?? 0) * 2 * Math.PI) / 7;
      };
      for (let i = 0; i < 7; i++) {
        const angle = (i * 2 * Math.PI) / 7,
          x = 25 * Math.sin(angle),
          z = -25 * Math.cos(angle);
        disk.holes.push(bore(wheelRadiusMm, 32, x, z));
        if (i) face(ring(wheelRadiusMm, 0, 2), glass, x, 1, z, wheel);
      }
      face(plate(disk, 6, edge), anodized, 0, 3, 0, wheel);
      face(ring(2, 0, 1), steel, 0, -3, -12, wheel);
      block(mount, 9, 8, 48, 23, 11, 4);
      for (const z of [-19, 25]) block(mount, 32, 8, 8, 12, 11, z);
      block(mount, 12, 10, 7, 0, 5, -19);
      face(ring(6, 2, 15, true), steel, 0, 8, 25);
    } else if (a.optic === "PBS" || a.optic === "Compensator") {
      block(mount, 32, 32, 6, 0, 0, -15);
      block(optic, 25, 25, 25, 0, 0, 0, glass).rotation.z =
        a.optic === "PBS" ? Math.PI / 4 : 0;
      if (a.optic === "PBS") block(optic, 35, 0.5, 25, 0, 0, 0, glass);
      else
        for (const y of [-12, 0, 12])
          face(ring(14, compensatorRadiusMm, 2), black, 0, y, 0);
    } else if (
      a.optic === "Flip" ||
      isPlate(a.optic) ||
      a.optic === "Pickoff"
    ) {
      const flip = a.optic === "Flip";
      block(mount, 35, 15, 6, 0, 0, -17);
      face(ring(17, plateRadiusMm, 8, true), anodized, 0, 6, 0, optic);
      face(
        ring(plateRadiusMm, 0, flip ? 4 : 1),
        flip ? silver : glass,
        0,
        flip ? 4 : 0,
        0,
        optic,
      );
      if (isPlate(a.optic)) {
        // Matching index marks on both faces follow the physical axis.
        for (const x of [-14.5, 14.5])
          block(optic, 4, 8.2, 1.4, x, 2, 0, steel);
        positionOptic = (data) =>
          optic.rotation.set(
            0,
            -((data.plateDeg ?? 0) * Math.PI) / 180,
            data.rotationRad,
            "ZYX",
          );
      }
      if (flip)
        mesh(mount, ring(4, 0, 40), steel, -20, 0, -15).rotation.y =
          Math.PI / 2;
    } else if (a.optic === "Knife" || a.optic === "Roof") {
      const roof = a.optic === "Roof",
        w = prism.halfWidthMm,
        h = prism.heightMm;
      const y = roof ? -6 : 0;
      mesh(
        mount,
        plate(rounded(-22, y - 15, 44, 30, 2), 5, edge),
        anodized,
        0,
        0,
        -17.5,
      );
      for (const sign of [-1, 1]) {
        bolt(mount, sign * 19, y + 10, -12.5, 2, 2, steel);
        block(mount, 2, 9, 5, sign * 19, y - 5, -10);
      }
      if (!roof) {
        const shape = new T.Shape();
        shape.moveTo(0, -w / 2);
        shape.lineTo(w, w / 2);
        shape.lineTo(-w, w / 2);
        shape.closePath();
        mesh(optic, plate(shape, h, 0), glass, 0, 0, -h / 2);
      } else block(mount, 2 * w, 3, h, 0, 3.7, 0);
      for (const sign of [-1, 1]) {
        const angle = ((roof ? -1 : 1) * sign * Math.PI) / 4;
        const arm = part("face", optic);
        arm.rotation.z = angle;
        arm.position.set((sign * w) / 2, roof ? -w / 2 : 0, 0);
        if (roof) block(arm, w * Math.SQRT2, 2.4, h, 0, 1.2, 0, glass);
        block(arm, w * Math.SQRT2, 0.08, h, 0, -0.04, 0, silver);
      }
    } else if (a.optic === "Camera") {
      block(mount, 30, 26, 4, 0, -8, -16);
      mesh(
        optic,
        plate(rounded(-15, -12, 30, 24, 2), 28, edge),
        anodized,
        0,
        -13,
        -14,
      );
      face(ring(12, 8, 10, true), black, 0, 9, 0, optic);
      face(ring(8, 0, 1), dark, 0, 0, 0, optic);
      const pitch = pixelPitch(a);
      block(
        optic,
        sensor.columns * pitch,
        0.3,
        sensor.rows * pitch,
        0,
        0,
        0,
        glass,
      );
      for (const x of [-12, 12])
        for (const z of [-11, 11])
          face(ring(1.3, 0.7, 1), steel, x, 0, z, optic);
      if (real) marking(optic, "CMOS", 19, 0, -25.1, 4);
    } else {
      const { halfMm: h, clearHalfMm: r } = spectralFrame;
      const frame = rounded(-h, -h, 2 * h, 2 * h, 2);
      frame.holes.push(rounded(-r, -r, 2 * r, 2 * r, 0.6));
      face(plate(frame, 7, edge), anodized, 0, 3.5, 0);
      for (const x of [-14, 14])
        for (const z of [-14, 14]) face(ring(1.6, 0.8, 1), steel, x, -3.5, z);
      if (a.optic === "Cylinder") {
        const cross = new T.Shape();
        cross.moveTo(-2, -12);
        cross.lineTo(1, -12);
        cross.quadraticCurveTo(4, 0, 1, 12);
        cross.lineTo(-2, 12);
        cross.closePath();
        const body = mesh(optic, plate(cross, 24, 0, 32), glass);
        body.geometry.center();
        body.rotation.set(Math.PI / 2, 0, Math.PI / 2, "ZXY");
      } else if (a.optic === "Grating") {
        block(optic, 25, 2, 25, 0, 0, 0, glass);
        if (real)
          for (let x = -11; x <= 11; x += 0.7)
            block(optic, 0.055, 0.06, 2 * r, x, 1, 0, silver);
      } else {
        const stop = (24 - slitHeightMm) / 2;
        for (const sign of [-1, 1])
          block(
            optic,
            24,
            0.8,
            stop,
            0,
            0,
            (sign * (slitHeightMm + stop)) / 2,
            steel,
          );
        const blades = [-1, 1].map(() =>
          block(optic, 12, 0.8, slitHeightMm, 0, 0, 0, steel),
        );
        positionOptic = (data) => {
          const x = 6 + slitWidth(data) / 2;
          blades[0].position.x = -x;
          blades[1].position.x = x;
        };
        mesh(mount, ring(4, 0, 7, true), steel, 0, 0, h);
      }
    }
  }
  function addMicroscopy() {
    const limits = band(a);
    const glass = new T.MeshPhongMaterial({
      color:
        a.optic === "Diffuser"
          ? 0xeeeeea
          : a.optic === "ND"
            ? 0x222533
            : a.optic === "Dichroic"
              ? 0xcb78cb
              : limits
                ? spectrum((limits[0] + limits[1]) / 2).color
                : 0x49d5a5,
      transparent: true,
      opacity: a.optic === "Slide" ? 0.3 : 0.65,
      shininess: 100,
    });
    if (a.optic === "Slide") return addSlide(glass);
    const r =
      a.optic === "Pinhole"
        ? pinholeUm(a) / 2000
        : (apertureFor(a)?.clearMm ?? 0);
    const foot = rounded(-7.5, -6, 15, 12, 1);
    mesh(mount, plate(foot, 12, edge), black, 0, 0, -offset(a));
    if (a.optic === "Isolator") {
      face(ring(15, r, 30), black, 0, 15, 0, optic);
      for (const y of [-14, 17])
        face(ring(12, r, 3, true), anodized, 0, y, 0, optic);
      face(ring(r, 0, 1), glass, 0, 0.5, 0, optic);
      if (real) marking(optic, "OUT", 9, 0, -17.05, -6);
    } else if (isObjective(a.optic)) {
      const { frontMm, lengthMm, workingDistanceMm, pupilMm, na, stripe } =
        objectives[a.optic];
      const rear = lengthMm - frontMm;
      const clear = na * workingDistanceMm,
        pupil = pupilMm / 2;
      const shoulder = Math.min(14, frontMm - 8);
      const nose = Math.min(8, frontMm - 12);
      const band = frontMm - nose - 2;
      const layer = (g: T.BufferGeometry, m: T.Material, y: number) =>
        face(g, m, 0, y, 0, optic);
      layer(ring(16, pupil, rear - 9 + shoulder), steel, rear - 9);
      layer(ring(13, pupil, 9, real), anodized, rear);
      layer(ring(14, pupil, band - shoulder), anodized, -shoulder);
      layer(ring(14.2, pupil, 2), finish(stripe, 0.4, 0.3, real), -band);
      layer(ring(11, clear, nose), steel, nose - frontMm);
      layer(ring(clear, 0, nose), glass, nose - frontMm);
      layer(ring(pupil, 0, 9), glass, rear);
      face(ring(19, 16, 14), black, 0, 7, 0);
      mesh(mount, ring(3, 0, 6), brass, 0, 0, 17);
    } else if (a.optic === "Dichroic" || a.optic === "Channel") {
      const frame = rounded(-21, -16, 42, 32, 2);
      const w = dichroicHalfWidthMm;
      frame.holes.push(rounded(-w, -r, 2 * w, 2 * r, 1));
      face(plate(frame, 6, edge), black, 0, 3, 0);
      mesh(optic, new T.BoxGeometry(35.6, 1.05, 25.2), glass);
    } else if (a.optic === "Pinhole") {
      face(ring(pinholeMountRadiusMm, 10, 12), black, 0, 6, 0);
      face(ring(11, 7, 4), steel, 0, 2, 0);
      face(turnedRing(9, r, 0.8), anodized, 0, 0.4, 0, optic);
      for (const angle of [0, Math.PI / 2]) {
        const knob = addKnob(mount, angle ? "offsetUm" : "verticalUm", 29, 5);
        knob.rotation.y = angle;
        mesh(knob, ring(3, 0, 7), brass, 0, 0, 16);
        mesh(knob, ring(5, 0, 7, real), steel, 0, 0, 22);
        mesh(knob, new T.BoxGeometry(0.6, 3, 0.2), dark, 0, 2.5, 29);
      }
    } else {
      const t =
        a.optic === "ND" || a.optic === "Window"
          ? ndThicknessMm
          : a.optic === "Excitation"
            ? 5
            : 3.5;
      face(ring(16, r, 9), black, 0, 4.5, 0);
      face(ring(12.5, 0, t), glass, 0, t / 2, 0, optic);
      face(ring(13, 11.6, 1.5), anodized, 0, -3.3, 0);
    }
  }

  function addSlide(glass: T.Material) {
    // The deck center is the anchor. Two DRV3 drives point right and one faces the user.
    const fasten = baseFasteners();
    const foot = rounded(-30, -82, 112, 112, 4);
    for (const [x, y] of [
      [75, 0],
      [75, -50],
      [0, -75],
      [50, -75],
    ]) {
      foot.holes.push(bore(4, 36, x, y));
      fasten(x, y, 7.1);
    }
    for (const x of [-25, 76])
      for (const y of [-76, 25]) foot.holes.push(bore(4, 36, x, y));
    mesh(mount, plate(foot, 7.1, edge), anodized);
    const housing = rounded(-30, -57, 87, 87, 3);
    mesh(mount, plate(housing, 46, edge), black, 0, 0, 7.1);
    mesh(mount, plate(housing, 4.6, edge), anodized, 0, 0, 53.3);
    for (const x of [-26, 53])
      for (const y of [-53, 26]) bolt(mount, x, y, 57.8, 2, 0.9, black);
    const deck = new T.Group();
    mount.add(deck);
    const top = rounded(-30, -30, 60, 60, 0.6);
    for (const x of [-20, -7.5, 7.5, 20])
      for (const y of [-20, -7.5, 7.5, 20]) top.holes.push(bore(1.5, 20, x, y));
    mesh(deck, plate(top, 4, edge), black, 0, 0, -4);
    for (const angle of [0, Math.PI / 2])
      mesh(deck, new T.BoxGeometry(60, 2, 0.1), dark).rotation.z = angle;
    // A custom upright slide clamp keeps the sample normal to the horizontal objective.
    const h = a.heightMm - xyzStage.deckMm - 12.5;
    mesh(deck, plate(rounded(-7, -25, 18, 50, 2), h, edge), anodized);
    mesh(deck, plate(rounded(-6, -39, 12, 78, 2), 5, edge), black, 0, 0, h - 4);
    for (const y of [-34, 34]) {
      mesh(deck, new T.BoxGeometry(6, 6, 16), anodized, 0, y, h + 6);
      mesh(deck, ring(2, 0, 3), steel, -2, y, h + 9).rotation.y = -Math.PI / 2;
    }
    mesh(optic, new T.BoxGeometry(1, 75, 25), glass);
    mesh(
      optic,
      new T.BoxGeometry(0.2, 14, 14),
      finish(0x348e70, 0.3, 0.24, real),
      -0.55,
    );
    for (const x of [15, 30, 45]) {
      for (const [z, r, m] of [
        [17, 4.6, steel],
        [30, 3, brass],
      ] as const)
        face(ring(r, 1.3, 7), m, x, -56, z);
    }
    if (real) marking(mount, "XYZ", 32, 30, -57.5, 44);
    const drives = (
      [
        ["focusUm", 57, 19, 30, 0],
        ["stageYUm", -9, -57, 32, -Math.PI / 2],
        ["stageZUm", 57, -26, 30, 0],
      ] as const
    ).map(([name, x, y, z, angle]) => {
      const guide = new T.Group(),
        drum = addKnob(guide, name, 57.2, 10.3);
      guide.position.set(x, y, z);
      guide.rotation.set(0, Math.PI / 2, angle, "ZYX");
      mount.add(guide);
      mesh(guide, ring(11, 0, 7), steel);
      mesh(guide, ring(12, 0, 5, real), steel, 0, 0, 7);
      mesh(guide, ring(8, 0, 31), steel, 0, 0, 12);
      mesh(guide, ring(8.5, 0, 12, real), steel, 0, 0, 22);
      mesh(guide, ring(2, 0, 7), steel, -6, 0, 16).rotation.y = -Math.PI / 2;
      mesh(guide, ring(3.2, 0, 5, real), black, -11, 0, 16).rotation.y =
        -Math.PI / 2;
      mesh(drum, ring(9, 0, 18.5), steel, 0, 0, 26);
      mesh(drum, ring(9.4, 0, 5, real), steel, 0, 0, 36);
      mesh(drum, ring(10.3, 0, 12, real), anodized, 0, 0, 43);
      mesh(drum, ring(9.6, 9, 2.2), steel, 0, 0, 55);
      mesh(drum, new T.CircleGeometry(9, 56), steel, 0, 0, 57.2);
      if (real)
        for (let j = 0; j < 40; j++) {
          const angle = (turn * j) / 40;
          const line = mesh(
            drum,
            new T.BoxGeometry(0.15, 0.24, j % 5 ? 2.3 : 4),
            dark,
            9 * Math.cos(angle),
            9 * Math.sin(angle),
            28.3,
          );
          line.rotation.z = angle;
        }
      return drum;
    });
    positionOptic = ({
      focusUm: x = 0,
      stageYUm: y = 0,
      stageZUm: z = 0,
      heightMm,
      baseRotationRad = 0,
    }) => {
      mount.position.z = 0;
      mount.rotation.z = optic.rotation.z = baseRotationRad;
      deck.position.set(x / 1000, y / 1000, xyzStage.deckMm + z / 1000);
      optic.position.set(0, 0, heightMm + z / 1000);
      optic.translateX(x / 1000);
      optic.translateY(y / 1000);
      [x, y, z].forEach((value, i) => {
        drives[i].position.z = 14 + value / 1000;
      });
    };
  }

  function addLens() {
    face(
      ring(lensMount.radiusMm, lensMount.clearRadiusMm, 10.2),
      black,
      0,
      5.1,
      0,
    );
    mesh(mount, new T.BoxGeometry(10, 10.2, 8), anodized, 0, 0, -18.1);
    face(ring(12.7, 11.5, 1.6), anodized, 0, -3.8, 0);
    const glass = real
      ? new T.MeshPhysicalMaterial({
          color: 0xb6e5fc,
          roughness: 0.08,
          transmission: 0.88,
          ior: 1.52,
          thickness: 5,
        })
      : new T.MeshPhongMaterial({
          color: 0x95daff,
          transparent: true,
          opacity: 0.48,
        });
    if (real) marking(mount, "Ø25.4", 10, 0, -5.15, -18.5);
    mesh(optic, lensGeometry(a), glass);
  }

  function update(data: Assembly) {
    root.position.set(data.xMm, data.yMm, 0);
    for (const group of root.children)
      group.rotation.z = data.baseRotationRad ?? 0;
    for (const { x, y, parts } of anchors) {
      const hole = tableHole(data, x, y);
      for (const part of parts) {
        part.visible = !!hole;
        if (hole) part.position.set(hole.x, hole.y, part.position.z);
      }
    }
    holder.position.z = baseHeight(data);
    if (data.stageMm !== undefined) {
      const { x, y } = carriage(data);
      for (const group of [holder, post, mount, optic]) {
        group.position.x = x;
        group.position.y = y;
      }
      for (const group of baseParts) {
        group.position.set(x, y, micrometer.heightMm);
        group.rotation.z += Math.PI / 2;
      }
      slide.position.x = data.stageMm;
      const tip = micrometer.totalMm - micrometer.lengthMm / 2 + data.stageMm;
      drum?.position.set(tip - drumLength, 0, micrometer.driveHeightMm);
    }
    post.position.z = data.heightMm - offset(data);
    post.rotation.z = data.rotationRad;
    if (data.optic === "Source" || data.optic === "FsLaser")
      optic.rotation.set(
        0,
        (-lightFor(data).elevationDeg * Math.PI) / 180,
        data.rotationRad,
        "ZYX",
      );
    const { pitchRad = 0, yawRad = 0 } = data;
    for (const g of tilting) g.rotation.set(pitchRad, 0, yawRad, "ZXY");
    for (const { key, group } of knobs) {
      const axis = key === "pitchRad" || key === "yawRad" ? "y" : "z";
      group.rotation[axis] = knobAngle(key, data[key] ?? 0);
    }
    for (const group of [mount, optic]) {
      group.rotation.z = mountRotation(data);
      group.position.z = data.heightMm;
      if (centeredMirror(data)) {
        if (!onStage) group.position.set(0, 0, data.heightMm);
        group.translateY(mirrorOffsetMm);
      }
    }
    positionOptic?.(data);
    if (data.optic === "DM")
      optic.rotation.set(pitchRad, 0, data.rotationRad + yawRad, "ZXY");
    if (data.optic === "GhostLeaf") {
      optic.position.set(0, 0, data.heightMm + (data.leafYUm ?? 0) / 1000);
      optic.translateX((data.leafXUm ?? 0) / 1000);
    }
    if (data.optic === "Flip") {
      optic.position.set(0, 0, data.heightMm);
      optic.rotation.set(
        data.flipOut ? Math.PI / 2 : 0,
        0,
        data.rotationRad,
        "ZXY",
      );
      if (data.flipOut) {
        optic.translateZ(15);
        optic.position.z -= 15;
      }
    }
    if (data.optic === "Galvo") {
      if (data.verticalScan)
        optic.rotation.set(scanAngle(data), 0, data.rotationRad, "ZXY");
      else optic.rotation.z += scanAngle(data);
    }
    if (data.optic === "Cylinder")
      optic.rotation.y = data.horizontal ? Math.PI / 2 : 0;
    if (data.optic === "Pinhole") {
      optic.position.set(0, 0, data.heightMm + (data.verticalUm ?? 0) / 1000);
      optic.translateX((data.offsetUm ?? 0) / 1000);
      optic.translateY(-(data.axialUm ?? 0) / 1000);
    }
    if (data.role === "Sample") {
      optic.position.set(0, 0, data.heightMm);
      optic.translateY(data.depthMm!);
    }
  }
  return model(update, polished);
}

export function dispose(group: T.Object3D) {
  group.traverse((o) => {
    if (o instanceof Reflector) o.dispose();
    if (o instanceof T.InstancedMesh) o.dispose();
    if (o instanceof T.Mesh) {
      if (!o.geometry.userData.shared) o.geometry.dispose();
      if (!o.material.map?.userData.shared) o.material.map?.dispose();
      o.material.uniforms?.densityMap?.value?.dispose();
      o.material.dispose();
    }
  });
}
