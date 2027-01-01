import { escape, icon } from './io.mjs'

const pending = { status: 'pending', symbol: 'dot', text: 'Pending' }
const skipped = { status: 'skipped', symbol: 'skip', text: 'Skipped' }
const waiting = text => ({ status: 'sleeping', symbol: 'clock', text })
const recorded = text => ({ status: 'recorded', symbol: 'check', text })
const snapshot = (source, message, changes) => ({ source, message, changes })

function onboarding() {
  const preview = snapshot('ctx.sleep(', 'On day six, a fresh worker reuses both results. The timer still expires on day seven.', {
    'first-week': waiting('Day 6 of 7'),
  })
  const signup = [
    snapshot('"create-account"', 'The account service returns account 42. Plasmaflow records that result.', {
      'create-account': recorded('Account 42'),
    }),
    snapshot('"welcome"', 'The next activation reuses account 42 and sends one welcome email.', {
      welcome: recorded('Sent'),
    }),
    snapshot('ctx.sleep(', 'Plasmaflow saves the deadline. The worker is free to take other jobs.', {
      'first-week': waiting('Day 0 of 7'),
    }),
    preview,
  ]
  function daySeven(plan) {
    return snapshot('"check-plan"', `Day seven. The timer expires and the plan lookup returns ${plan}.`, {
      'first-week': recorded('7 days'),
      'check-plan': recorded(plan),
    })
  }
  return {
    name: 'onboarding',
    title: 'Onboarding',
    choice: 'Plan',
    actions: ['create-account', 'welcome', 'first-week', 'check-plan', 'reminder'],
    preview,
    outcomes: {
      Trial: [...signup, daySeven('Trial'),
        snapshot('"reminder"', 'Ada is still on a trial. The run finishes with five recorded steps and two emails.', {
          reminder: recorded('Sent'),
        })],
      Upgraded: [...signup, daySeven('Paid'),
        snapshot('if plan ==', 'Sam upgraded. The workflow finishes with four recorded steps and one email.', {
          reminder: skipped,
        })],
    },
  }
}

function publication() {
  const preview = snapshot('ctx.approval', 'The editor can inspect the revision and has 24 hours to approve or reject it.', {
    review: waiting('Awaiting editor'),
  })
  const submission = [
    snapshot('"submit"', 'The winter issue is ready for review. The service returns a preview for revision r3.', {
      submit: recorded('winter-issue-r3'),
    }),
    preview,
  ]
  return {
    name: 'publication',
    title: 'Publication',
    choice: 'Review',
    actions: ['submit', 'review', 'publish'],
    notes: {
      submit: 'The winter issue',
      review: '24-hour deadline',
      publish: 'Requires approval',
    },
    preview,
    outcomes: {
      Approve: [...submission,
        snapshot('if reply.choice', 'The editor approves this revision after 12 minutes. The workflow can request publication.', {
          review: recorded('Approve'),
        }),
        snapshot('"publish"', 'The publisher receives the approved revision. The winter issue appears at /journal/winter-issue.', {
          publish: recorded('Published'),
        })],
      Reject: [...submission,
        snapshot('return .Rejected', 'After 12 minutes the editor asks for a photo credit. The publisher receives no request.', {
          review: recorded('Reject'),
          publish: skipped,
        })],
      Expired: [...submission,
        snapshot('return .Expired', 'The 24-hour deadline passes without a reply. The workflow returns Expired and skips publication.', {
          review: recorded('Expired'),
          publish: skipped,
        })],
    },
  }
}

function mirrors() {
  const uploads = [
    snapshot('"upload-east"', 'The worker starts copying atlas.zip to the east mirror.', {
      'upload-east': waiting('Uploading'),
    }),
    snapshot('"upload-west"', 'The west upload starts while the east copy is still in flight.', {
      'upload-west': waiting('Uploading'),
    }),
  ]
  const raceCall = 'ctx.race('
  function race(winner) {
    return [...uploads,
      snapshot(raceCall, `${winner} finishes first at 120 ms. The race picks the primary mirror and the other upload keeps running.`, {
        [`upload-${winner.toLowerCase()}`]: recorded('120 ms'),
        'first-copy': recorded(winner.toLowerCase()),
      }),
      snapshot('ctx.join(', 'At 310 ms both copies are ready. The join returns east then west, regardless of which finished first.', {
        [winner === 'East' ? 'upload-west' : 'upload-east']: recorded('310 ms'),
        'both-copies': recorded('Both ready'),
      }),
      snapshot('"publish"', `At 340 ms the manifest lists both paths and names ${winner.toLowerCase()} as the primary mirror.`, {
        publish: recorded('Published'),
      }),
    ]
  }
  const outcomes = { East: race('East'), West: race('West') }
  return {
    name: 'mirrors',
    title: 'Mirrors',
    choice: 'First copy',
    actions: ['upload-east', 'upload-west', 'first-copy', 'both-copies', 'publish'],
    preview: outcomes.East.find(stage => stage.source === raceCall),
    outcomes,
  }
}

function findLine(lines, name, source) {
  const matches = lines.flatMap((line, index) => line.includes(source) ? [index] : [])
  if (matches.length !== 1) throw new Error(`Expected one ${source} in ${name}/workflow.blood, found ${matches.length}`)
  return matches[0]
}

function compile(example, lines) {
  const { name, actions, outcomes, preview } = example
  for (const action of actions) findLine(lines, name, `"${action}"`)
  function frames(trace) {
    const history = Object.fromEntries(actions.map(action => [action, pending]))
    return trace.map(({ source, message, changes }) => {
      for (const [action, result] of Object.entries(changes)) {
        if (!Object.hasOwn(history, action)) throw new Error(`Unknown ${name} action ${action}`)
        history[action] = result
      }
      return { line: findLine(lines, name, source), message, history: { ...history } }
    })
  }
  const branches = Object.values(outcomes)
  const initial = branches[0].indexOf(preview)
  if (initial < 0) throw new Error(`No initial frame for ${name}`)
  return { initial, traces: branches.map(frames) }
}

