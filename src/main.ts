import {
  bases,
  holders,
  optics,
  objectives,
  isObjective,
  posts,
  overlaps,
  rotate,
  gridCorrection,
  focalLength,
  isPlano,
  isMicroscopy,
  labels,
  specimens,
  scanWidthUm,
  pinholeUm,
  xyzStage,
  degrees,
  round,
  clamp,
  snap,
  directions,
  nudge,
  fineStepMm,
  fineScale,
  fitsTable,
  translation,
  standardAssembly,
  starters,
  title,
  travel,
  turnAssembly,
  washer,
  foldMirror,
  replaceAssembly,
  adapter,
  micrometer,
  type Assembly,
  type Label,
  type Specimen,
  type Direction,
  type Base,
  type Optic,
} from "./catalog";
import { band, description, matchLabel, secondChannel } from "./channels";
import {
  instruments,
  instrument,
  instrumentName,
  uniquePart,
  placement,
  fixedStations,
  automaticMeasurement,
  measurements,
  freeLayout,
  nextPart,
  stepName,
  alignToBeam,
  type Measurement,
  type Instrument,
} from "./builder";
import { icon, decorate } from "./icons";
import {
  examples,
  parseProject,
  serializeProject,
  type Project,
} from "./project";
import { adjustKnob, isKnob, knobAngle, knobs, type Knob } from "./knobs";
import thumbnails from "./thumbnails.json";
import { lensAlignment } from "./interference";
import {
  defaults,
  sweptSource,
  lightLimits,
  sweepSamples,
  lightFor,
  spectrum,
  type Light,
} from "./source";
import * as view from "./view";
import { byId } from "./view";

const canvas = document.querySelector("canvas")!;
const panel = byId("inspector"),
  popup = byId("popup"),
  message = byId("message");
const button = (id: string) => byId(id) as HTMLButtonElement;
const input = (id: string) => byId(id) as HTMLInputElement;
const current = () => project.assemblies[selected];
const baseList = Object.keys(bases) as Base[];
const opticList = Object.keys(optics) as Optic[];
const objectiveSelect = byId("objective") as HTMLSelectElement;
for (const [id, lens] of Object.entries(objectives)) {
  const option = new Option(`${lens.magnification}× · NA ${lens.na}`, id);
  option.title = `${id} · ${lens.workingDistanceMm} mm working distance · Rated with a 200 mm tube lens`;
  objectiveSelect.add(option);
}
const first = standardAssembly("BA1/M", "PF10-03-P01", 105);
let project: Project = { beamHeightMm: first.heightMm, assemblies: [first] };
const isDemo = () => !!project.example;
const interferometer = () => fixedStations(project.assemblies);
const defaultMeasurement = () =>
  project.example === "Confocal microscope"
    ? "Confocal image"
    : automaticMeasurement(project.assemblies);
const measurement = () => project.measurement ?? defaultMeasurement();
const emitter = () =>
  project.assemblies.find(
    (a) =>
      a.optic === "Source" &&
      (measurement() !== "OCT signal" || a.light?.sweepNm),
  );
const past: Project[] = [],
  future: Project[] = [];
let selected = 0;
let placing: Assembly | undefined;
let placementPointer: PointerEvent | undefined;
let alignLens: ReturnType<typeof lensAlignment> | undefined;
let timer = 0;
let cancelDrag: (() => void) | undefined;

function notice(text = "") {
  clearTimeout(timer);
  message.textContent = text;
  message.hidden = !text;
  if (text) timer = window.setTimeout(() => (message.hidden = true), 4500);
}
function close() {
  popup.hidden = true;
  popup.replaceChildren();
  view.highlight("");
}
function inspectPart(index: number) {
  close();
  selected = index;
  view.select(index);
  inspect();
  panel.parentElement!.scrollTop = 0;
}
function refresh(moved?: Assembly) {
  const active = measurement();
  const swept = active === "OCT signal";
  button("examples").hidden =
    button("confocal").hidden =
    button("oct").hidden =
      isDemo();
  button("demo").title = isDemo()
    ? "Return to your table"
    : "Open the Michelson interferometer";
  document.querySelector(".name")!.textContent =
    project.example ?? "Optical table";
  button("demo").setAttribute("aria-pressed", String(isDemo()));
  button("demo").innerHTML =
    icon(isDemo() ? "back" : "orbit") + (isDemo() ? "Exit demo" : "Michelson");
  byId("detector").hidden = !(swept || active === "Interferogram");
  byId("resetMicroscope").hidden = project.example !== "Confocal microscope";
  const lenses = project.assemblies.filter((a) => isObjective(a.optic));
  byId("microscope").hidden = active !== "Confocal image";
  showStep();
  objectiveSelect.parentElement!.hidden = lenses.length !== 1;
  if (lenses.length === 1) {
    const lens = lenses[0];
    objectiveSelect.value = lens.optic!;
    objectiveSelect.title = objectiveSelect.selectedOptions[0].title;
    objectiveSelect.onchange = () => {
      const optic = objectiveSelect.value;
      cancelPlacement();
      if (isObjective(optic))
        commit({
          ...project,
          assemblies: project.assemblies.map((a) =>
            a === lens ? { ...a, optic } : a,
          ),
        });
    };
  }
  document.querySelectorAll<HTMLButtonElement>("[data-optic]").forEach((b) => {
    const index = project.assemblies.findIndex(
      (a) => a.optic === b.dataset.optic,
    );
    b.hidden = index < 0;
    b.onclick = () => inspectPart(index);
  });
  button("addChannel").hidden =
    !project.assemblies.some((a) => a.optic === "Slide") ||
    project.assemblies.some((a) => a.optic === "Channel") ||
    project.assemblies.filter((a) => a.optic === "Photodiode").length !== 1;
  const source = emitter();
  const has = (role: Assembly["role"]) =>
    project.assemblies.some((a) => a.role === role);
  const stage = project.assemblies.find((a) => a.stageMm !== undefined);
  byId("readout").textContent = active;
  byId("michelsonDisplay").hidden =
    active !== "Interferogram" || !has("Screen");
  byId("octDisplay").hidden =
    !swept || !source || !has("Detector +") || !has("Detector −");
  byId("losses").textContent = "";
  if (
    !byId("detector").hidden &&
    byId("michelsonDisplay").hidden &&
    byId("octDisplay").hidden &&
    !document.querySelector(".buildStep:not([hidden])")
  ) {
    byId("losses").textContent = !swept
      ? "Add a screen to see where light lands."
      : !source
        ? "Add a swept source to record an OCT signal."
        : "Add both balanced detector heads (+ and −).";
  }
  button("editSample").hidden = !swept || !has("Sample");
  button("editStage").hidden = !stage;
  const pair = !!stage && foldMirror(stage);
  byId("stageLabel").textContent = pair
    ? "Reference · PT1"
    : stage?.role === "A"
      ? "Mirror A · PT1"
      : "Mirror · PT1";
  button("editStage").title = pair
    ? "Move both reference mirrors"
    : "Adjust the PT1 micrometer";
  input("beamSize").hidden =
    button("editSource").hidden =
    byId("diameter").parentElement!.hidden =
      !source;
  button("resetDemo").hidden = !interferometer();
  if (source && !byId("detector").hidden) {
    input("beamSize").value = String(lightFor(source).diameterMm);
    byId("diameter").textContent = lightFor(source).diameterMm + " mm";
    fill(input("beamSize"));
  }
  close();
  button("undo").disabled = button("fileUndo").disabled = !past.length;
  button("redo").disabled = button("fileRedo").disabled = !future.length;
  byId("beamHeight").textContent = project.beamHeightMm + " mm";
  if (moved) view.update(moved);
  else view.sync(project.assemblies, selected);
  inspect();
}
function commit(next: Project, moved?: Assembly) {
  past.push(project);
  if (past.length > 80) past.shift();
  future.length = 0;
  project = next;
  notice();
  refresh(moved);
}
function edit(a: Assembly) {
  const problem = placementProblem(a);
  if (problem) {
    notice(problem);
    refresh();
    return;
  }
  const previous = current();
  if (JSON.stringify(a) === JSON.stringify(previous)) {
    view.update(a);
    inspect();
    return;
  }
  const assemblies = replaceAssembly(project.assemblies, selected, a);
  // Reuse the hardware during repeated nudges.
  const moved = previous.xMm !== a.xMm || previous.yMm !== a.yMm;
  commit({ ...project, assemblies }, moved ? a : undefined);
}
function others() {
  return project.assemblies.filter((_, i) => i !== selected);
}
function placementProblem(a: Assembly) {
  if (!fitsTable(a)) return "Move the base away from the table edge.";
  if (overlaps(a, others())) return "Bases overlap. Choose an open position.";
}
function rotateAssembly(steps: number) {
  const a = turnAssembly(placing ?? current(), steps);
  if (placing) {
    alignLens = undefined;
    placing = snap(a, a.xMm, a.yMm, "fine");
    view.update(placing);
  } else edit(a);
}
function history(from: Project[], to: Project[]) {
  cancelPlacement();
  if (!from.length) return;
  notice();
  to.push(project);
  project = from.pop()!;
  selected = Math.min(Math.max(0, selected), project.assemblies.length - 1);
  refresh();
  view.frame("3D", isDemo() || measurement() !== "Off");
}
function remove() {
  if (current().role && interferometer()) {
    notice("Choose Measure → Edit as project to unlock all assemblies.");
    return;
  }
  const { optic } = current();
  const keepView = optic === "Pinhole" || !!band(current());
  const assemblies = foldMirror(current())
    ? others().filter((a) => !foldMirror(a))
    : others();
  selected = Math.min(selected, assemblies.length - 1);
  commit({ ...project, assemblies });
  if (!keepView) view.frame("3D", measurement() !== "Off");
}

const heading = (label: string, back = false) =>
  `<div class="popup-head">${back ? '<button id="back" aria-label="Back">' + icon("back") + "</button>" : ""}<h2>${label}</h2><button id="close" aria-label="Close">${icon("close")}</button></div>`;
