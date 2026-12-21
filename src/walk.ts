import { Vector3 as V, type Intersection } from "three";
import {
  carriage,
  clamp,
  fineScale,
  opticType,
  rotate,
  table,
  translation,
  type Assembly,
} from "./catalog.ts";
import {
  beamPath,
  mirrorPoint,
  nearest,
  traceBranches,
} from "./interference.ts";
import { axis, defaults } from "./source.ts";
import type { CageSlide } from "./kit.ts";
import { adjustKnob, type Knob } from "./knobs.ts";

const margin = 24;
function onTable(p: V) {
  p.x = clamp(p.x, margin, table.width - margin);
  p.y = clamp(p.y, margin, table.depth - margin);
  return p;
}

function occupied(p: V, items: Assembly[], from?: V) {
  return items.some((a) => {
    if (p.z > a.heightMm + 30 || a.kit === "handles") return false;
    const { x, y } = carriage(a);
    const distance = (v: V) => Math.hypot(v.x - a.xMm - x, v.y - a.yMm - y);
    // Let the player step out if they land on a part after a jump.
    return (
      distance(p) < (a.post ? 25 : 16) &&
      (!from || distance(p) <= distance(from))
    );
  });
}

// A slight angle lets the player see the reflected beam on entry.
export function spawn(items: Assembly[], selected: number, heightMm: number) {
  const part = items[selected] ?? items[0];
  const eye = clamp(heightMm, 50, 180);
  const position = onTable(new V(table.width / 2, 36, eye));
  const target =
    part && part.kit !== "handles"
      ? new V(part.xMm, part.yMm, part.heightMm)
      : new V(table.width / 2, table.depth * 0.75, 0);
  const candidates = part ? [part, ...items.filter((a) => a !== part)] : items;
  findMirror: for (const a of candidates) {
    if (opticType(a.optic) !== "Mirror") continue;
    const face = mirrorPoint(a);
    for (const angle of [0.55, -0.55, 0]) {
      const start = onTable(
        new V(0, -135, 0).applyAxisAngle(axis, a.rotationRad + angle).add(face),
      );
      const d = face.clone().sub(start);
      if (start.z < 24 || d.length() < 60 || occupied(start, items)) continue;
      const hit = nearest(start, d.normalize(), 160, items);
      if (hit.hit === a && hit.kind === "mirror") {
        position.copy(start);
        target.copy(face);
        break findMirror;
      }
    }
  }
  if (occupied(position, items)) {
    for (let x = margin; x < table.width - margin; x += table.pitch) {
      position.x = x;
      if (!occupied(position, items)) break;
    }
  }
  const d = target.sub(position).normalize();
  return {
    position,
    yaw: Math.atan2(d.y, d.x),
    pitch: Math.asin(d.z),
    height: position.z,
    speedZ: 0,
    lift: 0,
  };
}

type Player = ReturnType<typeof spawn>;
export function look(player: Player, dx: number, dy: number) {
  player.yaw -= dx;
  player.pitch = clamp(player.pitch - dy, -1.52, 1.52);
}

export function forward({ yaw, pitch }: Player) {
  return new V(
    Math.cos(pitch) * Math.cos(yaw),
    Math.cos(pitch) * Math.sin(yaw),
    Math.sin(pitch),
  );
}

export function walk(
  player: Player,
  keys: Set<string>,
  dt: number,
  items: Assembly[],
) {
  const key = (k: string) => Number(keys.has(k));
  const fine = keys.has("ShiftLeft") || keys.has("ShiftRight");
  const turn = dt * 1.6 * (fine ? fineScale : 1);
  look(
    player,
    (key("ArrowRight") - key("ArrowLeft")) * turn,
    (key("ArrowDown") - key("ArrowUp")) * turn,
  );
  const { position, yaw } = player;
  const step = new V(key("KeyW") - key("KeyS"), key("KeyA") - key("KeyD"), 0)
    .applyAxisAngle(axis, yaw)
    .setLength(dt * 105 * (fine ? fineScale : 1));
  // Slide along obstructions instead of sticking when walking diagonally.
  for (const k of ["x", "y"] as const) {
    const next = position.clone();
    next[k] += step[k];
    if (!occupied(onTable(next), items, position)) position[k] = next[k];
  }
  player.speedZ -= 640 * dt;
  player.lift = Math.max(0, player.lift + player.speedZ * dt);
  if (!player.lift) player.speedZ = 0;
  position.z = player.height * (keys.has("KeyC") ? 0.46 : 1) + player.lift;
}

