/** The desktop owns every grant. These fixtures never open or operate a personal tab. */
import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import type { WebContents } from 'electron'
import type { DesktopBrowserAgentState, DesktopBrowserLeaseId } from '@deepseek-ai/dsh-client-ui-sidebar-browser/types'
import type { PageResult } from '../src/browser-document.ts'
import { BrowserAgent } from '../src/browser-agent.ts'

function fixture(hasWindow = false) {
  const view = { url: 'https://work.example/items', busy: false }
  const lease = randomUUID() as DesktopBrowserLeaseId
  const states: DesktopBrowserAgentState[] = []
  const run = vi.fn(async (_id: number, scripts: { code: string }[]): Promise<PageResult | boolean> => {
    const code = scripts[0]!.code
    if (code.endsWith('"step":"review"})')) return { label: 'Save', x: .2, y: .4, w: .1, h: .1 }
    return { text: 'Ready', x: .2, y: .4, w: .1, h: .1 }
  })
  const methods: Partial<WebContents> = {
    getURL: () => view.url, isDestroyed: () => false, isLoadingMainFrame: () => view.busy, executeJavaScriptInIsolatedWorld: run,
  }
  const guest = Object.assign(new EventEmitter(), methods as WebContents)
  const owner = { isDestroyed: () => false,
    send: (_name: string, value: { state?: DesktopBrowserAgentState }) => { if (value.state) states.push(value.state) } } as WebContents
  const agent = new BrowserAgent(hasWindow ? () => owner : undefined)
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

it('keeps an approved tab beyond 15 minutes but still cancels pending input on agent cancellation', async () => {
  vi.useFakeTimers()
  const f = fixture()
  f.share()
  await vi.advanceTimersByTimeAsync(6 * 60 * 60_000)
  await expect(f.request('inspect')).resolves.toMatchObject({ text: 'Ready' })
  f.run.mockClear()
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
  const fill = f.request('fill', { target, text: draft }).catch((error: unknown) => error)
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

function foreground() {
  const f = fixture()
  const origin = 'https://work.example'
  const command = (kind: string, extra: Record<string, unknown> = {}, partition = 'persist:kern-personal-v1') =>
    f.agent.control(f.owner, f.guest, f.lease, { kind, ...extra }, partition)
  const tab = { origin, session: 'session', route: 'alpha' }
  const show = (extra: Record<string, unknown> = {}, partition?: string) => command('present', { ...tab, ...extra }, partition)
  const allow = (mode = 'navigate') => command('share', { ...tab, mode, requestId: f.states.at(-1)?.requestId })
  return { ...f, tab, command, show, allow }
}

it('asks inside the browser on first inspection and reuses only the same chat, site, profile and model', async () => {
  const f = foreground()
  expect(f.show()).toBe(true)
  await expect(f.request('inspect', {}, 'foreign')).rejects.toThrow()
  const read = f.request('inspect')
  expect(f.states.at(-1)?.requestId).toBeTruthy()
  expect(f.run).not.toHaveBeenCalled()
  expect(f.allow('observe')).toBe(true)
  await expect(read).resolves.toMatchObject({ text: 'Ready' })
  f.command('hide')
  await expect(f.request('inspect')).rejects.toThrow()
  f.show()
  await expect(f.request('inspect')).resolves.toMatchObject({ text: 'Ready' })
  await expect(f.request('capture')).rejects.toThrow(/observe only/iu)
  for (const [session, route, partition] of [['session', 'beta', 'persist:kern-personal-v1'],
    ['other', 'alpha', 'persist:kern-personal-v1'], ['session', 'alpha', 'persist:kern-workspace-other']] as const) {
    f.command('hide')
    f.show({ session, route }, partition)
    const blocked = f.request('inspect', {}, session, route)
    expect(f.states.at(-1)?.requestId).toBeTruthy()
    f.command('hide')
    await expect(blocked).rejects.toThrow()
  }
  expect(f.run).toHaveBeenCalledTimes(2)
})

it('allows an exact saved site on demand, keeps approvals and remembers a manual stop', async () => {
  const f = foreground()
  const rules = { access: 'block', mode: 'navigate', sites: [{ origin: f.tab.origin, access: 'allow' }] } as const
  f.agent.configure(rules)
  f.show()
  expect(f.run).not.toHaveBeenCalled()
  await expect(f.request('scroll', { direction: 'down' })).rejects.toThrow()
  await expect(f.request('inspect')).resolves.toMatchObject({ text: 'Ready' })
  const click = f.request('click', { target: 'a1b2c3d4-1' })
  await vi.waitFor(() => { expect(f.states.at(-1)?.phase).toBe('review') })
  f.command('stop')
  await expect(click).rejects.toThrow()
  f.command('hide')
  f.show()
  await expect(f.request('inspect')).rejects.toThrow(/stop/iu)
  expect(f.allow()).toBe(true)
  const pending = f.request('capture')
  await vi.waitFor(() => { expect(f.states.at(-1)?.phase).toBe('review') })
  f.agent.configure({ ...rules, sites: [] })
  await expect(pending).rejects.toThrow()
  expect(f.states.at(-1)?.access).toBe('block')
  expect(f.allow()).toBe(false)
  await expect(f.request('inspect')).rejects.toThrow(/block/iu)
})

it('never silently grants an unrelated site, temporary tab or private page and drops stale approvals', async () => {
  const f = foreground()
  f.agent.configure({ access: 'ask', mode: 'navigate', sites: [{ origin: f.tab.origin, access: 'allow' }] })
  f.show({}, 'kern-temporary-a')
  const ask = f.request('inspect')
  const requestId = f.states.at(-1)?.requestId
  expect(requestId).toBeTruthy()
  f.agent.navigate(f.lease, 'https://work.example/changed')
  await expect(ask).rejects.toThrow()
  expect(f.command('share', { ...f.tab, requestId })).toBe(false)
  f.view.url = 'https://work.example/login'
  expect(f.show()).toBe(false)
  f.view.url = 'https://sub.work.example/docs/'
  expect(f.show({ origin: 'https://sub.work.example' })).toBe(true)
  const again = f.request('inspect')
  expect(f.states.at(-1)?.requestId).toBeTruthy()
  f.agent.revoke(f.lease)
  await expect(again).rejects.toThrow()
  expect(f.run).not.toHaveBeenCalled()
})

it('opens an explicitly allowed home page in the active chat without an existing share', async () => {
  const f = fixture(true)
  const send = vi.spyOn(f.owner, 'send')
  const origin = 'https://work.example'
  const args = { session: 'session', route: 'alpha', origin }
  f.agent.configure({ access: 'block', mode: 'navigate', sites: [] })
  await expect(f.request('open', { origin })).rejects.toThrow(/block/iu)
  f.agent.configure({ access: 'block', mode: 'navigate', sites: [{ origin, access: 'allow' }] })
  for (const other of [origin + '/docs/start', origin + '?q=private', 'https://user@work.example', 'file:///a',
    'https://work.example/#x', 'https://*.example.com', 'https://accounts.google.com', 'http://external.example']) {
    await expect(f.request('open', { origin: other })).rejects.toThrow()
  }
  expect(send).not.toHaveBeenCalled()
  const opened = f.request('open', { origin: origin + '/' })
  const { requestId } = send.mock.calls.at(-1)?.[1] as { requestId: string }
  expect(f.agent.claimOpen({} as WebContents, requestId, 'ready')).toBe(false)
  expect(f.agent.claimOpen(f.owner, requestId, 'ready')).toBe(true)
  expect(f.agent.claimOpen(f.owner, requestId, 'ready')).toBe(false)
  expect(f.agent.attachOpen(f.owner, f.guest, f.lease, 'kern-temporary-a', requestId)).toBe(false)
  expect(f.agent.attachOpen(f.owner, f.guest, f.lease, 'persist:kern-personal-v1', randomUUID())).toBe(false)
  expect(f.agent.attachOpen(f.owner, f.guest, f.lease, 'persist:kern-personal-v1', requestId)).toBe(true)
  expect(f.agent.attachOpen(f.owner, f.guest, f.lease, 'persist:kern-personal-v1', requestId)).toBe(false)
  expect(f.agent.permitsRedirect(f.lease, origin + '/docs/welcome')).toBe(true)
  expect(f.run).not.toHaveBeenCalled()
  f.view.url = origin + '/'
  f.agent.control(f.owner, f.guest, f.lease, { kind: 'present', ...args }, 'persist:kern-personal-v1')
  await expect(opened).resolves.toMatchObject({ text: 'Ready' })
  expect(f.run).toHaveBeenCalledOnce()
  f.agent.stop(f.lease)
  await expect(f.request('open', { origin })).rejects.toThrow(/stop/iu)
})

it('rejects stale opens, inactive chats and cancellation before a new tab can return anything', async () => {
  const f = fixture(true)
  const send = vi.spyOn(f.owner, 'send')
  const origin = 'https://work.example'
  f.agent.configure({ access: 'ask', mode: 'navigate', sites: [{ origin, access: 'allow' }] })
  const open = f.request('open', { origin })
  const request = (): string => (send.mock.calls.at(-1)?.[1] as { requestId: string }).requestId
  expect(f.agent.claimOpen(f.owner, request(), 'declined')).toBe(false)
  await expect(open).rejects.toThrow()
  const abort = new AbortController()
  const canceled = f.agent.run({ session: 'session', route: 'alpha', requestId: randomUUID(), args: { action: 'open', origin } }, abort.signal)
  const id = request()
  abort.abort()
  expect(f.agent.claimOpen(f.owner, id, 'ready')).toBe(false)
  await expect(canceled).rejects.toThrow()
  const during = f.request('open', { origin })
  expect(f.agent.claimOpen(f.owner, request(), 'ready')).toBe(true)
  f.agent.configure({ access: 'block', mode: 'navigate', sites: [] })
  await expect(during).rejects.toThrow()
  expect(f.run).not.toHaveBeenCalled()
})

it('discards an approval arriving on the same tick as cancellation without remembering it', async () => {
  const f = foreground()
  f.show()
  const abort = new AbortController()
  const request = f.agent.run({ ...f.tab, requestId: randomUUID(), args: { action: 'inspect' } }, abort.signal)
  expect(f.states.at(-1)?.requestId).toBeTruthy()
  abort.abort()
  expect(f.allow()).toBe(false)
  await expect(request).rejects.toThrow()
  const next = f.request('inspect')
  expect(f.states.at(-1)?.requestId).toBeTruthy()
  f.command('stop')
  await expect(next).rejects.toThrow()
  expect(f.run).not.toHaveBeenCalled()
})

it.each(['ask', 'session', 'allow'] as const)('reviews fresh destinations before loading with %s access', async (access) => {
  const f = fixture(true)
  const send = vi.spyOn(f.owner, 'send')
  const origin = 'https://work.example'
  const tab = { session: 'session', route: 'alpha', origin }
  const offer = () => send.mock.calls.at(-1)?.[1] as { requestId: string; review: string }
  const show = () => {
    expect(f.agent.attachOpen(f.owner, f.guest, f.lease, 'persist:kern-personal-v1', offer().requestId)).toBe(true)
    return f.agent.control(f.owner, f.guest, f.lease, { kind: 'present', ...tab }, 'persist:kern-personal-v1')
  }
  f.agent.configure({ access, mode: 'navigate', sites: [] })
  const unapproved = f.request('open', { origin })
  expect(offer().review).toBe(access === 'ask' ? 'ask' : 'session')
  expect(f.agent.claimOpen(f.owner, offer().requestId, 'ready')).toBe(false)
  await expect(unapproved).rejects.toThrow()
  const opened = f.request('open', { origin })
  expect(f.agent.claimOpen(f.owner, offer().requestId, 'approved')).toBe(true)
  expect(f.run).not.toHaveBeenCalled()
  expect(show()).toBe(true)
  await expect(opened).resolves.toMatchObject({ text: 'Ready' })
  f.agent.revoke()
  const next = f.request('open', { origin })
  expect(offer().review).toBe(access === 'ask' ? 'ask' : undefined)
  expect(f.agent.claimOpen(f.owner, offer().requestId, access === 'ask' ? 'declined' : 'ready')).toBe(access !== 'ask')
  if (access === 'ask') await expect(next).rejects.toThrow()
  else {
    show()
    await expect(next).resolves.toMatchObject({ text: 'Ready' })
    f.agent.revoke()
    const other = f.request('open', { origin }, 'another-chat')
    expect(offer().review).toBe('session')
    expect(f.agent.claimOpen(f.owner, offer().requestId, 'declined')).toBe(false)
    await expect(other).rejects.toThrow()
  }
})

it.each(['https://other.example/', 'https://work.example/login', 'https://work.example/?token=sample'])(
  'prevents an initial redirect to %s and cancels in-flight page loads', async (url) => {
    const f = fixture(true)
    const send = vi.spyOn(f.owner, 'send')
    const origin = 'https://work.example'
    const stop = vi.fn()
    Object.assign(f.guest, { stop })
    f.view.busy = true
    f.agent.configure({ access: 'block', mode: 'navigate', sites: [{ origin, access: 'allow' }] })
    const pending = f.request('open', { origin })
    const { requestId } = send.mock.calls.at(-1)?.[1] as { requestId: string }
    expect(f.agent.claimOpen(f.owner, requestId, 'ready')).toBe(true)
    expect(f.agent.attachOpen(f.owner, f.guest, f.lease, 'persist:kern-personal-v1', requestId)).toBe(true)
    expect(f.agent.permitsRedirect(randomUUID() as DesktopBrowserLeaseId, url)).toBe(true)
    expect(f.agent.permitsRedirect(f.lease, url)).toBe(false)
    await expect(pending).rejects.toThrow()
    expect(stop).toHaveBeenCalledOnce()
    expect(f.run).not.toHaveBeenCalled()
  })

it('never offers an opening outside Read links or for blocked destinations', async () => {
  const f = fixture(true)
  const send = vi.spyOn(f.owner, 'send')
  const origin = 'https://example.com'
  for (const mode of ['observe', 'review'] as const) {
    f.agent.configure({ access: 'allow', mode, sites: [{ origin, access: 'allow' }] })
    await expect(f.request('open', { origin })).rejects.toThrow()
  }
  f.agent.configure({ access: 'allow', mode: 'navigate', sites: [{ origin, access: 'block' }] })
  await expect(f.request('open', { origin })).rejects.toThrow(/block/iu)
  expect(send).not.toHaveBeenCalled()
})