const preview = (url: string) => `<img class="thumb" src="${url}" alt="">`;
const thumbnail = (a: Assembly, part = "") =>
  preview(
    part === "optic" &&
      a.optic &&
      (a.optic === "Photodiode" ||
        isObjective(a.optic) ||
        optics[a.optic].type === "Mirror")
      ? thumbnails[a.optic]
      : view.thumbnailUrl(a, part),
  );
type Row = {
  name: string;
  detail: string;
  image?: string;
  action?: () => void;
  note?: string;
  active?: boolean;
};
function rows(list: Row[]) {
  list.forEach(({ name, detail, image = "", action, note, active }) => {
    const b = document.createElement("button");
    b.className = "row";
    b.disabled = !action;
    b.innerHTML = `${image}<span>${name}<small>${detail}</small>${note ? `<small class="note">${note}</small>` : ""}</span>${active ? icon("check") : action ? icon("next") : ""}`;
    if (action) b.onclick = action;
    popup.append(b);
  });
}
function menu(label: string, back?: () => void) {
  close();
  popup.hidden = false;
  popup.innerHTML = heading(label, !!back);
  button("close").onclick = close;
  if (back) button("back").onclick = back;
}
let suggestions = true;
function chooseMeasurement(active: Measurement) {
  cancelPlacement();
  suggestions = true;
  const next = { ...project, measurement: active };
  if (isDemo() && active !== "Off" && active !== defaultMeasurement()) {
    showProject({
      assemblies: freeLayout(project.assemblies),
      beamHeightMm: project.beamHeightMm,
      measurement: active,
    });
  } else if (active !== project.measurement) commit(next);
  else {
    close();
    showStep();
  }
  (
    byId(
      active === "Confocal image" ? "microscope" : "detector",
    ) as HTMLDetailsElement
  ).open = true;
  view.frame("3D", true);
}
function measureMenu() {
  cancelPlacement();
  menu("Measure");
  rows(
    (Object.keys(measurements) as (keyof typeof measurements)[]).map(
      (name) => ({
        name,
        detail: measurements[name],
        active: measurement() === name,
        action: () => chooseMeasurement(name),
      }),
    ),
  );
  if (measurement() !== "Off")
    rows([
      {
        name: "Hide measurement",
        detail: "Keep the parts and detector readings",
        action: () => chooseMeasurement("Off"),
      },
    ]);
  rows([
    {
      name: "Live plot",
      detail: "Track detector readings over time",
      action: () => {
        const meters = byId("meters") as HTMLDetailsElement;
        if (meters.hidden) return catalogSearch("detector");
        close();
        meters.open = true;
        const plot = meters.querySelector<HTMLInputElement>("input")!;
        if (!plot.checked) plot.click();
        plot.focus();
      },
    },
  ]);
  if (isDemo())
    rows([
      {
        name: "Edit as project",
        detail: "Keep this layout and unlock every assembly",
        action: () =>
          showProject({
            beamHeightMm: project.beamHeightMm,
            assemblies: freeLayout(project.assemblies),
            measurement: measurement(),
          }),
      },
    ]);
  popup.insertAdjacentHTML(
    "beforeend",
    "<p>" +
      (isDemo()
        ? "Changing instruments opens an editable project. Undo to return to the example."
        : "For a guided build, start with File → New project and choose a measurement. Use Add for individual parts.") +
      "</p>",
  );
}
function showStep() {
  for (const step of document.querySelectorAll<HTMLElement>(".buildStep"))
    step.hidden = true;
  if (
    !suggestions ||
    isDemo() ||
    !project.measurement ||
    measurement() === "Off"
  )
    return;
  const step = document.querySelector<HTMLElement>(
    measurement() === "Confocal image"
      ? "#microscope .buildStep"
      : "#detector .buildStep",
  )!;
  const next = nextPart(
    measurement(),
    project.assemblies,
    project.beamHeightMm,
  );
  if (!next) return;
  step.hidden = false;
  const { fits, min, max } = travel(next);
  const blocked = overlaps(next, project.assemblies);
  step.innerHTML = `<button class="dismiss" aria-label="Hide suggestions" title="Hide suggestions">${icon("close")}</button><small>Suggested next part</small><button class="placeStep">+ ${stepName(next)}</button><small>${!fits ? "Needs " + min + "–" + max + " mm beam height" : blocked ? "Choose an open position" : coordinates(next)}</small>`;
  step.querySelector<HTMLButtonElement>(".dismiss")!.onclick = () => {
    suggestions = false;
    refresh();
  };
  step.querySelector<HTMLButtonElement>(".placeStep")!.onclick = () => {
    if (!fits) return beamHeight();
    if (blocked) return place(next);
    addPlacement(next);
  };
}
function catalogSearch(query: string) {
  catalog();
  const search = input("catalogSearch");
  search.value = query;
  search.dispatchEvent(new Event("input"));
}
function catalog(attach = false) {
  cancelPlacement();
  menu(attach ? "Add to assembly" : "Add to table");
  popup.insertAdjacentHTML(
    "beforeend",
    '<input id="catalogSearch" type="search" placeholder="Search parts or part numbers" aria-label="Search catalog"><p id="noMatch" hidden>No matches. Try a part name or number.</p>',
  );
  const search = input("catalogSearch");
  search.oninput = () => {
    const query = search.value.trim().toLowerCase();
    popup.querySelectorAll<HTMLButtonElement>(".row").forEach((row) => {
      row.hidden = !row.textContent!.toLowerCase().includes(query);
    });
    byId("noMatch").hidden = !!popup.querySelector(".row:not([hidden])");
    popup.querySelectorAll<HTMLElement>("h3").forEach((h) => {
      let next = h.nextElementSibling as HTMLElement | null;
      while (next?.hidden && next.tagName !== "H3")
        next = next.nextElementSibling as HTMLElement | null;
      h.hidden = !next || next.tagName === "H3";
    });
  };

  const fixed = interferometer();
  const entries = opticList.filter(
    (id) =>
      !(attach && id === "Slide") &&
      (!fixed || (id !== "Source" && optics[id].type !== "Microscopy")),
  );
  function group(label: string, ids: (Optic | Instrument)[]) {
    if (!ids.length) return;
    popup.insertAdjacentHTML("beforeend", "<h3>" + label + "</h3>");
    rows(
      ids.map((id) => {
        const image = preview(thumbnails[id]);
        const action = () => assemblies(id, attach);
        if (isInstrument(id)) {
          const used = project.assemblies.some(
            (b) => uniquePart(b) && b.role === id,
          );
          return {
            name: instrumentName(id),
            detail: instruments[id],
            image,
            action: used ? undefined : action,
            note: used ? "Already on the table" : undefined,
          };
        }
        const o = optics[id];
        const detail =
          o.type === "Microscopy" && !isObjective(id)
            ? o.description
            : (id === "Source" ? "350–2000 nm" : id) +
              " · " +
              (o.type === "Mirror"
                ? !attach && !fixed
                  ? "Ø25.4 mm · PT1 option"
                  : "Ø25.4 mm"
                : o.description);
        return { name: o.name, detail, image, action };
      }),
    );
  }
  group(
    "Optics",
    entries.filter(
      (id) =>
        optics[id].type === "Source" ||
        optics[id].type === "Mirror" ||
        id === "Photodiode",
    ),
  );
  if (!fixed)
    group(
      "Interferometry",
      (Object.keys(instruments) as Instrument[]).filter(
        (id) => !attach || id !== "Reference 1",
      ),
    );
  group(
    "Lenses",
    entries.filter((id) => optics[id].type === "Lens"),
  );
  group(
    "Microscopy",
    entries.filter(
      (id) => optics[id].type === "Microscopy" && id !== "Photodiode",
    ),
  );
  if (attach) return;
  popup.insertAdjacentHTML("beforeend", "<h3>Standard assemblies</h3>");
  rows(
    starters.map(([id, a]) => ({
      name: title(a),
      detail: partList(a)
        .map((p) => p.id)
        .join(" · "),
      image: preview(thumbnails[id]),
      action: () => place({ ...a }),
    })),
  );
}
const isInstrument = (id: Optic | Instrument): id is Instrument =>
  Object.hasOwn(instruments, id);
