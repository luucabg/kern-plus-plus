/** The desktop owner chooses a policy. Application consent is always checked separately. */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { CuaActionMode } from './access-types.ts'
import type { CuaApplicationGrant } from './application-types.ts'
import { NativeError } from './native-client.ts'
import type { CuaOperation } from './types.ts'

const scrollActions = new Set([
  'Scroll.ScrollVertical', 'Scroll.ScrollHorizontal', 'Scroll.Scroll', 'Scroll.SetScrollPercent', 'ScrollItem.ScrollIntoView',
])

/**
 * Recognize Windows UI Automation scrolling that does not inject system input.
 * @param method - native request method.
 * @param params - arguments supplied to the method.
 * @param platform - native provider platform.
 * @returns whether the action scrolls a control without moving the system cursor.
 */
export function isAccessibilityScroll(method: CuaOperation['method'], params: CuaOperation['params'], platform?: string): boolean {
  return platform === 'windows' && method === 'performAction' && 'action' in params && scrollActions.has(params.action)
}

/**
 * Extract short display hints without retaining the tree or field values.
 * @param observation - latest Windows accessibility snapshot for an approved app.
 * @returns a label lookup restricted to controls from that window and snapshot.
 */
export function approvalTargets(observation: {
  appHandle: string
  windowId: string | null
  snapshotId: string
  tree: string
}): (request: CuaOperation) => string | undefined {
  const { appHandle, windowId, snapshotId, tree } = observation
  const hints = new Map<string, string>()
  for (const line of tree.slice(0, 60_000).split('\n', 500)) {
    const node = /^\s*- \[([\d/]{1,40})\] (Button|Edit|CheckBox|RadioButton|MenuItem|ComboBox|Slider|ListItem|TabItem)\b(.*)$/u.exec(line)
    if (!node) continue
    const [, id, role, attributes = ''] = node
    if (id === undefined || role === undefined) continue
    const name = role === 'Button' && /^[^"]* "([\p{L}\p{M}\p{N} .…'&+_-]{1,48})"/u.exec(attributes)?.[1]?.trim()
    hints.set(id, name ? 'Button “' + name + '”' : role === 'Edit' ? 'Text field' : role)
  }
  return ({ params }: CuaOperation) => 'elementId' in params && 'snapshotId' in params
    && params.snapshotId === snapshotId && params.appHandle === appHandle && (params.windowId ?? null) === windowId
    ? hints.get(params.elementId) : undefined
}

/**
 * Decide whether to request additional approval within an application grant.
 * @param request - next native operation.
 * @param mode - desktop owner's action policy.
 * @param held - whether an input is currently held and may need release.
 * @param platform - native provider platform.
 * @returns the action decision before dispatch.
 */
export function actionRule(request: CuaOperation, mode: CuaActionMode, held = false, platform?: string): 'allow' | 'deny' | 'ask' {
  const { method, params } = request
  if (method === 'listWindows' || method === 'listActions' || method === 'getState') return 'allow'
  // Releasing held input must not wait for a human.
  if (held && (method === 'toggleMouse' || method === 'sendKeyEvent') && params.direction === 'up') return 'allow'
  if (mode === 'routine' && !held) {
    if (isAccessibilityScroll(method, params, platform)) return 'allow'
    if (method === 'mouseMove' && !('useSystemInput' in params && params.useSystemInput)) return 'allow'
  }
  return mode === 'observe' ? 'deny' : 'ask'
}

const questions: Partial<Record<CuaOperation['method'], string>> = {
  launchApp: 'Launch this application?', activate: 'Bring this application to the front?',
  show: 'Show this window?', click: 'Allow a click?', toggleMouse: 'Change the mouse button state?',
  drag: 'Allow a drag?', invoke: 'Activate a control?', performAction: 'Run a control action?',
  setValue: 'Change a control value?', selectText: 'Change the text selection?',
  typeText: 'Type into this application?', paste: 'Paste into this application?',
  pressKey: 'Send a keyboard shortcut?', sendKeyEvent: 'Change a key state?',
  screenshot: 'Share a window screenshot?', mouseMove: 'Move the pointer?', scroll: 'Scroll this window?',
}

// Keep clipboard contents, field values and arbitrary tool arguments out of the question history.
function description({ method, params }: CuaOperation, target?: string): string {
  const parts: string[] = []
  if ('windowId' in params && params.windowId && /^(?:0x)?[0-9a-f]{1,20}$/iu.test(params.windowId)) parts.push('Window ' + params.windowId)
  if ('elementId' in params && /^[\d/]{1,40}$/u.test(params.elementId)) parts.push(target ?? 'Control ' + params.elementId)
  if ('x' in params && 'y' in params) {
    const unit = 'normalized' in params && params.normalized ? 'of 1000' : 'px'
    const prefix = 'moveBy' in params ? 'Move by ' : 'At '
    parts.push(prefix + String(params.x) + ', ' + String(params.y) + ' ' + unit)
  }
  if ('mouseButton' in params && params.mouseButton) parts.push(params.mouseButton + ' button')
  if ('clickCount' in params && params.clickCount === 2) parts.push('Double click')
  if ('modifiers' in params && params.modifiers?.length && params.modifiers.every(k => /^(?:ctrl|control|alt|option|shift|win|meta|cmd|command|fn)$/iu.test(k))) {
    parts.push(params.modifiers.slice(0, 6).join(' + '))
  }
  if ('key' in params && /^[a-z0-9]{1,14}$/iu.test(params.key)) parts.push('Key ' + params.key)
  if ('direction' in params) parts.push('Key or button ' + params.direction)
  if ('text' in params) parts.push(String(params.text.length) + ' characters')
  if ('value' in params && typeof params.value === 'string') parts.push(String(params.value.length) + ' characters')
  if ('action' in params && /^[a-zA-Z.]{1,40}$/u.test(params.action)) parts.push(params.action)
  if ('useSystemInput' in params && params.useSystemInput) parts.push('System input')
  if (method === 'scroll') parts.push('Uses the system pointer and wheel on Windows')
  if (method === 'paste') parts.push('Uses the system clipboard')
  if (method === 'screenshot') parts.push('The selected model can see the image. A copy is saved in this conversation.')
  else parts.push('Check the target before allowing this action.')
  return parts.join(' · ')
}

/**
 * Request a single decision in the owning conversation and reject on denial or interruption.
 * @param ctx - host providing the user question channel.
 * @param agent - owner of the current turn.
 * @param application - current application grant, required for review.
 * @param request - exact operation awaiting consent.
 * @param signal - cancellation for the pending action.
 * @param timeoutMs - maximum wait for this question in milliseconds.
 * @param target - optional display hint from the current snapshot.
 */
export async function confirmAction(ctx: Context, agent: Agent, application: CuaApplicationGrant | undefined,
  request: CuaOperation, signal: AbortSignal, timeoutMs?: number, target?: string): Promise<void> {
  signal.throwIfAborted()
  const channel = ctx.get('userQuestions')
  if (!channel || !application || agent.session.header.origin === 'subagent') {
    throw new NativeError('ACTION_APPROVAL_UNAVAILABLE', 'A desktop owner must approve this action in the main conversation. No action was sent.')
  }
  const id = 'cua-action'
  const approve = 'Allow once'
  const reject = 'Deny'
  const subject = { name: application.name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu, ' ').slice(0, 120) }
  const result = await channel.ask({ agent, signal, ...(timeoutMs === undefined ? {} : { timeoutMs }),
    questions: [{ id, question: questions[request.method] ?? 'Allow this application action?', detail: description(request, target),
      options: [{ label: approve }, { label: reject }], intent: { kind: 'approval', approve, reject, subject } }] })
    .catch(() => undefined)
  signal.throwIfAborted()
  const answer = result?.answers[0]
  if (result?.answers.length !== 1 || answer?.id !== id || answer.custom?.trim()
    || answer.selected.length !== 1 || answer.selected[0] !== approve) {
    throw new NativeError('ACTION_DENIED', 'This action was not approved. No input or screenshot was sent. Do not retry without permission.')
  }
}
