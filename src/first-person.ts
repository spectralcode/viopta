import { degrees, fineScale, title, type Assembly } from "./catalog";
import { byId } from "./controls";
import { cageSlide } from "./kit";
import { knobReading, knobs } from "./knobs";
import type { Physics } from "./pulse";
import type { Project } from "./project";
import * as view from "./view";
import {
  adjustment,
  entersBeam,
  floorZ,
  forward,
  grab,
  jump,
  look,
  spawn,
  walk,
} from "./walk";

function jokes<T>(lines: T[]) {
  let last: T;
  return () => {
    const choices = lines.filter((line) => line !== last);
    last = choices[Math.floor(Math.random() * choices.length)];
    return last;
  };
}

const laserJoke = jokes<[string, boolean?]>([
  ["Free LASIK! Woohoo!"],
  ["Ouch! That was the good eye!", true],
  ["I can see the wavelength now."],
  ["Alignment confirmed."],
  ["Retina successfully calibrated."],
  ["New blind spot unlocked!", true],
  ["Who needs a beam profiler anyway?"],
  ["The human eye is a remarkably sensitive detector."],
  ["Safety glasses were in the budget, right?"],
  ["Looks like my career in optics just got a little darker."],
]);

const trailJoke = jokes([
  "Ah, good old retinal laser surgery.",
  "I smell burnt laser safety goggles.",
]);

const unlockJoke = jokes([
  "Laser safety officer has left the building.",
  "Laser safety is now optional.",
  "Peer review this.",
  "Unsupervised access granted.",
  "The interlock was just a suggestion.",
]);
const impactJoke = jokes([
  "Alignment complete.",
  "One less degree of freedom.",
  "Problem removed.",
  "Successfully reduced optical complexity.",
  "This is why we can’t have nice optics.",
  "Manufacturer warranty voided.",
  "Good luck explaining this to your supervisor.",
]);

const fallJoke = jokes([
  ["Quantum jump to the ground state!", "Excited state restored."],
  ["Industry, here I come!", "Your application was unsuccessful."],
  ["Goodbye, optical engineering!", "Ah, here we go again."],
  ["I quit academia!", "Your contract has been extended."],
  [
    "Finally, a real-world application of gravity.",
    "Experiment successfully reproduced.",
  ],
  ["I’m leaving this field!", "You are still in the field."],
  ["My PhD ends here!", "Reviewer 2 requests another experiment."],
  [
    "I should have gone into software engineering.",
    "Welcome back to hardware.",
  ],
]);

