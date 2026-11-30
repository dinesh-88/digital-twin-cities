import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity, CITIES } from '../index.js';

for (const c of CITIES) {
  test(`${c.name} (${c.archetype})`, () => {
    const city = generateCity(c);
    assert.deepEqual(city, generateCity(c), 'same seed must give identical city');

    const adj = city.nodes.map(() => []);
    for (const e of city.edges) adj[e.a].push(e.b), adj[e.b].push(e.a);
    const seen = new Set([0]);
    const stack = [0];
    while (stack.length) for (const n of adj[stack.pop()]) if (!seen.has(n)) seen.add(n), stack.push(n);
    assert.equal(seen.size, city.nodes.length, 'road graph must be connected');

    assert.ok(city.buildings.length > 50, `too few buildings: ${city.buildings.length}`);
    assert.ok(city.buildings.every((b) => city.power.substations[b.substation]), 'every building needs power');
    const count = (t) => city.buildings.filter((b) => b.type === t).length;
    assert.deepEqual([count('fire'), count('police'), count('hospital'), count('substation')], [2, 1, 1, 5]);
    assert.ok(city.lights.length > 0 && city.cameras.length === 8);
    assert.ok(city.trees.length > 100, `too few trees: ${city.trees.length}`);
  });
}
