import { Resvg } from '@resvg/resvg-js'
import { emit, read } from './io.mjs'

const ink = '#252534'
const paper = '#fbfaf9'
const iconSource = read('site/icon.svg')

function render(source, width, background) {
  const renderer = new Resvg(source, {
    fitTo: { mode: 'width', value: width },
    font: { loadSystemFonts: false },
    background,
  })
  return renderer.render().asPng()
}

// ICO stores one directory entry per image followed by the PNG streams.
function favicon(images) {
  const headerSize = 6
  const entrySize = 16
  const header = Buffer.alloc(headerSize + entrySize * images.length)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = header.length
  for (const [index, { size, png }] of images.entries()) {
    const entry = headerSize + index * entrySize
    header[entry] = header[entry + 1] = size
    header.writeUInt16LE(1, entry + 4)
    header.writeUInt16LE(32, entry + 6)
    header.writeUInt32LE(png.length, entry + 8)
    header.writeUInt32LE(offset, entry + 12)
    offset += png.length
  }
  return Buffer.concat([header, ...images.map(image => image.png)])
}

function appIcons() {
  const icons = [192, 512].map(size => {
    const src = `icon-${size}.png`
    emit(src, render(iconSource, size))
    return { src, sizes: `${size}x${size}`, type: 'image/png' }
  })
  const manifest = {
    name: 'Plasmaflow',
    short_name: 'Plasmaflow',
    start_url: './',
    display: 'browser',
    theme_color: paper,
    background_color: paper,
    icons,
  }
  emit('site.webmanifest', JSON.stringify(manifest, null, 2) + '\n')
  emit('apple-touch-icon.png', render(iconSource, 180, ink))
}

function vector(file, x, y, width, height) {
  const data = Buffer.from(read(`site/${file}.svg`)).toString('base64')
  return `<image x="${x}" y="${y}" width="${width}" height="${height}" xlink:href="data:image/svg+xml;base64,${data}"/>`
}

function socialCard() {
  const card = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630">
    <rect width="1200" height="630" fill="${paper}"/>
    ${vector('logo', 70, 258, 432, 106)}
    ${vector('flow', 530, 114, 650, 402)}
  </svg>`
  emit('social.png', render(card, 1200))
}

export function brandAssets() {
  const images = [16, 32, 48].map(size => ({ size, png: render(iconSource, size) }))
  emit('favicon.ico', favicon(images))
  emit('favicon-96x96.png', render(iconSource, 96))
  appIcons()
  socialCard()
}
