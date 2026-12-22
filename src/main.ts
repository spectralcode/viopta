import {
  bases,
  beamHeightLimits,
  maxDepthMm,
  scanWidths,
  settingLimits,
  opticalDensity,
  ndTransmission,
  balancedReceiver,
  cubeWidthMm,
  validFocalLength,
  defaultHeightMm,
  defaultTable,
  tableLimits,
  validDimension,
  fitLayout,
  defaultLabel,
  defaultMirror,
  optics,
  ghostOptics,
  aoOptics,
  isPlate,
  polarizationOptics,
  objectives,
  isObjective,
  heightPlan,
  fitSupport,
  overlaps,
  rotate,
  gridCorrection,
  focalLength,
  galvo,
  lensData,
  defaultFocalLengthMm,
  opticType,
  isMicroscopy,
  isLens,
  labels,
  specimens,
  scanWidthUm,
  sampleRadiusUm,
  pinholeUm,
  xyzStage,
  degrees,
  round,
  clamp,
  snap,
  directions,
  nudge,
  fineScale,
  fitsTable,
  translation,
  standardAssembly,
  starters,
  title,
  travel,
  turnAssembly,
  foldMirror,
  replaceAssembly,
  micrometer,
  type Assembly,
  type Base,
  type Label,
  type Specimen,
  type Direction,
  type Optic,
} from "./catalog";
import {
  band,
  chlorophyllNm,
  inBand,
  description,
  matchLabel,
  secondChannel,
  validBand,
} from "./channels";
import { matchArms, alignmentDiffuser, nextPart, stepName } from "./alignment";
import {
  instruments,
  assemblyFor,
  isInstrument,
  instrumentName,
  uniquePart,
  instrumentUsed,
  leafOct,
  placement,
  examples,
  exampleLayout,
  exampleTable,
  aoTable,
  type Example,
  automaticMeasurement,
  measurements,
  alignToBeam,
  type Measurement,
  type Instrument,
} from "./builder";
import { drawing, csv, stlPart, triangleLimit, maxStlMB } from "./files";
import { icon, decorate } from "./icons";
import {
  alternatives,
  baseList,
  focusingChoices,
  opticList,
  partList,
  assemblyPlan,
  partOwner,
  previewPart,
  previewKey,
} from "./parts";
import {
  mechanicalPart,
  parseProject,
  serializeProject,
  type Project,
} from "./project";
import {
  adjustKnob,
  isKnob,
  knobAngle,
  knobs,
  stageReading,
  type Knob,
} from "./knobs";
import { lensAlignment, refocus } from "./interference";
import {
  defaults,
  sweptSource,
  broadband,
  sld,
  fsLaser,
  lightLimits,
  wavelengthLimits,
  diameterLimits,
  sweepSamples,
  lightFor,
  spectrum,
  type Light,
} from "./source";
import * as view from "./view";
import { firstPerson } from "./first-person";
import { ghostPump, ghostDefaults } from "./ghost";
import { aoDefaults } from "./adaptive";
import {
  cageSlide,
  sampleGap,
  seatPlate,
  kitIds,
  kitDefaults,
  controlledPart,
  kit,
  kitTable,
  kitPart,
  turningMirror,
  type CageSlide,
  type KitPart,
} from "./kit";
import { resetTrap, trapControls } from "./trap-camera";
import { spectralDefaults } from "./spectral";
import {
  bindRange,
  bindSelect,
  byId,
  button,
  control,
  details,
  downloadText,
  fill,
  input,
  knobButton,
  numberField,
  select,
  slider,
} from "./controls";

const mobile = matchMedia("(pointer: coarse)").matches;
document.body.classList.toggle("mobile", mobile);
const canvas = document.querySelector("canvas")!;
const panel = byId("inspector"),
  popup = byId("popup"),
  message = byId("message");
panel.onkeydown = (e) => {
  const field = e.target;
  if (
    e.key === "Enter" &&
    field instanceof HTMLInputElement &&
    field.type === "number"
  )
    field.blur();
};
const current = () => project.assemblies[selected];
const first = standardAssembly("BA1/M", defaultMirror, defaultHeightMm);
const workspace: Project = {
  table: defaultTable,
  beamHeightMm: first.heightMm,
  assemblies: [first],
};
let project: Project = mobile
  ? { ...exampleProject("Michelson"), workspace }
  : workspace;
const resets = [
  "resetDemo",
  "resetMicroscope",
  "resetTrap",
  "resetGhost",
  "resetAO",
].map(button);
const isDemo = () => !!project.example;
const measurement = () =>
  project.measurement ?? automaticMeasurement(project.assemblies);
const emitter = () =>
  project.assemblies.find(
    (a) =>
      a.optic === "Source" &&
      (measurement() !== "OCT signal" || a.light?.sweepNm),
  );
const past: Project[] = [],
  future: Project[] = [];
