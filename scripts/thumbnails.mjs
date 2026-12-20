// Run from the browser console on the Vite dev server.
import {
  bases,
  defaultMirror,
  holders,
  optics,
  posts,
  standardAssembly,
  starters,
} from "../src/catalog.ts";
import {
  assemblyFor,
  examples,
  exampleLayout,
  instruments,
} from "../src/builder.ts";
import { partList, previewId, previewPart } from "../src/parts.ts";
import { secondChannel } from "../src/channels.ts";
import { draw, renderThumbnail } from "../src/view.ts";
import { tweezers } from "../src/kit.ts";

document.getElementById("realistic").click();
const images = {};
const preview = (assembly, part) =>
  renderThumbnail(assembly, part).toDataURL("image/webp", 0.94);
for (const id of Object.keys(optics))
  images[id] = preview(standardAssembly("BA1/M", id), "optic");
for (const [id, assembly] of starters) images[id] = preview(assembly);
for (const part of tweezers()) images[part.kit] = preview(part);
for (const id of Object.keys(instruments))
  images[id] = preview(
    assemblyFor(id, "BA1/M"),
    id === "Reference 1" ? "" : "optic",
  );

function parts(a) {
  if (a.kit || a.role === "Reference 2") return;
  for (const { key } of partList(a)) {
    const part = previewPart(a, key);
    images[previewId(a, part)] ??= preview(a, part);
  }
}
for (const id of [...Object.keys(optics), ...Object.keys(instruments)])
  parts(assemblyFor(id, "BA1/M"));
for (const [, a] of starters) parts(a);
for (const base of Object.keys(bases)) {
  const a = standardAssembly(base, defaultMirror);
  parts(a);
  parts({ ...a, optic: undefined, post: 0, postHolder: 0 });
  parts({ ...a, stageMm: 0 });
}
const sample = standardAssembly("BA1/M", "Source");
for (const postHolder of holders) parts({ ...sample, postHolder });
for (const post of posts) {
  parts({ ...sample, post });
  parts({ ...sample, post, optic: undefined });
}
for (const name of Object.keys(examples)) exampleLayout(name).forEach(parts);
secondChannel(exampleLayout("Confocal microscope")).forEach(parts);
draw();

const link = document.createElement("a");
link.href = URL.createObjectURL(
  new Blob([JSON.stringify(images, null, 2) + "\n"]),
);
link.download = "thumbnails.json";
link.click();
