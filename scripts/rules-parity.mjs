#!/usr/bin/env node
/**
 * Shared-rules parity: `packages/shop-rules/src/**` in this repository must be byte-identical to
 * `platform/shop-rules/src/**` in the web monorepo (`inventory-platform`). Same idea as the Stockkart
 * Team app's protocol parity.
 *
 *   node scripts/rules-parity.mjs                      # web repo at ../inventory-platform
 *   INVENTORY_PLATFORM_DIR=/path/to/inventory-platform node scripts/rules-parity.mjs
 *
 * Exit 0 with a `skip:` line when the web copy does not exist (a clone of this repository alone,
 * or before the web package lands). Otherwise every missing or different file is printed and the
 * exit code is 1. Plain Node, no dependency; `compareRules` is exported for the test.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

function listFiles(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  const walk = (current) => {
    for (const name of readdirSync(current).sort()) {
      const path = join(current, name);
      if (statSync(path).isDirectory()) walk(path);
      else out.push(relative(dir, path).split(sep).join('/'));
    }
  };
  walk(dir);
  return out.sort();
}

/** Compares two `src` folders. */
export function compareRules(appSrc, platformSrc) {
  const result = { identical: [], missingInApp: [], missingInPlatform: [], different: [] };
  const app = new Set(listFiles(appSrc));
  const platform = new Set(listFiles(platformSrc));
  for (const file of [...new Set([...app, ...platform])].sort()) {
    if (!app.has(file)) result.missingInApp.push(file);
    else if (!platform.has(file)) result.missingInPlatform.push(file);
    else if (readFileSync(join(appSrc, file)).equals(readFileSync(join(platformSrc, file))))
      result.identical.push(file);
    else result.different.push(file);
  }
  return result;
}

export function run({ appRoot, platformDir, log = console.log }) {
  const platformSrc = join(platformDir, 'platform', 'shop-rules', 'src');
  if (!existsSync(platformSrc)) {
    log(`skip: ${platformSrc} not found`);
    return 0;
  }
  const r = compareRules(join(appRoot, 'packages', 'shop-rules', 'src'), platformSrc);
  for (const f of r.missingInApp) log(`missing here: ${f}`);
  for (const f of r.missingInPlatform) log(`missing in inventory-platform: ${f}`);
  for (const f of r.different) log(`different: ${f}`);
  const findings = r.missingInApp.length + r.missingInPlatform.length + r.different.length;
  if (findings > 0) {
    log(`shop-rules parity: ${findings} finding(s)`);
    return 1;
  }
  log(`shop-rules parity: ${r.identical.length} files identical`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const platformDir = resolve(
    process.env.INVENTORY_PLATFORM_DIR ?? join(appRoot, '..', 'inventory-platform'),
  );
  process.exit(run({ appRoot, platformDir }));
}
