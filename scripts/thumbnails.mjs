// Run from the browser console on the Vite dev server.
import { optics, standardAssembly, starters } from "../src/catalog.ts";
import { renderThumbnail } from "../src/view.ts";

document.getElementById("realistic").click();
const images = {};
const preview = (assembly, part) =>
  renderThumbnail(assembly, part).toDataURL("image/webp", 0.94);
for (const id of Object.keys(optics))
  images[id] = preview(standardAssembly("BA1/M", id), "optic");
for (const [id, assembly] of starters) images[id] = preview(assembly);

const link = document.createElement("a");
link.href = URL.createObjectURL(
  new Blob([JSON.stringify(images, null, 2) + "\n"]),
);
link.download = "thumbnails.json";
link.click();
