import { useLayoutEffect, useMemo, useRef } from 'react';
import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
} from 'three';

const BOX = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0); // base at y=0 so scale.y = height
const CAMERA_CONE = new ConeGeometry(2.5, 5, 4).rotateX(Math.PI / 2); // tip along +z for lookAt
const JUNCTION = new CircleGeometry(1, 16).rotateX(-Math.PI / 2);
const TRUNK = new CylinderGeometry(0.25, 0.35, 3, 6).translate(0, 1.5, 0);
const CROWN = new IcosahedronGeometry(2.4, 0).translate(0, 4.6, 0);

const BUILDING_COLORS = {
  residential: ['#d8c8ad', '#c9b79c', '#e2d6c2', '#b9a48a', '#cfc4b5'],
  commercial: ['#9fb3c8', '#b8c4cf', '#8a9aab', '#c7ccd1', '#a7b6bf'],
  industrial: ['#a39e93', '#8f8b84', '#b0aa9e'],
  fire: ['#c8423a'],
  police: ['#3e5aa8'],
  hospital: ['#eef0f2'],
  substation: ['#b7a65a'],
};

// fill an InstancedMesh from a list
function useInstances(ref, items, place, color) {
  useLayoutEffect(() => {
    const o = new Object3D();
    const c = new Color();
    items.forEach((it, i) => {
      o.position.set(0, 0, 0);
      o.rotation.set(0, 0, 0);
      o.scale.set(1, 1, 1);
      place(o, it, i);
      o.updateMatrix();
      ref.current.setMatrixAt(i, o.matrix);
      if (color) ref.current.setColorAt(i, c.set(color(it, i)));
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps
}

// flat ribbons along every edge, used for asphalt and sidewalks
function ribbon(city, halfWidth, lift) {
  const pos = [];
  for (const e of city.edges) {
    const a = city.nodes[e.a];
    const b = city.nodes[e.b];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const w = halfWidth(e);
    const px = (-(b.z - a.z) / len) * w;
    const pz = ((b.x - a.x) / len) * w;
    const [ya, yb] = [a.y + lift, b.y + lift];
    // wound so normals face up
    pos.push(a.x + px, ya, a.z + pz, b.x + px, yb, b.z + pz, a.x - px, ya, a.z - pz);
    pos.push(a.x - px, ya, a.z - pz, b.x + px, yb, b.z + pz, b.x - px, yb, b.z - pz);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export function Terrain({ city }) {
  const geo = useMemo(() => {
    const { res, heights } = city.terrain;
    const g = new PlaneGeometry(city.extent, city.extent, res - 1, res - 1).rotateX(-Math.PI / 2);
    const colors = [];
    const c = new Color();
    const sea = city.seaLevel ?? -Infinity;
    for (let i = 0; i < heights.length; i++) {
      const h = heights[i];
      g.attributes.position.setY(i, h);
      const n = Math.sin(i * 12.9898) * 43758.5453;
      const jitter = (n - Math.floor(n)) * 0.06;
      if (h < sea + 1.2) c.set('#c9b98f'); // beach / riverbank
      else if (h > 16) c.set('#8a8576'); // rock
      else c.setHSL(0.24 + jitter * 0.3, 0.32, 0.36 + jitter);
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, [city]);
  return (
    <mesh geometry={geo} receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.95} />
    </mesh>
  );
}

export function Water({ city }) {
  if (city.seaLevel === null) return null;
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={city.seaLevel} receiveShadow>
      <planeGeometry args={[city.extent * 3, city.extent * 3]} />
      <meshPhysicalMaterial color="#2a5f86" roughness={0.08} metalness={0.2} clearcoat={1} />
    </mesh>
  );
}

export function Roads({ city }) {
  const [asphalt, sidewalk, dashes] = useMemo(() => {
    // centre-line dashes: 3m on, 3m off, kept clear of junctions
    const pos = [];
    for (const e of city.edges) {
      const a = city.nodes[e.a];
      const b = city.nodes[e.b];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const [ux, uz] = [(b.x - a.x) / len, (b.z - a.z) / len];
      const [px, pz] = [-uz * 0.15, ux * 0.15];
      for (let d = 10; d + 3 < len - 10; d += 6) {
        const p = (t) => [a.x + ux * t, a.y + ((b.y - a.y) * t) / len + 0.4, a.z + uz * t];
        const [p0, p1] = [p(d), p(d + 3)];
        pos.push(p0[0] + px, p0[1], p0[2] + pz, p1[0] + px, p1[1], p1[2] + pz, p0[0] - px, p0[1], p0[2] - pz);
        pos.push(p0[0] - px, p0[1], p0[2] - pz, p1[0] + px, p1[1], p1[2] + pz, p1[0] - px, p1[1], p1[2] - pz);
      }
    }
    const d = new BufferGeometry();
    d.setAttribute('position', new Float32BufferAttribute(pos, 3));
    d.computeVertexNormals();
    return [ribbon(city, (e) => e.lanes * 3.5, 0.3), ribbon(city, (e) => e.lanes * 3.5 + 2.5, 0.2), d];
  }, [city]);
  const junctions = useRef();
  useInstances(junctions, city.nodes, (o, n) => {
    o.position.set(n.x, n.y + 0.31, n.z);
    o.scale.setScalar(8.5);
  });
  return (
    <group>
      <mesh geometry={sidewalk} receiveShadow>
        <meshStandardMaterial color="#a9a6a0" roughness={0.9} />
      </mesh>
      <mesh geometry={asphalt} receiveShadow>
        <meshStandardMaterial color="#2f3236" roughness={0.85} />
      </mesh>
      <instancedMesh ref={junctions} args={[JUNCTION, undefined, city.nodes.length]} receiveShadow>
        <meshStandardMaterial color="#2f3236" roughness={0.85} />
      </instancedMesh>
      <mesh geometry={dashes}>
        <meshStandardMaterial color="#e8e4d8" roughness={0.6} />
      </mesh>
    </group>
  );
}

// Windows drawn in the shader from each wall's real size, so window spacing stays
// constant whatever the instance scale is.
function makeBuildingMaterial() {
  const m = new MeshStandardMaterial({ roughness: 0.8 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFacade;\nvarying vec3 vLocalN;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vFacade = position * sc;
        vLocalN = normal;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFacade;\nvarying vec3 vLocalN;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float win = 0.0;
        if (abs(vLocalN.y) < 0.5) {
          float u = abs(vLocalN.x) > 0.5 ? vFacade.z : vFacade.x;
          vec2 cell = vec2(u / 3.0, vFacade.y / 3.4);
          vec2 f = fract(cell);
          win = step(0.18, f.x) * step(f.x, 0.82) * step(0.28, f.y) * step(f.y, 0.86) * step(3.0, vFacade.y);
          float rnd = fract(sin(dot(floor(cell), vec2(12.9898, 78.233))) * 43758.5453);
          vec3 glass = mix(vec3(0.10, 0.14, 0.20), vec3(0.32, 0.40, 0.48), rnd);
          diffuseColor.rgb = mix(diffuseColor.rgb, glass, win * 0.9);
          diffuseColor.rgb *= mix(0.82, 1.0, smoothstep(0.0, 6.0, vFacade.y)); // darker ground floor
        } else if (vLocalN.y > 0.5) {
          diffuseColor.rgb *= 0.62; // roofs
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, win);',
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.6, win);',
      );
  };
  return m;
}

export function Buildings({ city }) {
  const ref = useRef();
  const material = useMemo(makeBuildingMaterial, []);
  useInstances(
    ref,
    city.buildings,
    (o, b) => {
      // sink 2 units so buildings on slopes don't float
      o.position.set(b.x, b.y - 2, b.z);
      o.rotation.set(0, -b.rot, 0);
      o.scale.set(b.w, b.h + 2, b.d);
    },
    (b, i) => {
      const palette = BUILDING_COLORS[b.type];
      return palette[i % palette.length];
    },
  );
  return (
    <instancedMesh
      ref={ref}
      args={[BOX, material, city.buildings.length]}
      castShadow
      receiveShadow
    />
  );
}

export function Trees({ city }) {
  const trunks = useRef();
  const crowns = useRef();
  const place = (o, t) => {
    o.position.set(t.x, t.y - 0.3, t.z);
    o.scale.setScalar(t.s);
    o.rotation.set(0, t.x * 13.7, 0);
  };
  useInstances(trunks, city.trees, place);
  useInstances(crowns, city.trees, place, (t, i) => ['#3f6b34', '#4d7a3a', '#35602e', '#5a8443'][i % 4]);
  return (
    <group>
      <instancedMesh ref={trunks} args={[TRUNK, undefined, city.trees.length]} castShadow>
        <meshStandardMaterial color="#5b4636" roughness={1} />
      </instancedMesh>
      <instancedMesh ref={crowns} args={[CROWN, undefined, city.trees.length]} castShadow receiveShadow>
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>
    </group>
  );
}

export function TrafficLights({ city }) {
  const ref = useRef();
  useInstances(ref, city.lights, (o, l) => {
    const n = city.nodes[l.node];
    o.position.set(n.x, n.y + 5, n.z);
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, city.lights.length]}>
      <sphereGeometry args={[0.8, 8, 8]} />
      <meshStandardMaterial color="#3ddc84" emissive="#3ddc84" emissiveIntensity={1.5} toneMapped={false} />
    </instancedMesh>
  );
}

export function PowerLines({ city }) {
  const { plant, substations } = city.power;
  const [hv, feeders] = useMemo(() => {
    const hv = substations.flatMap((s) => [plant.x, plant.y + 25, plant.z, s.x, s.y + 12, s.z]);
    const feeders = city.buildings.flatMap((b) => {
      const s = substations[b.substation];
      return [s.x, s.y + 12, s.z, b.x, b.y + b.h, b.z];
    });
    return [new Float32Array(hv), new Float32Array(feeders)];
  }, [city, plant, substations]);
  return (
    <group>
      <mesh position={[plant.x, plant.y + 12, plant.z]} castShadow>
        <boxGeometry args={[40, 24, 30]} />
        <meshStandardMaterial color="#6b6e72" />
      </mesh>
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[hv, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color="#ff8c1a" />
      </lineSegments>
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[feeders, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color="#ffd400" transparent opacity={0.35} />
      </lineSegments>
    </group>
  );
}

export function Cameras({ city }) {
  return city.cameras.map((c, i) => {
    const n = city.nodes[c.node];
    return (
      <mesh key={i} geometry={CAMERA_CONE} position={[c.x, c.y, c.z]} onUpdate={(m) => m.lookAt(n.x, n.y, n.z)}>
        <meshStandardMaterial color="#e63946" emissive="#e63946" emissiveIntensity={0.6} />
      </mesh>
    );
  });
}
