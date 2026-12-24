import type { BrowserAccessMode, BrowserSiteAccess } from '../../types.ts'

/** Kern++ desktop browser permissions. Keep permission names consistent in Settings, the tab and the access prompt. */
export const permissionsEn = {
  openSite: 'Open this site?',
  openOnce: 'Open once',
  openForChat: 'Open for this chat',
  openAccess: 'can open this home page in a Personal tab and read visible content, including signed-in pages.',
  chatAccess: 'Remember this site for this chat and model until you quit Kern++.',
  onceAccess: 'Access ends when you hide this tab or leave the site.',
  browserNoun: 'browser',
  controlInSettings: 'Manage agent access in Settings → Browser.',
  macShortcut: '⌘ L',
  shortcut: 'Ctrl L',
  cancel: 'Cancel',
  decline: 'Decline',
  browser: 'Browser',
  settingsIntro: 'Control what the current model can do in the visible tab. Press',
  escape: 'Esc',
  stopHint: 'to stop sharing.',
  saveFailure: 'Couldn’t save this change. Check the site and try again.',
  loadFailure: 'Couldn’t load browser permissions.',
  retry: 'Retry',
  damaged: 'Saved permissions are unreadable. Access is blocked. Saving a new policy replaces the damaged settings.',
  permissions: 'Agent permissions',
  siteAccess: 'Site access',
  defaultAccess: 'Default site access',
  confirmAccess: 'Confirm automatic access',
  allowDefault: 'Allow all sites by default?',
  defaultWarning: 'Any chat can send visible Personal tab content to its selected provider, including signed-in pages. Exceptions still apply.',
  allow: 'Allow by default',
  routine: 'Routine actions',
  exceptions: 'Site exceptions',
  match: 'Match the exact site and port. With Read links, an Always allow exception lets the agent open the home page without asking.',
  website: 'Website',
  sample: 'https://docs.example.com',
  newAccess: 'New site access',
  add: 'Add',
  remove: 'Remove',
  accessFor: (origin: string) => 'Access for ' + origin,
  removeRule: (origin: string) => 'Remove rule for ' + origin,
  example: 'Enter an HTTPS origin or a local server address without a path.',
  duplicate: 'This site already has a rule below.',
  limit: 'Remove an exception before adding another.',
  profile: 'Automatic access applies to Personal tabs. Project tabs ask at least once per chat. Temporary tabs always ask.',
  restricted: 'Sign-in and payment pages stay restricted.',
  stopTitle: 'Stop sharing (Esc)',
  stop: 'Stop sharing',
  blockedTitle: 'Blocked in Settings → Browser',
  shareTitle: 'Share this tab with the current model',
  unavailableTitle: 'Select an available model to share a tab',
  shareWithAgent: 'Share with agent',
  shareTab: 'Share tab',
  share: 'Share',
  request: 'Allow access to',
  readTab: 'can read this visible tab. Results stay in the chat.',
  endSharing: 'Press Esc to stop sharing.',
  browserAccess: 'Browser access',
  stopShortcut: 'Esc to stop',
  shareThis: 'Share this tab',
  review: 'Review browser action',
  allowOnce: 'Allow once',
  unavailable: 'Sharing unavailable. Use HTTPS or a local app outside sign-in and payment pages.',
  expired: 'This request has expired.',
  blocked: 'Blocked in Settings',
  paused: 'Sharing paused',
  waiting: 'Waiting for you',
  automatic: 'Allowed on request',
  shared: 'Tab shared',
} as const

/** Site access choices for defaults and individual origins. */
export const levels = {
  session: 'Ask once per chat', ask: 'Ask every time', allow: 'Always allow', block: 'Block',
} satisfies Record<BrowserSiteAccess, string>

/** How each access choice affects the active conversation. */
export const summaries = {
  session: 'Remember each site for this chat, model and profile until you quit Kern++.',
  ask: 'Ask again when a tab is hidden or you leave the site.',
  allow: 'Models can read visible Personal tabs. Opening a new site still asks once per chat.',
  block: 'Keep sites private unless you add an exception below.',
} satisfies Record<BrowserSiteAccess, string>

/** Routine access options shared with the one-time consent dialog. */
export const actions = {
  navigate: 'Read links', review: 'Ask before clicks', observe: 'Observe only',
} satisfies Record<BrowserAccessMode, string>

/** Scope and remaining approval requirements for each action mode. */
export const activity = {
  navigate: 'Visit approved sites and read same-site articles and docs. Ask before other clicks, typing or screenshots.',
  review: 'Read and scroll freely. Ask before each click, text entry or screenshot.',
  observe: 'Read and scroll only. Block all clicks, typing and screenshots.',
} satisfies Record<BrowserAccessMode, string>

/** Activity labels refer to completed operations. */
export const labels: Record<string, string> = {
  navigate: 'Opened document',
  inspect: 'Page inspected', scroll: 'Scrolled', capture: 'Screenshot shared', fill: 'Text entered', click: 'Clicked',
}

/** Progress text while the desktop checks or dispatches an action. */
export const activeLabels: Record<string, string> = {
  navigate: 'Opening document', observe: 'Checking result',
  inspect: 'Reading page', scroll: 'Scrolling', capture: 'Checking page', fill: 'Checking field', click: 'Checking control',
}

/** Profile-specific storage shown before navigation. */
export const profiles = {
  personal: 'Sites can keep you signed in across projects and restarts.',
  workspace: 'Site data stays in this project, separate from your personal profile.',
  temporary: 'Site data stays in memory for this tab. The page won’t be restored.',
} as const
