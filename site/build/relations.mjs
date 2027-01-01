import { escape } from './io.mjs'

// Only the grouping is editorial. Component names, edge labels and messages
// come from the two diagrams in the architecture guide.
const areas = [
  ['Admission and checks', ['Author', 'Catalog', 'Check', 'App']],
  ['Remote workers', ['Scheduler', 'Owner', 'CheckedAgent', 'Agent', 'Transport', 'Dispatcher']],
  ['Embedded execution', ['Supervisor', 'Executor', 'Runner']],
  ['Workflow and runtime', ['Worker', 'SDK']],
  ['Persistence and coordination', ['Gateway', 'Durable', 'Bridge', 'Journal', 'SQL']],
]

function participant(names, id) {
  if (!names.has(id)) throw new Error(`Missing architecture participant: ${id}`)
  return escape(names.get(id))
}

function branch(names, source, edges) {
  const targets = edges.map(({ to, label }) => {
    const note = label ? `<small>${escape(label)}</small>` : ''
    return `<li><span class="relation-arrow" aria-hidden="true"></span>
      <span><span class="sr-only">to </span>${participant(names, to)}${note}</span></li>`
  })
  return `<div><dt>${participant(names, source)}</dt><dd><ul role="list">${targets.join('')}</ul></dd></div>`
}

function flowchart(lines) {
  const names = new Map()
  const outgoing = new Map()
  for (const line of lines) {
    const edge = line.replace(/(\w+)\["([^"]+)"\]/g, (_, id, name) => {
      if (names.has(id) && names.get(id) !== name) throw new Error(`Conflicting component: ${id}`)
      names.set(id, name)
      return id
    })
    const match = edge.match(/^(\w+)\s+-->(?:\|([^|]+)\|)?\s+(\w+)$/)
    if (!match) throw new Error(`Unsupported architecture connection: ${line}`)
    const [, from, label, to] = match
    if (!outgoing.has(from)) outgoing.set(from, [])
    outgoing.get(from).push({ to, label })
  }

  const groups = areas.map(([title, sources], index) => {
    const branches = sources.map(source => {
      const edges = outgoing.get(source)
      if (!edges) throw new Error(`Missing connections from ${source}`)
      outgoing.delete(source)
      return branch(names, source, edges)
    })
    return `<details${index === 0 ? ' open' : ''}>
      <summary>${title}</summary><dl>${branches.join('')}</dl>
    </details>`
  })
  if (outgoing.size) throw new Error(`Group these architecture components: ${[...outgoing.keys()].join(', ')}`)
  return `<figure class="relations component-paths" aria-label="Calls and data flow by component">
    ${groups.join('\n')}
  </figure>\n`
}

function sequence(lines) {
  const names = new Map()
  const messages = []
  for (const line of lines) {
    const declaration = line.match(/^participant (\w+) as (.+)$/)
    if (declaration) {
      const [, id, name] = declaration
      if (names.has(id)) throw new Error(`Duplicate participant: ${id}`)
      names.set(id, name)
      continue
    }
    const match = line.match(/^(\w+)(--?>>)(\w+):\s+(.+)$/)
    if (!match) throw new Error(`Unsupported architecture message: ${line}`)
    const [, from, arrow, to, message] = match
    const reply = arrow === '-->>'
    const number = String(messages.length + 1).padStart(2, '0')
    messages.push(`<li>
      <span class="message-number" aria-hidden="true">${number}</span>
      <span class="message-route">
        <span>${participant(names, from)}</span>
        <span class="relation-arrow${reply ? ' reply' : ''}" aria-hidden="true"></span>
        <span><span class="sr-only">${reply ? 'replies to' : 'to'} </span>${participant(names, to)}</span>
      </span>
      <span>${escape(message)}</span>
    </li>`)
  }
  if (!messages.length) throw new Error('Empty architecture sequence')
  return `<figure class="relations message-sequence">
    <figcaption><strong>Message sequence</strong>
      <span class="relation-arrow" aria-hidden="true"></span>Call
      <span class="relation-arrow reply" aria-hidden="true"></span>Reply
    </figcaption>
    <ol role="list">${messages.join('\n')}</ol>
  </figure>\n`
}

export function relations(text) {
  const [type, ...lines] = text.split('\n').map(line => line.trim()).filter(Boolean)
  if (type === 'flowchart TD') return flowchart(lines)
  if (type === 'sequenceDiagram') return sequence(lines)
  throw new Error(`Unsupported architecture diagram: ${type}`)
}
