(() => {
  const root = document.documentElement
  const storageKey = 'plasmaflow-theme'
  const system = window.matchMedia('(prefers-color-scheme: dark)')

  function readPreference() {
    try {
      const mode = localStorage.getItem(storageKey)
      return mode === 'dark' || mode === 'light' ? mode : 'system'
    } catch {
      return root.dataset.appearance ?? 'system'
    }
  }

  function apply(mode) {
    const device = system.matches ? 'dark' : 'light'
    root.dataset.appearance = mode
    root.dataset.theme = mode === 'system' ? device : mode
  }

  // Set both attributes before the first stylesheet is requested.
  apply(readPreference())

  function connect() {
    const control = document.querySelector('.appearance')
    const bar = document.querySelector('meta[name="theme-color"]')

    function refresh(mode) {
      apply(mode)
      if (bar) bar.content = getComputedStyle(root).backgroundColor
      control.value = mode
    }

    function choose(event) {
      const mode = event.currentTarget.value
      refresh(mode)
      try {
        localStorage.setItem(storageKey, mode)
      } catch {
        // With storage disabled the selection still applies to the current document.
      }
    }

    refresh(root.dataset.appearance)
    control.addEventListener('change', choose)
    system.addEventListener('change', () => {
      if (root.dataset.appearance === 'system') refresh('system')
    })
    window.addEventListener('storage', event => {
      if (event.key === storageKey || event.key === null) refresh(readPreference())
    })
    window.addEventListener('pageshow', event => {
      if (event.persisted) refresh(readPreference())
    })
  }

  document.addEventListener('DOMContentLoaded', connect, { once: true })
})()
