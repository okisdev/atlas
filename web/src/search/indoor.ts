import type { IndoorGraph } from 'atlas-pipeline/formats';
export type WalkMode = 'short' | 'stepFree' | 'outsideGates';
export function indoorPath(graph: IndoorGraph, from: string, to: string, mode: WalkMode) {
  const start = graph.anchors[from],
    end = graph.anchors[to];
  if (!Number.isInteger(start) || !Number.isInteger(end) || start === end) return;
  const gates = new Set(graph.gates);
  const adj = graph.nodes.map(() => [] as [number, number, number][]);
  for (const [u, v, d, k, barrier, both] of graph.links) {
    if (mode === 'stepFree' && (barrier || k === 2 || k === 3 || k === 6)) continue;
    adj[u].push([v, d, k]);
    if (both) adj[v].push([u, d, k]);
  }
  const prev = new Map<number, [number, number, number]>();
  const cost = new Map([[start, 0]]);
  const open = new Set([start]);
  while (open.size) {
    let u = -1;
    let value = Infinity;
    for (const k of open)
      if (cost.get(k)! < value) {
        value = cost.get(k)!;
        u = k;
      }
    if (u < 0) return;
    if (u === end) break;
    open.delete(u);
    for (const [v, d, k] of adj[u]) {
      const total = value + d + (mode === 'outsideGates' && gates.has(v) ? 100000 : 0);
      if (total >= (cost.get(v) ?? Infinity)) continue;
      prev.set(v, [u, d, k]);
      cost.set(v, total);
      open.add(v);
    }
  }
  const steps: { from: IndoorGraph['nodes'][number]; to: IndoorGraph['nodes'][number]; kind: number }[] = [];
  let metres = 0;
  for (let v = end; v !== start;) {
    const edge = prev.get(v);
    if (!edge) return;
    const [u, d, kind] = edge;
    metres += d / 10;
    steps.push({ from: graph.nodes[u], to: graph.nodes[v], kind });
    v = u;
  }
  return { metres: Math.ceil(metres), steps: steps.reverse() };
}
