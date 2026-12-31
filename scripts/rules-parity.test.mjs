import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { run } from './rules-parity.mjs';

function tree(files) {
  const root = mkdtempSync(join(tmpdir(), 'rules-'));
  for (const [path, text] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, text);
  }
  return root;
}

describe('rules-parity', () => {
  it('skips when the web copy is not there', () => {
    const lines = [];
    expect(
      run({
        appRoot: tree({ 'packages/shop-rules/src/a.ts': 'x' }),
        platformDir: tree({}),
        log: (l) => lines.push(l),
      }),
    ).toBe(0);
    expect(lines[0]).toMatch(/^skip:/);
  });

  it('passes on identical copies and fails on any drift', () => {
    const app = tree({ 'packages/shop-rules/src/a.ts': 'x', 'packages/shop-rules/src/b.ts': 'y' });
    expect(
      run({
        appRoot: app,
        platformDir: tree({
          'platform/shop-rules/src/a.ts': 'x',
          'platform/shop-rules/src/b.ts': 'y',
        }),
        log: () => undefined,
      }),
    ).toBe(0);
    const lines = [];
    expect(
      run({
        appRoot: app,
        platformDir: tree({
          'platform/shop-rules/src/a.ts': 'X',
          'platform/shop-rules/src/c.ts': 'z',
        }),
        log: (l) => lines.push(l),
      }),
    ).toBe(1);
    expect(lines).toEqual([
      'missing here: c.ts',
      'missing in inventory-platform: b.ts',
      'different: a.ts',
      'shop-rules parity: 3 finding(s)',
    ]);
  });
});
