import {
  focalLength,
  objective,
  optics,
  pinholeUm,
  type Assembly,
  type Optic,
} from "./catalog.ts";
import type { traceFree } from "./interference.ts";
import { output } from "./source.ts";

type Beam = ReturnType<typeof traceFree>;
// Coordinates of the point targets on the test slide, in µm from its center.
const targets = [
  [0, 0],
  [-6, 3],
  [-3, 1],
  [-2.2, 1],
  [1, 2.6],
  [5, 2],
  [6.5, 2],
  [4, -2],
  [-4, -3],
  [0, -2.2],
  [0.6, -2.2],
];
export function microscope(excitation?: Beam, emission?: Beam) {
  const dark = (status: string) => ({
    status,
    signal: 0,
    peak: 0,
    points: [] as number[][],
    radiusUm: 0,
    detail: "",
  });
  if (!excitation) return dark("Add a light source and set it to 488 nm.");
  const { light, route, stop } = excitation;
  if (!output(light)) return dark("Turn on the light source.");
  if (light.wavelengthNm < 473 || light.wavelengthNm > 488)
    return dark((stop ? stop + " · " : "") + "Set the source to 488 nm.");
  const index = (route: Assembly[], id: Optic) =>
    route.findIndex((a) => a.optic === id);
  const filter = index(route, "Excitation"),
    splitter = index(route, "Dichroic");
  if (filter < 0 || (splitter >= 0 && filter > splitter))
    return dark("Place an excitation filter before the dichroic mirror.");
  if (splitter < 0)
    return dark("Place a dichroic mirror on the excitation beam.");
  if (index(route, "MY20X-824") < splitter)
    return dark(
      "Place the objective on the reflected beam. Try 75 mm from the dichroic mirror.",
    );
  if (stop !== "Fluorescent sample" || !emission)
    return dark(
      "Center the fluorescent sample 50 mm beyond the objective post.",
    );
  const path = emission.route;
  if (path[0]?.optic !== "MY20X-824" || !path.includes(route[splitter]))
    return dark(
      "Align the objective and slide to return light through the dichroic mirror.",
    );
  const pass = index(path, "Emission");
  if (pass <= path.indexOf(route[splitter]))
    return dark(
      "Place the emission filter beyond the dichroic mirror on the return beam.",
    );
  const tube = path.findIndex(
    (a) => a.optic && optics[a.optic].type === "Lens",
  );
  if (tube <= pass || focalLength(path[tube]) <= 0)
    return dark(
      "Add a positive tube lens after the emission filter. Try a 100 mm generic lens.",
    );
  const f = focalLength(path[tube]),
    magnification = f / objective.focalLengthMm;
  const hole = index(path, "Pinhole");
  if (hole <= tube)
    return dark("Place the pinhole about " + f + " mm beyond the tube lens.");
  const radius = emission.spots[hole]?.radius ?? Infinity;
  const diameter = pinholeUm(path[hole]);
  const airy =
    (((1.22 * emission.light.wavelengthNm) / 1000) * magnification) /
    objective.na;
  const detail =
    magnification +
    "× · " +
    diameter +
    " µm · " +
    (diameter / airy).toFixed(2) +
    " Airy units";
  const problem =
    Math.abs(path[hole].offsetUm ?? 0) > diameter / 2
      ? "Center the pinhole on the beam."
      : radius > 0.1
        ? "Check focus. Place the pinhole about " +
          f +
          " mm beyond the tube lens."
        : emission.stop !== "Photodetector"
          ? "Place a photodetector just beyond the pinhole."
          : "";
  // The field includes pupil, pinhole and detector losses. Scale to a 5 mW reference.
  const peak =
    emission.stop === "Photodetector"
      ? (output(emission.light) * emission.transverse.power) / 5
      : 0;
  const radiusUm =
    1 /
    Math.hypot(
      1 / (excitation.wave.radius * 1000),
      magnification / Math.hypot(radius * 1000, diameter / 2),
    );
  const slide = route.at(-1)!;
  const points = targets.map(([x, z]) => [
    x + (slide.stageYUm ?? 0),
    z + (slide.stageZUm ?? 0),
  ]);
  const signal =
    peak *
    points.reduce(
      (sum, [x, z]) => sum + Math.exp((-2 * (x * x + z * z)) / radiusUm ** 2),
      0,
    );
  const visible = points.some(([x, z]) => Math.abs(x) <= 8 && Math.abs(z) <= 5);
  return {
    points,
    peak,
    signal,
    radiusUm,
    detail,
    status:
      problem ||
      (!visible && "The targets are outside the scan. Center the XYZ stage.") ||
      light.wavelengthNm + " → " + emission.light.wavelengthNm + " nm",
  };
}

// Approximate a 16 × 10 µm sample scan by convolving isolated points with a Gaussian response.
export function drawSlide(
  canvas: HTMLCanvasElement,
  result: ReturnType<typeof microscope>,
) {
  const ctx = canvas.getContext("2d")!,
    scale = canvas.width / 16;
  ctx.fillStyle = "#030c11";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!result.peak) return;
  const radius = 2 * result.radiusUm * scale;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = Math.min(1, Math.sqrt(result.peak));
  for (const [x, z] of result.points) {
    const u = (8 + x) * scale,
      v = (5 - z) * scale;
    const spot = ctx.createRadialGradient(u, v, 0, u, v, radius);
    for (let i = 0; i <= 16; i++)
      spot.addColorStop(
        i / 16,
        "rgba(67,255,124," + Math.exp(-8 * (i / 16) ** 2) + ")",
      );
    ctx.fillStyle = spot;
    ctx.fillRect(u - radius, v - radius, radius * 2, radius * 2);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(canvas.width / 2, canvas.height / 2, 14, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#ffffffaa";
  ctx.stroke();
}
