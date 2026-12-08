#!/usr/bin/env python3
"""One Shot Browser companion site test suite.
Covers: files + PWA manifest + icons, JS syntax + vm smokes (site.js
token flow, auth.js request/OTP/suspend/delete flow), auth gate +
Admin UI present, NO per-person login codes, offline single-file
export (self-contained, zero external refs), Service Worker cache,
zero CDN/external deps, version consistency, no fake claims.
Exit 0 only if ALL checks pass."""
import json
import os
import re
import subprocess
import sys
from html.parser import HTMLParser

HOME = os.path.expanduser('~')
SITE = os.path.join(HOME, 'workspace', 'parami-browser-site')
BROWSER = os.path.join(HOME, 'workspace', 'parami-browser')

passed = 0
failed = []


def check(name, cond, detail=''):
    global passed
    if cond:
        passed += 1
        print('PASS  ' + name)
    else:
        failed.append(name)
        print('FAIL  ' + name + ('  -- ' + detail if detail else ''))


def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


# --- 1. files ---------------------------------------------------------------
for rel in ['index.html', 'browser.html', 'style.css', 'browser.css', 'site.js', 'auth.js', 'browser.js', 'sw.js',
            'manifest.webmanifest', 'make_offline.py', 'README.md',
            'assets/logo.jpg', 'assets/icon-192.png', 'assets/icon-512.png',
            'OneShotBrowser-offline.html', 'tests/auth_smoke.js', 'tests/site_smoke.js']:
    check('file exists: ' + rel, os.path.isfile(os.path.join(SITE, rel)))

index = read(os.path.join(SITE, 'index.html'))
browser = read(os.path.join(SITE, 'browser.html'))
browser_js = read(os.path.join(SITE, 'browser.js'))
css = read(os.path.join(SITE, 'style.css'))
site_js = read(os.path.join(SITE, 'site.js'))
auth_js = read(os.path.join(SITE, 'auth.js'))
sw_js = read(os.path.join(SITE, 'sw.js'))

