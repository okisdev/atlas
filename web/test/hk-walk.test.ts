import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { IndoorGraph, StationPlan } from 'atlas-pipeline/formats';
import { indoorPath } from '../src/search/indoor.ts';
test('step free and gate preferences never reverse a one way edge or invent a path', () => {
  const graph: IndoorGraph = {
    nodes: [
      [0, 0, 0],
      [1, 0, 1],
      [1, 0, 2],
      [1, 1, 0],
    ],
    links: [
      [0, 1, 10, 3, 1, 0],
      [1, 2, 10, 0, 0, 0],
      [0, 3, 20, 0, 0, 0],
      [3, 2, 20, 1, 0, 0],
    ],
    anchors: { a: 0, b: 2 },
    gates: [1],
  };
  assert.equal(indoorPath(graph, 'a', 'b', 'short')?.metres, 2);
  assert.equal(indoorPath(graph, 'a', 'b', 'stepFree')?.metres, 4);
  assert.equal(indoorPath(graph, 'a', 'b', 'outsideGates')?.metres, 4);
  assert.equal(indoorPath(graph, 'b', 'a', 'short'), undefined);
});
test('Sung Wong Toi has a three dimensional exit to platform route', () => {
  const load = (k: string) =>
    JSON.parse(
      readFileSync(new URL('../../dist/latest/catalog/transit/hk/' + k + '/hk-suw.json', import.meta.url), 'utf8'),
    );
  const g: IndoorGraph = load('walk'),
    plan: StationPlan = load('indoor');
  const choices = plan.floors.flatMap((fl, i) => fl.facilities.map((f, j) => ({ f, id: i + '/' + j })));
  const route = indoorPath(
    g,
    choices.find((c) => c.f.ref === 'A')!.id,
    choices.find((c) => c.f.kind === 'platform')!.id,
    'short',
  );
  assert.ok(route && route.metres > 10 && route.steps.some((s) => s.kind > 0));
});
