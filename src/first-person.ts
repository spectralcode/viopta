import { degrees, fineScale, table, title, type Assembly } from "./catalog";
import { byId } from "./controls";
import { cageSlide } from "./kit";
import type { Project } from "./project";
import * as view from "./view";
import { forward, grab, look, spawn, walk } from "./walk";

export function firstPerson(editor: {
  project: () => Project;
  selected: number;
  select: (index: number) => void;
  place: (a: Assembly) => void;
  problem: (a: Assembly) => string | undefined;
}) {
  const canvas = document.querySelector("canvas")!;
  const hud = byId("walk");
  const target = byId("walkTarget");
  const help = byId("walkHelp");
  const items = () => editor.project().assemblies;
  const player = spawn(items(), editor.selected, editor.project().beamHeightMm);
  const keys = new Set<string>();
  const fine = () => keys.has("ShiftLeft") || keys.has("ShiftRight");
  const lifetime = new AbortController();
  const options = { capture: true, signal: lifetime.signal };
  let locked = false,
    firing = false,
    index = -1;
  let held: ReturnType<typeof grab> | undefined;
  let blocked: string | undefined;
  let pending = 0,
    last = 0;

  document.body.classList.add("walking");
  hud.hidden = help.hidden = false;
  canvas.focus();
  const scene = view.firstPersonView();

  function render() {
    blocked = undefined;
    if (held) {
      const next = held.candidate(fine());
      blocked = editor.problem(next);
      const { xMm, yMm, heightMm, rotationRad } = held.part;
      if (
        !blocked &&
        (next.xMm !== xMm ||
          next.yMm !== yMm ||
          next.heightMm !== heightMm ||
          next.rotationRad !== rotationRad)
      ) {
        held.part = next;
        view.update(next);
      }
    }
    const result = scene.aim(player.position, forward(player), firing, !!held);
    index = result.index;
    const a = held?.part ?? items()[index];
    let label = "";
    if (held && a) {
      const plate = cageSlide(a, items());
      label = plate
        ? `${title(a)} · ${plate.value} mm`
        : `${title(a)} · ${a.xMm} × ${a.yMm} mm · ${degrees(a.rotationRad)}°`;
    } else if (firing) {
      const [beam] = result.rays;
      const path = beam.route.map(title);
      if (path.at(-1) !== beam.stop) path.push(beam.stop || "Table edge");
      label = path.join(" → ");
      if (result.rays.length > 1) label += ` · ${result.rays.length} paths`;
    } else if (a) label = `E  Pick up · ${title(a)}`;
    target.hidden = !label;
    target.classList.toggle("blocked", !!blocked);
    target.textContent = label;
    if (held) {
      const hint = document.createElement("small");
      hint.textContent =
        blocked ??
        (held.slide
          ? "Slide along rods · E Place · X Cancel"
          : "E Place · Wheel Distance · Q / R Rotate · X Cancel");
      target.append(hint);
    }
    byId("eyeHeight").textContent = Math.round(player.position.z) + " mm";
    hud.classList.toggle("firing", firing);
  }

  function tick(time: number) {
    pending = 0;
    const dt = last ? Math.min((time - last) / 1000, 0.05) : 1 / 60;
    const obstacles = held ? items().filter((a) => a !== held?.start) : items();
    walk(player, keys, dt, obstacles);
    render();
    last = time;
    if (
      player.lift ||
      [...keys].some((k) => k !== "KeyC" && !k.startsWith("Shift"))
    )
      wake();
    else last = 0;
  }
  function wake() {
    if (!pending) pending = requestAnimationFrame(tick);
  }
  function exit() {
    lifetime.abort();
    cancelAnimationFrame(pending);
    if (held) view.update(held.start);
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    hud.hidden = true;
    document.body.classList.remove("walking");
    scene.exit();
    canvas.focus();
  }

  window.addEventListener(
    "keydown",
    (e) => {
      e.stopPropagation();
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.code === "Escape") return exit();
      e.preventDefault();
      if (e.repeat && e.code !== "KeyQ" && e.code !== "KeyR") return;
      switch (e.code) {
        case "KeyH":
          help.hidden = !help.hidden;
          return;
        case "KeyE":
          if (held) {
            render();
            if (blocked) return;
            editor.place(held.part);
            held = undefined;
          } else if (index >= 0) {
            editor.select(index);
            held = grab(
              player,
              items()[index],
              cageSlide(items()[index], items()),
            );
          }
          break;
        case "KeyX":
          if (held) view.update(held.start);
          held = undefined;
          break;
        case "KeyQ":
        case "KeyR":
          if (held)
            held.angle +=
              ((e.code === "KeyQ" ? 1 : -1) * (e.shiftKey ? 1 : 15) * Math.PI) /
              180;
          break;
        case "Space":
          if (!player.lift) player.speedZ = 270;
          break;
        default:
          if (!/^(Key[WASDC]|ShiftLeft|ShiftRight|Arrow.*)$/.test(e.code))
            return;
          keys.add(e.code);
      }
      wake();
    },
    options,
  );
  window.addEventListener(
    "keyup",
    (e) => {
      e.stopPropagation();
      if (keys.delete(e.code)) wake();
    },
    options,
  );
  window.addEventListener(
    "wheel",
    (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (held) {
        held.reach(-Math.sign(e.deltaY) * table.pitch);
        wake();
      }
    },
    { ...options, passive: false },
  );

  function pointer(e: PointerEvent) {
    if (e.target !== canvas) return;
    e.stopPropagation();
    if (e.type === "pointerdown" && !locked)
      canvas.setPointerCapture(e.pointerId);
    if (e.type === "pointermove") {
      if (!locked && !(e.buttons & 2)) return;
      const scale = 0.0025 * (fine() ? fineScale : 1);
      look(player, e.movementX * scale, e.movementY * scale);
    }
    firing = !!(e.buttons & 1);
    wake();
  }
  for (const type of [
    "pointerdown",
    "pointerup",
    "pointermove",
    "pointercancel",
  ] as const)
    window.addEventListener(type, pointer, options);
  window.addEventListener("contextmenu", (e) => e.preventDefault(), options);
  byId("leaveWalk").addEventListener("click", exit, options);
  window.addEventListener("blur", exit, { signal: lifetime.signal });
  document.addEventListener(
    "pointerlockchange",
    () => {
      if (document.pointerLockElement === canvas) {
        locked = true;
        byId("lookHelp").textContent = "Mouse to look";
      } else if (locked) exit();
    },
    options,
  );
  byId("lookHelp").textContent = "Right drag / arrows to look";
  render();
  try {
    canvas.requestPointerLock?.()?.catch(() => {});
  } catch {
    // Embedded pages may forbid pointer lock. Right drag works without it.
  }
}
