/* One Shot Browser site — Login + owner approval (REQUEST flow, NO codes).
   Pattern: same as the proven AiTrain site / Parami Chat Admin behaviour.
   PUBLIC SITE (2026-12-08): the page NEVER locks on load — anyone can
   open the site and use it (browser, download) with no login. The
   #authGate overlay appears ONLY when the user opens Owner Admin on
   purpose (header "Owner" link), or when a session is mid force-change
   (OTP login must set a new password). #adminPanel stays owner-only.
   Existing owner data in localStorage is untouched by this change.
   - First visit (Owner link): the OWNER sets his owner username +
     password. Only a SHA-256 hash is stored in localStorage. Muse
     never sees the password. Client-side only — NOT server-grade,
     stated honestly on the page.
   - A new person opens an account from THEIR side: name + username +
     password -> a REQUEST (status pending). It appears in the owner's
     Admin -> Pending Requests. NO code is issued for login.
   - Owner actions per account: Accept / Reject / Suspend / Enable /
     Delete. Only Accept + Enabled accounts can enter. Pending /
     Rejected / Suspended / Deleted = NO entry, checked on EVERY open
     (and re-checked while the page is open) — even if they were
     logged in before. Delete = full removal + session invalidated at
     once; they see "ဝင်ခွင့် မရှိတော့ပါ".
   - Forgot password: username -> RESET request in Admin -> Reset
     Requests. Owner Approves -> app generates a RANDOM one-time
     password (8 chars, never the owner's password, never reused),
     single-use, 15-minute expiry. Requester taps "Check / ယူမယ်" ->
     sees it ONCE, logs in with it, and is FORCED to set a new
     password immediately. Expires after one login or 15 minutes.
     Owner can Reject. A reset request does NOT change the password
     until the owner approves. The OTP lives only in the shared
     request record (localStorage + synced file) — never in site
     files, never emailed, never sent in chat.
   - Shared store: local lists + GitHub Contents API file sync when
     online (repo/path set in Admin Sync; token from Settings,
     localStorage only). HONEST LIMIT: a request created fully
     offline cannot appear on the owner's phone until the site syncs
     online — the request is queued locally and appears when online.
     No instant offline-to-owner delivery is claimed.
   - This request-token feature is SEPARATE from the Muse request
     token in site.js (that one is for asking Muse to build a
     website, not for logging in). */