function assemblies(id: Optic | Instrument, attach: boolean) {
  const target = project.beamHeightMm;
  const optic = isInstrument(id) ? undefined : id;
  menu(isInstrument(id) ? instrumentName(id) : optics[id].name, () =>
    catalog(attach),
  );
  popup.insertAdjacentHTML(
    "beforeend",
    `<p>${isInstrument(id) ? instruments[id] : id + " · " + optics[id].mount}<br>Choose an assembly for <b>${target} mm</b>.</p>`,
  );
  if (id === "Generic")
    popup.insertAdjacentHTML(
      "beforeend",
      '<div class="control"><label for="newFocal">Focal length</label>' +
        number("newFocal", "Focal length", 100) +
        "</div><small>Positive converges, negative diverges.</small>",
    );
  const choices = (
    id === "Slide" || id === "Reference 1"
      ? ["direct" as Base]
      : attach
        ? [current().base]
        : baseList
  ).map((b) =>
    isInstrument(id)
      ? instrument(id, b, target)
      : standardAssembly(b, id, target),
  );
  if (!attach && optic && optics[optic].type === "Mirror" && !interferometer())
    choices.push(standardAssembly("BA1/M", optic, target, { stageMm: 0 }));
  if (attach && current().post) {
    const { post, postHolder } = current();
    const keep = { ...choices[0], post, postHolder };
    if (
      choices[0].post !== keep.post ||
      choices[0].postHolder !== keep.postHolder
    )
      choices.unshift(keep);
  }
  choices.sort((a, b) => Number(travel(b).fits) - Number(travel(a).fits));
  rows(
    choices.map((a) => {
      const { min, max, fits } = travel(a);
      const existing =
        attach &&
        current().post === a.post &&
        current().postHolder === a.postHolder;
      return {
        name: foldMirror(a)
          ? "Mirror pair on PT1"
          : a.stageMm !== undefined
            ? "Micrometer stage · PT1"
            : id === "Slide"
              ? "NanoMax XYZ stage"
              : existing
                ? "Keep current support"
                : bases[a.base].name,
        detail:
          id === "Slide"
            ? xyzStage.id + " · Upright slide adapter"
            : partList(a)
                .slice(a.optic ? 2 : 1)
                .map((p) => p.id)
                .join(" · "),
        image: thumbnail({ ...a, heightMm: travel(a).height }),
        note: fits
          ? `Matches · ${min}–${max} mm`
          : `Out of range · ${min}–${max} mm`,
        action: fits
          ? () => {
              if (id === "Generic") {
                if (!validFocal(input("newFocal"))) return;
                a.focalLengthMm = input("newFocal").valueAsNumber;
              }
              if (attach) {
                const { xMm, yMm, rotationRad, baseRotationRad } = current();
                const next = { ...a, xMm, yMm, rotationRad, baseRotationRad };
                edit(alignToBeam(next) ? lensAlignment(others())(next) : next);
                view.frame();
              } else place(a);
            }
          : undefined,
      };
    }),
  );
  popup.insertAdjacentHTML(
    "beforeend",
    '<button id="changeBeam" class="link">Change default beam height</button>',
  );
  button("changeBeam").onclick = () => beamHeight(id, attach);
}
function beamHeight(id?: Optic | Instrument, attach = false) {
  cancelPlacement();
  menu("Beam height for new optics");
  popup.insertAdjacentHTML(
    "beforeend",
    `<p id="heightHelp">Existing optics keep their height. To adjust one, select it and choose <b>Match beam height</b>.</p>
 <form><label class="number"><input aria-label="Beam height for new optics" aria-describedby="heightHelp" id="target" required type="number" step="0.1" min="1" max="300" value="${project.beamHeightMm}">mm</label><button class="primary">Set default</button></form>`,
  );
  popup.querySelector("form")!.onsubmit = (e) => {
    e.preventDefault();
    const beamHeightMm = input("target").valueAsNumber;
    commit({ ...project, beamHeightMm });
    if (id) assemblies(id, attach);
  };
  input("target").select();
}
function partList(a: Assembly) {
  const parts = [];
  if (
    a.role === "Sample" ||
    a.role === "Screen" ||
    a.role === "Recombiner" ||
    a.role?.startsWith("Detector") ||
    a.role === "Beam splitter"
  )
    parts.push({
      name: title(a),
      id:
        a.role === "Screen"
          ? "25.4 mm screen"
          : a.role === "Sample"
            ? "Single reflector"
            : a.role.startsWith("Detector")
              ? "Balanced pair · Ø4 mm"
              : "50/50 cube",
      key: "head",
    });
  if (a.optic) {
    const o = optics[a.optic];
    parts.push(
      {
        name: isMicroscopy(a) ? o.name : o.type,
        id:
          a.optic === "Source"
            ? lightFor(a).wavelengthNm + " nm"
            : a.optic === "Generic"
              ? "Generic · " + focalLength(a) + " mm"
              : isMicroscopy(a) && !isObjective(a.optic)
                ? description(a)
                : a.optic,
        key: "optic",
      },
      {
        name:
          a.optic === "Slide"
            ? "XYZ stage"
            : isMicroscopy(a)
              ? "Mount"
              : o.type + " mount",
        id: foldMirror(a) ? "KM100 · Offset plate" : o.mount,
        key: "mount",
      },
    );
  }
  if (a.post)
    parts.push(
      { name: "Post", id: "TR" + a.post + "/M", key: "post" },
      {
        name: "Post holder",
        id: "PH" + a.postHolder + "/M",
        key: "postHolder",
      },
    );
  const onStage = a.stageMm !== undefined;
  if (onStage)
    parts.push({
      name: foldMirror(a) ? "Shared stage" : "Micrometer stage",
      id: `${micrometer.id} · ${2 * micrometer.limitMm} mm travel`,
      key: "stage",
    });
  if (a.base !== "direct" || a.optic === "Slide")
    parts.push(
      ...(a.optic === "Slide"
        ? []
        : [{ name: "Base", id: a.base, key: "base" }]),
      {
        name: a.optic === "Slide" ? "Flat washers × 4" : "Flat washers × 2",
        id: onStage ? "1/4 in" : "M6 · ISO 7089",
        key: "washers",
      },
      {
        name: a.optic === "Slide" ? "Socket screws × 4" : "Socket screws × 2",
        id: onStage ? "1/4-20 × 3/4 in" : "M6 × 20 mm",
        key: "screws",
      },
    );
  return parts;
}
function replacements(key: string) {
  const a = current();
  if (key === "mount" && a.optic === "Slide") {
    close();
    input("focusUm").select();
    return;
  }
  if (key === "head") {
    menu(title(a));
    popup.insertAdjacentHTML(
      "beforeend",
      `<p>${a.role === "Screen" ? "Use Measure → Interferogram to inspect the screen. Scroll to zoom in on fringes." : a.role === "Sample" ? "A single reflecting surface moves along the sample arm. Depth is measured in air." : a.role?.startsWith("Detector") ? "The two matched heads feed a single balanced photodetector. The receiver subtracts the − channel from the + channel." : "A 50/50 cube splits or recombines beams. Rotate it 90° to change the reflected direction."}</p>`,
    );
    return;
  }
  if (key === "stage") {
    close();
    input("travel").select();
    return;
  }
  if (a.optic === "Source" && key === "optic") {
    close();
    input("wavelengthNm").select();
    return;
  }
  const part = partList(a).find((p) => p.key === key)!;
  menu("Replace " + part.name.toLowerCase());
  view.highlight(key);
  if (foldMirror(a) && key === "mount") {
    popup.querySelector("h2")!.textContent = part.name;
    popup.insertAdjacentHTML(
      "beforeend",
      `<p>Each KM100 sits on an offset plate that centers its mirror face over the post. Both posts ride on one ${adapter.width} × ${adapter.depth} × ${adapter.height} mm adapter with four 1/4-20 screws and flat washers.</p>`,
    );
    return;
  }
  if (a.stageMm !== undefined && (key === "base" || key === "mount")) {
    popup.querySelector("h2")!.textContent = part.name;
    popup.insertAdjacentHTML(
      "beforeend",
      `<p>The ${a.base} base holds the post across the ${micrometer.id} carriage. Two recessed M6 screws secure the stage to the table.</p><p>Adjust the micrometer to move the mirror.</p>`,
    );
    return;
  }
  if (key === "washers" || key === "screws") {
    popup.querySelector("h2")!.textContent = part.name;
    popup.insertAdjacentHTML(
      "beforeend",
      `<p>${part.id}<br>${
        key === "washers"
          ? `Ø${washer.innerMm} mm bore · Ø${washer.outerMm} mm outside · ${washer.thicknessMm} mm thick`
          : a.stageMm !== undefined
            ? "Check thread engagement in the PT1 carriage."
            : "Check the available thread depth on your table."
      }</p><p>Each slot takes one screw and one flat washer under its head. Included with this assembly.</p>`,
    );
    return;
  }
  const variants: Assembly[] = [];
  if (key === "optic")
    for (const optic of opticList) {
      if (optics[optic].mount === optics[a.optic!].mount)
        variants.push({
          ...a,
          optic,
          bandNm: optic === a.optic ? a.bandNm : undefined,
        });
    }
  if (key === "post" || key === "postHolder") {
    for (const length of [...(key === "post" ? posts : holders)].sort(
      (x, y) => x - y,
    ))
      variants.push({ ...a, [key]: length });
  }
  if (key === "base")
    for (const base of baseList)
      if (base !== "direct") variants.push({ ...a, base });
  if (key === "mount") {
    popup.querySelector("h2")!.textContent = part.name;
    popup.insertAdjacentHTML(
      "beforeend",
      `<p>${part.id} is the only compatible mount in this catalog. Choose a different support for this optic.</p>`,
    );
    for (const base of baseList)
      variants.push({
        ...a,
        ...standardAssembly(base, a.optic, a.heightMm),
        xMm: a.xMm,
        yMm: a.yMm,
        rotationRad: a.rotationRad,
      });
  }
  rows(
    variants.map((b) => {
      const info = partList(b).find((p) => p.key === key)!;
      const range = travel(b);
      const same =
        key === "mount"
          ? b.base === a.base &&
            b.post === a.post &&
            b.postHolder === a.postHolder
          : info.id === part.id;
      const conflict = placementProblem(b);
      const describe =
        key === "optic"
          ? band(b)
            ? title(b)
            : optics[b.optic!].description
          : key === "base"
            ? bases[b.base].name
            : key === "mount"
              ? `TR${b.post}/M · PH${b.postHolder}/M`
              : `${b[key as "post" | "postHolder"]} mm · ${range.min}–${range.max} mm height`;
      return {
        name: key === "mount" ? bases[b.base].name : info.id,
        image: thumbnail(b, key === "mount" ? "" : key),
        detail: describe,
        active: same,
        note: same
          ? "Current"
          : conflict
            ? "No space here"
            : !a.post
              ? ""
              : range.fits
                ? "Keeps height"
                : `Moves to ${range.height} mm`,
        action:
          same || conflict
            ? undefined
            : () => {
                if (!a.post || range.fits) {
                  edit(b);
                  return;
                }
                menu("Change height?", () => replacements(key));
                popup.insertAdjacentHTML(
                  "beforeend",
                  `<p>This assembly reaches ${range.min}–${range.max} mm. The height would change from ${b.heightMm} to ${range.height} mm.</p><button class="primary confirm">Use ${range.height} mm</button>`,
                );
                popup.querySelector<HTMLButtonElement>(".confirm")!.onclick =
                  () => edit({ ...b, heightMm: range.height });
              },
      };
    }),
  );
}

