import { cpSync, readFileSync, writeFileSync } from "node:fs";
const { packages } = JSON.parse(readFileSync("package-lock.json", "utf8"));
const lines = Object.entries(packages)
  .filter(([key]) => key)
  .map(([key, p]) => {
    const name = key.split("node_modules/").pop();
    if (!p.license) throw Error("Check license for " + name);
    return `| [${name}](https://www.npmjs.com/package/${name}/v/${p.version}) | ${p.version} | ${p.license} | ${p.dev ? "Development" : "Runtime"} |`;
  });
writeFileSync(
  "thirdparty/packages.md",
  [
    "# npm dependencies",
    "",
    "Generated from package-lock.json, including optional platform builds.",
    "",
    "| Package | Version | License | Use |",
    "| --- | --- | --- | --- |",
    ...lines,
    "",
  ].join("\n"),
);
cpSync("node_modules/three/LICENSE", "thirdparty/three-LICENSE.txt");
cpSync("node_modules/cannon-es/LICENSE", "thirdparty/cannon-es-LICENSE.txt");
const fft = readFileSync("node_modules/fft.js/README.md", "utf8").split(
  "#### LICENSE",
)[1];
if (!fft?.includes("Copyright")) throw Error("Check the fft.js notice");
writeFileSync("thirdparty/fft-LICENSE.txt", fft.trim() + "\n");
cpSync("node_modules/vite/LICENSE.md", "thirdparty/vite-LICENSE.md");
// Only reviewed notices belong in the site. Keep local research files out.
export const licenses = [
  "LICENSE",
  "thirdparty/three-LICENSE.txt",
  "thirdparty/cannon-es-LICENSE.txt",
  "thirdparty/fft-LICENSE.txt",
  "thirdparty/vite-LICENSE.md",
];
for (const path of [
  ...licenses,
  "thirdparty/README.md",
  "thirdparty/packages.md",
])
  cpSync(path, "dist/" + path);
