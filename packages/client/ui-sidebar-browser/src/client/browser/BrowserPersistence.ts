/** Existing browser-local navigation records, independent from live frame state. */
import type { BrowserAddressFailure, BrowserTarget } from './url.ts'

/** One retained address. */
export type BrowserHistoryEntry = BrowserTarget

/** Observability recorded for a controlled navigation. */
export type BrowserNavigationStatus =
  | { readonly status: 'empty' }
  | { readonly status: 'loading'; readonly revision: number }
  | { readonly status: 'known'; readonly revision: number }
  | { readonly status: 'unknown'; readonly revision: number }

/** Address refusal carried by existing browser-local records. */
export type BrowserFailure = { readonly kind: 'address'; readonly reason: BrowserAddressFailure }

/** Serializable record; providers retain the history they can restore. */
export interface BrowserTabState {
  readonly profile?: 'personal' | 'workspace'
  readonly entries: readonly BrowserHistoryEntry[]
  readonly index: number
  readonly request: { readonly revision: number; readonly target: BrowserTarget } | undefined
  readonly navigation: BrowserNavigationStatus
  readonly failure: BrowserFailure | undefined
}

/**
 * Read the selected address from a saved navigation record.
 * @param state - saved navigation.
 * @returns its last selected address, if any.
 */
export function currentBrowserTarget(state: BrowserTabState | undefined): BrowserTarget | undefined {
  return state === undefined || state.index < 0 ? undefined : state.entries[state.index]
}

/**
 * Strip query data, fragments and sensitive paths from saved pages and local suggestions.
 * @param target - original navigation target with a validated HTTP(S) URL.
 * @returns an address hint with the hostname in place of the page title.
 */
export function resumable(target: BrowserTarget): BrowserTarget {
  const url = new URL(target.url)
  url.search = ''
  url.hash = ''
  if (/%|(?:auth|login|invite|reset|token|callback|verify|magic|session|secret)|[a-z0-9_-]{32}/iu.test(url.pathname)) url.pathname = '/'
  return { kind: target.kind, url: url.href, title: url.hostname }
}

/**
 * Checkpoint an observed address without serializing native history.
 * @param target - current address.
 * @param revision - navigation generation.
 * @returns an address-only checkpoint.
 */
export function browserAddressCheckpoint(target: BrowserTarget, revision: number): BrowserTabState {
  return { entries: [target], index: 0, request: { target, revision },
    navigation: { status: 'known', revision }, failure: undefined }
}