function place(a: Assembly) {
  close();
  notice();
  placementPointer = undefined;
  alignLens = alignToBeam(a) ? lensAlignment(project.assemblies) : undefined;
  placing = alignLens?.(a) ?? a;
  byId("detector").hidden = true;
  byId("microscope").hidden = true;
  view.sync(
    [...project.assemblies, ...placement(placing)],
    project.assemblies.length,
  );
  view.frame("Top", true);
  panel.innerHTML = `<h2>Place ${title(a).toLowerCase()}</h2><p>Click to place on the grid. Hold <kbd>Shift</kbd> to place between holes.</p><button id="turn">${icon("rotate")} Rotate assembly (R)</button><button class="link" id="cancel">Cancel placement</button>`;
  button("turn").onclick = () => rotateAssembly(1);
  if (alignLens)
    panel
      .querySelector("p")!
      .append(
        " The optic aligns to the nearest beam. Rotate manually to override.",
      );
  panel
    .querySelector("p")!
    .insertAdjacentHTML("afterend", '<p id="coordinates"></p>');
  button("cancel").onclick = cancelPlacement;
  canvas.classList.add("placing");
  canvas.focus();
}
function cancelPlacement() {
  if (!placing) return;
  canvas.style.cursor = "";
  placing = undefined;
  canvas.classList.remove("placing");
  refresh();
  view.frame();
}
function position(e: PointerEvent, confirm = false, fine = e.shiftKey) {
  const point = view.point(e);
  if (!placing || !point) return;
  placementPointer = e;
  const mode = fine ? "fine" : "grid";
  placing = snap(placing, point.x, point.y, mode);
  if (alignLens) placing = snap(alignLens(placing), point.x, point.y, mode);
  const blocked = overlaps(placing, project.assemblies);
  byId("coordinates").textContent =
    coordinates(placing) + (blocked ? " · Bases overlap" : "");
  view.update(placing);
  canvas.style.cursor = blocked ? "not-allowed" : "crosshair";
  if (!confirm) return;
  if (blocked) {
    notice("Bases overlap. Choose an open position.");
    return;
  }
  const next = placing;
  placing = undefined;
  canvas.classList.remove("placing");
  canvas.style.cursor = "";
  addPlacement(next);
}
function addPlacement(next: Assembly) {
  selected = project.assemblies.length;
  commit({
    ...project,
    assemblies: [...project.assemblies, ...placement(next)],
  });
  view.frame(
    "3D",
    project.assemblies.some((b) => b.optic === "Source") ||
      measurement() !== "Off",
  );
}

function coordinates(a: Assembly) {
  return `X ${a.xMm} mm · Y ${a.yMm} mm`;
}
function number(id: string, label: string, value: number, unit = "mm") {
  return `<label class="number">${label.length === 1 ? "<b>" + label + "</b>" : ""}<input id="${id}" type="number" aria-label="${label}" value="${value}" step="${id === "x" || id === "y" ? fineStepMm : 0.1}">${unit}</label>`;
}
function validFocal(field: HTMLInputElement) {
  if (field.valueAsNumber && Number.isFinite(field.valueAsNumber)) return true;
  notice("Enter a nonzero focal length in mm.");
  field.select();
  return false;
}
const knobTip =
  '<small class="adjustTip">Select a knob and drag its arrows. Hold <kbd>Shift</kbd> for fine adjustment.</small>';
