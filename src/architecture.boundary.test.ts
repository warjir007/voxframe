import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

// Domain boundary ratchet (see docs/architecture-boundaries.md).
// Allowed direction: app -> editor/player/avatar3d -> core.
// Deprecated barrel trees (src/components, src/lib) are excluded: they
// only re-export and cannot be deleted through the snapshot push route.
// Counts below are ceilings — lower them when an edge is removed, never
// raise them to make a new violation pass.

const SRC = dirname(fileURLToPath(import.meta.url));

const CEILINGS: Record<string, number> = {
  'core->editor': 0,
  'core->player': 0,
  'core->app': 0,
  'core->avatar3d': 0,
  'player->editor': 0,
  'player->app': 1, // usePortraitBufferAudioLogic -> app/logic/useRefSyncLogic
  'editor->app': 2, // anchor handlers -> app state/logic (AppContext seam)
  'avatar3d->editor': 0,
  'avatar3d->app': 0,
};

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(name) && !name.includes('.test.')) out.push(p);
  }
  return out;
}

const counts: Record<string, number> = {};
for (const file of walk(SRC)) {
  const rel = file.slice(SRC.length + 1);
  const srcDomain = rel.split('/')[0];
  if (srcDomain === 'components' || srcDomain === 'lib') continue;
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/from\s+'(\.[^']+)'|import\('(\.[^']+)'\)/g)) {
    const target = normalize(join(dirname(rel), m[1] ?? m[2]));
    const dstDomain = target.split('/')[0];
    const key = `${srcDomain}->${dstDomain}`;
    if (key in CEILINGS) counts[key] = (counts[key] ?? 0) + 1;
  }
}

for (const [key, ceiling] of Object.entries(CEILINGS)) {
  assert.ok(
    (counts[key] ?? 0) <= ceiling,
    `boundary violation ${key}: ${counts[key]} imports > ceiling ${ceiling}`,
  );
}

console.log('architecture.boundary.test ok', counts);
