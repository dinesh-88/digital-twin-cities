import { Suspense, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, OrbitControls, Stars, useTexture } from '@react-three/drei';
import { Vector3 } from 'three';
import { CITIES } from '@dtc/shared';

// matches the equirectangular UV layout of three's SphereGeometry
function latLonToVec3(lat, lon, r) {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lon + 180) * Math.PI) / 180;
  return new Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
}

function Earth() {
  const map = useTexture('/earth.jpg');
  return (
    <mesh>
      <sphereGeometry args={[1, 96, 96]} />
      <meshStandardMaterial map={map} />
    </mesh>
  );
}

function Marker({ city, onClick }) {
  const [hover, setHover] = useState(false);
  return (
    <mesh
      position={latLonToVec3(city.lat, city.lon, 1.005)}
      onClick={(e) => (e.stopPropagation(), onClick())}
      onPointerOver={() => ((document.body.style.cursor = 'pointer'), setHover(true))}
      onPointerOut={() => ((document.body.style.cursor = ''), setHover(false))}
    >
      <sphereGeometry args={[hover ? 0.02 : 0.013, 16, 16]} />
      <meshBasicMaterial color={hover ? '#ffd166' : '#ff6b35'} />
      <Html occlude className="marker-label">{city.name}</Html>
    </mesh>
  );
}

function FlyTo({ city, onArrive }) {
  const done = useRef(false);
  const dest = latLonToVec3(city.lat, city.lon, 1.12);
  useFrame(({ camera }) => {
    camera.position.lerp(dest, 0.06);
    camera.lookAt(0, 0, 0);
    if (!done.current && camera.position.distanceTo(dest) < 0.01) {
      done.current = true;
      document.body.style.cursor = '';
      onArrive();
    }
  });
  return null;
}

export default function Globe({ onSelect }) {
  const [target, setTarget] = useState(null);
  return (
    <Canvas camera={{ position: [0, 0, 3], fov: 45 }}>
      <ambientLight intensity={0.5} />
      <directionalLight position={[5, 3, 5]} intensity={2} />
      <Stars radius={50} depth={20} count={3000} fade />
      <Suspense fallback={null}>
        <Earth />
      </Suspense>
      {CITIES.map((c) => (
        <Marker key={c.id} city={c} onClick={() => setTarget(c)} />
      ))}
      <OrbitControls enabled={!target} enablePan={false} minDistance={1.3} maxDistance={6} />
      {target && <FlyTo city={target} onArrive={() => onSelect(target.id)} />}
    </Canvas>
  );
}