function knobButton(key: Knob) {
  return `<button data-knob="${key}" title="Show circular arrows on the knob">${icon("rotate")}${knobs[key].label}</button>`;
}
function slider(
  id: string,
  label: string,
  value: number,
  min: number,
  max: number,
  unit: string,
) {
  const caption = isKnob(id)
    ? knobButton(id)
    : `<label for="${id}">${label}</label>`;
  return `<div class="control">${caption}${number(id, label, value, unit)}</div><input aria-label="Slide ${label.toLowerCase()}" id="${id}Range" type="range" min="${min}" max="${max}" step="0.1" value="${value}">`;
}
function fill(slider: HTMLInputElement) {
  slider.style.setProperty(
    "--fill",
    (100 * (+slider.value - Number(slider.min))) /
      (Number(slider.max) - Number(slider.min)) +
      "%",
  );
}
let advanced = false;
function sourceControls(a: Assembly) {
  const light = lightFor(a);
  const swept = light.sweepNm > 0;
  const change = (patch: Partial<Light>) => {
    advanced = (byId("moreLight") as HTMLDetailsElement).open;
    edit({ ...a, light: { ...light, ...patch } });
  };
  const limits = lightLimits(swept);
  const fields: [keyof typeof limits, string, string][] = [
    ["wavelengthNm", swept ? "Center wavelength" : "Wavelength", "nm"],
    ["powerMw", "Power", "mW"],
    ["diameterMm", "Beam diameter", "mm"],
    ["divergenceMrad", "Beam half-angle", "mrad"],
    ["elevationDeg", "Elevation", "°"],
    ["bandwidthNm", swept ? "Instantaneous FWHM" : "Bandwidth (FWHM)", "nm"],
    ["polarizationDeg", "Linear polarization", "°"],
  ];
  if (swept) {
    fields.splice(
      1,
      0,
      ["sweepNm", "Sweep span", "nm"],
      ["sweepRateKhz", "Sweep rate", "kHz"],
    );
    fields.push(["dutyPercent", "Active sweep", "%"]);
  }
  const visible = swept ? 6 : 4;
  const controls = fields.map(
    ([id, label, unit]) =>
      `<div class="control"><label for="${id}">${label}</label>${number(id, label, light[id], unit)}</div>`,
  );
  const presets = swept
    ? [850, 1060, 1310, 1550]
    : !byId("microscope").hidden
      ? labelOptions()
      : [405, 488, 532, 632.8, 1064];
  panel.querySelector(".heading")!.insertAdjacentHTML(
    "afterend",
    `
    <div class="source">
      <div class="control"><label><input id="enabled" type="checkbox" ${light.enabled ? "checked" : ""}> Source on</label>
      <div class="segment"><button id="gaussian" aria-pressed="${light.gaussian}">Gaussian</button><button id="uniform" aria-pressed="${!light.gaussian}">Uniform</button></div></div>
      ${controls[0]}
      <div class="presets">${presets.map((n) => `<button data-nm="${n}" aria-pressed="${n === light.wavelengthNm}" title="${n} nm"><i style="background:rgb(${spectrum(n).rgb})"></i>${n}</button>`).join("")}</div>
      ${byId("microscope").hidden ? "" : '<button id="matchFilters" class="link">Match source, filters and label</button>'}
      ${spectrum(light.wavelengthNm).falseColor ? "<small>Outside visible range · false color</small>" : ""}
      ${controls.slice(1, visible).join("")}
      <details id="moreLight" ${advanced ? "open" : ""}><summary>${swept ? "Sweep, direction and spectrum" : "Direction and spectrum"}</summary>
      ${controls.slice(visible).join("")}
      ${
        swept
          ? `<label class="control">Sweep law<select id="law"><option value="k">Linear in k</option><option value="lambda">Linear in λ</option></select></label>
      <label class="control">Direction<select id="sweepDirection"><option value="forward">Long to short λ</option><option value="reverse">Short to long λ</option></select></label>
      <label class="control">Samples per sweep<select id="samples">${sweepSamples.map((n) => `<option>${n}</option>`).join("")}</select></label>`
          : ""
      }
      <p>Mount rotation sets azimuth from +X. A negative half-angle converges. ${swept ? "Instantaneous linewidth sets coherence. Active sweep is the fraction of each period used for acquisition." : "Zero bandwidth gives full coherence. Select the screen to add an analyzer."}</p></details>
      ${interferometer() ? "" : '<small id="beamStatus"></small>'}
      <button id="defaults" class="link">Reset source</button>
    </div>`,
  );
  if (byId("matchFilters")) button("matchFilters").onclick = filterMenu;
  if (swept) {
    const law = byId("law") as HTMLSelectElement;
    const direction = byId("sweepDirection") as HTMLSelectElement;
    const samples = byId("samples") as HTMLSelectElement;
    law.value = light.linearK ? "k" : "lambda";
    law.onchange = () => change({ linearK: law.value === "k" });
    direction.value = light.reverse ? "reverse" : "forward";
    direction.onchange = () =>
      change({ reverse: direction.value === "reverse" });
    samples.value = String(light.samplesPerSweep);
    samples.onchange = () => change({ samplesPerSweep: +samples.value });
  }
  input("enabled").onchange = () =>
    change({ enabled: input("enabled").checked });
  button("defaults").onclick = () => change(swept ? sweptSource : defaults);
  button("gaussian").onclick = () => change({ gaussian: true });
  button("uniform").onclick = () => change({ gaussian: false });
  panel
    .querySelectorAll<HTMLButtonElement>("[data-nm]")
    .forEach(
      (b) => (b.onclick = () => change({ wavelengthNm: Number(b.dataset.nm) })),
    );
  for (const [id, , unit] of fields) {
    const [min, max] = limits[id];
    const field = input(id);
    field.min = String(min);
    field.max = String(max);
    field.step = id === "bandwidthNm" ? "0.0001" : "0.1";
    field.title = `${min} to ${max} ${unit}`;
    field.onchange = () => {
      const value = field.valueAsNumber;
      if (!Number.isFinite(value) || value < min || value > max) {
        field.value = String(light[id]);
        notice("Enter " + field.title + ".");
      } else change({ [id]: value });
    };
    field.onkeydown = (e) => {
      if (e.key === "Enter") field.blur();
    };
  }
}
function sampleControls(a: Assembly) {
  panel.querySelector(".heading")!.insertAdjacentHTML(
    "afterend",
    `
    <p>Move the reflector along the sample arm. The A-scan measures depth from equal optical paths.</p>
    ${slider("depth", "Sample depth", Math.round(a.depthMm! * 1000), 0, 2000, "µm")}
    ${slider("reflection", "Reflectivity", round(a.reflectivity! * 100), 0, 100, "%")}
  `,
  );
  bindSlider("depth", (v) => ({ ...a, depthMm: v / 1000 }), "1");
  bindSlider("reflection", (v) => ({ ...a, reflectivity: v / 100 }));
}
function bindSlider(
  id: string,
  change: (n: number) => Assembly,
  step = "0.1",
  travelUm?: number,
) {
  const field = input(id),
    range = input(id + "Range");
  field.min = travelUm ? String(-travelUm) : range.min;
  field.max = travelUm ? String(travelUm) : range.max;
  field.step = range.step = step;
  const next = () => change(+range.value);
  fill(range);
  range.oninput = () => {
    field.value = range.value;
    fill(range);
    view.update(next());
  };
  range.onchange = () => edit(next());
  field.onchange = () => {
    if (!field.validity.valid || !field.value) {
      notice("Enter a value between " + field.min + " and " + field.max + ".");
      inspect();
      return;
    }
    edit(change(field.valueAsNumber));
  };
  field.onkeydown = (e) => {
    if (e.key === "Enter") field.blur();
  };
}
const labelOptions = () => Object.keys(labels).map(Number) as Label[];
const labelText = (nm: Label) => nm + " → " + labels[nm].emissionNm + " nm";
function filterMenu() {
  menu("Source and filters");
  const items = project.assemblies;
  const slide = items.find((a) => a.optic === "Slide");
  if (slide && items.some((a) => a.optic === "Source" && !a.light?.sweepNm)) {
    popup.insertAdjacentHTML(
      "beforeend",
      "<p>Choose an excitation → emission pair to match the source, label and installed filters.</p>",
    );
    rows(
      labelOptions().map((nm) => ({
        name: labelText(nm),
        detail: nm === 488 ? "Green · MDF-GFP2 bands" : "Generic filter set",
        image: `<i class="swatch" style="background:rgb(${spectrum(labels[nm].emissionNm).rgb})"></i>`,
        action: () => commit({ ...project, assemblies: matchLabel(items, nm) }),
      })),
    );
  }
  popup.insertAdjacentHTML("beforeend", "<h3>Installed filters</h3>");
  rows(
    items.filter(band).map((a) => ({
      name: title(a),
      detail: description(a),
      action: () => inspectPart(items.indexOf(a)),
    })),
  );
  popup.insertAdjacentHTML(
    "beforeend",
    '<button class="link" id="moreFilters">Add a filter or splitter</button>',
  );
  button("moreFilters").onclick = () => catalogSearch("filter");
}
function filterControls(a: Assembly) {
  const limits = band(a)!;
  const fields =
    a.optic === "Dichroic"
      ? ["Reflect up to", "Transmit from"]
      : a.optic === "Channel"
        ? ["Transmit up to", "Reflect from"]
        : ["Lower edge", "Upper edge"];
  panel
    .querySelector(".prescription")!
    .insertAdjacentHTML(
      "afterend",
      fields
        .map(
          (name, i) =>
            `<div class="control"><label for="edge${i}">${name}</label>${number("edge" + i, name, limits[i], "nm")}</div>`,
        )
        .join("") +
        '<button class="link" id="filterSet">Source and filters</button>',
    );
  button("filterSet").onclick = filterMenu;
  for (const id of ["edge0", "edge1"]) {
    const field = input(id);
    field.onchange = () => {
      const low = input("edge0").valueAsNumber,
        high = input("edge1").valueAsNumber;
      if (!(low >= 350 && low < high && high <= 2000)) {
        notice("Enter two increasing wavelengths from 350 to 2000 nm.");
        inspect();
      } else edit({ ...a, bandNm: [low, high] });
    };
    field.onkeydown = (e) => {
      if (e.key === "Enter") field.blur();
    };
  }
}
button("filters").onclick = filterMenu;
byId("meterList").onclick = byId("microDetail").onclick = (e) => {
  const row = (e.target as Element).closest<HTMLElement>("[data-sensor]");
  if (row && !placing) inspectPart(Number(row.dataset.sensor));
};
button("addChannel").onclick = () => {
  const items = project.assemblies;
  const next = secondChannel(items);
  menu("Add second channel");
  if (!next) {
    popup.insertAdjacentHTML(
      "beforeend",
      "<p>Place an emission filter before the tube lens and leave 200 mm clear to one side. You can also add a channel splitter and detector manually.</p>",
    );
    return;
  }
  popup.insertAdjacentHTML(
    "beforeend",
    `<p>viota will move the emission filter behind its lens and put a channel splitter in its place.</p>
  <p>The new detector uses a 100 mm lens, a 660–710 nm filter and a 20 µm pinhole. This selects the root sample and turns on simulated chlorophyll.</p>
  <button class="primary" id="confirmChannel">Add 680 nm channel</button>`,
  );
  button("confirmChannel").onclick = () => {
    selected = next.findIndex((a) => a.optic === "Slide");
    commit({ ...project, assemblies: next });
    view.frame("3D", true);
  };
};
const xyzAxes = ["focusUm", "stageYUm", "stageZUm"] as const;
function xyzControls(a: Assembly) {
  const kind = a.specimen ?? "root";
  const span = kind === "points" ? 12 : 80;
  const controls = xyzAxes
    .map((key) => {
      const { label, limit } = knobs[key];
      const value = a[key] ?? 0;
      const center = clamp(value, -limit + span, limit - span);
      return slider(
        key,
        label,
        value,
        round(center - span),
        round(center + span),
        "µm",
      );
    })
    .join("");
  panel.querySelector(".prescription")!.insertAdjacentHTML(
    "afterend",
    `<div class="control"><label for="specimen">Sample</label>
      <select id="specimen">${Object.entries(specimens)
        .map(([id, name]) => `<option value="${id}">${name}</option>`)
        .join("")}</select></div>
      ${kind === "points" ? "" : '<div class="control"><label for="scanWidthUm">Scan width</label><select id="scanWidthUm"><option value="200">200 µm</option><option value="100">100 µm</option><option value="50">50 µm</option></select></div>'}
      <div class="control"><label for="labelNm">Fluorescent label</label><select id="labelNm">${labelOptions()
        .map((n) => `<option value="${n}">${labelText(n)}</option>`)
        .join("")}</select></div>
      ${kind === "root" ? `<label class="chlorophyll"><input type="checkbox" id="chlorophyll" ${a.chlorophyll ? "checked" : ""}> Chlorophyll autofluorescence</label><small>Illustrative greened root · 680 nm</small>` : ""}
      ${kind === "beads" ? "<small>Try X = 12 µm to see a ring shrink to a spot.</small>" : ""}
      <h3>XYZ stage · ` +
      xyzStage.id +
      "</h3>" +
      controls +
      `<small>Enter up to ±${xyzStage.limitUm} µm.</small>` +
      knobTip +
      '<button class="link" id="centerXYZ">Center stage</button>',
  );
  const sample = byId("specimen") as HTMLSelectElement;
  sample.value = kind;
  const label = byId("labelNm") as HTMLSelectElement;
  label.value = String(a.labelNm ?? 488);
  label.onchange = () => edit({ ...a, labelNm: Number(label.value) as Label });
  if (kind === "root")
    input("chlorophyll").onchange = () =>
      edit({ ...a, chlorophyll: input("chlorophyll").checked });
  sample.onchange = () =>
    edit({
      ...a,
      specimen: sample.value as Specimen,
      focusUm: 0,
      stageYUm: 0,
      stageZUm: 0,
    });
  const width = byId("scanWidthUm") as HTMLSelectElement | null;
  if (width) {
    width.value = String(scanWidthUm(a));
    width.onchange = () => edit({ ...a, scanWidthUm: +width.value });
  }
  for (const key of xyzAxes)
    bindSlider(
      key,
      (value) => ({ ...a, [key]: value }),
      "0.01",
      xyzStage.limitUm,
    );
  button("centerXYZ").onclick = () =>
    edit({ ...a, stageYUm: 0, focusUm: 0, stageZUm: 0 });
}
function stageReading(mm: number) {
  return String(Number((mm * 1000).toFixed(5)));
}
function setStage(a: Assembly, mm: number) {
  return { ...a, stageMm: clamp(mm, -micrometer.limitMm, micrometer.limitMm) };
}
function stageControls(a: Assembly) {
  const mm = a.stageMm!;
  const light = lightFor(emitter() ?? a);
  const quarter = light.wavelengthNm / 4000;
  const limit = micrometer.limitMm * 1000;
  const division = knobs.stageMm.step * 1000;
  panel.querySelector(".heading")!.insertAdjacentHTML(
    "afterend",
    `
    <div class="stage">
      <div class="control">${knobButton("stageMm")}${number("travel", "Micrometer travel", Number(stageReading(mm)), "µm")}</div>
      <input id="stageRange" aria-label="${foldMirror(a) ? "Move both reference mirrors" : "Move mirror A"}" type="range" min="-${limit}" max="${limit}" step="1" value="${stageReading(mm)}">
      ${knobTip}
      <div class="increments">
        <button data-step="-${division}">−${division} µm</button>
        <button data-step="${-quarter}" title="Retract ${quarter} µm">−λ/4</button>
        <button data-step="${quarter}" title="Advance ${quarter} µm">+λ/4</button>
        <button data-step="${division}">+${division} µm</button>
      </div>
      <div class="detector-actions"><small>λ/4 = ${quarter} µm</small><button class="link" id="centerStage">Center stage</button></div>
      ${foldMirror(a) ? "<small>Both mirrors move together. The reference path changes by twice the travel.</small>" : ""}
    </div>`,
  );
  const field = input("travel"),
    range = input("stageRange");
  field.step = "0.001";
  field.min = range.min;
  field.max = range.max;
  fill(range);
  range.oninput = () => {
    fill(range);
    field.value = range.value;
    view.update(setStage(a, +range.value / 1000));
  };
  range.onchange = () => edit(setStage(a, +range.value / 1000));
  field.onchange = () => {
    if (
      !Number.isFinite(field.valueAsNumber) ||
      Math.abs(field.valueAsNumber) > limit
    ) {
      field.value = stageReading(mm);
      notice(`Travel is limited to ±${limit} µm.`);
    } else edit(setStage(a, field.valueAsNumber / 1000));
  };
  field.onkeydown = (e) => {
    if (e.key === "Enter") field.blur();
  };
  panel.querySelectorAll<HTMLButtonElement>("[data-step]").forEach((b) => {
    const target = mm + Number(b.dataset.step) / 1000;
    b.disabled = Math.abs(target) > micrometer.limitMm + 1e-10;
    b.onclick = () => edit(setStage(a, target));
  });
  button("centerStage").onclick = () => edit(setStage(a, 0));
}
function inspect() {
  const a = current();
  if (!a) {
    panel.innerHTML =
      '<h2>Empty table</h2><p>Choose parts from the catalog or select a measurement for step-by-step suggestions.</p><button id="empty" class="primary">Add to table</button><button id="emptyMeasure" class="link">Choose measurement</button>';
    button("emptyMeasure").onclick = measureMenu;
    button("empty").onclick = () => catalog();
    return;
  }
  const parts = partList(a),
    range = travel(a);
  const mirror = a.optic && optics[a.optic].type === "Mirror";
  const adjustable = (a.optic || a.role) && a.heightMm !== project.beamHeightMm;
  const aligned = snap(rotate(a, gridCorrection(a)), a.xMm, a.yMm);
  const offGrid =
    aligned.baseRotationRad !== a.baseRotationRad ||
    aligned.xMm !== a.xMm ||
    aligned.yMm !== a.yMm;
  panel.innerHTML = `<div class="section"><div class="heading">
 <button id="list" title="Assemblies on table">${icon("cube")}<h2>${title(a)}</h2>${project.assemblies.length > 1 ? icon("down") : ""}</button>
 <button id="copy" aria-label="Duplicate" title="Duplicate" ${(a.role && interferometer()) || uniquePart(a) ? "hidden" : ""}>${icon("copy")}</button><button id="delete" aria-label="Delete" title="${foldMirror(a) ? "Delete mirror pair" : "Delete"}" ${a.role && interferometer() ? "hidden" : ""}>${icon("bin")}</button>
 </div>
 ${mirror ? `<details class="tilt" ${a.role ? "open" : ""}><summary>Mirror alignment</summary><div id="knobs"></div>${a.stageMm === undefined ? knobTip : ""}<button id="level" class="link">Reset tilt</button></details>` : ""}
 <h3>${foldMirror(a) ? "Stage position" : "Placement"}</h3>
 <div class="pair">${number("x", "X", a.xMm)}${number("y", "Y", a.yMm)}</div>
 <small class="adjustTip"><kbd>Shift</kbd> + drag at 0.1× · <kbd>Shift</kbd> + arrow for 1&nbsp;µm</small>
 ${offGrid ? '<div class="warn">Off grid <button id="gridTurn" class="link">Align to grid</button></div>' : ""}
 ${a.post ? slider("height", a.optic || a.role ? "Center height" : "Post height", a.heightMm, range.min, range.max, "mm") : ""}
 ${adjustable ? '<button id="align" class="link">Match beam height (' + project.beamHeightMm + " mm)</button>" : ""}
 <div class="turns"><span>Rotate assembly</span><output id="baseAngle" aria-label="Base rotation">${degrees(a.baseRotationRad ?? 0)}°</output><button id="turn" aria-label="Rotate assembly counterclockwise" title="Turn 90° (R)">${icon("rotate")} 90°</button><button id="turnBack" aria-label="Rotate assembly clockwise" title="Turn −90° (Shift+R)">${icon("rotate")} 90°</button></div>
  ${a.post ? slider("rotation", a.optic || a.role ? "Mount rotation" : "Post rotation", degrees(a.rotationRad), -180, 180, "°") + '<small class="adjustTip">Hold <kbd>Shift</kbd> and drag for fine adjustment.</small>' : ""}
 </div><div class="parts"><h3>Parts <small>${parts.length}</small></h3>${parts
   .map((p) => {
     const info =
       ["washers", "screws", "mount", "stage", "head"].includes(p.key) ||
       (p.key === "base" && a.stageMm !== undefined);
     const owner =
       p.key === "stage" && foldMirror(a)
         ? project.assemblies.find((b) => b.role === "Reference 1")!
         : a;
     return `<button class="row" data-part="${p.key}" title="${info ? p.name + " details" : "Replace " + p.name.toLowerCase()}">${thumbnail(owner, p.key === "head" ? "mount" : p.key)}<span>${p.name}<small>${p.id}</small></span>${icon(info ? "next" : "swap")}</button>`;
   })
   .join("")}</div>`;
  button("turn").onclick = () => rotateAssembly(1);
  button("turnBack").onclick = () => rotateAssembly(-1);
  if (offGrid) button("gridTurn").onclick = () => edit(aligned);
  if (a.stageMm !== undefined) stageControls(a);
  if (a.post) {
    const rotation = input("rotation"),
      range = input("rotationRange");
    rotation.step = range.step = "0.01";
    range.onpointerdown = (e) => {
      if (e.button !== 0) return;
      const box = range.getBoundingClientRect();
      const scale = 360 / (box.width - 16);
      let x = e.clientX,
        angle = +rotation.value;
      const thumb = box.left + 8 + (angle + 180) / scale;
      if (!e.shiftKey && Math.abs(x - thumb) > 8) return;
      e.preventDefault();
      drag(e, a, (p) => {
        angle = clamp(
          angle + (p.clientX - x) * scale * sensitivity(p),
          -180,
          180,
        );
        x = p.clientX;
        return {
          ...a,
          rotationRad: (Number(angle.toFixed(2)) * Math.PI) / 180,
        };
      });
    };
    for (const step of [45, -45]) {
      const b = document.createElement("button");
      b.className = "mount-turn";
      b.title =
        step > 0
          ? "Turn mount 45° counterclockwise"
          : "Turn mount 45° clockwise";
      b.innerHTML = icon("rotate") + "45°";
      b.onclick = () => edit(rotate(a, (step * Math.PI) / 180, true));
      rotation.parentElement!.before(b);
    }
  }
  button("list").onclick = () => {
    menu("On the table");
    rows(
      project.assemblies.map((b, i) => ({
        name: title(b),
        image: thumbnail(b),
        detail: `X ${b.xMm} · Y ${b.yMm} mm`,
        active: i === selected,
        action: () => {
          close();
          selected = i;
          view.select(i);
          inspect();
          view.frame();
        },
      })),
    );
  };
  button("copy").onclick = () => place(a);
  button("delete").onclick = remove;
  if (!a.optic && !a.role) {
    panel
      .querySelector(".heading")!
      .insertAdjacentHTML(
        "afterend",
        '<button id="attach" class="link">+ Add optic to this assembly</button>',
      );
    button("attach").onclick = () => catalog(true);
  }
  if (a.optic === "Source") sourceControls(a);
  if (isMicroscopy(a)) {
    const controls =
      a.optic === "Pinhole"
        ? slider("pinholeUm", "Pinhole diameter", pinholeUm(a), 1, 100, "µm") +
          (["offsetUm", "verticalUm"] as const)
            .map((key) => {
              const { label, limit } = knobs[key];
              return slider(key, label, a[key] ?? 0, -limit, limit, "µm");
            })
            .join("") +
          knobTip +
          slider("axialUm", "Axial offset", a.axialUm ?? 0, -1000, 1000, "µm") +
          '<button class="link" id="centerPinhole">Zero offsets</button><small>Move the assembly clear of the beam or delete it to see open detection.</small>'
        : "";
    panel
      .querySelector(".heading")!
      .insertAdjacentHTML(
        "afterend",
        '<div class="prescription">' +
          description(a) +
          "</div>" +
          controls +
          '<button class="link" id="aimLens">Align to beam</button>',
      );
    if (a.optic === "Slide") xyzControls(a);
    if (isObjective(a.optic)) {
      const { focalLengthMm, pupilMm, designNm } = objectives[a.optic];
      panel
        .querySelector(".prescription")!
        .insertAdjacentHTML(
          "beforeend",
          `<p>${focalLengthMm} mm focal length · Ø${round(pupilMm)} mm pupil<br>Design range ${designNm.join("–")} nm</p><button class="link" id="replaceObjective">Replace objective · ${a.optic}</button>`,
        );
      button("replaceObjective").onclick = () => replacements("optic");
    }
    if (band(a)) filterControls(a);
    if (a.optic === "Pinhole") {
      button("centerPinhole").onclick = () =>
        edit({ ...a, offsetUm: 0, verticalUm: 0, axialUm: 0 });
      for (const key of ["pinholeUm", "offsetUm", "verticalUm", "axialUm"])
        bindSlider(
          key,
          (value) => ({ ...a, [key]: value }),
          isKnob(key) ? "0.01" : "0.1",
        );
    }
  }
  if (a.role === "Sample") sampleControls(a);
  if (a.role === "Screen") {
    panel
      .querySelector(".heading")!
      .insertAdjacentHTML(
        "afterend",
        `<div class="control"><label><input id="analyzer" type="checkbox" ${a.analyzerDeg !== undefined ? "checked" : ""}> Linear analyzer</label>${number("analyzerDeg", "Analyzer angle", a.analyzerDeg ?? 0, "°")}</div>`,
      );
    input("analyzerDeg").disabled = a.analyzerDeg === undefined;
    input("analyzer").onchange = () =>
      edit({ ...a, analyzerDeg: input("analyzer").checked ? 0 : undefined });
    input("analyzerDeg").onchange = () =>
      edit({
        ...a,
        analyzerDeg: clamp(+input("analyzerDeg").value, -180, 180),
      });
    input("analyzerDeg").onkeydown = (e) => {
      if (e.key === "Enter") input("analyzerDeg").blur();
    };
  }
  if (a.optic && optics[a.optic].type === "Lens") {
    const generic = a.optic === "Generic";
    const info = generic
      ? '<div class="control"><label for="focalLengthMm">Focal length</label>' +
        number("focalLengthMm", "Focal length", focalLength(a)) +
        "</div>Ideal thin lens · Negative values diverge."
      : "N-BK7 · " +
        optics[a.optic].description +
        "<br>" +
        (isPlano(a)
          ? "Thorlabs catalog dimensions"
          : "Profile from Thorlabs Zemax data");
    panel
      .querySelector(".heading")!
      .insertAdjacentHTML(
        "afterend",
        `<div class="prescription">${info}</div><button class="link" id="aimLens">Align lens to beam</button>${isPlano(a) ? '<button id="flipLens" class="link">Flip lens</button>' : ""}`,
      );
    if (generic) {
      const field = input("focalLengthMm");
      field.onchange = () => {
        if (validFocal(field))
          edit({ ...a, focalLengthMm: field.valueAsNumber });
        else field.value = String(focalLength(a));
      };
      field.onkeydown = (e) => {
        if (e.key === "Enter") field.blur();
      };
    }
    if (isPlano(a))
      button("flipLens").onclick = () => edit(rotate(a, Math.PI, true));
  }
  if (button("aimLens")) {
    button("aimLens").onclick = () => {
      const next = lensAlignment(others())(a);
      if (Math.abs(next.rotationRad - a.rotationRad) < 1e-8)
        notice("No change. Place the optic center on a beam to align it.");
      else edit(next);
    };
  }
  if (mirror) {
    for (const key of ["pitchRad", "yawRad"] as const) {
      const { label } = knobs[key];
      byId("knobs").insertAdjacentHTML(
        "beforeend",
        `<div><button aria-label="Drag ${label.toLowerCase()} knob" data-knob="${key}" title="Drag or click to show circular arrows" class="dial" id="dial-${key}" type="button"></button><label>${label}<br><input type="number" id="${key}" min="-10" max="10" step=".001" value="${((a[key] ?? 0) * 1000).toFixed(3)}"> mrad</label></div>`,
      );
      const dial = button("dial-" + key);
      dial.style.transform = "rotate(" + -knobAngle(key, a[key] ?? 0) + "rad)";
      dial.onpointerdown = (e) => {
        if (e.button !== 0 || cancelDrag) return;
        view.showKnob(key);
        knobDrag(e, a, key);
      };
      input(key).onchange = () =>
        edit({ ...a, [key]: clamp(+input(key).value, -10, 10) / 1000 });
      input(key).onkeydown = (e) => {
        if (e.key === "Enter") input(key).blur();
      };
    }
    button("level").onclick = () => edit({ ...a, pitchRad: 0, yawRad: 0 });
  }
  panel.querySelectorAll<HTMLButtonElement>("[data-knob]").forEach((b) => {
    b.onclick = () => view.showKnob(b.dataset.knob as Knob);
  });
  view.markKnob();
  panel.querySelectorAll<HTMLButtonElement>("[data-part]").forEach((b) => {
    b.onclick = () => replacements(b.dataset.part!);
    b.onmouseenter = () => view.highlight(b.dataset.part!);
    b.onmouseleave = () => {
      if (popup.hidden) view.highlight("");
    };
  });
  for (const id of ["x", "y", "height", "rotation"]) {
    const field = input(id);
    if (!field) continue;
    const control = input(id + "Range");
    const change = (value: number) => {
      if (id === "height") {
        setHeight(value);
        return;
      }
      if (id === "rotation") {
        edit({ ...a, rotationRad: (clamp(value, -180, 180) * Math.PI) / 180 });
        return;
      }
      const next = snap(
        a,
        id === "x" ? value : a.xMm,
        id === "y" ? value : a.yMm,
        "fine",
      );
      edit(next);
      if (next[id === "x" ? "xMm" : "yMm"] !== Number(value.toFixed(3)))
        notice("Position limited by the table edge.");
    };
    field.onchange = () => {
      if (Number.isFinite(field.valueAsNumber))
        change(
          id === "rotation"
            ? Number(field.valueAsNumber.toFixed(2))
            : id === "height"
              ? round(field.valueAsNumber)
              : field.valueAsNumber,
        );
      else inspect();
    };
    field.onkeydown = (e) => {
      if (e.key === "Enter") field.blur();
    };
    if (control) {
      fill(control);
      control.oninput = () => {
        field.value = control.value;
        fill(control);
        view.update(
          id === "height"
            ? { ...a, heightMm: +control.value }
            : { ...a, rotationRad: (+control.value * Math.PI) / 180 },
        );
      };
      control.onchange = () => change(+control.value);
    }
  }
  if (adjustable)
    button("align").onclick = () => setHeight(project.beamHeightMm);
}
function setHeight(n: number) {
  const a = current(),
    b = { ...a, heightMm: n },
    r = travel(b);
  if (r.fits) {
    edit(b);
    return;
  }
  if (a.optic === "Slide") {
    notice("The slide adapter supports center heights from 85 to 125 mm.");
    return;
  }
  inspect();
  view.update(a);
  menu("Height out of range");
  popup.insertAdjacentHTML(
    "beforeend",
    `<p>This post reaches ${r.min}–${r.max} mm. Choose a different post or use the nearest height.</p>`,
  );
  const options = posts
    .map((post) => ({ ...b, post }))
    .filter((c) => travel(c).fits);
  rows(
    options.map((c) => ({
      name: "TR" + c.post + "/M",
      detail: "Set height to " + n + " mm",
      action: () => edit(c),
    })),
  );
  rows([
    {
      name: "Keep current post",
      detail: "Set height to " + r.height + " mm",
      action: () => edit({ ...b, heightMm: r.height }),
    },
  ]);
}