// Aim partway up the assembly so the mount and foot both stay in view.
// A cage plate keeps its original sight line and travels on its rods.
export function grab(player: Player, start: Assembly, slide?: CageSlide) {
  const dx = start.xMm - player.position.x,
    dy = start.yMm - player.position.y;
  const reach = Math.hypot(dx, dy);
  const drop = () =>
    player.position.z - (Math.min(player.position.z, start.heightMm) * 2) / 3;
  if (!slide) {
    if (reach) player.yaw = Math.atan2(dy, dx);
    player.pitch = -Math.atan2(drop(), reach);
  }
  const anchor = () => {
    if (!slide)
      player.pitch = clamp(
        player.pitch,
        -Math.atan2(drop(), Math.min(40, reach)),
        -Math.atan2(drop(), Math.hypot(table.width, table.depth)),
      );
    const { position, pitch, yaw } = player;
    const distance = slide ? reach : drop() / Math.tan(-pitch);
    return {
      x: position.x + distance * Math.cos(yaw),
      y: position.y + distance * Math.sin(yaw),
      z: position.z + distance * Math.tan(pitch),
    };
  };
  // Walking and looking already account for Shift.
  const move = translation(start, anchor(), slide, 1);
  return {
    start,
    slide,
    part: start,
    angle: 0,
    candidate(fine: boolean) {
      return rotate(move(anchor(), fine), slide ? 0 : this.angle);
    },
  };
}

// Keep all turns in one preview so cancel and undo cover every axis together.
export function adjustment(start: Assembly, keys: Knob[], first?: Knob) {
  let index = first ? Math.max(0, keys.indexOf(first)) : 0;
  let adjust = adjustKnob(start, keys[index]);
  return {
    start,
    part: start,
    keys,
    get key() {
      return keys[index];
    },
    select(i = (index + 1) % keys.length) {
      if (!keys[i]) return;
      index = i;
      adjust = adjustKnob(this.part, this.key);
    },
    turn(step: number, fine: boolean, unit: "px" | "step" = "step") {
      this.part = adjust(step, unit, fine);
    },
  };
}

// Aim from the visible aperture through the point under the reticle. The
// temporary source never enters the layout or the measurement instruments.
export function pointerRay(eye: V, direction: V, distance: number) {
  const right = direction.clone().cross(axis).normalize();
  const up = right.clone().cross(direction);
  const scale = Math.min(1, distance / 48);
  const tip = eye
    .clone()
    .addScaledVector(direction, 19 * scale)
    .addScaledVector(right, 7 * scale)
    .addScaledVector(up, -5 * scale);
  const aim = eye
    .clone()
    .addScaledVector(direction, distance)
    .sub(tip)
    .normalize();
  return { tip, aim, scale };
}

export function shine(
  { tip, aim }: ReturnType<typeof pointerRay>,
  items: Assembly[],
  metal?: Intersection,
) {
  const source = {
    optic: "Source",
    base: "direct",
    post: 0,
    postHolder: 0,
    xMm: tip.x,
    yMm: tip.y,
    heightMm: tip.z,
    rotationRad: Math.atan2(aim.y, aim.x),
    light: {
      ...defaults,
      wavelengthNm: 638,
      diameterMm: 1.2,
      elevationDeg: (Math.asin(aim.z) * 180) / Math.PI,
    },
  } satisfies Assembly;
  // The rendered surface is more precise than a post or mount's optical envelope.
  if (metal?.face) {
    const path = beamPath(tip, source);
    const n = metal.face.normal
      .clone()
      .transformDirection(metal.object.matrixWorld);
    if (n.dot(aim) > 0) n.negate();
    path.advance(metal.point, n);
    return [
      { ...path, light: source.light, skip: 0, route: [], stop: "Hardware" },
    ];
  }
  // The pointer needs the full optical paths, without a separate clipping report.
  return traceBranches(source, items, true);
}
