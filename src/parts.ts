import {
  adapter,
  tableAnchors,
  tableHole,
  footprint,
  footprintOffset,
  degrees,
  bases,
  balancedReceiver,
  centeredMirror,
  defaultFocalLengthMm,
  diodeRadiusMm,
  foldMirror,
  focalLength,
  holders,
  isDetector,
  isPlate,
  isObjective,
  postToFocusMm,
  micrometer,
  optics,
  posts,
  screenWidthMm,
  fitSupport,
  travel,
  title,
  washer,
  type Assembly,
  type Base,
  type Optic,
} from "./catalog.ts";
import { description } from "./channels.ts";
import { defaults, lightFor, output } from "./source.ts";
import { kit, cageSlide, rodSupport } from "./kit.ts";
import type { Project } from "./project.ts";

export const baseList = Object.keys(bases) as Base[];
// All three plates use the same glass disk and rotation mount.
export const previewKey = (id: string) => (isPlate(id) ? "HalfWave" : id);
export const opticList = Object.keys(optics) as Optic[];

export function partOwner(items: Assembly[], index: number, key: string) {
  return (key === "stage" || key === "stageMm") &&
    items[index]?.role === "Reference 2"
    ? items.findIndex((a) => a.role === "Reference 1")
    : index;
}

export const previewPart = (a: Assembly, key: string) =>
  key !== "head" ? key : a.role === "Balanced detector" ? "optic" : "mount";

// A loose part looks the same on every assembly that uses it.
export function previewId(a: Assembly, part: string) {
  if (
    a.optic === "Galvo" &&
    a.verticalScan &&
    (part === "mount" || part === "optic")
  )
    return "Vertical galvo " + part;
  const stage = a.stageMm !== undefined;
  switch (part) {
    case "optic":
      if (a.optic === "GhostLeaf" && !a.sorghum) return "Fern leaf";
      if (a.optic === "Source") {
        const light = lightFor(a);
        const { wavelengthNm: nm, diameterMm: d } = light;
        if (!output(light)) return "Source off " + nm;
        if (nm !== defaults.wavelengthNm || d !== defaults.diameterMm)
          return `Source ${nm} ${d}`;
      }
      if (a.optic === "Generic" && focalLength(a) !== defaultFocalLengthMm)
        return "Generic " + focalLength(a);
      if (a.bandNm) return a.optic + " " + a.bandNm.join("-");
      return previewKey(a.optic ?? a.role!);
    case "mount":
      return (
        "Mount " +
        (a.optic ? optics[a.optic].mount : a.role) +
        (centeredMirror(a) ? " centered" : "")
      );
    case "stage":
      return foldMirror(a) ? "Shared stage" : "Stage";
    case "post":
      return "Post " + a.post + (a.optic || a.role ? "" : " bare");
    case "postHolder":
      return "Holder " + a.postHolder;
    case "base":
      return a.base + (!a.post ? " bare" : stage ? " stage" : "");
    default:
      return part + (stage ? " stage" : a.optic === "Slide" ? " slide" : "");
  }
}

