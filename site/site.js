(() => {
  const words = document.getElementById('words').dataset
  const menu = document.querySelector('.compact-nav')
  function closeMenu() {
    menu.open = false
  }
  document.addEventListener('click', event => {
    if (!menu.contains(event.target) || event.target.closest('a')) closeMenu()
  })
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.open) {
      closeMenu()
      menu.querySelector('summary').focus()
    }
  })
  menu.addEventListener('focusout', event => {
    if (event.relatedTarget && !menu.contains(event.relatedTarget)) closeMenu()
  })

  const feedback = document.getElementById('feedback')
  let dismissal
  let request = 0
  function announce(message) {
    clearTimeout(dismissal)
    feedback.textContent = message
    dismissal = setTimeout(() => { feedback.textContent = '' }, 3000)
  }
  async function copy(source) {
    const current = ++request
    try {
      await navigator.clipboard.writeText(source.textContent)
      if (current === request) announce(words.clipboard)
    } catch {
      if (current !== request) return
      const range = document.createRange()
      range.selectNodeContents(source)
      const selection = window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      announce(words.fallback)
    }
  }
  for (const button of document.querySelectorAll('[data-copy]')) {
    const source = document.getElementById(button.dataset.copy)
    if (!source) continue
    button.hidden = false
    button.addEventListener('click', () => copy(source))
  }
  window.addEventListener('pagehide', () => {
    ++request
    clearTimeout(dismissal)
    feedback.textContent = ''
    closeMenu()
  })
})()
