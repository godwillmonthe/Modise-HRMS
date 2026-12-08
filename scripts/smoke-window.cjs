const { app } = require('electron');
const { resolve } = require('node:path');
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
app.setPath('userData', process.argv[2]);
app.setAppPath(resolve('.'));
const fail = error => { console.error(error instanceof Error ? error.message : 'Electron smoke check failed'); app.exit(1); };
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);
app.on('browser-window-created', (_event, window) => {
  const contents = window.webContents;
  contents.debugger.attach('1.3');
  contents.debugger.on('message', (_event, method, params) => {
    if (method === 'Runtime.exceptionThrown') fail(new Error('Unhandled renderer exception'));
    const url = method === 'Network.requestWillBeSent' ? params.request.url :
      method === 'Network.webSocketCreated' ? params.url : '';
    if (/^(https?|wss?):/i.test(url)) fail(new Error('Unexpected renderer network request'));
  });
  void contents.debugger.sendCommand('Network.enable');
  void contents.debugger.sendCommand('Runtime.enable');
  contents.on('render-process-gone', fail);
  contents.on('console-message', event => {
    if (event.level === 'error') fail(new Error(event.message));
  });
  contents.once('did-finish-load', async () => {
    const evaluate = expression => contents.executeJavaScript(expression);
    async function until(expression) {
      for (let attempt = 0; attempt < 100; attempt++) {
        if (await evaluate(expression)) return;
        await new Promise(done => setTimeout(done, 75));
      }
      throw new Error('Timed out waiting for ' + expression);
    }
    await until("document.querySelector('header img')?.naturalWidth > 0");
    const original = readFileSync(resolve('resources/branding/letterhead.svg'));
    assert.equal(await evaluate("document.querySelector('header img').src === " +
      JSON.stringify('data:image/svg+xml;base64,' + original.toString('base64'))), true);
    assert.equal(await evaluate("document.querySelector('h1').textContent"), 'Dashboard');
    for (const page of ['Leave', 'Documents', 'Reports', 'Settings', 'Dashboard', 'Employees']) {
      const title = JSON.stringify(page);
      await evaluate("Array.from(document.querySelectorAll('aside button')).find(button => button.textContent === " + title + ").click()");
      await until("document.querySelector('h1').textContent === " + title);
    }
    await until("Boolean(document.querySelector('form'))");
    if (process.argv[3] === 'create') {
      await evaluate(`Array.from(document.querySelectorAll('input')).forEach((input, index) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input,
          ['PHASE0-TEST', 'Fictional Example', 'Test position', 'Demo site'][index]);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }); document.querySelector('form').requestSubmit()`);
    }
    await until("document.querySelector('tbody')?.textContent.includes('PHASE0-TESTFictional Example')");
    assert.equal(await evaluate("performance.getEntriesByType('resource').some(entry => /^https?:/.test(entry.name))"), false);
    app.quit();
  });
});
require('../out/main/index.js');
