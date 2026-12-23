/** Electron owns only a stop shortcut. No keystroke stream or application data crosses IPC. */
import type { DesktopHostChannel, DesktopHostChild } from './host-process.ts'

interface StopShortcut {
  register(chord: string, handler: () => void): boolean
  unregister(chord: string): void
}

const chord = 'Control+Alt+K'

/** One registration during Computer Use turns, including gaps between calls. */
export class ComputerUseStop implements DesktopHostChannel {
  private release?: () => void

  constructor(private readonly shortcuts: StopShortcut) {}

  /** Disarm the old Host before a new one can own the shortcut. */
  attach(child: DesktopHostChild, host: { stopping(): boolean }): (message: unknown) => boolean {
    this.dispose()
    let registered = false
    const release = (): void => {
      if (registered) this.shortcuts.unregister(chord)
      registered = false
    }
    const disconnect = (): void => {
      if (this.release === release) this.dispose()
    }
    this.release = release
    child.once?.('disconnect', disconnect)
    return message => {
      if (!message || typeof message !== 'object' || !('type' in message) || message.type !== 'kern-cua-turn') return false
      if (this.release !== release || host.stopping() || !child.connected) return true
      if (!('active' in message) || typeof message.active !== 'boolean') return true
      if (!message.active) release()
      else if (!registered) {
        try {
          registered = this.shortcuts.register(chord, () => {
            if (registered && this.release === release && child.connected && !host.stopping()) {
              child.send({ type: 'kern-cua-stop' }, error => { if (error) disconnect() })
            }
          })
        } catch { registered = false }
        if (!registered) console.warn('Computer Use shortcut unavailable. Use Stop in the conversation.')
      }
      return true
    }
  }

  /** Release only the key this channel successfully acquired. */
  dispose(): void {
    this.release?.()
    delete this.release
  }
}
