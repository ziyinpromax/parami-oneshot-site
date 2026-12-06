/* One Shot Browser site — Token + Settings logic + Service Worker registration.
   All local: no CDN, no server, no fetch of tokens anywhere.
   - Request token: a short one-time JOB TICKET (OS-XXXX-XXXX). The user
     copies it and pastes it to Muse in chat when asking Muse to build a
     website, so Muse can match the request to this offline site. It is
     NOT a login password and NOT a GitHub credential.
   - GitHub token (if publishing ever needs one) lives ONLY in the
     browser's own Settings below: masked input, localStorage only, never
     displayed back, never pasted in chat, never put in the token box.
   - One active request token at a time; generating a new one revokes
     the old one. Tokens live in localStorage only, 24h expiry.
   - No token is baked into any site file. */
(function () {
  'use strict';

  var TOKEN_KEY = 'oneshot_tokens';
  var GH_KEY = 'oneshot_github_token';
  var TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
  var CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I confusion

  function $(id) { return document.getElementById(id); }

  function loadTokens() {
    try { return JSON.parse(localStorage.getItem(TOKEN_KEY) || '[]'); }
    catch (e) { return []; }
  }
  function saveTokens(list) {
    try { localStorage.setItem(TOKEN_KEY, JSON.stringify(list)); } catch (e) { /* storage full/blocked */ }
  }
  function statusOf(t) {
    if (t.status === 'revoked') return 'revoked';
    if (t.status === 'used') return 'used';
    if (Date.now() > t.expires) return 'expired';
    return 'active';
  }
  function statusLabel(s) {
    if (s === 'active') return 'Active — သုံးလို့ရတယ်';
    if (s === 'used') return 'Used — သုံးပြီးသား';
    if (s === 'revoked') return 'Revoked — ဖျက်ပြီးသား';
    return 'Expired — သက်တမ်း ကုန်ပြီ';
  }
  function fmtTime(ts) {
    try { return new Date(ts).toLocaleString(); } catch (e) { return String(ts); }
  }
  function randomToken() {
    var out = '';
    var buf = new Uint32Array(8);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(buf);
      for (var i = 0; i < 8; i++) out += CHARS[buf[i] % CHARS.length];
    } else {
      for (var j = 0; j < 8; j++) out += CHARS[Math.floor(Math.random() * CHARS.length)];
    }
    return 'OS-' + out.slice(0, 4) + '-' + out.slice(4);
  }
  function copyText(text, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else {
      fallbackCopy(text);
      done();
    }
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
  }

  function renderTokens() {
    var list = loadTokens();
    var current = $('tokenCurrent');
    var history = $('tokenHistory');
    if (!current || !history) return;
    var active = null;
    list.forEach(function (t) { if (statusOf(t) === 'active') active = t; });
    if (active) {
      current.innerHTML = '';
      var code = document.createElement('div');
      code.className = 'token-code';
      code.textContent = active.token;
      current.appendChild(code);
      var meta = document.createElement('div');
      meta.className = 'token-meta';
      meta.textContent = 'ထုတ်ချိန်: ' + fmtTime(active.created) + '  •  သက်တမ်း ကုန်ချိန်: ' + fmtTime(active.expires) + '  •  ' + statusLabel('active');
      current.appendChild(meta);
    } else {
      current.innerHTML = '<div class="token-empty">Active token မရှိသေးပါ — အောက်က ခလုတ် နှိပ်ပြီး ထုတ်ပါ။</div>';
    }
    history.innerHTML = '';
    if (!list.length) {
      history.innerHTML = '<div class="token-empty">Token မှတ်တမ်း မရှိသေးပါ။</div>';
      return;
    }
    list.slice().reverse().forEach(function (t) {
      var row = document.createElement('div');
      row.className = 'token-row';
      var st = statusOf(t);
      row.innerHTML = '<span class="token-mini"></span> ';
      row.querySelector('.token-mini').textContent = t.token;
      var info = document.createElement('span');
      info.className = 'token-info';
      info.textContent = fmtTime(t.created) + ' → ' + fmtTime(t.expires) + ' • ' + statusLabel(st);
      row.appendChild(info);
      history.appendChild(row);
    });
  }

  function bindTokens() {
    if (window.__oneShotSiteBound) return;
    window.__oneShotSiteBound = true;

    var gen = $('tokenGen');
    var copy = $('tokenCopy');
    var revoke = $('tokenRevoke');
    var used = $('tokenUsed');
    if (gen) gen.addEventListener('click', function () {
      var list = loadTokens();
      var now = Date.now();
      list.forEach(function (t) { if (statusOf(t) === 'active') t.status = 'revoked'; });
      list.push({ token: randomToken(), created: now, expires: now + TOKEN_TTL_MS, status: 'active' });
      saveTokens(list);
      renderTokens();
    });
    if (copy) copy.addEventListener('click', function () {
      var list = loadTokens();
      var active = null;
      list.forEach(function (t) { if (statusOf(t) === 'active') active = t; });
      if (!active) return;
      copyText(active.token, function () {
        copy.textContent = 'ကူးပြီ ✓';
        setTimeout(function () { copy.textContent = 'Copy'; }, 1500);
      });
    });
    if (revoke) revoke.addEventListener('click', function () {
      var list = loadTokens();
      list.forEach(function (t) { if (statusOf(t) === 'active') t.status = 'revoked'; });
      saveTokens(list);
      renderTokens();
    });
    if (used) used.addEventListener('click', function () {
      var list = loadTokens();
      list.forEach(function (t) { if (statusOf(t) === 'active') t.status = 'used'; });
      saveTokens(list);
      renderTokens();
    });

    // GitHub token — Settings only: masked, localStorage only, never shown back.
    var ghInput = $('ghTokenInput');
    var ghSave = $('ghTokenSave');
    var ghClear = $('ghTokenClear');
    var ghState = $('ghTokenState');
    function ghRefresh() {
      var saved = null;
      try { saved = localStorage.getItem(GH_KEY); } catch (e) { saved = null; }
      if (ghState) ghState.textContent = saved ? 'GitHub token သိမ်းပြီးသား (မပြပါ — လုံခြုံဖို့ ဖုံးထားတယ်)' : 'GitHub token မသိမ်းရသေးပါ';
      if (ghInput) ghInput.value = '';
    }
    if (ghSave) ghSave.addEventListener('click', function () {
      var v = ghInput ? ghInput.value.trim() : '';
      if (!v) return;
      try { localStorage.setItem(GH_KEY, v); } catch (e) { /* ignore */ }
      ghRefresh();
    });
    if (ghClear) ghClear.addEventListener('click', function () {
      try { localStorage.removeItem(GH_KEY); } catch (e) { /* ignore */ }
      ghRefresh();
    });
    ghRefresh();
    renderTokens();
  }

  // Service Worker: HTTP(S) only. From file:// this silently skips —
  // the single-file export covers offline file open instead.
  if ('serviceWorker' in navigator && window.location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* ignore */ });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindTokens);
  } else {
    bindTokens();
  }
})();
