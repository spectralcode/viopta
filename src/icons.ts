const icons: Record<string, string> = {
  trophy:
    "M6 3h12v5a6 6 0 0 1-12 0V3M6 5H2v1a6 6 0 0 0 6 6m10-7h4v1a6 6 0 0 1-6 6m-4 2v5m-4 2h8",
  beam: "M3 9h5v6H3zM8 12h13M11 8l10-3m-10 11 10 3",
  undo: "M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2",
  redo: "m15 5 6 6-6 6m6-6H10a6 6 0 0 0-6 6v2",
  moon: "M20.8 13.5A9 9 0 0 1 10.5 3.2a9 9 0 1 0 10.3 10.3Z",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
  bolt: "M14 2 4 14h7l-1 8 10-12h-7z",
  folder: "M3 19V5h7l2 3h8v3M3 19l3-8h16l-3 8z",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  signal: "M2 12h5l3-9 4 18 3-9h5",
  camera:
    "M3 6.5h4L9 4h6l2 2.5h4q1 0 1 1v12q0 1-1 1H3q-1 0-1-1v-12q0-1 1-1M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  plus: "M12 5v14M5 12h14",
  move: "M2 9.5h11V5l9 7-9 7v-4.5H2Z",
  minus: "M5 12h14",
  cube: "M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10",
  height: "M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4M3 3h2m-2 18h2",
  frame: "M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M9 12a3 3 0 1 1 6 0 3 3 0 1 1-6 0",
  table: "M3 5h18v14H3zM7 9h.1M12 9h.1M17 9h.1M7 15h.1M12 15h.1M17 15h.1",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  orbit: "M8 5a8 8 0 1 1-3 10M6 4l1 4 4-2M3 10c-6 8 22 4 19-2",
  jump: "M4 21h16M12 17V3M6 9l6-6 6 6",
  crouch: "M4 21h16M12 3v13M6 10l6 6 6-6",
  pan: "M12 2v20M2 12h20M9 5l3-3 3 3m-6 14 3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3",
  mouse: "M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM12 6v5",
  copy: "M9 9h12v12H9zM15 5V3H3v12h2",
  bin: "M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7",
  next: "m9 6 6 6-6 6",
  back: "m15 6-6 6 6 6",
  close: "M6 6l12 12M6 18 18 6",
  swap: "M3 8h17l-4-4m5 12H4l4 4",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.4",
  check: "M4 13l5 5L20 6",
  down: "m6 9 6 6 6-6",
  more: "M5 12h.2M12 12h.2M19 12h.2",
  aim: "M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 2v5m0 10v5M2 12h5m10 0h5",
  rotate: "M5 9V3m0 6h6M5 9a8 8 0 1 1 .5 7",
};
export function icon(name: string) {
  return `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="${icons[name]}"/></svg>`;
}
export function decorate() {
  document.querySelectorAll<HTMLElement>("[data-icon]").forEach((el) => {
    el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon!));
    delete el.dataset.icon;
  });
}
