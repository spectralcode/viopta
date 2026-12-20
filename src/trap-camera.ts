import { clamp, settingLimits, type Assembly } from "./catalog";
import { knobs } from "./knobs";
import { button, byId, details } from "./controls";
import { fieldUm, moveBead, stagePosition, type Bead, type Trap } from "./trap";

const panel = details("trap"),
  canvas = byId("beads") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
const { width: w, height: h } = canvas;
const scale = w / fieldUm;
const field = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.72);
field.addColorStop(0, "#ecf1e7");
field.addColorStop(1, "#a3b8b7");
let state: Trap,
  beads: Bead[] = [],
  tracked = 0,
  paused = false,
  frame = 0,
  last = 0;
let position = stagePosition(),
  target = position,
  elapsed = 0;
const samples: number[][] = [];
let held = false,
  escape = "";

export function resetTrap() {
  cancelAnimationFrame(frame);
  last = frame = 0;
  beads = [];
  paused = false;
  button("pauseTrap").textContent = "Pause";
  button("zoomTrap").textContent = "Enlarge";
  button("zoomTrap").setAttribute("aria-pressed", "false");
}
function newBeads() {
  position = target = stagePosition(state?.stage);
  beads = Array.from({ length: 44 }, (_, i) => ({
    x: i ? (Math.random() - 0.5) * fieldUm : 0,
    y: i ? (Math.random() - 0.5) * fieldUm * 0.75 : 0,
    z: position.z + (i ? Math.random() * 1.4 - 0.7 : 0),
  }));
  tracked = elapsed = samples.length = 0;
  held = false;
  escape = "";
}
function start() {
  if (!frame && !panel.hidden && panel.open && beads.length)
    frame = requestAnimationFrame(tick);
}
panel.ontoggle = start;
export function showTrap(t: Trap) {
  const reset =
    !beads.length ||
    !state.stage ||
    !t.stage ||
    state.diameter !== t.diameter ||
    state.stage.cream !== t.stage.cream;
  if (!reset && state.slideOffsetUm && t.slideOffsetUm) {
    const shift = t.slideOffsetUm.clone().sub(state.slideOffsetUm);
    for (const bead of beads) {
      bead.x += shift.x;
      bead.y += shift.y;
    }
  }
  state = t;
  target = stagePosition(t.stage);
  if (reset) newBeads();
  panel.classList.toggle("noImage", !!t.image);
  button("runStage").disabled = !t.motorX;
  button("toggleLaser").textContent = t.light.powerMw
    ? `${t.light.powerMw} mW · On`
    : "Laser off";
  button("toggleLaser").setAttribute("aria-pressed", String(!!t.light.powerMw));
  for (const b of panel.querySelectorAll<HTMLButtonElement>("[data-jog]")) {
    const [x, y] = b.dataset.jog!.split(",").map(Number);
    b.disabled = (!!x && !t.motorX) || (!!y && !t.motorY);
  }
  byId("trapStage").hidden = !t.stage;
  start();
}

