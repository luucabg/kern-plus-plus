/** Cancellable turns using desktop tools. Session text and identifiers stay in the Host. */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'

/** Keep the stop command available through approvals and model calls, until the turn closes. */
export class DesktopInterrupt {
  private readonly turns = new Map<Agent, AbortController>()

  constructor(private readonly publish: (active: boolean) => void) {}

  /**
   * Keep cancellation in effect until the turn ends.
   * @param agent - owner of the active turn.
   * @returns the turn's shared interruption signal.
   */
  begin(agent: Agent): AbortSignal {
    const current = this.turns.get(agent)
    if (current) return current.signal
    const controller = new AbortController()
    this.turns.set(agent, controller)
    if (this.turns.size === 1) this.publish(true)
    return controller.signal
  }

  /**
   * Release a completed or disposed turn.
   * @param agent - owner of the turn that ended.
   */
  finish(agent: Agent): void {
    if (this.turns.delete(agent) && !this.turns.size) this.publish(false)
  }

  /** Interrupt all native dispatch first, then cancel their owning agent loops. */
  stop(): void {
    const active = [...this.turns.entries()].filter(([, controller]) => !controller.signal.aborted)
    for (const [, controller] of active) controller.abort()
    for (const [agent] of active) agent.cancel({ kind: 'user' }, { keepInbox: true })
  }

  /** Drop native operations and release the shortcut on a runtime reload. */
  dispose(): void {
    for (const [agent, controller] of this.turns) {
      controller.abort()
      this.finish(agent)
    }
  }
}

/**
 * Connect the trusted desktop parent to the current native provider.
 * @param ctx - provider context that owns the connection lifetime.
 * @returns the interrupt controller shared by this provider's turns.
 */
export function installDesktopInterrupt(ctx: Context): DesktopInterrupt {
  const turns = new DesktopInterrupt((active) => {
    if (process.connected) process.send?.({ type: 'kern-cua-turn', active }, (error) => {
      if (error) turns.stop()
    })
  })
  const receive = (message: unknown): void => {
    if (message && typeof message === 'object' && 'type' in message && message.type === 'kern-cua-stop') turns.stop()
  }
  const disconnect = (): void => { turns.stop() }
  ctx.on('session/event', (session, event) => {
    if (event.type !== 'turn/end') return
    const agent = ctx.agents.get(session.id)
    if (agent?.session === session) turns.finish(agent)
  })
  ctx.effect(() => {
    process.on('message', receive)
    process.on('disconnect', disconnect)
    return () => {
      process.off('message', receive)
      process.off('disconnect', disconnect)
      turns.dispose()
    }
  }, 'dsh-cua.desktop-interrupt')
  return turns
}
