// One Shot Browser site — auth smoke test (node vm + stubs).
// Loads auth.js, verifies the SHA-256 vectors and the full
// request -> accept -> login -> reset -> OTP-once -> force-change ->
// suspend -> delete flow, plus the merge/tombstone behaviour.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = path.join(__dirname, '..');
const js = fs.readFileSync(path.join(dir, 'auth.js'), 'utf8');

const store = {};
function makeEl() {
  return {
    hidden: false, value: '', textContent: '', innerHTML: '', style: {},
    classList: { add: () => {}, remove: () => {} },
    addEventListener: () => {}, appendChild: () => {}, querySelector: () => null,
  };
}
const sandbox = {
  console,
  window: {},
  document: {
    readyState: 'complete',
    addEventListener: () => {},
    getElementById: () => null,
    createElement: makeEl,
    body: { classList: { add: () => {}, remove: () => {} } },
    hidden: false,
  },
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  },
  navigator: { onLine: false },
  fetch: () => Promise.reject(new Error('offline in test')),
  btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
  atob: (s) => Buffer.from(s, 'base64').toString('binary'),
  setInterval: () => {},
  unescape, encodeURIComponent, decodeURIComponent, escape,
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('PASS  ' + name);
  else { failed++; console.log('FAIL  ' + name + (extra ? ' -- ' + extra : '')); }
}

vm.runInContext(js, sandbox);
const A = sandbox.window.__osbAuth;
check('auth.js loads without throwing', !!A);
check('sha256(abc) vector', A.sha256Hex('abc') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
check('sha256(empty) vector', A.sha256Hex('') === 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');

// Owner setup + request flow
check('setOwner ok', A.setOwner('owner1', 'ownerpass').ok === true);
check('setOwner twice rejected', A.setOwner('owner2', 'x').ok === false);
const req = A.createRequest('Maung', 'maung', 'userpass');
check('createRequest ok', req.ok === true);
check('duplicate username rejected', A.createRequest('Other', 'maung', 'pass1234').ok === false);
check('owner username cannot be requested', A.createRequest('X', 'owner1', 'pass1234').ok === false);
check('login pending blocked', A.loginResult('maung', 'userpass').ok === false);
const accs = A.getAccounts();
check('one pending account', accs.length === 1 && accs[0].status === 'pending');
check('accept works', A.decideAccount(accs[0].id, 'accept').ok === true);
check('login accepted', A.loginResult('maung', 'userpass').ok === true && A.loginResult('maung', 'userpass').role === 'user');
check('owner login', A.loginResult('owner1', 'ownerpass').role === 'owner');
check('wrong password rejected', A.loginResult('maung', 'wrong').ok === false);

// Reset flow
check('createReset ok', A.createReset('maung').ok === true);
check('second pending reset rejected', A.createReset('maung').ok === false);
const rs = A.getResets();
check('approve reset', A.decideReset(rs[0].id, 'approve').ok === true);
const otp1 = A.fetchOtp('maung');
check('fetchOtp returns 8-char OTP', otp1.ok === true && /^[A-Za-z0-9]{8}$/.test(otp1.otp));
check('fetchOtp second time blocked (once only)', A.fetchOtp('maung').ok === false);
const otp = A.getResets()[0].otp;
const otpLogin = A.loginResult('maung', otp);
check('OTP login ok + forceChange', otpLogin.ok === true && otpLogin.forceChange === true);
check('OTP reuse blocked', A.loginResult('maung', otp).ok === false);
check('changePassword works', A.changePassword('maung', 'newpass123').ok === true);
check('login with new password', A.loginResult('maung', 'newpass123').ok === true);

// Suspend / delete enforcement
check('suspend works', A.decideAccount(accs[0].id, 'suspend').ok === true);
check('login suspended blocked', A.loginResult('maung', 'newpass123').ok === false);
check('enable works', A.decideAccount(accs[0].id, 'enable').ok === true);
check('login re-enabled', A.loginResult('maung', 'newpass123').ok === true);
check('delete removes account', A.decideAccount(accs[0].id, 'delete').ok === true);
check('accounts empty after delete', A.getAccounts().length === 0);
check('login deleted blocked', A.loginResult('maung', 'newpass123').ok === false);
check('re-request after delete allowed', A.createRequest('Maung', 'maung', 'pass9999').ok === true);

// Session validation: accepted-only
A.startSession('maung', 'user');
check('session invalid while pending', A.validSession() === null);
const accs2 = A.getAccounts();
A.decideAccount(accs2[0].id, 'accept');
A.startSession('maung', 'user');
check('session valid when accepted', A.validSession() !== null);
A.decideAccount(accs2[0].id, 'suspend');
check('session invalid after suspend (re-checked)', A.validSession() === null);

// Merge: tombstone beats a stale remote record
const snap = A.snapshot();
check('snapshot has tombstone for deleted id', Object.keys(snap.tombstones).length >= 1);
const merged = A.mergeRemote({ accounts: [{ id: accs[0].id, u: 'maung', status: 'accepted', updated: 1 }], resets: [], tombstones: {}, updated: 1 });
check('merge does not resurrect deleted account', A.getAccounts().find((a) => a.id === accs[0].id) === undefined);

if (failed > 0) process.exit(1);
console.log('auth_smoke.js: all green');
