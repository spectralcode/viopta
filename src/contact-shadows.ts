import * as T from "three";

// Measure gaps between opaque parts in the main view. Only nearby surfaces
// above the tangent plane can block the light from the room.
const layer = 3;
const depth = new T.MeshDepthMaterial({ colorWrite: false });
const target = new T.WebGLRenderTarget(1, 1, {
  depthTexture: new T.DepthTexture(1, 1),
});
const eye = new T.Vector3();
const inverse = new T.Matrix4();

const shade: T.MeshStandardMaterial["onBeforeCompile"] = (shader) => {
  shader.uniforms.partDepth = { value: target.depthTexture };
  shader.uniforms.eye = { value: eye };
  shader.uniforms.inverseProjection = { value: inverse };
  shader.fragmentShader =
    `
    uniform sampler2D partDepth;
    uniform vec3 eye;
    uniform mat4 inverseProjection;
  ` +
    shader.fragmentShader.replace(
      "#include <aomap_fragment>",
      `
    #include <aomap_fragment>
    // The mirror and post reflections use different cameras.
    if (cameraPosition == eye) {
      vec2 size = vec2(textureSize(partDepth, 0));
      float scale = isOrthographic ? 1.0 : vViewPosition.z;
      const float radius = 8.0; // mm
      float pixels = min(72.0, 0.5 * size.y * radius / (inverseProjection[1][1] * scale));
      // Stagger the sampling spiral between pixels to avoid steps along edges.
      const int samples = 24;
      float phase = fract(dot(floor(gl_FragCoord.xy), vec2(0.75, 0.5625)));
      float blocked = 0.0;
      for (int i = 0; i < samples; i++) {
        float angle = (float(i) + phase) * 2.4;
        float r = pixels * (float(i) + 0.5) / float(samples);
        vec2 pixel = floor(gl_FragCoord.xy + vec2(cos(angle), sin(angle)) * r);
        if (any(lessThan(pixel, vec2(0.0))) || any(greaterThanEqual(pixel, size))) continue;
        float z = texelFetch(partDepth, ivec2(pixel), 0).x;
        vec2 uv = (pixel + 0.5) / size;
        vec4 p = inverseProjection * vec4(vec3(uv, z) * 2.0 - 1.0, 1.0);
        vec3 delta = p.xyz / p.w + vViewPosition;
        float d = length(delta);
        float facing = max(0.0, dot(normal, delta) - 0.08) / max(0.1, d);
        blocked += facing * (1.0 - smoothstep(0.0, radius, d));
      }
      float occlusion = min(0.8, 6.0 * blocked / float(samples));
      reflectedLight.indirectDiffuse *= 1.0 - occlusion;
      reflectedLight.indirectSpecular *= 1.0 - occlusion * min(1.0, roughnessFactor * 2.0);
    }
  `,
    );
};

export function shadeTable(root: T.Group, light: T.DirectionalLight) {
  // Build the shadow map during the depth pass, before a reflection
  // temporarily hides its own post and holder.
  light.layers.enable(layer);
  root.traverse((part) => {
    // The shadow plane covers the table without drawing every bore again.
    if (
      part.castShadow ||
      (part instanceof T.Mesh && part.material instanceof T.ShadowMaterial)
    )
      part.layers.enable(layer);
  });
}

export function shadeAssembly(root: T.Group, scene: T.Scene) {
  root.traverse((part) => {
    if (!(part instanceof T.Mesh)) return;
    const m = part.material;
    // Variance shadow maps also render receivers into the depth map.
    // Keep glass and printed markings from casting solid silhouettes.
    if (m.transparent || m.transmission) {
      part.castShadow = part.receiveShadow = false;
      return;
    }
    if (part.castShadow || part.receiveShadow) part.layers.enable(layer);
    if (!(m instanceof T.MeshStandardMaterial)) return;
    if (m.envMapIntensity !== 1) {
      m.envMap = scene.environment;
      m.envMapRotation.copy(scene.environmentRotation);
    }
    m.onBeforeCompile = shade;
  });
}

export function measureDepth(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.Camera,
) {
  eye.copy(camera.position);
  inverse.copy(camera.projectionMatrixInverse);
  const { width, height } = renderer.domElement;
  target.setSize(width, height);
  const mask = camera.layers.mask;
  const previous = scene.overrideMaterial;
  const output = renderer.getRenderTarget();
  camera.layers.set(layer);
  scene.overrideMaterial = depth;
  renderer.setRenderTarget(target);
  try {
    renderer.render(scene, camera);
  } finally {
    renderer.setRenderTarget(output);
    scene.overrideMaterial = previous;
    camera.layers.mask = mask;
  }
}

export function releaseDepth() {
  target.dispose();
}
