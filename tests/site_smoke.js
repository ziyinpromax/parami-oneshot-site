// One Shot Browser site — site.js smoke test (node vm + stubs).
// Loads site.js with stubbed DOM/localStorage and verifies it binds
// once, generates a well-formed OS-XXXX-XXXX token, and never sends
// a token anywhere (no fetch of tokens in the source is asserted in
// run_tests.py).
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = path.join(__dirname, '..');
const js = fs.readFileSync(path.join(dir, 'site.js'), 'utf8');

const store = {};
const els = {};
const handlers = {};
function makeEl(id) {
  return {
    id: id || '', value: '', textContent: '', innerHTML: '', style: {},
    classList: { add: () => {}, remove: () => {} },
    addEventListener: (ev, fn) => {
      handlers[(id || 'anon') + ':' + ev] = fn;
    },
    appendChild: () => {}, querySelector: () => makeEl('mini'),
  };
}
const sandbox = {
  console,
  window: {},
  document: {
    readyState: 'complete',
    addEventListener: () => {},
    getElementById: (id) => { if (!els[id]) els[id] = makeEl(id); return els[id]; },
    createElement: makeEl,
    body: { classList: { add: () => {}, remove: () => {} }, appendChild: () => {}, removeChild: () => {} },
  },
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  },
  navigator: { clipboard: { writeText: () => Promise.resolve() }, onLine: false },
  location: { protocol: 'file:' },
  setTimeout: (fn) => 0,
  JSON,
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.window.crypto = { getRandomValues: (buf) => { for (let i = 0; i < buf.length; i++) buf[i] = (i * 2654435761) >>> 0; return buf; } };
vm.createContext(sandbox);

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('PASS  ' + name);
  else { failed++; console.log('FAIL  ' + name + (extra ? ' -- ' + extra : '')); }
}

vm.runInContext(js, sandbox);
check('site.js loads without throwing', sandbox.__osbSiteBound !== false);
check('token generate bound', !!handlers['tokenGen:click']);
check('token copy bound', !!handlers['tokenCopy:click']);
check('token revoke bound', !!handlers['tokenRevoke:click']);
check('token used bound', !!handlers['tokenUsed:click']);
check('github save bound', !!handlers['ghTokenSave:click']);

// Click generate -> one active OS-XXXX-XXXX token in localStorage.
handlers['tokenGen:click']();
const tokens = JSON.parse(store['oneshot_tokens'] || '[]');
check('one token stored', tokens.length === 1);
check('token format OS-XXXX-XXXX', /^OS-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(tokens[0].token || ''));
check('token expires ~24h', Math.abs(tokens[0].expires - tokens[0].created - 24 * 3600 * 1000) < 1000);
check('token status active', tokens[0].status === 'active');
// Generate again -> old revoked, one active.
handlers['tokenGen:click']();
const tokens2 = JSON.parse(store['oneshot_tokens'] || '[]');
const actives = tokens2.filter((t) => t.status === 'active');
check('new token revokes old (one active)', tokens2.length === 2 && actives.length === 1);
check('old token revoked', tokens2[0].status === 'revoked');
// GitHub token save: stored, never rendered back.
// NOTE: use the element site.js captured at bind time (don't replace it).
els['ghTokenInput'].value = 'ghp_faketoken123';
handlers['ghTokenSave:click']();
check('github token stored in localStorage only', store['oneshot_github_token'] === 'ghp_faketoken123');
check('github input cleared after save (never shown back)', els['ghTokenInput'].value === '');

if (failed > 0) process.exit(1);
console.log('site_smoke.js: all green');
