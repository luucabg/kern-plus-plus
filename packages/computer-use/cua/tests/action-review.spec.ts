/** Desktop action policy and root-only approval checks. */
import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import type { SessionId } from '@deepseek-ai/dsh-session'
import UserQuestions, { type AskUserQuestionAnswer } from '@deepseek-ai/dsh-user-questions'
import { expect, it, onTestFinished, vi } from 'vitest'
import { actionRule, approvalTargets, confirmAction } from '../src/action-review.ts'
import type { CuaApplicationGrant } from '../src/application-types.ts'
import type { CuaOperation } from '../src/types.ts'

const action = (method: CuaOperation['method'], params: object = {}) => ({ method, params }) as CuaOperation
const editor = { id: 'editor', name: 'Test Editor' } as CuaApplicationGrant

it('permits semantic reads after application approval and scopes routine actions to window-directed navigation', () => {
  for (const mode of ['observe', 'review', 'routine'] as const) {
    for (const read of ['getState', 'listActions', 'listWindows'] as const) {
      expect(actionRule(action(read), mode)).toBe('allow')
    }
    for (const move of ['mouseMove'] as const) {
      expect(actionRule(action(move), mode)).toBe(mode === 'routine' ? 'allow' : mode === 'review' ? 'ask' : 'deny')
      expect(actionRule(action(move, { useSystemInput: true }), mode)).not.toBe('allow')
      expect(actionRule(action(move), mode, true)).not.toBe('allow')
    }
    for (const method of ['scroll', 'click', 'launchApp', 'activate', 'show', 'drag', 'setValue', 'pressKey', 'invoke', 'toggleMouse',
      'sendKeyEvent', 'typeText', 'paste', 'selectText', 'screenshot', 'performAction'] as const) {
      expect(actionRule(action(method), mode), method).toBe(mode === 'observe' ? 'deny' : 'ask')
    }
    expect(actionRule(action('toggleMouse', { direction: 'up' }), mode, true)).toBe('allow')
    expect(actionRule(action('sendKeyEvent', { direction: 'up' }), mode, true)).toBe('allow')
    expect(actionRule(action('sendKeyEvent', { direction: 'up' }), mode)).not.toBe('allow')
  }
})

it('only skips review for explicit Windows accessibility scroll actions in Navigation', () => {
  for (const name of ['Scroll.ScrollVertical', 'Scroll.ScrollHorizontal', 'Scroll.Scroll', 'Scroll.SetScrollPercent', 'ScrollItem.ScrollIntoView']) {
    const scroll = action('performAction', { action: name })
    expect(actionRule(scroll, 'routine', false, 'windows')).toBe('allow')
    expect(actionRule(scroll, 'routine', true, 'windows')).toBe('ask')
    expect(actionRule(scroll, 'routine', false, 'macos')).toBe('ask')
    expect(actionRule(scroll, 'observe', false, 'windows')).toBe('deny')
    expect(actionRule(scroll, 'review', false, 'windows')).toBe('ask')
  }
  for (const name of ['Window.Close', 'Scroll.ScrollVertical ', 'Scroll.Scroll.Press', 'Value.SetValue', 'Invoke.Invoke']) {
    expect(actionRule(action('performAction', { action: name }), 'routine', false, 'windows')).toBe('ask')
  }
})

it('only describes a control from the same observation and omits field contents and unsafe names', () => {
  const identity = { appHandle: 'app', windowId: '4', snapshotId: 'snapshot' }
  const lookup = approvalTargets({ ...identity, tree: [
    '  - [42/765] Button focused "Record click" automationId="submit"',
    '  - [42/100] Edit valueWritable=true "secret" = "value"',
    '  - [42/111] Button "Overwrite\u202eSettings"',
    '  - [42/123] Button automationId="private"',
  ].join('\n') })
  const label = (elementId: string, extra = {}) => lookup(action('click', { ...identity, elementId, ...extra }))
  expect(label('42/765')).toBe('Button “Record click”')
  expect(label('42/100')).toBe('Text field')
  expect(label('42/111')).toBe('Button')
  expect(label('42/123')).toBe('Button')
  for (const key of Object.keys(identity)) expect(label('42/765', { [key]: 'other' })).toBeUndefined()
})

it('rejects delegated or unanswered requests before native input', async () => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  const agent = { session: { header: { origin: 'subagent' } } } as never
  const signal = new AbortController().signal
  await expect(confirmAction(ctx, agent, editor, action('click'), signal)).rejects.toMatchObject({ code: 'ACTION_APPROVAL_UNAVAILABLE' })
  await expect(confirmAction(ctx, { session: { header: {} } } as never, editor, action('screenshot'), signal))
    .rejects.toMatchObject({ code: 'ACTION_APPROVAL_UNAVAILABLE' })
})

it('asks for one action at a time without leaking text, persisting the choice or accepting a custom approval', async () => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
  await mountAgentLoopTestHarness(ctx)
  await ctx.plugin(UserQuestions)
  const { agent } = await ctx.agents.create({ sessionId: brandString<SessionId>('cua-action-check') })
  const answer = vi.fn<() => Promise<AskUserQuestionAnswer>>()
    .mockResolvedValueOnce({ answers: [{ id: 'cua-action', selected: ['Allow once'] }] })
    .mockResolvedValueOnce({ answers: [{ id: 'cua-action', selected: ['Deny'] }] })
    .mockResolvedValueOnce({ answers: [{ id: 'cua-action', selected: [], custom: 'Allow once' }] })
  let last: unknown
  ctx.on('user-questions/request', request => {
    last = request.questions
    return answer()
  })
  const ask = () => confirmAction(ctx, agent, editor, action('paste', { text: 'private value', windowId: '37' }), new AbortController().signal)
  await expect(ask()).resolves.toBeUndefined()
  await expect(ask()).rejects.toMatchObject({ code: 'ACTION_DENIED' })
  await expect(ask()).rejects.toThrow()
  expect(answer).toHaveBeenCalledTimes(3)
  expect(last).toEqual([expect.objectContaining({
    question: expect.stringMatching(/paste/iu),
    detail: expect.not.stringContaining('private value'),
    intent: expect.objectContaining({ kind: 'approval', approve: 'Allow once', subject: { name: editor.name } }),
  })])
})
