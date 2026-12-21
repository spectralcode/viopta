import { degrees, fineScale, title, type Assembly } from "./catalog";
import { byId } from "./controls";
import { cageSlide } from "./kit";
import { knobReading, knobs } from "./knobs";
import type { Project } from "./project";
import * as view from "./view";
import {
  adjustment,
  entersBeam,
  forward,
  grab,
  jump,
  look,
  spawn,
  walk,
} from "./walk";

let warned = false;

export function firstPerson(editor: {
  project: () => Project;
  selected: number;
  select: (index: number) => void;
  place: (a: Assembly) => void;
  notice: (text?: string) => void;
  problem: (a: Assembly) => string | undefined;
}) {
  const canvas = document.querySelector("canvas")!;
  const hud = byId("walk");
  const target = byId("walkTarget");
  const help = byId("walkHelp");
  const items = () => editor.project().assemblies;
  const keys = new Set<string>();
  const shift = () => keys.has("ShiftLeft") || keys.has("ShiftRight");
  const lifetime = new AbortController();
  const options = { capture: true, passive: false, signal: lifetime.signal };
  let locked = false,
    firing = false;
  let held: ReturnType<typeof grab> | undefined;
  let tuning: ReturnType<typeof adjustment> | undefined;
  let blocked: string | undefined;
  let pending = 0,
    last = 0,
    prizeUntil = 0,
    lastLabel = "";

  document.body.classList.add("walking");
  hud.hidden = help.hidden = false;
  canvas.focus();
  const scene = view.firstPersonView();
  const player = spawn(
    items(),
    editor.selected,
    editor.project().beamHeightMm,
    scene.obstacles(),
  );
  const previous = player.position.clone();
  let aim: ReturnType<typeof scene.aim>;

  function render() {
    blocked = undefined;
    if (held) {
      const next = held.candidate(shift());
      blocked = editor.problem(next);
      const { xMm, yMm, heightMm, rotationRad } = held.part;
      if (
        next.xMm !== xMm ||
        next.yMm !== yMm ||
        next.heightMm !== heightMm ||
        next.rotationRad !== rotationRad
      ) {
        held.part = next;
        view.update(next);
      }
    }
    const action = held
      ? blocked
        ? "blocked"
        : "holding"
      : (tuning?.key ?? "free");
    const remaining = prizeUntil - performance.now();
    const prize = remaining > 0;
    aim = scene.aim(
      player.position,
      forward(player),
      firing,
      action,
      prize && reducedMotion ? 0.1 : 1 - remaining / 2400,
    );
    hud.dataset.mode = prize ? "prize" : tuning ? "adjusting" : action;
    byId("walkTurn").hidden = !locked || (!tuning && (!held || !!held.slide));
    hud.classList.toggle("firing", firing);
    hud.classList.toggle("shift", shift());
    byId("walkShift").textContent = held || tuning ? "Fine" : "Run";
    let label = "";
    if (prize) {
      label =
        "<strong>+1 grub screw</strong><small>Three hours of crawling under the table saved.</small>";
    } else if (held) {
      const part = held.part;
      const plate = cageSlide(part, items());
      const position = plate
        ? plate.value + " mm along rods"
        : `X ${part.xMm} · Y ${part.yMm} mm · ${degrees(part.rotationRad)}°`;
      const move = plate
        ? "Slide along rods"
        : "Aim to move · Wheel or Q / R to rotate";
      label = `<strong>${blocked ? "Blocked" : "Holding"}</strong> ${title(part)}
        <span>${position}</span><small>${blocked ?? move + " · Click or E to place"} · X Cancel</small>`;
    } else if (tuning) {
      const { key: active, part } = tuning;
      const settings = tuning.keys
        .map(
          (key, i) =>
            `<span class="${key === active ? "active" : ""}"><kbd>${i + 1}</kbd> ${knobs[key].label} <b>${knobReading(part, key)}</b></span>`,
        )
        .join("");
      label = `<strong>Adjusting</strong> ${title(tuning.part)}
        <div class="walk-dials">${settings}</div><small>${tuning.keys.length > 1 ? "Tab Next knob · " : ""}Wheel or Q / R to turn · E Apply · X Cancel</small>`;
    } else if (firing) {
      const [beam] = aim.rays;
      const path = beam.route.map(title);
      if (path.at(-1) !== beam.stop) path.push(beam.stop || "Table edge");
      label = path.join(" → ");
      if (aim.rays.length > 1) label += ` · ${aim.rays.length} paths`;
    } else if (aim.screw) {
      label = "Loose grub screw<small>Right-click or E to pick up</small>";
    } else if (aim.index >= 0) {
      const knob = aim.knob;
      label =
        title(items()[aim.index]) +
        `<small>Right-click or E to pick up${aim.keys.length ? " · F Adjust" : ""}${knob ? " · Wheel " + knobs[knob].label : ""}</small>`;
    }
    if (label !== lastLabel) target.innerHTML = lastLabel = label;
    target.hidden = !label;
    byId("eyeHeight").textContent = Math.round(player.position.z) + " mm";
  }

  function tick(time: number) {
    pending = 0;
    const dt = last ? Math.min((time - last) / 1000, 0.05) : 1 / 60;
    previous.copy(player.position);
    walk(player, keys, dt, scene.obstacles(!!held), !!(held || tuning));
    if (!warned && entersBeam(previous, player.position, scene.beamSegments)) {
      warned = true;
      if (!reducedMotion)
        hud.animate(
          { backgroundColor: ["#fff5ce80", "transparent"] },
          { duration: 360, easing: "ease-out" },
        );
      editor.notice("Don’t look into the laser beam with your remaining eye!");
    }
    render();
    last = time;
    if (
      !player.grounded ||
      time < prizeUntil ||
      [...keys].some((k) => k !== "KeyC" && !k.startsWith("Shift"))
    )
      wake();
    else last = 0;
  }
  function wake() {
    if (!pending) pending = requestAnimationFrame(tick);
  }
  function finish(cancel = false) {
    const active = held ?? tuning;
    if (!active) return;
    if (cancel) view.update(active.start);
    else {
      render();
      if (blocked) return;
      editor.place(active.part);
    }
    held = tuning = undefined;
  }
  function exit() {
    lifetime.abort();
    cancelAnimationFrame(pending);
    finish(true);
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    editor.notice();
    hud.hidden = true;
    document.body.classList.remove("walking");
    scene.exit();
    canvas.focus();
  }

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function interact(adjust = false) {
    if (held || tuning) return finish();
    render();
    if (prizeUntil > performance.now()) return;
    const { index, knob, keys } = aim;
    if (aim.screw && !adjust) {
      scene.collect();
      prizeUntil = performance.now() + 2400;
      return;
    }
    if (index < 0 || (adjust && !keys.length)) return;
    editor.select(index);
    const part = items()[index];
    if (adjust) tuning = adjustment(part, keys, knob);
    else {
      firing = false;
      held = grab(player, part, cageSlide(part, items()));
    }
  }

  function turn(step: number, precise: boolean, unit: "px" | "step" = "step") {
    if (tuning) {
      tuning.turn(step, precise, unit);
      view.update(tuning.part);
    } else if (held && !held.slide) {
      const degrees = unit === "px" ? (precise ? 0.05 : 0.5) : precise ? 1 : 15;
      held.angle += (step * degrees * Math.PI) / 180;
    }
    wake();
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
          interact();
          break;
        case "KeyF":
          if (!held) interact(true);
          break;
        case "KeyX":
          finish(true);
          break;
        case "Tab":
          tuning?.select();
          break;
        case "Digit1":
        case "Digit2":
        case "Digit3":
          tuning?.select(+e.code.slice(-1) - 1);
          break;
        case "KeyQ":
        case "KeyR":
          return turn(e.code === "KeyQ" ? 1 : -1, e.shiftKey);
        case "Space":
          jump(player);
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
      if (!held && !tuning && aim.knob) interact(true);
      turn(-Math.sign(e.deltaY || e.deltaX), e.shiftKey);
    },
    options,
  );

  // With pointer lock unavailable, distinguish a right click from a look drag.
  let rightDrag = 0;
  function pointer(e: PointerEvent) {
    if (e.target !== canvas) return;
    e.stopPropagation();
    if (e.type === "pointerdown") {
      if (!locked) canvas.setPointerCapture(e.pointerId);
      if (e.button === 2) rightDrag = 0;
      if (e.button === 0) {
        if (held) finish();
        else firing = true;
      }
    } else if (e.type === "pointermove") {
      if (!locked && !(e.buttons & 2)) return;
      if (e.buttons & 2) {
        rightDrag += Math.hypot(e.movementX, e.movementY);
        if (locked && (tuning || (held && !held.slide))) {
          if (rightDrag >= 4)
            turn(
              tuning ? e.movementX - e.movementY : -e.movementX,
              e.shiftKey,
              "px",
            );
          return;
        }
      }
      const scale = 0.0025 * ((held || tuning) && shift() ? fineScale : 1);
      look(player, e.movementX * scale, e.movementY * scale);
    } else {
      if (rightDrag < 4 && e.type === "pointerup" && e.button === 2) interact();
      if (!(e.buttons & 1)) firing = false;
    }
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
