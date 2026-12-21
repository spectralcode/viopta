import { readFileSync, writeFileSync } from "node:fs";
import { licenses } from "./notices.mjs";

const read = (path) => readFileSync("dist/" + path, "utf8");
const notices = licenses.map(read).join("\n\n");
// Keep the optional physics module lazy even when opening the single file offline.
function script(path) {
  return read(path).replace(
    /import\("(\.\/cannon-es-[\w-]+\.js)"\)/g,
    (_, name) => {
      const data = readFileSync("dist/assets/" + name, "base64");
      return 'import("data:text/javascript;base64,' + data + '")';
    },
  );
}
const html = read("index.html")
  .replace(
    /<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/,
    (_, path) => "<style>" + read(path) + "</style>",
  )
  .replace(
    /<script type="module"[^>]*src="([^"]+)"><\/script>/,
    (_, path) =>
      '<script type="module">' +
      script(path).replaceAll("</script", "<\\/script") +
      "</script>",
  )
  .replace(
    "</body>",
    () =>
      '<pre hidden id="licenses">' +
      notices.replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
      "</pre></body>",
  );
if (html.includes("./assets/"))
  throw Error("Unexpected external assets in the offline build");
writeFileSync("dist/viopta.html", html);
