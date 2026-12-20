import { readFileSync, writeFileSync } from "node:fs";

const read = (path) => readFileSync("dist/" + path, "utf8");
const notices = [
  "LICENSE",
  "thirdparty/three-LICENSE.txt",
  "thirdparty/fft-LICENSE.txt",
  "thirdparty/vite-LICENSE.md",
]
  .map(read)
  .join("\n\n");
const html = read("index.html")
  .replace(/<link rel="icon"[^>]+>/, "")
  .replace(
    /<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/,
    (_, path) => "<style>" + read(path) + "</style>",
  )
  .replace(
    /<script type="module"[^>]*src="([^"]+)"><\/script>/,
    (_, path) =>
      '<script type="module">' +
      read(path).replaceAll("</script", "<\\/script") +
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
writeFileSync("dist/viota.html", html);
