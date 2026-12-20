import {
  focalLength,
  objective,
  optics,
  pinholeUm,
  round,
  type Assembly,
  type Optic,
} from "./catalog.ts";
import type { fluorescence, traceFree } from "./interference.ts";
import { output } from "./source.ts";
import { rootScan, scanPixels } from "./root.ts";
import { response } from "./pinhole.ts";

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
export function microscope(
  excitation?: Beam,
  emission?: ReturnType<typeof fluorescence>,
) {
  const dark = (status: string) => ({
    status,
    outside: false,
    signal: 0,
    peak: 0,
    image: undefined,
    span: 0,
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
  if (stop === "Emission filter")
    return dark(
      "Emission filter blocks excitation. Move it to the return beam.",
    );
  const splitter = index(route, "Dichroic");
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
  if (emission.stop === "Excitation filter")
    return dark(
      "Excitation filter blocks fluorescence. Move it before the dichroic mirror.",
    );
  const dichroic = path.indexOf(route[splitter]);
  if (path[0]?.optic !== "MY20X-824" || dichroic < 0)
    return dark(
      "Align the objective and slide to return light through the dichroic mirror.",
    );
  const tube = path.findIndex(
    (a) => a.optic && optics[a.optic].type === "Lens",
  );
  if (tube <= dichroic || focalLength(path[tube]) <= 0)
    return dark(
      "Add a positive tube lens on the return beam after the dichroic mirror. Try a 100 mm generic lens.",
    );
  const f = focalLength(path[tube]),
    magnification = f / objective.focalLengthMm;
  const hole = emission.pinhole;
  const stopIndex = index(path, "Pinhole");
  const diameter = hole ? pinholeUm(path[stopIndex]) : 0;
  const airy =
    (((1.22 * emission.light.wavelengthNm) / 1000) * magnification) /
    objective.na;
  const detail =
    magnification +
    "× · " +
    (hole
      ? diameter + " µm · " + (diameter / airy).toFixed(2) + " Airy units"
      : stopIndex < 0
        ? "No pinhole in beam"
        : "Pinhole outside image plane");
  const slide = emission.sample;
  const span = slide.pointTargets ? 0 : (slide.scanWidthUm ?? 200);
  // The trace supplies collection losses through the other optics, including
  // the finite photodiode. Apply the pinhole once per emitting point.
  const power =
    emission.stop === "Photodetector"
      ? (output(emission.light) * emission.transverse.power) / 5
      : 0;
  const section = (depth: number) =>
    response(
      hole,
      depth,
      1000 * excitation.wave.radiusAt(emission.focusMm + depth / 1000),
    );
  const focus = section(0);
  const peak = power * focus.point(0, 0);
  const image = span
    ? power
      ? rootScan(slide, (z) => (z === 0 ? focus : section(z)))
      : new Float32Array(scanPixels ** 2)
    : pointScan(slide, focus.point, excitation.wave.radius * 1000);
  const width = span ? scanPixels : 432;
  const signal = power * image[(image.length + width) / 2];
  const steps = [slide.focusUm, slide.stageYUm, slide.stageZUm].map((um) =>
    round(-um),
  );
  const outside =
    power > 0 &&
    focus.fraction > 0 &&
    steps.some(Boolean) &&
    !image.some(Boolean);
  let status = light.wavelengthNm + " → " + emission.light.wavelengthNm + " nm";
  if (!power)
    status = emission.stop
      ? "Return beam blocked. Check the pinhole and detector."
      : "Place a photodetector on the return beam.";
  else if (outside) {
    const moves = steps.map((step, i) =>
      step ? "XYZ"[i] + " by " + step + "\u00a0µm" : "",
    );
    status =
      (span ? "Outside the root." : "The targets are outside the scan.") +
      " Move " +
      moves.filter(Boolean).join(", ") +
      ".";
  } else if (stopIndex < 0) status = "Open detection · More out-of-focus light";
  else if (!hole || Math.abs(hole.defocus) > 20)
    status =
      "Check focus. Place the pinhole about " + f + " mm beyond the tube lens.";
  else if (Math.hypot(hole.y, hole.z) > hole.radius)
    status = "Pinhole off center · Reduced in-focus light";
  return {
    signal,
    outside,
    peak,
    power,
    span,
    image,
    radiusUm: focus.radius,
    detail,
    status,
  };
}

// Evaluate the same displaced point response for the calibration slide.
function pointScan(
  slide: Assembly,
  point: (y: number, z: number) => number,
  waist: number,
) {
  const scale = 27,
    width = 432,
    height = 270;
  const image = new Float32Array(width * height);
  for (const [x, z] of targets) {
    const u = (8 + x + (slide.stageYUm ?? 0)) * scale;
    const v = (5 - z - (slide.stageZUm ?? 0)) * scale;
    const limit = 2 * waist * scale;
    for (
      let j = Math.max(0, Math.floor(v - limit));
      j < Math.min(height, v + limit);
      j++
    )
      for (
        let i = Math.max(0, Math.floor(u - limit));
        i < Math.min(width, u + limit);
        i++
      )
        image[j * width + i] += point((i - u) / scale, (v - j) / scale);
  }
  return image;
}

export function drawSlide(
  canvas: HTMLCanvasElement,
  result: ReturnType<typeof microscope>,
  gain: number,
) {
  canvas.width = result.span ? scanPixels : 432;
  canvas.height = result.span ? scanPixels : 270;
  const ctx = canvas.getContext("2d")!;
  if (!result.image) {
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return;
  }
  const bitmap = ctx.createImageData(canvas.width, canvas.height);
  const data = bitmap.data;
  let seed = 1209;
  for (let i = 0; i < result.image.length; i++) {
    // Fixed exposure with a soft highlight roll-off. Never renormalize a dim scan.
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const texture = result.span ? 0.86 + (0.28 * seed) / 4294967296 : 1;
    const v =
      255 *
      (1 -
        Math.exp(
          -1.35 * Math.sqrt(gain * result.power * result.image[i]) * texture,
        ));
    data[4 * i] = v * 0.14;
    data[4 * i + 1] = v;
    data[4 * i + 2] = v * 0.37;
    data[4 * i + 3] = 255;
  }
  ctx.putImageData(bitmap, 0, 0);
  if (result.span) {
    ctx.fillStyle = "white";
    ctx.fillRect(16, scanPixels - 18, scanPixels / 8, 4);
    ctx.font = "bold 17px system-ui";
    ctx.fillText(result.span / 8 + " µm", 16, scanPixels - 26);
  }
  ctx.beginPath();
  ctx.arc(
    canvas.width / 2,
    canvas.height / 2,
    result.span ? 6 : 14,
    0,
    Math.PI * 2,
  );
  ctx.strokeStyle = "#ffffffaa";
  ctx.stroke();
}
