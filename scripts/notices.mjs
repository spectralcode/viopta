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
cpSync("node_modules/vite/LICENSE.md", "thirdparty/vite-LICENSE.md");
cpSync("thirdparty", "dist/thirdparty", { recursive: true });
cpSync("LICENSE", "dist/LICENSE");