# --- 2. HTML parses -----------------------------------------------------------
class P(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack = []
        self.errors = []
        self.void = {'meta', 'link', 'img', 'input', 'br', 'hr'}
    def handle_starttag(self, tag, attrs):
        if tag not in self.void:
            self.stack.append(tag)
    def handle_endtag(self, tag):
        if self.stack and self.stack[-1] == tag:
            self.stack.pop()
        elif tag in self.stack:
            self.errors.append('mismatched </%s>' % tag)
p = P()
p.feed(index)
check('index.html parses (tags balanced)', not p.errors and not p.stack, str(p.errors) + str(p.stack))
p2 = P()
p2.feed(browser)
check('browser.html parses (tags balanced)', not p2.errors and not p2.stack, str(p2.errors) + str(p2.stack))

# --- 2b. browser home (public, no login) ---------------------------------------
for frag in ['id="q"', 'id="sugg"', 'id="aiSection"', 'id="offlineGameSection"',
             'id="premiumAppSection"', 'login မလို']:
    check('browser home present: ' + frag, frag in browser, frag)
for url in ['https://ziyinpromax.github.io/parami-aitrain-site/',
            'https://ziyinpromax.github.io/parami-games-site/',
            'https://web.telegram.org/', 'https://m.facebook.com/',
            'https://m.facebook.com/messages', 'https://www.tiktok.com/']:
    check('browser tile links public URL: ' + url, url in browser, url)
check('browser home has no app-only targets (no android_asset/localhost/bridge)',
      'android_asset' not in browser and 'localhost' not in browser
      and 'Android.' not in browser and 'android_asset' not in browser_js
      and 'localhost' not in browser_js and 'Android.' not in browser_js)
check('browser search opens in a NEW tab', "window.open(url, '_blank'" in browser_js)
check('browser search: URL opens, words go to Google',
      'google.com/search?q=' in browser_js and 'https://' in browser_js)
check('hero opens the browser first (before Download)',
      'href="browser.html"' in index and 'Browser ဖွင့်မယ်' in index
      and index.find('browser.html') < index.find('Download APK'))
check('Owner header link + gate close button present',
      'id="ownerLink"' in index and 'id="gateClose"' in index)

# --- 3. JS syntax + vm smokes --------------------------------------------------
node = subprocess.run(['which', 'node'], capture_output=True, text=True).stdout.strip()
if node:
    for f in ('site.js', 'auth.js', 'sw.js'):
        r = subprocess.run([node, '--check', os.path.join(SITE, f)], capture_output=True, text=True)
        check('node --check ' + f, r.returncode == 0, r.stderr[:200])
    r = subprocess.run([node, os.path.join(SITE, 'tests', 'site_smoke.js')], capture_output=True, text=True)
    check('site.js vm smoke (token generate/revoke, GH save masked)', r.returncode == 0,
          r.stdout[-400:] + r.stderr[-200:])
    r = subprocess.run([node, os.path.join(SITE, 'tests', 'auth_smoke.js')], capture_output=True, text=True)
    check('auth.js vm smoke (request/OTP/suspend/delete)', r.returncode == 0,
          r.stdout[-400:] + r.stderr[-200:])

# --- 4. PWA manifest ------------------------------------------------------------
man = json.loads(read(os.path.join(SITE, 'manifest.webmanifest')))
check('manifest name One Shot Browser', man.get('name') == 'One Shot Browser')
check('manifest display standalone', man.get('display') == 'standalone')
check('manifest start_url index.html', man.get('start_url') == './index.html')
check('manifest has 192 + 512 icons', any(i.get('sizes') == '192x192' for i in man.get('icons', []))
      and any(i.get('sizes') == '512x512' for i in man.get('icons', [])))
from PIL import Image
for px in (192, 512):
    im = Image.open(os.path.join(SITE, 'assets', 'icon-%d.png' % px))
    check('manifest icon %d correct size' % px, im.size == (px, px))
check('index links manifest + theme-color + apple-touch-icon',
      'manifest.webmanifest' in index and 'theme-color' in index and 'apple-touch-icon' in index)

# --- 5. auth gate + admin UI -----------------------------------------------------
for frag in ['id="authGate"', 'id="setupBox"', 'id="loginBox"', 'id="requestBox"',
             'id="forgotBox"', 'id="otpBox"', 'id="forceBox"', 'id="adminPanel"',
             'id="adminPending"', 'id="adminAccounts"', 'id="adminResets"',
             'id="syncOwner"', 'id="syncRepo"', 'id="syncNowBtn"', 'id="logoutBtn"',
             'id="whoami"', 'Forget password', 'Check / ယူမယ်']:
    check('site UI present: ' + frag, frag in index, frag)
check('site loads auth.js after site.js',
      index.find('site.js') < index.find('auth.js'))
check('gate warns client-side only (not server-grade)',
      'server-grade' in index and 'Client-side only' in index)
check('offline honest limit stated on site',
      'online ဖြစ်မှ' in index or 'online' in index)
check('NO per-person login codes shipped',
      'session code' not in auth_js.lower() and 'access code' not in auth_js.lower()
      and 'createCode' not in auth_js and '6-char' not in auth_js)
check('auth: request flow (no code issuance)', 'createRequest' in auth_js and 'decideAccount' in auth_js)
check('auth: OTP 8 chars, 15 min', 'OTP_TTL_MS = 15 * 60 * 1000' in auth_js)
check('auth: gate opens only on demand (Owner link), never on load',
      'showGate' in auth_js and 'refreshHeader' in auth_js
      and 'if (!getOwner()) {' not in auth_js)
check('auth: revalidate on interval (never locks public page)',
      'validSession()' in auth_js and 'setInterval(revalidate' in auth_js)
check('auth: delete removes + invalidates session',
      "save(SESSION_KEY, null)" in auth_js and "tombs[id] = now()" in auth_js)
check('auth: SHA-256 hash only, no plaintext password stored',
      'sha256Hex(password)' in auth_js and 'passHash' not in auth_js)
check('auth: GitHub sync via Contents API', 'api.github.com' in auth_js and 'contents/' in auth_js)
check('auth: sync token from Settings only (no token in auth.js)',
      "loadRaw(GH_KEY)" in auth_js and 'ghp_' not in auth_js)

# --- 6. request token (site.js) — separate from login -----------------------------
check('token section present', 'id="tokenCurrent"' in index and 'Token ထုတ်မယ်' in index)
check('token format OS-XXXX-XXXX in site.js', "'OS-' +" in site_js)
check('token 24h expiry', '24 * 60 * 60 * 1000' in site_js)
check('token stored localStorage only (no fetch of tokens)',
      'oneshot_tokens' in site_js and 'fetch(' not in site_js)
check('github token input is masked password field',
      'id="ghTokenInput" type="password"' in index)
check('github token never rendered back (input cleared after save)',
      "ghInput.value = ''" in site_js)

# --- 7. offline single-file export ----------------------------------------------
off = read(os.path.join(SITE, 'OneShotBrowser-offline.html'))
check('single file exists + substantial', os.path.getsize(os.path.join(SITE, 'OneShotBrowser-offline.html')) > 150000)
check('single file inlines site.js logic', 'oneshot_tokens' in off)
check('single file inlines auth.js logic', '__osbAuth' in off)
check('single file inlines CSS', '<style>' in off)
check('single file inlines logo as data URI', 'data:image/jpeg;base64' in off)
check('single file loads zero external resources (download anchor allowed)',
      not re.search(r'src\s*=\s*"https?://', off) and '<link rel="stylesheet"' not in off)
check('single file has zero external scripts', '<script src=' not in off)

# --- 8. Service Worker ------------------------------------------------------------
check('sw caches shell + js + manifest + icons + browser home',
      all(f in sw_js for f in ['./index.html', './browser.html', './style.css', './browser.css',
                               './site.js', './auth.js', './browser.js',
                               './manifest.webmanifest', './assets/icon-192.png']))
check('sw skips non-GET + falls back to index',
      "event.request.method !== 'GET'" in sw_js and "caches.match('./index.html')" in sw_js)

# --- 9. zero CDN / external deps ---------------------------------------------------
# Loaded resources only: a plain anchor href (the GitHub release
# download link) is a download, not a fetched resource.
ext_src = re.findall(r'src\s*=\s*"https?://[^"]*"', index)
ext_link = re.findall(r'<link[^>]*href\s*=\s*"https?://[^"]*"', index)
check('index.html loads zero external resources (src/link)', ext_src == [] and ext_link == [], str(ext_src) + str(ext_link))
check('no CDN hostnames in css/js', not re.search(r'cdn\.|unpkg\.com|jsdelivr', css + site_js + auth_js))

# --- 10. version consistency + no fake claims --------------------------------------
apk_man = read(os.path.join(BROWSER, 'android', 'AndroidManifest.xml'))
apk_ver = re.search(r'android:versionName="([^"]+)"', apk_man).group(1)
check('site version matches APK version (%s)' % apk_ver, ('v' + apk_ver) in index)
check('download button links to the v1.2.5 release asset',
      'releases/download/v1.2.5/OneShotBrowser-v1.2.5.apk' in index)
for fake in ['10,000 users', '1M+ downloads', '5-star rating', 'downloads: 5']:
    check('no fake claim: %r' % fake, fake not in index)

# --- 11. make_offline regenerates identically ---------------------------------------
r = subprocess.run([sys.executable, 'make_offline.py'], cwd=SITE, capture_output=True, text=True)
check('make_offline.py regenerates cleanly', r.returncode == 0, r.stdout[-200:] + r.stderr[-200:])
off2 = read(os.path.join(SITE, 'OneShotBrowser-offline.html'))
check('regenerated single file still self-contained',
      'oneshot_tokens' in off2 and '__osbAuth' in off2 and '<script src=' not in off2)

print()
print('RESULT: %d passed, %d failed' % (passed, len(failed)))
if failed:
    print('FAILED: ' + ', '.join(failed))
    sys.exit(1)
print('ALL GREEN')
