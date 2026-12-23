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

export type PageResult = Partial<BrowserAgentBox> & { text?: string; label?: string; refused?: boolean }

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
  if (command.action === 'scroll') {
    const before = scrollY
    window.scrollBy({ top: Math.round(innerHeight * (command.direction === 'down' ? .78 : -.78)), behavior: 'instant' })
    return { text: scrollY === before ? 'No further movement.' : 'Scrolled ' + command.direction + '. Inspect the new viewport.' }
  }

  type Ref = { element: HTMLElement; name: string; signature: string; box: BrowserAgentBox; field: boolean }
  const world = globalThis as typeof globalThis & { kernElements?: Map<string, Ref> }
  const describe = (element: HTMLElement): Ref | undefined => {
    const field = element instanceof HTMLInputElement
    const privateControl = '[data-private], [data-sensitive], [data-secret], input[type="password"], [autocomplete="one-time-code"]'
    if (element.closest(privateControl) || element.querySelector(privateControl)
      || element.closest('form')?.querySelector(privateControl)
      || field && element.labels?.[0]?.querySelector(privateControl)) return
    if (field && (!['text', 'search'].includes(element.type) || element.readOnly || element.value
      || sensitive.test([element.id, element.name, element.autocomplete, element.placeholder, element.labels?.[0]?.innerText].join(' ')))) return
    if ((!field && element.closest(exclude)) || element.parentElement?.closest(exclude)
      || element.matches(':disabled, [aria-disabled=true]') || !visible(element)) return
    const box = rect(element.getBoundingClientRect())
    if (!box || !front(element, box)) return
    const name = redact((element.getAttribute('aria-label') || (field ? element.labels?.[0]?.innerText || element.placeholder
      : element.innerText) || element.title || '').slice(0, 360)).slice(0, 115)
    if (!name || sensitive.test(name) || name.includes('[private]')) return
    if (element instanceof HTMLAnchorElement && (!/^https?:$/u.test(element.protocol) || element.download
      || element.username || element.password)) return
    const signature = JSON.stringify([element instanceof HTMLAnchorElement ? element.href : element.getAttribute('href'), element.getAttribute('type'), element.getAttribute('formaction'),
      element.closest('form')?.action, element.getAttribute('name'), element.id, element.getAttribute('role')])
    return { element, name, signature, box, field }
  }
  if (command.action === 'inspect') {
    const refs = new Map<string, Ref>()
    world.kernElements = refs
    const controls: string[] = []
    const all = document.querySelectorAll<HTMLElement>('button, a[href], [role=button], [role=link], input')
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
      if (line && !sensitive.test(line)) content += line + '\n'
    }
    return { text: JSON.stringify({ visibleText: content.trim(), controls, moreBelow: scrollY + innerHeight < document.documentElement.scrollHeight - 2 }) }
  }
  if (command.action !== 'click' && command.action !== 'fill') return refused
  const prev = world.kernElements?.get(command.target)
  if (!prev?.element.isConnected) return refused
  const ref = describe(prev.element)
  if (!ref || ref.name !== prev.name || ref.signature !== prev.signature || ref.field !== (command.action === 'fill')
    || Math.abs(ref.box.x - prev.box.x) * innerWidth > 5 || Math.abs(ref.box.y - prev.box.y) * innerHeight > 5) return refused
  if (step === 'review') return { label: ref.name, ...ref.box }
  delete world.kernElements
  if (command.action === 'fill' && ref.element instanceof HTMLInputElement) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(ref.element, command.text)
    ref.element.dispatchEvent(new Event('input', { bubbles: true }))
    ref.element.dispatchEvent(new Event('change', { bubbles: true }))
    return { text: 'Entered text. Inspect to check the result.', ...ref.box }
  }
  ref.element.click()
  return { text: 'Click dispatched. Inspect to verify the result.', ...ref.box }
}
