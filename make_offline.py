#!/usr/bin/env python3
"""Build the single-file offline export of the One Shot Browser site.

Reads index.html + style.css + assets/logo.jpg and writes
OneShotBrowser-offline.html: one self-contained file (CSS inlined,
logo as base64 data URI, no external references) that opens from a
local file on the phone with no internet at all.

Usage: python3 make_offline.py   (run from ~/workspace/parami-browser-site)
"""
import base64
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def read(p):
    with open(os.path.join(HERE, p), encoding='utf-8') as f:
        return f.read()


def main():
    html = read('index.html')
    css = read('style.css')
    site_js = read('site.js')
    auth_js = read('auth.js')
    with open(os.path.join(HERE, 'assets', 'logo.jpg'), 'rb') as f:
        logo_b64 = base64.b64encode(f.read()).decode('ascii')
    logo_uri = 'data:image/jpeg;base64,' + logo_b64

    # Inline the stylesheet (drop the external <link>), and drop the
    # manifest / apple-touch-icon links (separate files, not inlineable).
    html = re.sub(r'<link rel="stylesheet"[^>]*>', '', html)
    html = re.sub(r'<link rel="manifest"[^>]*>', '', html)
    html = re.sub(r'<link rel="apple-touch-icon"[^>]*>', '', html)
    # Inline site.js + auth.js (token, settings, login/request/admin
    # logic) so the single file works offline from file://. The SW
    # registration inside site.js is protocol-guarded and silently
    # skips on file:// — no script stripping: an earlier version of
    # this script stripped every <script> block AFTER inlining, which
    # deleted the logic it had just inlined. Never strip scripts here.
    html = html.replace('<script src="site.js"></script>',
                        '<script>\n' + site_js + '\n</script>', 1)
    html = html.replace('<script src="auth.js"></script>',
                        '<script>\n' + auth_js + '\n</script>', 1)
    for tag in ('<script src="site.js"></script>', '<script src="auth.js"></script>'):
        if tag in html:
            print('ERROR: script tag not replaced:', tag)
            sys.exit(1)
    html = html.replace('</head>',
                        '<style>\n' + css + '\n</style>\n</head>', 1)
    # Inline the logo everywhere it is referenced.
    html = html.replace('src="assets/logo.jpg"', 'src="' + logo_uri + '"')
    # No external script may survive in the single file.
    if re.search(r'<script[^>]+src=', html):
        print('ERROR: external script reference left in single file')
        sys.exit(1)
    html = html.replace('<body>',
                        '<body>\n<!-- Offline single-file export: no network needed. '
                        'Service Worker is not used from file:// — this file is '
                        'self-contained instead. -->\n', 1)
# Safety net: no external LOADED resources may survive (src=, link
    # href=). Plain anchor hrefs (e.g. the GitHub release download
    # link) are fine — the page never fetches them on load.
    external = re.findall(r'src\s*=\s*"https?://[^"]*"', html)
    external += re.findall(r'<link[^>]*href\s*=\s*"https?://[^"]*"', html)
    if external:
        print('ERROR: external loaded references left in single file:', external)
        sys.exit(1)

    out = os.path.join(HERE, 'OneShotBrowser-offline.html')
    with open(out, 'w', encoding='utf-8') as f:
        f.write(html)
    print('wrote', out, os.path.getsize(out), 'bytes')


if __name__ == '__main__':
    main()
