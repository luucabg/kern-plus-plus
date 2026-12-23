/** The desktop owns every grant. These fixtures never open or operate a personal tab. */
import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import type { WebContents } from 'electron'
import type { DesktopBrowserAgentState, DesktopBrowserLeaseId } from '@deepseek-ai/dsh-client-ui-sidebar-browser/types'
import type { PageResult } from '../src/browser-document.ts'
import { BrowserAgent } from '../src/browser-agent.ts'

function fixture() {
  const view = { url: 'https://work.example/items', busy: false }
  const lease = randomUUID() as DesktopBrowserLeaseId
  const states: DesktopBrowserAgentState[] = []
  const run = vi.fn(async (_id: number, scripts: { code: string }[]): Promise<PageResult | boolean> => {
    const code = scripts[0]!.code
    if (code.endsWith('"step":"review"})')) return { label: 'Save', x: .2, y: .4, w: .1, h: .1 }
    return { text: 'Ready', x: .2, y: .4, w: .1, h: .1 }
  })
  const guest = Object.assign(new EventEmitter(), { getURL: () => view.url, isDestroyed: () => false, isLoadingMainFrame: () => view.busy,
    executeJavaScriptInIsolatedWorld: run }) as unknown as WebContents
  const owner = { isDestroyed: () => false,
    send: (_name: string, value: { state: DesktopBrowserAgentState }) => states.push(value.state) } as unknown as WebContents
  const agent = new BrowserAgent()
  const share = (mode?: string) => agent.control(owner, guest, lease, { kind: 'share', origin: 'https://work.example', session: 'session', route: 'alpha', mode })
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
  await expect(click).resolves.toMatchObject({ text: 'Ready\nReady' })
  expect(f.run).toHaveBeenCalledTimes(3)
  const next = f.request('click', { target: 'a1b2c3d4-1' })
  await vi.waitFor(() => { expect(f.states.at(-1)?.phase).toBe('review') })
  f.agent.control(f.owner, f.guest, f.lease, { kind: 'stop' })
  await expect(next).rejects.toThrow()
  expect(f.run).toHaveBeenCalledTimes(4)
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

it('allows viewing and scrolling without ever prompting for input or image access in observe mode', async () => {
  const f = fixture()
  expect(f.share('observe')).toBe(true)
  expect(f.share('everything')).toBe(false)
  const target = 'a1b2c3d4-1'
  await expect(f.request('click', { target })).rejects.toThrow(/observe/iu)
  await expect(f.request('fill', { target, text: 'Example' })).rejects.toThrow(/observe/iu)
  await expect(f.request('capture')).rejects.toThrow(/observe/iu)
  expect(f.run).not.toHaveBeenCalled()
  await f.request('scroll', { direction: 'down' })
  expect(f.states.some(s => s.phase === 'review')).toBe(false)
  expect(f.states.at(-1)?.mode).toBe('observe')
})

it('follows a vetted document URL directly without triggering an untrusted click handler or exposing the URL', async () => {
  const f = fixture()
  const url = 'https://work.example/en/docs/quick-start?page=2'
  f.run.mockResolvedValueOnce({ label: 'Next page', link: url, x: .2, y: .2, w: .1, h: .15 })
  const loadURL = vi.fn(async () => {
    f.view.url = url
    f.view.busy = true
    // Electron resolves loadURL at did-finish-load, before isLoadingMainFrame changes to false.
    setImmediate(() => { f.view.busy = false; f.guest.emit('did-stop-loading') })
  })
  Object.assign(f.guest, { loadURL })
  expect(f.share('navigate')).toBe(true)
  const result = await f.request('click', { target: 'a1b2c3d4-1' })
  expect(loadURL).toHaveBeenCalledWith(url)
  expect(f.states.some(s => s.phase === 'review')).toBe(false)
  expect(f.run.mock.calls.at(-1)?.[1][0]?.code).toContain('"action":"inspect"')
  expect(result.text).toContain('Ready')
  expect(result.text).not.toContain('work.example')
  expect(f.states.at(-1)?.motion?.action).toBe('navigate')
})

it('still requires a one-shot approval for buttons, sensitive paths, unknown queries and off-site links', async () => {
  const f = fixture()
  f.share('navigate')
  const loadURL = vi.fn()
  Object.assign(f.guest, { loadURL })
  for (const link of [undefined, '/docs/delete', '/docs/confirm-purchase', '/docs/%6cogout', '/docs/k?next=1',
    '/settings', '/docs/new-key', '/docs/article?token=hidden', '/docs/123#token=private', '/docs/download.zip',
    'https://other.example/docs/start', 'https://user:pass@work.example/docs/start']) {
    f.run.mockResolvedValueOnce({ label: 'Read more', ...(link ? { link: new URL(link, f.view.url).href } : {}) })
    const task = f.request('click', { target: 'a1b2c3d4-1' })
    await vi.waitFor(() => { expect(f.states.at(-1)?.phase, link).toBe('review') }, { interval: 1 })
    expect(f.agent.control(f.owner, f.guest, f.lease, {
      kind: 'resolve', requestId: f.states.at(-1)?.review?.id, allow: false,
    })).toBe(true)
    await expect(task).rejects.toThrow(/declined/iu)
  }
  expect(loadURL).not.toHaveBeenCalled()
})

it('aborts a routine navigation, blocks redirects outside its scope and returns control without waiting for load', async () => {
  const f = fixture()
  f.share('navigate')
  f.run.mockResolvedValueOnce({ label: 'Guide', link: 'https://work.example/docs/guide' })
  const loadURL = vi.fn(() => new Promise<void>(() => {}))
  const stop = vi.fn()
  Object.assign(f.guest, { loadURL, stop })
  const task = f.request('click', { target: 'a1b2c3d4-1' })
  await vi.waitFor(() => { expect(loadURL).toHaveBeenCalledOnce() })
  expect(f.agent.permitsRedirect(f.lease, 'https://work.example/docs/guide/')).toBe(true)
  expect(f.agent.permitsRedirect(f.lease, 'https://elsewhere.example/docs/guide')).toBe(false)
  expect(f.agent.permitsRedirect(f.lease, 'https://work.example/account/login')).toBe(false)
  f.agent.revoke(f.lease)
  expect(stop).toHaveBeenCalledOnce()
  await expect(task).rejects.toThrow(/stopped/iu)
  expect(f.states.at(-1)?.phase).toBe('off')
  expect(f.agent.permitsRedirect(f.lease, 'https://elsewhere.example/')).toBe(true)
})

it('stops during a hung guest read and ignores any late result after re-sharing', async () => {
  const f = fixture()
  f.share()
  const stalled = Promise.withResolvers<{ text: string }>()
  f.run.mockImplementationOnce(() => stalled.promise)
  const call = f.request('inspect')
  f.agent.revoke()
  const result = await Promise.race([call.catch(() => 'stopped'), new Promise(resolve => setTimeout(resolve, 70, 'timeout'))])
  expect(result).toBe('stopped')
  f.share()
  const count = f.states.length
  stalled.resolve({ text: 'late page data' })
  await Promise.resolve()
  expect(f.states).toHaveLength(count)
})

it('shows line breaks explicitly during one-time review and refuses hidden commands or credentials', async () => {
  const f = fixture()
  f.share('navigate')
  const target = 'a1b2c3d4-1'
  for (const text of ['Draft\npassword=hidden', 'Draft\rreturn', 'Draft\u202econtent']) {
    await expect(f.request('fill', { target, text })).rejects.toThrow()
  }
  expect(f.run).not.toHaveBeenCalled()
  const draft = 'Summary\nSecond line'
  const fill = f.request('fill', { target, text: draft }).catch(e => e)
  await vi.waitFor(() => { expect(f.states.at(-1)?.review?.detail).toContain(JSON.stringify(draft)) })
  f.agent.control(f.owner, f.guest, f.lease, { kind: 'resolve', requestId: f.states.at(-1)?.review?.id, allow: false })
  expect(await fill).toBeInstanceOf(Error)
  expect(f.run).toHaveBeenCalledOnce()
})

it('reports pending completion without presenting stale controls or resubmitting', async () => {
  const f = fixture()
  f.share()
  f.run.mockResolvedValueOnce({ label: 'Save' }).mockResolvedValueOnce({ text: 'Click dispatched.', pending: true })
    .mockResolvedValueOnce(false)
  const click = f.request('click', { target: 'a1b2c3d4-1' })
  await vi.waitFor(() => { expect(f.states.at(-1)?.phase).toBe('review') })
  f.agent.control(f.owner, f.guest, f.lease, { kind: 'resolve', requestId: f.states.at(-1)?.review?.id, allow: true })
  expect((await click).text).toMatch(/still busy.*Do not repeat/u)
  expect(f.run).toHaveBeenCalledTimes(3)
})
