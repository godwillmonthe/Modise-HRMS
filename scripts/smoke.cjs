const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');
const profile = mkdtempSync(join(tmpdir(), 'baroju-smoke-'));
for (const phase of ['create', 'restart','correction','signature']) {
  const result = spawnSync(require('electron'), ['scripts/smoke-window.cjs', ['signature','correction'].includes(phase)?mkdtempSync(join(tmpdir(),'baroju-correction-')):profile, phase], {
    stdio: 'inherit', timeout: 240000, env: { ...process.env, ELECTRON_RENDERER_URL: '' }
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(1);
  console.log(phase + ' passed');
}
