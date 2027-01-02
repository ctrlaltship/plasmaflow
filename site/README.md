# Plasmaflow website

The static site is built from the guides in [docs](../docs), the [workflow examples](../examples), SDK declarations and [package policy](../tools/boundaries/policy.blood). Node.js 22 or newer is required for the website build.

## Run locally

From the repository root, run

```sh
npm ci --prefix site --ignore-scripts
npm run build --prefix site
npm test --prefix site
python3 -m http.server 4173 --bind 127.0.0.1 --directory .blood/web
```

Open [the local site](http://127.0.0.1:4173/). Rebuild after editing a source file. Each build replaces the contents of `.blood/web` and generates a sitemap from the published routes.

## Edit content

- Change a guide in its Markdown source. Add new guides to `build/guides.mjs` and write their introductions in `build/synopses.mjs`.
- Edit the runnable workflows in `examples/` at the repository root. Update the replay snapshots in `build/replays.mjs` when the steps or outcomes change. The build checks that each highlighted line still exists.
- Add each translated phrase to the same topic in every language under `locales/`. Put navigation, examples and phrases shared by topics in `common.json`. A phrase belongs in one file per language. Split a topic before it exceeds 1 MiB.
- English uses the unprefixed route. Other languages use a lowercase language prefix. The build reports each missing phrase once per language and uses the English wording until a translation is available. Preserve the numbered markers for inline elements and code.

## Search, sharing and Markdown

The build creates the favicon, touch icon and sharing card from `icon.svg`, `logo.svg` and `flow.svg`. Each page supplies its own translated title and description. The build reuses them in the page metadata, social previews and structured data.

Each English guide and walkthrough has a Markdown version at the same path with `index.md` appended. Every translation links to that English copy. The build publishes a short [reading list](https://plasmaflow.dev/llms.txt) and the [complete Markdown reference](https://plasmaflow.dev/llms-full.txt) from the same material.

The [website workflow](../.github/workflows/pages.yml) builds and tests pull requests. Only the main branch can publish the generated files to GitHub Pages.
