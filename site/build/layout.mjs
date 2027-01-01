import { publish } from './routes.mjs'
import { appearance } from './appearance.mjs'
import { escape, icon, read, repository, rootAt } from './io.mjs'

const symbols = read('site/build/symbols.svg')
const primary = [
  ['Examples', 'examples/index.html'],
  ['SDK', 'sdk.html'],
  ['Architecture', 'architecture.html'],
  ['Packages', 'packages.html'],
  ['Docs', 'docs/index.html'],
]

function navLinks(file) {
  const root = rootAt(file)
  const links = primary.map(([title, target]) => {
    const current = target === file || (title === 'Docs' && file.startsWith('docs/')) ||
      (title === 'Examples' && file.startsWith('examples/'))
    return `<a href="${root}${target}"${current ? ' aria-current="page"' : ''}>${title}</a>`
  })
  links.push(`<a class="github" href="${repository}">${icon('source')} GitHub ${icon('out')}</a>`)
  return links.join('\n')
}

function masthead(file, brand) {
  const links = navLinks(file)
  return `<a class="skip-link" href="#main">Skip to content</a>
    <header class="masthead wrap">
      ${brand}
      <nav class="site-links" aria-label="Main">${links}</nav>
      <div class="preferences">
        <!-- languages -->
        ${appearance}
      </div>
      <details class="compact-nav">
        <summary>Menu <span aria-hidden="true"></span></summary>
        <nav class="site-links" aria-label="Mobile">${links}</nav>
      </details>
    </header>`
}

function footer(root, brand) {
  return `<footer class="wrap">${brand}
      <nav class="site-links" aria-label="Footer">
        <a href="${root}docs/proofs/index.html">Proofs</a>
        <a href="${root}docs/roadmap.html">Roadmap</a>
        <a href="${root}license.html">MIT license</a>
        <a href="${repository}">GitHub ${icon('out')}</a>
      </nav>
    </footer>
    <div role="status" id="feedback" class="feedback"></div>`
}

export function page(file, { title, description, styles = [], scripts = [], content }) {
  const root = rootAt(file)
  const brand = `<a class="brand" href="${file === 'index.html' ? '#top' : root + 'index.html'}" aria-label="Plasmaflow home"><img width="294" height="72" src="${root}logo.svg" alt="plasmaflow"></a>`
  const heading = file === 'index.html' ? title : `${title} · Plasmaflow`
  const css = ['style', 'layout', ...styles, 'picker', 'language', 'theme'].map(name => `<link rel="stylesheet" href="${root}${name}.css">`)
  const js = ['picker', 'site', 'language', ...scripts].map(name => `<script defer src="${root}${name}.js"></script>`)
  publish(file, `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#fcfbfa">
  <title>${escape(heading)}</title>
  <meta name="description" content="${escape(description)}">
  <!-- routes -->
  <link rel="icon" href="${root}icon.svg" type="image/svg+xml">
  <script src="${root}theme.js"></script>
  ${css.join('\n  ')}
  ${js.join('\n  ')}
  <!-- Privacy-friendly analytics by Plausible -->
  <script async src="https://plausible.io/js/pa-I0INcnAoNZ3OJiLAL4ebr.js"></script>
  <script>
    window.plausible=window.plausible||function(){(plausible.q=plausible.q||[]).push(arguments)},plausible.init=plausible.init||function(i){plausible.o=i||{}};
    plausible.init()
  </script>
</head>
<body id="top">
  <!-- vocabulary -->
  ${symbols}
  ${masthead(file, brand)}
  ${content}
  ${footer(root, brand)}
</body>
</html>
`)
}
