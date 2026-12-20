import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  measureDepth,
  shadeAssembly,
  shadeTable,
} from "../src/contact-shadows.ts";
import { dispose, makeTable } from "../src/hardware.ts";

test("the depth pass sees the shadow light, table plane and opaque hardware together", () => {
  const scene = new T.Scene();
  const light = new T.DirectionalLight();
  light.castShadow = true;
  const { root: table } = makeTable(true);
  shadeTable(table, light);
  scene.add(table, light);
  const camera = new T.PerspectiveCamera();
  camera.layers.enable(1);
  const mask = camera.layers.mask;
  const root = new T.Group();
  scene.add(root);
  const parts = [
    new T.MeshStandardMaterial(),
    new T.MeshPhysicalMaterial({ transmission: 0.88 }),
    new T.MeshBasicMaterial({ transparent: true }),
  ].map((material) => {
    const part = new T.Mesh(new T.BoxGeometry(), material);
    part.castShadow = part.receiveShadow = true;
    root.add(part);
    return part;
  });
  shadeAssembly(root, scene);
  for (const [i, part] of parts.entries()) {
    assert.equal(part.castShadow, i === 0);
    assert.equal(part.receiveShadow, i === 0);
  }

  let output = null;
  const renderer = {
    domElement: { width: 640, height: 480 },
    getRenderTarget: () => output,
    setRenderTarget: (target) => (output = target),
    render() {
      assert.ok(output.depthTexture);
      assert.ok(scene.overrideMaterial.isMeshDepthMaterial);
      assert.ok(light.layers.test(camera.layers));
      const plane = table.children.find(
        (p) => p.material instanceof T.ShadowMaterial,
      );
      assert.ok(plane.layers.test(camera.layers));
      assert.ok(
        !table.children
          .find((p) => p.isInstancedMesh)
          .layers.test(camera.layers),
      );
      assert.deepEqual(
        parts.map((p) => p.layers.test(camera.layers)),
        [true, false, false],
      );
    },
  };
  measureDepth(renderer, scene, camera);
  assert.equal(camera.layers.mask, mask);
  assert.equal(scene.overrideMaterial, null);
  assert.equal(output, null);
  assert.ok(light.layers.test(camera.layers));
  assert.ok(parts.every((part) => part.layers.test(camera.layers)));
  dispose(table);
});
