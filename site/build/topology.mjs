import { escape } from './io.mjs'
import { link } from './components.mjs'

const steps = [
  {
    label: 'Start', server: 'Ready to claim', storage: 'Run created',
    left: 'Polling', right: 'Polling',
    text: 'Your app starts a shipment. The server saves the input and workflow version. Both runners can ask for work.',
  },
  {
    label: 'Claim', server: 'Leased to A', storage: 'Quote saved',
    left: 'Executing', right: 'Available',
    text: 'Runner A claims the shipment for a limited time. Its worker gets a postage quote and reports it. Runner B can work on a different run.',
  },
  {
    label: 'Stop', server: 'Waiting', storage: 'Wake time saved',
    left: 'Offline', right: 'Available',
    text: 'A timer is recorded and runner A stops. The server keeps the quote. Runner B waits for the lease to expire and the timer to become due.',
  },
  {
    label: 'Resume', server: 'Leased to B', storage: 'Quote restored',
    left: 'Offline', right: 'Replaying',
    text: 'Runner B claims the shipment and receives its history. The runtime reuses the saved quote. B finishes the manifest without asking for another quote.',
  },
  {
    label: 'Finish', server: 'Complete', storage: 'Manifest saved',
    left: 'Offline', right: 'Available',
    text: 'The server records the result and releases the lease. Your app reads the manifest. No runner needs to stay connected.',
  },
]

function node(root, title, pkg, detail, name = '') {
  return `<a class="process ${name}" href="${root}packages.html#plasmaflow.${pkg}">
    <strong>${title}</strong><span>${detail}</span>
  </a>`
}

function state(key) {
  return steps.map((step, index) => `<span class="frame f${index}">${escape(step[key])}</span>`).join('')
}

function journal(root, status = '') {
  const backends = '<small translate="no">SQLite · PostgreSQL</small>'
  return node(root, 'Journal', 'store', backends + status, 'database')
}

function service(root) {
  const options = steps.map(({ label }, index) => `<label>
    <input type="radio" name="transfer" value="${index}"${index === 1 ? ' checked' : ''}>
    <span><b>${index + 1}</b>${label}</span>
  </label>`)
  return `<div class="deployment service">
    <div class="process-map">
      <div class="control-plane">
        ${node(root, 'Your app', 'client', 'Start or inspect a run', 'caller')}
        <span class="two-way" aria-hidden="true"></span>
        ${node(root, 'Server', 'server', state('server'), 'coordinator')}
        <span class="two-way" aria-hidden="true"></span>
        ${journal(root, state('storage'))}
      </div>
      <div class="traffic">
        <span><b aria-hidden="true">↑</b> Poll and report</span>
        <span><b aria-hidden="true">↓</b> Lease and history</span>
      </div>
      <div class="runner-pair">
        ${node(root, 'Runner A', 'agent', state('left'), 'runner-a')}
        ${node(root, 'Runner B', 'agent', state('right'), 'runner-b')}
      </div>
    </div>
    <div class="transfer">
      <fieldset><legend class="sr-only">Follow a shipment</legend>${options.join('')}</fieldset>
      <p aria-live="polite">${state('text')}</p>
    </div>
  </div>`
}

function embedded(root) {
  return `<div class="deployment embedded">
    <div class="process-map">
      <div class="in-process">
        <strong>Your application process</strong>
        <div class="internal-pair">
          ${node(root, 'Runner', 'runner', 'Runs the workflow locally')}
          <span class="two-way" aria-hidden="true"></span>
          ${node(root, 'Engine', 'engine', 'Decides what to commit', 'coordinator')}
        </div>
      </div>
      <span class="local-wire" aria-hidden="true"></span>
      ${journal(root)}
    </div>
    <div class="transfer">
      <p>The runner calls the engine inside your app. There is no separate server to start. Choose a SQL journal to resume after a process restart.</p>
      ${link('Run an embedded host', root + 'docs/supervision.html')}
    </div>
  </div>`
}

export function topology(root = '') {
  return `<section class="topology" aria-label="Deployment diagram">
    <div class="diagram-toolbar">
      <strong>Deployment</strong>
      <fieldset><legend class="sr-only">Choose where workers run</legend>
        <label><input type="radio" name="deployment" value="service" checked><span>Service</span></label>
        <label><input type="radio" name="deployment" value="embedded"><span>Embedded</span></label>
      </fieldset>
    </div>
    ${service(root)}
    ${embedded(root)}
    <p class="journal-guide"><a href="${root}docs/storage.html">Both modes use the same journal interface.</a> SQLite and PostgreSQL keep history across restarts. Use memory for a rehearsal.</p>
  </section>`
}
