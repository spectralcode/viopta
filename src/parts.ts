import {
  adapter,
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
import { kit } from "./kit.ts";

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
        name: name + " × " + count,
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
