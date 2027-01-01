(() => {
  class FlowPicker extends HTMLElement {
    #trigger
    #choices
    #options
    #listeners
    #query = ''
    #lastKey = 0

    connectedCallback() {
      this.#trigger = this.querySelector('.picker-trigger')
      this.#choices = this.querySelector('.picker-options')
      this.#options = [...this.querySelectorAll('[role=option]')]
      this.#listeners = new AbortController()
      const options = { signal: this.#listeners.signal }
      this.#trigger.addEventListener('click', () => this.#choices.hidden ? this.#open() : this.#close(), options)
      this.#choices.addEventListener('click', event => {
        const option = event.target.closest('[role=option]')
        if (option) this.#choose(option)
      }, options)
      this.addEventListener('keydown', event => this.#key(event), options)
      this.addEventListener('focusout', event => {
        if (event.relatedTarget && !this.contains(event.relatedTarget)) this.#close()
      }, options)
      document.addEventListener('pointerdown', event => {
        if (!this.contains(event.target)) this.#close()
      }, options)
      window.addEventListener('pagehide', () => this.#close(), options)
      this.value = this.value
      this.hidden = false
    }

    disconnectedCallback() {
      this.#listeners?.abort()
    }

    get value() {
      return this.#options.find(option => option.ariaSelected === 'true')?.dataset.value
    }

    set value(value) {
      const current = this.#options.find(option => option.dataset.value === value)
      if (!current) return
      for (const option of this.#options) option.ariaSelected = String(option === current)
      const caption = this.querySelector('[data-caption]')
      const text = current.textContent.trim()
      if (caption) caption.textContent = text
      const title = this.#choices.getAttribute('aria-label') + ' · ' + text
      this.#trigger.title = title
      this.#trigger.setAttribute('aria-label', title)
    }

    #choose(option) {
      const value = option.dataset.value
      this.#close(true)
      if (value === this.value) return
      this.value = value
      this.dispatchEvent(new Event('change', { bubbles: true }))
    }

    #open() {
      const selected = this.#options.find(option => option.dataset.value === this.value)
      this.#trigger.ariaExpanded = 'true'
      this.#choices.hidden = false
      this.#choices.style.removeProperty('--offset')
      const box = this.#choices.getBoundingClientRect()
      const margin = 12
      const offset = Math.max(margin - box.left, Math.min(0, innerWidth - margin - box.right))
      this.#choices.style.setProperty('--offset', offset + 'px')
      this.#focus(selected)
    }

    #focus(option) {
      option.focus({ preventScroll: true })
      option.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }

    #close(restore = false) {
      this.#choices.hidden = true
      this.#trigger.ariaExpanded = 'false'
      this.#query = ''
      if (restore) this.#trigger.focus({ preventScroll: true })
    }

    #key(event) {
      const { key } = event
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const choices = this.#options
      const index = choices.indexOf(document.activeElement)
      if (key === 'Tab') {
        if (!this.#choices.hidden) this.#close(true)
        return
      }
      if (key === 'Escape' && !this.#choices.hidden) {
        event.preventDefault()
        event.stopPropagation()
        this.#close(true)
        return
      }
      if (key === 'Enter' || key === ' ') return // Buttons already handle activation.
      const directions = { ArrowDown: 1, ArrowUp: -1 }
      if (key in directions || key === 'Home' || key === 'End') {
        event.preventDefault()
        if (this.#choices.hidden) this.#open()
        if (key === 'Home') this.#focus(choices[0])
        else if (key === 'End') this.#focus(choices.at(-1))
        else if (index >= 0) this.#focus(choices[(index + directions[key] + choices.length) % choices.length])
        return
      }
      if (key.length !== 1) return
      if (this.#choices.hidden) this.#open()
      const now = performance.now()
      const timeout = 700
      if (now - this.#lastKey > timeout) this.#query = ''
      this.#lastKey = now
      this.#query += key.toLocaleLowerCase()
      const match = choices.find(option => option.textContent.trim().toLocaleLowerCase().startsWith(this.#query))
      if (match) this.#focus(match)
    }
  }

  customElements.define('flow-picker', FlowPicker)
})()
