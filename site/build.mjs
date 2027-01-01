import { architecturePage } from './build/architecture.mjs'
import { brandAssets } from './build/brand.mjs'
import { catalog } from './build/catalog.mjs'
import { examplePages } from './build/examples.mjs'
import { guides } from './build/guides.mjs'
import { home } from './build/home.mjs'
import { cleanOutput, escape, read, staticAssets } from './build/io.mjs'
import { page } from './build/layout.mjs'
import { packagePage } from './build/packages.mjs'
import { replays } from './build/replays.mjs'
import { sitemap } from './build/routes.mjs'
import { sdkPage } from './build/sdk.mjs'

function licensePage() {
  const paragraphs = read('LICENSE').trim().split(/\r?\n\r?\n/).slice(1)
    .map(text => `<p class="prose" lang="en" translate="no">${escape(text)}</p>`)
  page('license.html', {
    title: 'MIT license',
    description: 'The MIT license for Plasmaflow.',
    styles: ['reference'],
    content: `<main class="wrap" id="main">
      <div class="page-lead"><h1>MIT <em>license.</em></h1>${paragraphs.join('\n')}</div>
    </main>`,
  })
}

function build() {
  const packages = catalog()
  const examples = replays(name => read(`examples/${name}/workflow.blood`))
  cleanOutput()
  staticAssets()
  brandAssets()
  home(examples, packages.length)
  examplePages()
  sdkPage()
  architecturePage()
  packagePage(packages)
  guides(packages)
  licensePage()
  sitemap()
}

build()
