(() => {
  const words = document.getElementById('words').dataset
  const controls = document.querySelector('.filters')
  const search = controls.querySelector('input')
  const layer = controls.querySelector('.layers')
  const count = controls.querySelector('output')
  const empty = document.querySelector('.empty-search')
  const groups = Array.from(document.querySelectorAll('.package-group'), group => ({
    group,
    total: group.querySelector('h2 span'),
    packages: Array.from(group.querySelectorAll('details'), element => ({
      element,
      words: element.querySelector('summary').textContent.toLowerCase(),
    })),
  }))

  function applyFilters() {
    const terms = search.value.toLowerCase().trim().split(/\s+/)
    let matches = 0
    for (const { group, total, packages } of groups) {
      const included = !layer.value || layer.value === group.dataset.group
      let visible = 0
      for (const { element, words } of packages) {
        element.hidden = !included || !terms.every(term => words.includes(term))
        if (!element.hidden) visible++
      }
      group.hidden = visible === 0
      total.textContent = visible
      matches += visible
    }
    count.textContent = matches === 1 ? words.package : words.packages.replace('{n}', matches)
    empty.hidden = matches > 0
  }

  function clear() {
    search.value = ''
    layer.value = ''
    applyFilters()
  }

  function reveal(id, focus) {
    const item = document.getElementById(id)
    if (!item?.matches('.package')) return
    if (item.hidden) clear()
    item.open = true
    if (focus) item.querySelector('summary').focus({ preventScroll: true })
    item.scrollIntoView({ block: 'start' })
  }

  controls.hidden = false
  search.addEventListener('input', applyFilters)
  layer.addEventListener('change', applyFilters)
  empty.querySelector('button').addEventListener('click', () => { clear(); search.focus() })
  window.addEventListener('hashchange', () => reveal(location.hash.slice(1), true))
  document.addEventListener('click', event => {
    const anchor = event.target.closest('a.edge')
    if (anchor && anchor.hash === location.hash) reveal(anchor.hash.slice(1), true)
  })
  applyFilters()
  reveal(location.hash.slice(1), false)
})()
