/** Manual input only. Page links, restores and agent navigation never fall back to a search. */
import { MAX_BROWSER_URL_LENGTH, parseBrowserAddress, type BrowserAddressResult } from './url.ts'

/** Fixed destinations available to an address-bar submission. */
export type SearchEngine = 'Google' | 'DuckDuckGo'

const engines: Record<SearchEngine, string> = {
  Google: 'https://www.google.com/search?q=',
  DuckDuckGo: 'https://duckduckgo.com/?q=',
}

const loopback = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])(?=[:/?#]|$)/iu
const scheme = /^[a-z][a-z\d+.-]*:/iu
const operators = /^(?:site|filetype|intitle|inurl|before|after):/iu
const localPath = /\\|(?:^|\s)(?:[a-z]:\/|\.{1,2}\/|~?\/\S|\.env(?:\.|\s|$))/iu
const keyPattern = /(?:^|[\s?&#])(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|bearer\s)|[a-z\d_-]{25,}/iu
const assignment = /(?:api[_-]?key|token|password|secret|authorization)\s*[:=]/iu

/**
 * Distinguish an address from a search while keeping the same final navigation policy.
 * @param value - draft explicitly submitted through the address bar.
 * @param engine - destination for search terms only.
 * @param applicationOrigin - origin the embedded browser must not navigate to.
 * @returns a normalized HTTP(S) destination or the reason for refusing navigation.
 */
export function parseAddressBar(value: string, engine: SearchEngine, applicationOrigin: string): BrowserAddressResult {
  const input = value.trim()
  const navigate = (address: string): BrowserAddressResult => parseBrowserAddress(address, applicationOrigin)
  if (!input || input.length > MAX_BROWSER_URL_LENGTH) return navigate(input)
  if (/^https?:\/\//iu.test(input)) return navigate(input)
  const dotNet = /^\.net(?:\s|$)/iu.test(input)
  if (localPath.test(input) || (!dotNet && /^[/.~\\]/u.test(input))) return { ok: false, reason: 'invalid' }
  if (keyPattern.test(input) || assignment.test(input)) return { ok: false, reason: 'credentials' }
  if (loopback.test(input)) return navigate('http://' + input)

  // A malformed URL must still fail as a URL. Never retry a rejected navigation as a query.
  const explicitSearch = dotNet || operators.test(input) || /^[a-z_]\w*::\w/iu.test(input)
  if (!explicitSearch) {
    if (scheme.test(input) || /^\[/u.test(input)) return navigate(input)
    const host = input.split(/[/?#]/u, 1)[0] ?? ''
    if (!/\s/u.test(host) && (host.includes('.') || input[host.length] === '/' || /:\d+$/u.test(host))) {
      return navigate(input)
    }
  }
  if (input.includes('@')) return { ok: false, reason: 'credentials' }
  if (!input.isWellFormed()) return { ok: false, reason: 'invalid' }
  return navigate(engines[engine] + encodeURIComponent(input))
}
