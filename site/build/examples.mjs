import { bloodVersion, escape, files, read } from './io.mjs'
import { page } from './layout.mjs'
import { codeBlock, lead, link, next } from './components.mjs'

export const examples = {
  onboarding: {
    title: 'Customer onboarding',
    heading: 'Give a trial <em>seven days.</em>',
    intro: 'Create an account, send a welcome message and wait a week. A customer who upgrades during that time never receives a trial reminder.',
    feature: 'Timers and replay',
    guide: 'sdk.html#absolute-deadlines',
    points: [
      ['Day 0', 'Create the account', 'The account service returns an ID. The next activation reuses it when the worker sends the welcome email.'],
      ['Day 0 → 7', 'Save the deadline', 'A seven-day delay becomes a fixed wake time. Starting a new worker on day six leaves just one day to wait.'],
      ['Day 7', 'Check the plan', 'The trial path records five steps and sends two emails. The upgraded path records four steps and stops after the plan check.'],
    ],
    lesson: 'The rehearsal advances a virtual clock by 604,800 seconds. Its local mailbox lets you check exactly which messages each customer received.',
  },
  publication: {
    title: 'Editorial review',
    heading: 'Wait for an <em>editor.</em>',
    intro: 'Submit a draft, ask an editor to review that exact revision and publish only after approval. An unanswered request expires after 24 hours.',
    feature: 'Approvals and participants',
    guide: 'docs/inbox.html#approvals-and-participants',
    points: [
      ['120 ms', 'Pin the revision', 'Submitting the draft returns winter-issue-r3 and its preview. The approval and the publish command both refer to that revision.'],
      ['12 min', 'Act on the decision', 'Approval publishes the revision at /journal/winter-issue. Rejection returns “Add a photo credit.” to the author and skips publication.'],
      ['24 h', 'Close the review', 'Without a decision, the wait expires. An answer arriving at the deadline is already too late.'],
    ],
    lesson: 'The command also runs a fourth case. The publish reply disappears and a receipt arrives 30 seconds later. The workflow confirms the original publication with no second send.',
  },
  mirrors: {
    title: 'Regional mirrors',
    heading: 'Race two <em>uploads.</em>',
    intro: 'Upload atlas.zip to two regions. Prefer the quicker mirror, then publish the download manifest only when both paths are available.',
    feature: 'Parallel operations',
    guide: 'docs/parallel.html',
    points: [
      ['0 ms', 'Start both uploads', 'Each call returns a typed handle. The workflow can start the second upload while the first is still in flight.'],
      ['120 ms', 'Choose the primary', 'The first recorded completion wins the race. Its key determines the preferred region. The other upload continues.'],
      ['310 ms', 'Collect both paths', 'The join returns east then west, even when west wins. If either copy failed, the workflow withholds the manifest.'],
    ],
    lesson: 'Both success cases finish at 340 virtual milliseconds. Both keep east/atlas.zip and west/atlas.zip in that order. Only the preferred region changes.',
  },
}

function sourceFiles(name) {
  const sources = files(`examples/${name}`).filter(file => file.endsWith('.blood') && file !== 'workflow.blood')
  return sources.map(file => {
    const source = read(`examples/${name}/${file}`).trimEnd()
    return `<details id="${file}"><summary>${file}</summary>${codeBlock('source-' + file, file, source)}</details>`
  }).join('')
}

export function exampleCommands(name) {
  return `blood pkg fetch
blood run ${name}.main --frozen
blood test examples/${name} --engine vm --frozen`
}

function walkthrough(name, item) {
  const workflow = read(`examples/${name}/workflow.blood`).trimEnd()
  const related = Object.entries(examples).filter(([id]) => id !== name)
  const points = item.points.map(([time, title, detail]) =>
    `<li><span>${escape(time)}</span><h2>${escape(title)}</h2><p>${escape(detail)}</p></li>`)
  return `<main class="wrap walkthrough" id="main">
    ${lead('Examples / ' + item.title, item.heading, item.intro)}
    <div class="walkthrough-links">
      ${link('Replay the example', '../index.html#sample-' + name)}
      ${link(item.feature, '../' + item.guide)}
      ${link('Run it locally', '#run')}
    </div>
    <div class="walkthrough-body">
      <div id="workflow.blood">${codeBlock('workflow', 'workflow.blood', workflow)}</div>
      <ol>${points.join('')}</ol>
    </div>
    <section class="walkthrough-run" id="run">
      <div class="explanation">
        <h2>Try it locally.</h2>
        <p>Run these commands from the repository root with <a href="../docs/getting-started.html#install">Blood ${bloodVersion}</a>. All services in this example are simulated.</p>
        <p>${escape(item.lesson)}</p>
      </div>
      ${codeBlock('commands', 'Terminal', exampleCommands(name), 'sh')}
    </section>
    <section class="files">
      <h2>Explore the source.</h2>
      <p class="prose">Open the operations, test cases or entry point below.</p>
      ${sourceFiles(name)}
    </section>
    ${next(related.map(([id, example]) => [id + '.html', example.title, example.intro]))}
  </main>`
}

export function examplePages() {
  const links = Object.entries(examples).map(([id, example]) => `<li>
    <a href="${id}.html"><span>${escape(example.title)}</span><p>${escape(example.intro)}</p></a>
  </li>`)
  page('examples/index.html', {
    title: 'Workflow examples',
    description: 'Write a Blood function that can pause for a week, ask for approval or run several operations at once.',
    styles: ['reference', 'finder'],
    content: `<main class="wrap finder" id="main">
      ${lead('Examples', 'Workflow examples', 'Write a Blood function that can pause for a week, ask for approval or run several operations at once.')}
      <ul class="topic-list">${links.join('')}</ul>
      ${link('Replay example', '../index.html#example')}
    </main>`,
  })
  for (const [name, item] of Object.entries(examples)) {
    page(`examples/${name}.html`, {
      title: item.title,
      description: item.intro,
      content: walkthrough(name, item),
      styles: ['reference', 'walkthrough'],
      scripts: ['walkthrough'],
    })
  }
}
