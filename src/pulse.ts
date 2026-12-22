import * as T from "three";
import {
  cageScrew,
  clamp,
  foldMirror,
  isLens,
  isolationTable,
  opticType,
  defaultTable,
  type Table,
  type Assembly,
} from "./catalog.ts";
import { cageSlide } from "./kit.ts";
import {
  gravity,
  platforms,
  shine,
  type BeamSegment,
  type pointerRay,
} from "./walk.ts";
import {
  displacedMirror,
  mirrorCrossing,
  type SurfaceHit,
} from "./interference.ts";
import { dispose } from "./hardware.ts";

export type Physics = typeof import("cannon-es");

// Allow aiming at the rim of the hole around a recessed M4 screw.
export function screwAt(screws: T.Group[], point: T.Vector3) {
  return screws.find(
    (s) =>
      s.visible && s.position.distanceTo(point) < cageScrew.diameterMm * 1.5,
  );
}

// Keep all poses outside the project. Each mounted assembly, shared stage or
// rod assembly moves as a single body with approximate inertia in table units.
export function pulseTable(
  C: Physics,
  items: Assembly[],
  roots: T.Group[],
  screws: T.Group[] = [],
  onChange?: (motion?: boolean) => void,
  table: Table = defaultTable,
) {
  const { Body, Box, Vec3 } = C;
  const world = new C.World({
    gravity: new Vec3(0, 0, -gravity),
    allowSleep: true,
  });
  world.defaultContactMaterial.restitution = 0.32;
  world.defaultContactMaterial.friction = 0.46;
  const { thickness, floorZ } = isolationTable(table);
  const x = table.width / 2,
    y = table.depth / 2,
    z = thickness / 2;
  world.addBody(
    new Body({
      shape: new Box(new Vec3(x, y, z)),
      position: new Vec3(x, y, -z),
    }),
  );
  const capture = (root: T.Group, index: number) => ({
    root,
    index,
    item: items[index],
    position: root.position.clone(),
    rotation: root.quaternion.clone(),
  });
  const parts = roots.map(capture);
  const groups = new Map<Assembly, typeof parts>();
  for (const part of parts) {
    const a = part.item;
    if (a.kit === "handles") continue;
    const owner = foldMirror(a)
      ? items.find(foldMirror)!
      : (cageSlide(a, items)?.support ?? a);
    if (!groups.has(owner)) groups.set(owner, []);
    groups.get(owner)!.push(part);
  }
  function makeBody(members: typeof parts) {
    const bounds = new T.Box3();
    for (const { root } of members)
      for (const box of platforms(root)) bounds.union(box);
    bounds.min.z = Math.max(0, bounds.min.z);
    const center = bounds.getCenter(new T.Vector3());
    const half = bounds
      .getSize(new T.Vector3())
      .multiplyScalar(0.5)
      .max(new T.Vector3(1, 1, 1));
    const body = new Body({
      mass: clamp(Math.cbrt((half.x * half.y * half.z) / 34000), 0.65, 3),
      position: new Vec3(center.x, center.y, center.z),
      shape: new Box(new Vec3(0.96 * half.x, 0.96 * half.y, half.z)),
      angularDamping: 0.28,
      linearDamping: 0.14,
      sleepSpeedLimit: 3,
      sleepTimeLimit: 0.4,
    });
    world.addBody(body);
    body.sleep();
    return { body, center, members, resting: true };
  }
  const bodies = Array.from(groups.values(), makeBody);
  const groupFor = (item?: Assembly) =>
    bodies.find(({ members }) => members.some((p) => p.item === item));
  let flight:
    | { body: InstanceType<typeof Body>; count: number; airborne: boolean }
    | undefined;
  // Check every physics step so a bounce between rendered frames ends the combo.
  world.addEventListener("postStep", () => {
    if (!flight) return;
    const { body, airborne } = flight;
    const touching = world.contacts.some((c) => c.bi === body || c.bj === body);
    if (
      body.position.z < 0 ||
      body.sleepState === Body.SLEEPING ||
      (airborne && touching)
    )
      flight = undefined;
    else if (!touching) flight.airborne = true;
  });
  const vaporized: T.Group[] = [];
  const fallen = new Set<Assembly>();
  const loose = new Set<Assembly>();
  const mirrors = new Map<Assembly, Assembly>();
  let traced: Assembly[] = [];
  const optics = () =>
    items.flatMap((a) => mirrors.get(a) ?? (loose.has(a) ? [] : a));
  function release(item: Assembly) {
    if (loose.has(item)) return;
    loose.add(item);
    if (opticType(item.optic) === "Mirror") mirrors.set(item, item);
    onChange?.();
  }
  const rotation = new T.Quaternion();
  let active = false;
  return {
    loose,
    optics,
    // Check both poses: the previous one may have reflected or stopped the beam.
    // Once the mirror is clear, keep the scene until it crosses a ray again.
    needsTrace(segments?: BeamSegment[]) {
      const current = [...mirrors.values()];
      if (segments) {
        const hit = mirrorCrossing(traced.concat(current));
        const start = new T.Vector3(),
          direction = new T.Vector3();
        const intersects = ({ beam, index }: BeamSegment) => {
          start.copy(beam.path[index - 1]);
          direction.subVectors(beam.path[index], start);
          const length = direction.length();
          return hit(start, direction.normalize(), length);
        };
        if (!segments.some(intersects)) return false;
      }
      traced = current;
      return true;
    },
    fallen,
    // Pointer edits can move a fixed assembly while other bodies are in flight.
    sync(next: Assembly[], roots: T.Group[]) {
      items = next;
      for (const [i, { body, members }] of bodies.entries()) {
        if (
          members.every(
            (p) => p.item === items[p.index] && p.root === roots[p.index],
          )
        )
          continue;
        if (flight?.body === body) flight = undefined;
        world.removeBody(body);
        bodies[i] = makeBody(
          members.map(({ index }) => capture(roots[index], index)),
        );
      }
    },
    get airborne() {
      return !!flight?.airborne;
    },
    get vaporized() {
      return screws.length > 0 && screws.every((s) => !s.visible);
    },
    get empty() {
      return (
        bodies.length > 0 && bodies.every(({ body }) => body.position.z < 0)
      );
    },
    fire(
      shot: ReturnType<typeof pointerRay>,
      target?: { index: number; part: string; hit: T.Intersection },
      metal?: T.Intersection,
    ) {
      const hits = new Map<Assembly | T.Group | undefined, SurfaceHit>();
      const rays = shine(
        shot,
        optics(),
        metal,
        (strike) => {
          // A reflected pulse still applies its impulse to the original body.
          for (const [item, pose] of mirrors)
            if (pose === strike.hit) strike.hit = item;
          const screw =
            strike.kind === "Table" ? screwAt(screws, strike.point) : undefined;
          if (screw) {
            screw.visible = false;
            vaporized.push(screw);
            hits.set(screw, {
              ...strike,
              kind: "Screw",
              point: screw.position.clone().setZ(0),
            });
          } else if (!hits.has(strike.hit)) hits.set(strike.hit, strike);
        },
        table,
      );
      if (target && (metal || !hits.size)) {
        const hit = items[target.index];
        hits.set(hit, {
          hit,
          kind:
            target.part === "mount" || target.part === "postHolder"
              ? "Anodized"
              : "Steel",
          point: target.hit.point,
          direction: shot.aim,
          fraction: 1,
        });
      }
      // Only the first impact counts, even if the beam splits or returns.
      const impacts = [...hits.values()];
      const body = groupFor(impacts[0]?.hit)?.body;
      if (flight?.airborne && flight.body === body) flight.count++;
      else flight = body ? { body, count: 1, airborne: false } : undefined;
      return { rays, hits: impacts, combo: flight?.count ?? 0 };
    },
    strike({ hit, point, direction, fraction, kind }: SurfaceHit) {
      const group = groupFor(hit);
      if (!group) return;
      for (const { item } of group.members) release(item);
      const { body } = group;
      const force = (kind === "mirror" ? 345 : 620) * Math.sqrt(fraction);
      const arm = new Vec3(point.x, point.y, point.z).vsub(body.position);
      body.applyImpulse(
        new Vec3(
          direction.x,
          direction.y,
          Math.max(0, direction.z) + 0.42,
        ).scale(force),
        arm.scale(0.55),
      );
      active = true;
    },
    step(dt: number) {
      if (!active) return false;
      world.step(1 / 120, dt, 12);
      active = false;
      let changed = false;
      for (const group of bodies) {
        const { body, members, center } = group;
        if (group.resting && body.sleepState === Body.SLEEPING) continue;
        if (body.position.z < floorZ) body.sleep();
        group.resting = body.sleepState === Body.SLEEPING;
        if (!group.resting) active = true;
        rotation.copy(body.quaternion);
        for (const { root, position, rotation: original, item } of members) {
          release(item);
          if (body.position.z < 0) fallen.add(item);
          root.position
            .subVectors(position, center)
            .applyQuaternion(rotation)
            .add(body.position);
          root.quaternion.multiplyQuaternions(rotation, original);
          root.visible = body.position.z >= floorZ;
          if (mirrors.has(item)) {
            if (root.visible)
              mirrors.set(
                item,
                displacedMirror(item, root.position, root.quaternion),
              );
            else mirrors.delete(item);
            changed = true;
          }
        }
      }
      if (changed) onChange?.(active);
      return active;
    },
    restore() {
      flight = undefined;
      for (const screw of vaporized) screw.visible = true;
      for (const { members } of bodies)
        for (const { root, position, rotation } of members) {
          root.position.copy(position);
          root.quaternion.copy(rotation);
          root.visible = true;
        }
    },
  };
}

