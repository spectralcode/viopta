/// <reference types="vite/client" />
import ScanWorker from "./scan-worker.ts?worker&inline";
import * as T from "three";
import { burst, pulseTable, screwAt, type Physics } from "./pulse";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  dispose,
  makeAssembly,
  makePointer,
  makeTable,
  makeIsolationBase,
  scatterScrews,
  rounded,
} from "./hardware";
import {
  beamSpot,
  platforms,
  pointerRay,
  shine,
  type BeamSegment,
} from "./walk";
import {
  measureDepth,
  releaseDepth,
  shadeAssembly,
  shadeTable,
} from "./contact-shadows";
import { isKnob, knobAngle, type Knob } from "./knobs";
import {
  baseHeight,
  balancedReceiver,
  cageScrew,
  opticalDensity,
  carriage,
  directions,
  defaultTable,
  isPlate,
  isolationTable,
  foldMirror,
  replaceAssembly,
  snap,
  footprint,
  footprintOffset,
  offset,
  galvo,
  opticType,
  isDetector,
  screenWidthMm,
  scanWidthUm,
  specimens,
  type Table,
  type Assembly,
  type Direction,
} from "./catalog";

import {
  simulate,
  pathData,
  inspectBeam,
  type Simulation,
  type BeamPath,
} from "./simulation";
import type { Measurement } from "./builder";
import { scanSize, type microscope } from "./microscope";
import { type adaptiveImage, fiberPorts, columns } from "./adaptive";
import { partOwner, previewId } from "./parts";
import thumbnails from "./thumbnails.json";
import { createDetector, expose, formatPower, formatSignal } from "./detector";
import { csv } from "./files";
import type { balanced } from "./oct";

import { cageSlide } from "./kit";
import { showTrap } from "./trap-camera";
import { bins, type ghostImage, ghostPixels } from "./ghost";
import { createPlot, draggable } from "./plot";
import { output, spectrum, type Light } from "./source";

import {
  byId,
  button,
  control,
  details,
  downloadText,
  fill,
  input,
  select as selectField,
} from "./controls";
const canvas = document.querySelector("canvas")!;
const context = canvas.getContext("webgl2", { antialias: true, alpha: true });
if (!context) byId("unavailable").hidden = false;
const renderer = new T.WebGLRenderer({
  canvas,
  context: context!,
  antialias: true,
  alpha: true,
});
const scene = new T.Scene();
scene.userData.frame = 0;
scene.matrixWorldAutoUpdate = false;
// Keep shader programs alive until their replacements have drawn once.
const retired: T.Object3D[] = [];
const beams = new T.Group();
const beamSegments: BeamSegment[] = [];
scene.add(beams);
let dirty: boolean | "motion" = false;
let measurement: Measurement = "Off";
export const detector = createDetector(
  byId("fringes") as HTMLCanvasElement,
  byId("span"),
);
const mipmaps = () =>
  Array.from({ length: 9 }, (_, i) => {
    const level = document.createElement("canvas");
    level.width = level.height = 256 >> i;
    return level;
  });
const primaryLevels = mipmaps();
let activeScreen = 0;
const beamStatus = new Map<Assembly, string>();

