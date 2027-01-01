export const languages = {
  en: 'English',
  de: 'Deutsch',
  es: 'Español',
  fr: 'Français',
  'pt-BR': 'Português (Brasil)',
  ja: '日本語',
  ko: '한국어',
  'zh-CN': '简体中文',
}

export const interfaceMessages = {
  play: 'Replay',
  pause: 'Pause',
  resume: 'Resume',
  demo: 'Replay example',
  clipboard: 'Copied to clipboard',
  fallback: 'Text selected. Use your device’s copy command.',
  packages: '{n} packages',
  package: '1 package',
}

// Each catalog reports a fallback once even when many pages share a label.
export function translateFrom(entries, onMissing) {
  const reported = new Set()
  return source => {
    if (Object.hasOwn(entries, source)) return entries[source]
    if (!reported.has(source)) {
      reported.add(source)
      onMissing(source)
    }
    return source
  }
}
