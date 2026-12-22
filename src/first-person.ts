import { degrees, fineScale, title, type Assembly } from "./catalog";
import { byId, button } from "./controls";
import * as jokes from "./jokes";
import { cageSlide } from "./kit";
import { knobAngle, knobReading, knobs } from "./knobs";
import type { Physics } from "./pulse";
import type { Project } from "./project";
import * as view from "./view";
import {
  adjustment,
  entersBeam,
  forward,
  grab,
  jump,
  look,
  recoil,
  spawn,
  walk,
} from "./walk";

let warned = false,
  nextFlash = 0;

export function firstPerson(editor: {
  touch: boolean;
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
  const stick = { x: 0, y: 0, fine: false, crouch: false };
  const shift = () =>
    stick.fine || keys.has("ShiftLeft") || keys.has("ShiftRight");
  let touch = editor.touch;
  hud.classList.toggle("touch", touch);
  const menu = byId("walkMenu");
  const tip = byId("walkTip");
  tip.hidden = false;
  const dial = byId("walkDial");
  const joystick = byId("walkStick");
  const fullscreen = button("walkFullscreen");
  const viewport = byId("view");
  const contacts = new Map<number, { id: string; x: number; y: number }>();
  const pressed = (id: string) =>
    [...contacts.values()].some((p) => p.id === id);
  let spin = 0,
    repeat = 0;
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
  const { floorZ } = scene;
  const start = () =>
    spawn(
      items(),
      editor.selected,
      editor.project().beamHeightMm,
      scene.obstacles(),
      editor.project().table,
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
    editor.notice(jokes.trail());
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
      flash(...jokes.laser());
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
  let engine: Physics | undefined;
  let loading = false,
    respawn = 0;
  let sound: AudioContext | undefined;

  const award = byId("achievement");
  let awardTimer = 0,
    level = 0,
    resets = 0;
  let reactions = jokes.reactions(items());

  function hideAward() {
    clearTimeout(awardTimer);
    award.hidden = true;
  }
  function showAward([title, subtitle]: string[], secret: boolean, combo = 0) {
    clearTimeout(awardTimer);
    if (combo) award.dataset.combo = String(combo);
    else delete award.dataset.combo;
    byId("awardKind").textContent = secret
      ? "Secret achievement"
      : combo
        ? ""
        : "Achievement unlocked";
    byId("awardTitle").textContent = title;
    byId("awardText").textContent = subtitle;
    award.hidden = false;
    const interim = combo && !secret;
    awardTimer = window.setTimeout(hideAward, interim ? 1800 : 4500);
    if (interim) return;
    view.celebrate();
    if (sound) {
      const ctx = sound;
      [523, 659, 784, 1047].forEach((frequency, i) => {
        const note = ctx.createOscillator(),
          gain = ctx.createGain(),
          t = ctx.currentTime + i * 0.095;
        note.connect(gain).connect(ctx.destination);
        note.frequency.value = frequency;
        gain.gain.setValueAtTime(0.035, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
        note.start(t);
        note.stop(t + 0.55);
      });
    }
  }

  function reset() {
    hideAward();
    level = 0;
    reactions = jokes.reactions(items());
    respawn = 0;
    scene.clearSandbox();
    equip(engine);
    player = start();
  }
  function equip(laser?: Physics) {
    releaseTouches();
    onBeam(undefined, false);
    scene.equip(laser);
    hud.classList.toggle("pulsed", scene.pulsed);
    wake();
  }
  async function switchLaser(announce = true) {
    if (held || tuning || loading || prizeUntil > performance.now()) return;
    if (engine) {
      equip(scene.pulsed ? undefined : engine);
      editor.notice(scene.pulsed ? "High-power pulsed laser" : "Laser pointer");
      return;
    }
    loading = true;
    hud.classList.add("pulsed");
    try {
      engine = await import("cannon-es");
      if (lifetime.signal.aborted) return;
      equip(engine);
      if (announce) editor.notice(jokes.unlock());
    } catch {
      if (!lifetime.signal.aborted) {
        hud.classList.remove("pulsed");
        editor.notice("Couldn’t load the pulsed laser. Try again.");
        wake();
      }
    } finally {
      loading = false;
    }
  }

  function discharge(boosted: boolean) {
    const screw = aim.hits.some((h) => h.kind === "Screw");
    if (touch && !reducedMotion && (screw || aim.hits.some((h) => h.hit))) {
      byId("reticle").animate(
        {
          transform: [
            "translate(-50%, -50%) rotate(45deg) scale(1.6)",
            "translate(-50%, -50%) rotate(45deg)",
          ],
        },
        180,
      );
    }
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
      tone.frequency.exponentialRampToValueAtTime(screw ? 38 : 58, now + 0.13);
      tone.frequency.exponentialRampToValueAtTime(
        screw ? 84 : 1420,
        now + 0.69,
      );
      gain.gain.setValueAtTime(0.065, now);
      gain.gain.exponentialRampToValueAtTime(screw ? 0.05 : 0.004, now + 0.21);
      gain.gain.linearRampToValueAtTime(0, now + 0.7);
      tone.start();
      tone.stop(now + 0.7);
    }
    if (aim.combo < 2 && award.dataset.combo) award.hidden = true;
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
    } else {
      const line = reactions.shot(
        aim.hits,
        scene.sandbox!.loose.size,
        aim.combo,
        boosted,
      );
      if (Array.isArray(line)) {
        editor.notice();
        showAward(line, aim.combo === 5, aim.combo);
      } else if (line) editor.notice(line);
    }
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
    if (touch) {
      const free = !held && !tuning;
      byId("walkFree").hidden = !free;
      byId("walkEdit").hidden = free;
      const busy = loading || scene.pulsed || prize || firing;
      byId("walkGrab").hidden = busy || (!aim.screw && aim.index < 0);
      byId("walkAdjust").hidden = busy || !aim.keys.length;
      byId("walkRotate").hidden = !held || !!held.slide;
      dial.hidden = !tuning;
      byId("walkAxis").hidden = !tuning || tuning.keys.length < 2;
      if (tuning)
        dial.style.transform =
          "rotate(" +
          -knobAngle(tuning.key, tuning.part[tuning.key] ?? 0) +
          "rad)";
      button("walkApply").disabled = !!blocked;
      byId("walkCrouch").setAttribute("aria-pressed", String(stick.crouch));
      byId("walkFine").setAttribute("aria-pressed", String(stick.fine));
    }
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
      let hint = blocked ?? (plate ? move : "Aim to move");
      if (!touch)
        hint = (blocked ?? move + " · Click or E to place") + " · X Cancel";
      label = `<strong>${blocked ? "Blocked" : "Holding"}</strong> ${title(part)}
        <span>${position}</span><small>${hint}</small>`;
    } else if (tuning && touch) {
      const { key, part } = tuning;
      label = `<strong>${knobs[key].label}</strong> ${knobReading(part, key)}`;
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
    } else if (scene.pulsed && !reply) {
      label =
        aim.screw && !firing
          ? "<strong>Loose grub screw</strong><small>Left click to vaporize</small>"
          : "<strong>High-power pulsed laser</strong><small>P Switch laser · R Restore setup</small>";
      hud.style.setProperty("--charge", String(firing ? 0 : aim.charge));
      if (firing) {
        firing = false;
        const boosted = recoil(player, direction);
        discharge(boosted);
        wake();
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
      reset();
    }
    const sandbox = scene.sandbox;
    if (sandbox && !respawn && !reply) {
      const line = reactions.motion(sandbox.fallen, sandbox.loose.size);
      if (line && award.hidden) editor.notice(line);
      const next = sandbox.empty ? (sandbox.vaporized ? 2 : 1) : 0;
      if (next > level) {
        level = next;
        const secret = next === 2;
        clearTimeout(awardTimer);
        awardTimer = window.setTimeout(
          () => showAward(secret ? jokes.secret : jokes.achievement(), secret),
          award.hidden ? 800 : 2400,
        );
      }
    }
    previous.copy(player.position);
    if (spin && time >= repeat) {
      turn(spin, shift());
      repeat = time + 105;
    }
    if (!respawn) {
      const running = walk(
        player,
        keys,
        dt,
        scene.obstacles(!!held),
        !!(held || tuning),
        stick,
      );
      if (touch) joystick.classList.toggle("running", running);
      if (scene.pulsed && scene.ready && pressed("walkLaser")) firing = true;
    }
    if (player.feet < 0) {
      if (!reply) {
        finish(true);
        releaseTouches();
        prizeUntil = 0;
        const [line, response] = jokes.fall();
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
      !scene.pulsed &&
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
      spin ||
      stick.x ||
      stick.y ||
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
    stick.fine = false;
    spin = 0;
  }
  function exit() {
    lifetime.abort();
    if (document.fullscreenElement === viewport) void document.exitFullscreen();
    releaseTouches();
    hideAward();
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
    if (scene.pulsed || loading) return;
    if (held || tuning) return finish();
    render();
    if (prizeUntil > performance.now()) return;
    const { index, knob, keys } = aim;
    if (aim.screw && !adjust) {
      scene.collect(aim.screw);
      prizeUntil = performance.now() + 2400;
      return;
    }
    if (index < 0 || (adjust && !keys.length)) return;
    editor.select(index);
    byId("walkApply").textContent = adjust ? "Apply" : "Place";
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
          if (scene.pulsed) {
            if (e.code === "KeyR" && !e.repeat) restore();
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
      if (reply || scene.pulsed) return;
      if (!held && !tuning && aim.knob) interact(true);
      turn(-Math.sign(e.deltaY || e.deltaX), e.shiftKey);
    },
    options,
  );

  function fire() {
    if (!scene.ready) return;
    firing = true;
    render();
  }

  function restore() {
    if (!scene.pulsed) return;
    reset();
    editor.notice(
      ++resets % 3 === 0
        ? "The beauty of numerical simulations."
        : "Setup restored.",
    );
  }

  // Fullscreen needs the completed tap, unlike the controls that respond on press.
  fullscreen.addEventListener(
    "click",
    async () => {
      showMenu(false);
      try {
        if (document.fullscreenElement === viewport)
          await document.exitFullscreen();
        else await viewport.requestFullscreen();
      } catch {
        editor.notice("Fullscreen is unavailable in this browser.");
      }
    },
    options,
  );

  function showMenu(open: boolean) {
    if (open) {
      fullscreen.hidden = !document.fullscreenEnabled;
      fullscreen.textContent =
        document.fullscreenElement === viewport
          ? "Exit fullscreen"
          : "Fullscreen";
      const hint = byId("walkHint");
      hint.hidden = !held && !tuning;
      hint.textContent = tuning
        ? "Drag the dial up or down. Tap Fine for smaller changes."
        : held?.slide
          ? "Aim along the rods to slide the plate."
          : "Aim to move. Hold an arrow to rotate. Tap Fine for smaller changes.";
    }
    menu.hidden = !open;
    byId("walkMore").setAttribute("aria-expanded", String(open));
  }
  function centerStick() {
    stick.x = stick.y = 0;
    joystick.classList.remove("active", "running");
    joystick.removeAttribute("style");
    joystick.firstElementChild!.removeAttribute("style");
  }
  function releaseTouches() {
    for (const id of contacts.keys())
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    contacts.clear();
    centerStick();
    spin = 0;
    stick.crouch = stick.fine = firing = false;
    showMenu(false);
  }

  const taps: Record<string, () => void> = {
    walkGrab: () => interact(),
    walkAdjust: () => interact(true),
    walkApply: () => finish(),
    walkCancel: () => finish(true),
    walkAxis: () => tuning?.select(),
    walkJump: () => jump(player),
    walkCrouch: () => (stick.crouch = !stick.crouch),
    walkFine: () => (stick.fine = !stick.fine),
    switchLaser,
    restoreWalk: restore,
  };

  // A contact keeps its role even when the thumb crosses the screen or the aim changes.
  function touchPointer(e: PointerEvent) {
    const x = e.clientX,
      y = e.clientY;
    const start = contacts.get(e.pointerId);
    if (e.type === "pointerdown") {
      const target = e.target as Element;
      if (target !== canvas && !hud.contains(target)) return;
      const el = target.closest("button");
      if (
        el === fullscreen ||
        el?.id === "leaveWalk" ||
        (!el && target !== canvas)
      )
        return;
      e.stopPropagation();
      e.preventDefault();
      touch = true;
      hud.classList.add("touch");
      tip.hidden = true;
      const id = el?.id ?? (x < hud.clientWidth / 2 ? "move" : "look");
      if (id === "walkMore") return showMenu(menu.hidden);
      showMenu(false);
      if (loading || respawn || reply || pressed(id)) return;
      wake();
      if (taps[id]) return taps[id]();
      canvas.setPointerCapture(e.pointerId);
      contacts.set(e.pointerId, { id, x, y });
      if (id === "move") {
        joystick.classList.add("active");
        joystick.style.left = x + "px";
        joystick.style.top = y + "px";
      } else if (id === "walkLaser") fire();
      else if (id === "turnLeft" || id === "turnRight") {
        spin = id === "turnLeft" ? 1 : -1;
        turn(spin, shift());
        repeat = performance.now() + 340;
      }
      return;
    }
    if (e.target !== canvas && !start) return;
    e.stopPropagation();
    if (!start) return;
    const { id } = start;
    if (e.type !== "pointermove") {
      contacts.delete(e.pointerId);
      if (id === "move") centerStick();
      else if (id === "walkLaser") firing = false;
      else if (id === "turnLeft" || id === "turnRight") spin = 0;
    } else {
      const dx = x - start.x,
        dy = y - start.y;
      if (id === "move") {
        const radius = joystick.clientWidth / 2;
        const distance = Math.hypot(dx, dy);
        stick.x = distance < 4 ? 0 : dx / radius;
        stick.y = distance < 4 ? 0 : dy / radius;
        const scale = Math.min(1, radius / distance) * 0.6;
        (joystick.firstElementChild as HTMLElement).style.transform =
          `translate(${dx * scale}px,${dy * scale}px)`;
      } else {
        start.x = x;
        start.y = y;
        if (id === "walkDial" && tuning) turn(dx - dy, shift(), "px");
        if (id === "look" || id === "walkLaser") {
          const scale =
            ((stick.fine ? fineScale : 1) * 2.6) /
            Math.min(hud.clientWidth, hud.clientHeight);
          look(player, dx * scale, dy * scale);
        }
      }
    }
    wake();
  }
  window.addEventListener(
    "resize",
    () => {
      if (!touch) return;
      releaseTouches();
      wake();
    },
    { signal: lifetime.signal },
  );
  canvas.addEventListener(
    "lostpointercapture",
    (e) => {
      if (contacts.has(e.pointerId)) touchPointer(e);
    },
    options,
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) {
        keys.clear();
        releaseTouches();
        wake();
      }
    },
    { signal: lifetime.signal },
  );

  // With pointer lock unavailable, distinguish a right click from a look drag.
  let rightDrag = 0;
  function pointer(e: PointerEvent) {
    if (
      e.pointerType === "touch" ||
      (touch && e.target !== canvas) ||
      contacts.has(e.pointerId)
    )
      return touchPointer(e);
    if (e.target !== canvas) return;
    e.stopPropagation();
    if (loading || respawn || (reply && e.type !== "pointermove")) return;
    if (e.type === "pointerdown") {
      if (!locked) canvas.setPointerCapture(e.pointerId);
      if (e.button === 2) rightDrag = 0;
      if (e.button === 0) {
        if (held) finish();
        else fire();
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
  if (touch) void switchLaser(false);
  render();
  if (touch) return;
  try {
    canvas.requestPointerLock?.()?.catch(() => {});
  } catch {
    // Embedded pages may forbid pointer lock. Right drag works without it.
  }
}