function tick(now: number) {
  frame = 0;
  if (panel.hidden || !panel.open) return;
  if (last && now - last < 30) return start();
  const dt = last ? Math.min(0.08, (now - last) / 1000) : 1 / 30;
  last = now;
  const t = state;
  const dx = target.x - position.x,
    dy = target.y - position.y;
  const fraction = Math.min(1, (t.speedUmPerS * dt) / Math.hypot(dx, dy));
  const delta = {
    x: dx * fraction,
    y: dy * fraction,
    z: target.z - position.z,
  };
  if (paused) delta.x = delta.y = delta.z = 0;
  position = {
    x: position.x + delta.x,
    y: position.y + delta.y,
    z: position.z + delta.z,
  };
  const bead = beads[tracked];
  const trapped = !paused && moveBead(bead, t, delta, dt, position.z);
  for (const other of beads) {
    // Replenish the field at the edges without wrapping the recorded trajectory.
    if (other === bead) continue;
    if (!paused) moveBead(other, t, delta, dt, position.z);
    const width = fieldUm + 10,
      height = fieldUm * 0.75 + 10;
    other.x -= width * Math.round((other.x - t.cameraX) / width);
    other.y -= height * Math.round((other.y - t.cameraY) / height);
  }
  if (trapped || t.issue) escape = "";
  else if (held && (delta.x || delta.y))
    escape = `Escaped at ${t.speedUmPerS} µm/s`;
  if (!paused) held = trapped;
  if (!paused && !t.image) {
    elapsed += dt;
    if (samples.length >= 3600) samples.shift();
    samples.push([
      elapsed,
      bead.x,
      bead.y,
      bead.z,
      position.x,
      position.y,
      position.z,
      t.light.powerMw,
    ]);
  }
  paint(t);
  const force = trapped
    ? t.stiffness * Math.hypot(bead.x - t.x, bead.y - t.y)
    : 0;
  byId("capture").textContent =
    t.image ||
    (paused
      ? "Paused"
      : t.issue ||
        escape ||
        (trapped
          ? `Trapped · ~${force.toFixed(2)} pN`
          : "Trap ready · Center a bead"));
  byId("trapStats").textContent = t.image
    ? ""
    : `Ø${t.diameter} µm · D ${t.diffusion.toFixed(2)} µm²/s · k ≈ ${t.stiffness.toFixed(2)} pN/µm`;
  button("runStage").textContent =
    position.x !== target.x || position.y !== target.y ? "Stop" : "Run 50 µm";
  byId("trapPosition").textContent =
    `X ${position.x.toFixed(1)} · Y ${position.y.toFixed(1)} · Z ${position.z.toFixed(1)} µm`;
  if (!paused && t.stage) start();
}

function paint(t: Trap) {
  ctx.fillStyle = "#101721";
  ctx.fillRect(0, 0, w, h);
  if (t.image) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, t.brightness);
  ctx.fillStyle = field;
  ctx.fillRect(0, 0, w, h);
  const cx = w / 2 - t.cameraX * scale,
    cy = h / 2 + t.cameraY * scale;
  ctx.translate(cx, cy);
  for (const b of beads) {
    const x = b.x * scale,
      y = -b.y * scale;
    const blur = Math.abs(b.z - t.focalPlane);
    const r = scale * Math.hypot(t.diameter / 2, blur * 0.58);
    const edge = ctx.createRadialGradient(
      x - r * 0.1,
      y - r * 0.1,
      0,
      x,
      y,
      1.55 * r,
    );
    edge.addColorStop(0, "#fafde5");
    edge.addColorStop(0.44, "#b7b589");
    edge.addColorStop(0.58, "#36464a");
    edge.addColorStop(0.67, "#263644");
    edge.addColorStop(0.8, "#ffffed");
    edge.addColorStop(1, "#657a8600");
    ctx.globalAlpha = Math.min(1, t.brightness) / (1 + blur ** 2 * 0.45);
    ctx.fillStyle = edge;
    ctx.fillRect(x - 2 * r, y - 2 * r, 4 * r, 4 * r);
  }
  ctx.globalAlpha = 1;
  if (t.brightness > 1) {
    ctx.fillStyle = "white";
    ctx.globalAlpha = 1 - 1 / t.brightness;
    ctx.fillRect(-cx, -cy, w, h);
  }
  if (!t.issue) {
    const x = t.x * scale,
      y = -t.y * scale,
      r = t.glare ? 180 : 15;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, "#fff4b6");
    glow.addColorStop(0.32, "#ff2821");
    glow.addColorStop(1, "#ff221100");
    ctx.globalAlpha = Math.sqrt(t.light.powerMw / 40) * (t.glare ? 1 : 0.62);
    ctx.fillStyle = glow;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  ctx.restore();
  ctx.fillStyle = "#142d3d";
  ctx.fillRect(22, h - 23, 20 * scale, 5);
  ctx.font = "bold 23px Segoe UI";
  ctx.fillText("20 µm", 22, h - 32);
  const b = beads[tracked];
  if (Math.abs(b.z - t.focalPlane) > 10) return;
  ctx.strokeStyle = "#0e639c";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(
    cx + b.x * scale,
    cy - b.y * scale,
    14 + (t.diameter * scale) / 2,
    0,
    Math.PI * 2,
  );
  ctx.stroke();
}

