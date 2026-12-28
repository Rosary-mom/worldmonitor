import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import aisHandler from '../api/ais-snapshot.js';
import openskyHandler from '../api/opensky.js';
import telegramHandler from '../api/telegram-feed.js';
import polymarketHandler from '../api/polymarket.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const readSrc = (relPath) => readFileSync(resolve(root, relPath), 'utf-8');

function collectApiHandlers(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      collectApiHandlers(full, acc);
      continue;
    }
    if (!/\.(js|ts)$/.test(entry)) continue;
    if (entry.startsWith('_') || entry.endsWith('.test.mjs') || entry.endsWith('.test.js')) continue;
    if (entry === 'city-coords.ts') continue;
    acc.push(full);
  }
  return acc;
}

describe('fluid CPU budget guardrails', () => {
  it('caps every Vercel function at 10 seconds', () => {
    const vercelConfig = JSON.parse(readSrc('vercel.json'));
    assert.equal(vercelConfig.functions['api/**/*.js'].maxDuration, 10);
    assert.equal(vercelConfig.functions['api/**/*.ts'].maxDuration, 10);
    assert.equal(vercelConfig.functions['api/*.js'], undefined);

    for (const file of collectApiHandlers(resolve(root, 'api'))) {
      const src = readFileSync(file, 'utf-8');
      assert.match(
        src,
        /maxDuration:\s*10/,
        `${file} should export maxDuration 10`,
      );
    }
  });

  it('returns cacheable empty payloads when WS_RELAY_URL is missing', async () => {
    const previous = process.env.WS_RELAY_URL;
    delete process.env.WS_RELAY_URL;
    const req = new Request('https://monitor.rosenkranz.eu.com/api/ais-snapshot');

    try {
      const ais = await aisHandler(req);
      assert.equal(ais.status, 200);
      assert.match(ais.headers.get('Cache-Control') || '', /s-maxage=300/);
      const aisBody = await ais.json();
      assert.equal(aisBody.configured, false);
      assert.deepEqual(aisBody.disruptions, []);

      const opensky = await openskyHandler(new Request('https://monitor.rosenkranz.eu.com/api/opensky'));
      assert.equal(opensky.status, 200);
      assert.match(opensky.headers.get('Cache-Control') || '', /s-maxage=300/);
      assert.equal((await opensky.json()).configured, false);

      const telegram = await telegramHandler(new Request('https://monitor.rosenkranz.eu.com/api/telegram-feed'));
      assert.equal(telegram.status, 200);
      assert.match(telegram.headers.get('Cache-Control') || '', /s-maxage=300/);

      const polymarket = await polymarketHandler(new Request('https://monitor.rosenkranz.eu.com/api/polymarket'));
      assert.equal(polymarket.status, 200);
      assert.match(polymarket.headers.get('Cache-Control') || '', /s-maxage=300/);
      assert.deepEqual(await polymarket.json(), []);
    } finally {
      if (previous == null) delete process.env.WS_RELAY_URL;
      else process.env.WS_RELAY_URL = previous;
    }
  });

  it('lengthens AIS polling to 5 minutes and backs off after relay failures', () => {
    const src = readSrc('src/services/maritime/index.ts');
    assert.match(src, /SNAPSHOT_POLL_INTERVAL_MS = HOSTED_POLL_MS/);
    assert.match(src, /RELAY_FAILURE_STOP_THRESHOLD = 3/);
    assert.match(src, /document\.hidden/);
  });

  it('polls service status on the hosted 5 minute visible interval', () => {
    const src = readSrc('src/components/ServiceStatusPanel.ts');
    assert.match(src, /startVisiblePoll/);
    assert.doesNotMatch(src, /setInterval\(\(\) => this\.fetchStatus\(\), 60000\)/);
  });
});
