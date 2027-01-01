import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { output } from '../build/io.mjs'

const asset = name => readFileSync(join(output, name))

function checkPng(data, width, height) {
  assert.equal(data.toString('hex', 0, 8), '89504e470d0a1a0a')
  assert.equal(data.readUInt32BE(16), width)
  assert.equal(data.readUInt32BE(20), height)
}

test('the tab icons, touch icon, app icons and sharing preview have their declared sizes', () => {
  const ico = asset('favicon.ico')
  assert.equal(ico.readUInt16LE(2), 1)
  assert.equal(ico.readUInt16LE(4), 3)
  for (const [index, size] of [16, 32, 48].entries()) {
    const entry = 6 + 16 * index
    assert.deepEqual([...ico.subarray(entry, entry + 2)], [size, size])
    const offset = ico.readUInt32LE(entry + 12)
    const length = ico.readUInt32LE(entry + 8)
    assert(offset + length <= ico.length)
    checkPng(ico.subarray(offset, offset + length), size, size)
  }
  checkPng(asset('favicon-96x96.png'), 96, 96)
  checkPng(asset('apple-touch-icon.png'), 180, 180)
  checkPng(asset('social.png'), 1200, 630)
  const manifest = JSON.parse(asset('site.webmanifest'))
  assert.equal(manifest.name, 'Plasmaflow')
  assert.deepEqual(manifest.icons.map(icon => icon.sizes), ['192x192', '512x512'])
  for (const icon of manifest.icons) checkPng(asset(icon.src), ...icon.sizes.split('x').map(Number))
})
