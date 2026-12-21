import {
  clamp,
  fineScale,
  micrometer,
  xyzStage,
  type Assembly,
} from "./catalog.ts";

// Each drive uses its Assembly field's units. Mirror and pinhole pitches
// are illustrative. Fine turns allow alignment below one scale division.
const mirror = {
  limit: 0.01,
  perTurn: (2 * Math.PI) / 650,
  perPixel: 0.000005,
  step: 0.00001,
  fineTurn: 0.01,
  fineDrag: 0.2,
};
const axis = {
  limit: xyzStage.limitUm,
  perTurn: 500,
  perPixel: 0.1,
  step: 1,
  fineTurn: 0.01,
  fineDrag: fineScale,
};
const pinhole = { ...axis, limit: 30, perTurn: 50, fineTurn: fineScale };
export const knobs = {
  trapZUm: { ...axis, limit: 6500, perTurn: 150, label: "Z · Focus" },
  pitchRad: { ...mirror, label: "Pitch" },
  yawRad: { ...mirror, label: "Yaw" },
  stageMm: {
    label: "Micrometer",
    limit: micrometer.limitMm,
    perTurn: micrometer.pitchMm,
    perPixel: 0.005,
    step: micrometer.pitchMm / micrometer.divisions,
    fineTurn: 0.001,
    fineDrag: 0.001,
  },
  focusUm: { ...axis, label: "X · Focus" },
  stageYUm: { ...axis, label: "Y · Horizontal" },
  stageZUm: { ...axis, label: "Z · Vertical" },
  offsetUm: { ...pinhole, label: "Horizontal offset" },
  verticalUm: { ...pinhole, label: "Vertical offset" },
};
export type Knob = keyof typeof knobs;
export function isKnob(key?: string): key is Knob {
  return !!key && Object.hasOwn(knobs, key);
}
export const knobAngle = (key: Knob, value: number) =>
  (2 * Math.PI * value) / knobs[key].perTurn;

export function stageReading(mm: number) {
  return String(Number((mm * 1000).toFixed(5)));
}

export function knobReading(a: Assembly, key: Knob) {
  const value = a[key] ?? 0;
  if (key === "stageMm") return stageReading(value) + " µm";
  if (key === "pitchRad" || key === "yawRad")
    return (value * 1000).toFixed(3) + " mrad";
  return value + " µm";
}

export function adjustKnob(a: Assembly, key: Knob) {
  const { limit, perTurn, perPixel, step, fineTurn, fineDrag } = knobs[key];
  let value = a[key] ?? 0;
  // Scale only the latest movement so Shift never jumps or loses small turns.
  return (delta: number, unit: "rad" | "px" | "step", fine: boolean) => {
    const scale =
      unit === "rad"
        ? (perTurn / (2 * Math.PI)) * (fine ? fineTurn : 1)
        : (unit === "px" ? perPixel : step) * (fine ? fineDrag : 1);
    value = clamp(value + delta * scale, -limit, limit);
    return {
      ...a,
      [key]: key.endsWith("Um") ? Number(value.toFixed(2)) : value,
    };
  };
}