type Part = {
  key: string;
  name: string;
  id: string;
  quantity?: number;
  details?: string;
  focus?: string;
};
export function partList(a: Assembly) {
  if (a.custom) {
    const { width, depth, vertices } = a.custom;
    return [
      {
        key: "base",
        name: title(a),
        id:
          [width, depth, a.heightMm]
            .map((n) => Number(n.toFixed(3)))
            .join(" × ") + " mm",
        details:
          (vertices ? "Imported STL" : "Custom block") +
          " · Opaque mechanical part. Verify mounting and thread clearance.",
      },
    ] as Part[];
  }

  if (a.kit) {
    const { name, reference } = kit[a.kit];
    return [
      {
        key: "kit",
        name,
        id: "Ref. " + reference,
        details: "Portable tweezers · Compatibility reference\n" + reference,
      },
    ];
  }
  const parts: Part[] = [];
  const onStage = a.stageMm !== undefined;
  const slide = a.optic === "Slide";
  const stage = onStage
    ? "The base holds the post across the carriage. Two recessed M6 screws secure the stage to the table.\nAdjust the micrometer to move the mirror."
    : undefined;
  if (a.role && !a.optic) {
    const head = (id: string, details: string) =>
      parts.push({ key: "head", name: title(a), id, details });
    if (a.role === "Screen")
      head(
        `${screenWidthMm} mm screen`,
        "Use Measure → Interferogram to inspect the screen. Scroll to zoom in on fringes.",
      );
    else if (a.leaf)
      head(
        "Scattering leaf",
        "Synthetic leaf section with two surfaces and distributed internal backscatter. Select the sample to change depth and collected return.",
      );
    else if (a.role === "Sample")
      head(
        "Single reflector",
        "A single reflecting surface moves along the sample arm. Depth is measured in air.",
      );
    else if (a.role === "Balanced detector")
      head(
        "Ref. " + balancedReceiver.id,
        `Two Ø${2 * balancedReceiver.radiusMm} mm silicon inputs, ${balancedReceiver.spacingMm} mm apart. Aim the two outputs of the recombiner at the + and − ports. The ${balancedReceiver.bandwidthMhz} MHz receiver subtracts their signals.`,
      );
    else if (isDetector(a))
      head(
        `Balanced pair · Ø${2 * diodeRadiusMm} mm`,
        "The two matched heads feed a single balanced photodetector. The receiver subtracts the − channel from the + channel.",
      );
    else
      head(
        "50/50 cube",
        "A 50/50 cube splits or recombines beams. Rotate it 90° to change the reflected direction.",
      );
  }
  if (a.optic) {
    const o = optics[a.optic];
    const micro = o.type === "Microscopy" || o.type === "Spectral";
    parts.push({
      key: "optic",
      name: micro || o.type === "Filter" ? o.name : o.type,
      id:
        a.optic === "Source"
          ? lightFor(a).wavelengthNm + " nm"
          : a.optic === "Generic"
            ? "Generic · " + focalLength(a) + " mm"
            : (micro && !isObjective(a.optic)) || o.type === "Filter"
              ? description(a)
              : "Ref. " + a.optic,
      focus: a.optic === "Source" ? "wavelengthNm" : undefined,
    });
    parts.push({
      key: "mount",
      name: slide ? "XYZ stage" : micro ? "Mount" : o.type + " mount",
      id: centeredMirror(a) ? o.mount + " · Offset plate" : o.mount,
      focus: slide ? "focusUm" : undefined,
      details: foldMirror(a)
        ? `Each mount sits on an offset plate that centers its mirror face over the post. Both posts ride on one ${adapter.width} × ${adapter.depth} × ${adapter.height} mm adapter with four 1/4-20 screws and flat washers.`
        : stage,
    });
  }
  if (a.post) {
    parts.push({ key: "post", name: "Post", id: `Ref. TR${a.post}/M` });
    parts.push({
      key: "postHolder",
      name: "Post holder",
      id: `Ref. PH${a.postHolder}/M`,
    });
  }
  if (onStage)
    parts.push({
      key: "stage",
      name: foldMirror(a) ? "Shared stage" : "Micrometer stage",
      id: `${2 * micrometer.limitMm} mm travel · Ref. ${micrometer.id}`,
      focus: "travel",
    });
  if (a.base !== "direct")
    parts.push({
      key: "base",
      name: "Base",
      id: "Ref. " + a.base,
      details: stage,
    });
  if (a.base !== "direct" || slide) {
    const count = slide ? 4 : 2;
    const hardware = (key: string, name: string, id: string, note: string) =>
      parts.push({
        key,
        name,
        quantity: count,
        id,
        details: `${id} · ${note}\nEach slot takes one screw and one flat washer under its head. Included with this assembly.`,
      });
    hardware(
      "washers",
      "Flat washers",
      onStage ? "1/4 in" : "M6 · ISO 7089",
      `Ø${washer.innerMm} mm bore · Ø${washer.outerMm} mm outside · ${washer.thicknessMm} mm thick`,
    );
    hardware(
      "screws",
      "Socket screws",
      onStage ? "1/4-20 × 3/4 in" : "M6 × 20 mm",
      onStage
        ? "Check thread engagement in the stage carriage."
        : "Check the available thread depth on your table.",
    );
  }
  return parts;
}

