import { fineStepMm } from "./catalog";
import { icon } from "./icons";
import { isKnob, knobs, type Knob } from "./knobs";

export const byId = (id: string) => document.getElementById(id)!;
export const button = (id: string) => byId(id) as HTMLButtonElement;
export const input = (id: string) => byId(id) as HTMLInputElement;
export const select = (id: string) => byId(id) as HTMLSelectElement;
export const details = (id: string) => byId(id) as HTMLDetailsElement;

export function downloadText(
  name: string,
  text: string,
  type = "application/json",
) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function bindSelect(
  id: string,
  value: string | number,
  change: (v: string) => void,
) {
  const field = select(id);
  field.value = String(value);
  field.onchange = () => change(field.value);
}

export function numberField(
  id: string,
  label: string,
  value: number,
  unit = "mm",
) {
  return `<label class="number">${label.length === 1 ? "<b>" + label + "</b>" : ""}<input id="${id}" type="number" aria-label="${label}" value="${value}" step="${id === "x" || id === "y" ? fineStepMm : 0.1}">${unit}</label>`;
}

export function knobButton(key: Knob) {
  return `<button data-knob="${key}" title="Show circular arrows on the knob">${icon("rotate")}${knobs[key].label}</button>`;
}
export function control(id: string, label: string, value: number, unit = "mm") {
  const caption = isKnob(id)
    ? knobButton(id)
    : `<label for="${id}">${label}</label>`;
  return `<div class="control">${caption}${numberField(id, label, value, unit)}</div>`;
}

export function slider(
  id: string,
  label: string,
  value: number,
  min: number,
  max: number,
  unit: string,
) {
  return `${control(id, label, value, unit)}<input aria-label="Slide ${label.toLowerCase()}" id="${id}Range" type="range" min="${min}" max="${max}" step="0.1" value="${value}">`;
}
export function fill(slider: HTMLInputElement) {
  slider.style.setProperty(
    "--fill",
    (100 * (+slider.value - Number(slider.min))) /
      (Number(slider.max) - Number(slider.min)) +
      "%",
  );
}

// Update the preview continuously, but record only the final value in history.
export function bindRange(
  range: HTMLInputElement,
  preview: (value: number) => void,
  commit: (value: number) => void,
) {
  fill(range);
  range.oninput = () => {
    fill(range);
    preview(range.valueAsNumber);
  };
  range.onchange = () => commit(range.valueAsNumber);
}
