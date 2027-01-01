#!/usr/bin/env node
/**
 * Writes `assets/new-order.wav`: the short two-tone beep the cafe plays when a guest's phone order
 * arrives (`src/features/cafe/sound`). 0.3 s, mono, 16-bit, 11.025 kHz, about 7 KB. Run again
 * only to change the sound: `node scripts/make-new-order-sound.mjs`.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 11025;
const SECONDS = 0.3;
const count = Math.round(RATE * SECONDS);
const data = Buffer.alloc(count * 2);
for (let i = 0; i < count; i += 1) {
  const time = i / RATE;
  // Two notes (880 Hz, then 1175 Hz), each faded in and out so there is no click.
  const second = time >= SECONDS / 2;
  const local = second ? time - SECONDS / 2 : time;
  const fade = Math.min(1, local / 0.01, (SECONDS / 2 - local) / 0.03);
  const sample = Math.sin(2 * Math.PI * (second ? 1175 : 880) * time) * 0.6 * Math.max(0, fade);
  data.writeInt16LE(Math.round(sample * 32767), i * 2);
}
const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + data.length, 4);
header.write('WAVEfmt ', 8);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(1, 22);
header.writeUInt32LE(RATE, 24);
header.writeUInt32LE(RATE * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write('data', 36);
header.writeUInt32LE(data.length, 40);
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'new-order.wav');
writeFileSync(out, Buffer.concat([header, data]));
console.log(`${out}: ${44 + data.length} bytes`);
