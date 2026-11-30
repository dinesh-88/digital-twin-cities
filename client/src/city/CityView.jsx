import { useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Environment, OrbitControls, Sky, Stats } from '@react-three/drei';
import { EffectComposer, N8AO, SMAA, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { CITIES, generateCity } from '@dtc/shared';
import { Terrain, Water, Roads, Buildings, Trees, TrafficLights, PowerLines, Cameras } from './layers.jsx';
import Cars from './Cars.jsx';

const SUN = [320, 420, 180];

export default function CityView({ cityId, onBack }) {
  const meta = CITIES.find((c) => c.id === cityId);
  const city = useMemo(() => generateCity(meta), [meta]);
  const [show, setShow] = useState({ cars: true, power: false, cameras: true });
  const toggle = (k) => setShow((s) => ({ ...s, [k]: !s[k] }));

  return (
    <>
      <Canvas shadows camera={{ position: [0, 260, 420], fov: 45, near: 1, far: 5000 }}>
        <fog attach="fog" args={['#c9d6e2', 700, 2200]} />
        <Sky sunPosition={SUN} turbidity={5} rayleigh={1.2} mieCoefficient={0.004} distance={3000} />
        <Environment resolution={128} frames={1}>
          <Sky sunPosition={SUN} turbidity={5} rayleigh={1.2} />
        </Environment>
        <hemisphereLight args={['#dfe9f5', '#5a5040', 0.35]} />
        <directionalLight
          position={SUN}
          intensity={2.6}
          color="#fff3e0"
          castShadow
          shadow-mapSize={[4096, 4096]}
          shadow-bias={-0.0004}
          shadow-normalBias={0.6}
          shadow-camera-left={-520}
          shadow-camera-right={520}
          shadow-camera-top={520}
          shadow-camera-bottom={-520}
          shadow-camera-near={10}
          shadow-camera-far={1600}
        />
        <Terrain city={city} />
        <Water city={city} />
        <Roads city={city} />
        <Buildings city={city} />
        <Trees city={city} />
        <TrafficLights city={city} />
        {show.power && <PowerLines city={city} />}
        {show.cameras && <Cameras city={city} />}
        {show.cars && <Cars city={city} />}
        <OrbitControls maxPolarAngle={Math.PI / 2.1} minDistance={30} maxDistance={1400} />
        <EffectComposer multisampling={0}>
          <N8AO aoRadius={8} distanceFalloff={1} intensity={2.5} halfRes />
          <SMAA />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        </EffectComposer>
        <Stats />
      </Canvas>
      <div className="hud">
        <button onClick={onBack}>← Globe</button>
        <h1>{meta.name}</h1>
        {Object.keys(show).map((k) => (
          <label key={k}>
            <input type="checkbox" checked={show[k]} onChange={() => toggle(k)} /> {k}
          </label>
        ))}
      </div>
    </>
  );
}
