(() => {
  const key = 'plasmaflow-language'
  const picker = document.querySelector('.languages')
  const links = document.querySelector('.other-languages')
  const language = document.documentElement.lang
  const destinations = new Map([...links.querySelectorAll('a')].map(link => [link.lang, link.href]))
  links.hidden = true
  picker.value = language
  for (const option of picker.querySelectorAll('[role=option]')) option.lang = option.dataset.value

  function destination(locale) {
    const result = new URL(destinations.get(locale))
    result.hash = location.hash
    result.search = location.search
    return result.href
  }

  picker.addEventListener('change', () => {
    try { localStorage.setItem(key, picker.value) } catch { /* The URL still selects the language. */ }
    location.assign(destination(picker.value))
  })
  window.addEventListener('pageshow', () => { picker.value = language })
  // Only a visit to the bare root uses the saved preference. Linked pages
  // and explicit locale routes stay in the language selected by their URL.
  if (language === 'en' && location.pathname === '/' && !location.hash && !location.search) {
    let saved
    try { saved = localStorage.getItem(key) } catch { return }
    if (saved && saved !== language && destinations.has(saved)) location.replace(destination(saved))
  }
})()