// Integrate the scattered light along the camera ray inside each beam segment.
// The squared radius is quadratic in distance in a homogeneous medium.
function showPath(
  beam: BeamPath,
  group = beams,
  segments = beamSegments,
  gain?: number,
) {
  const handheld = gain !== undefined;
  const { light, skip, guideNm } = beam;
  // Make single photons and the two half-maximum wavelengths visible only in the view.
  const visible = handheld || paths.getAttribute("aria-pressed") === "true";
  if (guideNm && !visible) return;
  const power = beam.pair
    ? 5
    : (output(light) * (gain ?? 1)) / (guideNm ? 2 : 1);
  if (!power) return;
  const color = new T.Color(spectrum(guideNm ?? light.wavelengthNm).color);
  const { path, radii, spots, sections } = beam;
  if (path.length > 1) {
    const oct = light.sweepNm > 0 || beam.line || beam.reference;
    const heights = beam.line ? beam.heights : radii;
    for (let i = skip + 1; i < path.length; i++) {
      const a = path[i - 1],
        direction = new T.Vector3().subVectors(path[i], a),
        distance = direction.length();
      const section = sections[i - 1];
      if (
        distance < 0.001 ||
        section.endMm === sections[i - 2]?.endMm ||
        section.fraction < 1e-8 ||
        section.medium === "objective"
      )
        continue;
      if (
        section.medium === "air" &&
        section.weight > 0 &&
        (!handheld || i > 1)
      )
        segments.push({ beam, index: i });
      if (!visible) continue;
      // The table edge ends the measured path, but it doesn't absorb light.
      const fade = i === path.length - 1 ? beam.fade : 0;
      const length = distance + fade;
      const scale = (length / distance) ** 2;
      direction.normalize();
      const rotation = new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        direction,
      );
      const inverse = rotation.clone().invert();
      const r = Math.hypot(0.26, radii[i - 1]),
        s = Math.hypot(0.26, fade ? beam.endRadius : radii[i]);
      const h = Math.hypot(0.26, heights[i - 1]),
        k = beam.line
          ? Math.hypot(0.26, fade ? beam.endHeight : heights[i])
          : s;
      const geometry = new T.CylinderGeometry(
        2.6 * Math.max(s, k),
        2.6 * Math.max(r, h),
        length,
        real ? 24 : 10,
      );
      // Keep the objective's pupil edge visible even in Fast mode.
      const image =
        real || sections[i - 2]?.medium === "objective"
          ? section.profile
          : undefined;
      const map = image
        ? new T.DataTexture(
            image.amplitude,
            image.size,
            image.size,
            T.RedFormat,
          )
        : null;
      if (map) {
        map.minFilter = map.magFilter = T.LinearFilter;
        map.needsUpdate = true;
      }
      // Compress OCT path losses only for display. A 4% sample sends just
      // 1% of the source power between the cubes. Zero return stays dark.
      const weight = oct
        ? Math.log1p(1000 * section.weight) / Math.log(1001)
        : section.weight;
      const material = new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        uniforms: {
          tint: { value: color },
          power: {
            value:
              power *
              weight *
              (map ? 1 : section.fraction) *
              (section.medium === "glass" ? 0.12 : 1),
          },
          fade: { value: fade },
          segment: {
            value: new T.Vector4(length, r * r, s * s, section.spread * scale),
          },
          vertical: {
            value: new T.Vector3(
              h * h,
              k * k,
              (beam.line ? section.verticalSpread : section.spread) * scale,
            ),
          },
          densityMap: { value: map },
          fieldWidth: { value: image?.width ?? 0 },
          right: {
            value: new T.Vector3().copy(section.right).applyQuaternion(inverse),
          },
          up: {
            value: new T.Vector3().copy(section.up).applyQuaternion(inverse),
          },
          gaussian: { value: light.gaussian },
        },
        defines: { SAMPLES: real ? 16 : 1 },
        vertexShader: `
          varying vec3 start,ray;
          void main(){
            vec4 p=modelViewMatrix*vec4(position,1.);
            start=position;
            ray=transpose(mat3(modelViewMatrix))*(isOrthographic?vec3(0.,0.,-1.):p.xyz);
            gl_Position=projectionMatrix*p;
          }`,
        fragmentShader: `
          varying vec3 start,ray;
          uniform vec4 segment;
          uniform vec3 tint,right,up,vertical;
          uniform float power,fieldWidth,fade;
          uniform bool gaussian;
          uniform sampler2D densityMap;
          vec2 width2(float y){
            float f=clamp(y/segment.x+0.5,0.,1.);
            return max(vec2(0.06),mix(vec2(segment.y,vertical.x),vec2(segment.z,vertical.y),f)-vec2(segment.w,vertical.z)*f*(1.-f));
          }
          void main(){
            vec3 d=normalize(ray);
            float slope=max(0.000001,dot(d.xz,d.xz));
            float end=(segment.x*0.5-sign(d.y)*start.y)/max(abs(d.y),0.000001);
            float closest=clamp(-dot(start.xz,d.xz)/slope,0.,end);
            vec2 w2=width2(start.y+d.y*closest);
            float halfSpan=2.6*sqrt(max(w2.x,w2.y)/slope);
            float first=max(0.,closest-halfSpan);
            float stride=(min(end,closest+halfSpan)-first)/float(SAMPLES);
            float density=0.;
            for(int j=0;j<SAMPLES;j++){
              vec3 p=start+d*(first+(float(j)+0.5)*stride);
              vec2 widths=width2(p.y);
              float radius2=sqrt(widths.x*widths.y);
              float r2=dot(p.xz,p.xz)/widths.x+pow(abs(dot(p,up)),2.)*(1./widths.y-1./widths.x);
              float value=gaussian?exp(-2.*r2):0.5*step(r2,1.);
              if(fieldWidth>0.){
                vec2 uv=vec2(dot(p,right),dot(p,up))/(sqrt(widths)*fieldWidth)+0.5;
                float field=texture2D(densityMap,uv).r*1.328125;
                value=field*field;
              }
              if(fade>0.){
                float f=smoothstep(0.,fade,segment.x*0.5-p.y);
                value*=f*f;
              }
              density+=value/radius2;
            }
            float brightness=1.-exp(-0.25*sqrt(max(0.,power*density*stride)));
            gl_FragColor=vec4(tint,brightness);
            #include <colorspace_fragment>
          }`,
      });
      const volume = new T.Mesh(geometry, material);
      volume.quaternion.copy(rotation);
      volume.position.copy(a).addScaledVector(direction, length / 2);
      group.add(volume);
    }
  }
  for (const spot of spots) {
    if (spot.index <= skip) continue;
    const incident =
      power *
      sections[spot.index - 1].weight *
      sections[spot.index - 1].fraction;
    const glow = new T.Mesh(
      new T.PlaneGeometry(1, 1),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        uniforms: {
          tint: { value: color },
          intensity: {
            value: Math.min(1, Math.sqrt(incident) / Math.max(1, spot.radius)),
          },
        },
        vertexShader: `varying vec2 v;void main(){v=uv-0.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `uniform vec3 tint;uniform float intensity;varying vec2 v;
        void main(){float r=dot(v,v);gl_FragColor=vec4(tint+vec3(0.4*exp(-90.*r)),intensity*(exp(-55.*r)+0.25*exp(-18.*r)));
          #include <colorspace_fragment>
        }`,
      }),
    );
    glow.material.forceSinglePass = true;
    glow.scale.setScalar(Math.max(5, spot.radius * 5));
    glow.position.copy(spot.normal).multiplyScalar(0.14).add(spot.point);
    glow.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), spot.normal);
    if (beam.line && Math.abs(spot.normal.z) < 0.001) {
      glow.rotation.set(
        Math.PI / 2,
        0,
        Math.atan2(spot.normal.x, -spot.normal.y),
        "ZXY",
      );
      glow.scale.set(
        Math.max(0.6, spot.radius * 5),
        Math.max(0.6, beam.heights[spot.index] * 5),
        1,
      );
    }
    group.add(glow);
  }
}
const paths = byId("paths");
paths.onclick = () => {
  paths.setAttribute(
    "aria-pressed",
    String(paths.getAttribute("aria-pressed") !== "true"),
  );
  requestSimulation();
};
const meterList = byId("meterList");
const plot = createPlot(byId("livePlot"), meterList);
export const panels = Array.from(
  document.querySelectorAll<HTMLDetailsElement>("details.float"),
);
for (const panel of panels) draggable(panel);
function buildMeters(previous: Assembly[]) {
  let number = 0;
  const screens = items.filter((a) => a.role === "Screen");
  meterList.innerHTML = items
    .map((a, i) => {
      const name =
        a.optic === "Camera"
          ? "2D camera"
          : a.optic === "Photodiode"
            ? "Detector " + ++number
            : a.role === "Screen" && screens.length > 1
              ? "Screen " + (screens.indexOf(a) + 1)
              : a.role === "Balanced detector"
                ? "PD+ − PD−"
                : a.role === "Screen" || isDetector(a)
                  ? a.role
                  : "";
      return name
        ? `<div><button data-sensor="${i}" id="meter${i}" title="Select ${name}">${name}<output></output><small></small></button>
          <label title="Plot ${name} over time"><input type="checkbox" data-plot="${i}" value="${name}" aria-label="Plot ${name} over time">Plot</label></div>`
        : "";
    })
    .join("");
  byId("meters").hidden = !meterList.childElementCount;
  plot.bind(previous, items);
}
function reading(
  sensor: Assembly,
  value: number,
  detail: string,
  fraction?: number,
) {
  const index = items.indexOf(sensor);
  const row = button("meter" + index);
  const relative = fraction === undefined;
  plot.record(index, value, relative);
  row.disabled = canvas.classList.contains("placing");
  row.querySelector("output")!.textContent = relative
    ? formatSignal(value)
    : isDetector(sensor) && sensor.role !== "Balanced detector"
      ? value.toFixed(3) + " mW"
      : formatPower(value);
  row.querySelector("small")!.textContent = detail;
  if (fraction === undefined) row.style.removeProperty("--level");
  else row.style.setProperty("--level", Math.min(100, 100 * fraction) + "%");
}
const ghostMode = selectField("ghostMode");
const ghostCanvas = byId("ghostImage") as HTMLCanvasElement;
ghostCanvas.width = ghostCanvas.height = bins;
const palette = [
  "#050410",
  "#421264",
  "#8b297f",
  "#d74772",
  "#fa9258",
  "#fff7c0",
];
byId("ghostPalette").style.background =
  "linear-gradient(to right," + palette.join(",") + ")";
function showGhost(result: ReturnType<typeof ghostImage>) {
  ghostMode.onchange = () => paintGhost(result);
  paintGhost(result);
}
function paintGhost(result: ReturnType<typeof ghostImage>) {
  const {
    delay,
    status,
    exposureS,
    cameraRate,
    bucketRate,
    trueRate,
    accidentalRate,
    field,
    gatePs,
  } = result;
  const mode = ghostMode.value;
  const { image, max } = ghostPixels(result, mode);
  const ctx = ghostCanvas.getContext("2d")!;
  const pixels = ctx.createImageData(bins, bins);
  const colors = palette.map((c) => parseInt(c.slice(1), 16));
  image.forEach((v, i) => {
    const level = v * (colors.length - 1);
    const j = Math.min(colors.length - 2, Math.floor(level));
    for (let channel = 0; channel < 3; channel++) {
      const shift = (2 - channel) * 8;
      const a = (colors[j] >> shift) & 255,
        b = (colors[j + 1] >> shift) & 255;
      pixels.data[4 * i + channel] = a + (b - a) * (level - j);
    }
    pixels.data[4 * i + 3] = 255;
  });
  ctx.putImageData(pixels, 0, 0);
  byId("ghostMax").textContent =
    mode === "transmission" ? max * 100 + "%" : Math.ceil(max) + " counts";
  byId("ghostStatus").textContent =
    mode === "singles" && cameraRate > 4001
      ? "Camera alone · No leaf contrast"
      : status;
  byId("ghostHint").textContent =
    mode === "singles"
      ? "All camera detections. These photons never pass through the leaf."
      : mode === "pairs"
        ? "Counts per camera bin include true pairs and chance matches. Brighter illumination also raises the count."
        : "Raw counts minus estimated chance matches, divided by expected counts without a leaf. Color shows the percentage transmitted.";
  byId("ghostStats").textContent = [
    [
      field && mode !== "singles" ? Math.round(field) + " µm field" : "",
      exposureS + " s",
      gatePs + " ps gate",
    ]
      .filter(Boolean)
      .join(" · "),
    `Camera ${Math.round(cameraRate)}/s · Bucket ${Math.round(bucketRate)}/s`,
    `True pairs ${trueRate.toFixed(1)}/s · Accidental ${accidentalRate.toFixed(2)}/s`,
    delay
      ? `Path delay ${Math.round(delay)} ps · Set ${result.delayPs} ps`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function showFibers(items: Assembly[]) {
  const hub = items.find((a) => a.optic === "Coupler");
  if (!hub) return;
  const port = (a: Assembly, x: number, y: number) =>
    new T.Vector3(x, y, 0)
      .applyAxisAngle(new T.Vector3(0, 0, 1), a.rotationRad)
      .add(new T.Vector3(a.xMm, a.yMm, a.heightMm));
  for (const [i, id] of fiberPorts.entries()) {
    const a = items.find((b) => b.optic === id);
    if (!a) continue;
    const sign = i < 2 ? 1 : -1,
      x = i % 2 ? -8 : 8;
    const start = port(hub, x, sign * 29);
    const end = port(a, 0, -sign * 40);
    const mid = start.clone().lerp(end, 0.5);
    mid.z = Math.max(3, mid.z - 35);
    const curve = new T.CatmullRomCurve3([
      start,
      port(hub, x, sign * 40),
      mid,
      port(a, 0, -sign * 52),
      end,
    ]);
    beams.add(
      new T.Mesh(
        new T.TubeGeometry(curve, 36, 1.35, 8),
        new T.MeshStandardMaterial({ color: 0xe9a33b, roughness: 0.65 }),
      ),
    );
  }
}

function showAdaptive(image: ReturnType<typeof adaptiveImage>) {
  const { laser, sensor, peak, section, rangeMm, rms, strehl } = image;
  const ctx = (id: string) => (byId(id) as HTMLCanvasElement).getContext("2d")!;
  byId("aoScan").hidden = laser;
  byId("aoRange").textContent = "0–" + rangeMm.toFixed(2) + " mm ↓";
  byId("aoAxial").textContent = image.resolutionUm
    ? `Axial ${image.resolutionUm.toFixed(1)} µm`
    : "";
  byId("aoPeak").textContent = peak
    ? `Peak ${Math.round(image.peakMm * 1000)} µm · X ${image.x.toFixed(2)} · Y ${image.y.toFixed(2)} mm`
    : "";
  byId("aoStatus").textContent = image.status;
  byId("correctDM").hidden = !laser;
  button("correctDM").disabled = !sensor;
  const wave = ctx("aoWave");
  wave.fillStyle = "#091321";
  wave.fillRect(0, 0, 160, 128);
  byId("aoPupil").hidden = !image.illuminated;
  if (!laser || sensor)
    image.map.forEach((v, i) => {
      if (!v) return;
      const t = Math.min(1, Math.abs(v) / 0.6);
      wave.fillStyle = `hsl(${v < 0 ? 208 : 12} 83% ${93 - 48 * t}%)`;
      wave.fillRect((i % 40) * 4, Math.floor(i / 40) * 4, 4, 4);
    });
  byId("aoQuality").textContent =
    laser && !sensor
      ? "No wavefront signal"
      : `${laser ? "Wavefront sensor" : "Open-loop estimate"}\n${rms.toFixed(3)} µm RMS · ${Math.round(100 * strehl)}% Strehl\nFocus ${image.focusUm.toFixed(1)} µm`;
  if (laser) return;
  const screen = ctx("aoSection"),
    frame = screen.createImageData(columns, image.depth.length);
  const level = (v: number) =>
    Math.max(0, Math.min(1, 1 + Math.log10(v / 0.01) / 2.8));
  section.forEach((v, i) => {
    const l = level(v);
    frame.data[4 * i] = 5 + l * 250;
    frame.data[4 * i + 1] = 12 + l * 243;
    frame.data[4 * i + 2] = 22 + l * 233;
    frame.data[4 * i + 3] = 255;
  });
  screen.putImageData(frame, 0, 0);
  const readout = selectField("aoReadout");
  const plot = ctx("aoTrace");
  function paint() {
    const raw = readout.selectedIndex === 1;
    const values = raw ? image.raw : image.depth;
    const max = Math.max(1e-10, ...values);
    const { width: w, height: h } = plot.canvas;
    plot.fillStyle = "#081320";
    plot.fillRect(0, 0, w, h);
    plot.strokeStyle = "#65c8ff";
    plot.beginPath();
    values.forEach((v, i) =>
      plot.lineTo(
        (i * w) / values.length,
        h - 3 - (raw ? v / max : level(v)) * (h - 6),
      ),
    );
    plot.stroke();
  }
  readout.onchange = paint;
  paint();
}

function showScans(results: Simulation["results"], span: number) {
  const gain = selectField("scanGain");
  const render = () =>
    byId("enlargeScan")
      .querySelectorAll("canvas")
      .forEach((canvas, i) => {
        const result = results[i] ?? results[0];
        canvas.setAttribute(
          "aria-label",
          `Detector ${i + 1} · ${result.status}`,
        );
        drawSlide(canvas, { ...result, span }, +gain.value);
      });
  gain.onchange = render;
  render();
}

function drawSlide(
  canvas: HTMLCanvasElement,
  result: ReturnType<typeof microscope>,
  gain: number,
) {
  const { width, height } = scanSize(result.span);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  if (!result.image) {
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, width, height);
    return;
  }
  const bitmap = ctx.createImageData(width, height);
  const data = bitmap.data;
  const nm = result.wavelengthNm;
  const tint = !nm
    ? [1, 1, 1]
    : nm === 520
      ? [0.14, 1, 0.37]
      : spectrum(nm).rgb.map((value) => Math.max(0.1, value / 255));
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
    data[4 * i] = v * tint[0];
    data[4 * i + 1] = v * tint[1];
    data[4 * i + 2] = v * tint[2];
    data[4 * i + 3] = 255;
  }
  ctx.putImageData(bitmap, 0, 0);
  if (result.span) {
    ctx.fillStyle = "white";
    ctx.fillRect(16, height - 18, width / 8, 4);
    ctx.font = "bold 17px system-ui";
    ctx.fillText(result.span / 8 + " µm", 16, height - 26);
  }
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, result.span ? 6 : 14, 0, Math.PI * 2);
  ctx.strokeStyle = "#ffffffaa";
  ctx.stroke();
}

const beamPanel = details("beamReadout");
const marker = byId("beamMarker");
let inspectedPoint: T.Vector3 | undefined;
beamPanel.ontoggle = draw;
byId("beamDistance").innerHTML = control("probeMm", "From source", 0);
const probe = input("probeMm"),
  range = input("beamRange");
probe.min = "0";
probe.step = "any";

function formatAxes(x: number, y: number, unit: string) {
  const format = (n: number) =>
    Math.abs(n) < 1e-9 ? 0 : Number(n.toPrecision(5));
  const a = format(x),
    b = format(y);
  return (a === b ? a : a + " / " + b) + " " + unit;
}
function showReadings({ readings: rows, paths }: Simulation) {
  // Spectral guides are for rendering only.
  const measured = paths.filter((beam) => !beam.guideNm);
  const path = selectField("beamPath");
  const values = byId("beamValues");
  const save = button("exportPaths");
  const hint = byId("beamHint");
  const previous = path.value;
  const options = rows.map((r, i) => {
    const label =
      r.source + " → " + r.stop + (r.branch ? " · " + r.branch : "");
    return new Option(
      i + 1 + ". " + label,
      i + "-" + r.source + "-" + r.branch,
    );
  });
  path.replaceChildren(...options);
  path.value = previous;
  if (path.selectedIndex < 0)
    path.selectedIndex = Math.max(
      0,
      rows.findIndex((r) => r.stop === "Screen"),
    );
  path.hidden = save.hidden = !rows.length;
  const prev = button("beamPrev"),
    next = button("beamNext");
  const row = (name: string, value: string) => {
    const o = document.createElement("output");
    o.textContent = value;
    values.append(name, o);
  };
  function update(distance = Infinity) {
    const r = rows[path.selectedIndex],
      beam = measured[path.selectedIndex];
    values.replaceChildren();
    byId("beamSeek").hidden = !r?.lengthMm;
    inspectedPoint = undefined;
    if (!r) {
      hint.textContent = "Turn on a light source to measure its paths.";
      return;
    }
    const at = Math.min(r.lengthMm, Math.max(0, distance));
    probe.max = range.max = String(r.lengthMm);
    range.value = String(at);
    probe.value = String(Number(at.toFixed(6)));
    if (r.lengthMm) fill(range);
    prev.disabled = at === 0;
    next.disabled = at === r.lengthMm;
    const stops = beam.sections.map((s) => s.endMm);
    prev.onclick = () => seek(stops.filter((d) => d < at).at(-1) ?? 0);
    next.onclick = () => seek(stops.find((d) => d > at));
    const sample = inspectBeam(beam, at);
    const mm = (v: number) => Number(v.toFixed(6)) + " mm";
    row("Wavelength", r.wavelengthNm + " nm");
    row("Total path length", mm(r.lengthMm));
    if (!sample) {
      hint.textContent = "No propagation distance.";
      return;
    }
    inspectedPoint = new T.Vector3().copy(sample.point);
    row("Optical path here", mm(sample.opticalPathLengthMm));
    const { horizontal: h, vertical: v } = sample;
    if (!h || !v) {
      hint.textContent =
        "Inside " +
        (sample.medium === "objective" ? "the objective" : "glass") +
        ". Inspect the entrance or exit for beam size.";
      return;
    }
    row("Beam diameter", formatAxes(h.diameterMm, v.diameterMm, "mm"));
    if (h.waistDiameterMm !== undefined && v.waistDiameterMm !== undefined) {
      row(
        "Waist diameter",
        formatAxes(h.waistDiameterMm, v.waistDiameterMm, "mm"),
      );
      row("Waist offset", formatAxes(h.waistOffsetMm, v.waistOffsetMm, "mm"));
      row("Divergence", formatAxes(h.farFieldMrad, v.farFieldMrad, "mrad"));
    }
    if (sample.incidentMw != null)
      row("Incident power", formatPower(sample.incidentMw));
    if (r.endPart) row("End part", r.endPart);
    if (r.deviationAt) row("Rays deviate at", r.deviationAt);
    if (r.total) row("Rays off path", r.clipped + " / " + r.total);
    hint.textContent =
      (beam.line ? "Horizontal / vertical. " : "") +
      (h.waistDiameterMm !== undefined
        ? "The waist assumes free propagation. Positive offsets point ahead. Divergence is a half-angle. "
        : "") +
      (r.branch ? "T transmits, R reflects. " : "") +
      (r.total ? "Ray counts apply to the whole path." : "Chief ray only.");
  }
  function seek(mm?: number) {
    update(mm);
    draw();
  }
  path.onchange = () => seek();
  range.oninput = () => seek(range.valueAsNumber);
  probe.onchange = () =>
    seek(probe.value ? probe.valueAsNumber : range.valueAsNumber);
  save.onclick = () =>
    downloadText("viopta-beam-paths.csv", csv(rows), "text/csv;charset=utf-8");
  update(
    path.value === previous && +range.value < +range.max
      ? range.valueAsNumber
      : undefined,
  );
}

function requestSimulation(motion = false) {
  dirty = motion ? dirty || "motion" : true;
  draw();
}

// Keep one worker warm for the first edit. Release the rest when leaving a volume.
const solvers: Worker[] = [];
const capacity = Math.max(
  1,
  Math.min(3, (navigator.hardwareConcurrency || 2) - 1),
);
let canUseWorker = typeof Worker !== "undefined";
let submitted = 0,
  shown = 0;
type ScanProject = Parameters<typeof simulate>[0];
type PreparedScan = { key: string; result?: Simulation };
let prepared: PreparedScan | undefined;
let openingScan = false;

function sendScan(
  project: ScanProject,
  camera: number,
  receive: (data: Simulation) => void,
) {
  let worker = solvers.find((w) => !w.onmessage);
  if (!worker) {
    worker = new ScanWorker({ name: "Optical simulation" });
    solvers.push(worker);
    worker.onerror = (event) => {
      event.preventDefault();
      canUseWorker = false;
      requestSimulation();
    };
  }
  worker.onmessage = ({ data }: MessageEvent<Simulation>) => {
    worker.onmessage = null;
    receive(data);
    if (dirty) updateSimulation();
  };
  worker.postMessage([project, camera]);
}

// Compute the actual opening scan alongside WebGL startup. Never send a
// background result directly to the display, since the user may have edited it.
export function prepareScan({ assemblies, table, measurement }: ScanProject) {
  const project = { assemblies, table, measurement };
  const cache: PreparedScan = { key: JSON.stringify(project) };
  prepared = cache;
  if (!canUseWorker) return;
  try {
    sendScan(project, -1, (data) => {
      cache.result = data;
    });
  } catch {
    canUseWorker = false;
  }
}
function updateSimulation() {
  if (sandbox?.loose.size) {
    if (canUseWorker && solvers.some((w) => w.onmessage)) return;
    if (!sandbox.needsTrace(dirty === "motion" ? beamSegments : undefined)) {
      dirty = false;
      return;
    }
  }
  const { table } = surface;
  const project: ScanProject = sandbox?.loose.size
    ? {
        assemblies: sandbox.optics(),
        table,
        measurement: "Off",
        sceneOnly: true,
      }
    : { assemblies: items, table, measurement };
  const volume = project.assemblies.find(
    (a) => a.optic === "Slide" && a.specimen !== "points",
  );
  if (openingScan && volume) {
    openingScan = false;
    dirty = false;
    const cache =
      prepared?.key === JSON.stringify(project) ? prepared : undefined;
    const result = cache?.result ?? simulate(project, selected);
    if (cache) cache.result = result;
    display(result);
    return;
  }
  if (canUseWorker && (volume || project.sceneOnly)) {
    if (solvers.length >= capacity && solvers.every((w) => w.onmessage)) return;
    try {
      dirty = false;
      const layout = models,
        frame = ++submitted;
      sendScan(project, selected, (data) => {
        if (layout !== models || frame <= shown) return;
        shown = frame;
        display(data, dirty || frame < submitted ? volume : undefined);
        draw();
      });
      if (!project.sceneOnly) {
        byId("microscope").setAttribute("aria-busy", "true");
        button("exportPaths").disabled = true;
      }
      return;
    } catch {
      // Local browser policies can block workers. Run the same solver here.
      canUseWorker = false;
    }
  }
  for (const worker of solvers.splice(canUseWorker ? 1 : 0)) worker.terminate();
  dirty = false;
  display(simulate(project, selected));
}

// Compare the previous frame only. The complex field and beam textures are
// typed arrays, so serializing them as JSON would cost more than drawing them.
function unchanged(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (
    (a instanceof Float64Array && b instanceof Float64Array) ||
    (a instanceof Uint8Array && b instanceof Uint8Array)
  ) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => unchanged(Reflect.get(a, k), Reflect.get(b, k)))
  );
}

type Layer = {
  data: BeamPath | Simulation["screens"][number];
  group: T.Group;
  segments: BeamSegment[];
};
let layers: Layer[] = [];
function clearBeams() {
  layers = [];
  inspectedPoint = undefined;
  retired.push(...beams.children);
  beams.clear();
  beamSegments.length = 0;
}
let report: (result?: Simulation) => void;
export function onMeasurement(receive: typeof report) {
  report = receive;
}
function display(result: Simulation, pendingVolume?: Assembly) {
  const moving = !!sandbox?.loose.size;
  if (!moving || !layers.length || result.ao) clearBeams();
  if (result.ao) showFibers(sandbox?.optics() ?? items);
  if (moving) {
    // Keep an unchanged branch or screen, including its uploaded textures.
    beamSegments.length = 0;
    const inputs = [...result.screens, ...result.paths];
    for (const [i, data] of inputs.entries()) {
      let layer = layers[i];
      if (!layer || !unchanged(layer.data, data)) {
        if (layer) retired.push(layer.group.removeFromParent());
        const group = new T.Group(),
          segments: BeamSegment[] = [];
        if ("sections" in data) showPath(data, group, segments);
        else paintScreen(data, mipmaps(), group);
        beams.add(group);
        layers[i] = layer = { data, group, segments };
      }
      beamSegments.push(...layer.segments);
    }
    for (const layer of layers.splice(inputs.length))
      retired.push(layer.group.removeFromParent());
    return;
  }
  for (const beam of result.paths) showPath(beam);
  if (pendingVolume)
    return showScans(result.results, scanWidthUm(pendingVolume));
  byId("microscope").removeAttribute("aria-busy");
  button("exportPaths").disabled = false;
  report(result);
  const { results } = result;
  paths.hidden = !result.hasSource;
  byId("beamReadout").hidden = paths.hidden;
  showReadings(result);
  detector.show(undefined);
  if (result.trap) showTrap(result.trap);
  if (result.adaptive) showAdaptive(result.adaptive);
  showInstruments(result);
  if (result.ghost) showGhost(result.ghost);
  const stageMm = items.find((a) => a.stageMm !== undefined)?.stageMm;
  if (stageMm !== undefined)
    byId("stagePosition").textContent =
      Number((stageMm * 1000).toFixed(5)) + " µm";
  beamStatus.clear();
  for (const beam of result.status) {
    beamStatus.set(
      items[beam.index],
      !beam.on
        ? "Source off"
        : beam.count > 1
          ? beam.count + " paths · " + beam.reached + " reach a sensor"
          : (beam.stop || "Table edge") +
            " · " +
            beam.length.toFixed(1) +
            " mm from source" +
            (beam.clipped
              ? " · " + beam.clipped + "/" + beam.total + " rays deviate"
              : ""),
    );
  }
  const sample = items.find((a) => a.optic === "Slide");
  const sensors = result.sensors;
  sensors.forEach(({ index, powerMw, sourceMw, wavelengths, swept }, i) => {
    const sensor = items[index];
    if (sourceMw) {
      const fraction = powerMw / sourceMw;
      reading(
        sensor,
        powerMw,
        `${wavelengths.join(" + ")} nm${swept ? " center" : ""} · ${Number((fraction * 100).toPrecision(3))}% of source`,
        fraction,
      );
    } else if (sample) {
      const r = results[i] ?? results[0];
      const line = r.wavelengthNm
        ? r.wavelengthNm + " nm"
        : r.signal
          ? "Combined"
          : "No signal";
      reading(sensor, r.signal, line + " · Relative signal at center");
    } else {
      reading(
        sensor,
        0,
        !result.hasSource
          ? "Add a light source"
          : result.maxPower
            ? "No light · Check alignment"
            : "Source off",
        0,
      );
    }
  });
  if (!byId("microscope").hidden) {
    byId("slideScan").hidden = !sample || !sensors.length;
    const multiple = sensors.length > 1;
    const images = byId("enlargeScan");
    while (images.childElementCount > Math.max(1, sensors.length))
      images.lastChild!.remove();
    while (images.childElementCount < sensors.length)
      images.append(document.createElement("canvas"));
    const span = sample ? scanWidthUm(sample) : 0;
    byId("microStatus").textContent = multiple
      ? "Detectors · left to right"
      : results[0].status;
    byId("microSignal").textContent = multiple
      ? "Relative signal at center"
      : "Relative signal at center · " + formatSignal(results[0].signal);
    byId("microDetail").innerHTML = multiple
      ? sensors
          .map((a, i) => {
            const r = results[i] ?? results[0];
            return `<button class="reading" data-sensor="${a.index}">Detector ${i + 1}${r.wavelengthNm ? " · " + r.wavelengthNm + " nm" : ""}<strong>${formatSignal(r.signal)}</strong></button><small>${r.status.includes(" → ") ? r.detail : r.status}</small>`;
          })
          .join("")
      : results[0].detail;
    byId("scanLabel").textContent =
      specimens[sample?.specimen ?? "root"] +
      " · " +
      (span || "16 × 10") +
      " µm";
    showScans(results, span);
  }
}
function showScreen(
  result: Simulation["screens"][number],
  active: boolean,
  screenLevels: HTMLCanvasElement[],
) {
  const { lights } = result;
  const nm =
    [...new Set(lights.map((l) => l.wavelengthNm))].join(" + ") + " nm";
  const falseColor = lights.some((l) => spectrum(l.wavelengthNm).falseColor);
  if (active) {
    byId("readout").textContent = !result.paths.length
      ? "Interferogram"
      : "Interferogram · " + nm + (falseColor ? " · false color" : "");
    detector.show(result);
  }
  const power = paintScreen(result, screenLevels);
  reading(
    items[result.index],
    power,
    result.paths.length ? nm + " · Full screen estimate" : "No light",
    power / (lights.reduce((sum, l) => sum + output(l), 0) || 1),
  );
}
function paintScreen(
  result: Simulation["screens"][number],
  screenLevels: HTMLCanvasElement[],
  group = beams,
) {
  const { screen, horizontal } = result;
  // Filter the full screen at each mip level before the GPU blends between them.
  const power = expose(screenLevels[0], result);
  for (let i = 1; i < screenLevels.length; i++) {
    const level = screenLevels[i];
    const n = level.width;
    if (n >= 32) expose(level, result);
    else level.getContext("2d")!.drawImage(screenLevels[i - 1], 0, 0, n, n);
  }
  const texture = new T.CanvasTexture(screenLevels[0]);
  texture.mipmaps = screenLevels;
  texture.generateMipmaps = false;
  texture.colorSpace = T.SRGBColorSpace;
  const monitor = new T.Mesh(
    new T.PlaneGeometry(screenWidthMm, screenWidthMm),
    new T.MeshBasicMaterial({ map: texture }),
  );
  monitor.rotation.set(
    Math.PI / 2,
    0,
    Math.atan2(horizontal.y, horizontal.x),
    "ZXY",
  );
  // Clear the back plate even at the depth precision of the overview camera.
  monitor.position
    .copy(screen)
    .addScaledVector(new T.Vector3(horizontal.y, -horizontal.x, 0), 5.8);
  group.add(monitor);
  return power;
}
let fullDepth = false;
function showLine(image: NonNullable<Simulation["line"]>) {
  // Fixed camera gain for spectra so a dim return stays dim after clipping.
  const maximum = image.rangeMm
    ? 0.00028
    : image.raw.reduce((a, b) => Math.max(a, b), 1e-10);
  const depthLevel = (value: number) =>
    Math.max(0, 1 + Math.log10(value / 0.03) / 2.5);
  const paint = (id: string, data: Float32Array, log = false) => {
    const canvas = byId(id) as HTMLCanvasElement;
    const context = canvas.getContext("2d")!;
    const frame = context.createImageData(canvas.width, canvas.height);
    for (let i = 0; i < data.length; i++) {
      const level = log ? depthLevel(data[i]) : Math.sqrt(data[i] / maximum);
      const j = i * 4;
      frame.data[j] = 6 + 249 * level;
      frame.data[j + 1] = 13 + 242 * level;
      frame.data[j + 2] = 22 + 233 * level;
      frame.data[j + 3] = 255;
    }
    context.putImageData(frame, 0, 0);
  };
  paint("rawFrame", image.raw);
  const depth = button("depthSpan");
  const section = byId("sectionFrame") as HTMLCanvasElement;
  // Keep the depth origin fixed. Always show the full range if a leaf echo would be cropped.
  const fits =
    image.leafExtentMm > 0 && image.leafExtentMm + 0.015 < image.rangeMm / 2;
  function drawSection() {
    const zoom = fits && !fullDepth ? 2 : 1;
    const range = image.rangeMm / zoom;
    const data = image.depth.subarray(0, image.depth.length / zoom);
    const height = data.length / section.width;
    if (section.height !== height) section.height = height;
    section.style.aspectRatio =
      range && image.spanMm
        ? String(T.MathUtils.clamp(image.spanMm / range, 1.25, 3.2))
        : "";
    paint("sectionFrame", data, true);
    depth.disabled = !fits;
    depth.textContent = range ? "0–" + range.toFixed(2) + " mm ↓" : "";
    depth.title = !fits
      ? "Optical depth in air"
      : fullDepth
        ? "Show the near half of the depth range"
        : "Show full optical depth";
  }
  depth.onclick = () => {
    fullDepth = !fullDepth;
    drawSection();
  };
  drawSection();
  byId("losses").textContent = image.status;
  byId("spectrumSpan").textContent = image.lowNm
    ? Math.round(image.lowNm) + "–" + Math.round(image.highNm) + " nm →"
    : "";
  byId("lineFov").textContent = image.spanMm
    ? `FOV ${image.spanMm.toFixed(2)} mm ↔`
    : "";
  const lens = button("sampleLens");
  lens.hidden = image.sampleLens < 0;
  lens.value = String(image.sampleLens);
  byId("lineFocus").textContent =
    image.focusMm === undefined
      ? ""
      : `Focus ${Math.round(image.focusMm * 1000)} µm · Lateral ${(image.lateralMm * 1000).toFixed(1)} µm`;
  const position = Math.abs(image.scanMm) < 0.005 ? 0 : image.scanMm;
  byId("lineStats").textContent = image.spanMm
    ? `Illumination ${image.illuminationMm.toFixed(2)} mm · Scan ${position.toFixed(2)} mm` +
      (depthLevel(image.peak) > 0
        ? ` · Peak ${Math.round(image.peakMm * 1000)} µm`
        : "")
    : "";
}
function armLabels() {
  const sample = items.find((a) => a.role === "Sample");
  byId("sampleLabel").textContent = sample?.leaf
    ? "Leaf depth"
    : "Sample depth";
  const filter = items.find((a) => a.optic === "ND");
  if (filter)
    byId("filterOD").textContent = opticalDensity(filter).toFixed(2) + " OD";
  if (sample)
    byId("sampleDepth").textContent =
      Math.round(sample.depthMm! * 1000) + " µm";
}

function showPolarization(field: Simulation["polarization"], maxPower: number) {
  byId("splitterField").hidden = !field;
  byId("losses").textContent = field
    ? ""
    : maxPower
      ? "Aim a polarized beam at a polarizing splitter."
      : "Add a light source or turn it on.";
  if (!field) return;
  const { major, minor, angleDeg, horizontal, phaseDeg } = field;
  const curve = byId("fieldEllipse");
  curve.setAttribute("rx", String(74 * major));
  // An SVG ellipse with a zero radius vanishes even with a visible stroke.
  curve.setAttribute("ry", String(Math.max(0.01, 74 * minor)));
  curve.setAttribute("transform", `rotate(${-angleDeg})`);
  const linear = minor < 1e-6;
  byId("fieldState").textContent = linear
    ? "Linear · " + Number(angleDeg.toFixed(1)) + "°"
    : major - minor < 1e-6
      ? "Circular"
      : "Elliptical";
  const h = Math.round(horizontal * 100);
  byId("horizontalPower").textContent = "H " + h + "%";
  byId("verticalPower").textContent = "V " + (100 - h) + "%";
  byId("relativePhase").textContent = linear
    ? ""
    : "Δφ " + Math.round(phaseDeg) + "°";
}

function showInstruments({
  polarization,
  cameras,
  maxPower,
  line,
  screens,
  receivers,
}: Simulation) {
  if (measurement === "Polarization") showPolarization(polarization, maxPower);
  for (const { index, power } of cameras)
    reading(
      items[index],
      power,
      "Area sensor · Incident power",
      power / (maxPower || 1),
    );
  if (line) {
    armLabels();
    showLine(line);
  }
  const losses = byId("losses");
  if (activeScreen >= screens.length) activeScreen = 0;
  for (const [index, result] of screens.entries()) {
    const active = measurement === "Interferogram" && index === activeScreen;
    showScreen(
      result,
      active,
      index === activeScreen ? primaryLevels : mipmaps(),
    );
    if (!active) continue;
    if (screens.length > 1)
      byId("readout").textContent =
        "Screen " + (activeScreen + 1) + " · Interferogram";
    const { paths, pairs } = result;
    losses.textContent = !paths.length
      ? "No light reaches this screen. Check its position and direction."
      : !output(paths[0].light)
        ? "Source off"
        : paths.length === 1
          ? "One beam reaches the screen. Overlap two paths from one source for fringes."
          : paths.length === 2 && pairs.length
            ? "Path difference · " +
              (paths[1].opticalLength - paths[0].opticalLength).toFixed(6) +
              " mm"
            : paths.length + " paths · " + pairs.length + " coherent pairs";
    for (const [i, arm] of paths.entries()) {
      if (!output(arm.light)) continue;
      const line = document.createElement("div");
      line.className = arm.clipped ? "warn" : "";
      line.textContent = `Path ${i + 1} · ${arm.length.toFixed(1)} mm · ${arm.clipped ? `Clipped ${arm.clipped}/${arm.total} rays` : "Clear"}`;
      losses.append(line);
    }
  }
  const { plus, minus, scan } = receivers;
  if (scan) renderScan(scan, receivers.light, new Set(receivers.warnings));
  else if (plus && minus && plus.index === minus.index)
    differenceReading(items[plus.index], plus.power, minus.power, plus.light);
  else
    for (const port of [plus, minus])
      if (port)
        reading(
          items[port.index],
          port.power,
          port.hit ? port.light.wavelengthNm + " nm" : "No light",
          port.power / (output(port.light) || 1),
        );
}
function differenceReading(
  sensor: Assembly,
  plus: number,
  minus: number,
  light: Light,
) {
  reading(
    sensor,
    plus - minus,
    `PD+ ${formatPower(plus)} · PD− ${formatPower(minus)}`,
    Math.abs(plus - minus) / (output(light) || 1),
  );
}
function renderScan(
  result: ReturnType<typeof balanced>,
  light: Light,
  warnings: Set<string>,
) {
  const {
    signal,
    profile,
    binMm,
    peakMm,
    outOfRange,
    plusMw,
    minusMw,
    sweepUs,
    cycles,
    beatMhz,
    pathDifferenceMm,
  } = result;
  for (const sensor of items) {
    if (sensor.role === "Balanced detector")
      differenceReading(sensor, plusMw, minusMw, light);
    if (sensor.role !== "Detector +" && sensor.role !== "Detector −") continue;
    const power = sensor.role === "Detector +" ? plusMw : minusMw;
    reading(
      sensor,
      power,
      light.wavelengthNm + " nm · Sweep center",
      power / (output(light) || 1),
    );
  }
  armLabels();
  byId("readout").textContent = "Balanced detector";
  byId("power").textContent = result.integrated
    ? `PD+ ${formatPower(plusMw)} · PD− ${formatPower(minusMw)}`
    : `PD+ ${plusMw.toFixed(3)} · PD− ${minusMw.toFixed(3)} mW`;
  if (result.integrated) {
    const { plusPathMm: p, minusPathMm: m, maxBeatMhz } = result;
    const paths = byId("editReceiver");
    const length = (mm?: number) => (mm === undefined ? "—" : mm.toFixed(3));
    paths.textContent = `Paths + ${length(p)} / − ${length(m)} mm`;
    paths.title =
      "Optical paths from the last beam splitter to the two inputs. Select balanced detector.";
    if (p !== undefined && m !== undefined && Math.abs(p - m) > 0.001)
      warnings.add(`Output mismatch · ${Math.abs(p - m).toFixed(3)} mm`);
    const { bandwidthMhz, bandNm, saturationUwAt920 } = balancedReceiver;
    if (1000 * Math.max(...signal, -Math.min(...signal)) > saturationUwAt920)
      warnings.add(
        `Check attenuation. The 920 nm saturation reference is ${saturationUwAt920} µW.`,
      );
    if (maxBeatMhz > bandwidthMhz)
      warnings.add(`Beat exceeds ${bandwidthMhz} MHz bandwidth.`);
    if (
      light.wavelengthNm - light.sweepNm / 2 < bandNm[0] ||
      light.wavelengthNm + light.sweepNm / 2 > bandNm[1]
    )
      warnings.add("Sweep outside silicon detector range.");
  }
  const ctx = (byId("scan") as HTMLCanvasElement).getContext("2d")!;
  ctx.setTransform(3.2, 0, 0, 3.2, 0, 0);
  ctx.fillStyle = "#0d1d2e";
  ctx.fillRect(0, 0, 200, 210);
  function label(text: string, y: number, right = false) {
    ctx.fillStyle = right ? "#bed0e2" : "#ffffff";
    ctx.font = "11px Segoe UI, sans-serif";
    ctx.textAlign = right ? "right" : "left";
    ctx.fillText(text, right ? 191 : 9, y);
  }
  function plot(values: Float64Array, top: number, bipolar: boolean) {
    // Keep loss of contrast visible as an arm falls out of alignment.
    const peak = Math.max(
      0.001,
      (result.integrated || result.leaf ? 0.002 : 0.15) * output(light),
      ...values,
      -Math.min(...values),
    );
    ctx.fillStyle = "#28405a";
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(9 + i * 45.5, top, 0.6, 58);
      ctx.fillRect(9, top + i * 14.5, 182, 0.6);
    }
    ctx.strokeStyle = bipolar ? "#7ac7ff" : "#ffbd77";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    values.forEach((v, i) =>
      ctx.lineTo(
        9 + (182 * i) / (values.length - 1),
        top + (1 - v / peak) * (bipolar ? 29 : 58),
      ),
    );
    ctx.stroke();
    return peak;
  }
  label("Difference", 16);
  const flat = new Float64Array(2);
  // Change scales in steps so moving the stage visibly shifts the peak.
  const scale = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(1, n)));
  const end = Math.ceil((signal.length - 1) / scale(cycles / 26));
  const amplitude = plot(
    outOfRange ? flat : signal.subarray(0, end + 1),
    24,
    true,
  );
  label("±" + formatPower(amplitude), 16, true);
  label("0", 96);
  label(
    Number(((sweepUs * end) / (signal.length - 1)).toPrecision(4)) + " µs",
    96,
    true,
  );
  label("A-scan", 120);
  label(
    outOfRange
      ? "Out of range"
      : peakMm === null
        ? "No peak"
        : `Peak ${Math.round(peakMm * 1000)} µm`,
    120,
    true,
  );
  const count = Math.min(
    profile.length,
    Math.ceil(
      (result.leaf
        ? 0.5 * scale(1.1 * result.maxDelay)
        : scale(1.05 * (peakMm ?? 0))) / binMm,
    ) + 1,
  );
  plot(outOfRange ? flat : profile.subarray(0, count), 128, false);
  label("0", 201);
  label(((count - 1) * binMm).toFixed(2) + " mm", 201, true);
  if (outOfRange)
    warnings.add("Increase samples per sweep or reduce the path difference.");
  byId("losses").innerHTML = !output(light)
    ? "Source off"
    : [...warnings].map((w) => `<div class="warn">${w}</div>`).join("") +
      (warnings.size
        ? "<br>"
        : `<div>Sample − reference · ${pathDifferenceMm.toFixed(6)} mm</div>
    <div>${peakMm === null ? "No peak" : `${result.leaf ? "Surface" : "Mean"} beat · ${Number(beatMhz.toPrecision(4))} MHz`} · ${Number(sweepUs.toPrecision(4))} µs</div>`) +
      (light.wavelengthNm - light.sweepNm / 2) +
      "–" +
      (light.wavelengthNm + light.sweepNm / 2) +
      " nm" +
      (spectrum(light.wavelengthNm).falseColor ? " · false color" : "");
}
const backdrop = document.createElement("canvas");
backdrop.width = 2;
backdrop.height = 512;
const background = new T.CanvasTexture(backdrop);
background.colorSpace = T.SRGBColorSpace;
scene.background = background;
export function setTheme(dark: boolean, color: string) {
  const ctx = backdrop.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 0, 0, 512);
  gradient.addColorStop(0, dark ? "#0e151f" : "#414851");
  gradient.addColorStop(0.65, dark ? "#354455" : "#9da6ac");
  gradient.addColorStop(1, dark ? "#192430" : "#707981");
  ctx.fillStyle = color || gradient;
  ctx.fillRect(0, 0, 2, 512);
  background.needsUpdate = true;
  outline.material.color.set(dark ? 0x86caff : 0x0e639c);
  draw();
}
// The room beyond the table is visible only in reflections.
const wall = document.createElement("canvas");
wall.width = wall.height = 512;
const paint = wall.getContext("2d")!;
const strip = paint.createLinearGradient(0, 0, 85, 512);
for (const [stop, color] of [
  [0, "#525b64"],
  [0.23, "#8793a2"],
  [0.28, "#333c4b"],
  [0.43, "#677587"],
  [0.49, "#e8f4ff"],
  [0.54, "#ffffff"],
  [0.56, "#c0d0e0"],
  [0.69, "#56616e"],
  [1, "#1b2025"],
] as const)
  strip.addColorStop(stop, color);
paint.fillStyle = strip;
paint.fillRect(0, 0, 512, 512);
const reflection = new T.CanvasTexture(wall);
reflection.colorSpace = T.SRGBColorSpace;
const walls = new T.Mesh(
  new T.CylinderGeometry(1100, 1100, 660, 48, 1, true),
  new T.MeshBasicMaterial({ map: reflection, side: T.BackSide }),
);
walls.position.z = -355;
walls.rotation.x = Math.PI / 2;
walls.layers.set(2);
const room = walls.clone();
const wrap = reflection.clone();
wrap.wrapS = T.MirroredRepeatWrapping;
wrap.repeat.x = 2;
room.material = new T.MeshBasicMaterial({ map: wrap, side: T.BackSide });
room.position.z = 75;
room.scale.y = 2;
room.layers.set(0);
room.visible = false;
scene.add(walls, room);
const perspective = new T.PerspectiveCamera(29, 1, 1, 4000);
perspective.layers.enable(1);
const walkCamera = new T.PerspectiveCamera(66, 1, 0.4);
walkCamera.layers.enable(1);
walkCamera.up.set(0, 0, 1);
const orthographic = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 4000);
let camera: T.PerspectiveCamera | T.OrthographicCamera = perspective;
camera.up.set(0, 0, 1);
orthographic.up.copy(camera.up);
const controls = new OrbitControls(camera, canvas);
controls.zoomToCursor = true;
controls.minDistance = 40;
controls.minZoom = 0.01;
controls.maxZoom = 8;
controls.maxPolarAngle = Math.PI / 2;
controls.addEventListener("change", draw);
let overview = "";
controls.addEventListener("start", () => {
  overview = "";
  markView("");
});
const light = new T.DirectionalLight(0xfff5e9, 2.2);
const ambient = new T.HemisphereLight(0xeaf4ff, 0xdbe0ee);
ambient.position.set(0, 0, 1);
light.shadow.mapSize.set(2048, 2048);
light.shadow.normalBias = 0.22;
light.shadow.bias = -0.00015;
renderer.shadowMap.type = T.VSMShadowMap;
renderer.shadowMap.autoUpdate = false;
light.shadow.radius = 6;
light.shadow.blurSamples = 8;
scene.add(light, light.target, ambient);

const outline = new T.LineLoop(
  new T.BufferGeometry(),
  new T.LineBasicMaterial(),
);
outline.renderOrder = 10;
scene.add(outline);
let real = false,
  surface: ReturnType<typeof makeTable>,
  environment: T.WebGLRenderTarget | undefined;
let items: Assembly[] = [],
  selected = -1,
  highlighted: T.Color | undefined,
  models: ReturnType<typeof makeAssembly>[] = [];
let width = 1,
  height = 1,
  density = 0;
let pending = 0;
const guide = byId("guide"),
  grip = byId("grip");
const rotationGuide = byId("rotationGuide");
const translationGuide = byId("translate");
export const moveArrows = directions.map((direction) => {
  const button = document.createElement("button");
  const axis = direction.axis.toUpperCase();
  const sign = direction.sign > 0 ? "+" : "−";
  button.dataset.icon = "move";
  button.setAttribute("aria-keyshortcuts", direction.key);
  const label = `Move along ${sign}${axis}`;
  translationGuide.append(button);
  return { button, direction, label, sign };
});
const arcs = rotationGuide.querySelectorAll("#arcs path");
const pivot = new T.Vector3();
let rotationTarget: "assembly" | "post" | Knob | "" = "";
let activeKnob: (typeof models)[number]["knobs"][number] | undefined;
const axes = document.querySelector(".compass svg")!;
const vector = new T.Vector3();
const ray = new T.Raycaster();
const plane = new T.Plane(new T.Vector3(0, 0, 1));

// Glass allocates a transmission buffer per camera. Move one cube camera
// between posts and keep only the filtered reflection for each shaft.
const postCube = new T.WebGLCubeRenderTarget(128, { type: T.HalfFloatType });
const postCamera = new T.CubeCamera(0.1, perspective.far, postCube);
let pmrem: T.PMREMGenerator;
let refresh = 0,
  reflectionsDirty = false;
function reflectPost(i: number) {
  const { polished, post, holder } = models[i];
  if (!polished) return;
  const top = holder.position.z + items[i].postHolder;
  post.localToWorld(postCamera.position.set(0, 0, (top - post.position.z) / 2));
  const showOutline = outline.visible,
    showBeams = beams.visible;
  beams.visible = outline.visible = post.visible = holder.visible = false;
  room.visible = true;
  try {
    postCamera.update(renderer, scene);
    const target = polished.envMap?.renderTarget;
    if (target instanceof T.WebGLRenderTarget) {
      pmrem.fromCubemap(postCube.texture, target);
      return;
    }
    polished.envMap = pmrem.fromCubemap(postCube.texture).texture;
    polished.envMapIntensity = 1.2;
    polished.roughness = 0.27;
    polished.needsUpdate = true;
  } finally {
    room.visible = false;
    post.visible = holder.visible = true;
    beams.visible = showBeams;
    outline.visible = showOutline;
  }
}

function updateLighting() {
  reflectionsDirty = renderer.shadowMap.needsUpdate = real;
  clearTimeout(refresh);
}

function refreshPosts() {
  // New posts need a local reflection on their first frame. During a drag,
  // keep existing reflections and update them once the layout settles.
  const queue: number[] = [];
  models.forEach(({ polished }, i) => {
    if (!polished) return;
    if (polished.envMap) queue.push(i);
    else reflectPost(i);
  });
  const next = () => {
    reflectPost(queue.shift()!);
    if (queue.length) refresh = window.setTimeout(next, 16);
    else draw();
  };
  if (queue.length) refresh = window.setTimeout(next, 120);
}

// The room and bench stay fixed in world space as the camera moves.
function studio() {
  const env = new T.Scene();
  env.background = new T.Color(0.045, 0.054, 0.07);
  const panels = [
    [0, 6, 0, 10, 7, 2.5],
    [5, 2.6, 1, 1.8, 5.4, 7],
    [-5, 1.4, -1, 2.5, 6.5, 5],
    [-3, 2.5, 5, 1.2, 5, 6],
    [1, 2, 5, 2, 5, 2],
    [2, 2.6, -5, 2.8, 5, 4],
    [0, -1.25, 0, 9, 9, 0.72],
    [-1.85, -0.91, 1.6, 2.1, 1.3, 3.2],
    [-0.06, -0.7, -1.2, 2, 1.5, 0.11],
    [1.4, -0.86, -0.3, 1, 1.45, 2.6],
    [-0.56, -1, 0.3, 1.3, 0.6, 1.8],
    [1, -0.75, 4, 5, 2.6, 1.6],
    [-1, -1, -5, 1.4, 8, 0.01],
    [3, 0, 4, 0.85, 9, 0.01],
  ];
  for (const [x, y, z, w, h, b] of panels) {
    const obj = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ color: new T.Color(b * 0.94, b, b * 1.06) }),
    );
    obj.position.set(x, y, z);
    obj.lookAt(0, 0, 0);
    env.add(obj);
  }
  const map = pmrem.fromScene(env, 0.02);
  dispose(env);
  return map;
}
export function setMode(realistic: boolean) {
  if (surface && real === realistic) return;
  real = realistic;
  light.castShadow = renderer.shadowMap.enabled = real;
  ambient.intensity = real ? 0.32 : 1.68;
  if (real) {
    pmrem = new T.PMREMGenerator(renderer);
    environment = studio();
    scene.environment = environment.texture;
    scene.environmentRotation.x = Math.PI / 2;
    scene.environmentIntensity = 0.65;
  } else {
    scene.environment = null;
    releaseDepth();
    postCube.dispose();
    pmrem?.dispose();
    environment?.dispose();
    environment = undefined;
    light.shadow.dispose();
    light.shadow.map = null;
    light.shadow.mapPass = null;
  }
  const table = surface?.table ?? defaultTable;
  buildTable(table);
  resize();
  sync({ assemblies: items, table, measurement }, selected, true);
}

export function resetScrews() {
  scatterScrews(surface.screws, items, surface.table);
  updateLighting();
}

function buildTable(
  table: Table,
  portable = items.some((a) => a.kit === "handles"),
  layout = items,
) {
  const { width, depth } = table;
  const scale = Math.max(
    1,
    Math.hypot(width, depth) /
      Math.hypot(defaultTable.width, defaultTable.depth),
  );
  for (const mesh of [walls, room]) {
    mesh.position.set(width / 2, depth / 2, mesh.position.z);
    mesh.scale.x = mesh.scale.z = scale;
  }
  light.target.position.set(width / 2, depth / 2, 0);
  light.position
    .set(-380, -375, 760)
    .multiplyScalar(scale)
    .add(light.target.position);
  const shadow = light.shadow.camera;
  shadow.left = shadow.bottom = -400 * scale;
  shadow.right = shadow.top = 400 * scale;
  shadow.far = 1800 * scale;
  shadow.updateProjectionMatrix();
  controls.maxDistance = 4000 * scale;
  const faces = postCamera.children.filter(
    (c) => c instanceof T.PerspectiveCamera,
  );
  for (const cam of [perspective, orthographic, walkCamera, ...faces]) {
    cam.far = controls.maxDistance * 1.5;
    cam.updateProjectionMatrix();
  }
  const previous = surface?.table === table ? surface.screws : undefined;
  if (surface) {
    scene.remove(surface.root);
    dispose(surface.root);
  }
  surface = makeTable(real, portable, layout, table);
  if (real) shadeTable(surface.root, light);
  previous?.forEach((part, index) => {
    const screw = surface.screws[index];
    screw.position.copy(part.position);
    screw.visible = part.visible;
  });
  scene.add(surface.root);
  updateLighting();
}

function resize() {
  const box = canvas.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const changed = width !== box.width || height !== box.height;
  width = box.width;
  height = box.height;
  // Moving between monitors can change pixel density without changing layout.
  if (density !== devicePixelRatio) {
    density = devicePixelRatio;
    matchMedia(`(resolution: ${density}dppx)`).addEventListener(
      "change",
      resize,
      { once: true },
    );
  }
  // Rounding CSS dimensions before scaling can stretch the image by one pixel.
  const pixel = (v: number) => Math.round(v * density);
  const w = pixel(box.right) - pixel(box.left);
  const h = pixel(box.bottom) - pixel(box.top);
  const budget = real ? 3840 * 2160 : 2560 * 1440;
  const scale = Math.min(1, Math.sqrt(budget / (w * h)));
  const bufferWidth = Math.round(w * scale);
  const bufferHeight = Math.round(h * scale);
  if (canvas.width !== bufferWidth || canvas.height !== bufferHeight)
    renderer.setSize(bufferWidth, bufferHeight, false);
  // Keep the handheld laser in frame on the shorter axis in portrait.
  walkCamera.zoom = Math.min(1, width / height);
  for (const cam of [perspective, walkCamera]) {
    cam.aspect = width / height;
    cam.updateProjectionMatrix();
  }
  orthographic.left = (-width / height) * 100;
  orthographic.right = -orthographic.left;
  orthographic.top = 100;
  orthographic.bottom = -100;
  orthographic.updateProjectionMatrix();
  if (changed && overview && camera !== walkCamera) {
    if (width < 640) for (const panel of panels) panel.open = false;
    frame(overview, true);
  } else draw();
}
new ResizeObserver(resize).observe(canvas);

export function sync(
  { assemblies: list, table, measurement: active = measurement }: ScanProject,
  index: number,
  rebuild = false,
) {
  const replacing = list.every((part, i) => part !== items[i]);
  openingScan =
    active === "Confocal image" && (measurement !== active || replacing);
  if (replacing || measurement !== active) report();
  if (measurement !== active) {
    detector.show(undefined);
    clearBeams();
    byId("beamReadout").hidden = true;
    byId("slideScan").hidden = true;
  }
  measurement = active;
  const portable = list.some((a) => a.kit === "handles");
  if (surface.table !== table) rebuild = true;
  if (surface.table !== table || surface.portable !== portable)
    buildTable(table, portable, list);
  dirty = true;
  highlight("");
  if (index !== selected || list[index]?.role !== items[selected]?.role)
    rotationTarget = "";
  // Starting or canceling placement changes only the last model.
  const keep = (i: number) => !rebuild && list[i] === items[i];
  models.forEach(({ root, polished }, i) => {
    if (keep(i)) return;
    polished?.envMap?.renderTarget?.dispose();
    scene.remove(root);
    retired.push(root);
  });
  models = list.map((a, i) => {
    if (keep(i)) return models[i];
    const model = makeAssembly(a, real, "table", table);
    if (real) shadeAssembly(model.root, scene);
    scene.add(model.root);
    return model;
  });
  const previous = items;
  if (
    rebuild ||
    list.length !== items.length ||
    list.some((_, i) => !keep(i))
  ) {
    updateLighting();
    // Queue shader compilation while the CPU traces the new layout. Reflections
    // use linear output, so they need a second variant of the same materials.
    if (list.length > 1 && (rebuild || replacing)) {
      if (environment) {
        renderer.setRenderTarget(environment);
        renderer.compile(scene, camera);
        renderer.setRenderTarget(null);
      }
      renderer.compile(scene, camera);
    }
  }
  setItems([...list]);
  buildMeters(previous);
  select(index, rotationTarget);
}
export function markKnob() {
  document
    .querySelectorAll<HTMLButtonElement>("[data-knob]")
    .forEach((button) => {
      const active = button.dataset.knob === activeKnob?.key;
      button.setAttribute("aria-pressed", String(active));
      const tilt = button.closest("details");
      if (active && tilt) tilt.open = true;
    });
}
export function select(
  index: number,
  target: typeof rotationTarget = "assembly",
) {
  if (index !== selected) highlight("");
  selected = index;
  if (items[index]?.role === "Screen") {
    const screen = items
      .slice(0, index)
      .filter((a) => a.role === "Screen").length;
    if (screen !== activeScreen) dirty = true;
    activeScreen = screen;
  }
  meterList
    .querySelectorAll<HTMLButtonElement>("button")
    .forEach((row) =>
      row.setAttribute(
        "aria-current",
        String(Number(row.dataset.sensor) === index),
      ),
    );
  const owner = partOwner(items, index, target);
  activeKnob = models[owner]?.knobs.find(({ key }) => key === target);
  rotationTarget =
    (target === "post" && !items[index]?.post) ||
    (isKnob(target) && !activeKnob)
      ? "assembly"
      : target;
  rotationGuide.classList.toggle("knob", !!activeKnob);
  markKnob();
  if (
    items[index]?.optic === "Camera" &&
    items.some((a, i) => i !== index && a.optic === "Camera")
  )
    dirty = true;
  outline.visible = index >= 0 && camera !== walkCamera;
  if (index >= 0) {
    const { width: w, depth: d } = footprint(
      items[index],
      items[index].baseRotationRad,
    );
    const s = rounded(-w / 2 - 2, -d / 2 - 2, w + 4, d + 4, 2);
    outline.geometry.dispose();
    outline.geometry = new T.BufferGeometry().setFromPoints(s.getPoints());
  }
  draw();
}
function setItems(next: Assembly[]) {
  items = next;
  sandbox?.sync(
    items,
    models.map((m) => m.root),
  );
}
export function update(a: Assembly) {
  if (items[selected] === a) return requestSimulation();
  const next = replaceAssembly(items, selected, a);
  next.forEach((item, i) => {
    if (items[i] !== item) models[i].update(item);
  });
  setItems(next);
  updateLighting();
  requestSimulation();
}
export function previewLight(i: number, light: Light) {
  items[i] = { ...items[i], light };
  requestSimulation();
}
export function highlight(name: string) {
  const next = models[partOwner(items, selected, name)]?.colors?.get(name);
  if (next === highlighted) return;
  highlighted = next;
  draw();
}

function project(p: T.Vector3) {
  const q = p.clone().project(camera);
  return { x: ((1 + q.x) * width) / 2, y: ((1 - q.y) * height) / 2 };
}
function detectorInset() {
  const panel = panels.find((p) => !p.hidden);
  return panel?.open && panel.offsetLeft < width / 4
    ? panel.offsetLeft + panel.offsetWidth
    : 0;
}
function knobCircle({ group, endMm, radiusMm } = activeKnob!) {
  group.localToWorld(pivot.set(0, 0, endMm));
  const { x, y } = project(pivot);
  const rim = vector
    .setFromMatrixColumn(camera.matrixWorld, 0)
    .multiplyScalar(radiusMm)
    .add(pivot);
  return { x, y, r: T.MathUtils.clamp(project(rim).x - x + 14, 34, 96) };
}
export function showKnob(key: Knob) {
  select(selected, key);
  if (!activeKnob) return;
  const { x, y, r } = knobCircle();
  const inset = detectorInset();
  if (
    x - r >= inset + 8 &&
    x + r <= width - 8 &&
    y - r >= 64 &&
    y + r <= byId("navigation").offsetTop - 8
  )
    return;
  // Pan a hidden knob into the free space beside the detector, keeping the zoom.
  const depth = controls.target.clone().project(camera).z;
  const delta = pivot
    .clone()
    .sub(vector.set(inset / width, 0, depth).unproject(camera));
  overview = "";
  camera.position.add(delta);
  controls.target.add(delta);
  controls.update();
}
function assemblyArrows(a: Assembly) {
  rotationGuide.style.display = "none";
  translationGuide.hidden = true;
  if (!a || !rotationTarget || canvas.classList.contains("placing")) return;
  if (activeKnob) {
    // Keep the dial circular and usable even when the shaft is edge-on.
    const { x, y, r } = knobCircle();
    arcs.forEach((arc, side) => {
      const u = x + ((side ? 1 : -1) * r) / 2;
      const h = (Math.sqrt(3) * r) / 2;
      arc.setAttribute(
        "d",
        `M${u} ${y + h} A${r} ${r} 0 0 ${1 - side} ${u} ${y - h}`,
      );
    });
    rotationGuide.style.display = "";
    return;
  }
  const slide = cageSlide(a, items);
  const view = camera.getWorldDirection(vector);
  if (
    slide
      ? Math.abs(view.dot(slide.direction)) > 0.995
      : Math.abs(view.z) < 0.06
  )
    return;
  const post = rotationTarget === "post";
  pivot.set(a.xMm, a.yMm, slide ? a.heightMm : 0);
  if (post) {
    const { x, y } = carriage(a);
    pivot.x += x;
    pivot.y += y;
    pivot.z = (baseHeight(a) + a.postHolder + a.heightMm - offset(a)) / 2;
  }
  // Keep the gaps in front of and behind the post as the camera orbits.
  const right = vector.setFromMatrixColumn(camera.matrixWorld, 0);
  const azimuth = Math.atan2(right.y, right.x);
  const center = project(pivot);
  const scale = project(right.add(pivot)).x - center.x;
  translationGuide.hidden = post || scale <= 0;
  if (scale <= 0) return;
  const radius = Math.max(
    34 / scale,
    post
      ? 24
      : a.optic === "Slide"
        ? 105
        : a.stageMm !== undefined
          ? 82
          : a.base === "direct"
            ? 29
            : 47,
  );
  if (!post) {
    const bottom = byId("navigation").offsetTop - 19;
    for (const {
      button,
      label,
      sign: symbol,
      direction: { axis, sign },
    } of moveArrows) {
      if (slide && axis !== slide.keyAxis) {
        button.hidden = true;
        continue;
      }
      button.setAttribute(
        "aria-label",
        slide ? `Slide along rods ${symbol}` : label,
      );
      button.setAttribute(
        "aria-description",
        `Drag to move. Click for ${symbol}${slide ? 1 : surface.table.pitch} mm. Shift-click for ${symbol}1 µm.`,
      );
      vector.copy(pivot);
      if (slide)
        vector.addScaledVector(slide.direction, slide.sign * sign * radius);
      else vector[axis] += sign * radius;
      const tip = project(vector);
      const dx = tip.x - center.x,
        dy = tip.y - center.y;
      // Stay on the projected row and clear the navigation bar in close-ups.
      const angle = Math.atan2(dy, dx);
      const x = Math.cos(angle),
        y = Math.sin(angle);
      const room = Math.min(
        Math.abs(x) < 1e-8
          ? Infinity
          : ((x > 0 ? width - 22 : 22) - center.x) / x,
        Math.abs(y) < 1e-8 ? Infinity : ((y > 0 ? bottom : 22) - center.y) / y,
      );
      // Move inside the rotation arc when there is too little space outside it.
      const rim = Math.hypot(dx, dy);
      const distance = Math.min(
        room,
        Math.max(28, rim + (room >= rim + 30 ? 32 : -32)),
      );
      button.hidden = distance < 23;
      button.style.left = center.x + x * distance + "px";
      button.style.top = center.y + y * distance + "px";
      button.style.transform = `translate(-50%, -50%) rotate(${angle}rad)`;
    }
  }
  if (slide) return;
  arcs.forEach((arc, side) => {
    let path = "";
    for (let i = -16; i <= 16; i++) {
      const angle = azimuth + (side ? i / 21 : Math.PI - i / 21);
      const p = project(
        vector
          .set(Math.cos(angle), Math.sin(angle), 0)
          .multiplyScalar(radius)
          .add(pivot),
      );
      path += (path ? "L" : "M") + p.x + " " + p.y;
    }
    arc.setAttribute("d", path);
  });
  rotationGuide.style.display = "";
}
export function rotationHandle(e: PointerEvent) {
  const box = canvas.getBoundingClientRect();
  const center = project(pivot);
  const x = box.left + center.x,
    y = box.top + center.y;
  const relative = activeKnob
    ? (p: PointerEvent) => new T.Vector3(p.clientX - x, y - p.clientY, 0)
    : (p: PointerEvent) => point(p, pivot.z)?.sub(pivot);
  const start = relative(e);
  if (!start) return;
  return {
    knob: activeKnob?.key,
    postOnly: rotationTarget === "post",
    direction: e.clientX < x ? -1 : 1,
    delta(p: PointerEvent) {
      const v = relative(p);
      if (!v) return 0;
      if (activeKnob && (v.lengthSq() < 64 || start.lengthSq() < 64)) {
        start.copy(v);
        return 0;
      }
      if (v.lengthSq() < 1) return 0;
      const angle = Math.atan2(start.x * v.y - start.y * v.x, start.dot(v));
      start.copy(v);
      return angle;
    },
  };
}
function positionOutline(a: Assembly) {
  const shift = footprintOffset(a);
  outline.position.set(a.xMm + shift.x, a.yMm + shift.y, 0.1);
  outline.rotation.z = a.baseRotationRad ?? 0;
}
function overlay() {
  marker.hidden = !beamPanel.open || beamPanel.hidden || !inspectedPoint;
  if (!marker.hidden && inspectedPoint) {
    const p = project(inspectedPoint);
    marker.style.left = p.x + "px";
    marker.style.top = p.y + "px";
  }
  const a = items[selected];
  assemblyArrows(a);
  const visible =
    a?.post &&
    !activeKnob &&
    ((!a.role && !isPlate(a.optic)) ||
      camera.position.distanceTo(controls.target) < 650) &&
    Math.abs(camera.position.z - controls.target.z) <
      camera.position.distanceTo(controls.target) * 0.96;
  guide.style.display = grip.style.display = visible ? "" : "none";
  if (a) {
    positionOutline(a);
    if (visible) {
      const { x, y } = carriage(a);
      const start = new T.Vector3(a.xMm + x, a.yMm + y, 0);
      const side = start
        .clone()
        .addScaledVector(vector.setFromMatrixColumn(camera.matrixWorld, 0), 60);
      const p = project(start),
        q = project(side);
      side.z = start.z = a.heightMm;
      const r = project(side),
        s = project(start);
      const lineX = Math.min(
          Math.max(r.x, p.x + (translationGuide.hidden ? 0 : 145)),
          width - 52,
        ),
        endX = lineX;
      guide
        .querySelector("path")!
        .setAttribute(
          "d",
          `M${p.x + 12},${p.y} H${endX} L${lineX} ${r.y} H${s.x + 14} M${lineX - 5} ${r.y + 5}l5 -5 5 5 M${endX - 5} ${q.y - 5}l5 5 5 -5`,
        );
      grip.style.left = (endX + lineX) / 2 + "px";
      grip.style.top = (q.y + r.y) / 2 + "px";
      grip.lastChild!.textContent = a.heightMm + " mm";
      if (q.y - r.y < 56 || p.x > width - 96 || p.x < 0)
        guide.style.display = grip.style.display = "none";
    }
  }
  axes.innerHTML =
    ["#ba5653", "#288665", "#4676bb"]
      .map((color, i) => {
        const v = vector
          .set(0, 0, 0)
          .setComponent(i, 1)
          .transformDirection(camera.matrixWorldInverse);
        const x = v.x * 32,
          y = -v.y * 32;
        return Math.hypot(x, y) < 7
          ? ""
          : `<g fill="${color}" stroke="${color}"><path d="M0 0 L${x * 0.74} ${y * 0.74}" stroke-width="2"/><text x="${x}" y="${y + 4}" stroke="none" text-anchor="middle">${"XYZ"[i]}</text></g>`;
      })
      .join("") + '<circle r="3" fill="#43505c"/>';
}
function renderScene() {
  // Depth, shadows and every reflection share the same world transforms.
  scene.updateMatrixWorld();
  if (real && models.length) {
    measureDepth(renderer, scene, camera);
    if (reflectionsDirty && !sandbox?.loose.size) {
      reflectionsDirty = false;
      refreshPosts();
    }
  }
  scene.userData.frame++;
  // Keep selection tints out of the post reflections.
  highlighted?.set(0x0e639c);
  for (const color of carried)
    color.copy(outline.material.color).multiplyScalar(0.12);
  renderer.render(scene, camera);
  highlighted?.set(0);
  for (const color of carried) color.set(0);
  for (const root of retired) dispose(root);
  retired.length = 0;
}
export function draw() {
  if (!pending)
    pending = requestAnimationFrame(() => {
      if (density !== devicePixelRatio) resize();
      pending = 0;
      if (dirty) updateSimulation();
      else if (previews.length && !renderer.shadowMap.needsUpdate)
        fillPreview();
      const status = byId("beamStatus");
      if (status) {
        const text = beamStatus.get(items[selected]) ?? "";
        if (status.textContent !== text) status.textContent = text;
      }
      camera.updateMatrixWorld();
      if (camera !== walkCamera) overlay();
      else updateGlare?.();
      renderScene();
      if (previews.length) draw();
    });
}
function markView(mode: string) {
  document
    .querySelectorAll<HTMLElement>("[data-view]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.view === mode)),
    );
}
const assemblyTop = (a: Assembly) =>
  a.heightMm +
  (a.optic === "Galvo" ? galvo.lengthMm - galvo.axisMm : offset(a));
// Find the nearest camera position that keeps each table corner and optic
// inside the perspective view, with a margin for the controls.
function tableDistance(direction: T.Vector3, aspect: number) {
  const { table } = surface;
  const right = new T.Vector3(-direction.y, direction.x, 0).normalize();
  const up = direction.clone().cross(right);
  const slope = Math.tan(T.MathUtils.degToRad(perspective.fov / 2));
  let distance = 0;
  function include(x: number, y: number, z: number) {
    const p = vector.set(x, y, z).sub(controls.target);
    const half = Math.max(Math.abs(p.dot(right)) / aspect, Math.abs(p.dot(up)));
    distance = Math.max(distance, p.dot(direction) + (1.2 * half) / slope);
  }
  for (const x of [0, table.width])
    for (const y of [0, table.depth]) include(x, y, -14);
  for (const a of items) {
    const shift = footprintOffset(a);
    include(a.xMm + shift.x, a.yMm + shift.y, assemblyTop(a));
  }
  return distance;
}
export function frame(mode = "3D", all = false) {
  const { table } = surface;
  const a = items[selected];
  const full = all || !a;
  const z = full ? 0 : a.kit ? a.heightMm : assemblyTop(a) / 2;
  const demo = full && panels.some((p) => !p.hidden) && mode === "3D";
  overview = full ? mode : "";
  const stage = !full && (a.stageMm !== undefined || a.optic === "Slide");
  const inset =
    ((demo || stage) && mode === "3D") || (full && mode === "Top")
      ? detectorInset()
      : 0;
  const aspect = (width - inset) / height;
  const span = stage ? 230 : 115;
  if (full)
    controls.target.set(
      table.width / 2,
      table.depth / 2,
      items.length && mode !== "Top" ? (surface.portable ? 140 : 55) : 0,
    );
  else {
    const shift = footprintOffset(a);
    controls.target.set(a.xMm + shift.x, a.yMm + shift.y, z);
  }
  const extent = full
    ? Math.max(mode === "Side" ? 240 : table.depth, table.width / aspect)
    : Math.max(2 * z + 8, span * 0.8, (stage ? 185 : 115) / aspect);
  camera = mode === "3D" ? perspective : orthographic;
  controls.object = camera;
  const direction = new T.Vector3();
  if (mode === "Top") direction.set(0, -0.00001, 1);
  else if (mode === "Side") direction.set(0, -1, 0.00001);
  else if (demo) direction.set(0.52, -1, surface.portable ? 0.54 : 0.98);
  else direction.set(0.5, -1, 0.47);
  direction.normalize();
  const dist = !full
    ? extent * 2.65
    : mode === "3D"
      ? tableDistance(direction, aspect)
      : Math.max(extent * 2, table.depth, 400);
  // Center the setup in the space beside the detector.
  if (inset && mode === "Top")
    controls.target.x -= (inset * extent * 1.35) / (2 * height);
  else if (inset) {
    const left = vector.set(direction.y, -direction.x, 0).normalize();
    controls.target.addScaledVector(
      left,
      (dist * Math.tan((perspective.fov * Math.PI) / 360) * inset) / height,
    );
  }
  camera.position.copy(controls.target).addScaledVector(direction, dist);
  orthographic.zoom =
    200 /
    (mode === "Top" && !full
      ? Math.max(span, (span + 10) / aspect)
      : extent * 1.35);
  camera.updateProjectionMatrix();
  controls.update();
  markView(mode);
  draw();
}
export function zoom(factor: number) {
  overview = "";
  if (camera === perspective) {
    const delta = camera.position.sub(controls.target);
    delta
      .setLength(
        T.MathUtils.clamp(
          delta.length() / factor,
          controls.minDistance,
          controls.maxDistance,
        ),
      )
      .add(controls.target);
  } else {
    camera.zoom = T.MathUtils.clamp(
      camera.zoom * factor,
      controls.minZoom,
      controls.maxZoom,
    );
    camera.updateProjectionMatrix();
  }
  controls.update();
  draw();
}
function setPointerRay(e: PointerEvent) {
  const box = canvas.getBoundingClientRect();
  ray.setFromCamera(
    new T.Vector2(
      ((e.clientX - box.left) * 2) / width - 1,
      1 - ((e.clientY - box.top) * 2) / height,
    ),
    camera,
  );
}
function hitModel() {
  for (const hit of ray.intersectObjects(models.map((m) => m.root))) {
    let part = hit.object;
    while (part.visible && part.parent && part.parent.parent !== scene)
      part = part.parent;
    if (!part.visible || !part.parent?.visible) continue;
    const index = models.findIndex((m) => m.root === part.parent);
    if (index >= 0)
      return { index, knob: hit.object.parent?.name, part: part.name, hit };
  }
}

const carried: T.Color[] = [];
let sandbox: ReturnType<typeof pulseTable> | undefined;
let updateGlare: (() => void) | undefined;
export function firstPersonView(
  onBeam: (point: T.Vector3 | undefined, reflected: boolean) => void,
  reducedMotion: boolean,
) {
  const { table } = surface;
  let pulsed = false;
  const returns: BeamSegment[] = [];
  updateGlare = () => {
    const reflected = !pulsed ? beamSpot(walkCamera, returns) : undefined;
    onBeam(reflected ?? beamSpot(walkCamera, beamSegments), !!reflected);
  };
  const original = camera;
  const outlineColor = outline.material.color.clone();
  camera = walkCamera;
  highlight("");
  controls.enabled = outline.visible = false;
  let pointer = makePointer(real);
  const laser = new T.Group();
  let effects: ReturnType<typeof burst>[] = [];
  let cooldown = 0;
  const recharge = 0.76;
  function clearLaser() {
    retired.push(...laser.children);
    laser.clear();
    returns.length = 0;
  }
  function refreshOptics(motion = false) {
    // Drop scans with the wrong parts, but let scans finish during continuous motion.
    if (!motion) shown = submitted;
    requestSimulation(motion);
  }
  function clearSandbox() {
    if (sandbox?.loose.size) refreshOptics();
    sandbox?.restore();
    sandbox = undefined;
    for (const effect of effects) effect.step(Infinity);
    effects = [];
    cooldown = 0;
    // The restored posts already have their original reflections.
    renderer.shadowMap.needsUpdate = real;
  }
  function equip(engine?: Physics) {
    if (engine)
      sandbox ??= pulseTable(
        engine,
        items,
        models.map((m) => m.root),
        surface.screws,
        refreshOptics,
        table,
      );
    pulsed = !!engine;
    clearLaser();
    scene.remove(pointer.root);
    dispose(pointer.root);
    pointer = makePointer(real, !!engine);
    scene.add(pointer.root);
  }
  const dial = byId("walkKnob");
  const bounds = new WeakMap<Assembly, T.Box3[]>();
  function carriedWithSelection(a: Assembly) {
    const part = items[selected];
    return (
      a === part ||
      (foldMirror(a) && foldMirror(part)) ||
      (part.kit && cageSlide(a, items)?.support === part)
    );
  }
  let prize: T.Group | undefined;
  // A floor gives the player a depth cue when the table leaves the frame.
  const { x, y, radius, floorZ } = isolationTable(table);
  const floor = new T.Mesh(
    new T.PlaneGeometry(table.width + 7500, table.depth + 7500),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        legs: { value: new T.Vector3(x, y, radius) },
        halfSize: { value: new T.Vector2(table.width / 2, table.depth / 2) },
      },
      vertexShader: `
        varying vec2 tile;
        void main() {
          tile = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying vec2 tile;
        uniform vec3 legs;
        uniform vec2 halfSize;
        void main() {
          vec2 seam = abs(fract(tile / 225. + .5) - .5);
          vec2 shade = smoothstep(vec2(0.), .012 + fwidth(tile) / 225., seam);
          float feet = length(abs(tile) - legs.xy) - legs.z;
          float contact = smoothstep(-3., legs.z * .66, feet);
          float base = length(max(abs(tile)-halfSize,vec2(0.)));
          float shadeUnderTable = smoothstep(0., 370., base);
          float d = 1. / gl_FragCoord.w;
          vec3 color = vec3(.34, .39, .44) * (.78 + .22 * min(shade.x, shade.y));
          color *= (.46+.54*contact)*(.69+.31*shadeUnderTable);
          float haze = smoothstep(700., 3000., d) * smoothstep(0., 950., base);
          gl_FragColor = vec4(color, 1. - haze);
        }`,
    }),
  );
  floor.position.set(table.width / 2, table.depth / 2, floorZ);
  floor.layers.set(1);
  floor.add(makeIsolationBase(real, surface.portable, table));
  scene.add(pointer.root, laser, floor);
  resize();
  return {
    floorZ,
    beamSegments,
    equip,
    clearSandbox,
    get pulsed() {
      return pulsed;
    },
    get ready() {
      return !pulsed || !cooldown;
    },
    get sandbox() {
      return sandbox;
    },
    step(dt: number) {
      if (!sandbox) return false;
      // Recharge twice as fast while the last target is in flight.
      cooldown = Math.max(0, cooldown - dt * (sandbox.airborne ? 2 : 1));
      effects = effects.filter((effect) => effect.step(dt));
      const moving = sandbox.step(dt);
      if (moving) renderer.shadowMap.needsUpdate = real;
      return !!(moving || effects.length || cooldown);
    },
    obstacles(holding = false) {
      return items.flatMap((a, i) => {
        if (sandbox?.loose.has(a) || (holding && carriedWithSelection(a)))
          return [];
        if (!bounds.has(a)) bounds.set(a, platforms(models[i].root));
        return bounds.get(a)!;
      });
    },
    collect(screw: T.Group) {
      prize = screw.clone();
      prize.traverse((part) => part.layers.set(1));
      scene.add(prize);
      recoverScrew(screw);
    },
    aim(
      eye: T.Vector3,
      direction: T.Vector3,
      firing: boolean,
      action: "free" | "holding" | "blocked" | "falling" | Knob,
      celebration: number,
    ) {
      camera.position.copy(eye);
      camera.lookAt(eye.clone().add(direction));
      camera.updateMatrixWorld();
      if (prize) {
        if (celebration >= 1) {
          scene.remove(prize);
          prize = undefined;
        } else {
          const spin = celebration * Math.PI * 4;
          prize.quaternion.copy(camera.quaternion);
          prize.rotateY(spin).rotateX(-0.9);
          prize.position
            .copy(eye)
            .addScaledVector(direction, 19 + 2 * Math.cos(spin));
          prize.translateZ(cageScrew.lengthMm / 2);
        }
      }
      const holding = action === "holding" || action === "blocked";
      carried.length = 0;
      outline.visible = holding;
      if (holding) {
        const part = items[selected];
        positionOutline(part);
        outline.material.color.set(action === "blocked" ? 0xff4934 : 0x31caff);
        items.forEach((a, i) => {
          if (carriedWithSelection(a))
            models[i].colors?.forEach((color) => carried.push(color));
        });
      }
      dial.hidden = true;
      if (isKnob(action)) {
        const knob = models[partOwner(items, selected, action)].knobs.find(
          (k) => k.key === action,
        );
        if (knob) {
          const { x, y, r } = knobCircle(knob);
          dial.hidden = vector.copy(pivot).sub(eye).dot(direction) <= 0;
          dial.style.left = x + "px";
          dial.style.top = y + "px";
          dial.style.width = 2 * r + "px";
          dial.style.transform = `translate(-50%, -50%) rotate(${-knobAngle(action, items[selected][action] ?? 0)}rad)`;
        }
      }
      ray.set(eye, direction);
      const tableDistance =
        direction.z < 0 && eye.z > 0 ? -eye.z / direction.z : Infinity;
      const candidate =
        action === "free" && tableDistance < (pulsed ? Infinity : 200)
          ? screwAt(surface.screws, ray.ray.at(tableDistance, vector))
          : undefined;
      // Skip the full model raycast between pulses unless there is a screw to aim at.
      const model =
        firing || candidate || (!pulsed && action === "free")
          ? hitModel()
          : undefined;
      const target =
        model && model.hit.distance < tableDistance ? model : undefined;
      const distance = Math.min(
        target?.hit.distance ?? Infinity,
        tableDistance,
        1500,
      );
      const charge = pulsed ? 1 - cooldown / recharge : 1;
      const shot = pointerRay(eye, direction, distance);
      const kick =
        pulsed && !reducedMotion && cooldown > 0
          ? Math.max(0, 1 - (recharge - cooldown) * 6)
          : 0;
      if (kick)
        camera
          .rotateX(kick * 0.032)
          .rotateZ(Math.sin(kick * 15) * kick * 0.016);
      pointer.root.visible = !prize && (action === "free" || firing);
      pointer.update(camera, shot.tip, shot.scale, firing, charge);
      const part = target && items[target.index];
      const loose = part && sandbox?.loose.has(part);
      const metal =
        target &&
        ((target.part !== "optic" && target.hit.object.name !== "mirror") ||
          (loose && opticType(part.optic) !== "Mirror"))
          ? target.hit
          : undefined;
      const pulse =
        pulsed && firing ? sandbox?.fire(shot, target, metal) : undefined;
      const rays =
        pulse?.rays ??
        (firing
          ? shine(shot, sandbox?.optics() ?? items, metal, undefined, table)
          : []);
      if (!pulsed || firing || (charge > 0.17 && laser.children.length))
        clearLaser();
      for (const beam of rays)
        showPath(pathData(beam, table), laser, returns, pulse ? 160 : 1);
      for (const child of laser.children) child.layers.set(1);
      const returned = !!(pulse && beamSpot(walkCamera, returns));
      if (sandbox && pulse) {
        cooldown = recharge;
        for (const hit of pulse.hits) {
          if (hit.kind === "Screw") renderer.shadowMap.needsUpdate = real;
          sandbox.strike(hit);
          const effect = burst(hit, reducedMotion);
          effects.push(effect);
          scene.add(effect.group);
        }
      }
      draw();
      const index = loose ? -1 : (target?.index ?? -1);
      const keys: Knob[] =
        models[index]?.knobs
          .map((k) => k.key)
          .filter((key) => key !== "stageMm") ?? [];
      if (items[index]?.stageMm !== undefined) keys.push("stageMm");
      return {
        index,
        knob: !loose && isKnob(target?.knob) ? target.knob : undefined,
        keys,
        screw: target ? undefined : candidate,
        rays,
        charge,
        returned,
        hits: pulse?.hits ?? [],
        combo: pulse?.combo ?? 0,
      };
    },
    exit() {
      updateGlare = undefined;
      if (sandbox) clearSandbox();
      carried.length = 0;
      outline.material.color.copy(outlineColor);
      if (prize) scene.remove(prize);
      scene.remove(pointer.root, laser, floor);
      dispose(floor);
      dispose(pointer.root);
      dispose(laser);
      camera = original;
      controls.enabled = true;
      outline.visible = selected >= 0;
      resize();
    },
  };
}

export function hit(e: PointerEvent) {
  setPointerRay(e);
  const target = hitModel();
  if (target) return { index: target.index, knob: target.knob };
  // Only test the threaded hole for occlusion on a close-up hit.
  const screw = surface.screws.find(
    (s) =>
      s.visible &&
      (camera === perspective
        ? camera.position.distanceTo(s.position) < 600
        : orthographic.zoom > 0.65) &&
      ray.intersectObject(s).length &&
      ray.intersectObject(surface.root)[0]?.object.parent === s,
  );
  return { index: -1, knob: "", screw };
}
export function recoverScrew(screw: T.Group, e?: PointerEvent) {
  screw.visible = false;
  updateLighting();
  canvas.style.cursor = "grab";
  draw();
  celebrate(e);
}
export function celebrate(e?: PointerEvent) {
  const layer = byId(e ? "view" : "walk");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const colors = [
    "#0e639c",
    "#54deff",
    "#ffcb46",
    "#ff657c",
    "#50ebb0",
    "#fff",
  ];
  for (let i = 0; i < 60; i++) {
    const bit = document.createElement("i");
    bit.className = "confetti";
    bit.style.background = colors[i % colors.length];
    bit.style.left = (e?.offsetX ?? width / 2) + "px";
    bit.style.top = (e?.offsetY ?? height / 2) + "px";
    layer.append(bit);
    const x = (Math.random() - 0.5) * 640,
      y = 260 + Math.random() * 560;
    const frames = Array.from({ length: 11 }, (_, j) => {
      const t = j / 10;
      return {
        transform: `translate(${x * t}px,${t * (850 * t - y)}px) rotate(${x * t * 4}deg) rotateY(${y * t * 2}deg)`,
        opacity: Math.min(1, 4 * (1 - t)),
      };
    });
    const animation = bit.animate(frames, 950 + Math.random() * 400);
    animation.oncancel = animation.onfinish = () => bit.remove();
  }
}
export function point(
  e: PointerEvent,
  z = 0,
  axis?: Direction["axis"] | T.Vector3,
) {
  setPointerRay(e);
  if (axis) {
    // The closest point on the screw row stays on that axis even in perspective.
    const { xMm, yMm, heightMm } = items[selected];
    const rod = typeof axis !== "string";
    const direction = rod
      ? axis
      : new T.Vector3(axis === "x" ? 1 : 0, axis === "y" ? 1 : 0, 0);
    if (rod && Math.abs(ray.ray.direction.dot(direction)) > 0.995) return null;
    const center = new T.Vector3(xMm, yMm, rod ? heightMm : 0);
    const length = Math.max(surface.table.width, surface.table.depth);
    const start = center.clone().addScaledVector(direction, -length);
    const end = center.addScaledVector(direction, length);
    const position = new T.Vector3();
    ray.ray.distanceSqToSegment(start, end, undefined, position);
    return position;
  }
  plane.constant = -z;
  if (Math.abs(ray.ray.direction.z) < 0.03) return null;
  return ray.ray.intersectPlane(plane, new T.Vector3());
}
export function saveImage() {
  const link = document.createElement("a");
  outline.visible = false;
  renderScene();
  link.href = canvas.toDataURL();
  link.download = "viopta.png";
  link.click();
  outline.visible = selected >= 0;
  draw();
}

const cache = new Map<string, string>(Object.entries(thumbnails));
export const preview = (id: string) =>
  `<img class="thumb" src="${cache.get(id)}" alt="">`;
const previews: { id: string; key: string; a: Assembly; part: string }[] = [];
let previewNumber = 0;
export function thumbnail(a: Assembly, part = "") {
  if (a.custom) return "";
  if (a.kit) return preview(a.kit);
  const key = part
    ? previewId(a, part)
    : [
        a.base,
        a.postHolder,
        a.post,
        a.optic && previewId(a, "optic"),
        a.focalLengthMm,
        a.centered,
        a.leaf,
        a.role,
        a.stageMm !== undefined,
        real,
      ].join();
  if (cache.has(key)) return preview(key);
  const id = "preview-" + ++previewNumber;
  requestAnimationFrame(() => {
    if (!byId(id)) return;
    previews.push({ id, key, a, part });
    draw();
  });
  return `<img class="thumb" id="${id}" alt="">`;
}
// Custom parts and complete assemblies share the table renderer. Draw one
// missing preview per frame and discard requests for menus already closed.
function fillPreview() {
  while (previews.length) {
    const { id, key, a, part } = previews.shift()!;
    const image = byId(id) as HTMLImageElement;
    if (!image) continue;
    if (!cache.has(key)) cache.set(key, renderThumbnail(a, part).toDataURL());
    image.src = cache.get(key)!;
    break;
  }
}
export function renderThumbnail(a: Assembly, part = "") {
  // Cached parts previews show the supplied hardware even when it cannot fit here.
  const sample = makeAssembly(
    snap({ ...a, baseRotationRad: 0 }, a.xMm, a.yMm, defaultTable),
    real,
    "preview",
  );
  const obj = part ? sample.root.getObjectByName(part)! : sample.root;
  const preview = new T.Scene();
  if (part === "optic" && a.optic === "Galvo")
    obj.attach(sample.root.getObjectByName("mount")!);
  preview.add(obj);
  const bounds = new T.Box3().setFromObject(obj);
  const center = bounds.getCenter(new T.Vector3());
  const r = bounds.getSize(new T.Vector3()).length() * 0.53;
  // Parallel viewing rays would reflect a single color across a flat mirror.
  const mirror = opticType(a.optic) === "Mirror" && (!part || part === "optic");
  const cam = mirror
    ? new T.PerspectiveCamera(24, 1, 1, 2000)
    : new T.OrthographicCamera(-r, r, r, -r, 1, 1000);
  cam.up.set(0, 0, 1);
  cam.position.set(
    100,
    a.optic === "Photodiode" || a.optic === "Camera" ? 175 : -175,
    112,
  );
  if (cam instanceof T.PerspectiveCamera)
    cam.position.setLength(r / Math.sin(T.MathUtils.degToRad(cam.fov / 2)));
  cam.position.add(center);
  cam.lookAt(center);
  const keyLight = new T.DirectionalLight(0xffffff, 3);
  keyLight.position.set(-50, -100, 130);
  preview.add(keyLight, new T.AmbientLight(0xffffff, 1.3));
  preview.environment = scene.environment;
  const size = 96;
  renderer.setViewport(0, 0, size, size);
  renderer.setScissor(0, 0, size, size);
  renderer.setScissorTest(true);
  renderer.render(preview, cam);
  const bitmap = document.createElement("canvas");
  bitmap.width = bitmap.height = size;
  bitmap
    .getContext("2d")!
    .drawImage(canvas, 0, canvas.height - size, size, size, 0, 0, size, size);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, canvas.width, canvas.height);
  dispose(sample.root);
  if (part) dispose(obj);
  return bitmap;
}
