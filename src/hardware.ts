import * as T from "three";
import {
  bases,
  baseHeight,
  offset,
  optics,
  table,
  washer,
  type Assembly,
} from "./catalog";
import lenses from "./lenses.json" with { type: "json" };

const turn = Math.PI * 2;

function mesh(
  parent: T.Object3D,
  g: T.BufferGeometry,
  m: T.Material,
  x = 0,
  y = 0,
  z = 0,
) {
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
) {
  return real
    ? new T.MeshStandardMaterial({ color, metalness, roughness })
    : new T.MeshLambertMaterial({ color });
}

// A single tile includes the tabletop, countersink and dark thread ridges.
export function makeTable(real: boolean) {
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
    [3.5, -0.05, 1.35],
    [2.75, -0.8, 0.46],
    [2.7, -1, 0.12],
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
  const metal = finish(real ? 0xb7bdc3 : 0xbac3cb, 0.56, 0.52, real);
  metal.vertexColors = true;
  if (real) {
    const data = new Uint8Array(512 * 512 * 4);
    let seed = 1;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let j = 0; j < 512; j++) {
      const line = rand() * 22;
      for (let i = 0; i < 512; i++) {
        const v = 175 + line + rand() * 58;
        data.set([v, v, v, 255], (j * 512 + i) * 4);
      }
    }
    const grain = new T.DataTexture(data, 512, 512);
    grain.generateMipmaps = true;
    grain.minFilter = T.LinearMipmapLinearFilter;
    grain.magFilter = T.LinearFilter;
    grain.anisotropy = 4;
    grain.needsUpdate = true;
    metal.map = grain;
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
  mesh(
    group,
    new T.BoxGeometry(table.width, table.depth, 6),
    finish(0x899198, 0.5, 0.5, real),
    table.width / 2,
    table.depth / 2,
    -10.02,
  ).castShadow = false;
  return group;
}

function rounded(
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
function bore(radius: number, sides = 48) {
  const hole = new T.Path();
  for (let i = 0; i < sides; i++) {
    const angle = (i * turn) / sides;
    hole[i ? "lineTo" : "moveTo"](
      radius * Math.cos(angle),
      radius * Math.sin(angle),
    );
  }
  return hole;
}
function plate(s: T.Shape, thickness: number, bevel: number) {
  const g = new T.ExtrudeGeometry(s, {
    depth: thickness - 2 * bevel,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 6,
  });
  return g.translate(0, 0, bevel);
}
function ring(radius: number, inner: number, height: number, knurl = false) {
  const sides = knurl ? 144 : 56;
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

function marking(text: string, width: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.font = "bold 70px Arial";
  ctx.textAlign = "center";
  ctx.fillStyle = "white";
  ctx.fillText(text, 256, 74, 500);
  const map = new T.CanvasTexture(canvas);
  return new T.Mesh(
    new T.PlaneGeometry(width, (width * 96) / 512),
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      opacity: 0.83,
      depthWrite: false,
    }),
  );
}

function lensGeometry(lens: typeof lenses.LB1471) {
  const { radiusMm: r, thicknessMm: t, diameterMm: d } = lens;
  const front = Array.from({ length: 25 }, (_, i) => {
    const x = (d * i) / 48;
    return new T.Vector2(x, r - Math.sqrt(r * r - x * x) - t / 2);
  });
  return new T.LatheGeometry(
    [...front, ...front.map((p) => new T.Vector2(p.x, -p.y)).reverse()],
    72,
  );
}

function polishedFace(gold: boolean, real: boolean) {
  const face = finish(
    gold ? 0xe39c42 : real ? 0x96a2ad : 0xd9eaff,
    0.88,
    0.12,
    real,
  );
  if (face instanceof T.MeshStandardMaterial) face.envMapIntensity = 0.4;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!,
    gradient = ctx.createLinearGradient(64, 0, 192, 256);
  [
    "#788a9c",
    "#b6d2e8",
    "#ffffff",
    "#f3faff",
    "#86a5c1",
    "#c8dff8",
    "#f4fcff",
  ].forEach((color, i) =>
    gradient.addColorStop([0, 0.31, 0.4, 0.46, 0.74, 0.9, 1][i], color),
  );
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  face.map = new T.CanvasTexture(c);
  face.map.colorSpace = T.SRGBColorSpace;
  return face;
}

