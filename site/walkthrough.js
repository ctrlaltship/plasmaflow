(() => {
  function showFile() {
    const target = document.getElementById(location.hash.slice(1))
    if (target?.matches('.files details')) {
      target.open = true
      target.scrollIntoView()
    }
  }
  window.addEventListener('hashchange', showFile)
  showFile()
})()
