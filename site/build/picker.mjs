import { escape, icon } from './io.mjs'

export function picker(id, label, options, { selected, symbol = '', compact = false } = {}) {
  const values = options.map(([key, text]) => `<button type="button" role="option" tabindex="-1"
    data-value="${escape(key)}" aria-selected="${key === selected}">${escape(text)} ${icon('check', 16)}</button>`)
  const value = options.find(([key]) => key === selected)[1]
  const display = compact ? '' : `<span data-caption>${escape(value)}</span>${icon('down', 14)}`
  return `<flow-picker class="${id}" hidden>
    <button class="picker-trigger" type="button" aria-label="${escape(label)}" aria-expanded="false"
      aria-haspopup="listbox" aria-controls="${id}-choices">${symbol}${display}</button>
    <div class="picker-options" id="${id}-choices" role="listbox" aria-label="${escape(label)}" hidden>
      ${values.join('\n')}
    </div>
  </flow-picker>`
}
