// Run from the browser console on the Vite dev server.
import { optics, standardAssembly, starters } from "../src/catalog.ts";
import { assemblyFor, instruments } from "../src/builder.ts";
import { renderThumbnail } from "../src/view.ts";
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

const link = document.createElement("a");
link.href = URL.createObjectURL(
  new Blob([JSON.stringify(images, null, 2) + "\n"]),
);
link.download = "thumbnails.json";
link.click();