// A camera-facing plasma core, shock front and rising smoke share one quad.
export function burst(
  { point, hit, kind, fraction }: SurfaceHit,
  reduced: boolean,
) {
  const sample =
    kind === "Sample" ||
    (kind === "optic" &&
      (hit?.leaf || hit?.optic === "Slide" || hit?.optic === "GhostLeaf"));
  const glass =
    kind !== "Anodized" &&
    kind !== "Steel" &&
    hit &&
    (isLens(hit) ||
      hit.role === "Beam splitter" ||
      opticType(hit.optic) === "Mirror");
  const screw = kind === "Screw";
  const tableHit = kind === "Table" || screw;
  const group = new T.Group();
  group.position.copy(point);
  const flash = new T.ShaderMaterial({
    transparent: true,
    depthTest: !screw,
    depthWrite: false,
    uniforms: {
      age: { value: 0 },
      screw: { value: screw },
      tint: {
        value: new T.Color(
          glass ? 0x43faff : kind === "Anodized" ? 0xff8945 : 0x478eff,
        ),
      },
      intensity: { value: sample || reduced ? 0 : Math.sqrt(fraction) },
    },
    vertexShader: `
      varying vec2 p;
      void main(){
        p = uv * 2. - 1.;
        vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
        gl_Position=projectionMatrix*(center+vec4(position.xy,0.,0.));
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform float age, intensity;
      uniform bool screw;
      uniform vec3 tint;
      void main(){
        float r=length(p);
        float heat=intensity*exp(-age*10.);
        float arc=exp(-abs(r-age*2.6)*85.)*max(0.,1.-age*3.);
        vec3 glow=mix(tint,vec3(1.),smoothstep(0.,.9,heat*exp(-r*4.)*6.));
        float hot=heat*(exp(-r*7.)*4.+exp(-abs(p.y)*85.-abs(p.x)*4.)*2.+arc);
        vec2 q=p-vec2(.07*sin(age*7.),.62)*age;
        q += sin(q.yx*28. + age*8.)*.033 + cos(q*55.)*.012;
        float mist=exp(-dot(q,q)/(.01+.065*age))*(1.-age)*.85;
        if(screw){
          float cap=length(q*vec2(.65,1.8));
          float stem=exp(-abs(q.x)*18.)*step(-.6*age,q.y)*step(q.y,0.);
          mist=(exp(-cap*cap/(.01+.08*age))+stem)*(1.-age);
        }
        gl_FragColor=vec4(mix(vec3(.59,.62,.65),glow,min(1.,hot*4.)),min(1.,hot+mist));
      }`,
  });
  const diameter = screw ? 158 : 104;
  group.add(new T.Mesh(new T.PlaneGeometry(diameter, diameter), flash));
  const sparks = new T.InstancedMesh(
    glass
      ? new T.OctahedronGeometry(0.72).scale(1, 0.55, 1.9)
      : new T.ConeGeometry(0.38, 6, 6).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ transparent: true, depthWrite: false }),
    reduced || sample ? 0 : screw ? 90 : 38,
  );
  sparks.frustumCulled = false;
  const velocities = Array.from({ length: sparks.count }, (_, i) => {
    sparks.setColorAt(
      i,
      new T.Color(
        glass ? (i % 2 ? 0xa2edff : 0xffffff) : i % 3 ? 0xff9637 : 0xfff6b6,
      ),
    );
    const v = new T.Vector3()
      .randomDirection()
      .multiplyScalar(70 + Math.random() * 245);
    if (tableHit) v.z = Math.abs(v.z);
    return v;
  });
  group.add(sparks);
  const ember = tableHit
    ? new T.Mesh(
        new T.PlaneGeometry(16, 16),
        new T.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          uniforms: flash.uniforms,
          vertexShader: `varying vec2 p;
            void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
          fragmentShader: `varying vec2 p;uniform float age;
            void main(){
              float r=length(p)+.04*sin(42.*p.x)*sin(27.*p.y);
              vec3 heat=vec3(1.,.34,.04)*exp(-abs(r-.33)*15.-age*2.);
              gl_FragColor=vec4(vec3(.09,.06,.05)+heat, (1.-smoothstep(.2,.87,r))*(1.-age*.82/3.));
            }`,
        }),
      )
    : undefined;
  if (ember) {
    ember.position.z = 0.12;
    group.add(ember);
  }
  group.traverse((part) => part.layers.set(1));
  const particle = new T.Object3D();
  let age = 0;
  return {
    group,
    step(dt: number) {
      age += dt;
      if (age >= (ember ? 3 : 0.82)) {
        group.removeFromParent();
        dispose(group);
        return false;
      }
      flash.visible = age < 0.82;
      flash.uniforms.age.value = age / 0.82;
      sparks.visible = age < 0.46;
      if (sparks.visible) {
        sparks.material.opacity = 1 - (age / 0.46) ** 2;
        velocities.forEach((v, i) => {
          v.z -= gravity * dt;
          particle.position.copy(v).multiplyScalar(age);
          particle.position.z += (gravity * age * age) / 2;
          particle.quaternion.setFromUnitVectors(
            up,
            velocity.copy(v).normalize(),
          );
          particle.scale.setScalar(particle.position.z + point.z < 0 ? 0 : 1);
          particle.updateMatrix();
          sparks.setMatrixAt(i, particle.matrix);
        });
        sparks.instanceMatrix.needsUpdate = true;
      }
      return true;
    },
  };
}
const up = new T.Vector3(0, 0, 1),
  velocity = new T.Vector3();
