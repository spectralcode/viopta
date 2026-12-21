import type { BeamReading } from "./simulation.ts";
import { clamp, screenWidthMm } from "./catalog.ts";
import { fullDetector, pattern, type ScreenData } from "./interference.ts";

export function formatPower(mw: number): string {
  if (mw < -Number.EPSILON) return "−" + formatPower(-mw);
  if (mw <= Number.EPSILON) return "0 mW";
  if (mw < 1e-9) return "<1 pW";
  const scale = clamp(-Math.floor(Math.log10(mw) / 3), 0, 3);
  return (
    Number((mw * 1000 ** scale).toPrecision(4)) +
    " " +
    ["mW", "µW", "nW", "pW"][scale]
  );
}
export const formatSignal = (n: number) =>
  n > 0 && n < 0.1 ? n.toPrecision(3) : n.toFixed(3);

// Keep the same point on the screen under the cursor or the midpoint of a pinch.
export function zoomDetector(
  area: typeof fullDetector,
  factor: number,
  from = { x: 0, z: 0 },
  to = from,
) {
  const spanMm = clamp(area.spanMm / factor, 0.01, screenWidthMm);
  const limit = (screenWidthMm - spanMm) / 2;
  if (!limit) return fullDetector;
  return {
    spanMm,
    xMm: clamp(area.xMm + from.x * area.spanMm - to.x * spanMm, -limit, limit),
    zMm: clamp(area.zMm + from.z * area.spanMm - to.z * spanMm, -limit, limit),
  };
}

export function expose(
  target: HTMLCanvasElement,
  result: ScreenData,
  area = fullDetector,
) {
  const ctx = target.getContext("2d")!;
  const image = ctx.createImageData(target.width, target.height);
  const powerMw = pattern(result, image.data, target.width, area);
  ctx.putImageData(image, 0, 0);
  return powerMw;
}

export function createDetector(display: HTMLCanvasElement, label: HTMLElement) {
  const initial = zoomDetector(fullDetector, 1.5);
  let area = initial;
  let fields: ScreenData | undefined;
  let pending = 0;

  // Only resample the detector on zoom. The 3D screen always shows the full field.
  function render() {
    pending = 0;
    if (!fields) return;
    const size = Math.round(
      display.getBoundingClientRect().width * devicePixelRatio,
    );
    if (!size) return;
    if (display.width !== size) display.width = display.height = size;
    expose(display, fields, area);
    label.textContent = Number(area.spanMm.toPrecision(3)) + " mm";
    label.dataset.zoom =
      Number((screenWidthMm / area.spanMm).toPrecision(3)) + "×";
    display.classList.toggle("zoomed", area !== fullDetector);
  }
  function redraw() {
    if (!pending) pending = requestAnimationFrame(render);
  }
  function reset() {
    area = initial;
    redraw();
  }
  new ResizeObserver(redraw).observe(display);
  window.addEventListener("resize", redraw);

  function position(a: MouseEvent, b = a) {
    const rect = display.getBoundingClientRect();
    return {
      x: ((a.clientX + b.clientX) / 2 - rect.left) / rect.width - 0.5,
      z: 0.5 - ((a.clientY + b.clientY) / 2 - rect.top) / rect.height,
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
    };
  }
  display.onwheel = (e) => {
    e.preventDefault();
    const delta =
      e.deltaY *
      (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? display.clientHeight : 1);
    area = zoomDetector(area, 2 ** (-delta / 360), position(e));
    redraw();
  };
  display.ondblclick = reset;
  display.onkeydown = (e) => {
    if (e.ctrlKey || e.metaKey) return;
    if (e.key === "0") reset();
    else if (["+", "=", "-"].includes(e.key)) {
      area = zoomDetector(area, e.key === "-" ? 0.5 : 2);
      redraw();
    }
  };

  const pointers = new Map<number, PointerEvent>();
  display.onpointerdown = (e) => {
    if (e.button !== 0 || pointers.size === 2) return;
    display.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
  };
  display.onpointermove = (e) => {
    if (!pointers.has(e.pointerId)) return;
    const from = gesture();
    pointers.set(e.pointerId, e);
    const to = gesture();
    area = zoomDetector(area, to.distance / from.distance, from, to);
    redraw();
  };
  function gesture() {
    const [a, b] = pointers.values();
    return position(a, b);
  }
  display.onlostpointercapture = (e) => pointers.delete(e.pointerId);
  return {
    reset,
    show(result: ScreenData | undefined) {
      fields = result;
      if (result) redraw();
    },
  };
}

// CSV uses full precision. Only the inspector rounds display values.
export function beamCsv(rows: BeamReading[]) {
  if (!rows.length) return "";
  const columns = Object.keys(rows[0]) as (keyof BeamReading)[];
  const cell = (value: number | string | null) =>
    typeof value === "string" ? '"' + value.replaceAll('"', '""') + '"' : value;
  return (
    [
      columns.join(","),
      ...rows.map((row) => columns.map((key) => cell(row[key])).join(",")),
    ].join("\r\n") + "\r\n"
  );
}