function knobDrag(
  e: PointerEvent,
  a: Assembly,
  key: Knob,
  handle?: { direction: number; delta(p: PointerEvent): number },
) {
  e.preventDefault();
  const adjust = adjustKnob(a, key);
  let last = e;
  drag(
    e,
    a,
    (p) => {
      const next = handle
        ? adjust(handle.delta(p), "rad", p.shiftKey)
        : adjust(
            p.clientX - last.clientX + last.clientY - p.clientY,
            "px",
            p.shiftKey,
          );
      last = p;
      const value = next[key]!;
      if (key === "pitchRad" || key === "yawRad") {
        input(key).value = (value * 1000).toFixed(3);
        button("dial-" + key).style.transform =
          "rotate(" + -knobAngle(key, value) + "rad)";
      } else {
        const stage = key === "stageMm";
        const range = input(stage ? "stageRange" : key + "Range");
        input(stage ? "travel" : key).value = range.value = stage
          ? stageReading(value)
          : String(value);
        fill(range);
      }
      return next;
    },
    handle
      ? () => edit(adjust(handle.direction, "step", e.shiftKey))
      : undefined,
  );
}
function drag(
  e: PointerEvent,
  start: Assembly,
  preview: (e: PointerEvent) => Assembly,
  click?: () => void,
) {
  const el = e.currentTarget as HTMLElement;
  canvas.removeAttribute("title");
  el.setPointerCapture(e.pointerId);
  let next = start;
  cancelDrag = () => {
    el.onpointermove = el.onpointerup = el.onpointercancel = null;
    el.releasePointerCapture(e.pointerId);
    cancelDrag = undefined;
    view.update(start);
    inspect();
  };
  el.onpointermove = (p) => {
    if (click && Math.hypot(p.clientX - e.clientX, p.clientY - e.clientY) < 4)
      return;
    click = undefined;
    next = preview(p);
    const problem = placementProblem(next);
    notice(problem);
    if (problem) return;
    view.update(next);
    input("x").value = String(next.xMm);
    input("y").value = String(next.yMm);
    byId("baseAngle").textContent = degrees(next.baseRotationRad ?? 0) + "°";
    if (next.post) {
      input("height").value = input("heightRange").value = String(
        next.heightMm,
      );
      fill(input("heightRange"));
    }
    if (input("rotation")) {
      input("rotation").value = input("rotationRange").value = String(
        degrees(next.rotationRad),
      );
      fill(input("rotationRange"));
    }
  };
  el.onpointerup = () => {
    cancelDrag?.();
    if (click) click();
    else edit(next);
  };
  el.onpointercancel = cancelDrag;
}
function moveAssembly(e: PointerEvent, direction?: Direction) {
  const a = current();
  const start = view.point(e, 0, direction?.axis);
  if (!start) return;
  const move = translation(a, start);
  drag(
    e,
    a,
    (event) => {
      const q = view.point(event, 0, direction?.axis);
      return q ? move(q, event.shiftKey) : a;
    },
    direction ? () => edit(nudge(a, direction, e.shiftKey)) : undefined,
  );
}
for (const { button, direction } of view.moveArrows) {
  button.onpointerdown = (e: PointerEvent) => {
    if (placing || cancelDrag || e.button !== 0) return;
    e.preventDefault();
    moveAssembly(e, direction);
  };
  button.onclick = (e: MouseEvent) => {
    if (!e.detail) edit(nudge(current(), direction, e.shiftKey));
  };
}
let screwPress: PointerEvent | undefined;
canvas.addEventListener(
  "pointerdown",
  (e) => {
    screwPress = undefined;
    close();
    if (e.button !== 0) return;
    if (placing) {
      e.stopImmediatePropagation();
      position(e, true);
      return;
    }
    const { index: i, knob, screw } = view.hit(e);
    if (i === -1) {
      if (screw && e.isPrimary) screwPress = e;
      else view.select(selected, "");
      return;
    }
    e.stopImmediatePropagation();
    selected = i;
    view.select(i, knob === "post" || isKnob(knob) ? knob : "assembly");
    inspect();
    canvas.focus();
    if (isKnob(knob)) knobDrag(e, current(), knob);
    else moveAssembly(e);
  },
  true,
);
canvas.addEventListener("pointerup", (e) => {
  const start = screwPress;
  screwPress = undefined;
  if (start?.pointerId !== e.pointerId || !view.hit(e).screw) return;
  view.recoverScrew();
  notice("Finally got the screw out of there!");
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
    bit.style.left = e.offsetX + "px";
    bit.style.top = e.offsetY + "px";
    byId("view").append(bit);
    const x = (Math.random() - 0.5) * 640,
      y = 260 + Math.random() * 560;
    const frames = Array.from({ length: 11 }, (_, j) => {
      const t = j / 10;
      return {
        transform: `translate(${x * t}px,${t * (850 * t - y)}px) rotate(${x * t * 4}deg) rotateY(${y * t * 2}deg)`,
        opacity: Math.min(1, 4 * (1 - t)),
      };
    });
    bit.animate(frames, 950 + Math.random() * 400).onfinish = () =>
      bit.remove();
  }
});
canvas.addEventListener("pointermove", (e) => {
  if (
    screwPress &&
    Math.hypot(e.clientX - screwPress.clientX, e.clientY - screwPress.clientY) >
      5
  )
    screwPress = undefined;
  if (placing) position(e);
  else if (!e.buttons) {
    const { index, knob, screw } = view.hit(e);
    if (screw) {
      canvas.title = "";
      canvas.style.cursor = "pointer";
      return;
    }
    canvas.title = isKnob(knob)
      ? knobs[knob].label +
        " · Click for circular arrows or drag. Hold Shift for fine adjustment."
      : knob === "post"
        ? "Click to rotate the post"
        : index >= 0
          ? title(project.assemblies[index])
          : "";
    canvas.style.cursor = isKnob(knob)
      ? "ns-resize"
      : index >= 0
        ? "move"
        : "grab";
  }
});
const arrows = byId("rotate");
const sensitivity = (e: PointerEvent) => (e.shiftKey ? fineScale : 1);
function fineMode(e: KeyboardEvent) {
  document.body.classList.toggle("fine", e.shiftKey);
  if (placing && placementPointer && e.key === "Shift" && !e.repeat)
    position(placementPointer, false, e.shiftKey);
}
window.addEventListener("keydown", fineMode);
window.addEventListener("keyup", fineMode);
window.addEventListener("blur", () => document.body.classList.remove("fine"));
arrows.onpointerdown = (e) => {
  if (placing || cancelDrag || !current() || e.button !== 0) return;
  const handle = view.rotationHandle(e);
  if (!handle) return;
  e.preventDefault();
  const a = current();
  if (handle.knob) return knobDrag(e, a, handle.knob, handle);
  const { postOnly, direction } = handle;
  let angle = 0;
  drag(
    e,
    a,
    (p) => {
      // Scale each increment so toggling Shift never rescales the preceding drag.
      angle += handle.delta(p) * sensitivity(p);
      return rotate(a, (degrees(angle) * Math.PI) / 180, postOnly);
    },
    () => {
      const step = e.shiftKey ? 0.1 : postOnly ? 45 : 90;
      edit(rotate(a, (direction * step * Math.PI) / 180, postOnly));
    },
  );
};
button("grip").onpointerdown = (e) => {
  if (placing || !current()) return;
  const a = current(),
    { min, max } = travel(a);
  const px =
    byId("guide").querySelector("path")!.getBoundingClientRect().height /
    a.heightMm;
  drag(e, a, (p) => ({
    ...a,
    heightMm: clamp(round(a.heightMm + (e.clientY - p.clientY) / px), min, max),
  }));
};
button("grip").onclick = (e) => {
  if (!e.detail && input("height")) input("height").focus();
};
function mode(real: boolean) {
  button("realistic").setAttribute("aria-pressed", String(real));
  button("fast").setAttribute("aria-pressed", String(!real));
  try {
    view.setMode(real);
  } catch (error) {
    if (!real) throw error;
    mode(false);
    notice("Detailed lighting unavailable. Switched to Fast.");
    return;
  }
  try {
    localStorage.setItem("viota.mode", real ? "realistic" : "fast");
  } catch {}
}
decorate();
const root = document.documentElement;
function applyTheme() {
  const dark = root.dataset.theme === "dark";
  button("theme").setAttribute("aria-pressed", String(dark));
  button("theme").title = dark
    ? "Switch to light theme"
    : "Switch to dark theme";
  view.setTheme(dark);
}
applyTheme();
button("theme").onclick = () => {
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  applyTheme();
  try {
    localStorage.setItem("viota.theme", root.dataset.theme);
  } catch {}
};
function example(name?: keyof typeof examples) {
  showProject(
    name
      ? { beamHeightMm: 105, assemblies: examples[name](), example: name }
      : (project.workspace ?? project),
  );
}
function showProject(next: Project) {
  cancelDrag?.();
  cancelPlacement();
  suggestions = true;
  const name = next.example;
  if (name === "Confocal microscope")
    (byId("scanGain") as HTMLSelectElement).value = "1";
  view.detector.reset();
  selected = next.assemblies.findIndex((a) =>
    name === "Swept-source OCT"
      ? foldMirror(a)
      : name === "Confocal microscope"
        ? a.optic === "Slide"
        : true,
  );
  if (selected < 0 && next.assemblies.length) selected = 0;
  commit(name ? { ...next, workspace: project.workspace ?? project } : next);
  panel.parentElement!.scrollTop = 0;
  if (measurement() !== "Off")
    (
      byId(
        measurement() === "Confocal image" ? "microscope" : "detector",
      ) as HTMLDetailsElement
    ).open = canvas.clientWidth >= 640;
  view.frame("3D", isDemo() || next.assemblies.length > 1);
}
button("demo").onclick = () => example(isDemo() ? undefined : "Michelson");
button("oct").onclick = () => example("Swept-source OCT");
button("confocal").onclick = () => example("Confocal microscope");
const enlarge = button("enlargeScan");
enlarge.onclick = () =>
  enlarge.setAttribute(
    "aria-pressed",
    String(enlarge.getAttribute("aria-pressed") !== "true"),
  );
