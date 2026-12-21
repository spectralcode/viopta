import { Vector3 as V } from "three";
import { clamp, type Assembly } from "./catalog.ts";
import {
  cagePlane,
  kit,
  kitDefaults,
  ledLevel,
  objectiveF,
  slideOffset,
  type KitPart,
} from "./kit.ts";
import { beamPath, nearest, trapFocus, xyz } from "./interference.ts";
import { axis, defaults, launch } from "./source.ts";

const magnification = 100 / objectiveF;
export const fieldUm = 4968 / magnification;
export function trapOptics(items: Assembly[]) {
  const parts: Partial<Record<KitPart, Assembly>> = {};
  for (const a of items) if (a.kit) parts[a.kit] = a;
  const others = items.filter((a) => !a.kit);
  const { laser, driver, objective, splitter, stage, camera, led, tube, stop } =
    parts;
  const objectiveShift = objective ? objective.heightMm - kit.objective.z : 0;
  const tubeShift = tube ? tube.heightMm - kit.tube.z : 0;
  const sensorShift = (camera?.cameraShiftMm ?? 0) - tubeShift;
  const light = {
    ...defaults,
    wavelengthNm: 658,
    diameterMm: 1.15,
    powerMw:
      laser && driver && !laser.laserOff
        ? (laser.trapMw ?? kitDefaults.trapMw)
        : 0,
    elevationDeg: ((laser?.pitchRad ?? 0) * 180) / Math.PI,
  };
  const point = (a: Assembly) => new V(a.xMm, a.yMm, a.heightMm);
  const origin = objective ? point(objective) : new V();
  const centered = (a?: Assembly) =>
    a && Math.hypot(a.xMm - origin.x, a.yMm - origin.y) < 1;
  const slide =
    stage &&
    point(stage).add(
      new V(0, slideOffset, 0).applyAxisAngle(axis, stage.rotationRad),
    );
  const inView =
    slide &&
    Math.abs(slide.x - origin.x) < 25 &&
    Math.abs(slide.y - origin.y) < 8;
  const slideOffsetUm = objective && slide?.sub(origin).multiplyScalar(1000);
  const brightness = led && parts.lamp && centered(led) ? ledLevel(led) : 0;
  const image = !camera
    ? "Add the camera"
    : !objective || !centered(tube) || !centered(camera)
      ? "Align objective, tube lens and camera"
      : !stage || !inView
        ? "Center the slide under the objective"
        : !brightness
          ? "Check LED and driver"
          : "";
  const emitter = laser && {
    ...laser,
    light,
    rotationRad: laser.rotationRad + Math.PI + (laser.yawRad ?? 0),
  };
  const p = laser ? point(laser) : new V();
  const beam = emitter && beamPath(p, emitter);
  const d = emitter ? launch(emitter).direction : new V();
  let x = 0,
    y = 0,
    focus = 0,
    power = 0;
  function trace() {
    if (!beam || !light.powerMw)
      return driver && laser ? "Laser off" : "Check laser and driver";
    // Trace through the actual horizontal, rising and descending cage axes.
    for (const id of [
      "short",
      "long",
      "lower",
      "upper",
      "splitter",
      "objective",
    ] as const) {
      const a = parts[id];
      if (!a) return "Add " + kit[id].name.toLowerCase();
      const pupil = id === "objective";
      const { point: c, normal: n, f, clear } = cagePlane(a)!;
      const distance = c.clone().sub(p).dot(n) / d.dot(n);
      if (!(distance > 0 && distance < 1000))
        return "Check " + kit[id].name.toLowerCase();
      const obstruction = nearest(p, d, distance, others);
      if (obstruction.hit) {
        beam.advance(
          p.addScaledVector(d, obstruction.distance),
          obstruction.normal,
        );
        return "Clear the trap beam path";
      }
      p.addScaledVector(d, distance);
      beam.advance(p, n);
      const delta = p.clone().sub(c);
      if (delta.length() > clear)
        return "Beam misses " + kit[id].name.toLowerCase();
      if (pupil) {
        const radius = beam.wave.radius;
        const fill = Math.min(1, radius / clear);
        const throughput =
          (1 - Math.exp(-2 * (clear / radius) ** 2)) *
          Math.exp(-2 * (delta.length() / clear) ** 2);
        power = light.powerMw * 0.78 * throughput * fill ** 2;
        ({ x, y, focus } = trapFocus(beam, c, d));
        if (!stage || !inView) return "Check sample position";
        if (!centered(splitter) || Math.hypot(x, y) > fieldUm / 2)
          return "Align the two turning mirrors";
        return "";
      }
      if (f) {
        d.addScaledVector(delta, -1 / f).normalize();
        beam.wave.thinLens(f);
      } else {
        d.reflect(n);
        beam.reflect(n);
      }
    }
    return "Check trap path";
  }
  const issue = trace();
  const diameter = stage?.beadUm ?? kitDefaults.beadUm;
  // Stokes drag in pN s/µm. kBT at room temperature is about 0.0041 pN µm.
  const drag =
    0.003 *
    Math.PI *
    diameter *
    (stage?.viscosityMpaS ?? kitDefaults.viscosityMpaS);
  const diffusion = 0.00411 / drag;
  // Illustrative finite harmonic well. The coupling is not a force calibration.
  const stiffness = issue
    ? 0
    : 0.16 * power * Math.min(1, diameter / 2) * (stage?.cream ? 0.75 : 1);
  return {
    beam,
    light,
    stage,
    slideOffsetUm: slideOffsetUm && xyz(slideOffsetUm),
    issue,
    image,
    x,
    y,
    focus,
    diameter,
    drag,
    diffusion,
    stiffness,
    cameraX: ((camera?.sensorXMm ?? 0) * 1000) / magnification,
    cameraY: ((camera?.sensorYMm ?? 0) * 1000) / magnification,
    radius: 0.32 * diameter + 0.25,
    brightness:
      (brightness * (camera?.exposurePercent ?? kitDefaults.exposurePercent)) /
      100,
    glare: !centered(stop) && power > 0,
    focalPlane: (objectiveShift + sensorShift / magnification ** 2) * 1000,
    speedUmPerS: stage?.speedUmPerS ?? kitDefaults.speedUmPerS,
    motorX: !!parts.motorX,
    motorY: !!parts.motorY,
  };
}
export type Trap = ReturnType<typeof trapOptics>;
export type Bead = { x: number; y: number; z: number };
export const stagePosition = (stage?: Assembly) => ({
  x: stage?.trapXUm ?? 0,
  y: stage?.trapYUm ?? 0,
  z: stage?.trapZUm ?? 0,
});
const noise = () =>
  Math.sqrt(-2 * Math.log(1 - Math.random())) *
  Math.cos(2 * Math.PI * Math.random());

