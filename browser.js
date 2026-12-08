/* One Shot Browser — web home script v1.0.0.
   Plain web version of the app's home search: a URL opens in a NEW
   tab, words go to Google search in a NEW tab. No login, no gate,
   no Android bridge — plain window.open only.
   Suggestions come from the free DuckDuckGo suggest API (no key); on
   any failure the list simply stays hidden — suggestions are never
   faked. Binds itself at its own bottom, guarded once. */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  function resolveTarget(text) {
    var t = (text || '').trim();
    if (!t) return null;
    if (/^https?:\/\//i.test(t)) return t;
    // Looks like a domain (has a dot, no spaces) -> open it directly.
    if (/^[^\s]+\.[^\s]{2,}(\/\S*)?$/.test(t)) return 'https://' + t;
    return 'https://www.google.com/search?q=' + encodeURIComponent(t);
  }

  function openTarget(url) {
    if (!url) return;
    var w = null;
    try { w = window.open(url, '_blank', 'noopener'); } catch (e) { w = null; }
    if (!w) window.location.href = url; // popup blocked -> same tab
  }

  function doSearch() {
    var q = $('q');
    openTarget(resolveTarget(q ? q.value : ''));
  }

  var suggTimer = null;
  var suggAbort = null;
  var suggIndex = -1;

  function hideSugg() {
    var s = $('sugg');
    if (s) { s.hidden = true; s.innerHTML = ''; }
    suggIndex = -1;
  }

  function fetchSugg(text) {
    var box = $('sugg');
    if (!box) return;
    if (suggAbort) { try { suggAbort.abort(); } catch (e) { /* ignore */ } }
    suggAbort = new AbortController();
    var signal = suggAbort.signal;
    var timer = setTimeout(function () { try { suggAbort.abort(); } catch (e) { /* ignore */ } }, 5000);
    fetch('https://ac.duckduckgo.com/ac/?q=' + encodeURIComponent(text) + '&type=list', { signal: signal })
      .then(function (r) { clearTimeout(timer); return r.json(); })
      .then(function (data) {
        var items = [];
        if (data && data.length > 1 && Array.isArray(data[1])) {
          data[1].forEach(function (row) {
            if (row && row.phrase) items.push(row.phrase);
            else if (typeof row === 'string') items.push(row);
          });
        }
        if (!items.length) { hideSugg(); return; }
        box.innerHTML = '';
        items.slice(0, 6).forEach(function (phrase) {
          var li = document.createElement('li');
          li.textContent = phrase;
          li.addEventListener('click', function () {
            var q = $('q');
            if (q) q.value = phrase;
            hideSugg();
            doSearch();
          });
          box.appendChild(li);
        });
        box.hidden = false;
        suggIndex = -1;
      })
      .catch(function () { clearTimeout(timer); hideSugg(); });
  }

  function bindBrowser() {
    if (window.__oneShotBrowserBound) return;
    window.__oneShotBrowserBound = true;

    var q = $('q');
    var go = $('goBtn');
    if (q) {
      q.addEventListener('keydown', function (ev) {
        var box = $('sugg');
        var items = box ? box.querySelectorAll('li') : [];
        if (ev.key === 'Enter') { ev.preventDefault(); hideSugg(); doSearch(); return; }
        if (ev.key === 'Escape') { hideSugg(); return; }
        if (ev.key === 'ArrowDown' && items.length) {
          ev.preventDefault();
          suggIndex = Math.min(suggIndex + 1, items.length - 1);
          items.forEach(function (li, i) { li.classList.toggle('sel', i === suggIndex); });
          if (suggIndex >= 0) q.value = items[suggIndex].textContent;
          return;
        }
        if (ev.key === 'ArrowUp' && items.length) {
          ev.preventDefault();
          suggIndex = Math.max(suggIndex - 1, -1);
          items.forEach(function (li, i) { li.classList.toggle('sel', i === suggIndex); });
          return;
        }
      });
      q.addEventListener('input', function () {
        var text = q.value.trim();
        if (suggTimer) clearTimeout(suggTimer);
        if (text.length < 2) { hideSugg(); return; }
        suggTimer = setTimeout(function () { fetchSugg(text); }, 250);
      });
      q.addEventListener('blur', function () {
        setTimeout(hideSugg, 200);
      });
    }
    if (go) go.addEventListener('click', doSearch);
  }

  window.__osbBrowser = { resolveTarget: resolveTarget };

  // This script is the last thing in browser.html, so the DOM above exists.
  bindBrowser();
})();
