import { read } from './io.mjs'

function strings(text) {
  return Array.from(text.matchAll(/"([^"]+)"/g), match => match[1])
}

// The reviewed policy is a flat list of records with string arrays. Blood's
// boundary check compares it against each manifest and the compiler graph.
export function packageRules(policy) {
  return Array.from(policy.matchAll(/\.\{([^{}]*)\}/g), ([, record]) => {
    const name = record.match(/\bname:\s*"([^"]+)"/)?.[1]
    const path = record.match(/\bpath:\s*"([^"]+)"/)?.[1]
    if (!name || !path) throw new Error(`Incomplete package rule in ${record}`)
    const lists = Object.fromEntries(Array.from(record.matchAll(/(\w+):\s*\[([^\]]*)\]/g),
      ([, key, values]) => [key, strings(values)]))
    const { deps = [], test_deps: tests = [], caps = [] } = lists
    return { name, path, deps, tests, caps, consumers: [] }
  })
}

function descriptions(markdown) {
  const result = []
  let group
  for (const line of markdown.split('\n')) {
    if (line.startsWith('## ')) group = line.slice(3)
    const row = line.match(/^\| .+?\(\.\.\/([^)]*)\/package\.blood\) \| (.+?) \|/)
    if (!row) continue
    const [, path, purpose] = row
    const description = purpose.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replaceAll('`', '')
    result.push({ group, path, description })
  }
  return result
}

export function catalog() {
  const rules = packageRules(read('tools/boundaries/policy.blood'))
  const byName = new Map(rules.map(rule => [rule.name, rule]))
  const byPath = new Map(rules.map(rule => [rule.path, rule]))
  const entries = descriptions(read('docs/packages.md'))
  const paths = new Set(entries.map(row => row.path))
  if (!rules.length || rules.length !== byName.size || rules.length !== byPath.size ||
      paths.size !== rules.length || entries.length !== paths.size) {
    throw new Error('Document each distinct package in docs/packages.md and tools/boundaries/policy.blood')
  }
  for (const rule of rules) {
    for (const dependency of rule.deps) byName.get(dependency)?.consumers.push(rule.name)
  }
  return entries.map(item => {
    const rule = byPath.get(item.path)
    if (!rule) throw new Error(`Missing boundary for ${item.path}`)
    const manifest = read(item.path + '/package.blood')
    if (manifest.match(/\bname:\s*"([^"]+)"/)?.[1] !== rule.name) {
      throw new Error(`Inconsistent package name in ${item.path}`)
    }
    return { ...rule, ...item }
  })
}
