/** Fixed, self-contained script for a Chromium isolated world. No model-supplied code or selectors. */
import type { BrowserAgentBox } from '@deepseek-ai/dsh-client-ui-sidebar-browser/types'

export type PageCommand =
  | { action: 'inspect' | 'capture' }
  | { action: 'scroll'; direction: 'up' | 'down' }
  | { action: 'click'; target: string }
  | { action: 'fill'; target: string; text: string }

interface Request {
  origin: string
  token: string
  command: PageCommand
  step: 'review' | 'perform'
}

type InteractionWorld = typeof globalThis & { kernPendingControl?: WeakRef<HTMLElement> }

export type PageResult = Partial<BrowserAgentBox> & { text?: string; label?: string; link?: string; moved?: number; refused?: boolean; pending?: boolean }

/**
 * Runs in a separate JS realm, with no Node, preload or access to the primary renderer.
 * References hold only the current visible nodes. The next inspection invalidates every old id.
 */
export function operateDocument({ origin, token, command, step }: Request): PageResult {
  const refused = { refused: true }
  if (location.origin !== origin || document.visibilityState !== 'visible' || !document.body || !innerWidth || !innerHeight) return refused
  const exclude = 'input, textarea, select, [contenteditable], [hidden], [inert], [aria-hidden=true], [data-private], [data-sensitive], [data-secret], script, style, noscript, template, iframe, object, embed'
  const sensitive = /pass(?:word|code|key)|secret|token|one.?time|verif(?:y|ication)|credit|card|security.code|payment|cvc|cvv|pin\b|2fa|mfa|otp|api.?key|authenticat|sign.in|log.in/iu
  const redact = (value: string): string => value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu, ' ')
    .replace(/(?:https?:\/\/|www\.)[^\s]+/giu, '[link]')
    .replace(/[^\s@]+@[^\s@]+[.][^\s@]+/gu, '[email]')
    .replace(/\b(?:bearer\s+\S+|(?:sk-|gh[pousr]_|github_pat_)[a-z0-9._-]+|[a-z0-9/+_.=-]{28,})/giu, '[private]')
    .replace(/(?:password|secret|token|api.?key|cookie|authorization)\s*[:=]\s*.+/giu, '[private]')
    .replace(/(?:\d[ -]?){12,19}/gu, '[private]').replace(/\s+/gu, ' ').trim()
  const visible = (el: Element): boolean => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
  const rect = (r: DOMRect): BrowserAgentBox | undefined => {
    const l = Math.max(0, r.left), t = Math.max(0, r.top)
    const w = Math.min(innerWidth, r.right) - l, h = Math.min(innerHeight, r.bottom) - t
    if (w < 2 || h < 2) return
    return { x: (l + w / 2) / innerWidth, y: (t + h / 2) / innerHeight, w: w / innerWidth, h: h / innerHeight }
  }
  const front = (el: Element, box: BrowserAgentBox): boolean =>
    el.contains(document.elementFromPoint(box.x * innerWidth, box.y * innerHeight))
  if (command.action === 'capture') {
    // Refuse sensitive surfaces even with approval. Image captures require their own positive decision.
    const risky = document.querySelectorAll('iframe, object, embed, [contenteditable], [data-private], [data-sensitive], [data-secret], input, textarea, select')
    if (risky.length > 200) return refused
    for (const node of risky) {
      if (!node.getBoundingClientRect().width || !visible(node)) continue
      if (!(node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement)
        || node.type === 'password' || node.value && !['button', 'submit', 'checkbox', 'radio'].includes(node.type)
        || sensitive.test([node.name, node.id, node.autocomplete, node.placeholder].join(' '))) return refused
    }
    // A visible API token can be plain text (for example in a code sample).
    // Only scan text that could be in this frame, without retaining its contents.
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    for (let i = 0; i < 4000; i++) {
      const node = walker.nextNode()
      if (!node) return { text: 'Capture available' }
      const parent = node.parentElement
      if (!parent || parent.closest('script, style, noscript, template') || !visible(parent)) continue
      range.selectNodeContents(node)
      if (!rect(range.getBoundingClientRect())) continue
      const value = node.nodeValue ?? ''
      if (value.length > 10_000 || redact(value).includes('[private]')) return refused
    }
    return refused
  }
  // Many editors and SPAs keep the document fixed and scroll a nested pane. Prefer the
  // pane under the middle of the visible content, never a form field or private surface.
  const readingPane = (): Element => {
    const page = document.scrollingElement ?? document.documentElement
    let node = document.elementFromPoint(innerWidth / 2, innerHeight / 2)
    for (let depth = 0; node && node !== page && depth < 40; depth++, node = node.parentElement) {
      if (node.clientHeight < 100 || node.scrollHeight <= node.clientHeight + 2
        || node.clientWidth < innerWidth * .35 || node.closest(exclude)) continue
      if (/^(?:auto|scroll|overlay)$/u.test(getComputedStyle(node).overflowY)) return node
    }
    return page
  }
  if (command.action === 'scroll') {
    const pane = readingPane()
    const before = pane.scrollTop
    const distance = Math.min(innerHeight, pane.clientHeight)
    pane.scrollBy({ top: Math.round(distance * (command.direction === 'down' ? .78 : -.78)), behavior: 'instant' })
    const moved = Math.round(pane.scrollTop - before)
    return { moved, text: !moved ? 'No further movement.' : 'Scrolled ' + command.direction + ' by ' + Math.abs(moved) + ' pixels.' }
  }

  type Ref = { element: HTMLElement; name: string; signature: string; box: BrowserAgentBox; field: boolean }
  const world = globalThis as InteractionWorld & { kernElements?: Map<string, Ref> }
  const describe = (element: HTMLElement): Ref | undefined => {
    const field = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
    const privateControl = '[data-private], [data-sensitive], [data-secret], input[type="password"], [autocomplete="one-time-code"]'
    if (element.closest(privateControl) || element.querySelector(privateControl)
      || element.closest('form')?.querySelector(privateControl)
      || field && element.labels?.[0]?.querySelector(privateControl)) return
    if (field && (!['text', 'search', 'textarea'].includes(element.type) || element.readOnly || element.value || element.maxLength === 0
      || sensitive.test([element.id, element.name, element.autocomplete, element.placeholder, element.title, element.labels?.[0]?.innerText].join(' ')))) return
    if ((!field && element.closest(exclude)) || element.parentElement?.closest(exclude)
      || element.matches(':disabled, [aria-disabled=true]') || !visible(element)) return
    const box = rect(element.getBoundingClientRect())
    if (!box || !front(element, box)) return
    const name = redact((element.getAttribute('aria-label') || (field ? element.labels?.[0]?.innerText || element.placeholder
      : element.innerText) || element.title || '').slice(0, 360)).slice(0, 115)
    if (!name || sensitive.test(name) || name.includes('[private]')) return
    if (element instanceof HTMLAnchorElement && (!/^https?:$/u.test(element.protocol) || element.hasAttribute('download')
      || element.username || element.password)) return
    const signature = JSON.stringify([element instanceof HTMLAnchorElement ? element.href : element.getAttribute('href'), element.getAttribute('type'), element.getAttribute('formaction'),
      element.closest('form')?.action, element.getAttribute('name'), element.id, element.getAttribute('role'),
      element.getAttribute('target'), element.getAttribute('ping'), element.getAttribute('rel'), element.getAttribute('formtarget')])
    return { element, name, signature, box, field }
  }
  if (command.action === 'inspect') {
    const refs = new Map<string, Ref>()
    world.kernElements = refs
    const controls: string[] = []
    const all = document.querySelectorAll<HTMLElement>('button, a[href], [role=button], [role=link], input, textarea')
    for (let i = 0; i < Math.min(all.length, 1000) && refs.size < 45; i++) {
      const el = all[i]!
      if (!(el instanceof HTMLElement)) continue
      const ref = describe(el)
      if (!ref) continue
      const id = token + '-' + String(refs.size + 1)
      refs.set(id, ref)
      const kind = ref.field ? 'empty field' : el instanceof HTMLAnchorElement ? 'link' : 'button'
      controls.push(id + ' ' + kind + ' ' + JSON.stringify(ref.name))
    }
    // Read visible text nodes rather than the DOM, attributes, input values, cookies or links.
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    let content = ''
    for (let i = 0; i < 4000 && content.length < 5200; i++) {
      const node = walker.nextNode()
      if (node === null) break
      const parent = node.parentElement
      const value = node.nodeValue?.slice(0, 640).trim()
      if (!value || !parent || parent.closest(exclude) || !visible(parent)) continue
      range.selectNodeContents(node)
      const box = rect(range.getBoundingClientRect())
      if (!box || !front(parent, box)) continue
      const line = redact(value)
      // “Verify” is also a common verb in documentation. Keep challenge text, codes,
      // interactive labels and authentication controls under the stricter rule.
      const prose = /\bverify\b/iu.test(line) && !parent.closest('form, button, label, a, dialog, [role], [aria-live]')
        && !/[\d@\[\]:=]|[A-Z]{4}/u.test(line) && line.split(/\s+/u, 3).length === 3
        && !/\b(?:code|identity|account|email|address|phone|device|access|login|payment|link|session|challenge|credential|private|passphrase|recovery|wallet)\b/iu.test(line)
      const checked = prose ? line.replace(/\bverify\b/giu, '') : line
      if (line && !sensitive.test(checked)) content += line + '\n'
    }
    const pane = readingPane()
    return { text: JSON.stringify({ visibleText: content.trim(), controls,
      moreAbove: pane.scrollTop > 2, moreBelow: pane.scrollTop + pane.clientHeight < pane.scrollHeight - 2 }) }
  }
  if (command.action !== 'click' && command.action !== 'fill') return refused
  const prev = world.kernElements?.get(command.target)
  if (!prev?.element.isConnected) return refused
  const ref = describe(prev.element)
  if (!ref || ref.name !== prev.name || ref.signature !== prev.signature || ref.field !== (command.action === 'fill')
    || Math.abs(ref.box.x - prev.box.x) * innerWidth > 5 || Math.abs(ref.box.y - prev.box.y) * innerHeight > 5) return refused
  if (command.action === 'fill') {
    const field = ref.element
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)
      || (field instanceof HTMLInputElement && command.text.includes('\n'))
      || (field.maxLength >= 0 && command.text.length > field.maxLength)) return refused
  }
  if (step === 'review') {
    const el = ref.element
    const link = el instanceof HTMLAnchorElement && !el.closest('form') && !document.querySelector('base[target]')
      && (!el.target || el.target === '_self') && !el.hasAttribute('ping') && !el.hasAttribute('onclick')
      && !el.hasAttribute('role') && !el.hasAttribute('attributionsrc') && !el.hasAttribute('rel')
      && el.href.length < 1024 ? el.href : undefined
    return { label: ref.name, ...ref.box, ...(link ? { link } : {}) }
  }
  delete world.kernElements
  if (command.action === 'fill') {
    const field = ref.element
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return refused
    const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    const set = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
    if (!set) return refused
    set.call(field, command.text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
    field.dispatchEvent(new Event('change', { bubbles: true }))
    const text = field.isConnected && field.value === command.text ? 'Text entered.' : 'Input dispatched. The field changed. Inspect before continuing.'
    return { text, ...ref.box }
  }
  ref.element.click()
  // Keep the DOM reference in this isolated world. The owner sees the click immediately.
  if (ref.element.isConnected && ref.element.closest(':disabled, [aria-disabled=true], [aria-busy=true]')) {
    world.kernPendingControl = new WeakRef(ref.element)
    return { text: 'Click dispatched.', pending: true, ...ref.box }
  }
  return { text: 'Click dispatched.', ...ref.box }
}

/**
 * Isolated-world follow-up. Wait for the clicked control to settle without another input.
 * @returns False if the page still advertises work at the deadline.
 */
export function waitForControl(): boolean | Promise<boolean> {
  const world = globalThis as InteractionWorld
  const target = world.kernPendingControl?.deref()
  delete world.kernPendingControl
  const busy = (): boolean => !!target?.isConnected && !!target.closest(':disabled, [aria-disabled=true], [aria-busy=true]')
  if (!busy()) return true
  return new Promise(resolve => {
    const finish = (settled: boolean): void => {
      clearTimeout(timer)
      observer.disconnect()
      resolve(settled)
    }
    const observer = new MutationObserver(() => { if (!busy()) finish(true) })
    const timer = setTimeout(() => { finish(!busy()) }, 2000)
    observer.observe(document.documentElement, {
      subtree: true, childList: true, attributes: true, attributeFilter: ['aria-busy', 'aria-disabled', 'disabled'],
    })
  })
}