button("resetMicroscope").onclick = button("resetDemo").onclick = () =>
  example(project.example);
button("examples").onclick = () => {
  cancelPlacement();
  menu("Examples");
  rows(
    (Object.keys(examples) as (keyof typeof examples)[]).map((name) => ({
      name,
      detail: "",
      action: () => example(name),
    })),
  );
};
for (const id of ["editSource", "editStage", "editSample"])
  button(id).onclick = () => {
    selected = project.assemblies.findIndex((a) =>
      id === "editStage"
        ? a.stageMm !== undefined
        : id === "editSample"
          ? a.role === "Sample"
          : a === emitter(),
    );
    view.select(selected);
    inspect();
    panel.parentElement!.scrollTop = 0;
  };
input("beamSize").oninput = () => {
  const slider = input("beamSize");
  fill(slider);
  byId("diameter").textContent = slider.value + " mm";
  const source = emitter()!;
  view.previewLight(project.assemblies.indexOf(source), {
    ...lightFor(source),
    diameterMm: +slider.value,
  });
};
input("beamSize").onchange = () => {
  const assemblies = project.assemblies.map((a) =>
    a === emitter()
      ? {
          ...a,
          light: { ...lightFor(a), diameterMm: +input("beamSize").value },
        }
      : a,
  );
  commit({ ...project, assemblies });
};
button("realistic").onclick = () => mode(true);
button("fast").onclick = () => mode(false);
button("undo").onclick = button("fileUndo").onclick = () =>
  history(past, future);