// Swap the mount with the optic. Offer singlets near the common focus,
// and keep a custom lens selectable after it has been placed manually.
const focusOptions = opticList.filter((id) => {
  const o = optics[id];
  return (
    isObjective(id) ||
    id === "Generic" ||
    (o.type === "Lens" && o.focalLengthMm === postToFocusMm)
  );
});
export function focusingChoices(a: Assembly) {
  const f = a.optic === "Generic" ? focalLength(a) : postToFocusMm;
  return opticList
    .filter((id) => id === a.optic || focusOptions.includes(id))
    .map((optic) => ({
      ...a,
      optic,
      focalLengthMm: optic === "Generic" ? f : undefined,
    }))
    .filter((b) => travel(b).fits);
}

export function alternatives(
  a: Assembly,
  key: string,
  focusing = false,
): Assembly[] {
  switch (key) {
    case "optic": {
      const choices = focusing ? focusingChoices(a) : [];
      const compatible = opticList
        .filter((id) => optics[id].mount === optics[a.optic!].mount)
        .filter((id) => !choices.some((b) => b.optic === id))
        .map((optic) => ({
          ...a,
          optic,
          bandNm: optic === a.optic ? a.bandNm : undefined,
        }));
      return [...choices, ...compatible];
    }
    case "post":
    case "postHolder":
      return [...(key === "post" ? posts : holders)]
        .sort((x, y) => x - y)
        .map((length) => ({ ...a, [key]: length }));
    case "base":
      return baseList
        .filter((base) => base !== "direct")
        .map((base) => fitSupport({ ...a, base }));
    case "mount":
      return baseList.map((base) => fitSupport({ ...a, base }));
    default:
      return [];
  }
}

// Preserve assembly order so parts, drawing labels and beam readings agree.
export function assemblyPlan({ assemblies, table }: Project) {
  const rows: {
    assembly: number;
    part: string;
    specification: string;
    quantity: number;
    supply: string;
  }[] = [];
  const warnings: string[] = [];
  const steps = assemblies.map((a, i) => {
    const number = i + 1;
    const add = (
      part: string,
      specification: string,
      quantity = 1,
      supply = "Required",
    ) => rows.push({ assembly: number, part, specification, quantity, supply });
    const warn = (reason: string) =>
      warnings.push(number + ". " + title(a) + " · " + reason);
    const shared = a.role === "Reference 2";
    const anchors = tableAnchors(a, table);
    const holes = anchors.flatMap(([x, y]) => tableHole(a, table, x, y) ?? []);
    if (!shared && holes.length !== anchors.length)
      warn(
        "Only " +
          holes.length +
          " of " +
          anchors.length +
          " table screws fit. Align the base.",
      );
    if (a.custom) warn("Check the fixture, fasteners and clearance.");
    if (a.kit && rodSupport[a.kit] && !cageSlide(a, assemblies))
      warn("Check the cage support and rod alignment.");
    if (a.post && !travel(a).fits) warn("Height exceeds post travel.");
    for (const p of partList(a)) {
      if (shared && p.key === "stage") continue;
      add(
        p.name,
        p.id,
        p.quantity,
        a.custom
          ? "Custom · verify fixture"
          : a.kit
            ? "Assembly with internal hardware"
            : a.role === "Screen"
              ? "Virtual screen · choose equivalent"
              : p.quantity
                ? "Included hardware"
                : "Required",
      );
    }
    if (!shared && a.stageMm !== undefined) {
      add("Recessed table screw", "M6 · verify length", 2);
      if (foldMirror(a)) {
        add(
          "Adapter plate",
          [adapter.width, adapter.depth, adapter.height].join(" × ") + " mm",
        );
        add("Socket screws", "1/4-20 × 3/4 in", 4);
        add("Flat washers", "1/4 in", 4);
      }
    }
    if (a.post) {
      add(
        "Holder fixing",
        a.base === "direct"
          ? "M6 stud · verify length"
          : "M6 screw · verify length",
        1,
        "Check thread and length",
      );
      if (a.base === "direct" && !foldMirror(a) && !tableHole(a, table, 0, 0))
        warn("Check the direct mount against the grid.");
    }
    if (a.kit === "stage") {
      add("Socket screws", "M6 · verify length", 10);
      add("Flat washers", "M6 · ISO 7089", 10);
      add("Socket screws", "M4 · verify length", 2);
      add("Flat washers", "M4", 2);
    }
    const base = degrees(a.baseRotationRad ?? 0);
    const shift = footprintOffset(a);
    const { width, depth } = footprint(a, a.baseRotationRad);
    const position =
      "X " + a.xMm + "   Y " + a.yMm + "   Z " + a.heightMm + " mm";
    const turn = "Base " + base + "°   Head " + degrees(a.rotationRad) + "°";
    const travelText =
      a.stageMm === undefined ? "" : "   Stage " + a.stageMm + " mm";
    return {
      number,
      name: title(a),
      position,
      turn: turn + travelText,
      base,
      shift,
      width,
      depth,
      holes,
      a,
    };
  });
  return { steps, rows, warnings };
}

