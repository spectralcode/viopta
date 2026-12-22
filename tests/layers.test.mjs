import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

test("simulation dependencies run from measurements to tracing to component data", async () => {
  // Observe actual imports. References used only for type checking have no runtime cost.
  const src = new URL("../src/", import.meta.url).href;
  const layers = [
    "catalog kit source",
    "mechanical wave polarization spectral ghost pinhole channels samples leaf shot-noise interference",
    "builder microscope trap oct line-oct adaptive",
    "simulation",
  ].map((group) => group.split(" "));
  function layer(url) {
    if (!url?.startsWith(src)) return;
    const module = url.slice(src.length, -3);
    const index = layers.findIndex((group) => group.includes(module));
    assert.ok(index >= 0, "Unexpected simulation dependency: " + module);
    return index;
  }
  const hook = registerHooks({
    resolve(name, context, next) {
      const result = next(name, context);
      const from = layer(context.parentURL),
        to = layer(result.url);
      if (from !== undefined && to !== undefined)
        assert.ok(to <= from, context.parentURL + " imports " + name);
      return result;
    },
  });
  try {
    await import("../src/simulation.ts");
  } finally {
    hook.deregister();
  }
});
