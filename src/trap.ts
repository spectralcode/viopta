import { Vector3 as V } from "three";
import { clamp, type Assembly } from "./catalog.ts";
import {
  kit,
  kitDefaults,
  ledLevel,
  objectiveF,
  trapPupilMm,
  tubeF,
  slideOffset,
  type KitPart,
} from "./kit.ts";
import { type Beam, xyz } from "./interference.ts";
import { axis, beamPower, defaults } from "./source.ts";

const magnification = tubeF / objectiveF;
export const fieldUm = 4968 / magnification;
export function trapOptics(items: Assembly[], beams: Beam[]) {
  const parts: Partial<Record<KitPart, Assembly>> = {};
  for (const a of items) if (a.kit) parts[a.kit] = a;
  const { laser, driver, objective, stage, camera, led, tube, stop } = parts;
  const objectiveShift = objective ? objective.heightMm - kit.objective.z : 0;
  const tubeShift = tube ? tube.heightMm - kit.tube.z : 0;
  const sensorShift = (camera?.cameraShiftMm ?? 0) - tubeShift;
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
  const paths = beams.filter((b) => b.source.kit === "laser");
  const light = paths[0]?.light ?? { ...defaults, powerMw: 0 };
  const beam = paths.find((b) => b.stop === "Sample" && beamPower(b) > 0);
  const waist = beam?.path.at(-1);
  const x = waist ? (waist.x - origin.x) * 1000 : 0;
  const y = waist ? (waist.y - origin.y) * 1000 : 0;
  const focus = waist ? (waist.z - kit.stage.z) * 1000 : 0;
  const fill = beam ? Math.min(1, beam.wave.radius / trapPupilMm) : 0;
  const power = beam ? beamPower(beam) * fill ** 2 : 0;
  function check() {
    if (!laser || !driver) return "Check laser and driver";
    if (!light.powerMw) return "Laser off";
    if (!beam || beam.lensCount < 2) {
      for (const id of [
        "short",
        "long",
        "lower",
        "upper",
        "splitter",
        "objective",
      ] as const)
        if (!parts[id]) return "Add " + kit[id].name.toLowerCase();
      return "Check the trap beam path";
    }
    if (!inView) return "Check sample position";
    return Math.hypot(x, y) > fieldUm / 2
      ? "Align the two turning mirrors"
      : "";
  }
  const issue = check();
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
