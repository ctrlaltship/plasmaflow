(() => {
  const search = document.querySelector('.api input')
  const empty = document.querySelector('.no-results')
  const groups = Array.from(document.querySelectorAll('.api-group'), element => ({
    element,
    title: element.querySelector('h3').textContent.toLowerCase(),
    methods: Array.from(element.querySelectorAll('details')),
  }))
  function filter() {
    const terms = search.value.toLowerCase().trim().split(/\s+/)
    let any = false
    for (const { element, title, methods } of groups) {
      for (const method of methods) {
        method.hidden = !terms.every(term => method.id.includes(term) || title.includes(term))
      }
      element.hidden = methods.every(method => method.hidden)
      if (!element.hidden) any = true
    }
    empty.hidden = any
  }
  function showMethod() {
    const target = document.getElementById(location.hash.slice(1))
    if (!target?.matches('.api details')) return
    if (target.hidden) { search.value = ''; filter() }
    target.open = true
    target.scrollIntoView()
  }
  search.parentElement.hidden = false
  search.addEventListener('input', filter)
  empty.querySelector('button').addEventListener('click', () => {
    search.value = ''
    filter()
    search.focus()
  })
  window.addEventListener('hashchange', showMethod)
  filter()
  showMethod()
})()
