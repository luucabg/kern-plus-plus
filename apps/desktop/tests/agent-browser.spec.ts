/** The desktop owns every grant. These fixtures never open or operate a personal tab. */
import { randomUUID } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import type { WebContents } from 'electron'
import type { DesktopBrowserAgentState, DesktopBrowserLeaseId } from '@deepseek-ai/dsh-client-ui-sidebar-browser/types'
import { BrowserAgent } from '../src/browser-agent.ts'

function fixture() {
  const view = { url: 'https://work.example/items', busy: false }
  const lease = randomUUID() as DesktopBrowserLeaseId
  const states: DesktopBrowserAgentState[] = []
  const run = vi.fn(async (_id: number, scripts: { code: string }[]) => {
    const code = scripts[0]!.code
    if (code.endsWith('"step":"review"})')) return { label: 'Save', x: .2, y: .4, w: .1, h: .1 }
    return { text: 'Ready', x: .2, y: .4, w: .1, h: .1 }
  })
  const guest = { getURL: () => view.url, isDestroyed: () => false, isLoadingMainFrame: () => view.busy,
    executeJavaScriptInIsolatedWorld: run } as unknown as WebContents
  const owner = { isDestroyed: () => false,
    send: (_name: string, value: { state: DesktopBrowserAgentState }) => states.push(value.state) } as unknown as WebContents
  const agent = new BrowserAgent()
  const share = () => agent.control(owner, guest, lease, { kind: 'share', origin: 'https://work.example', session: 'session', route: 'alpha' })
  const request = (action: string, args: Record<string, unknown> = {}, session = 'session', route = 'alpha') =>
    agent.run({ session, route, requestId: randomUUID(), args: { action, ...args } }, new AbortController().signal)
  return { view, agent, owner, guest, lease, share, run, request, states }
}

afterEach(() => { vi.useRealTimers() })

it('denies access before consent, from other sessions and after a model or origin change', async () => {
  const f = fixture()
  await expect(f.request('inspect')).rejects.toThrow(/share/iu)
  expect(f.share()).toBe(true)
  await expect(f.request('inspect', {}, 'foreign')).rejects.toThrow(/share/iu)
  expect(f.run).not.toHaveBeenCalled()
  await expect(f.request('inspect')).resolves.toMatchObject({ text: 'Ready' })
  await expect(f.request('inspect', {}, 'session', 'other')).rejects.toThrow(/changed/iu)
  expect(f.states.at(-1)?.phase).toBe('off')
  f.share()
  f.view.url = 'https://other.example/'
  await expect(f.request('inspect')).rejects.toThrow()
  expect(f.share()).toBe(false)
  expect(f.run).toHaveBeenCalledTimes(1)
})

it('rejects unknown operations, script fragments in targets, credential entry and unreviewed capture', async () => {
  const f = fixture()
  f.share()
  for (const [action, args] of [
    ['evaluate', { code: 'document.cookie' }], ['click', { target: 'x")' }], ['inspect', { code: 'x' }],
    ['fill', { target: 'a1b2c3d4-1', text: 'password=unsafe' }], ['scroll', { direction: 'sideways' }],
  ] as const) await expect(f.request(action, args)).rejects.toThrow()
  expect(f.run).not.toHaveBeenCalled()
  const read = f.request('capture')
  await vi.waitFor(() => { expect(f.states.at(-1)?.phase).toBe('review') })
  f.agent.revoke(f.lease)
  await expect(read).rejects.toThrow()
})

it('requires a one-use approval from the owner, holds no queue, and stops immediately', async () => {
  const f = fixture()
  f.share()
  const click = f.request('click', { target: 'a1b2c3d4-1' })
  await vi.waitFor(() => { expect(f.states.at(-1)?.phase).toBe('review') })
  const decision = { kind: 'resolve', requestId: f.states.at(-1)?.review?.id, allow: true }
  expect(f.agent.control({} as WebContents, f.guest, f.lease, decision)).toBe(false)
  await expect(f.request('inspect')).rejects.toThrow()
  expect(f.run).toHaveBeenCalledTimes(1)
  expect(f.agent.control(f.owner, f.guest, f.lease, decision)).toBe(true)
  expect(f.agent.control(f.owner, f.guest, f.lease, decision)).toBe(false)
  await expect(click).resolves.toMatchObject({ text: 'Ready' })
  expect(f.run).toHaveBeenCalledTimes(2)
  const next = f.request('click', { target: 'a1b2c3d4-1' })
  await vi.waitFor(() => { expect(f.states.at(-1)?.phase).toBe('review') })
  f.agent.control(f.owner, f.guest, f.lease, { kind: 'stop' })
  await expect(next).rejects.toThrow()
  expect(f.run).toHaveBeenCalledTimes(3)
  expect(f.states.at(-1)?.phase).toBe('off')
})

it('expires a silent grant and cancels pending input on navigation or agent cancellation', async () => {
  vi.useFakeTimers()
  const f = fixture()
  f.share()
  await vi.advanceTimersByTimeAsync(15 * 60_000 + 1)
  await expect(f.request('inspect')).rejects.toThrow()
  f.share()
  const abort = new AbortController()
  const call = f.agent.run({ session: 'session', route: 'alpha', requestId: randomUUID(),
    args: { action: 'click', target: 'a1b2c3d4-1' } }, abort.signal)
  await vi.advanceTimersByTimeAsync(1)
  abort.abort()
  await expect(call).rejects.toThrow()
  expect(f.states.at(-1)?.phase).not.toBe('review')
  expect(f.run).toHaveBeenCalledTimes(1)
})

it('requires a route at consent and denies an unapproved provider on the first read', async () => {
  const f = fixture()
  expect(f.agent.control(f.owner, f.guest, f.lease, {
    kind: 'share', origin: 'https://work.example', session: 'session',
  })).toBe(false)
  expect(f.share()).toBe(true)
  await expect(f.request('inspect', {}, 'session', 'different')).rejects.toThrow(/changed/iu)
  expect(f.run).not.toHaveBeenCalled()
  expect(f.states.at(-1)?.phase).toBe('off')
})

it('does not send a capture if the same site navigates after consent', async () => {
  const f = fixture()
  const encode = vi.fn()
  Object.assign(f.guest, { capturePage: async () => {
    f.view.url = 'https://work.example/changes'
    f.agent.navigate(f.lease, f.view.url)
    return { isEmpty: () => false, getSize: () => ({ width: 400, height: 300 }), toJPEG: encode }
  } })
  expect(f.share()).toBe(true)
  const capture = f.request('capture')
  await vi.waitFor(() => { expect(f.states.at(-1)?.phase).toBe('review') })
  expect(f.agent.control(f.owner, f.guest, f.lease, {
    kind: 'resolve', requestId: f.states.at(-1)?.review?.id, allow: true,
  })).toBe(true)
  await expect(capture).rejects.toThrow(/stopped/iu)
  expect(encode).not.toHaveBeenCalled()
  expect(f.states.at(-1)?.motion).toBeUndefined()
})

it('rejects private destinations before sharing, including paths and URL fragments', () => {
  const f = fixture()
  for (const suffix of ['/account/login', '/sign_in', '/#/oauth', '/checkout', '/reset-password', '/authorize?flow=1',
    '/items?api-key=test', '/items#access_token=hidden', '/%73ignin']) {
    f.view.url = 'https://work.example' + suffix
    expect(f.share(), suffix).toBe(false)
  }
})
