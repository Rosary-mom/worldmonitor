import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(resolve(root, rel), 'utf-8');

describe('hosted site stays off serverless functions', () => {
  it('does not upload the api directory to Vercel', () => {
    const ignore = read('.vercelignore');
    assert.match(ignore, /^\/api$/m);
  });

  it('does not run middleware on static favicon requests', () => {
    const middleware = read('middleware.ts');
    assert.match(middleware, /matcher:\s*\['\/api\/:path\*'\]/);
    assert.doesNotMatch(middleware, /\/favico\/:path\*/);
  });

  it('has no cron schedules', () => {
    const vercel = JSON.parse(read('vercel.json'));
    assert.equal(vercel.crons, undefined);
  });

  it('gates production browser fetches and skips the data refresh loop', () => {
    const gate = read('src/services/hosted-static.ts');
    const main = read('src/main.ts');
    const app = read('src/App.ts');
    const loader = read('src/app/data-loader.ts');
    assert.match(gate, /installHostedStaticFetchGate/);
    assert.match(gate, /pathname\.startsWith\('\/api\/'\)/);
    assert.match(main, /installHostedStaticFetchGate\(\)/);
    assert.match(app, /if \(!isHostedStaticSite\(\)\) \{\s*this\.setupRefreshIntervals\(\)/);
    assert.match(loader, /if \(isHostedStaticSite\(\)\) return;/);
  });

  it('does not poll organigramm state files', () => {
    for (const file of [
      'public/rosary-atlas/organigramm-widget.html',
      'public/rosary-atlas/organigramm-v2.html',
    ]) {
      const html = read(file);
      assert.match(html, /const httpMode = false/);
      assert.doesNotMatch(html, /await poll\(\)/);
      assert.doesNotMatch(html, /fetch\(file/);
    }
  });

  it('keeps the atlas document outside the app shell that the dashboard replaces', () => {
    const html = read('index.html');
    const appClose = html.indexOf('</div>\n\n    <!-- ROSARY-ATLAS');
    const atlas = html.indexOf('id="rosary-atlas-graph"');
    assert.ok(atlas > appClose && appClose > 0);
  });
});
