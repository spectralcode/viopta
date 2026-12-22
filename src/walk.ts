import {
  Box3,
  Line3,
  Mesh,
  Vector3 as V,
  type Intersection,
  type Object3D,
  type PerspectiveCamera,
} from "three";
import {
  clamp,
  fineScale,
  opticType,
  rotate,
  defaultTable,
  type Table,
  translation,
  type Assembly,
} from "./catalog.ts";
import {
  beamPath,
  mirrorPoint,
  nearest,
  traceBranches,
  type SurfaceHit,
} from "./interference.ts";
import type { BeamPath } from "./simulation.ts";
import { axis, emitAt } from "./source.ts";
import type { CageSlide } from "./kit.ts";
import { adjustKnob, type Knob } from "./knobs.ts";

const margin = 24;
export const gravity = 560; // mm/s² at table scale
function onTable(table: Table, p: V) {
  p.x = clamp(p.x, margin, table.width - margin);
  p.y = clamp(p.y, margin, table.depth - margin);
  return p;
}

// Separate bounds let a player land on the stage beside a taller mirror.
export function platforms(root: Object3D) {
  const boxes: Box3[] = [];
  root.updateWorldMatrix(true, true);
  root.traverseVisible((part) => {
    if (!(part instanceof Mesh)) return;
    const box = new Box3().setFromObject(part);
    if (box.max.z > 0) boxes.push(box);
  });
  return boxes;
}

function floorAt(table: Table, x: number, y: number, boxes: Box3[]) {
  if (x < 0 || y < 0 || x > table.width || y > table.depth) return -Infinity;
  const radius = 6;
  let floor = 0;
  for (const { min, max } of boxes) {
    if (
      max.z > floor &&
      x >= min.x - radius &&
      x <= max.x + radius &&
      y >= min.y - radius &&
      y <= max.y + radius
    )
      floor = max.z;
  }
  return floor;
}

// A slight angle lets the player see the reflected beam on entry.
export function spawn(
  items: Assembly[],
  selected: number,
  heightMm: number,
  boxes: Box3[] = [],
  table: Table = defaultTable,
) {
  const part = items[selected] ?? items[0];
  const eye = clamp(heightMm, 50, 180);
  const position = onTable(table, new V(table.width / 2, 36, eye));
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
        table,
        new V(0, -135, 0).applyAxisAngle(axis, a.rotationRad + angle).add(face),
      );
      const d = face.clone().sub(start);
      if (
        start.z < 24 ||
        d.length() < 60 ||
        floorAt(table, start.x, start.y, boxes)
      )
        continue;
      const hit = nearest(start, d.normalize(), 160, items);
      if (hit.hit === a && hit.kind === "mirror") {
        position.copy(start);
        target.copy(face);
        break findMirror;
      }
    }
  }
  if (floorAt(table, position.x, position.y, boxes)) {
    for (let x = margin; x < table.width - margin; x += table.pitch) {
      position.x = x;
      if (!floorAt(table, position.x, position.y, boxes)) break;
    }
  }
  const d = target.sub(position).normalize();
  return {
    table,
    position,
    yaw: Math.atan2(d.y, d.x),
    pitch: Math.asin(d.z),
    height: position.z,
    velocity: new V(),
    recoil: new V(),
    speedZ: 0,
    feet: 0,
    grounded: true,
    canDoubleJump: true,
  };
}