export function trapControls(move: (a: Assembly) => void) {
  const travel = (n: number, limit: number) =>
    clamp(Number(n.toFixed(2)), -limit, limit);
  function jog(x: number, y: number, z = 0) {
    const a = state?.stage;
    if (!a) return;
    move({
      ...a,
      trapXUm: travel(
        target.x + (state.motorX ? x : 0),
        settingLimits.trapXUm[1],
      ),
      trapYUm: travel(
        target.y + (state.motorY ? y : 0),
        settingLimits.trapYUm[1],
      ),
      trapZUm: travel(target.z + z, knobs.trapZUm.limit),
    });
  }
  panel.querySelectorAll<HTMLButtonElement>("[data-jog]").forEach((b) => {
    b.onclick = (e) => {
      const [x, y, z = 0] = b.dataset.jog!.split(",").map(Number);
      const step = e.shiftKey ? 0.1 : 1;
      jog(x * step * 5, y * step * 5, z * step);
    };
  });
  canvas.onpointerdown = (e) => {
    if (e.button || state.image) return;
    canvas.setPointerCapture(e.pointerId);
    const box = canvas.getBoundingClientRect(),
      um = fieldUm / box.width;
    const x = state.cameraX + (e.clientX - box.left - box.width / 2) * um,
      y = state.cameraY + (box.top + box.height / 2 - e.clientY) * um;
    canvas.onpointerup = (end) => {
      const dx = end.clientX - e.clientX,
        dy = e.clientY - end.clientY;
      const factor = um * (end.shiftKey ? 0.1 : 1);
      if (Math.hypot(dx, dy) > 3) return jog(dx * factor, dy * factor);
      const distance = (b: Bead) => Math.hypot(x - b.x, y - b.y);
      tracked = beads.reduce(
        (best, b, i) => (distance(b) < distance(beads[best]) ? i : best),
        0,
      );
      samples.length = elapsed = 0;
      held = false;
      escape = "";
      const b = beads[tracked];
      jog(
        state.x - b.x + position.x - target.x,
        state.y - b.y + position.y - target.y,
      );
    };
  };
  button("newBeads").onclick = () => {
    newBeads();
    start();
  };
  button("runStage").onclick = () => {
    const dx = position.x - target.x,
      dy = position.y - target.y;
    if (dx || dy) jog(dx, dy);
    else jog(target.x + 50 > settingLimits.trapXUm[1] ? -50 : 50, 0);
  };
  button("pauseTrap").onclick = () => {
    paused = !paused;
    button("pauseTrap").textContent = paused ? "Resume" : "Pause";
    start();
  };
  button("zoomTrap").onclick = () => {
    const b = button("zoomTrap"),
      large = b.textContent === "Enlarge";
    b.textContent = large ? "Shrink" : "Enlarge";
    b.setAttribute("aria-pressed", String(large));
  };
  button("trapCSV").onclick = () => {
    const a = document.createElement("a");
    a.download = "viopta-bead.csv";
    const rows = samples.map((row) => row.map((v) => v.toFixed(5)).join(","));
    a.href = URL.createObjectURL(
      new Blob(
        [
          "time_s,x_um,y_um,z_um,stage_x_um,stage_y_um,stage_z_um,laser_mW\n",
          rows.join("\n"),
        ],
        { type: "text/csv" },
      ),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
}
