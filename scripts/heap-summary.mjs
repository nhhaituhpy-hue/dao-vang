// Analyze only locally collected snapshots of the synthetic Playwright context.
// Do not publish heap strings, host paths or the underlying snapshots.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const label = process.argv[2];
assert.ok(label && /^[a-z0-9_-]+$/i.test(label), 'usage: node scripts/heap-summary.mjs <PERF_LABEL>');
const root = resolve('test-results/heaps', label);
const minutes = readdirSync(root).filter(name => /^\d+\.heapsnapshot$/.test(name)).map(parseFloat).sort((a, b) => a - b);
assert.ok(minutes.length >= 2, 'Need at least two samples');

function summarize(minute) {
  const { snapshot: { meta }, nodes, edges, strings } = JSON.parse(readFileSync(resolve(root, `${minute}.heapsnapshot`), 'utf8'));
  const size = meta.node_fields.length, stride = meta.edge_fields.length;
  const nodeTypes = meta.node_types[0], edgeTypes = meta.edge_types[0];
  assert.deepEqual(meta.node_fields.slice(0, 5), ['type', 'name', 'id', 'self_size', 'edge_count']);
  assert.deepEqual(meta.edge_fields.slice(0, 3), ['type', 'name_or_index', 'to_node']);
  const types = {};
  const groups = new Map();
  const owners = new Map();
  // Count incoming, non-weak edges to backing arrays. This is attribution by direct owner,
  // not retained size. Never sum it with node self_size or treat it as a dominator tree.
  for (let i = 0, edge = 0; i < nodes.length; i += size) {
    const type = nodeTypes[nodes[i]], name = strings[nodes[i + 1]];
    const bytes = nodes[i + 3];
    types[type] = (types[type] ?? 0) + bytes;
    if (type === 'object' || type === 'native') {
      const key = `${type}/${name}`;
      const group = groups.get(key) ?? { count: 0, bytes: 0 };
      group.count++;
      group.bytes += bytes;
      groups.set(key, group);
    }
    for (let n = nodes[i + 4]; n > 0; n--, edge += stride) {
      const to = edges[edge + 2];
      if (nodeTypes[nodes[to]] !== 'array' || edgeTypes[edges[edge]] === 'weak') continue;
      const key = type === 'object' ? name : type;
      owners.set(key, (owners.get(key) ?? 0) + nodes[to + 3]);
    }
  }
  return { minute, types, groups, owners };
}

const samples = minutes.map(summarize);
const fields = ['code', 'array', 'string', 'object', 'closure', 'object shape', 'native'];
console.table(samples.map(({ minute, types }) => Object.fromEntries([['minute', minute], ...fields.map(key => [key, types[key]])])));
const first = samples[0], last = samples.at(-1);
const growth = [...last.groups].map(([key, group]) => ({
  key: key.slice(0, 60), count: group.count - (first.groups.get(key)?.count ?? 0), bytes: group.bytes - (first.groups.get(key)?.bytes ?? 0),
}));
console.table(growth.sort((a, b) => b.bytes - a.bytes).slice(0, 12));
console.table([...last.owners].map(([owner, bytes]) => ({ owner: owner.slice(0, 60), delta: bytes - (first.owners.get(owner) ?? 0) }))
  .sort((a, b) => b.delta - a.delta).slice(0, 8));
