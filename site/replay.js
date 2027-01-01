(() => {
  'use strict'
  const words = document.getElementById('words').dataset

  // Replay only the built-in snapshots. Each trace follows one example outcome.
  const readingTimeMs = 3800

  class Replay {
    #timer
    #mode
    #index
    #traces
    #frames
    #render

    constructor({ traces, initial }, render) {
      this.#traces = traces
      this.#frames = traces[0]
      this.#render = render
      this.#show(initial, 'ready')
    }

    toggle() {
      if (this.#mode === 'playing') this.pause()
      else if (this.#mode === 'paused') this.#show(this.#index, 'playing')
      else this.restart()
    }

    pause() {
      if (this.#mode === 'playing') this.#show(this.#index, 'paused')
    }

    restart() {
      this.#show(0, 'playing')
    }

    compare(outcome) {
      this.#frames = this.#traces[outcome]
      this.#show(this.#frames.length - 1, 'ready')
    }

    step(offset) {
      const index = this.#index + offset
      if (index >= 0 && index < this.#frames.length) this.#show(index, 'paused')
    }

    #show(index, mode) {
      clearTimeout(this.#timer)
      const length = this.#frames.length
      this.#index = index
      this.#mode = index === length - 1 ? 'ready' : mode
      this.#render(this.#frames[index], { index, length, mode: this.#mode })
      if (this.#mode === 'playing') {
        this.#timer = setTimeout(() => this.#show(index + 1, 'playing'), readingTimeMs)
      }
    }
  }

  function showHistory(panel, history) {
    for (const row of panel.querySelectorAll('[data-action]')) {
      const { status, text, symbol } = history[row.dataset.action]
      row.dataset.status = status
      row.querySelector('use').setAttribute('href', '#' + symbol)
      row.querySelector('.outcome').textContent = text
    }
  }

  function highlightLine(panel, index) {
    const source = panel.querySelector('.source')
    const line = source.querySelectorAll('.line')[index]
    const current = source.querySelector('.current')
    if (line === current) return
    current.classList.remove('current')
    line.classList.add('current')
    const top = line.offsetTop - source.scrollTop
    if (top < 0 || top + line.offsetHeight > source.clientHeight) {
      source.scrollTop = line.offsetTop - (source.clientHeight - line.offsetHeight) / 2
    }
  }

  function showControls(panel, { index, length, mode }) {
    const labels = { ready: words.play, playing: words.pause, paused: words.resume }
    const button = panel.querySelector('.toggle')
    button.querySelector('span').textContent = labels[mode]
    button.querySelector('use').setAttribute('href', mode === 'playing' ? '#pause' : '#play')
    panel.querySelector('.position').textContent = `${index + 1} / ${length}`
    panel.querySelector('[data-previous]').setAttribute('aria-disabled', index === 0)
    panel.querySelector('[data-next]').setAttribute('aria-disabled', index === length - 1)
  }

  function setup(panel) {
    const snapshots = JSON.parse(panel.querySelector('script').textContent)
    const description = panel.querySelector('.playback p')
    const replay = new Replay(snapshots, (frame, playback) => {
      showHistory(panel, frame.history)
      highlightLine(panel, frame.line)
      showControls(panel, playback)
      if (description.textContent !== frame.message) description.textContent = frame.message
    })
    const branch = panel.querySelector('.branch')
    branch.hidden = false
    branch.addEventListener('change', event => replay.compare(Number(event.target.value)))
    panel.querySelector('.controls').hidden = false
    panel.querySelector('.toggle').addEventListener('click', () => replay.toggle())
    panel.querySelector('[data-restart]').addEventListener('click', () => replay.restart())
    panel.querySelector('[data-previous]').addEventListener('click', () => replay.step(-1))
    panel.querySelector('[data-next]').addEventListener('click', () => replay.step(1))
    return replay
  }

  const root = document.getElementById('replay')
  const samples = new Map()
  for (const panel of root.querySelectorAll('.sample')) {
    samples.set(panel.dataset.workflow, setup(panel))
  }
  const picker = root.querySelector('.sample-picker')
  let selected = samples.get(picker.querySelector(':checked').value)
  function select(name) {
    selected.pause()
    selected = samples.get(name)
  }
  function followWalkthroughLink() {
    const target = document.getElementById(location.hash.slice(1))
    if (!picker.contains(target)) return
    const input = target.querySelector('input[name="workflow"]')
    if (!input) return
    input.checked = true
    select(input.value)
    root.scrollIntoView({ block: 'start' })
  }
  picker.addEventListener('change', event => {
    const name = event.target.value
    select(name)
    if (location.protocol !== 'file:') history.replaceState(null, '', '#sample-' + name)
  })
  window.addEventListener('hashchange', followWalkthroughLink)
  followWalkthroughLink()

  const replayLink = document.querySelector('a[data-replay]')
  replayLink.href = '#replay'
  replayLink.querySelector('span').textContent = words.demo
  replayLink.querySelector('svg').removeAttribute('hidden')
  replayLink.addEventListener('click', () => selected.restart())
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) selected.pause()
  })
  window.addEventListener('pagehide', () => selected.pause())
})()
