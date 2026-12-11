import fs from 'node:fs';
import path from 'node:path';

const roots = [
  path.join(process.cwd(), 'rust', 'freeaibot-relay', 'target', 'wasm32-unknown-unknown', 'release', 'freeaibot_relay.wasm'),
  path.join(process.env.USERPROFILE || '', 'AppData', 'Local', 'CargoTarget', 'wasm32-unknown-unknown', 'release', 'freeaibot_relay.wasm'),
];

const source = roots.find((p) => p && fs.existsSync(p));
if (!source) {
  console.error('[sync-wasm] freeaibot_relay.wasm tidak ditemukan di:', roots.join(', '));
  process.exit(1);
}

const outDir = path.join(process.cwd(), 'public', 'wasm');
fs.mkdirSync(outDir, { recursive: true });
const target = path.join(outDir, 'freeaibot_relay.wasm');
fs.copyFileSync(source, target);
const sizeKb = (fs.statSync(target).size / 1024).toFixed(1);
console.log(`[sync-wasm] Tersalin ke ${path.relative(process.cwd(), target)} (${sizeKb} KB)`);