export function makeAssembly(a: Assembly, real: boolean) {
  const root = new T.Group();
  function part(name: string) {
    const group = new T.Group();
    group.name = name;
    root.add(group);
    return group;
  }
  const base = part("base"),
    holder = part("postHolder"),
    post = part("post"),
    mount = part("mount"),
    optic = part("optic");
  const black = finish(0x242931, 0.63, 0.36, real),
    anodized = finish(0x181d24, 0.45, 0.43, real);
  const steel = finish(0xc4c9cf, 0.93, 0.24, real),
    brass = finish(0xcda060, 0.87, 0.28, real);
  const dark = finish(0x080a0c, 0.15, 0.68, real);
  const edge = real ? 0.36 : 0;

  function bolt(
    body: T.Group,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    m: T.Material,
  ) {
    const shape = new T.Shape();
    shape.absarc(0, 0, r, 0, turn, false);
    shape.holes.push(bore(r * 0.55, 6));
    mesh(body, plate(shape, h, real ? 0.15 : 0), m, x, y, z);
    mesh(body, new T.CircleGeometry(r * 0.65, 12), dark, x, y, z + h - 0.85);
  }
  if (a.base !== "direct") {
    const washers = part("washers"),
      screws = part("screws");
    const w = bases[a.base].width;
    const shape = rounded(-37.1, -w / 2 + 0.4, 74.2, w - 0.8, 1.6);
    for (const x of [-25, 25]) {
      shape.holes.push(rounded(x - 9.8, -3.9, 19.6, 7.8, 3.8));
      mesh(
        washers,
        ring(washer.outerMm / 2, washer.innerMm / 2, washer.thicknessMm),
        steel,
        x,
        0,
        10,
      );
      mesh(screws, ring(3, 0, 20), steel, x, 0, 10 + washer.thicknessMm - 20);
      bolt(screws, x, 0, 10 + washer.thicknessMm, 5, 6, steel);
    }
    if (!a.post) shape.holes.push(bore(3.9));
    mesh(base, plate(shape, 10, edge), black);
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
      const label = marking(a.base, 17);
      label.rotation.x = Math.PI / 2;
      label.position.set(0, -w / 2 - 0.02, 5);
      base.add(label);
    }
  }
  if (a.post) {
    const h = a.postHolder;
    mesh(holder, ring(12.35, 6.45, h), anodized);
    mesh(holder, ring(12.45, 6.55, 2), black, 0, 0, h - 2);
    mesh(holder, ring(12.5, 6.5, 2), black);
    const knob = new T.Group();
    knob.position.set(10, 0, h - 10);
    knob.rotation.y = Math.PI / 2;
    holder.add(knob);
    mesh(knob, ring(3, 0, 7), steel);
    mesh(knob, ring(7.7, 3, 8.5, real), black, 0, 0, 5);
    mesh(knob, ring(6.7, 3, 1), anodized, 0, 0, 13);
    bolt(knob, 0, 0, 12.8, 4.4, 1.6, black);
    mesh(post, ring(6.35, 2, a.post), steel, 0, 0, -a.post);
    if (!a.optic) mesh(post, ring(2, 0, 5), steel);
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
  const knobs: T.Group[] = [];
  const front = new T.Group();
  mount.add(front);
  if (a.role && !a.optic) {
    if (a.role === "Source") {
      mesh(optic, ring(13, 0, 45), black, -45, 0, 0).rotation.y = Math.PI / 2;
      mesh(optic, ring(10, 2, 2), steel, -2, 0, 0).rotation.y = Math.PI / 2;
      mesh(
        optic,
        new T.CircleGeometry(2, 32),
        new T.MeshBasicMaterial({ color: 0x58ff86 }),
        0.1,
        0,
        0,
      ).rotation.y = Math.PI / 2;
      mesh(mount, new T.BoxGeometry(15, 14, 16), black, -6, 0, -17.4);
    } else if (a.role === "Screen") {
      mesh(mount, new T.BoxGeometry(33, 5, 50), black, 0, -3, 0);
      mesh(
        optic,
        new T.BoxGeometry(25.4, 1, 25.4),
        finish(0xffffff, 0, 0.8, false),
        0,
        -0.5,
        0,
      );
    } else {
      const cube = new T.MeshPhongMaterial({
        color: 0x86d8e7,
        transparent: true,
        opacity: 0.48,
      });
      mesh(optic, new T.BoxGeometry(25.4, 25.4, 25.4), cube);
      mesh(optic, new T.BoxGeometry(35, 0.5, 25), steel).rotation.z =
        Math.PI / 4;
      for (const z of [-16, 16])
        mesh(mount, new T.BoxGeometry(36, 36, 7), black, 0, 0, z);
      for (const x of [-16, 16])
        for (const y of [-16, 16])
          mesh(mount, new T.BoxGeometry(4, 4, 26), black, x, y, 0);
      mesh(mount, ring(10, 0, 6), black, 0, 0, -25.4);
    }
  }
  if (a.optic) {
    const face = (
      g: T.BufferGeometry,
      m: T.Material,
      x: number,
      y: number,
      z: number,
      parent = mount,
    ) => {
      const item = mesh(parent, g, m, x, y, z);
      item.rotation.x = Math.PI / 2;
      return item;
    };
    if (optics[a.optic].type === "Mirror") {
      const outline = new T.Shape();
      const corners = [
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
      ];
      for (const [i, [x, z]] of corners.entries())
        outline[i ? "lineTo" : "moveTo"](x, z);
      outline.closePath();
      outline.holes.push(bore(13.55));
      face(plate(outline, 8.4, edge), black, 0, -7.3, 0, front);
      const back = rounded(-24.6, -25, 43.6, 44, 4);
      back.holes.push(bore(13.2));
      face(plate(back, 10.2, edge), anodized, 0, 5.1, 0);
      for (const [x, z] of [
        [-20, 13],
        [13, -20],
        [-20, -20],
      ]) {
        face(ring(3.25, 0, 16), steel, x, 8, z);
        if (x + z > -30) {
          face(ring(4.6, 0, 5), brass, x, 9, z);
          const knob = new T.Group();
          knob.position.set(x, 20, z);
          knob.name = knobs.length ? "yawRad" : "pitchRad";
          mount.add(knob);
          knobs.push(knob);
          face(ring(7, 0, 9, real), black, 0, 0, 0, knob);
          face(ring(5.8, 2, 1.2), anodized, 0, 1, 0, knob);
          mesh(knob, new T.BoxGeometry(0.8, 2.4, 1.8), steel, 0, 0, 6);
        }
        face(ring(3.35, 0, 1), anodized, x, -15.6, z, front);
      }
      face(ring(14.55, 12.76, 1.15), anodized, 0, -15, 0, front);
      face(ring(13.1, 11.9, 1.2), black, 0, -8, 0, front);
      if (real) {
        const label = marking("KM100", 19);
        label.rotation.x = Math.PI / 2;
        label.position.set(-1, -16.1, -20.3);
        front.add(label);
        mesh(front, ring(2.2, 1.25, 1.1), dark, 0, -11, 15.7);
      }
      const gold = a.optic === "PF10-03-M01";
      face(ring(12.67, 0, 6), steel, 0, -9, 0, optic);
      const silver = polishedFace(gold, real);
      face(new T.CircleGeometry(12.45, 80), silver, 0, -15.04, 0, optic);
    } else {
      face(ring(15.25, 11.45, 10.2), black, 0, 5.1, 0);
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
      const lens = lenses[a.optic as keyof typeof lenses];
      mesh(optic, lensGeometry(lens), glass);
    }
  }
  const glass = new T.Group();
  if (knobs.length) {
    glass.add(...optic.children.slice());
    optic.add(glass);
    for (const g of [front, glass]) {
      for (const child of g.children) child.position.y += 15.04;
      g.position.y = -15.04;
    }
  }
  function update(data: Assembly) {
    root.position.set(data.xMm, data.yMm, 0);
    for (const group of root.children)
      group.rotation.z = data.baseRotationRad ?? 0;
    holder.position.z = baseHeight(data);
    post.position.z = data.heightMm - offset(data);
    post.rotation.z = data.rotationRad;
    const { pitchRad = 0, yawRad = 0 } = data;
    for (const g of [front, glass]) g.rotation.set(pitchRad, 0, yawRad, "ZXY");
    knobs.forEach(
      (knob, i) => (knob.rotation.y = (i ? yawRad : pitchRad) * 650),
    );
    for (const group of [mount, optic]) {
      group.rotation.z = data.rotationRad;
      group.position.z = data.heightMm;
    }
  }
  update(a);
  return { root, update };
}

export function dispose(group: T.Object3D) {
  group.traverse((o) => {
    if (o instanceof T.InstancedMesh) o.dispose();
    if (o instanceof T.Mesh) {
      o.geometry.dispose();
      o.material.map?.dispose();
      o.material.dispose();
    }
  });
}
