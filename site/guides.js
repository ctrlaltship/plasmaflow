(() => {
  const sidebar = document.querySelector('.guide-index')
  const groups = sidebar.querySelector('.guide-groups')
  const filter = sidebar.querySelector('input')
  const narrow = matchMedia('(max-width: 56rem)')
  const button = document.querySelector('[data-expand]')
  const chapters = [...document.querySelectorAll('.chapter, .subchapter')]
  const active = groups.querySelector('[aria-current]')

  function filterGuides() {
    const terms = filter.value.toLowerCase().trim().split(/\s+/)
    for (const section of groups.children) {
      const topic = section.querySelector('summary').textContent
      for (const item of section.querySelectorAll('li')) {
        const name = `${topic} ${item.textContent} ${item.firstChild.getAttribute('href')}`.toLowerCase()
        item.hidden = !terms.every(term => name.includes(term))
      }
      section.hidden = !section.querySelector('li:not([hidden])')
      section.open = !section.hidden && (filter.value.length > 0 || section.contains(active))
    }
    sidebar.querySelector('[role=status]').hidden = !!groups.querySelector('details:not([hidden])')
    groups.scrollTop = 0
  }

  function expandTarget() {
    const target = document.getElementById(location.hash.slice(1))
    if (!target?.closest('.guide-article')) return
    for (let node = target; node; node = node.parentElement) {
      if (node.tagName === 'DETAILS') node.open = true
    }
    target.scrollIntoView({ block: 'start' })
  }

  function updateButton() {
    const expanded = chapters.every(chapter => chapter.open)
    button.dataset.state = expanded ? 'all' : 'some'
    button.textContent = expanded ? button.dataset.collapse : button.dataset.expand
  }

  button.hidden = false
  button.addEventListener('click', () => {
    const open = button.dataset.state !== 'all'
    for (const chapter of chapters) chapter.open = open
  })
  for (const chapter of chapters) chapter.addEventListener('toggle', updateButton)
  filter.parentElement.hidden = false
  filter.addEventListener('input', filterGuides)
  narrow.addEventListener('change', () => { sidebar.open = !narrow.matches })
  sidebar.open = !narrow.matches
  sidebar.addEventListener('toggle', () => {
    if (!sidebar.open || filter.value) return
    const offset = active.getBoundingClientRect().top - groups.getBoundingClientRect().top
    if (offset > groups.clientHeight - active.offsetHeight || offset < 0) groups.scrollTop += offset - groups.clientHeight / 2
  })
  window.addEventListener('hashchange', expandTarget)
  document.addEventListener('click', event => {
    const anchor = event.target.closest('a[href^="#"]')
    if (anchor && anchor.hash === location.hash) expandTarget()
  })
  filterGuides()
  expandTarget()
  updateButton()
})()
