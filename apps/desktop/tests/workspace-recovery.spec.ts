// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { installStartupRecovery, workspaceRecovery } from '../src/workspace-recovery.ts'

afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
})

it('recovers a persistently empty workspace once on relaunch without disturbing a healthy or booting view', () => {
  vi.useFakeTimers()
  const reload = vi.fn()
  const recover = workspaceRecovery(document, reload)
  const root = document.createElement('div')
  root.id = 'root'
  document.body.append(root)
  recover()
  root.append(document.createElement('main'))
  vi.runAllTimers()
  recover()
  vi.runAllTimers()
  expect(reload).not.toHaveBeenCalled()
  root.replaceChildren()
  recover()
  recover()
  vi.runAllTimers()
  expect(reload).toHaveBeenCalledOnce()
  root.remove()
  recover()
  vi.runAllTimers()
  expect(reload).toHaveBeenCalledOnce()
})

it('offers a keyboard-accessible reload when the client never mounts and retires it on late mount', async () => {
  vi.useFakeTimers()
  const reload = vi.fn()
  const root = document.createElement('div')
  root.id = 'root'
  document.body.append(root)
  installStartupRecovery(document, reload)
  vi.advanceTimersByTime(9000)
  expect(document.querySelector('button')).toBeNull()
  vi.advanceTimersByTime(1000)
  const button = document.querySelector('button')!
  expect(button.textContent).toBe('Reload workspace')
  expect(root.hasChildNodes()).toBe(false)
  expect(reload).not.toHaveBeenCalled()
  button.click()
  button.click()
  expect(reload).toHaveBeenCalledOnce()
  root.append(document.createElement('main'))
  await Promise.resolve()
  expect(document.querySelector('button')).toBeNull()
})

it('does not replace a working client or reload after a late mount wins the click race', async () => {
  vi.useFakeTimers()
  const reload = vi.fn()
  const root = document.createElement('div')
  root.id = 'root'
  document.body.append(root)
  installStartupRecovery(document, reload)
  vi.runAllTimers()
  const button = document.querySelector('button')!
  root.append(document.createElement('main'))
  button.click()
  expect(reload).not.toHaveBeenCalled()
  await Promise.resolve()
  expect(document.querySelector('button')).toBeNull()
  installStartupRecovery(document, reload)
  vi.runAllTimers()
  expect(document.querySelector('button')).toBeNull()
})

it('offers a manual recovery if a mounted workspace subsequently disappears', async () => {
  vi.useFakeTimers()
  const reload = vi.fn()
  const root = document.createElement('div')
  root.id = 'root'
  root.append(document.createElement('main'))
  document.body.append(root)
  installStartupRecovery(document, reload)
  vi.advanceTimersByTime(10_000)
  root.replaceChildren()
  await Promise.resolve()
  expect(document.querySelector('button')).toBeNull()
  vi.advanceTimersByTime(10_000)
  expect(document.querySelector('button')?.textContent).toBe('Reload workspace')
  expect(reload).not.toHaveBeenCalled()
  root.append(document.createElement('main'))
  await Promise.resolve()
  expect(document.querySelector('button')).toBeNull()
})
