import { clamp, type Assembly } from "./catalog.ts";
import { formatPower, formatSignal } from "./detector.ts";

type Point = { time: number; value: number };
const seconds = 10;
const windowMs = seconds * 1000;

// Hold each simulated reading until it changes. Keep the point that defines
// the left edge, even if the table has been still for the entire window.
export function plotLine(points: Point[], now: number, bipolar = false) {
  const start = now - windowMs;
  while (points.length > 1 && points[1].time <= start) points.shift();
  const scale = Math.max(...points.map((p) => Math.abs(p.value))) * 1.1 || 1;
  const height = bipolar ? 30 : 60;
  const y = (value: number) => (height - (height * value) / scale).toFixed(2);
  let path = "";
  for (const point of points) {
    const x = ((200 * Math.max(0, point.time - start)) / windowMs).toFixed(2);
    path += path ? `H${x}V${y(point.value)}` : `M${x} ${y(point.value)}`;
  }
  return { path: path + "H200", scale, end: y(points.at(-1)!.value) };
}

export function draggable(panel: HTMLElement) {
  const area = panel.parentElement!;
  const grip = panel.querySelector<HTMLElement>("#plotGrip,summary")!;
  let dragged = false;
  function move(x: number, y: number) {
    panel.style.left = clamp(x, 0, area.clientWidth - panel.offsetWidth) + "px";
    panel.style.top =
      clamp(y, 0, area.clientHeight - panel.offsetHeight) + "px";
  }
  const resize = new ResizeObserver(() => {
    if (!panel.hidden && panel.style.left)
      move(panel.offsetLeft, panel.offsetTop);
  });
  resize.observe(area);
  resize.observe(panel);
  grip.onpointerdown = (e) => {
    if (e.button || !e.isPrimary) return;
    dragged = false;
    const dx = e.clientX - panel.offsetLeft,
      dy = e.clientY - panel.offsetTop;
    grip.setPointerCapture(e.pointerId);
    grip.onpointermove = (p) => {
      if (
        !dragged &&
        Math.hypot(p.clientX - e.clientX, p.clientY - e.clientY) < 4
      )
        return;
      dragged = true;
      move(p.clientX - dx, p.clientY - dy);
    };
  };
  grip.onclick = (e) => {
    if (dragged && e.detail) e.preventDefault();
    dragged = false;
  };
  grip.onlostpointercapture = () => (grip.onpointermove = null);
  grip.onkeydown = (e) => {
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    e.stopPropagation();
    const step = (a: string, b: string) =>
      e.key === a ? -12 : e.key === b ? 12 : 0;
    move(
      panel.offsetLeft + step("ArrowLeft", "ArrowRight"),
      panel.offsetTop + step("ArrowUp", "ArrowDown"),
    );
  };
}

type Channel = {
  bipolar: boolean;
  input: HTMLInputElement;
  points: Point[];
  value: number;
  relative: boolean;
  chart?: HTMLElement;
};

export function createPlot(panel: HTMLElement, meters: HTMLElement) {
  draggable(panel);
  const traces = panel.querySelector("#traces")!;
  let channels = new Map<number, Channel>();
  let timer = 0;

  function draw() {
    const now = performance.now();
    for (const {
      chart,
      points,
      relative,
      value,
      bipolar,
    } of channels.values()) {
      if (!chart || !points.length) continue;
      const { path, scale, end } = plotLine(points, now, bipolar);
      const label = (n: number) =>
        relative ? formatSignal(n) + " rel." : formatPower(n);
      chart.querySelector("strong")!.textContent = label(value);
      chart.querySelector(".scale")!.textContent = label(scale);
      if (bipolar) chart.querySelector(".zero")!.textContent = label(-scale);
      chart.querySelector(".trace")!.setAttribute("d", path);
      chart.querySelector("circle")!.setAttribute("cy", end);
    }
  }

  function display() {
    traces.replaceChildren();
    for (const channel of channels.values()) {
      if (!channel.input.checked) {
        channel.points.length = 0;
        channel.chart = undefined;
        continue;
      }
      if (!channel.points.length)
        channel.points.push({ time: performance.now(), value: channel.value });
      const chart = document.createElement("div");
      channel.chart = chart;
      chart.innerHTML = `<div class="plot-title">${channel.input.value}<strong></strong></div>
        <div class="plot-grid">
          <span class="scale"></span><span class="zero">0</span>
          <svg viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true">
            <path class="grid" d="M0 0H200V60H0ZM0 30H200M50 0V60M100 0V60M150 0V60"/>
            <path class="trace"/><circle cx="200" r="2.5"/>
          </svg>
          <div class="time"><span>−${seconds} s</span><span>−${seconds / 2} s</span><span>Now</span></div>
        </div>`;
      traces.append(chart);
    }
    panel.hidden = !traces.childElementCount;
    window.clearInterval(timer);
    if (!panel.hidden) {
      draw();
      timer = window.setInterval(draw, 100);
    }
  }
  panel.querySelector<HTMLButtonElement>("#closePlot")!.onclick = () => {
    for (const channel of channels.values()) channel.input.checked = false;
    display();
  };

  function bind(before: Assembly[], after: Assembly[]) {
    const previous = channels;
    channels = new Map();
    for (const input of meters.querySelectorAll("input")) {
      const index = Number(input.dataset.plot);
      // Follow a detector through renumbering or an edit to just that sensor.
      // Never carry a trace into a different layout at the same index.
      const prior = before.indexOf(after[index]);
      const edited =
        prior < 0 &&
        before.length === after.length &&
        before.every((a, i) => i === index || a === after[i]);
      const old = previous.get(edited ? index : prior);
      const channel = old ?? {
        input,
        points: [],
        value: 0,
        relative: false,
        bipolar: after[index].role === "Balanced detector",
      };
      input.checked = !!channel.chart;
      input.onchange = display;
      channel.input = input;
      channels.set(index, channel);
    }
    if (!panel.hidden) display();
  }

  function record(index: number, value: number, relative: boolean) {
    const channel = channels.get(index)!;
    if (channel.relative !== relative) channel.points.length = 0;
    channel.relative = relative;
    channel.value = value;
    const points = channel.points;
    if (channel.chart && points.at(-1)?.value !== value)
      points.push({ time: performance.now(), value });
  }
  return { bind, record };
}
