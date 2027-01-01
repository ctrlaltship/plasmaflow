import { picker } from './picker.mjs'

const symbol = `<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
    <g data-mode="system">
      <rect x="2.5" y="4" width="19" height="13" rx="2.2"/>
      <path d="M12 17v3.5M8 20.5h8"/>
    </g>
    <g data-mode="light">
      <circle cx="12" cy="12" r="4.25"/>
      <path d="M12 1.8v2.6M12 19.6v2.6M1.8 12h2.6M19.6 12h2.6M4.8 4.8l1.8 1.8M17.4 17.4l1.8 1.8M4.8 19.2l1.8-1.8M17.4 6.6l1.8-1.8"/>
    </g>
    <path data-mode="dark" d="M21 14.4A9.2 9.2 0 0 1 9.6 3a9.2 9.2 0 1 0 11.4 11.4Z"/>
  </svg>`

export const appearance = picker('appearance', 'Appearance', [
  ['system', 'System'], ['light', 'Light'], ['dark', 'Dark'],
], { symbol, selected: 'system', compact: true })