(function () {
  'use strict';

  var OWNER_KEY = 'osb_owner';
  var ACCOUNTS_KEY = 'osb_accounts';
  var SESSION_KEY = 'osb_session';
  var RESETS_KEY = 'osb_resets';
  var TOMBS_KEY = 'osb_tombstones';
  var SYNC_KEY = 'osb_sync';
  var FILE_KEY = 'osb_file_updated';
  var GH_KEY = 'oneshot_github_token';
  var OTP_TTL_MS = 15 * 60 * 1000;
  var OTP_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  var ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

  function $(id) { return document.getElementById(id); }
  function now() { return Date.now(); }

  /* ---- SHA-256 (sync, works on file:// too) ---- */
  var SHA_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
  function sha256Hex(input) {
    var bytes = [];
    var utf8 = unescape(encodeURIComponent(input));
    for (var i = 0; i < utf8.length; i++) bytes.push(utf8.charCodeAt(i));
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    for (var b = 7; b >= 0; b--) bytes.push((bitLen / Math.pow(2, b * 8)) & 0xff);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    for (var off = 0; off < bytes.length; off += 64) {
      var W = [];
      for (var t = 0; t < 16; t++) {
        W[t] = ((bytes[off + t * 4] << 24) | (bytes[off + t * 4 + 1] << 16) |
                (bytes[off + t * 4 + 2] << 8) | bytes[off + t * 4 + 3]) >>> 0;
      }
      for (t = 16; t < 64; t++) {
        var s0 = (rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3)) >>> 0;
        var s1 = (rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10)) >>> 0;
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
      }
      var a = H[0], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      var bb = H[1];
      for (t = 0; t < 64; t++) {
        var S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
        var ch = ((e & f) ^ (~e & g)) >>> 0;
        var t1 = (h + S1 + ch + SHA_K[t] + W[t]) >>> 0;
        var S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
        var mj = ((a & bb) ^ (a & c) ^ (bb & c)) >>> 0;
        var t2 = (S0 + mj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + bb) >>> 0; H[2] = (H[2] + c) >>> 0;
      H[3] = (H[3] + d) >>> 0; H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0;
      H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    var out = '';
    for (var k = 0; k < 8; k++) {
      var v = H[k];
      for (var s = 28; s >= 0; s -= 4) out += '0123456789abcdef'[(v >>> s) & 0xf];
    }
    return out;
  }

  /* ---- storage helpers ---- */
  function load(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) { return fallback; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* full/blocked */ }
  }
  function loadRaw(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function saveRaw(key, val) {
    try { localStorage.setItem(key, val); } catch (e) { /* ignore */ }
  }
  function randStr(n, chars) {
    var out = '';
    var buf = new Uint32Array(n);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(buf);
      for (var i = 0; i < n; i++) out += chars[buf[i] % chars.length];
    } else {
      for (var j = 0; j < n; j++) out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }
  function newId() { return 'a' + randStr(11, ID_CHARS) + now().toString(36); }
  function fmtTime(ts) {
    try { return new Date(ts).toLocaleString(); } catch (e) { return String(ts); }
  }
  function touch() { saveRaw(FILE_KEY, String(now())); }

  /* ---- pure logic (exposed for tests as window.__osbAuth) ---- */
  function getOwner() { return load(OWNER_KEY, null); }
  function getAccounts() { return load(ACCOUNTS_KEY, []); }
  function getResets() { return load(RESETS_KEY, []); }
  function getTombs() { return load(TOMBS_KEY, {}); }
  function findAccount(list, username) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].u === username) return list[i];
    }
    return null;
  }
  function setOwner(username, password) {
    if (!username || !password || password.length < 4) return { ok: false, msg: 'username + password (အနည်းဆုံး ၄ လုံး) လိုသည်' };
    if (getOwner()) return { ok: false, msg: 'Owner ရှိပြီးသား ဖြစ်သည်' };
    save(OWNER_KEY, { u: username, h: sha256Hex(password) });
    touch();
    return { ok: true };
  }
  function createRequest(name, username, password) {
    if (!name || !username || !password || password.length < 4) {
      return { ok: false, msg: 'နာမည် + username + password (အနည်းဆုံး ၄ လုံး) လိုသည်' };
    }
    var owner = getOwner();
    if (owner && owner.u === username) return { ok: false, msg: 'ဒီ username က owner ရဲ့ username ဖြစ်သည်' };
    var list = getAccounts();
    if (findAccount(list, username)) return { ok: false, msg: 'ဒီ username နဲ့ အကောင့် ရှိပြီးသား (သို့) တောင်းဆိုမှု ရှိပြီးသား' };
    var acc = { id: newId(), name: name, u: username, h: sha256Hex(password),
                status: 'pending', created: now(), updated: now() };
    list.push(acc);
    save(ACCOUNTS_KEY, list);
    touch();
    return { ok: true, id: acc.id };
  }
  function decideAccount(id, action) {
    // action: accept | reject | suspend | enable | delete
    var list = getAccounts();
    var acc = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) acc = list[i];
    if (!acc) return { ok: false, msg: 'အကောင့် မတွေ့ပါ' };
    if (action === 'delete') {
      var tombs = getTombs();
      tombs[id] = now();
      save(TOMBS_KEY, tombs);
      list = list.filter(function (a) { return a.id !== id; });
      save(ACCOUNTS_KEY, list);
      var s = load(SESSION_KEY, null);
      if (s && s.u === acc.u) save(SESSION_KEY, null);
    } else if (action === 'accept') acc.status = 'accepted';
    else if (action === 'reject') acc.status = 'rejected';
    else if (action === 'suspend') acc.status = 'suspended';
    else if (action === 'enable') acc.status = 'accepted';
    else return { ok: false, msg: 'action မမှန်ပါ' };
    if (action !== 'delete') {
      acc.updated = now();
      save(ACCOUNTS_KEY, list);
    }
    touch();
    return { ok: true };
  }
  function loginResult(username, password) {
    // Returns {ok, role, forceChange, msg}. Never returns a password/hash.
    var owner = getOwner();
    if (owner && owner.u === username) {
      if (sha256Hex(password) === owner.h) return { ok: true, role: 'owner' };
      return { ok: false, msg: 'password မှားနေသည်' };
    }
    var acc = findAccount(getAccounts(), username);
    if (!acc) return { ok: false, msg: 'အကောင့် မရှိပါ — အရင် အကောင့် တောင်းပါ' };
    if (acc.status === 'pending') return { ok: false, msg: 'စောင့်နေသည် — owner မလက်ခံရသေးပါ' };
    if (acc.status === 'rejected') return { ok: false, msg: 'တောင်းဆိုမှု ငြင်းပယ်ထားသည်' };
    if (acc.status === 'suspended') return { ok: false, msg: 'အကောင့်ရပ်ထားသည် — owner ကို ဆက်သွယ်ပါ' };
    if (sha256Hex(password) === acc.h) return { ok: true, role: 'user' };
    // One-time password login?
    var resets = getResets();
    for (var i = 0; i < resets.length; i++) {
      var r = resets[i];
      if (r.u === username && r.status === 'approved' && r.otp === password && now() < r.otpExp) {
        r.status = 'used';
        r.updated = now();
        save(RESETS_KEY, resets);
        touch();
        return { ok: true, role: 'user', forceChange: true };
      }
    }
    return { ok: false, msg: 'password မှားနေသည်' };
  }
  function validSession() {
    var s = load(SESSION_KEY, null);
    if (!s || !s.u || !s.role) return null;
    if (s.role === 'owner') {
      var owner = getOwner();
      if (owner && owner.u === s.u) return s;
      return null;
    }
    var acc = findAccount(getAccounts(), s.u);
    if (acc && acc.status === 'accepted') return s;
    return null; // revoked / suspended / deleted -> locked out on next check
  }
  function startSession(username, role, forceChange) {
    save(SESSION_KEY, { u: username, role: role, t: now(), sid: randStr(16, ID_CHARS), forceChange: !!forceChange });
  }
  function clearSession() { save(SESSION_KEY, null); }
  function createReset(username) {
    var acc = findAccount(getAccounts(), username);
    if (!acc) return { ok: false, msg: 'အကောင့် မရှိပါ' };
    if (acc.status !== 'accepted') return { ok: false, msg: 'အကောင့် လက်ခံရသေးတာ မဟုတ်ပါ — reset လုပ်မရပါ' };
    var resets = getResets();
    for (var i = 0; i < resets.length; i++) {
      if (resets[i].u === username && resets[i].status === 'pending') {
        return { ok: false, msg: 'Reset တောင်းဆိုမှု ရှိပြီးသား — owner ကို စောင့်ပါ' };
      }
    }
    resets.push({ id: newId(), u: username, status: 'pending', otp: '', otpExp: 0,
                  created: now(), updated: now(), shown: false });
    save(RESETS_KEY, resets);
    touch();
    return { ok: true };
  }
  function decideReset(id, action) {
    var resets = getResets();
    var r = null;
    for (var i = 0; i < resets.length; i++) if (resets[i].id === id) r = resets[i];
    if (!r) return { ok: false, msg: 'Reset တောင်းဆိုမှု မတွေ့ပါ' };
    if (action === 'approve') {
      r.status = 'approved';
      r.otp = randStr(8, OTP_CHARS);
      r.otpExp = now() + OTP_TTL_MS;
      r.shown = false;
    } else if (action === 'reject') {
      r.status = 'rejected';
      r.otp = '';
    } else return { ok: false, msg: 'action မမှန်ပါ' };
    r.updated = now();
    save(RESETS_KEY, resets);
    touch();
    return { ok: true };
  }
  function fetchOtp(username) {
    // Shows the approved OTP ONCE. Returns {ok, otp} or {ok:false, msg}.
    var resets = getResets();
    var best = null;
    for (var i = 0; i < resets.length; i++) {
      var r = resets[i];
      if (r.u === username && r.status === 'approved' && now() < r.otpExp) {
        if (!best || r.updated > best.updated) best = r;
      }
    }
    if (!best) return { ok: false, msg: 'ယူလို့ရတဲ့ one-time password မရှိပါ — owner လက်ခံပြီးပြီလား၊ ၁၅ မိနစ် ကျော်သွားပြီလား စစ်ပါ' };
    if (best.shown) return { ok: false, msg: 'One-time password ကို တစ်ခါပဲ ပြတယ် — ပြပြီးပြီ။ အသစ် တောင်းဖို့ Reset ထပ်တောင်းပါ' };
    best.shown = true;
    best.updated = now();
    save(RESETS_KEY, resets);
    touch();
    return { ok: true, otp: best.otp, expires: best.otpExp };
  }
  function changePassword(username, newPass) {
    if (!newPass || newPass.length < 4) return { ok: false, msg: 'password အသစ် အနည်းဆုံး ၄ လုံး လိုသည်' };
    var owner = getOwner();
    if (owner && owner.u === username) {
      owner.h = sha256Hex(newPass);
      save(OWNER_KEY, owner);
      touch();
      return { ok: true };
    }
    var list = getAccounts();
    var acc = findAccount(list, username);
    if (!acc) return { ok: false, msg: 'အကောင့် မတွေ့ပါ' };
    acc.h = sha256Hex(newPass);
    acc.updated = now();
    save(ACCOUNTS_KEY, list);
    touch();
    return { ok: true };
  }
  function resetStatusLabel(r) {
    if (r.status === 'approved' && now() >= r.otpExp) return 'Expired — ၁၅ မိနစ် ကုန်ပြီ';
    if (r.status === 'approved') return 'Approved — OTP ထုတ်ပြီးပြီ';
    if (r.status === 'used') return 'Used — သုံးပြီးသား';
    if (r.status === 'rejected') return 'Rejected';
    return 'Pending — စောင့်နေသည်';
  }

  /* ---- GitHub file sync (online only, best effort) ---- */
  function ghToken() { return loadRaw(GH_KEY); }
  function syncCfg() { return load(SYNC_KEY, null); }
  function syncFileName(cfg) { return (cfg && cfg.path) ? cfg.path : 'oneshot-accounts.json'; }
  function b64encode(str) {
    var utf8 = unescape(encodeURIComponent(str));
    var out = '';
    for (var i = 0; i < utf8.length; i++) out += String.fromCharCode(utf8.charCodeAt(i));
    return btoa(out);
  }
  function b64decode(b64) {
    var bin = atob(b64.replace(/\n/g, ''));
    var bytes = [];
    for (var i = 0; i < bin.length; i++) bytes.push(bin.charCodeAt(i));
    var out = '';
    for (var j = 0; j < bytes.length; j++) out += String.fromCharCode(bytes[j]);
    return decodeURIComponent(escape(out));
  }
  function snapshot() {
    return { accounts: getAccounts(), resets: getResets(), tombstones: getTombs(),
             updated: parseInt(loadRaw(FILE_KEY) || '0', 10) || now() };
  }
  function mergeRemote(remote) {
    if (!remote || !remote.accounts) return false;
    var tombs = getTombs();
    Object.keys(remote.tombstones || {}).forEach(function (id) {
      if (!tombs[id] || remote.tombstones[id] > tombs[id]) tombs[id] = remote.tombstones[id];
    });
    save(TOMBS_KEY, tombs);
    function mergeList(local, incoming) {
      var byId = {};
      local.forEach(function (a) { byId[a.id] = a; });
      incoming.forEach(function (a) {
        if (tombs[a.id] && tombs[a.id] > (a.updated || 0)) return; // deleted wins
        if (!byId[a.id] || (a.updated || 0) >= (byId[a.id].updated || 0)) byId[a.id] = a;
      });
      var out = [];
      Object.keys(byId).forEach(function (id) {
        if (!(tombs[id] && tombs[id] > (byId[id].updated || 0))) out.push(byId[id]);
      });
      return out;
    }
    var changed = false;
    var mergedAcc = mergeList(getAccounts(), remote.accounts || []);
    var mergedRes = mergeList(getResets(), remote.resets || []);
    if (JSON.stringify(mergedAcc) !== JSON.stringify(getAccounts())) { save(ACCOUNTS_KEY, mergedAcc); changed = true; }
    if (JSON.stringify(mergedRes) !== JSON.stringify(getResets())) { save(RESETS_KEY, mergedRes); changed = true; }
    return changed;
  }
  function ghApi(path, method, body, token) {
    return fetch('https://api.github.com' + path, {
      method: method,
      headers: { 'Authorization': 'token ' + token, 'Accept': 'application/vnd.github.v3+json',
                 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      if (!r.ok) throw new Error('GitHub HTTP ' + r.status);
      return r.json();
    });
  }
  function syncNow(statusEl) {
    function setState(msg) { if (statusEl) statusEl.textContent = msg; }
    var cfg = syncCfg();
    var token = ghToken();
    if (!cfg || !cfg.owner || !cfg.repo) { setState('Sync မသတ်မှတ်ရသေးပါ — Admin > Sync မှာ repo ထည့်ပါ (local သာ သုံးနေသည်)'); return Promise.resolve(false); }
    if (!token) { setState('GitHub token မရှိပါ — Settings မှာ token ထည့်ပါ (local သာ သုံးနေသည်)'); return Promise.resolve(false); }
    var branch = cfg.branch || 'main';
    var path = syncFileName(cfg);
    var urlPath = '/repos/' + cfg.owner + '/' + cfg.repo + '/contents/' + path + '?ref=' + encodeURIComponent(branch);
    setState('Sync လုပ်နေသည်...');
    return ghApi(urlPath, 'GET', null, token).then(function (remote) {
      var data = null;
      try { data = JSON.parse(b64decode(remote.content || '')); } catch (e) { data = null; }
      var changed = false;
      if (data) changed = mergeRemote(data);
      var localUpdated = parseInt(loadRaw(FILE_KEY) || '0', 10) || 0;
      var remoteUpdated = (data && data.updated) || 0;
      if (!changed && localUpdated <= remoteUpdated && data) {
        setState('Sync ပြီးပြီ — အသစ် မရှိပါ (' + fmtTime(now()) + ')');
        return true;
      }
      var snap = snapshot();
      var body = { message: 'One Shot Browser accounts sync', content: b64encode(JSON.stringify(snap)), branch: branch };
      if (remote && remote.sha) body.sha = remote.sha;
      return ghApi('/repos/' + cfg.owner + '/' + cfg.repo + '/contents/' + path, 'PUT', body, token)
        .then(function () { setState('Sync ပြီးပြီ (' + fmtTime(now()) + ')'); return true; });
    }).catch(function (err) {
      // Remote file missing (404) -> push local as the first version.
      if (String(err && err.message).indexOf('404') >= 0) {
        var snap2 = snapshot();
        return ghApi('/repos/' + cfg.owner + '/' + cfg.repo + '/contents/' + path, 'PUT',
          { message: 'One Shot Browser accounts sync (first)', content: b64encode(JSON.stringify(snap2)), branch: branch }, token)
          .then(function () { setState('Sync ပြီးပြီ — ဖိုင် အသစ် တင်ပြီးပြီ'); return true; })
          .catch(function (e2) { setState('Sync မရပါ — ' + (e2 && e2.message)); return false; });
      }
      setState('Sync မရပါ — အင်တာနက် / repo / token စစ်ပါ (' + (err && err.message) + ')။ Local data ကျန်နေသေးတယ်။');
      return false;
    });
  }
  function syncBestEffort() {
    var cfg = syncCfg();
    if (!cfg || !cfg.owner || !cfg.repo || !ghToken()) return;
    if (!navigator.onLine) return;
    syncNow(null).catch(function () { /* offline: queued locally */ });
  }

  /* ---- DOM binding ---- */
  function showBox(id) {
    ['setupBox', 'loginBox', 'requestBox', 'forgotBox', 'otpBox', 'forceBox'].forEach(function (b) {
      var el = $(b);
      if (el) el.hidden = (b !== id);
    });
  }
  function setMsg(el, msg) { if (el) el.textContent = msg || ''; }
  function unlock(session) {
    var gate = $('authGate');
    if (gate) gate.hidden = true;
    document.body.classList.remove('locked');
    var who = $('whoami');
    if (who) who.textContent = 'ဝင်ထားသည်: ' + session.u + (session.role === 'owner' ? ' (Owner)' : '');
    var admin = $('adminPanel');
    if (admin) admin.hidden = (session.role !== 'owner');
    renderAdmin();
  }
  /* Public site (2026-12-08): the page NEVER locks on load — the gate
     only appears when the user opens Owner Admin on purpose, or when
     a session is mid force-change (OTP login must set a new password).
     lock() only signs out and hides the admin UI; it never shows
     the gate. Existing owner data in localStorage is untouched. */
  function lock(msg) {
    clearSession();
    document.body.classList.remove('locked');
    var gate = $('authGate');
    if (gate) gate.hidden = true;
    var admin = $('adminPanel');
    if (admin) admin.hidden = true;
    var who = $('whoami');
    if (who) who.textContent = '';
    if (msg) setMsg($('loginMsg'), msg);
  }
  function showGate() {
    // Shown only on demand (Owner link): setup if no owner yet,
    // login if an owner exists. Never called on page load.
    var gate = $('authGate');
    if (!gate) return;
    if (!getOwner()) showBox('setupBox');
    else showBox('loginBox');
    gate.hidden = false;
  }
  function refreshHeader() {
    // Whoami + Admin follow the session only; the public page stays open.
    var s = validSession();
    var who = $('whoami');
    if (who) who.textContent = s ? 'ဝင်ထားသည်: ' + s.u + (s.role === 'owner' ? ' (Owner)' : '') : '';
    var admin = $('adminPanel');
    if (admin) admin.hidden = !(s && s.role === 'owner');
    if (s && s.role === 'owner') renderAdmin();
  }
  function revalidate() {
    // Re-checked while open: a revoked/deleted session loses the
    // admin UI, but the public page NEVER locks (no gate on re-check).
    var s = validSession();
    refreshHeader();
    return !!s;
  }
  function renderAdmin() {
    var s = validSession();
    if (!s || s.role !== 'owner') return;
    var pend = $('adminPending');
    var accs = $('adminAccounts');
    var resets = $('adminResets');
    if (pend) {
      var list = getAccounts().filter(function (a) { return a.status === 'pending'; });
      pend.innerHTML = '';
      if (!list.length) pend.innerHTML = '<div class="auth-empty">Pending တောင်းဆိုမှု မရှိပါ။</div>';
      list.forEach(function (a) {
        var row = document.createElement('div');
        row.className = 'auth-row';
        var info = document.createElement('span');
        info.textContent = a.name + ' (@' + a.u + ') — ' + fmtTime(a.created);
        row.appendChild(info);
        var ok = document.createElement('button');
        ok.className = 'btn-auth'; ok.textContent = 'လက်ခံ';
        ok.addEventListener('click', function () { decideAccount(a.id, 'accept'); syncBestEffort(); renderAdmin(); });
        row.appendChild(ok);
        var no = document.createElement('button');
        no.className = 'btn-auth danger'; no.textContent = 'ငြင်းပယ်';
        no.addEventListener('click', function () { decideAccount(a.id, 'reject'); syncBestEffort(); renderAdmin(); });
        row.appendChild(no);
        pend.appendChild(row);
      });
    }
    if (accs) {
      var all = getAccounts().filter(function (a) { return a.status !== 'pending'; });
      accs.innerHTML = '';
      if (!all.length) accs.innerHTML = '<div class="auth-empty">အကောင့် မရှိသေးပါ။</div>';
      all.forEach(function (a) {
        var row = document.createElement('div');
        row.className = 'auth-row';
        var info = document.createElement('span');
        info.textContent = a.name + ' (@' + a.u + ') — ' + a.status;
        row.appendChild(info);
        if (a.status === 'suspended') {
          var en = document.createElement('button');
          en.className = 'btn-auth'; en.textContent = 'ဖွင့်';
          en.addEventListener('click', function () { decideAccount(a.id, 'enable'); syncBestEffort(); renderAdmin(); });
          row.appendChild(en);
        } else if (a.status === 'accepted') {
          var sp = document.createElement('button');
          sp.className = 'btn-auth'; sp.textContent = 'အကောင့်ရပ်';
          sp.addEventListener('click', function () { decideAccount(a.id, 'suspend'); syncBestEffort(); renderAdmin(); });
          row.appendChild(sp);
        }
        var del = document.createElement('button');
        del.className = 'btn-auth danger'; del.textContent = 'ဖျက်';
        del.addEventListener('click', function () {
          if (window.confirm('"' + a.u + '" အကောင့်ကို အပြီးဖျက်မလား? ဖျက်လိုက်ရင် ချက်ချင်း ဝင်မရတော့ပါ။')) {
            decideAccount(a.id, 'delete'); syncBestEffort(); renderAdmin();
          }
        });
        row.appendChild(del);
        accs.appendChild(row);
      });
    }
    if (resets) {
      var rs = getResets();
      resets.innerHTML = '';
      if (!rs.length) resets.innerHTML = '<div class="auth-empty">Reset တောင်းဆိုမှု မရှိပါ။</div>';
      rs.slice().reverse().forEach(function (r) {
        var row = document.createElement('div');
        row.className = 'auth-row';
        var info = document.createElement('span');
        info.textContent = '@' + r.u + ' — ' + resetStatusLabel(r) + ' — ' + fmtTime(r.created);
        row.appendChild(info);
        if (r.status === 'pending') {
          var ap = document.createElement('button');
          ap.className = 'btn-auth'; ap.textContent = 'Approve (OTP ထုတ်မယ်)';
          ap.addEventListener('click', function () { decideReset(r.id, 'approve'); syncBestEffort(); renderAdmin(); });
          row.appendChild(ap);
          var rj = document.createElement('button');
          rj.className = 'btn-auth danger'; rj.textContent = 'Reject';
          rj.addEventListener('click', function () { decideReset(r.id, 'reject'); syncBestEffort(); renderAdmin(); });
          row.appendChild(rj);
        }
        resets.appendChild(row);
      });
    }
    var cfg = syncCfg() || {};
    if ($('syncOwner')) $('syncOwner').value = cfg.owner || '';
    if ($('syncRepo')) $('syncRepo').value = cfg.repo || '';
    if ($('syncPath')) $('syncPath').value = cfg.path || 'oneshot-accounts.json';
    if ($('syncBranch')) $('syncBranch').value = cfg.branch || 'main';
  }

  function bindAuth() {
    if (window.__osbAuthBound) return;
    window.__osbAuthBound = true;

    var setupBtn = $('setupBtn');
    if (setupBtn) setupBtn.addEventListener('click', function () {
      var r = setOwner(($('setupUser') || {}).value, ($('setupPass') || {}).value);
      var pass2 = ($('setupPass2') || {}).value;
      if (r.ok && $('setupPass').value !== pass2) { setMsg($('setupMsg'), 'password နှစ်ခု မတူပါ'); return; }
      if (!r.ok) { setMsg($('setupMsg'), r.msg); return; }
      startSession($('setupUser').value.trim(), 'owner', false);
      syncBestEffort();
      unlock(validSession());
    });
    var loginBtn = $('loginBtn');
    if (loginBtn) loginBtn.addEventListener('click', function () {
      var u = ($('loginUser') || {}).value.trim();
      var p = ($('loginPass') || {}).value;
      var r = loginResult(u, p);
      if (!r.ok) { setMsg($('loginMsg'), r.msg); return; }
      startSession(u, r.role, r.forceChange);
      if (r.forceChange) {
        document.body.classList.remove('locked');
        var gate = $('authGate');
        if (gate) gate.hidden = false;
        showBox('forceBox');
        setMsg($('forceMsg'), 'One-time password နဲ့ ဝင်ပြီ — password အသစ် ချက်ချင်း ထားရမယ်');
        return;
      }
      unlock(validSession());
    });
    var forceBtn = $('forceBtn');
    if (forceBtn) forceBtn.addEventListener('click', function () {
      var s = load(SESSION_KEY, null);
      if (!s) { lock('ဝင်ခွင့် မရှိတော့ပါ'); return; }
      var p1 = ($('forcePass') || {}).value;
      var p2 = ($('forcePass2') || {}).value;
      if (p1 !== p2) { setMsg($('forceMsg'), 'password နှစ်ခု မတူပါ'); return; }
      var r = changePassword(s.u, p1);
      if (!r.ok) { setMsg($('forceMsg'), r.msg); return; }
      var s2 = load(SESSION_KEY, null);
      if (s2) { s2.forceChange = false; save(SESSION_KEY, s2); }
      unlock(validSession());
    });
    var reqBtn = $('reqBtn');
    if (reqBtn) reqBtn.addEventListener('click', function () {
      var r = createRequest(($('reqName') || {}).value.trim(), ($('reqUser') || {}).value.trim(), ($('reqPass') || {}).value);
      setMsg($('reqMsg'), r.ok ? 'တောင်းဆိုမှု ပို့ပြီ — owner လက်ခံမှ ဝင်လို့ရမယ်။ အင်တာနက် မရှိရင် တောင်းဆိုမှု ဒီစက်မှာ စောင့်နေပြီး online ဖြစ်မှ owner ဆီ ရောက်မယ်။' : r.msg);
      if (r.ok) syncBestEffort();
    });
    var forgotBtn = $('forgotBtn');
    if (forgotBtn) forgotBtn.addEventListener('click', function () {
      var r = createReset(($('forgotUser') || {}).value.trim());
      setMsg($('forgotMsg'), r.ok ? 'Reset တောင်းဆိုမှု ပို့ပြီ — owner လက်ခံမှ one-time password ရမယ်' : r.msg);
      if (r.ok) syncBestEffort();
    });
    var otpBtn = $('otpBtn');
    if (otpBtn) otpBtn.addEventListener('click', function () {
      var r = fetchOtp(($('otpUser') || {}).value.trim());
      var out = $('otpOut');
      if (!r.ok) { setMsg($('otpMsg'), r.msg); if (out) out.textContent = ''; return; }
      if (out) out.textContent = 'One-time password: ' + r.otp + '  (၁၅ မိနစ် အတွင်း တစ်ခါသုံး — ဒီတစ်ခါပဲ ပြတယ်)';
      setMsg($('otpMsg'), 'ဒီ password နဲ့ login ဝင်ပြီး password အသစ် ချက်ချင်း ထားပါ');
      syncBestEffort();
    });
    function link(id, box) {
      var el = $(id);
      if (el) el.addEventListener('click', function (e) { e.preventDefault(); showBox(box); });
    }
    link('showRequest', 'requestBox');
    link('showForgot', 'forgotBox');
    link('showOtp', 'otpBox');
    link('backToLogin', 'loginBox');
    link('backToLogin2', 'loginBox');
    link('backToLogin3', 'loginBox');
    var logoutBtn = $('logoutBtn');
    if (logoutBtn) logoutBtn.addEventListener('click', function () { lock(''); });
    var ownerLink = $('ownerLink');
    if (ownerLink) ownerLink.addEventListener('click', function (e) {
      e.preventDefault();
      var s = validSession();
      if (s && s.role === 'owner') {
        // Already signed in as owner: jump to the admin panel.
        var admin = $('adminPanel');
        if (admin) { admin.hidden = false; renderAdmin(); admin.scrollIntoView(); }
        return;
      }
      showGate();
    });
    var gateClose = $('gateClose');
    if (gateClose) gateClose.addEventListener('click', function () {
      var gate = $('authGate');
      if (gate) gate.hidden = true;
    });
    var syncSave = $('syncSave');
    if (syncSave) syncSave.addEventListener('click', function () {
      save(SYNC_KEY, { owner: ($('syncOwner') || {}).value.trim(), repo: ($('syncRepo') || {}).value.trim(),
                       path: ($('syncPath') || {}).value.trim() || 'oneshot-accounts.json',
                       branch: ($('syncBranch') || {}).value.trim() || 'main' });
      setMsg($('syncState'), 'Sync setting သိမ်းပြီ');
    });
    var syncNowBtn = $('syncNowBtn');
    if (syncNowBtn) syncNowBtn.addEventListener('click', function () {
      syncNow($('syncState')).then(function () { renderAdmin(); revalidate(); });
    });

    // Public site: NEVER gate on load. Header/admin follow the
    // session; the gate stays hidden unless the user opens Owner.
    // One exception: a session mid force-change (OTP login) must
    // finish setting a new password, so the gate shows forceBox.
    var s0 = validSession();
    if (s0 && s0.forceChange) {
      document.body.classList.remove('locked');
      var g1 = $('authGate');
      if (g1) g1.hidden = false;
      showBox('forceBox');
    } else if (s0) {
      unlock(s0);
    } else {
      refreshHeader();
    }
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) revalidate();
    });
    setInterval(revalidate, 30000);
    // Best-effort pull when online (requests/approvals appear when synced).
    if (navigator.onLine) syncNow(null).catch(function () { /* offline */ }).then(function () { renderAdmin(); });
  }

  window.__osbAuth = {
    sha256Hex: sha256Hex,
    setOwner: setOwner, createRequest: createRequest, decideAccount: decideAccount,
    loginResult: loginResult, validSession: validSession, startSession: startSession,
    createReset: createReset, decideReset: decideReset, fetchOtp: fetchOtp,
    changePassword: changePassword, getAccounts: getAccounts, getResets: getResets,
    mergeRemote: mergeRemote, snapshot: snapshot
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindAuth);
  } else {
    bindAuth();
  }
})();
