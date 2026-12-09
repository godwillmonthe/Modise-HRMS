const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');
const profile = mkdtempSync(join(tmpdir(), 'baroju-smoke-'));
for (const phase of ['create', 'restart']) {
  const result = spawnSync(require('electron'), ['scripts/smoke-window.cjs', profile, phase], {
    stdio: 'inherit', timeout: process.env.BAROJU_UI_REVIEW==='1'?240000:120000, env: { ...process.env, ELECTRON_RENDERER_URL: '' }
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(1);
  console.log(phase + ' passed');
}
