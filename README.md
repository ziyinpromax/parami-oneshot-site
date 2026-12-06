# One Shot Browser — companion website

GitHub-dark style site for One Shot Browser. **The real product** per
the user's website-first direction (2026-12-04): a PWA that works
offline and opens like an app from the home screen — no APK install
needed. The APK (`~/workspace/parami-browser/`) is kept tiny/light on
purpose so his phone doesn't get heavy/slow.

- Logo: USER-SUPPLIED (`assets/logo.jpg`, from
  `~/workspace/user/files/1000129288_3_oxz6.png`) — never redrawn.
- Version: v1.0.0 (matches the APK).
- NOT deployed yet — needs his repo choice (GitHub Pages).

## Files

- `index.html` — site (hero, repo-style card, README sections, Token,
  Settings, Auth gate, Owner Admin)
- `style.css` — GitHub-dark styles, local only
- `site.js` — request token + GitHub-token Settings + Service Worker
  registration (protocol-guarded)
- `auth.js` — login + owner approval (request flow), forgot-password
  OTPs, GitHub file sync
- `sw.js` — Service Worker (caches the shell for offline open over HTTP(S))
- `manifest.webmanifest` — PWA manifest (standalone, icons 192/512)
- `assets/` — logo.jpg, icon-192.png, icon-512.png (all local)
- `make_offline.py` — builds `OneShotBrowser-offline.html`
- `OneShotBrowser-offline.html` — single-file export: CSS inlined, logo
  as base64, scripts inlined, zero external references. Save it to the
  phone and open it with no internet at all.
- `tests/` — `run_tests.py`, `site_smoke.js`, `auth_smoke.js`

## Offline + PWA

- Zero CDN / external deps: every CSS/JS/image is local or inline.
- Service Worker caches index, CSS, JS, manifest, icons — the site
  opens offline once visited over HTTP(S) (e.g. GitHub Pages).
- Service Workers do NOT run from `file://` — that case is covered by
  the single-file export, not by the worker (stated on the page).
- PWA: `manifest.webmanifest` (`display: standalone`) + theme color +
  apple-touch-icon. Chrome → ⋮ → **Add to Home screen** → opens
  standalone like an app, works offline.

## Login + owner approval (REQUEST flow, NO codes)

Same rule as his APKs: **no approval = no entry; delete = no entry.**

- First visit: the OWNER sets his owner username + password. Only a
  SHA-256 hash is stored in localStorage. Muse never sees it.
  Client-side only — NOT server-grade (stated on the page).
- A new person opens an account from THEIR side: name + username +
  password → a REQUEST (pending) in Admin → Pending Requests.
  **No code is issued for login.** (An earlier code-per-person draft
  was removed entirely on his correction.)
- Owner actions per account: **Accept / Reject / Suspend / Enable /
  Delete**. Only Accept + Enabled accounts can enter. Pending /
  Rejected / Suspended / Deleted = no entry, checked on EVERY open
  and re-checked while the page is open (every 30 s + on return) —
  even if they were logged in before. Delete = full removal from the
  approved list + session invalidated at once; they see
  "ဝင်ခွင့် မရှိတော့ပါ" and cannot get back in without a NEW request
  that the owner accepts. Suspend = temporary block (Enable restores).
- Forgot password: login page → "Forget password" → username → RESET
  request in Admin → Reset Requests. Owner Approves → app generates a
  RANDOM one-time password (8 chars, never the owner's password,
  never reused), single-use, 15-minute expiry. Requester taps
  "Check / ယူမယ်" → sees it ONCE → logs in with it → FORCED to set a
  new account password immediately. Expires after one login or 15
  minutes. Owner can Reject. A reset request does NOT change the
  password until the owner approves. The OTP lives only in the shared
  request record — never in site files, never emailed, never in chat.

## Shared store + honest offline limit

- Pending + approved accounts live in a shared store: local lists +
  GitHub Contents API file sync when online (Admin → Sync: repo owner /
  repo / file path / branch; token from Settings, localStorage only).
  Merge is by record id with last-write-wins; deletions travel as
  tombstones so a deleted account is not resurrected by an old file.
- **Honest limit:** a request created fully offline cannot appear on
  the owner's phone until the site syncs online — the request is queued
  locally and appears when online. No instant offline-to-owner delivery
  is claimed. Same for reset requests + OTPs.

## Request token (separate from login)

"Token ထုတ်မယ်" generates a short one-time REQUEST token
(`OS-XXXX-XXXX`, 24h expiry) — a job ticket to paste to Muse in chat
when asking Muse to build a website. NOT a login password, NOT a
GitHub credential. One active token at a time; a new one revokes the
old one. Copy / သုံးပြီးပြီ / Revoke + history (active/used/revoked/
expired). localStorage only, never baked into any file.

GitHub token (if publishing ever needs one) is entered ONLY in the
browser's own Settings: masked input, localStorage only, never
displayed back, never pasted in chat, never put in the token box —
exactly the AiTrain site pattern.

## Tests

```bash
python3 tests/run_tests.py   # JS syntax, vm smokes, manifest, auth gate,
                             # no login codes, single-file self-contained,
                             # SW cache, zero CDN, version match, no fake claims
python3 make_offline.py      # regenerate OneShotBrowser-offline.html
```
