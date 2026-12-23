/** A sign-in belongs to the desktop client, not the settings dialog. */
import { afterEach, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { createModelsOperations } from '../src/client/operations.ts'

afterEach(() => { vi.useRealTimers() })

function setup() {
  vi.useFakeTimers()
  const controller = new AbortController()
  let status = 'idle'
  const host = vi.fn(async (action: string) => {
    if (action === 'start') {
      status = 'pending'
      return { ok: true, value: 'https://auth.openai.com/' }
    }
    if (action !== 'status') status = 'idle'
    return { ok: true, value: status }
  })
  const ctx = { remote: { credentials: { chatGPT: host } } } as unknown as Context
  const run = createModelsOperations(ctx, controller.signal).chatGPT!
  return { run, host, stop: () => { controller.abort() }, complete: () => { status = 'connected' } }
}

it('activates the plan once after the settings screen unmounts without a second UI request', async () => {
  const f = setup()
  const enable = vi.fn(async () => true)
  await f.run('start', enable)
  await vi.advanceTimersByTimeAsync(1500)
  expect(enable).not.toHaveBeenCalled()
  f.complete()
  await vi.advanceTimersByTimeAsync(2000)
  expect(enable).toHaveBeenCalledTimes(1)
  expect(await f.run('status')).toBe('connected')
  expect(vi.getTimerCount()).toBe(0)
})

it.each(['cancel', 'disconnect', 'shutdown'] as const)('drops unfinished enrollment on %s', async action => {
  const f = setup()
  const enable = vi.fn(async () => true)
  await f.run('start', enable)
  if (action === 'shutdown') f.stop()
  else await f.run(action)
  f.complete()
  await vi.advanceTimersByTimeAsync(3500)
  expect(enable).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})

it('preserves a concurrent settings change and leaves manual activation available', async () => {
  const f = setup()
  const conflict = vi.fn(async () => false)
  await f.run('start', conflict)
  f.complete()
  await vi.advanceTimersByTimeAsync(2000)
  expect(await f.run('status')).toBe('connected')
  expect(conflict).toHaveBeenCalledTimes(1)
  expect(vi.getTimerCount()).toBe(0)
})