// Exact overdamped Langevin step for constant stage velocity during dt.
// Outside the capture radius a bead diffuses with the surrounding liquid.
export function moveBead(
  b: Bead,
  t: Trap,
  delta: Bead,
  dt: number,
  z: number,
  random = noise,
) {
  const r = t.radius;
  const trapped = () =>
    t.stiffness > 0 &&
    Math.hypot(b.x - t.x, b.y - t.y, (b.z - t.focus) / 2) < r;
  const k = trapped() ? t.stiffness / t.drag : 0;
  function step(q: number, center: number, motion: number, rate: number) {
    const decay = Math.exp(-rate * dt);
    const drift = rate ? (1 - decay) / (rate * dt) : 1;
    const variance = t.diffusion * (rate ? (1 - decay ** 2) / rate : 2 * dt);
    return (
      center +
      (q - center) * decay +
      motion * drift +
      random() * Math.sqrt(variance)
    );
  }
  b.x = step(b.x, t.x, delta.x, k);
  b.y = step(b.y, t.y, delta.y, k);
  // Fat droplets rise toward the coverslip after release.
  const rise = t.stage?.cream ? 1.8 : 0;
  b.z = step(b.z, k ? t.focus : z + rise, delta.z, k ? k / 4 : 2);
  b.z = clamp(b.z, z - 10, z + 10);
  return trapped();
}
