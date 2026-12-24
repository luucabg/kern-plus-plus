/** Type-only Electron bridge declarations shared by the desktop shell and browser provider. */
import type { Branded } from '@deepseek-ai/dsh-brand'

/** Main-issued identity of one guest reservation. */
export type DesktopBrowserLeaseId = Branded<'DesktopBrowserLeaseId'>

/** A guest's approved, process-local storage partition. */
export interface DesktopBrowserReservation {
  readonly lease: DesktopBrowserLeaseId
  readonly partition: string
}

/** Main-approved request to open an HTTP(S) page from an existing guest. */
export interface DesktopBrowserOpenRequest {
  readonly lease: DesktopBrowserLeaseId
  readonly url: string
}

/** Storage selected by the human in the desktop browser toolbar. */
export type DesktopBrowserProfile = 'personal' | 'workspace' | 'temporary'

/** Bound to a single tab share. The agent cannot create or change the mode. */
export type BrowserAccessMode = 'observe' | 'review' | 'navigate'

/** A saved rule never stores page paths or a past approval for a particular action. */
export type BrowserSiteAccess = 'ask' | 'session' | 'allow' | 'block'

/** Desktop-only browsing defaults and exact origin exceptions. */
export interface BrowserPolicy {
  readonly access: BrowserSiteAccess
  readonly mode: BrowserAccessMode
  readonly sites: readonly { readonly origin: string; readonly access: BrowserSiteAccess }[]
}

/** The settings screen can repair invalid preferences. Nothing is shared until a valid policy is active. */
export interface BrowserPolicySnapshot {
  readonly policy: BrowserPolicy
  readonly unavailable: boolean
}

/** Only the trusted shell can present a tab, grant access, or answer one pending action. */
export type DesktopBrowserControl =
  | { kind: 'present'; origin: string; session: string; route: string }
  | { kind: 'hide' }
  | { kind: 'share'; origin: string; session: string; route: string; mode?: BrowserAccessMode; requestId?: string }
  | { kind: 'stop' }
  | { kind: 'resolve'; requestId: string; allow: boolean }

/** Coordinates are fractions of the guest viewport, never screen coordinates. */
export interface BrowserAgentBox {
  x: number
  y: number
  w: number
  h: number
}

/** Events reflect activity in the actual page. Never include a screenshot or a DOM snapshot here. */
export interface DesktopBrowserAgentState {
  phase: 'off' | 'ready' | 'review' | 'active'
  origin?: string
  mode?: BrowserAccessMode
  access?: BrowserSiteAccess
  requestId?: string
  paused?: boolean
  review?: { id: string; detail: string; box?: BrowserAgentBox }
  motion?: { id: string; action: string; box?: BrowserAgentBox; direction?: 'up' | 'down' }
  note?: string
}

/** Main asks the active chat to confirm a new destination before any website request. */
export interface BrowserSiteRequest {
  readonly session: string
  readonly route: string
  readonly origin: string
  readonly requestId: string
  readonly review?: 'ask' | 'session'
}

/** Closing a request also dismisses the prompt on timeout, cancellation or a permissions change. */
export type BrowserSiteEvent = BrowserSiteRequest | { readonly closed: true; readonly requestId: string }

/** Origin-scoped operations; no Electron objects or arbitrary IPC cross this interface. */
export interface DesktopBrowserBridge {
  onOpenSite?: (listener: (request: BrowserSiteEvent) => void) => () => void
  claimOpen?: (requestId: string, decision: 'ready' | 'approved' | 'declined') => Promise<boolean>
  permissions?: (next?: BrowserPolicy) => Promise<BrowserPolicySnapshot>
  control?(lease: DesktopBrowserLeaseId, decision: DesktopBrowserControl): Promise<boolean>
  onAgentState?(lease: DesktopBrowserLeaseId, listener: (state: DesktopBrowserAgentState) => void): () => void
  /** @param workspace - resolved storage account. @returns one approved guest reservation. */
  acquire(workspace: string, profile?: DesktopBrowserProfile, openRequest?: string): Promise<DesktopBrowserReservation>
  /** @param lease - the caller's reservation. @returns after its guest has been destroyed. */
  release(lease: DesktopBrowserLeaseId): Promise<void>
  /** @param lease - originating guest. @param listener - approved URL consumer. @returns unsubscribe callback. */
  onOpenRequested(lease: DesktopBrowserLeaseId, listener: (url: string) => void): () => void
}
