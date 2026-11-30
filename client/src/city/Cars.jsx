import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { BoxGeometry, Color, Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const CAR = mergeGeometries([
  new BoxGeometry(2, 0.8, 4.4).translate(0, 0.65, 0), // body
  new BoxGeometry(1.7, 0.65, 2.3).translate(0, 1.37, -0.2), // cabin
]);

// shortcut: random-walk cars animated on the client to prove render scale; replaced by server sim in Phase 2
export default function Cars({ city, count = 2000 }) {
  const ref = useRef();
  const o = useMemo(() => new Object3D(), []);
  const sim = useMemo(() => {
    const adj = city.nodes.map(() => []);
    city.edges.forEach((e, i) => (adj[e.a].push(i), adj[e.b].push(i)));
    const cars = Array.from({ length: count }, (_, i) => {
      const e = i % city.edges.length;
      return { e, from: city.edges[e].a, t: Math.random(), v: 8 + Math.random() * 8 };
    });
    return { adj, cars };
  }, [city, count]);

  useLayoutEffect(() => {
    const c = new Color();
    for (let i = 0; i < count; i++) ref.current.setColorAt(i, c.setHSL(Math.random(), 0.6, 0.5));
    ref.current.instanceColor.needsUpdate = true;
  }, [count]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const { nodes, edges } = city;
    sim.cars.forEach((car, i) => {
      let e = edges[car.e];
      let a = nodes[car.from];
      let to = car.from === e.a ? e.b : e.a;
      let b = nodes[to];
      car.t += (car.v * dt) / Math.hypot(b.x - a.x, b.z - a.z);
      if (car.t >= 1) {
        const opts = sim.adj[to].filter((x) => x !== car.e);
        car.e = opts.length ? opts[Math.floor(Math.random() * opts.length)] : car.e; // dead end: U-turn
        car.from = to;
        car.t = 0;
        e = edges[car.e];
        a = b;
        to = car.from === e.a ? e.b : e.a;
        b = nodes[to];
      }
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      const lane = 1.8; // keep right
      o.position.set(a.x + dx * car.t - (dz / len) * lane, a.y + (b.y - a.y) * car.t + 0.3, a.z + dz * car.t + (dx / len) * lane);
      o.rotation.set(0, Math.atan2(dx, dz), 0);
      o.updateMatrix();
      ref.current.setMatrixAt(i, o.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[CAR, undefined, count]} frustumCulled={false} castShadow>
      <meshStandardMaterial roughness={0.35} metalness={0.5} />
    </instancedMesh>
  );
}