type Player = ReturnType<typeof spawn>;
export function jump(player: Player) {
  if (!player.canDoubleJump || player.feet < 0) return;
  // A normal jump clears the stage. A second press near the apex clears the mount.
  const riseMm = player.grounded ? 35 : 110;
  if (!player.grounded) player.canDoubleJump = false;
  player.grounded = false;
  player.speedZ = Math.sqrt(2 * gravity * riseMm);
}
export function recoil(player: Player, direction: V) {
  if (player.grounded || player.feet < 0) return false;
  const kick = 180; // mm/s, opposite the aim even when the pulse misses.
  player.speedZ -= direction.z * kick;
  player.recoil.addScaledVector(direction, -kick).setZ(0);
  return direction.z < 0 && player.speedZ > 0;
}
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
  boxes: Box3[],
  editing = false,
  stick?: { x: number; y: number; fine: boolean; crouch: boolean },
) {
  const key = (k: string) => Number(keys.has(k));
  const shift = keys.has("ShiftLeft") || keys.has("ShiftRight");
  const fine = editing && (shift || stick?.fine);
  const turn = dt * 1.6 * (fine ? fineScale : 1);
  look(
    player,
    (key("ArrowRight") - key("ArrowLeft")) * turn,
    (key("ArrowDown") - key("ArrowUp")) * turn,
  );
  const { position, yaw, table, recoil } = player;
  // Keep each step smaller than the feet even at low frame rates.
  const count = Math.max(1, Math.ceil(dt * 60));
  const time = dt / count;
  // Stick coordinates are measured in radii, with screen Y pointing down.
  const desired =
    stick && (stick.x || stick.y)
      ? new V(-stick.y, -stick.x, 0)
      : new V(
          key("KeyW") - key("KeyS"),
          key("KeyA") - key("KeyD"),
          0,
        ).normalize();
  const run =
    !editing && (shift || (!stick?.crouch && desired.length() > 1.25));
  desired
    .clampLength(0, 1)
    .applyAxisAngle(axis, yaw)
    .multiplyScalar(105 * (fine ? fineScale : run ? 2 : 1));
  let floor = floorAt(table, position.x, position.y, boxes);
  for (let i = 0; i < count; i++) {
    // Carry takeoff speed beyond the edge. Steer until the table is out of reach.
    const { velocity } = player;
    if (player.grounded || (floor >= 0 && desired.lengthSq()))
      velocity.copy(desired);
    else if (floor >= 0 || (player.feet >= 0 && desired.lengthSq()))
      velocity.lerp(desired, 1 - Math.exp(-14 * time));
    // Walk over baseplates, but clear taller obstacles with a jump.
    const stepHeight = player.grounded ? 11 : 0;
    for (const k of ["x", "y"] as const) {
      const speed = velocity[k] + recoil[k];
      if (!speed) continue;
      const next = position.clone();
      next[k] += speed * time;
      const top = floorAt(table, next.x, next.y, boxes);
      if (top > player.feet + stepHeight) continue;
      position[k] = next[k];
      floor = top;
    }
    player.feet += (player.speedZ - (gravity * time) / 2) * time;
    player.speedZ -= gravity * time;
    player.grounded = player.feet <= floor + stepHeight && player.speedZ <= 0;
    if (player.grounded) {
      player.feet = floor;
      player.speedZ = 0;
      player.canDoubleJump = true;
      recoil.setScalar(0);
    } else recoil.multiplyScalar(Math.exp(-3.5 * time));
  }
  position.z =
    player.height * (keys.has("KeyC") || stick?.crouch ? 0.46 : 1) +
    player.feet;
  return run;
}

export type BeamSegment = {
  beam: Pick<BeamPath, "path" | "sections" | "radii" | "heights" | "line">;
  index: number;
};

const pupilRadius = 1.5,
  span = new Line3(),
  offset = new V();
function coversEye(eye: V, beam: BeamSegment["beam"], i: number) {
  const section = beam.sections[i - 1];
  span.start.copy(beam.path[i - 1]);
  span.end.copy(beam.path[i]);
  const t = span.closestPointToPointParameter(eye, false);
  if (t < 0 || t > 1) return false;
  span.at(t, offset).sub(eye);
  // Use the same squared beam widths as the volume shader.
  const radius = (r: number[], spread: number) => {
    const r2 = (1 - t) * r[i - 1] ** 2 + t * r[i] ** 2 - spread * t * (1 - t);
    return pupilRadius + Math.sqrt(Math.max(0, r2));
  };
  const width = radius(beam.radii, section.spread);
  const height = beam.line
    ? radius(beam.heights, section.verticalSpread)
    : width;
  const y = offset.dot(section.up);
  const x2 = offset.lengthSq() - y * y;
  return x2 / width ** 2 + (y / height) ** 2 <= 1;
}

// Sample the eye's travel so even a sprint through a narrow focus counts.
export function entersBeam(from: V, to: V, segments: BeamSegment[]) {
  const steps = Math.ceil(from.distanceTo(to) / pupilRadius);
  if (!steps || !segments.length) return false;
  const eye = new V();
  return segments.some(({ beam, index }) => {
    for (let j = 0; j <= steps; j++)
      if (coversEye(eye.lerpVectors(from, to, j / steps), beam, index))
        return j > 0;
    return false;
  });
}

// The apparent source lies along the incident ray, looking back toward the light.
export function beamSpot(camera: PerspectiveCamera, segments: BeamSegment[]) {
  for (const { beam, index } of segments) {
    if (!coversEye(camera.position, beam, index)) continue;
    const point = new V()
      .subVectors(beam.path[index - 1], beam.path[index])
      .transformDirection(camera.matrixWorldInverse);
    if (point.z >= 0) continue;
    point.applyMatrix4(camera.projectionMatrix);
    if (Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1) return point;
  }
}

// Aim partway up the assembly so the mount and foot both stay in view.
// A cage plate keeps its original sight line and travels on its rods.
export function grab(player: Player, start: Assembly, slide?: CageSlide) {
  const { table } = player;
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
  const move = translation(start, anchor(), table, slide, 1);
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
  onHit?: (hit: SurfaceHit) => void,
  table: Table = defaultTable,
) {
  const source = {
    optic: "Source",
    base: "direct",
    post: 0,
    postHolder: 0,
    ...emitAt(tip, aim, { wavelengthNm: 638, diameterMm: 1.2 }),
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
  return traceBranches(source, items, table, true, onHit);
}