let warned = false,
  nextFlash = 0;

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
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scene = view.firstPersonView(onBeam, reducedMotion);
  const start = () =>
    spawn(
      items(),
      editor.selected,
      editor.project().beamHeightMm,
      scene.obstacles(),
    );
  let player = start();
  let reply = "",
    inReflection = false;
  const previous = player.position.clone();

  function flash(text: string, spots = false) {
    nextFlash = performance.now() + (spots ? 8000 : 4500);
    editor.notice(text);
    if (reducedMotion) return;
    hud.animate(
      { backgroundColor: ["#fff5ce80", "transparent"] },
      { duration: 360, easing: "ease-out" },
    );
    if (spots)
      byId("afterimage").animate(
        [
          { opacity: 0 },
          { opacity: 1, offset: 0.04, transform: "translate(0)" },
          {
            opacity: 0.6,
            offset: 0.42,
            transform: "translate(1.3vmin, -1vmin)",
          },
          { opacity: 0, transform: "translate(-0.7vmin, 1.2vmin)" },
        ],
        8000,
      );
  }
  const glare = byId("glare");
  const trail = byId("trail") as HTMLCanvasElement;
  const ink = trail.getContext("2d")!;
  let timer = 0;
  let spot: { x: number; y: number } | undefined;

  // A stationary beam leaves a disk even if the camera never renders another frame.
  function mark() {
    editor.notice(trailJoke());
    if (!spot || reducedMotion) return;
    trail.height = 480;
    trail.width = Math.round(
      (trail.height * hud.clientWidth) / hud.clientHeight,
    );
    ink.lineWidth = 12;
    ink.lineCap = "round";
    ink.fillStyle = ink.strokeStyle = "#160f22";
    ink.beginPath();
    ink.arc(spot.x * trail.width, spot.y * trail.height, 10, 0, Math.PI * 2);
    ink.fill();
    trail.classList.add("lit");
  }

  function onBeam(point: typeof spot, reflected: boolean) {
    const previous = spot;
    spot = point && { x: (1 + point.x) / 2, y: (1 - point.y) / 2 };
    if (reflected && !inReflection && performance.now() >= nextFlash)
      flash(...laserJoke());
    inReflection = reflected;
    if (!spot) {
      if (!previous) return;
      clearTimeout(timer);
      glare.classList.remove("lit");
      trail.classList.remove("lit");
      return;
    }
    if (!previous) timer = window.setTimeout(mark, 1200);
    if (reducedMotion) return;
    glare.style.setProperty("--spot", `${100 * spot.x}% ${100 * spot.y}%`);
    glare.classList.add("lit");
    if (previous && trail.classList.contains("lit")) {
      ink.beginPath();
      ink.moveTo(previous.x * trail.width, previous.y * trail.height);
      ink.lineTo(spot.x * trail.width, spot.y * trail.height);
      ink.stroke();
    }
  }

  let aim: ReturnType<typeof scene.aim>;
  let physics: Physics | undefined;
  let loading = false,
    cleared = false,
    respawn = 0;
  let sound: AudioContext | undefined;
  try {
    hud.classList.toggle(
      "unlocked",
      localStorage.getItem("viopta.pulse") === "1",
    );
  } catch {}

  function equip(engine?: Physics) {
    firing = false;
    cleared = false;
    respawn = 0;
    onBeam(undefined, false);
    scene.equip(engine);
    hud.classList.toggle("pulsed", !!engine);
    if (physics) player = start();
    physics = engine;
    wake();
  }
  async function switchLaser() {
    if (held || tuning || loading || prizeUntil > performance.now()) return;
    if (physics) {
      equip();
      editor.notice("Laser pointer · Setup restored");
      return;
    }
    loading = true;
    try {
      const engine = await import("cannon-es");
      if (lifetime.signal.aborted) return;
      equip(engine);
      hud.classList.add("unlocked");
      try {
        localStorage.setItem("viopta.pulse", "1");
      } catch {}
      editor.notice(unlockJoke());
    } catch {
      if (!lifetime.signal.aborted)
        editor.notice("Couldn’t load the pulsed laser. Press P to retry.");
    } finally {
      loading = false;
    }
  }

  function discharge() {
    if (!sound && window.AudioContext) {
      try {
        sound = new AudioContext();
      } catch {}
    }
    if (sound) {
      const tone = sound.createOscillator(),
        gain = sound.createGain(),
        now = sound.currentTime;
      tone.connect(gain).connect(sound.destination);
      tone.frequency.setValueAtTime(930, now);
      tone.frequency.exponentialRampToValueAtTime(58, now + 0.13);
      tone.frequency.exponentialRampToValueAtTime(1420, now + 0.69);
      gain.gain.setValueAtTime(0.065, now);
      gain.gain.exponentialRampToValueAtTime(0.004, now + 0.21);
      gain.gain.linearRampToValueAtTime(0, now + 0.7);
      tone.start();
      tone.stop(now + 0.7);
    }
    if (aim.returned) {
      editor.notice("Nobel Prize in finding out.");
      respawn = performance.now() + 1650;
      if (!reducedMotion)
        hud.animate(
          {
            backgroundColor: ["#fffefa", "black", "black", "transparent"],
            offset: [0, 0.16, 0.78, 1],
          },
          1950,
        );
    } else if (aim.struck) editor.notice(impactJoke());
  }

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
    const action = reply
      ? "falling"
      : held
        ? blocked
          ? "blocked"
          : "holding"
        : (tuning?.key ?? "free");
    const remaining = prizeUntil - performance.now();
    const prize = remaining > 0;
    const direction = forward(player);
    aim = scene.aim(
      player.position,
      direction,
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
    } else if (physics && !reply) {
      label =
        "<strong>High-power pulsed laser</strong><small>Temporary · P Switch back and restore</small>";
      target.style.setProperty("--charge", String(aim.charge));
      if (firing) {
        firing = false;
        discharge();
      }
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
    const dt = last ? Math.min((time - last) / 1000, 0.1) : 1 / 60;
    const moving = scene.step(dt);
    if (respawn && time >= respawn) {
      keys.clear();
      equip(physics);
    }
    if (scene.empty && !cleared && !respawn && !reply) {
      cleared = true;
      editor.notice(
        "Congratulations! You have successfully eliminated all sources of optical misalignment.",
      );
    }
    previous.copy(player.position);
    if (!respawn)
      walk(player, keys, dt, scene.obstacles(!!held), !!(held || tuning));
    if (player.feet < 0) {
      if (!reply) {
        finish(true);
        firing = false;
        prizeUntil = 0;
        const [line, response] = fallJoke();
        reply = response;
        editor.notice(line);
      }
      const drop = player.feet / floorZ;
      if (!reducedMotion) {
        look(player, 0, dt * Math.min(drop * 2, 0.65));
        hud.style.backgroundColor = `rgb(5 13 29 / ${drop ** 6})`;
      }
      if (drop >= 1) {
        if (!reducedMotion)
          hud.animate({ backgroundColor: ["#050d1d", "transparent"] }, 300);
        hud.style.backgroundColor = "";
        keys.clear();
        player = start();
        editor.notice(reply);
        reply = "";
      }
    } else if (
      !physics &&
      !warned &&
      time >= nextFlash &&
      entersBeam(previous, player.position, scene.beamSegments)
    ) {
      warned = true;
      flash("Don’t look into the laser beam with your remaining eye!");
    }
    render();
    last = time;
    if (
      moving ||
      respawn ||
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
    void sound?.close();
    hud.classList.remove("pulsed");
    onBeam(undefined, false);
    cancelAnimationFrame(pending);
    finish(true);
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    editor.notice();
    hud
      .getAnimations({ subtree: true })
      .forEach((animation) => animation.cancel());
    hud.style.backgroundColor = "";
    hud.hidden = true;
    document.body.classList.remove("walking");
    scene.exit();
    canvas.focus();
  }

  function interact(adjust = false) {
    if (physics || loading) return;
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
      if (respawn || (reply && !e.code.startsWith("Arrow"))) return;
      if (e.repeat && e.code !== "KeyQ" && e.code !== "KeyR") return;
      switch (e.code) {
        case "KeyP":
          return void switchLaser();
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
          if (physics) {
            if (e.code === "KeyR" && !e.repeat) {
              equip(physics);
              editor.notice("Setup restored.");
            }
            return;
          }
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
      if (reply || physics) return;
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
    if (loading || respawn || (reply && e.type !== "pointermove")) return;
    if (e.type === "pointerdown") {
      if (!locked) canvas.setPointerCapture(e.pointerId);
      if (e.button === 2) rightDrag = 0;
      if (e.button === 0) {
        if (held) finish();
        else if (scene.ready) {
          firing = true;
          render();
        }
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