button("redo").onclick = button("fileRedo").onclick = () =>
  history(future, past);
const fileMenu = byId("fileMenu");
fileMenu.onclick = () => fileMenu.hidePopover();
button("newProject").onclick = () => {
  showProject({ beamHeightMm: 105, assemblies: [] });
};
button("measure").onclick = measureMenu;
const projectFile = input("projectFile");
button("openProject").onclick = () => projectFile.click();
projectFile.onchange = async () => {
  const file = projectFile.files?.[0];
  if (!file) return;
  projectFile.value = "";
  if (file.size > 2 * 1024 * 1024)
    return notice("File too large. Choose a viota project under 2 MB.");
  let next: Project;
  try {
    next = parseProject(await file.text());
  } catch (error) {
    notice(
      error instanceof Error && !(error instanceof SyntaxError)
        ? error.message
        : "Could not read the file. Choose a viota project (.viota.json).",
    );
    return;
  }
  showProject(next);
  notice("Opened " + file.name + ". Undo to restore the previous setup.");
};
button("saveProject").onclick = () => {
  const name = (project.example ?? "Optical table")
    .toLowerCase()
    .replaceAll(" ", "-");
  const link = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([serializeProject(project)], { type: "application/json" }),
  );
  link.href = url;
  link.download = name + ".viota.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
button("save").onclick = view.saveImage;
button("add").onclick = () => catalog();
button("beam").onclick = () => beamHeight();
button("info").onclick = () => document.querySelector("dialog")!.showModal();
button("frame").onclick = () => view.frame();
button("fit").onclick = () => view.frame("Top", true);
button("in").onclick = () => view.zoom(1.2);
button("out").onclick = () => view.zoom(1 / 1.2);
document
  .querySelectorAll<HTMLButtonElement>("[data-view]")
  .forEach(
    (b) =>
      (b.onclick = () =>
        view.frame(b.dataset.view, isDemo() || measurement() !== "Off")),
  );
document.addEventListener("pointerdown", (e) => {
  if (
    !popup.contains(e.target as Node) &&
    !(e.target as Element).closest("[data-part], #theme")
  )
    close();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    close();
    cancelDrag?.();
    cancelPlacement();
    return;
  }
  if (document.querySelector("dialog")!.open) return;
  if (
    (e.ctrlKey || e.metaKey) &&
    !e.shiftKey &&
    !e.altKey &&
    (e.key === "s" || e.key === "o")
  ) {
    e.preventDefault();
    if (e.repeat || cancelDrag) return;
    if (e.target instanceof HTMLInputElement) e.target.blur();
    fileMenu.hidePopover();
    button(e.key === "s" ? "saveProject" : "openProject").click();
    return;
  }
  if ((e.target as Element).matches("input,select")) return;
  if (e.ctrlKey || e.metaKey) {
    if (e.key === "z" || e.key === "y") {
      e.preventDefault();
      button(e.shiftKey || e.key === "y" ? "redo" : "undo").click();
    }
    return;
  }
  if (cancelDrag || fileMenu.matches(":popover-open")) return;
  if ((placing || current()) && e.key.toLowerCase() === "r")
    rotateAssembly(e.shiftKey ? -1 : 1);
  if (placing) return;
  const a = current();
  if (e.key === "f") view.frame();
  if (!a) return;
  if (e.key === "Delete") remove();
  const direction = directions.find((d) => d.key === e.key);
  if (direction) {
    e.preventDefault();
    edit(nudge(a, direction, e.shiftKey));
  }
});
let realistic = true;
try {
  realistic = localStorage.getItem("viota.mode") !== "fast";
} catch {}
mode(realistic);
refresh();
view.frame();
