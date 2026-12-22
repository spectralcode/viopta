import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import ts from "typescript";

test("runtime imports keep tracing, file handling and rendering independent", () => {
  // Read imports after erasing types so browser code needs no DOM in this test.
  const src = new URL("../src/", import.meta.url);
  const rules = new Map();
  function layer(modules, ...dependencies) {
    const allowed = dependencies.flat();
    const names = modules.split(" ");
    for (const name of names) rules.set(name, allowed);
    return [...allowed, ...names];
  }
  const catalog = layer("catalog", layer("kit", layer("source")));
  const data = layer(
    "spectral ghost",
    layer(
      "channels knobs samples mechanical wave polarization pinhole leaf shot-noise",
      catalog,
    ),
  );
  const layouts = layer("builder", data);
  const trace = layer("interference", data);
  const solver = layer(
    "simulation",
    layouts,
    layer("microscope trap oct line-oct adaptive", trace),
  );
  const files = layer("files", layer("project parts", layouts));
  const graphics = layer("hardware contact-shadows", data);
  const tools = layer("detector walk alignment", trace, layouts);
  const controls = layer("controls jokes", data, layer("icons"));
  const widgets = layer(
    "plot pulse trap-camera",
    tools,
    graphics,
    controls,
    solver,
  );
  const view = layer("view", widgets, files, layer("scan-worker", solver));
  layer("main", layer("first-person", view));
  for (const file of readdirSync(src).filter((f) => f.endsWith(".ts"))) {
    const name = file.slice(0, -3);
    const allowed = rules.get(name);
    assert.ok(allowed, "Unclassified module: " + name);
    const code = stripTypeScriptTypes(readFileSync(new URL(file, src), "utf8"));
    for (const { fileName } of ts.preProcessFile(code, true, true)
      .importedFiles) {
      const target = fileName.split("?")[0];
      if (!target.startsWith(".") || target.endsWith(".json")) continue;
      const to = target.replace(/^\.\//, "").replace(/\.ts$/, "");
      assert.ok(allowed.includes(to), name + " imports " + fileName);
    }
  }
});
