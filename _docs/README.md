# Notes for maintaining the website

This folder isn't part of the website. GitHub Pages builds the `gh-pages` branch with Jekyll, and Jekyll
leaves out folders whose name starts with `_`, so nothing here is published.

**Don't add a `.nojekyll` file** to the branch: it turns Jekyll off, and then this folder would be served.
After deploying, <https://sergiokas.github.io/Extensity/_docs/README.md> should return 404.

A local preview (`python3 -m http.server`) does serve this folder; that's fine, it's only on your machine.

| File | What it is |
| --- | --- |
| [unofficial-copies.md](unofficial-copies.md) | Research behind the unofficial copies page (`unofficial.html`): forgeries, lookalikes, how to re-check. |
| [find_copies.py](find_copies.py) | Searches the extension stores for listings named Extensity and flags extra permissions. Standard library only: `python3 -I _docs/find_copies.py`. |
| [evidence/](evidence/) | Store API responses saved on the day of each check. |
