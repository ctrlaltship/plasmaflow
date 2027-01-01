import { escape, files, read } from './io.mjs'
import { codeBlock, lead, link, next, sections } from './components.mjs'
import { page } from './layout.mjs'

const topics = [
  ['Calls and retries', 'step settle', 'operations', 'Propagate a failure with step or inspect a definitive result with settle.'],
  ['Time and saved values', 'now sleep sleep_until record', 'sdk#absolute-deadlines', 'Read recorded time, schedule a wake or pin a typed value.'],
  ['Inbox and approval', 'signal wait_signal approval news_position wait_news', 'inbox', 'Receive typed messages, request a decision or wait for a new publication.'],
  ['Participants', 'participant resume_participant asks answer messages post end_participant', 'inbox#approvals-and-participants', 'Open a session, exchange messages and answer outstanding questions.'],
  ['Parallel work', 'start race join stop each', 'parallel', 'Start calls independently, race completions or limit how many run together.'],
  ['Shared resources', 'lock acquire renew_lock write_locked release', 'coordination', 'Hold a resource across activations and protect a write with its current grant.'],
  ['Child workflows', 'start_child join_child cancel_child latest', 'coordination#child-and-subject-ownership', 'Control a child run or keep the newest request for a subject.'],
  ['Scopes and progress', 'scope scope_id stage recorded_steps recorded_bytes', 'sdk#workflow-context', 'Group steps under a stable path and inspect the replayed prefix.'],
  ['Reports and files', 'explain report report_scope artifact', 'authoring', 'Save the reasoning behind a decision, version a report or capture an artifact reference.'],
  ['Worker lifecycle', 'new finish', 'sdk#worker-activation', 'The worker creates a context for one activation and consumes it when it produces a decision.'],
]

function signatures() {
  const declarations = new Map()
  for (const file of files('packages/sdk')) {
    if (!file.endsWith('.blood') || file.endsWith('_tests.blood')) continue
    const source = read('packages/sdk/' + file)
    const methods = source.matchAll(/^pub fn Context\.(\w+)[^{]+?(?:fails \{ Exit \} )?(?=\{(?! Exit \}))/gm)
    for (const [declaration, name] of methods) declarations.set(name, declaration.trim())
  }
  return declarations
}

export function methodIndex() {
  const declarations = signatures()
  const count = declarations.size
  const list = topics.map(([title, methods, guide, description]) => {
    const [page, fragment] = guide.split('#')
    const href = 'docs/' + page + '.html' + (fragment ? '#' + fragment : '')
    const entries = methods.split(' ').map(name => {
      const signature = declarations.get(name)
      if (!signature) throw new Error(`Unresolved SDK declaration for ${name}`)
      declarations.delete(name)
      return `<details id="ctx.${name}"><summary><code>${name === 'new' ? 'Context' : 'ctx'}.${name}</code></summary>
        ${codeBlock('fn-' + name, 'plasmaflow.Context', signature)}</details>`
    })
    return `<section class="api-group"><div><h3>${escape(title)}</h3><p>${escape(description)}</p>
      ${link('Read the guide', href)}</div><div>${entries.join('')}</div></section>`
  })
  if (declarations.size) throw new Error(`Unlisted SDK methods: ${[...declarations.keys()]}`)
  return `<section class="api" id="methods">
    <div><h2>Context reference</h2>
      <label hidden><span class="sr-only">Find a method</span><input type="search" placeholder="Find a method" autocomplete="off" spellcheck="false"></label>
    </div>
    <p class="prose">Open any of the ${count} methods to see its declaration in the Blood SDK.</p>
    <p class="prose no-results" hidden>No matching methods. <button class="more" type="button">Clear search</button></p>
    ${list.join('')}
  </section>`
}

function snippet(markdown, match) {
  const blocks = Array.from(read(markdown).matchAll(/```blood\n([\s\S]*?)\n```/g), block => block[1])
  const source = blocks.find(block => block.includes(match))
  if (!source) throw new Error(`Missing ${match} example from ${markdown}`)
  return source
}

function lesson(id, label, title, copy, code, target, file) {
  return `<section class="lesson" id="${id}">
    <div class="explanation">
      <div class="eyebrow">${label}</div><h2>${title}</h2>
      ${copy}
      ${link(...target)}
    </div>
    ${codeBlock(id + '-code', file, code)}
  </section>`
}

export function sdkPage() {
  const description = 'Use the Plasmaflow SDK to name steps, wait until a deadline, retry failed operations and coordinate child workflows in Blood.'
  const author = lesson('steps', '01  /  Named steps', 'Write the happy path.',
    `<p>Use <code>plasmaflow.operation</code> for a value and <code>plasmaflow.command</code> for a write that returns nothing. Constructing a request performs no I/O.</p>
    <p>Pass each request to <code>ctx.step</code>. The <code>?</code> gives control back to the worker if a result is missing. On replay, the same step returns the saved value.</p>`,
    snippet('docs/sdk.md', 'pub fn onboard'), ['Explore onboarding', 'examples/onboarding.html'], 'onboarding/workflow.blood')
  const clock = lesson('absolute-deadlines', '02  /  Time', 'Keep the original deadline.',
    `<p>Use <code>ctx.sleep</code> for a duration or <code>ctx.sleep_until</code> for a Unix timestamp in milliseconds. Both free the worker while the workflow waits.</p>
    <p><code>ctx.now()</code> returns the original observation on replay. A deadline that has already passed can complete immediately.</p>`,
    snippet('docs/sdk.md', 'ctx.sleep_until'), ['Read the timer contract', 'docs/sdk.html#absolute-deadlines'], 'Absolute deadline')
  const failures = lesson('handling-a-failed-step', '03  /  Failure handling', 'Decide when to fall back.',
    `<p>A price lookup can use three attempts, including the first. Once the outcome is final, <code>ctx.settle</code> lets the workflow choose a fallback.</p>
    <p>A missing receipt leaves the attempt unresolved. The worker must first establish what happened before the workflow can branch on a failure.</p>`,
    snippet('packages/sdk/README.md', 'pub fn price'), ['Understand interrupted operations', 'docs/protocol.html#interrupted-operations'], 'Retries and settlement')
  const children = lesson('children', '04  /  Coordination', 'Give a child its own run.',
    `<p><code>ctx.start_child</code> returns a durable handle. With <code>.Owned</code>, cancellation of the parent also requests cancellation of its child. A detached child can continue independently.</p>
    <p>Use <code>ctx.join_child</code> to wait for the outcome. The coordinator keeps the relationship across worker restarts.</p>`,
    snippet('docs/coordination.md', 'ctx.start_child'), ['Explore locks and children', 'docs/coordination.html'], 'Owned child')
  page('sdk.html', {
    title: 'SDK overview',
    description,
    styles: ['reference', 'sdk'],
    scripts: ['sdk'],
    content: `<main class="wrap" id="main">
      ${lead('Workflow SDK', 'A function with <em>memory.</em>', description)}
      ${sections([['steps', 'Steps'], ['absolute-deadlines', 'Timers'], ['handling-a-failed-step', 'Retries'], ['children', 'Child runs'], ['methods', 'Context reference']])}
      ${author}${clock}${failures}${children}
      ${methodIndex()}
      ${next([
        ['docs/sdk.html', 'SDK contract', 'Follow the rules for names, replay, operation policies and resource limits.'],
        ['docs/checks.html', 'Check a workflow', 'Declare safety and progress rules for a finite program and replay a failing path.'],
      ])}
    </main>`,
  })
}