const keywords = new Set(['namespace', 'pub', 'fn', 'mut', 'fails', 'let', 'if', 'else', 'return', 'move'])
const token = /"(?:\\.|[^"\\])*"|[a-zA-Z_]\w*|\d+|[^\w"]/g

function highlight(text, offset, source) {
  if (text.startsWith('"')) return `<wbr><span class="literal">${escape(text)}</span>`
  if (keywords.has(text)) return `<span class="keyword">${text}</span>`
  if (/^[A-Z]/.test(text)) return `<span class="type">${text}</span>`
  if (/^\d/.test(text)) return `<span class="value">${text}</span>`
  if (/^\w/.test(text) && /[(<]/.test(source.charAt(offset + text.length))) {
    return `<span class="call">${text}</span>`
  }
  return escape(text)
}

function syntax(line) {
  const color = text => text.replace(token, highlight)
  const declaration = line.match(/^(pub fn \w+\()([^()]+)(\).*?)(fails .+)$/)
  if (!declaration) return color(line)
  const [, name, inputs, result, exits] = declaration
  const args = inputs.split(', ').map(input => `<span class="argument">${color(input)}</span>`)
  return `${color(name)}<wbr>${args.join(', ')}${color(result)}<span class="signature">${color(exits)}</span>`
}

function sourceCode({ name, title }, lines, preview) {
  const code = lines.map((line, index) => {
    if (!line && index === lines.length - 1) return ''
    const indent = line.search(/\S/)
    const depth = indent >= 8 ? 'nested' : indent >= 4 ? 'body' : 'outer'
    const active = index === preview.line ? ' current' : ''
    return `<span class="line${active}" data-depth="${depth}">${syntax(line)}</span>`
  }).join('\n')
  return `<div class="editor">
    <pre class="source" tabindex="0" aria-label="${title} workflow in Blood"><code id="workflow-${name}">${code}</code></pre>
  </div>`
}

function selectSample({ name, title }, index) {
  return `<label id="sample-${name}"><input type="radio" name="workflow" value="${name}" aria-controls="panel-${name}"${index === 0 ? ' checked' : ''}><span>${title}</span></label>`
}

function copyButton({ name, title }) {
  const label = `Copy ${title.toLowerCase()} workflow`
  return `<button type="button" class="icon-button" data-workflow="${name}" data-copy="workflow-${name}" aria-label="${label}" title="${label}" hidden>${icon('copy')}</button>`
}

function choices({ name, choice, outcomes }) {
  const options = Object.keys(outcomes).map((label, index) =>
    `<label><input type="radio" name="${name}-outcome" value="${index}"${index === 0 ? ' checked' : ''}><span>${label}</span></label>`)
  return `<div class="toolbar">
    <h3 id="history-${name}">${choice}</h3>
    <fieldset class="branch" hidden>
      <legend class="sr-only">${choice} for the ${name} example</legend>
      ${options.join('\n')}
    </fieldset>
  </div>`
}

function events(history, notes = {}) {
  const rows = Object.entries(history).map(([name, { status, symbol, text }]) =>
    `<li data-action="${name}" data-status="${status}">
      <span class="event-node">${icon(symbol)}</span>
      <span class="event-label"><code>${name}</code>${notes[name] ? `<small>${escape(notes[name])}</small>` : ''}</span>
      <span class="outcome">${escape(text)}</span>
    </li>`)
  return `<ol class="events" aria-label="Workflow history">${rows.join('\n')}</ol>`
}

function control(action, label, symbol) {
  return `<button class="icon-button" type="button" aria-label="${label}" title="${label}" data-${action}>${icon(symbol)}</button>`
}

function controls() {
  return `<div class="controls" hidden>
    <button class="toggle" type="button">${icon('play')}<span>Replay</span></button>
    ${control('restart', 'Restart replay', 'restart')}
    ${control('previous', 'Previous replay step', 'right')}
    <span class="position"></span>
    ${control('next', 'Next replay step', 'right')}
  </div>`
}

function panel(example, readWorkflow) {
  const { name, title } = example
  const lines = readWorkflow(name).split(/\r?\n/)
  const data = compile(example, lines)
  const initial = data.traces[0][data.initial]
  const json = JSON.stringify(data).replaceAll('<', '\\u003c')
  return `<div class="sample" id="panel-${name}" data-workflow="${name}">
    ${sourceCode(example, lines, initial)}
    <section class="timeline" aria-labelledby="history-${name}">
      ${choices(example)}
      ${events(initial.history, example.notes)}
      ${controls()}
    </section>
    <div class="playback">
      <p aria-live="polite" aria-atomic="true">${escape(initial.message)}</p>
      <a href="examples/${name}.html">${title} walkthrough ${icon('right')}</a>
    </div>
    <script type="application/json">${json}</script>
  </div>`
}

export function replays(readWorkflow) {
  const examples = [onboarding(), publication(), mirrors()]
  return `<section id="example" aria-labelledby="example-title">
    <h2 class="sr-only" id="example-title">Workflow examples</h2>
    <div id="replay" class="example">
      <div class="toolbar sample-picker">
        <fieldset>
          <legend class="sr-only">Choose a workflow</legend>
          ${examples.map(selectSample).join('\n')}
        </fieldset>
        ${examples.map(copyButton).join('\n')}
      </div>
      ${examples.map(example => panel(example, readWorkflow)).join('\n')}
    </div>
  </section>`
}
