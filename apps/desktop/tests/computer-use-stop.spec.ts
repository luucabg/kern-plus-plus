import { EventEmitter } from 'node:events'
import { expect, it, vi } from 'vitest'
import { ComputerUseStop } from '../src/computer-use-stop.ts'

function fixture() {
  const keys = { register: vi.fn((_key: string, _stop: () => void) => true), unregister: vi.fn() }
  const host = { stopping: () => false, fail: vi.fn() }
  const child = () => Object.assign(new EventEmitter(), { connected: true, send: vi.fn(() => true), kill: () => true })
  const stop = new ComputerUseStop(keys)
  const first = child()
  const receive = stop.attach(first, host)
  return { keys, stop, first, receive, child, host }
}

it('reserves the Windows shortcut only for a live Computer Use turn and cannot stop a later Host', () => {
  const f = fixture()
  expect(f.receive({ type: 'kern-browser' })).toBe(false)
  expect(f.keys.register).not.toHaveBeenCalled()
  f.receive({ type: 'kern-cua-turn', active: true })
  f.receive({ type: 'kern-cua-turn', active: true })
  expect(f.keys.register).toHaveBeenCalledTimes(1)
  const [chord, hit] = f.keys.register.mock.calls[0]!
  hit()
  expect(f.first.send).toHaveBeenCalledWith({ type: 'kern-cua-stop' }, expect.any(Function))
  f.receive({ type: 'kern-cua-turn', active: false })
  expect(f.keys.unregister).toHaveBeenCalledWith(chord)
  const next = f.child()
  const current = f.stop.attach(next, f.host)
  current({ type: 'kern-cua-turn', active: true })
  hit()
  f.first.emit('disconnect')
  expect(f.keys.unregister).toHaveBeenCalledTimes(1)
  expect(next.send).not.toHaveBeenCalled()
  expect(f.first.send).toHaveBeenCalledTimes(1)
  next.emit('disconnect')
  expect(f.keys.unregister).toHaveBeenCalledTimes(2)
})

it('leaves a conflicting shortcut alone and never intercepts unrelated Host messages', () => {
  const f = fixture()
  f.keys.register.mockReturnValue(false)
  f.receive({ type: 'kern-cua-turn', active: true })
  expect(f.receive({ type: 'ready' })).toBe(false)
  f.stop.dispose()
  expect(f.keys.unregister).not.toHaveBeenCalled()
  expect(f.first.send).not.toHaveBeenCalled()
})
