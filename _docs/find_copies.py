#!/usr/bin/env python3
"""Look for listings that use the Extensity name in the extension stores.

Not part of the website: everything under _docs/ is skipped by GitHub Pages
(Jekyll ignores folders that start with an underscore).

Usage:
    python3 -I _docs/find_copies.py            # search everything
    python3 -I _docs/find_copies.py --edge ID  # also look up extra Edge IDs

Standard library only. It reads public store pages and APIs; it never
downloads or installs an extension package.

What it covers, and what it doesn't:
- Firefox Add-ons: public search + detail API, including permissions.
- Chrome Web Store: the search and detail pages are server-rendered, so they
  can be fetched and scraped. (Claude in Chrome can't script or screenshot
  the store: "The extensions gallery cannot be scripted".)
- Edge Add-ons: search is rendered by JavaScript, so search by hand at
  https://microsoftedge.microsoft.com/addons/search/extensity and pass any
  new IDs with --edge. The detail API below returns the full manifest.
- Opera add-ons: server-rendered search page.
"""

import argparse
import html
import json
import re
import urllib.parse
import urllib.request

OFFICIAL_CWS_ID = "jjmflmamggggndanpgfnpelongoepncg"
OFFICIAL_PERMISSIONS = {"management", "storage"}

# Known Edge listings (see unofficial-copies.md). Add new ones here.
KNOWN_EDGE_IDS = [
    "klfgadhmaljefdojgomhhoapaoopdkgp",  # "Extensity" by Sumorica (forgery)
    "dabnojjcohhbhbopbgjaaeajffagiiph",  # "Extensity+ HaYTooL"
]

SEARCH_TERMS = [
    "extensity",
    "extensity ultra",
    "extensity plus",
    "extensity pro",
    "extensity firefox",
    "extensity manager",
    "Tired of having too many extensions in your toolbar",
    "Quickly enable/disable Google Chrome extensions",
]

UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read().decode("utf-8", "replace")


def looks_like_extensity(text):
    return "extensit" in (text or "").lower()


def flag_permissions(perms):
    extra = sorted(set(perms) - OFFICIAL_PERMISSIONS)
    return f"EXTRA: {', '.join(extra)}" if extra else "same as Extensity"


def firefox():
    print("\n## Firefox Add-ons")
    slugs = {}
    for term in SEARCH_TERMS[:6]:
        q = urllib.parse.quote(term)
        data = json.loads(fetch(f"https://addons.mozilla.org/api/v5/addons/search/?q={q}&page_size=50&app=firefox"))
        for a in data["results"]:
            names = a["name"].values() if isinstance(a["name"], dict) else [a["name"]]
            if any(looks_like_extensity(n) for n in names) or looks_like_extensity(a["slug"]):
                slugs[a["slug"]] = True
    for slug in slugs:
        a = json.loads(fetch(f"https://addons.mozilla.org/api/v5/addons/addon/{slug}/?lang=en-US"))
        f = a["current_version"]["file"]
        perms = (f.get("permissions") or []) + (f.get("optional_permissions") or [])
        hosts = f.get("host_permissions") or []
        print(f"- {a['name'].get('en-US', a['name'])} | https://addons.mozilla.org/firefox/addon/{slug}/")
        print(f"    authors: {[x['name'] for x in a['authors']]} | version {a['current_version']['version']}"
              f" | users {a.get('average_daily_users')} | created {a['created'][:10]}")
        print(f"    permissions: {perms} hosts: {hosts} -> {flag_permissions(perms + hosts)}")
        print(f"    homepage: {a.get('homepage')} | icon: {a.get('icon_url')}")


def chrome():
    print("\n## Chrome Web Store")
    found = {}
    for term in SEARCH_TERMS:
        page = fetch(f"https://chromewebstore.google.com/search/{urllib.parse.quote(term, safe='')}?hl=en")
        for slug, ident in re.findall(r"\./detail/([^\"?/]+)/([a-p]{32})", page):
            found.setdefault(ident, slug)
    for ident, slug in found.items():
        page = fetch(f"https://chromewebstore.google.com/detail/{slug}/{ident}?hl=en")
        title = html.unescape(re.search(r'<meta property="og:title" content="([^"]*)"', page).group(1))
        if not looks_like_extensity(title) and "Tired of having too many extensions" not in page:
            continue  # a generic extension manager, not a copy
        text = html.unescape(re.sub(r"<[^>]+>", "\n", re.sub(r"<script.*?</script>|<style.*?</style>", " ", page, flags=re.S)))
        flat = " | ".join(l.strip() for l in text.split("\n") if l.strip())
        def grab(pat):
            m = re.search(pat, flat)
            return m.group(1).strip() if m else "?"
        mark = "OFFICIAL" if ident == OFFICIAL_CWS_ID else "not official"
        print(f"- {title.replace(' - Chrome Web Store', '')} ({mark}) | https://chromewebstore.google.com/detail/{ident}")
        print(f"    users {grab(r'([\d,.]+K?\+?) users')} | version {grab(r'Version \| ([^|]+)')}"
              f" | updated {grab(r'Updated \| ([^|]+)')} | offered by {grab(r'Offered by \| ([^|]+)')}")
        print(f"    copies Extensity's description: {'Tired of having too many extensions' in flat}")


def edge(ids):
    print("\n## Microsoft Edge Add-ons (by ID; search by hand, see the docstring)")
    for ident in ids:
        d = json.loads(fetch(f"https://microsoftedge.microsoft.com/addons/getproductdetailsbycrxid/{ident}?hl=en-US"))
        m = d.get("manifest")
        m = json.loads(m) if isinstance(m, str) else (m or {})
        perms = (m.get("permissions") or []) + (m.get("host_permissions") or [])
        print(f"- {d.get('name')} by {d.get('developer')} | https://microsoftedge.microsoft.com/addons/detail/{ident}")
        print(f"    version {d.get('version')} | users {d.get('activeInstallCount')}"
              f" | website {d.get('publisherWebsiteUri')}")
        print(f"    permissions: {perms} -> {flag_permissions(perms)}")
        print(f"    copies Extensity's description: {'Tired of having too many extensions' in str(d.get('description'))}")


def opera():
    print("\n## Opera add-ons")
    page = fetch("https://addons.opera.com/en/search/?query=extensity")
    hits = sorted(set(re.findall(r'href="(/en/extensions/details/[^"]*extensit[^"]*)"', page, flags=re.I)))
    print("\n".join(f"- https://addons.opera.com{h}" for h in hits) or "- nothing named Extensity")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--edge", nargs="*", default=[], help="extra Edge Add-ons IDs to look up")
    args = parser.parse_args()
    for step in (firefox, chrome, lambda: edge(KNOWN_EDGE_IDS + args.edge), opera):
        try:
            step()
        except Exception as error:  # keep going if one store changes its pages
            print(f"  failed: {error!r}")
    print("\nAlso check GitHub (forks and repos named Extensity):")
    print("  gh search repos extensity --limit 60")
    print("  gh api --paginate 'repos/sergiokas/Extensity/forks?per_page=100' --jq '.[].full_name'")
