import { useState } from 'react';
import Globe from './globe/Globe.jsx';
import CityView from './city/CityView.jsx';

export default function App() {
  const [cityId, setCityId] = useState(null);
  return cityId ? <CityView cityId={cityId} onBack={() => setCityId(null)} /> : <Globe onSelect={setCityId} />;
}
