import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url))
export const output = join(root, '.blood/web')
export const read = path => readFileSync(join(root, path), 'utf8')
export const files = folder => readdirSync(join(root, folder)).sort()
export const exists = path => existsSync(join(root, path))

export function cleanOutput() {
  rmSync(output, { recursive: true, force: true })
}

export function emit(path, content) {
  const target = resolve(output, path)
  if (relative(output, target).startsWith('..')) throw new Error(`Invalid output ${path}`)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content)
}

export function staticAssets() {
  for (const name of files('site')) {
    if (/\.(js|css|svg)$/.test(name)) emit(name, read(`site/${name}`))
  }
}

export function escape(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

export const bloodVersion = read('workspace.blood').match(/\btoolchain:\s*"([^"]+)"/)?.[1]
if (!bloodVersion) throw new Error('Missing Blood version in workspace.blood')

export const rootAt = file => '../'.repeat(file.split('/').length - 1)
export const icon = (id, size = 18) => `<svg width="${size}" height="${size}" aria-hidden="true"><use href="#${id}"/></svg>`
export const repository = 'https://github.com/ctrlaltship/plasmaflow'