export function drawing(project: Project) {
  const { width, depth, pitch } = project.table;
  const { steps, warnings } = assemblyPlan(project);
  const scale = Math.min(920 / width, 640 / depth);
  const right = 70 + width * scale,
    bottom = 100 + depth * scale;
  const height = bottom + 146 + steps.length * 26 + warnings.length * 24;
  const escape = (s: string) =>
    s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const text = (x: number, y: number, s: string) =>
    `<text x="${x}" y="${y}">${escape(s)}</text>`;
  const grid = pitch * scale;
  const parts = steps
    .map(({ a, base, width: w, depth: d, shift, holes, number }) => {
      const x = 70 + a.xMm * scale,
        y = bottom - a.yMm * scale;
      return `<g transform="translate(${x} ${y})">
    <rect transform="translate(${shift.x * scale} ${-shift.y * scale}) rotate(${-base})" x="${(-w * scale) / 2}" y="${(-d * scale) / 2}" width="${w * scale}" height="${d * scale}" stroke="#0e639c" fill="#0e639c" fill-opacity=".09"/>
    <g transform="rotate(${-base})">${holes.map((p) => `<circle cx="${p.x * scale}" cy="${-p.y * scale}" r="3"/>`).join("")}</g>
    <circle r="11" fill="#0e639c"/><text fill="white" text-anchor="middle" y="5">${number}</text></g>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1060" height="${height}" viewBox="0 0 1060 ${height}" font-family="Arial,sans-serif" font-size="15" fill="#18354b">
 <rect width="100%" height="100%" fill="white"/>
 <pattern id="grid" patternUnits="userSpaceOnUse" x="70" y="100" width="${grid}" height="${grid}"><circle cx="${grid / 2}" cy="${grid / 2}" r="1" fill="#b3c4ce"/></pattern>
 <text x="70" y="36" font-size="23" font-weight="bold">viopta · Assembly plan</text>
 ${text(70, 62, "Top view · " + pitch + " mm grid · Reserved space in blue · Origin at lower left · Angles counterclockwise from +X")}
 <rect x="70" y="100" width="${right - 70}" height="${bottom - 100}" fill="url(#grid)" stroke="#18354b"/>
 ${text((right + 70) / 2 - 25, 92, width + " mm")}<text transform="translate(48 ${(bottom + 100) / 2}) rotate(-90)">${depth} mm</text>
 ${parts}
 ${text(70, bottom + 34, "Set base position and angle first. Fit the listed supports and heads. Check height, fastener engagement and full travel.")}
 ${text(70, bottom + 60, "Z is the assembly reference height. Stacked anchors can share a label position. Check the coordinates below.")}
 ${steps
   .map(({ number, name, position, turn }, i) => {
     const y = bottom + 99 + 26 * i;
     return (
       text(70, y, number + ". " + name) +
       text(430, y, position) +
       text(714, y, turn)
     );
   })
   .join("")}
 <g fill="#9a4400">${warnings.map((s, i) => text(70, bottom + 120 + 26 * steps.length + i * 24, s)).join("")}</g>
 </svg>`;
}