let selected = mobile ? -1 : 0;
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
let openPartKey = "";
function close() {
  popup.hidden = true;
  popup.replaceChildren();
  openPartKey = "";
  view.highlight("");
}
function expand(control: "toggleInspector" | "moreViews", open: boolean) {
  if (!mobile) return;
  const toggle = button(control);
  toggle.setAttribute("aria-expanded", String(open));
  byId(toggle.getAttribute("aria-controls")!).hidden = !open;
}
function showInspector() {
  expand("toggleInspector", true);
}
function inspectPart(index: number) {
  close();
  if (index >= 0 && byId("walk").hidden) showInspector();
  selected = index;
  view.select(index);
  inspect();
  panel.parentElement!.scrollTop = 0;
}
function refresh(moved?: Assembly) {
  const { table } = project;
  byId("dimensions").textContent = `${table.width} × ${table.depth} mm`;
  byId("gridPitch").textContent = `M6 · ${table.pitch} mm grid`;
  const items = project.assemblies;
  const active = measurement();
  const swept = active === "OCT signal";
  const line = active === "Line-field OCT";
  const demo = isDemo();
  byId("exampleList").hidden = demo;
  button("demo").title = demo
    ? "Return to your table"
    : "Open the Michelson interferometer";
  document.querySelector(".name")!.textContent =
    project.example ?? "Optical table";
  button("exampleInfo").hidden = !demo;
  if (project.example) {
    const [principle, tip] = guides[project.example];
    byId("exampleName").textContent = project.example;
    byId("principle").textContent = principle;
    byId("tryExample").textContent = tip;
    byId("ghostStudy").hidden = project.example !== "Quantum ghost imaging";
    byId("aoStudy").hidden = project.example !== "Adaptive optics OCT";
  }
  button("demo").setAttribute("aria-pressed", String(demo));
  button("demo").innerHTML = demo ? icon("back") + "Exit demo" : "Michelson";
  const visible = active === "Off" ? undefined : measurementPanel(active);
  for (const panel of view.panels) panel.hidden = panel !== visible;
  for (const reset of resets)
    reset.hidden = !project.example || active !== examples[project.example];
  byId("lineDisplay").hidden = !line;
  const diffuser = line && alignmentDiffuser(items, project.table);
  button("insertDiffuser").hidden =
    !diffuser || !!placementProblem(diffuser, items) || !travel(diffuser).fits;
  button("insertDiffuser").onclick = () => {
    if (diffuser) addPlacement(diffuser);
  };
  byId("toggleLaser").hidden =
    !items.some((a) => a.kit === "laser") ||
    !items.some((a) => a.kit === "driver");
  showStep();
  const slide = items.find((a) => a.optic === "Slide");
  button("addChannel").hidden =
    !slide ||
    items.some((a) => a.optic === "Channel") ||
    items.filter((a) => a.optic === "Photodiode").length !== 1;
  if (active === "Confocal image" && slide) showRootGuide(slide);
  const source = emitter();
  const has = (role: Assembly["role"]) => items.some((a) => a.role === role);
  const stage = items.find((a) => a.stageMm !== undefined);
  const sample = items.find((a) => a.role === "Sample");
  const openPart = (b: HTMLButtonElement, part?: Assembly) => {
    const index = part ? items.indexOf(part) : -1;
    b.hidden = index < 0;
    b.onclick = () => inspectPart(index);
  };
  for (const b of document.querySelectorAll<HTMLButtonElement>(
    "[data-optic], [data-kit]",
  )) {
    const { optic, kit } = b.dataset;
    openPart(
      b,
      items.find((a) => (optic ? a.optic === optic : a.kit === kit)),
    );
  }
  openPart(button("editSource"), source);
  if (active === "AO spectral OCT") {
    const flip = items.find((a) => a.optic === "Flip");
    const dm = items.find((a) => a.optic === "DM");
    for (const [id, flipOut] of [
      ["insertFlip", false],
      ["liftFlip", true],
    ] as const) {
      button(id).disabled = !flip;
      button(id).setAttribute(
        "aria-pressed",
        String(flip ? !!flip.flipOut === flipOut : flipOut),
      );
      button(id).onclick = () => {
        if (flip && !!flip.flipOut !== flipOut)
          updatePart(flip, { ...flip, flipOut });
      };
    }
    const corrected = (dm?.correctionPct ?? aoDefaults.correctionPct) === 100;
    button("correctDM").textContent = corrected
      ? "Remove correction"
      : "Apply wavefront correction";
    button("correctDM").onclick = () => {
      if (dm) updatePart(dm, { ...dm, correctionPct: corrected ? 0 : 100 });
    };
    openPart(
      button("aoX"),
      items.find((a) => a.optic === "Galvo" && !a.verticalScan),
    );
    openPart(
      button("aoY"),
      items.find((a) => a.optic === "Galvo" && a.verticalScan),
    );
    openPart(button("aoStage"), stage);
  }
  openPart(button("editStage"), stage);
  openPart(button("editSample"), swept || line ? sample : undefined);
  openPart(
    button("editND"),
    swept || line ? items.find((a) => a.optic === "ND") : undefined,
  );
  openPart(
    button("editReceiver"),
    swept ? items.find((a) => a.role === "Balanced detector") : undefined,
  );
  byId("readout").textContent = active;
  byId("polarizationDisplay").hidden = active !== "Polarization";
  byId("michelsonDisplay").hidden =
    active !== "Interferogram" || !has("Screen");
  byId("octDisplay").hidden =
    !swept ||
    !source ||
    !(has("Balanced detector") || (has("Detector +") && has("Detector −")));
  byId("losses").textContent = "";
  if (
    !byId("detector").hidden &&
    (active === "Interferogram" || swept) &&
    byId("michelsonDisplay").hidden &&
    byId("octDisplay").hidden &&
    !document.querySelector(".buildStep:not([hidden])")
  ) {
    byId("losses").textContent = !swept
      ? "Add a screen to see where light lands."
      : !source
        ? "Add a swept source to record an OCT signal."
        : "Add a balanced detector or both separate heads (+ and −).";
  }
  const pair = !!stage && foldMirror(stage);
  byId("stageLabel").textContent =
    pair || line ? "Reference · Stage" : "Mirror · Stage";
  button("editStage").title = pair
    ? "Move both reference mirrors"
    : "Adjust the stage micrometer";
  beamSize.hidden = byId("diameter").parentElement!.hidden = !source;
  if (source && !byId("detector").hidden) {
    const { diameterMm } = lightFor(source);
    beamSize.value = String(diameterMm);
    byId("diameter").textContent = diameterMm + " mm";
    fill(beamSize);
  }
  close();
  button("undo").disabled = button("fileUndo").disabled = !past.length;
  button("redo").disabled = button("fileRedo").disabled = !future.length;
  byId("beamHeight").textContent = project.beamHeightMm + " mm";
  if (moved) view.update(moved);
  else view.sync({ assemblies: items, table, measurement: active }, selected);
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
// Keep only the measurements needed for editing. A preview or unfinished
// scan must not assign its component indices to the saved layout.
let sampleBeam:
  | { source: Assembly; branch: string; lens?: Assembly; stop: string }
  | undefined;
let ghostDelay = 0;
view.onMeasurement((result) => {
  if (placing) return;
  const focus = result?.focus;
  const items = project.assemblies;
  ghostDelay = result?.ghost?.delay ?? 0;
  sampleBeam = focus && {
    source: items[focus.source],
    branch: focus.branch,
    lens: items[focus.lens],
    stop: focus.stop,
  };

  if (byId("microscope").hidden) return;
  const lens = sampleBeam?.lens;
  const field = select("objective");
  field.parentElement!.hidden = !lens;
  button("refocus").hidden = !lens || sampleBeam?.stop !== "Fluorescent sample";
  if (!lens) return;
  field.replaceChildren();
  for (const a of focusingChoices(lens)) {
    const id = a.optic;
    const label = isObjective(id)
      ? `${objectives[id].magnification}× · NA ${objectives[id].na}`
      : `${optics[id].name.replace(" lens", "")} · ${focalLength(a)} mm`;
    const option = new Option(label, id);
    option.title =
      id === "Generic"
        ? "Ideal thin lens"
        : `Ref. ${id} · ${optics[id].description}`;
    field.add(option);
  }
  field.value = lens.optic!;
});
function updatePart(part: Assembly, next: Assembly, moved = false) {
  const index = project.assemblies.indexOf(part);
  const assemblies = replaceAssembly(project.assemblies, index, next);
  const beam = sampleBeam;
  if (
    beam &&
    part.optic !== next.optic &&
    (isLens(part) || isLens(next)) &&
    part === beam.lens
  ) {
    commit({
      ...project,
      assemblies: refocus(beam, assemblies, project.table),
    });
    return;
  }
  commit({ ...project, assemblies }, moved ? next : undefined);
}
select("objective").onchange = () => {
  const lens = sampleBeam?.lens;
  if (!lens) return;
  const next = focusingChoices(lens).find(
    (a) => a.optic === select("objective").value,
  );
  cancelPlacement();
  if (next && project.assemblies.includes(lens)) updatePart(lens, next);
};
button("refocus").onclick = () => {
  const beam = sampleBeam;
  if (!beam) return;
  const assemblies = refocus(beam, project.assemblies, project.table);
  if (assemblies === project.assemblies)
    return notice(
      "Focus is beyond the stage travel. Move the lens or the stage base.",
    );
  commit({ ...project, assemblies });
};
function unchanged(a: Assembly, b: Assembly) {
  // Moving a part keeps its STL vertices. Compare shared data by reference.
  const keys = Object.keys({ ...a, ...b }) as (keyof Assembly)[];
  return keys.every(
    (key) =>
      a[key] === b[key] || JSON.stringify(a[key]) === JSON.stringify(b[key]),
  );
}
function edit(a: Assembly) {
  const problem = placementProblem(a);
  if (problem) {
    notice(problem);
    refresh();
    return;
  }
  const previous = current();
  if (unchanged(a, previous)) {
    view.update(a);
    inspect();
    return;
  }
  // Reuse the hardware during repeated nudges.
  const moved = previous.xMm !== a.xMm || previous.yMm !== a.yMm;
  updatePart(previous, a, moved);
}
function others() {
  return project.assemblies.filter((_, i) => i !== selected);
}
function placementProblem(a: Assembly, neighbors?: Assembly[]) {
  const items = project.assemblies;
  const next =
    a.kit && !neighbors ? replaceAssembly(items, selected, a) : undefined;
  const moved = next?.filter((part, i) => part !== items[i]) ?? [a];
  for (const part of moved) {
    if (!fitsTable(part, project.table))
      return "Move or rotate the base to fit the table.";
    const rest = next
      ? next.filter((b) => b !== part)
      : (neighbors ?? others());
    if (part.kit && rest.some((b) => sampleGap(part, b) < -1e-8))
      return "Sample would hit the objective. Lower the stage or raise the objective.";
    if (overlaps(part, rest)) return "Bases overlap. Choose an open position.";
  }
}
function rotateAssembly(steps: number) {
  if (!placing && cageSlide(current(), project.assemblies)) return;
  const a = turnAssembly(placing ?? current(), steps);
  if (placing) {
    alignLens = undefined;
    placing = snap(a, a.xMm, a.yMm, project.table, "fine");
    view.update(placing);
  } else edit(a);
}
function history(from: Project[], to: Project[]) {
  cancelPlacement();
  if (!from.length) return;
  notice();
  to.push(project);
  const previous = project.table;
  project = from.pop()!;
  selected = Math.min(Math.max(0, selected), project.assemblies.length - 1);
  refresh();
  view.frame(
    "3D",
    previous !== project.table || isDemo() || measurement() !== "Off",
  );
}
function remove() {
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
type Row = {
  name: string;
  detail: string;
  image?: string;
  action?: () => void;
  note?: string;
  active?: boolean;
};
function addRow({ name, detail, image = "", action, note, active }: Row) {
  const b = document.createElement("button");
  b.className = "row";
  b.disabled = !action;
  b.innerHTML = `${image}<span>${name}<small>${detail}</small>${note ? `<small class="note">${note}</small>` : ""}</span>${active ? icon("check") : action ? icon("next") : ""}`;
  if (action) b.onclick = action;
  popup.append(b);
  return b;
}
function addMenu(html: string) {
  popup.insertAdjacentHTML("beforeend", html);
}
function menu(label: string, back?: () => void) {
  close();
  popup.hidden = false;
  popup.innerHTML = heading(label, !!back);
  button("close").onclick = close;
  if (back) button("back").onclick = back;
}
let suggestions = true;
function measurementPanel(active: Measurement) {
  if (active === "AO spectral OCT") return details("adaptive");
  if (active === "Ghost image") return details("ghost");
  if (active === "Trap camera") return details("trap");
  if (active === "Confocal image") return details("microscope");
  return details("detector");
}
function chooseMeasurement(active: Measurement) {
  cancelPlacement();
  suggestions = true;
  if (
    active === "AO spectral OCT" &&
    !project.assemblies.length &&
    (project.table.width < aoTable.width || project.table.depth < aoTable.depth)
  )
    commit({ ...project, measurement: active, table: aoTable });
  else if (active === "Trap camera" && startKit())
    commit({ ...project, measurement: active, table: kitTable });
  else if (active !== project.measurement)
    commit({ ...project, measurement: active });
  else {
    close();
    showStep();
  }
  measurementPanel(active).open = true;
  view.frame("3D", true);
}
function measureMenu() {
  cancelPlacement();
  menu("Measure");
  const active = measurement();
  for (const name of Object.keys(measurements) as (keyof typeof measurements)[])
    addRow({
      name,
      detail: measurements[name].detail,
      active: name === active,
      action: () => chooseMeasurement(name),
    });
  if (active !== "Off")
    addRow({
      name: "Hide measurement",
      detail: "Keep the parts and detector readings",
      action: () => chooseMeasurement("Off"),
    });
  addRow({
    name: "Beam paths",
    detail: "Inspect beam size, waist and power along a path or export CSV",
    action: () => {
      const panel = details("beamReadout");
      if (panel.hidden) return catalogSearch("source");
      close();
      showInspector();
      panel.open = true;
      panel.scrollIntoView({ block: "nearest" });
      select("beamPath").focus();
    },
  });
  addRow({
    name: "Live plot",
    detail: "Track detector readings over time",
    action: showPlot,
  });
  addMenu(
    "<p>For a guided build, start with File → New project and choose a measurement. Use Add for individual parts.</p>",
  );
}
function showPlot() {
  const meters = details("meters");
  if (meters.hidden) return catalogSearch("detector");
  close();
  meters.open = true;
  const plot = meters.querySelector<HTMLInputElement>("input")!;
  if (!plot.checked) plot.click();
  plot.focus();
}
function showStep() {
  for (const step of document.querySelectorAll<HTMLElement>(".buildStep"))
    step.hidden = true;
  const { measurement, assemblies, beamHeightMm } = project;
  if (!suggestions || !measurement || measurement === "Off") return;
  const step =
    measurementPanel(measurement).querySelector<HTMLElement>(".buildStep")!;
  const next = nextPart(measurement, assemblies, beamHeightMm, project.table);
  if (!next) return;
  step.hidden = false;
  const { fits, min, max } = travel(next);
  const blocked = placementProblem(next, assemblies);
  const prompt = next.kit
    ? `Tweezers · Step ${kitIds.indexOf(next.kit) + 1} of ${kitIds.length}`
    : "Suggested next part";
  step.innerHTML = `<button class="dismiss" aria-label="Hide suggestions" title="Hide suggestions">${icon("close")}</button><small>${prompt}</small><button class="placeStep">+ ${stepName(next)}</button><small>${!fits ? "Needs " + min + "–" + max + " mm beam height" : blocked ? "Choose an open position" : coordinates(next)}</small>`;
  step.querySelector<HTMLButtonElement>(".dismiss")!.onclick = () => {
    suggestions = false;
    refresh();
  };
  step.querySelector<HTMLButtonElement>(".placeStep")!.onclick = () => {
    if (!fits) return beamHeight();
    if (blocked) return place(next);
    addPlacement(next);
  };
  if (measurement === "OCT signal" && !assemblies.length) {
    const start = document.createElement("button");
    start.textContent = "Start Swept-source OCT 2 with receiver";
    start.onclick = () => {
      const receiver = leafOct(beamHeightMm).find(
        (a) => a.role === "Balanced detector",
      )!;
      if (!travel(receiver).fits) return beamHeight();
      addPlacement(receiver);
    };
    step.append(start);
  }
}
function catalogSearch(query: string) {
  catalog();
  const search = input("catalogSearch");
  search.value = query;
  search.dispatchEvent(new Event("input"));
}
const greenFilterReference = "Ref. MDF-GFP2";
function catalog(attach = false) {
  cancelPlacement();
  menu(attach ? "Add to assembly" : "Add to table");
  addMenu(
    '<input id="catalogSearch" type="search" placeholder="Search parts or part numbers" aria-label="Search catalog"><p id="noMatch" hidden>No matches. Try a part name or number.</p>',
  );
  const search = input("catalogSearch");
  search.oninput = () => {
    const query = search.value.trim().toLowerCase();
    popup.querySelectorAll<HTMLButtonElement>(".row").forEach((row) => {
      row.hidden =
        !row.textContent!.toLowerCase().includes(query) &&
        !row.dataset.group?.includes(query);
    });
    byId("noMatch").hidden = !!popup.querySelector(".row:not([hidden])");
    popup.querySelectorAll<HTMLElement>("h3").forEach((h) => {
      let next = h.nextElementSibling as HTMLElement | null;
      while (next?.hidden && next.tagName !== "H3")
        next = next.nextElementSibling as HTMLElement | null;
      h.hidden = !next || next.tagName === "H3";
    });
  };

  addMenu(`<p class="modelNote">${byId("modelNote").textContent}</p>`);
  const groups: Record<string, (Optic | Instrument)[]> = {
    Optics: [],
    Interferometry: [],
    Polarization: [],
    "Line-field OCT": [],
    "Quantum ghost imaging": [],
    "Adaptive optics OCT": [],
    Lenses: [],
    Microscopy: [],
  };
  for (const id of opticList) {
    const { type } = optics[id];
    if (attach && id === "Slide") continue;
    if (Object.hasOwn(polarizationOptics, id)) groups.Polarization.push(id);
    else if (Object.hasOwn(aoOptics, id))
      groups["Adaptive optics OCT"].push(id);
    else if (Object.hasOwn(ghostOptics, id))
      groups["Quantum ghost imaging"].push(id);
    else if (type === "Spectral") groups["Line-field OCT"].push(id);
    else if (type === "Lens") groups.Lenses.push(id);
    else if (type === "Microscopy" && id !== "Photodiode")
      groups.Microscopy.push(id);
    else groups.Optics.push(id);
  }
  groups.Interferometry = (Object.keys(instruments) as Instrument[]).filter(
    (id) => !attach || id !== "Reference 1",
  );
  for (const [label, ids] of Object.entries(groups)) {
    if (!ids.length) continue;
    addMenu(`<h3>${label}</h3>`);
    for (const id of ids) {
      const image = view.preview(previewKey(id));
      const action = () => assemblies(id, attach);
      if (isInstrument(id)) {
        const used = instrumentUsed(project.assemblies, id);
        addRow({
          name: instrumentName(id),
          detail: instruments[id],
          image,
          action: used ? undefined : action,
          note: !used
            ? undefined
            : project.assemblies.some((a) => a.role === id)
              ? "Already on table"
              : id === "Balanced detector"
                ? "Remove the separate heads first"
                : "Remove the balanced detector first",
        });
        continue;
      }
      const { name, type, description } = optics[id];
      let detail = description;
      if (type === "Mirror")
        detail = "Ø25.4 mm · Ref. " + id + (!attach ? " · Stage option" : "");
      else if (id === "Source")
        detail = wavelengthLimits.join("–") + " nm · " + description;
      else if ((type === "Lens" && id !== "Generic") || isObjective(id))
        detail = description + " · Ref. " + id;
      else if (id === "Slide") detail += " · " + optics[id].mount;
      else if (id === "Excitation" || id === "Emission" || id === "Dichroic")
        detail += " · " + greenFilterReference;
      const row = addRow({ name, detail, image, action });
      row.dataset.group = (
        (Object.hasOwn(ghostOptics, id) ? "quantum ghost imaging " : "") +
        (Object.hasOwn(polarizationOptics, id)
          ? "polarization "
          : Object.hasOwn(aoOptics, id)
            ? "adaptive optics ao oct spectral domain "
            : type === "Spectral"
              ? "line-field oct spectral spectrometer "
              : "") +
        optics[id].mount +
        (type === "Mirror" && !attach ? " " + micrometer.id : "")
      ).toLowerCase();
    }
  }
  if (attach) return;
  addMenu("<h3>Optical tweezers · Ref. EDU-OT3/M</h3>");
  for (const id of kitIds) {
    const { name, reference } = kit[id];
    const used = project.assemblies.some((a) => a.kit === id);
    const row = addRow({
      name,
      detail: "Ref. " + reference,
      image: view.preview(id),
      note: used ? "Already on table" : undefined,
      action: used
        ? undefined
        : () => {
            const next = seatPlate(kitPart(id), project.assemblies);
            if (!startKit() && placementProblem(next, project.assemblies))
              place(next);
            else addPlacement(next);
          },
    });
    row.dataset.group = "optical tweezers edu-ot3/m";
  }
  addMenu("<h3>Standard assemblies</h3>");
  addRow({
    name: "Custom mechanical part",
    detail: "Opaque block or local CAD file · STL in mm",
    action: customPart,
  });
  for (const [id, a] of starters)
    addRow({
      name: title(a),
      detail: partList(a)
        .map((p) => p.id)
        .join(" · "),
      image: view.preview(id),
      action: () => place({ ...a }),
    });
}
function customPart() {
  menu("Custom mechanical part", () => catalog());
  addMenu(`<form id="block"><label class="number">Name <input id="partName" value="Spacer" maxlength="60" required></label>
 ${["Width", "Depth", "Height"].map((key) => '<label class="number">' + key + ' <input id="part' + key + '" type="number" value="25" min="0.01" max="3000" step="any" required> mm</label>').join("")}
 <button class="primary">Place block</button></form>
 <h3>Local CAD</h3><p>STL in millimeters, Z up. The part rests on the table. Maximum ${triangleLimit} and ${maxStlMB} MB. Check its mounting separately.</p>
 <input aria-label="Import local STL" id="stl" type="file" accept=".stl"><p class="warn" id="partError"></p>`);
  const error = (e: unknown) =>
    (byId("partError").textContent =
      e instanceof Error ? e.message : "Cannot load part.");
  byId("block").onsubmit = (e) => {
    e.preventDefault();
    try {
      place(
        mechanicalPart(
          input("partName").value,
          input("partWidth").valueAsNumber,
          input("partDepth").valueAsNumber,
          input("partHeight").valueAsNumber,
        ),
      );
    } catch (e) {
      error(e);
    }
  };
  const stl = input("stl");
  stl.onchange = async () => {
    const file = stl.files?.[0];
    if (!file) return;
    try {
      if (file.size > maxStlMB * 1e6)
        throw new Error("Choose an STL up to " + maxStlMB + " MB.");
      const data = await file.arrayBuffer();
      if (!stl.isConnected) return;
      const name = file.name
        .replace(/\.stl$/i, "")
        .replace(/[^\p{L}\p{N} ._()-]/gu, "")
        .slice(0, 52);
      place(stlPart("STL " + name, data));
    } catch (e) {
      error(e);
    }
  };
}
function assemblies(id: Optic | Instrument, attach: boolean) {
  const target = project.beamHeightMm;
  const optic = isInstrument(id) ? undefined : id;
  menu(isInstrument(id) ? instrumentName(id) : optics[id].name, () =>
    catalog(attach),
  );
  addMenu(
    `<p>${isInstrument(id) ? instruments[id] : optics[id].description + " · " + optics[id].mount}<br>Choose an assembly for <b>${target} mm</b>.</p>`,
  );
  if (id === "Generic" || id === "Cylinder")
    addMenu(
      control("newFocal", "Focal length", defaultFocalLengthMm) +
        "<small>Positive converges, negative diverges.</small>",
    );
  const choices = (
    id === "Slide" || id === "Reference 1"
      ? ["direct" as Base]
      : attach
        ? [current().base]
        : baseList
  ).map((base) => assemblyFor(id, base, target));
  if (!attach && opticType(optic) === "Mirror") {
    choices.push({
      ...standardAssembly("BA1/M", optic, target),
      centered: true,
    });
    for (const centered of [false, true])
      choices.push(
        standardAssembly("BA1/M", optic, target, { stageMm: 0, centered }),
      );
  }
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
  for (const a of choices) {
    const { min, max, fits, height } = travel(a);
    const existing =
      attach &&
      current().post === a.post &&
      current().postHolder === a.postHolder;
    addRow({
      name: foldMirror(a)
        ? "Mirror pair on micrometer stage"
        : a.centered && a.stageMm !== undefined
          ? "Micrometer stage · Centered mirror"
          : a.centered
            ? "Steering mirror · Centered over post"
            : a.stageMm !== undefined
              ? "Micrometer stage"
              : id === "Slide"
                ? "XYZ stage"
                : existing
                  ? "Keep current support"
                  : bases[a.base].name,
      detail:
        id === "Slide"
          ? "Upright slide adapter · Ref. " + xyzStage.id
          : partList(a)
              .slice(a.optic ? 2 : 1)
              .map((p) => p.id)
              .join(" · "),
      image: view.thumbnail({ ...a, heightMm: height }),
      note: fits
        ? `Matches · ${min}–${max} mm`
        : `Out of range · ${min}–${max} mm`,
      action: fits
        ? () => {
            if (id === "Generic" || id === "Cylinder") {
              if (!validFocal(input("newFocal"))) return;
              a.focalLengthMm = input("newFocal").valueAsNumber;
            }
            if (attach) {
              const { xMm, yMm, rotationRad, baseRotationRad } = current();
              const next = { ...a, xMm, yMm, rotationRad, baseRotationRad };
              edit(
                alignToBeam(next)
                  ? lensAlignment(others(), project.table)(next)
                  : next,
              );
              view.frame();
            } else place(a);
          }
        : undefined,
    });
  }
  addMenu(
    '<button id="changeBeam" class="link">Change default beam height</button>',
  );
  button("changeBeam").onclick = () => beamHeight(id, attach);
}
function beamHeight(id?: Optic | Instrument, attach = false) {
  cancelPlacement();
  menu("Beam height");
  addMenu(`<p id="heightHelp">Existing optics keep their height. To adjust one, select it and choose <b>Match beam height</b>.</p>
 <form><label class="number"><input aria-label="Beam height for new optics" aria-describedby="heightHelp" id="target" required type="number" step="0.1" min="${beamHeightLimits[0]}" max="${beamHeightLimits[1]}" value="${project.beamHeightMm}">mm</label><button class="primary">Set default</button></form>`);
  popup.querySelector("form")!.onsubmit = (e) => {
    e.preventDefault();
    const beamHeightMm = input("target").valueAsNumber;
    commit({
      ...project,
      beamHeightMm,
      ...(input("matchAll").checked && {
        assemblies: heightPlan(project.assemblies, beamHeightMm).assemblies,
      }),
    });
    if (id) assemblies(id, attach);
  };
  addMenu(
    '<label><input id="matchAll" type="checkbox"> Also match existing optics</label><p id="heightPreview"></p>',
  );
  const preview = () => {
    const apply = input("matchAll").checked;
    const plan = heightPlan(project.assemblies, input("target").valueAsNumber);
    byId("heightPreview").innerText = apply
      ? [
          plan.moved === 1
            ? "1 assembly will move"
            : plan.moved + " assemblies will move",
          ...plan.preview,
        ].join("\n")
      : "";
    popup.querySelector("form button")!.textContent = apply
      ? "Apply"
      : "Set default";
    byId("heightHelp").hidden = apply;
  };
  input("target").oninput = input("matchAll").onchange = preview;
  input("target").select();
}
function replacements(key: string) {
  const a = current();
  const part = partList(a).find((p) => p.key === key)!;
  if (part.focus) {
    close();
    input(part.focus).select();
    return;
  }
  const mount = key === "mount";
  menu(
    part.details || mount ? part.name : "Replace " + part.name.toLowerCase(),
  );
  openPartKey = key;
  view.highlight(key);
  if (part.details)
    return addMenu(`<p>${part.details.replaceAll("\n", "</p><p>")}</p>`);
  if (mount)
    addMenu(
      a.optic === "Galvo"
        ? `<p>The ${galvo.bracketMm} mm square bracket and motor stand ${galvo.lengthMm} mm tall. An offset plate centers the mirror over the post. Allow ${galvo.lengthMm - galvo.axisMm} mm above the beam for the motor.</p>`
        : `<p>${part.id} is the only compatible mount in this catalog. Choose a different support for this optic.</p>`,
    );
  const focusing = key === "optic" && sampleBeam?.lens === a;
  for (const b of alternatives(a, key, focusing)) {
    const info = partList(b).find((p) => p.key === key)!;
    const range = travel(b);
    const same = mount
      ? b.base === a.base && b.post === a.post && b.postHolder === a.postHolder
      : info.id === part.id;
    const conflict = placementProblem(b);
    const describe =
      key === "optic"
        ? band(b)
          ? title(b)
          : focusing && isLens(b)
            ? optics[b.optic!].name + " · " + focalLength(b) + " mm"
            : optics[b.optic!].description
        : key === "base"
          ? bases[b.base].name
          : mount
            ? `Ref. TR${b.post}/M · PH${b.postHolder}/M`
            : `${b[key as "post" | "postHolder"]} mm · ${range.min}–${range.max} mm height`;
    addRow({
      name: mount ? bases[b.base].name : info.id,
      image: view.thumbnail(b, mount ? "" : key),
      detail: describe,
      active: same,
      note: same
        ? "Current"
        : conflict
          ? "No space here"
          : !a.post
            ? ""
            : range.fits
              ? b.post !== a.post || b.postHolder !== a.postHolder
                ? `Keeps height · ${b.post} mm post / ${b.postHolder} mm holder`
                : "Keeps height"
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
              addMenu(
                `<p>This assembly reaches ${range.min}–${range.max} mm. The height would change from ${b.heightMm} to ${range.height} mm.</p><button class="primary confirm">Use ${range.height} mm</button>`,
              );
              popup.querySelector<HTMLButtonElement>(".confirm")!.onclick =
                () => edit({ ...b, heightMm: range.height });
            },
    });
  }
}

function place(a: Assembly) {
  close();
  a = snap(a, a.xMm, a.yMm, project.table, "fine");
  if (!fitsTable(a, project.table)) {
    a = snap(turnAssembly(a, 1), a.xMm, a.yMm, project.table, "fine");
    if (!fitsTable(a, project.table))
      return notice("This assembly needs a larger table.");
  }
  notice();
  placementPointer = undefined;
  alignLens = alignToBeam(a)
    ? lensAlignment(project.assemblies, project.table)
    : undefined;
  placing = alignLens?.(a) ?? a;
  showInspector();
  byId("inspectorLabel").textContent = "Placement";
  const scan = measurement() === "Confocal image" && !byId("slideScan").hidden;
  byId("detector").hidden = true;
  byId("microscope").hidden = !scan;
  byId("trap").hidden = true;
  view.sync(
    {
      assemblies: [...project.assemblies, ...placement(placing)],
      table: project.table,
      measurement: scan ? "Confocal image" : "Off",
    },
    project.assemblies.length,
  );
  view.frame("Top", true);
  panel.innerHTML = `<h2>Place ${title(a).toLowerCase()}</h2><p>Click to place on the grid. Hold <kbd>Shift</kbd> to place between holes.${alignLens ? " The optic aligns to the nearest beam. Rotate manually to override." : ""}</p><p id="coordinates"></p><button id="turn">${icon("rotate")} Rotate assembly (R)</button><button class="link" id="cancel">Cancel placement</button>`;
  button("turn").onclick = () => rotateAssembly(1);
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
  placing = snap(placing, point.x, point.y, project.table, mode);
  if (alignLens)
    placing = snap(alignLens(placing), point.x, point.y, project.table, mode);
  const problem = placementProblem(placing, project.assemblies);
  byId("coordinates").textContent =
    coordinates(placing) + (problem ? " · " + problem : "");
  view.update(placing);
  canvas.style.cursor = problem ? "not-allowed" : "crosshair";
  if (!confirm) return;
  if (problem) return notice(problem);
  const next = placing;
  placing = undefined;
  canvas.classList.remove("placing");
  canvas.style.cursor = "";
  addPlacement(next);
}
function startKit() {
  return (
    !project.assemblies.length &&
    (project.table === defaultTable ||
      project.table.width < kitTable.width ||
      project.table.depth < kitTable.depth)
  );
}
function addPlacement(next: Assembly) {
  selected = project.assemblies.length;
  commit({
    ...project,
    ...(next.kit &&
      startKit() && { table: kitTable, measurement: "Trap camera" }),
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
function validFocal(field: HTMLInputElement) {
  if (validFocalLength(field.valueAsNumber)) return true;
  notice("Enter a nonzero focal length in mm.");
  field.select();
  return false;
}
const knobTip =
  '<small class="adjustTip">Select a knob and drag its arrows. Hold <kbd>Shift</kbd> for fine adjustment.</small>';
function addControls(html: string) {
  panel.querySelector(".heading")!.insertAdjacentHTML("afterend", html);
}
let advanced = false;
function sourceControls(a: Assembly) {
  const light = lightFor(a);
  const swept = light.sweepNm > 0;
  const line = measurement() === "Line-field OCT";
  const ghost = measurement() === "Ghost image";
  const change = (patch: Partial<Light>) => {
    advanced = details("moreLight").open;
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
  const visible = swept || line || a.optic === "SLD" ? 6 : 4;
  const controls = fields.map(([id, label, unit]) =>
    control(id, label, light[id], unit),
  );
  const presets =
    swept || line
      ? [850, 1060, 1310, 1550]
      : ghost
        ? [401, 405, 543, 1527]
        : !byId("microscope").hidden
          ? labelOptions
          : [405, 488, 532, 632.8, 1064];
  addControls(`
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
      <p>Mount rotation sets azimuth from +X. A negative half-angle converges. ${swept ? "Instantaneous linewidth sets coherence. Active sweep is the fraction of each period used for acquisition." : line || a.optic === "SLD" ? "A wider spectrum improves axial resolution until the camera runs out of wavelength range." : "Zero bandwidth gives full coherence. Select the screen to add an analyzer."}</p></details>
      <small id="beamStatus"></small>
      <button id="defaults" class="link">Reset source</button>
    </div>`);
  if (byId("matchFilters")) button("matchFilters").onclick = filterMenu;
  if (swept) {
    bindSelect("law", light.linearK ? "k" : "lambda", (v) =>
      change({ linearK: v === "k" }),
    );
    bindSelect("sweepDirection", light.reverse ? "reverse" : "forward", (v) =>
      change({ reverse: v === "reverse" }),
    );
    bindSelect("samples", light.samplesPerSweep, (v) =>
      change({ samplesPerSweep: +v }),
    );
  }
  input("enabled").onchange = () =>
    change({ enabled: input("enabled").checked });
  button("defaults").onclick = () =>
    change(
      swept
        ? sweptSource
        : a.optic === "SLD"
          ? sld
          : a.optic === "FsLaser"
            ? fsLaser
            : line
              ? broadband
              : ghost
                ? ghostPump
                : defaults,
    );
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
    field.step =
      id === "bandwidthNm"
        ? "0.0001"
        : id === "diameterMm" || id === "divergenceMrad"
          ? "0.01"
          : "0.1";
    field.title = `${min} to ${max} ${unit}`;
    field.onchange = () => {
      const value = field.valueAsNumber;
      if (!Number.isFinite(value) || value < min || value > max) {
        field.value = String(light[id]);
        notice("Enter " + field.title + ".");
      } else change({ [id]: value });
    };
  }
}
function densityControls(a: Assembly) {
  const label = (filter: Assembly) =>
    Number((100 * ndTransmission(filter)).toPrecision(3)) +
    "% transmission per pass";
  addControls(
    slider(
      "density",
      "Optical density",
      opticalDensity(a),
      ...settingLimits.opticalDensity,
      "OD",
    ) + `<p id="ndPower">${label(a)}</p>`,
  );
  bindSlider(
    "density",
    (opticalDensity) => {
      const filter = { ...a, opticalDensity };
      byId("ndPower").textContent = label(filter);
      return filter;
    },
    "0.01",
  );
}
function sampleControls(a: Assembly) {
  const sample = !a.leaf ? "mirror" : a.infiltrated ? "water" : "leaf";
  const hint = {
    mirror:
      "Move the reflector along the sample arm. Depth is measured from equal optical paths.",
    leaf: "Air spaces scatter light and obscure deeper layers. Try the water-infiltrated leaf to see farther.",
    water:
      "Water fills the air spaces in the same leaf. Look for deeper veins and the lower surface.",
  };
  addControls(`
    <label class="control">Sample<select id="octSample"><option value="mirror">Single reflector</option><option value="leaf">Plant leaf</option><option value="water">Water-infiltrated leaf</option></select></label>
    <p>${hint[sample]}</p>
    ${slider("depth", "Sample depth", Math.round(a.depthMm! * 1000), 0, maxDepthMm * 1000, "µm")}
    ${slider("reflection", a.leaf ? "Collected return" : "Reflectivity", round(a.reflectivity! * 100), 0, 100, "%")}
  `);
  bindSelect("octSample", sample, (v) =>
    edit({
      ...a,
      leaf: v !== "mirror",
      infiltrated: v === "water" || undefined,
    }),
  );
  bindSlider("depth", (v) => ({ ...a, depthMm: v / 1000 }), "1");
  bindSlider("reflection", (v) => ({ ...a, reflectivity: v / 100 }));
}
const rangeFor = (id: string) =>
  input(id === "travel" ? "stageRange" : id + "Range");
function bindSlider(
  id: string,
  change: (n: number) => Assembly,
  step = "0.1",
  travelUm?: number,
) {
  const field = input(id);
  const range = rangeFor(id);
  const apply =
    id === "height"
      ? (n: number) => setHeight(round(n))
      : (n: number) => edit(change(n));
  const position = id === "height" || id === "rotation";
  if (!position) {
    field.min = travelUm ? String(-travelUm) : range.min;
    field.max = travelUm ? String(travelUm) : range.max;
  }
  range.step = step;
  field.step = id === "travel" ? "0.001" : step;
  bindRange(
    range,
    (v) => {
      field.value = range.value;
      const next = change(v);
      if (next.kit && placementProblem(next)) return;
      view.update(next);
    },
    apply,
  );
  field.onchange = () => {
    const { rangeUnderflow, rangeOverflow, stepMismatch } = field.validity;
    // Typed positions can exceed the slider. Stage travel includes fractions of a division.
    if (
      !Number.isFinite(field.valueAsNumber) ||
      (!position &&
        (rangeUnderflow || rangeOverflow || (id !== "travel" && stepMismatch)))
    ) {
      notice(
        position
          ? "Enter a number."
          : "Enter a value between " + field.min + " and " + field.max + ".",
      );
      return inspect();
    }
    apply(field.valueAsNumber);
  };
}
const labelOptions = Object.keys(labels).map(Number) as Label[];
const labelText = (nm: Label) => nm + " → " + labels[nm].emissionNm + " nm";
function showRootGuide(slide: Assembly) {
  const kind = slide.specimen ?? "root";
  const guide = byId("rootGuide");
  guide.hidden = kind !== "root" && kind !== "mature";
  if (guide.hidden) return;
  const label = slide.labelNm ?? defaultLabel;
  byId("rootLabel").textContent =
    `A label outlines cell walls in this simulated lengthwise slice. It absorbs light most strongly at ${label} nm and emits ${label === defaultLabel ? "green " : ""}light at ${labels[label].emissionNm} nm.`;
  byId("rootAnatomy").textContent =
    kind === "root"
      ? "The rounded end is the protective root cap. The rows of small cells just above it form the meristem, where cells divide."
      : "Long cells flank the stele, the central vascular tissue of this light-exposed root.";
  byId("rootSignal").textContent =
    kind === "root"
      ? "Chlorophyll itself fluoresces red under laser light. This autofluorescence can be very faint near the tip, so viopta treats it as zero. Other natural fluorescence is omitted."
      : slide.chlorophyll
        ? `Chlorophyll fluoresces without a label. A separate ${chlorophyllNm} nm channel shows chloroplasts in the stele as red spots. This is the only autofluorescence modeled.`
        : "Chlorophyll autofluorescence is off on the XYZ stage. Only the cell walls are labeled.";
  const filters = project.assemblies.filter((a) => a.optic === "Emission");
  const pass = filters.length === 1 && band(filters[0]);
  byId("rootFilter").hidden = !pass;
  if (pass)
    byId("rootFilter").textContent =
      `The ${pass.join("–")} nm emission filter ${inBand(chlorophyllNm, pass) ? "passes" : "blocks"} red chlorophyll fluorescence at ${chlorophyllNm} nm.`;
}
function filterMenu() {
  menu("Source and filters");
  const items = project.assemblies;
  const slide = items.find((a) => a.optic === "Slide");
  if (slide && items.some((a) => a.optic === "Source" && !a.light?.sweepNm)) {
    addMenu(
      "<p>Choose an excitation → emission pair to match the source, label and installed filters.</p>",
    );
    for (const nm of labelOptions)
      addRow({
        name: labelText(nm),
        detail:
          nm === defaultLabel
            ? "Green · " + greenFilterReference
            : "Generic filter set",
        image: `<i class="swatch" style="background:rgb(${spectrum(labels[nm].emissionNm).rgb})"></i>`,
        action: () => commit({ ...project, assemblies: matchLabel(items, nm) }),
      });
  }
  addMenu("<h3>Installed filters</h3>");
  for (const a of items.filter(band))
    addRow({
      name: title(a),
      detail: description(a),
      action: () => inspectPart(items.indexOf(a)),
    });
  addMenu(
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
  afterPrescription(
    fields
      .map((name, i) => control("edge" + i, name, limits[i], "nm"))
      .join("") +
      '<button class="link" id="filterSet">Source and filters</button>',
  );
  button("filterSet").onclick = filterMenu;
  input("edge0").onchange = input("edge1").onchange = () => {
    const bandNm = [input("edge0").valueAsNumber, input("edge1").valueAsNumber];
    if (validBand(bandNm)) return edit({ ...a, bandNm });
    notice(
      `Enter two increasing wavelengths from ${wavelengthLimits.join(" to ")} nm.`,
    );
    inspect();
  };
}
button("filters").onclick = filterMenu;
byId("meterList").onclick = byId("microDetail").onclick = (e) => {
  const row = (e.target as Element).closest<HTMLElement>("[data-sensor]");
  if (row && !placing) inspectPart(Number(row.dataset.sensor));
};
button("addChannel").onclick = () => {
  const items = project.assemblies;
  const next = secondChannel(items, project.table);
  menu("Add second channel");
  if (!next) {
    addMenu(
      "<p>Place an emission filter before the tube lens and leave 200 mm clear to one side. You can also add a channel splitter and detector manually.</p>",
    );
    return;
  }
  const slide = next.findIndex((a) => a.optic === "Slide");
  addMenu(`<p>viopta will move the emission filter behind its lens and put a channel splitter in its place.</p>
  <p>The new detector uses a 100 mm lens, a 660–710 nm filter and a 20 µm pinhole.</p>
  <p>Your sample and stage settings stay the same. ${chlorophyllHint(next[slide])}</p>
  <button class="primary" id="confirmChannel">Add ${chlorophyllNm} nm channel</button>`);
  button("confirmChannel").onclick = () => {
    selected = slide;
    commit({ ...project, assemblies: next });
    view.frame("3D", true);
  };
};
function chlorophyllHint(slide: Assembly) {
  const kind = slide.specimen ?? "root";
  if (kind === "mature")
    return slide.chlorophyll
      ? "The new channel separates red chlorophyll autofluorescence from the cell outlines."
      : "Turn on Chlorophyll autofluorescence on the XYZ stage to see the red signal.";
  return (
    (kind === "root" ? "The red channel stays dark at the root tip. " : "") +
    `To see chlorophyll, choose <strong>${specimens.mature}</strong> on the XYZ stage.`
  );
}
const xyzAxes = ["focusUm", "stageYUm", "stageZUm"] as const;
function xyzControls(a: Assembly) {
  const kind = a.specimen ?? "root";
  const span = kind === "points" ? 12 : sampleRadiusUm;
  const controls = knobSliders(a, xyzAxes, span);
  afterPrescription(
    `<div class="control"><label for="specimen">Sample</label>
      <select id="specimen">${Object.entries(specimens)
        .map(([id, name]) => `<option value="${id}">${name}</option>`)
        .join("")}</select></div>
      ${kind === "points" ? "" : `<div class="control"><label for="scanWidthUm">Scan width</label><select id="scanWidthUm">${scanWidths.map((n) => `<option value="${n}">${n} µm</option>`).join("")}</select></div>`}
      <div class="control"><label for="labelNm">Fluorescent label</label><select id="labelNm">${labelOptions
        .map((n) => `<option value="${n}">${labelText(n)}</option>`)
        .join("")}</select></div>
      ${kind === "root" ? `<small>The label outlines cell walls. This model omits the tip’s faint chlorophyll signal. To see red autofluorescence, choose ${specimens.mature}.</small>` : ""}
      ${kind === "mature" ? `<label class="option"><input type="checkbox" id="chlorophyll" ${a.chlorophyll ? "checked" : ""}> Chlorophyll autofluorescence</label><small>Chloroplasts in this light-exposed root emit near ${chlorophyllNm} nm.${a.chlorophyll && !byId("microscope").hidden && !button("addChannel").hidden ? " Choose Add second channel to see them separately." : ""}</small>` : ""}
      ${kind === "beads" ? "<small>Try X = 12 µm to see a ring shrink to a spot.</small>" : ""}
      <h3>XYZ stage · Ref. ${xyzStage.id}</h3>${controls}
      <small>Enter up to ±${xyzStage.limitUm} µm.</small>${knobTip}
      <button class="link" id="centerXYZ">Center stage</button>`,
  );
  const centered = { ...a, focusUm: 0, stageYUm: 0, stageZUm: 0 };
  bindSelect("specimen", kind, (value) =>
    edit({
      ...centered,
      focusUm: a.focusUm,
      specimen: value as Specimen,
      chlorophyll: value === "mature" || undefined,
    }),
  );
  bindSelect("labelNm", a.labelNm ?? defaultLabel, (value) =>
    edit({ ...a, labelNm: +value as Label }),
  );
  if (kind !== "points")
    bindSelect("scanWidthUm", scanWidthUm(a), (value) =>
      edit({ ...a, scanWidthUm: +value }),
    );
  if (kind === "mature")
    input("chlorophyll").onchange = () =>
      edit({ ...a, chlorophyll: input("chlorophyll").checked });
  for (const key of xyzAxes)
    bindSlider(
      key,
      (value) => ({ ...a, [key]: value }),
      "0.01",
      xyzStage.limitUm,
    );
  button("centerXYZ").onclick = () => edit(centered);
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
  addControls(`
    <div class="stage">
      <div class="control">${knobButton("stageMm")}${numberField("travel", "Micrometer travel", Number(stageReading(mm)), "µm")}</div>
      <input id="stageRange" aria-label="${foldMirror(a) ? "Move both reference mirrors" : "Move mirror"}" type="range" min="-${limit}" max="${limit}" step="1" value="${stageReading(mm)}">
      ${knobTip}
      <div class="increments">
        <button data-step="-${division}">−${division} µm</button>
        <button data-step="${-quarter}" title="Retract ${quarter} µm">−λ/4</button>
        <button data-step="${quarter}" title="Advance ${quarter} µm">+λ/4</button>
        <button data-step="${division}">+${division} µm</button>
      </div>
      <div class="detector-actions"><small>λ/4 = ${quarter} µm</small><button class="link" id="centerStage">Center stage</button></div>
      ${foldMirror(a) ? "<small>Both mirrors move together. The reference path changes by twice the travel.</small>" : ""}
    </div>`);
  bindSlider("travel", (v) => setStage(a, v / 1000), "1");
  panel.querySelectorAll<HTMLButtonElement>("[data-step]").forEach((b) => {
    const target = mm + Number(b.dataset.step) / 1000;
    b.disabled = Math.abs(target) > micrometer.limitMm + 1e-10;
    b.onclick = () => edit(setStage(a, target));
  });
  button("centerStage").onclick = () => edit(setStage(a, 0));
}
type Axis = Knob | "trapXUm" | "trapYUm";
function axisInfo(key: Axis) {
  return key === "trapXUm" || key === "trapYUm"
    ? {
        label: key === "trapXUm" ? "X · Motor" : "Y · Motor",
        limit: settingLimits[key][1],
      }
    : knobs[key];
}
function knobSliders(a: Assembly, keys: readonly Axis[], spanUm?: number) {
  return keys
    .map((key) => {
      const { label, limit } = axisInfo(key);
      const value = a[key] ?? 0;
      const span = spanUm ?? limit;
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
}
function afterPrescription(html: string) {
  panel.querySelector(".prescription")!.insertAdjacentHTML("afterend", html);
}
function pinholeControls(a: Assembly) {
  const axes = ["offsetUm", "verticalUm"] as const;
  afterPrescription(`
    ${slider("pinholeUm", "Pinhole diameter", pinholeUm(a), ...settingLimits.pinholeUm, "µm")}
    ${knobSliders(a, axes)}${knobTip}
    ${slider("axialUm", "Axial offset", a.axialUm ?? 0, ...settingLimits.axialUm, "µm")}
    <button class="link" id="centerPinhole">Zero offsets</button><small>Move the assembly clear of the beam or delete it to see open detection.</small>`);
  for (const key of ["pinholeUm", ...axes, "axialUm"])
    bindSlider(
      key,
      (value) => ({ ...a, [key]: value }),
      isKnob(key) ? "0.01" : "0.1",
    );
  button("centerPinhole").onclick = () =>
    edit({ ...a, offsetUm: 0, verticalUm: 0, axialUm: 0 });
}
function opticControls(a: Assembly) {
  const generic = a.optic === "Generic" || a.optic === "Cylinder";
  const profile = lensData(a);
  const lens = isLens(a) || a.optic === "Cylinder";
  let info = description(a);
  if (generic)
    info =
      control("focalLengthMm", "Focal length", focalLength(a)) +
      "Ideal thin lens · Negative values diverge.";
  else if (profile)
    info = `N-BK7 · ${info} (nominal)<br>Ø${profile.diameterMm} mm · ${profile.thicknessMm} mm center thickness<br>Surface radii · ${profile.radiusMm} mm / ${profile.plano ? "flat" : -profile.radiusMm + " mm"}`;
  addControls(`<div class="prescription">${info}</div>
    <button class="link" id="aimLens">${lens ? "Align lens to beam" : "Align to beam"}</button>
    ${profile?.plano ? '<button id="flipLens" class="link">Flip lens</button>' : ""}`);
  if (a.optic === "Slide") xyzControls(a);
  if (a.optic === "Pinhole") pinholeControls(a);
  if (a.optic === "Cylinder") {
    addControls(
      '<label class="control">Focus axis<select id="cylinderAxis"><option>Vertical</option><option>Horizontal</option></select></label>',
    );
    const field = select("cylinderAxis");
    field.selectedIndex = a.horizontal ? 1 : 0;
    field.onchange = () => edit({ ...a, horizontal: !!field.selectedIndex });
  }
  if (band(a)) filterControls(a);
  if (isObjective(a.optic)) {
    const { focalLengthMm, pupilMm, designNm } = objectives[a.optic];
    panel
      .querySelector(".prescription")!
      .insertAdjacentHTML(
        "beforeend",
        `<p>${focalLengthMm} mm focal length · Ø${round(pupilMm)} mm pupil<br>Design range ${designNm.join("–")} nm</p><button class="link" id="replaceObjective">Replace objective · Ref. ${a.optic}</button>`,
      );
    button("replaceObjective").onclick = () => replacements("optic");
  }

  if (generic) {
    const field = input("focalLengthMm");
    field.onchange = () => {
      if (validFocal(field)) edit({ ...a, focalLengthMm: field.valueAsNumber });
      else field.value = String(focalLength(a));
    };
  }
  if (profile?.plano)
    button("flipLens").onclick = () => edit(rotate(a, Math.PI, true));

  button("aimLens").onclick = () => {
    const next = lensAlignment(others(), project.table)(a);
    if (Math.abs(next.rotationRad - a.rotationRad) < 1e-8)
      notice("No change. Place the optic center on a beam to align it.");
    else edit(next);
  };
}
function screenControls(a: Assembly) {
  const active = a.analyzerDeg !== undefined;
  addControls(
    '<label class="option"><input id="analyzer" type="checkbox"> Linear analyzer</label>',
  );
  const toggle = input("analyzer");
  toggle.checked = active;
  toggle.onchange = () =>
    edit({ ...a, analyzerDeg: active ? undefined : partDefaults.analyzerDeg });
  if (active) setting(a, "analyzerDeg", "Analyzer angle", "°", "0.1");
  if (!project.assemblies.some((part) => part.role === "Beam splitter")) return;
  addControls('<button class="link" id="matchArms">Match arm lengths</button>');
  button("matchArms").onclick = () => {
    const items = project.assemblies;
    const options = matchArms(items, project.table, a);
    if (!options.length)
      return notice(
        "No closer fit. Check the path difference, both returns and mirror clearance.",
      );
    menu("Match optical paths");
    addMenu(
      "<p>Choose one end mirror to move. All other parts stay in place.</p>",
    );
    for (const { mirror, next, residual } of options) {
      const target =
        next.stageMm !== mirror.stageMm
          ? "Stage " + stageReading(next.stageMm!) + " µm"
          : "X " + next.xMm + " · Y " + next.yMm + " mm";
      const um = (1000 * residual).toFixed(3);
      addRow({
        name: title(mirror) + " · " + (items.indexOf(mirror) + 1),
        detail: target + " · Remaining difference " + um + " µm",
        action: () => {
          close();
          updatePart(mirror, next);
        },
      });
    }
  };
}
const partDefaults = {
  analyzerDeg: 45,
  plateDeg: 0,
  ...kitDefaults,
  ...spectralDefaults,
  ...ghostDefaults,
  ...aoDefaults,
};
function setting(
  a: Assembly,
  key: keyof typeof partDefaults,
  label: string,
  unit: string,
  step = "1",
) {
  const [min, max] = settingLimits[key];
  addControls(slider(key, label, a[key] ?? partDefaults[key], min, max, unit));
  bindSlider(key, (v) => ({ ...a, [key]: v }), step);
}
function galvoControls(a: Assembly) {
  addControls(
    '<label class="control">Scan axis<select id="scanAxis"><option value="x">X · Horizontal</option><option value="y">Y · Vertical</option></select></label>',
  );
  bindSelect("scanAxis", a.verticalScan ? "y" : "x", (axis) =>
    edit({ ...a, verticalScan: axis === "y" }),
  );
  addControls(`<div class="detector-actions">
    <button class="link" id="runGalvo" title="Preview a ±1° mechanical sweep">Run scan</button>
    <button class="link" id="zeroScan">Center scan</button></div>`);
  setting(a, "scanDeg", "Galvo angle", "°", "0.001");
  const run = button("runGalvo"),
    range = rangeFor("scanDeg");
  button("zeroScan").onclick = () => edit({ ...a, scanDeg: 0 });
  let timer = 0;
  run.onclick = () => {
    if (timer) {
      clearInterval(timer);
      range.dispatchEvent(new Event("change"));
      return;
    }
    run.textContent = "Hold scan";
    const start = performance.now();
    timer = window.setInterval(() => {
      if (!run.isConnected || current() !== a) {
        clearInterval(timer);
        if (!placing) view.sync(project, selected);
        return;
      }
      range.value = Math.sin(
        ((performance.now() - start) * Math.PI) / 4000,
      ).toFixed(3);
      range.dispatchEvent(new Event("input"));
    }, 120);
  };
}
function kitControls(a: Assembly, id: KitPart, slide?: CageSlide) {
  const home = kitPart(id);
  if (slide) {
    const { vertical, min, max, value, at } = slide;
    addControls(`<h3>Cage plate</h3>${slider("plate", vertical ? "Center height" : "Distance along rods", value, min, max, "mm")}
      <small>Drag along the rods or use ${slide.keyAxis === "y" ? "↑ ↓" : "← →"} for 1 mm steps. Hold Shift for fine adjustment.</small>
      <button class="link" id="reseat">Restore plate position</button>`);
    bindSlider("plate", at, "0.001");
    button("reseat").onclick = () => edit(at(slide.home));
  } else if (
    a.xMm !== home.xMm ||
    a.yMm !== home.yMm ||
    a.rotationRad ||
    a.heightMm !== home.heightMm
  ) {
    addControls(
      '<button class="link" id="reseat">Restore kit placement</button>',
    );
    button("reseat").onclick = () =>
      edit(
        seatPlate({ ...a, ...home, baseRotationRad: 0 }, project.assemblies),
      );
  }
  if (id === "stage") {
    const axes = ["trapXUm", "trapYUm", "trapZUm"] as const;
    setting(a, "viscosityMpaS", "Viscosity", "mPa·s", "0.01");
    setting(a, "beadUm", "Particle Ø", "µm", "0.01");
    addControls(
      `<h3>Sample in liquid</h3><select id="suspension" aria-label="Sample in liquid"><option>Silica beads</option><option ${a.cream ? "selected" : ""}>Cream droplets</option></select><div class="trapButtons">${[1, 2.06, 3].map((d) => `<button data-size="${d}">${d} µm</button>`).join("")}</div>`,
    );
    select("suspension").onchange = () =>
      edit({ ...a, cream: select("suspension").selectedIndex === 1 });
    for (const b of panel.querySelectorAll<HTMLButtonElement>("[data-size]"))
      b.onclick = () => edit({ ...a, beadUm: Number(b.dataset.size) });
    setting(a, "speedUmPerS", "XY speed", "µm/s");
    addControls(
      `<h3>Stage target</h3>${knobSliders(a, axes, 10)}<button id="centerStage" class="link">Zero XYZ</button><small>Type up to ±6 mm in X and Y or ±6.5 mm in Z. Use the sliders for fine movement.</small>`,
    );
    for (const key of axes) {
      bindSlider(key, (v) => ({ ...a, [key]: v }), "0.01", axisInfo(key).limit);
      const motor =
        key === "trapXUm" ? "motorX" : key === "trapYUm" ? "motorY" : undefined;
      if (motor && !project.assemblies.some((b) => b.kit === motor)) {
        input(key).disabled = rangeFor(key).disabled = true;
        input(key).title = "Add the " + kit[motor].name;
      }
    }
    button("centerStage").onclick = () =>
      edit({ ...a, trapXUm: 0, trapYUm: 0, trapZUm: 0 });
  } else if (id === "laser") setting(a, "trapMw", "658 nm laser", "mW", "0.1");
  else if (id === "led") setting(a, "illuminationPercent", "White LED", "%");
  else if (id === "camera") {
    setting(a, "exposurePercent", "Exposure", "%");
    setting(a, "sensorYMm", "Sensor Y", "mm", "0.01");
    setting(a, "sensorXMm", "Sensor X", "mm", "0.01");
    setting(a, "cameraShiftMm", "Camera focus", "mm", "0.01");
  } else if (id === "short" && !slide)
    setting(a, "lensShiftMm", "Lens position", "mm", "0.01");
  else {
    const target = controlledPart[id];
    if (!target) return;
    const i = project.assemblies.findIndex((b) => b.kit === target);
    if (i < 0)
      return addControls(`<p>Add the ${kit[target].name.toLowerCase()}.</p>`);
    addControls(
      `<button id="device" class="link">${kit[target].name} controls</button>`,
    );
    button("device").onclick = () => inspectPart(i);
  }
}
function mirrorControls(a: Assembly) {
  for (const key of ["pitchRad", "yawRad"] as const) {
    const { label, limit } = knobs[key];
    const mrad = limit * 1000;
    byId("knobs").insertAdjacentHTML(
      "beforeend",
      `<div><button aria-label="Drag ${label.toLowerCase()} knob" data-knob="${key}" title="Drag or click to show circular arrows" class="dial" id="dial-${key}" type="button"></button><label>${label}<br><input type="number" id="${key}" min="-${mrad}" max="${mrad}" step=".001" value="${((a[key] ?? 0) * 1000).toFixed(3)}"> mrad</label></div>`,
    );
    const dial = button("dial-" + key);
    dial.style.transform = "rotate(" + -knobAngle(key, a[key] ?? 0) + "rad)";
    dial.onpointerdown = (e) => {
      if (e.button !== 0 || cancelDrag) return;
      view.showKnob(key);
      knobDrag(e, a, key);
    };
    input(key).onchange = () =>
      edit({ ...a, [key]: clamp(+input(key).value, -mrad, mrad) / 1000 });
  }
  button("level").onclick = () => edit({ ...a, pitchRad: 0, yawRad: 0 });
}
function postControls(a: Assembly) {
  const rotation = input("rotation"),
    range = input("rotationRange");
  const turn = (angle: number) => ({
    ...a,
    rotationRad: (clamp(Number(angle.toFixed(2)), -180, 180) * Math.PI) / 180,
  });
  bindSlider("height", (heightMm) => ({ ...a, heightMm }));
  bindSlider("rotation", turn, "0.01");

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
      return turn(angle);
    });
  };
  for (const step of [45, -45]) {
    const b = document.createElement("button");
    b.className = "mount-turn";
    b.title =
      step > 0 ? "Turn mount 45° counterclockwise" : "Turn mount 45° clockwise";
    b.innerHTML = icon("rotate") + "45°";
    b.onclick = () => edit(rotate(a, (step * Math.PI) / 180, true));
    rotation.parentElement!.before(b);
  }
}
function inspect() {
  const a = current();
  if (mobile)
    byId("inspectorLabel").textContent = a
      ? title(a)
      : (project.example ?? "Setup details");
  if (!project.assemblies.length) {
    panel.innerHTML =
      '<h2>Empty table</h2><p>Choose parts from the catalog or select a measurement for step-by-step suggestions.</p><button id="empty" class="primary">Add to table</button><button id="emptyMeasure" class="link">Choose measurement</button>';
    button("emptyMeasure").onclick = measureMenu;
    button("empty").onclick = () => catalog();
    return;
  }
  const list = `<button id="list" title="Assemblies on table">${icon("cube")}<h2>${a ? title(a) : "Select assembly"}</h2>${!a || project.assemblies.length > 1 ? icon("down") : ""}</button>`;
  if (a) inspectAssembly(a, list);
  else
    panel.innerHTML = `<div class="heading">${list}</div><p>Click an assembly on the table or choose one from the list to edit its parts.</p>`;
  button("list").onclick = () => {
    menu("On the table");
    for (const [i, b] of project.assemblies.entries())
      addRow({
        name: title(b),
        image: view.thumbnail(b),
        detail: `X ${b.xMm} · Y ${b.yMm} mm`,
        active: i === selected,
        action: () => {
          inspectPart(i);
          view.frame();
        },
      });
  };
}
function inspectAssembly(a: Assembly, list: string) {
  const parts = partList(a),
    range = travel(a);
  const mirror =
    opticType(a.optic) === "Mirror" ||
    a.optic === "DM" ||
    turningMirror(a) ||
    a.kit === "laser";
  const adjustable = (a.optic || a.role) && a.heightMm !== project.beamHeightMm;
  const plate = cageSlide(a, project.assemblies);
  const aligned = snap(
    rotate(a, gridCorrection(a)),
    a.xMm,
    a.yMm,
    project.table,
  );
  const offGrid =
    aligned.baseRotationRad !== a.baseRotationRad ||
    aligned.xMm !== a.xMm ||
    aligned.yMm !== a.yMm;
  panel.innerHTML = `<div class="section"><div class="heading">
 ${list}
 <button id="copy" aria-label="Duplicate" title="Duplicate" ${uniquePart(a) ? "hidden" : ""}>${icon("copy")}</button><button id="delete" aria-label="Delete" title="${foldMirror(a) ? "Delete mirror pair" : "Delete"}">${icon("bin")}</button>
 </div>
 ${mirror ? `<details class="tilt" ${a.optic === "DM" ? "" : "open"}><summary>${a.kit === "laser" ? "Laser" : "Mirror"} alignment</summary><div id="knobs"></div>${a.stageMm === undefined ? knobTip : ""}<button id="level" class="link">Reset tilt</button></details>` : ""}
 ${
   plate
     ? ""
     : `<h3>${foldMirror(a) ? "Stage position" : "Placement"}</h3>
 <div class="pair">${numberField("x", "X", a.xMm)}${numberField("y", "Y", a.yMm)}</div>
 <small class="adjustTip"><kbd>Shift</kbd> + drag at 0.1× · <kbd>Shift</kbd> + arrow for 1&nbsp;µm</small>
 ${offGrid ? '<div class="warn">Off grid <button id="gridTurn" class="link">Align to grid</button></div>' : ""}
 ${a.post ? slider("height", a.optic || a.role ? "Center height" : "Post height", a.heightMm, range.min, range.max, "mm") : ""}
 ${adjustable ? '<button id="align" class="link">Match beam height (' + project.beamHeightMm + " mm)</button>" : ""}
 <div class="turns"><span>Rotate assembly</span><output id="baseAngle" aria-label="Base rotation">${degrees(a.baseRotationRad ?? 0)}°</output><button id="turn" aria-label="Rotate assembly counterclockwise" title="Turn 90° (R)">${icon("rotate")} 90°</button><button id="turnBack" aria-label="Rotate assembly clockwise" title="Turn −90° (Shift+R)">${icon("rotate")} 90°</button></div>
  ${a.post ? slider("rotation", a.optic || a.role ? "Mount rotation" : "Post rotation", degrees(a.rotationRad), -180, 180, "°") + '<small class="adjustTip">Hold <kbd>Shift</kbd> and drag for fine adjustment.</small>' : ""}
 `
 }
 </div><div class="parts"><h3>Parts <small>${parts.length}</small></h3>${parts
   .map((p) => {
     const info = p.details || p.focus || p.key === "mount";
     const owner =
       project.assemblies[partOwner(project.assemblies, selected, p.key)];
     const part = previewPart(a, p.key);
     return `<button class="row" data-part="${p.key}" title="${info ? p.name + " details" : "Replace " + p.name.toLowerCase()}">${view.thumbnail(owner, part)}<span>${p.name}${p.quantity ? " × " + p.quantity : ""}<small>${p.id}</small></span>${icon(info ? "next" : "swap")}</button>`;
   })
   .join("")}</div>`;
  if (!plate) {
    button("turn").onclick = () => rotateAssembly(1);
    button("turnBack").onclick = () => rotateAssembly(-1);
    if (offGrid) button("gridTurn").onclick = () => edit(aligned);
  }
  if (a.stageMm !== undefined) stageControls(a);
  if (a.post) postControls(a);
  button("copy").onclick = () => place(a);
  button("delete").onclick = remove;
  if (a.kit) kitControls(a, a.kit, plate);
  else if (!a.optic && !a.role && !a.custom) {
    addControls(
      '<button id="attach" class="link">+ Add optic to this assembly</button>',
    );
    button("attach").onclick = () => catalog(true);
  }
  if (a.optic === "Source" || a.optic === "SLD" || a.optic === "FsLaser") {
    if (a.optic === "FsLaser")
      addControls(
        "<p>250 fs · 5 kHz · Illustrative average power. Lift the flip mirror to select the laser.</p>",
      );
    sourceControls(a);
  } else if (
    isMicroscopy(a) ||
    isLens(a) ||
    opticType(a.optic) === "Spectral"
  ) {
    opticControls(a);
    if (a.optic === "DM") {
      mirrorControls(a);
      setting(a, "correctionPct", "AO correction", "%");
      setting(a, "defocusUm", "Axial focus shift", "µm", "0.1");
      addControls(
        "<small>0% is the aberrated system. 100% holds the measured residual. Use laser mode to check the wavefront, then switch to OCT.</small>",
      );
    }
    if (isPlate(a.optic)) {
      const angles =
        a.optic === "HalfWave"
          ? [0, 22.5, 45]
          : a.optic === "QuarterWave"
            ? [-45, 0, 45]
            : [0, 45, 90];
      addControls(
        `<div class="trapButtons">${angles.map((deg) => `<button data-plate="${deg}">${deg}°</button>`).join("")}</div>`,
      );
      for (const b of panel.querySelectorAll<HTMLButtonElement>("[data-plate]"))
        b.onclick = () => edit({ ...a, plateDeg: Number(b.dataset.plate) });
      setting(
        a,
        "plateDeg",
        a.optic === "Polarizer" ? "Transmission axis" : "Fast axis",
        "°",
        "0.1",
      );
    }
    if (a.optic === "Wheel") setting(a, "wheelD", "Vergence", "D");
    if (a.optic === "Probe")
      setting(a, "fiberTrimMm", "Extra optical path", "mm", "0.001");
    if (a.optic === "Eye") setting(a, "membraneUm", "Film to retina", "µm");
    if (a.optic === "Flip") {
      addControls(
        '<label class="option"><input id="flipOut" type="checkbox"> Lift mirror for laser mode</label>',
      );
      const flip = input("flipOut");
      flip.checked = !!a.flipOut;
      flip.onchange = () => edit({ ...a, flipOut: flip.checked });
    }
    if (
      (a.optic === "Spectrometer" || a.optic === "Shack") &&
      measurement() !== "AO spectral OCT"
    ) {
      addControls(
        '<button class="link" id="showAO">Show AO spectral OCT</button>',
      );
      button("showAO").onclick = () => chooseMeasurement("AO spectral OCT");
    }
    if (a.optic === "Galvo") galvoControls(a);
    if (a.optic === "Grating") setting(a, "grooves", "Groove density", "/mm");
    if (a.optic === "Slit") setting(a, "slitUm", "Slit width", "µm");
    if (a.optic === "Camera") setting(a, "pixelUm", "Pixel pitch", "µm", "0.1");
    if (
      (a.optic === "TimeCamera" || a.optic === "Bucket") &&
      measurement() !== "Ghost image"
    ) {
      addControls(
        '<button class="link" id="showGhost">Show ghost image</button>',
      );
      button("showGhost").onclick = () => chooseMeasurement("Ghost image");
    } else if (a.optic === "TimeCamera") {
      addControls(
        '<button class="link" id="matchDelay">Match path delay</button><small>Delay centers the coincidence window on the bucket arrival time relative to the camera. A wider window accepts more unrelated photons.</small>',
      );
      button("matchDelay").onclick = () =>
        edit({
          ...a,
          delayPs: clamp(Math.round(ghostDelay), ...settingLimits.delayPs),
        });
      setting(a, "delayPs", "Delay", "ps");
      setting(a, "gatePs", "Coincidence window", "ps");
      setting(a, "exposureS", "Exposure", "s");
    }
    if (a.optic === "GhostLeaf") {
      addControls(
        `<label class="control">Leaf<select id="ghostLeaf"><option value="sorghum">Sorghum</option><option value="fern">Rabbit’s foot fern</option></select></label>
        <small>Move the leaf in its holder. Bright spots may be stomata, tiny pores that let more infrared light through.</small>`,
      );
      bindSelect("ghostLeaf", a.sorghum ? "sorghum" : "fern", (v) =>
        edit({ ...a, sorghum: v === "sorghum" }),
      );
      setting(a, "leafYUm", "Leaf Y", "µm");
      setting(a, "leafXUm", "Leaf X", "µm");
    }
    if (a.optic === "SPDC")
      addControls(
        "<p>A 401 nm pump drives spontaneous parametric down-conversion in the crystal. The output filter rejects the pump. The visible and infrared beams show the paths of photon pairs with enhanced brightness.</p>",
      );
    if (a.optic === "Diffuser")
      setting(a, "scatterDeg", "Scatter half-angle", "°", "0.1");
  } else if (mirror) mirrorControls(a);
  else if (a.role === "Sample") sampleControls(a);
  else if (a.role === "Beam splitter") {
    addControls(
      `<label class="option"><input type="checkbox" id="glassCube" ${a.glassCube ? "checked" : ""}> Include glass delay</label><p>${cubeWidthMm} mm of crown glass per pass at normal incidence.</p>`,
    );
    input("glassCube").onchange = () =>
      edit({ ...a, glassCube: input("glassCube").checked });
  } else if (a.optic === "ND") densityControls(a);
  else if (a.optic === "Isolator")
    addControls(
      "<p>Light travels toward OUT. The ideal isolator blocks the reverse beam.</p>",
    );
  else if (a.role === "Balanced detector")
    addControls(
      `<p>Ref. ${balancedReceiver.id} · Two Ø${2 * balancedReceiver.radiusMm} mm silicon inputs at ${balancedReceiver.spacingMm} mm spacing. ${balancedReceiver.bandNm.join("–")} nm · ${balancedReceiver.bandwidthMhz} MHz</p><p>Use the reference arm mirrors to overlap the beams. Then center each spot with the output mirrors. The path lengths start at the last beam splitter.</p>`,
    );
  else if (a.role === "Screen") screenControls(a);
  panel.querySelectorAll<HTMLButtonElement>("[data-knob]").forEach((b) => {
    b.onclick = () => view.showKnob(b.dataset.knob as Knob);
  });
  view.markKnob();
  panel.querySelectorAll<HTMLButtonElement>("[data-part]").forEach((b) => {
    b.onclick = () => replacements(b.dataset.part!);
    b.onmouseenter = () => view.highlight(b.dataset.part!);
    b.onmouseleave = () => view.highlight(openPartKey);
  });
  if (plate) return;
  for (const id of ["x", "y"]) {
    const field = input(id);
    field.onchange = () => {
      const value = field.valueAsNumber;
      if (!Number.isFinite(value)) return inspect();
      const next = snap(
        a,
        id === "x" ? value : a.xMm,
        id === "y" ? value : a.yMm,
        project.table,
        "fine",
      );
      edit(next);
      if (next[id === "x" ? "xMm" : "yMm"] !== Number(value.toFixed(3)))
        notice("Position limited by the table edge.");
    };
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
    notice(
      `The slide adapter supports center heights from ${r.min} to ${r.max} mm.`,
    );
    return;
  }
  inspect();
  view.update(a);
  menu("Height out of range");
  addMenu(
    `<p>This post reaches ${r.min}–${r.max} mm. Choose a different post or use the nearest height.</p>`,
  );
  const option = (name: string, next: Assembly) =>
    addRow({
      name,
      detail: `Set height to ${next.heightMm} mm`,
      action: () => edit(next),
    });
  const next = fitSupport(b);
  if (travel(next).fits)
    option(`Use ${next.post} mm post and ${next.postHolder} mm holder`, next);
  option("Keep current post", { ...b, heightMm: r.height });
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
        const id = stage ? "travel" : key;
        const range = rangeFor(id);
        input(id).value = range.value = stage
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
  const release = () => {
    el.onpointermove = el.onpointerup = el.onpointercancel = null;
    el.releasePointerCapture(e.pointerId);
    cancelDrag = undefined;
  };
  cancelDrag = () => {
    release();
    if (next !== start) {
      view.update(start);
      inspect();
    }
  };
  el.onpointermove = (p) => {
    if (click && Math.hypot(p.clientX - e.clientX, p.clientY - e.clientY) < 4)
      return;
    click = undefined;
    const candidate = preview(p);
    if (unchanged(candidate, next)) return;
    next = candidate;
    const problem = placementProblem(next);
    notice(problem);
    if (problem) return;
    view.update(next);
    const plate = cageSlide(next, project.assemblies);
    if (plate && input("plate")) {
      input("plate").value = input("plateRange").value = String(plate.value);
      return fill(input("plateRange"));
    }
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
    release();
    if (click) click();
    else if (next !== start) edit(next);
  };
  el.onpointercancel = cancelDrag;
}
function stepAssembly(direction: Direction, fine: boolean) {
  const a = current();
  edit(
    nudge(a, direction, fine, project.table, cageSlide(a, project.assemblies)),
  );
}
function moveAssembly(e: PointerEvent, direction?: Direction) {
  const a = current();
  const slide = cageSlide(a, project.assemblies);
  const axis = slide?.direction ?? direction?.axis;
  const start = view.point(e, 0, axis);
  if (!start) return;
  const move = translation(a, start, project.table, slide);
  drag(
    e,
    a,
    (event) => {
      const q = view.point(event, 0, axis);
      return q ? move(q, event.shiftKey) : a;
    },
    direction ? () => stepAssembly(direction, e.shiftKey) : undefined,
  );
}
for (const { button, direction } of view.moveArrows) {
  button.onpointerdown = (e: PointerEvent) => {
    if (placing || cancelDrag || e.button !== 0) return;
    e.preventDefault();
    moveAssembly(e, direction);
  };
  button.onclick = (e: MouseEvent) => {
    if (!e.detail) stepAssembly(direction, e.shiftKey);
  };
}
let canvasPress: PointerEvent | undefined;
let panned = false;
canvas.addEventListener(
  "pointerdown",
  (e) => {
    panned = false;
    canvasPress = e.button === 2 ? e : undefined;
    close();
    if (e.button !== 0) return;
    if (placing) {
      e.stopImmediatePropagation();
      position(e, true);
      return;
    }
    const { index: i, knob } = view.hit(e);
    if (i === -1) {
      if (e.isPrimary) canvasPress = e;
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
// OrbitControls cancels the browser menu. Only let it do that after a pan.
canvas.addEventListener(
  "contextmenu",
  (e) => {
    if (!panned || e.button !== 2) e.stopImmediatePropagation();
  },
  true,
);
canvas.addEventListener("pointerup", (e) => {
  const start = canvasPress;
  canvasPress = undefined;
  if (e.button !== 0 || start?.pointerId !== e.pointerId) return;
  const { index, screw } = view.hit(e);
  if (screw && view.hit(start).screw === screw) {
    view.recoverScrew(screw, e);
    notice("Finally got the screw out of there!");
  } else if (index === -1 && current()) inspectPart(-1);
});
canvas.addEventListener("pointermove", (e) => {
  if (
    canvasPress &&
    Math.hypot(
      e.clientX - canvasPress.clientX,
      e.clientY - canvasPress.clientY,
    ) > 5
  ) {
    panned = canvasPress.button === 2;
    canvasPress = undefined;
  }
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
    localStorage.setItem("viopta.mode", real ? "realistic" : "fast");
  } catch {}
}
decorate();
const root = document.documentElement;
let background = "";
try {
  const saved =
    localStorage.getItem("viopta.background") ??
    localStorage.getItem("viota.background");
  if (saved && /^#[\da-f]{6}$/i.test(saved)) background = saved;
} catch {}
function applyTheme() {
  const dark = root.dataset.theme === "dark";
  button("theme").setAttribute("aria-pressed", String(dark));
  button("theme").title = dark
    ? "Switch to light theme"
    : "Switch to dark theme";
  view.setTheme(dark, background);
}
applyTheme();
button("theme").onclick = () => {
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  applyTheme();
  try {
    localStorage.setItem("viopta.theme", root.dataset.theme);
  } catch {}
};
function backgroundControls() {
  const colors = [
    ["White", "#ffffff"],
    ["Gray", "#858b92"],
    ["Slate", "#263748"],
    ["Black", "#000000"],
  ];
  addMenu(`<div id="backgrounds" role="group" aria-label="3D background">
    <button data-color="" title="Use the theme gradient">Auto</button>
    ${colors.map(([name, color]) => `<button data-color="${color}" title="${name}" aria-label="${name}" style="background:${color}"></button>`).join("")}
    <label title="Choose a custom background color"><input id="customColor" type="color" aria-label="Custom background color">Custom</label>
  </div>`);
  const custom = input("customColor");
  const swatches = popup.querySelectorAll<HTMLButtonElement>("[data-color]");
  function markColor() {
    custom.value = background || "#707981";
    swatches.forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.color === background)),
    );
    custom.parentElement!.classList.toggle(
      "active",
      !!background && !colors.some(([, color]) => color === background),
    );
  }
  function chooseColor(color: string) {
    background = color;
    markColor();
    applyTheme();
    try {
      localStorage.setItem("viopta.background", color);
    } catch {}
  }
  swatches.forEach((b) => (b.onclick = () => chooseColor(b.dataset.color!)));
  custom.oninput = () => chooseColor(custom.value);
  markColor();
}

function tableMenu() {
  cancelPlacement();
  menu("Table and background");
  backgroundControls();
  const { table } = project;
  const { pitch } = table;
  const [min, max] = tableLimits;
  const presets = [
    [300, 300],
    [450, 300],
    [600, 300],
    [defaultTable.width, defaultTable.depth],
    [600, 600],
    [900, 600],
    [1200, 600],
    [1200, 900],
    [1500, 1000],
    [1800, 1200],
    [2400, 1200],
  ];
  addMenu(`<form id="tableForm">
    <label for="preset">Table size</label>
    <select id="preset">${presets.map(([w, d]) => `<option value="${w},${d}">${w} × ${d} mm</option>`).join("")}<option value="">Custom</option></select>
    <div class="pair">${control("tableWidth", "Width", table.width)}${control("tableDepth", "Depth", table.depth)}</div>
    <small id="tableHint" role="status"></small>
    <button class="primary">Apply size</button>
  </form>`);
  const width = input("tableWidth"),
    depth = input("tableDepth");
  for (const field of [width, depth]) {
    field.min = String(min);
    field.max = String(max);
    field.step = String(pitch);
    field.required = true;
  }
  const preset = select("preset");
  const form = popup.querySelector("form")!;
  const hint = byId("tableHint");
  const apply = form.querySelector("button")!;
  function previewSize() {
    const w = width.valueAsNumber,
      d = depth.valueAsNumber;
    const key = `${w},${d}`;
    preset.value = presets.some((p) => p.join() === key) ? key : "";
    const size = { width: w, depth: d, pitch };
    const valid = validDimension(w) && validDimension(d);
    const fit = valid && fitLayout(project.assemblies, size);
    hint.className = fit ? "" : "warn";
    hint.textContent = !valid
      ? `Use ${min}–${max} mm in ${pitch} mm steps.`
      : !fit
        ? "The assemblies won’t fit. Choose a larger table."
        : fit.dx || fit.dy
          ? `Shift all assemblies by ${[fit.dx && "−" + fit.dx + " mm in X", fit.dy && "−" + fit.dy + " mm in Y"].filter(Boolean).join(" and ")} to fit.`
          : `M6 · ${pitch} mm grid · ${w / pitch} × ${d / pitch} holes`;
    apply.disabled = !fit || (w === table.width && d === table.depth);
    if (fit) return { ...project, table: size, assemblies: fit.assemblies };
  }
  width.oninput = depth.oninput = previewSize;
  preset.onchange = () => {
    if (!preset.value) return width.select();
    [width.value, depth.value] = preset.value.split(",");
    previewSize();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const next = previewSize();
    if (!next || apply.disabled) return;
    commit(next);
    view.frame("3D", true);
  };
  previewSize();
}
button("tableSize").onclick = button("tableSettings").onclick = tableMenu;
const guides: Record<Example, [string, string]> = {
  "Adaptive optics OCT": [
    "A fiber coupler splits broadband light between a folded reference and a model eye. The spectrometer records fringes from their returns. Each spectrum gives one depth profile. Scanning across the film and retina builds the cross section.",
    "Select SLD and compare the film at 20 and 40 nm bandwidth. Switch to Laser / WFS to remove and reapply mirror correction, then return to OCT. Based on B. Matthias (2019), Fig. 5.20, p. 103.",
  ],
  Polarization: [
    "The plot traces the electric field just before the polarizing splitter. Detector 1 receives horizontal light (H). A mirror sends vertical light (V) to detector 2. Both read 2.5 mW when the field is tilted at 45°.",
    "Try 0°, 22.5° and 45° on the half-wave plate. Then set the quarter-wave plate to 45° and turn the half-wave plate again. The field now traces a circle and both detectors stay equal.",
  ],
  Michelson: [
    "A beam splitter sends light to two mirrors. The returning waves overlap on the screen. Their different curvatures produce rings where the waves reinforce each other.",
    "Turn a mirror knob to tilt the fringes, or move the stage to shift the rings. Add a quarter-wave plate in one arm and set its fast axis to 45° to hide the rings. Enable the screen’s linear analyzer at 45° to bring them back.",
  ],
  "Swept-source OCT": [
    "A laser sweeps through wavelengths. Light returning from the sample interferes with a reference beam. Subtracting the two detector signals reveals a beat pattern that encodes depth.",
    "Move the reference stage and watch the depth peak shift.",
  ],
  "Swept-source OCT 2": [
    "Light scatters from different depths in a leaf. A balanced detector compares two complementary outputs as the laser sweeps. The peaks show optical distances relative to the reference arm.",
    "Adjust the neutral density filter to change the reference power.",
  ],
  "Line-field OCT": [
    "A cylindrical lens illuminates a line on a leaf. A grating spreads the returning interference signal by wavelength across one camera axis. The other axis records position along the line. Each spectrum gives a depth profile.",
    "Turn the galvo to scan across the leaf. Try a water-infiltrated leaf with an 8 mm beam. Select Sample lens and change Y from 162.36 to 162.2 mm to focus deeper.",
  ],
  "Confocal microscope": [
    "A focused laser excites fluorescent labels in the sample. The dichroic separates the emitted light from the excitation beam. A pinhole rejects out-of-focus light as the spot scans the image.",
    `Open the pinhole to collect more out-of-focus light. To compare cell outlines with chlorophyll, choose ${specimens.mature} on the XYZ stage, then Add second channel.`,
  ],
  "Optical tweezers": [
    "An objective focuses a laser into a suspension of beads. The intensity gradient pulls a bead toward the focus. The camera tracks its motion as the stage moves the fluid.",
    "Click a bead to bring it to the focus, then move the stage.",
  ],
  "Quantum ghost imaging": [
    "A 401 nm pump creates photon pairs in a crystal. The 1527 nm photon probes the leaf. Its detector only records when it arrives. A camera records the time and position of its 543 nm partner, which never touches the leaf.",
    "The bright spots on the simulated sorghum leaf may be stomata. Compare raw counts with corrected transmission. Under Timing, widen the window from 500 to 15,000 ps to see more chance matches.",
  ],
};
function exampleProject(name: Example): Project {
  return {
    table: exampleTable(name),
    beamHeightMm: defaultHeightMm,
    assemblies: exampleLayout(name),
    measurement: examples[name],
    example: name,
  };
}
function example(name?: Example) {
  showProject(name ? exampleProject(name) : (project.workspace ?? project));
}
function showProject(next: Project) {
  cancelDrag?.();
  cancelPlacement();
  suggestions = true;
  const name = next.example;
  resetTrap();
  select("ghostMode").value = "transmission";
  const initial = name && examples[name];
  if (initial === "Polarization") details("meters").open = true;
  if (initial === "Confocal image") select("scanGain").value = "1";
  view.detector.reset();
  selected = next.assemblies.findIndex((a) => {
    if (initial === "Polarization") return a.optic === "HalfWave";
    if (initial === "AO spectral OCT") return a.optic === "DM";
    if (initial === "Ghost image") return a.optic === "TimeCamera";
    if (initial === "Line-field OCT") return a.optic === "Galvo";
    if (initial === "Trap camera") return a.kit === "stage";
    if (initial === "OCT signal") return foldMirror(a);
    if (initial === "Confocal image") return a.optic === "Slide";
    return true;
  });
  if (selected < 0 && next.assemblies.length) selected = 0;
  commit(name ? { ...next, workspace: project.workspace ?? project } : next);
  view.resetScrews();
  panel.parentElement!.scrollTop = 0;
  const active = measurement();
  if (active !== "Off")
    measurementPanel(active).open = canvas.clientWidth >= 640;
  view.frame(
    "3D",
    isDemo() || next.assemblies.length > 1 || next.table !== defaultTable,
  );
}
const toolbarExamples = {
  demo: "Michelson",
  oct: "Swept-source OCT",
  confocal: "Confocal microscope",
  ghostDemo: "Quantum ghost imaging",
} as const;
for (const [id, name] of Object.entries(toolbarExamples))
  button(id).onclick = () => example(isDemo() ? undefined : name);
button("leafOct").onclick = () => example("Swept-source OCT 2");
button("lineOct").onclick = () => example("Line-field OCT");
button("aoDemo").onclick = () => example("Adaptive optics OCT");
button("tweezers").onclick = () => example("Optical tweezers");
button("polarDemo").onclick = () => example("Polarization");
for (const reset of resets) reset.onclick = () => example(project.example);
button("toggleLaser").onclick = () => {
  const a = project.assemblies.find((a) => a.kit === "laser");
  if (!a) return;
  const power = a.trapMw ?? kitDefaults.trapMw;
  updatePart(a, {
    ...a,
    trapMw: power || kitDefaults.trapMw,
    laserOff: !!power && !a.laserOff,
  });
};
trapControls((next) => {
  const stage = project.assemblies.find((a) => a.kit === "stage");
  if (!stage) return;
  const problem = placementProblem(
    next,
    project.assemblies.filter((a) => a !== stage),
  );
  if (problem) return notice(problem);
  updatePart(stage, next);
});
for (const enlarge of [
  button("enlargeScan"),
  button("ghostZoom"),
  button("lineZoom"),
  button("aoZoom"),
])
  enlarge.onclick = () =>
    enlarge.setAttribute(
      "aria-pressed",
      String(enlarge.getAttribute("aria-pressed") !== "true"),
    );
byId("rawFrame").onclick = () => button("lineZoom").click();
button("sampleLens").onclick = () =>
  inspectPart(Number(button("sampleLens").value));
button("examples").onclick = () => {
  cancelPlacement();
  menu("Examples");
  for (const name of Object.values(toolbarExamples))
    addRow({ name, detail: "", action: () => example(name) });
};
const beamSize = input("beamSize");
beamSize.min = String(diameterLimits[0]);
beamSize.max = String(diameterLimits[1]);
bindRange(
  beamSize,
  (diameterMm) => {
    byId("diameter").textContent = diameterMm + " mm";
    const source = emitter()!;
    view.previewLight(project.assemblies.indexOf(source), {
      ...lightFor(source),
      diameterMm,
    });
  },
  (diameterMm) => {
    const source = emitter()!;
    updatePart(source, {
      ...source,
      light: { ...lightFor(source), diameterMm },
    });
  },
);
button("realistic").onclick = () => mode(true);
button("fast").onclick = () => mode(false);
button("undo").onclick = button("fileUndo").onclick = () =>
  history(past, future);
button("redo").onclick = button("fileRedo").onclick = () =>
  history(future, past);
const fileMenu = byId("fileMenu");
fileMenu.onclick = () => fileMenu.hidePopover();
button("newProject").onclick = () => {
  showProject({
    table: defaultTable,
    beamHeightMm: defaultHeightMm,
    assemblies: [],
  });
};
button("measure").onclick = measureMenu;
const projectFile = input("projectFile");
button("openProject").onclick = () => projectFile.click();
projectFile.onchange = async () => {
  const file = projectFile.files?.[0];
  if (!file) return;
  projectFile.value = "";
  if (file.size > 32 * 1024 * 1024)
    return notice("File too large. Choose a viopta project under 32 MB.");
  let next: Project;
  try {
    next = parseProject(await file.text());
  } catch (error) {
    notice(
      error instanceof Error && !(error instanceof SyntaxError)
        ? error.message
        : "Could not read the file. Choose a viopta project (.viopta.json).",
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
  downloadText(name + ".viopta.json", serializeProject(project));
};
button("plan").onclick = () => {
  cancelPlacement();
  menu("Assembly plan");
  const plan = assemblyPlan(project);
  const { steps, rows, warnings } = plan;
  if (!steps.length) return addMenu("<p>Add a part to start your plan.</p>");
  addMenu(
    '<button class="primary" id="drawing">Top view · SVG</button><button id="bom">Parts list · CSV</button><p>Quantities include required mounting hardware. Kit parts include their internal hardware. Verify threads, screw lengths and clearances before assembly.</p>',
  );
  button("drawing").onclick = () =>
    downloadText("viopta-layout.svg", drawing(plan), "image/svg+xml");
  button("bom").onclick = () =>
    downloadText("viopta-parts.csv", csv(rows), "text/csv;charset=utf-8");
  if (warnings.length) {
    addMenu("<h3>Check before assembly</h3>");
    for (const warning of warnings)
      addMenu('<p class="warn">' + warning + "</p>");
  }
  addMenu(
    "<h3>Assembly order</h3><p>Set each base on the grid. Secure the supports, then fit the optics. Check stage travel before alignment.</p>",
  );
  for (const s of steps)
    addRow({
      name: s.number + ". " + s.name,
      detail: s.position + "<br>" + s.turn,
      action: () => {
        close();
        inspectPart(s.number - 1);
        view.frame();
      },
    });
};
button("save").onclick = view.saveImage;
button("add").onclick = () => catalog();
button("beam").onclick = () => beamHeight();
button("info").onclick = () => document.querySelector("dialog")!.showModal();
const moreMenu = byId("moreMenu");
moreMenu.onbeforetoggle = () => {
  details("experimental").open = false;
};
moreMenu.addEventListener(
  "click",
  (e) => {
    if ((e.target as Element).closest("button")) moreMenu.hidePopover();
  },
  true,
);
button("moreTable").onclick = tableMenu;
button("moreInfo").onclick = button("info").onclick;
button("firstPerson").onclick = (event) => {
  cancelDrag?.();
  cancelPlacement();
  close();
  notice();
  firstPerson({
    touch: mobile || ("pointerType" in event && event.pointerType === "touch"),
    project: () => project,
    notice,
    selected,
    select: inspectPart,
    place: edit,
    problem: placementProblem,
  });
};
button("walkStart").onclick = button("firstPerson").onclick;
if (mobile) {
  for (const id of ["toggleInspector", "moreViews"] as const) {
    const toggle = button(id);
    expand(id, false);
    toggle.onclick = () =>
      expand(id, toggle.getAttribute("aria-expanded") !== "true");
  }
  byId("viewOptions").append(button("beam"), button("paths"));
  byId("viewOptions").onclick = (e) => {
    if (!(e.target as Element).closest("#in, #out")) expand("moreViews", false);
  };
}

button("frame").onclick = () => view.frame();
button("fit").onclick = () => view.frame("Top", true);
button("in").onclick = () => view.zoom(1.2);
button("out").onclick = () => view.zoom(1 / 1.2);
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-view]"))
  b.onclick = () =>
    view.frame(b.dataset.view, isDemo() || measurement() !== "Off");
document.addEventListener("pointerdown", (e) => {
  if (
    mobile &&
    !byId("viewOptions").hidden &&
    !(e.target as Element).closest("#moreViews, #viewOptions")
  )
    expand("moreViews", false);
  if (
    !popup.contains(e.target as Node) &&
    !(e.target as Element).closest("[data-part], #theme")
  )
    close();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    expand("moreViews", false);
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
  if (cancelDrag || document.querySelector("header :popover-open")) return;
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
    stepAssembly(direction, e.shiftKey);
  }
});
let realistic = true;
try {
  realistic =
    (localStorage.getItem("viopta.mode") ??
      localStorage.getItem("viota.mode")) !== "fast";
} catch {}
view.prepareScan(exampleProject("Confocal microscope"));
mode(realistic);
if (mobile) measurementPanel(measurement()).open = false;
refresh();
view.resetScrews();
view.frame("3D", isDemo());
