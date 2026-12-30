export type ViewMode = 'simple' | 'advanced'

export const VIEW_MODE_KEY = 'contextlab.mode'

function parse(value: string | null | undefined): ViewMode | null {
  return value === 'simple' || value === 'advanced' ? value : null
}

/** ?mode= wins over the saved choice. The default is Simple. */
export function readViewMode(): ViewMode {
  const fromUrl = parse(new URLSearchParams(window.location.search).get('mode'))
  if (fromUrl) return fromUrl
  try {
    return parse(window.localStorage.getItem(VIEW_MODE_KEY)) ?? 'simple'
  } catch {
    return 'simple'
  }
}

export function saveViewMode(mode: ViewMode) {
  try {
    window.localStorage.setItem(VIEW_MODE_KEY, mode)
  } catch {
    // Storage can be blocked. The choice still applies for this visit.
  }
  // Keep an explicit ?mode= in step so a reload does not undo the switch.
  const url = new URL(window.location.href)
  if (url.searchParams.has('mode')) {
    url.searchParams.set('mode', mode)
    window.history.replaceState(window.history.state, '', url)
  }
}
