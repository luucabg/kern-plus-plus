/**
 * The Host reads and writes the Models cards perform, as callbacks built in the
 * plugin body. Cards receive these instead of a context: the outcomes name what
 * a card renders — a stored view, a stale revision, a refusal message — so the
 * failure codes and Remote namespaces stay in the apply world.
 */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {
  LlmDiscoveredModel, LlmModelDiscoveryRequest,
  SettingsNamespaceView, SettingsPathOpView,
} from '@deepseek-ai/dsh-api-remotes/client'

/** What one namespace write answered. */
export type SettingsWriteOutcome =
  /** Committed; the view carries the stored user subtree and the new revision. */
  | { readonly kind: 'written'; readonly view: SettingsNamespaceView }
  /**
   * The stored revision moved after the card read it, so the draft is stale.
   * The message stays for callers that report the Host diagnostic as it is.
   */
  | { readonly kind: 'conflict'; readonly message: string }
  /** The gateway did not confirm whether the Host committed the change. */
  | { readonly kind: 'unconfirmed'; readonly message: string }
  /** The Host refused the mutation. */
  | { readonly kind: 'refused'; readonly message: string }

/** What one endpoint interrogation answered. */
export type ModelDiscoveryOutcome =
  /** The candidates the provider disclosed, in its own order. */
  | { readonly kind: 'found'; readonly models: readonly LlmDiscoveredModel[] }
  /** The interrogation was refused, with the Host's own diagnostic. */
  | { readonly kind: 'refused'; readonly message: string }

/** The Host operations the Models page and its cards invoke. */
export interface ModelsOperations {
  /** Runs the host-owned login without transferring provider credentials to this page. */
  chatGPT?(action: 'start' | 'status' | 'cancel' | 'disconnect', enable?: () => Promise<boolean>): Promise<string>
  /** Forget any pending profile change if this client switches hosts. */
  stopEnrollment?(): void
  /**
   * Store one credential literal under its reference.
   * @param ref - credential reference name.
   * @param value - the literal to store.
   * @returns the refusal message, or undefined once stored.
   */
  storeCredential(ref: string, value: string): Promise<string | undefined>
  /**
   * Remove one credential reference (idempotent).
   * @param ref - credential reference name.
   * @returns the refusal message, or undefined once removed.
   */
  removeCredential(ref: string): Promise<string | undefined>
  /**
   * Apply path operations to one settings namespace.
   * @param ns - settings namespace identity.
   * @param ops - ordered path operations against the stored section, as the
   * wire takes them (the Remote signature owns the array).
   * @param expectedRevision - revision the draft was opened at, or undefined to write unfenced.
   * @returns the write outcome the card renders from.
   */
  writeSettings(
    ns: string,
    ops: SettingsPathOpView[],
    expectedRevision: number | undefined,
  ): Promise<SettingsWriteOutcome>
  /**
   * Ask a provider endpoint what models it serves.
   * @param settingsNs - namespace whose adapter family answers.
   * @param request - endpoint facts as the form currently shows them.
   * @returns the candidates, or the refusal.
   */
  discoverModels(settingsNs: string, request: LlmModelDiscoveryRequest): Promise<ModelDiscoveryOutcome>
}

/**
 * Bind the page's Host operations to the plugin's own Remote namespaces.
 * @param ctx - the page plugin's context, which declares `remote:credentials`,
 * `remote:llm`, and `remote:settings` in its own `inject`.
 * @param lifetime - client plugin lifetime, independent of the settings surface.
 * @returns the callbacks the section and its cards are injected with.
 */
export function createModelsOperations(ctx: ClientContext, lifetime?: AbortSignal): ModelsOperations {
  // The dialog may close during the system-browser round trip. Own just the
  // pending completion in this client scope and never cache the sign-in URL.
  let attempt = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let enrolling = false
  const stop = (): void => {
    attempt++
    clearTimeout(timer)
    enrolling = false
  }
  lifetime?.addEventListener('abort', stop, { once: true })
  const request = async (action: string): Promise<string> => {
    const result = await ctx.remote.credentials.chatGPT(action)
    return result.ok ? result.value : 'failed'
  }
  return {
    stopEnrollment: stop,
    chatGPT: async (action, enable) => {
      if (lifetime?.aborted) return 'unavailable'
      if (action === 'status') return enrolling ? 'pending' : request(action)
      if (action === 'start' && enrolling) return 'pending'
      stop()
      const current = attempt
      const result = await request(action)
      if (current !== attempt) return 'idle'
      if (action !== 'start' || !enable || !result.startsWith('https://auth.openai.com/')) return result
      enrolling = true
      const deadline = Date.now() + 300_000
      const check = async (): Promise<void> => {
        if (current !== attempt) return
        const status = await request('status').catch(() => 'failed')
        if (current !== attempt) return
        if (status === 'pending' && Date.now() < deadline) {
          timer = setTimeout(() => { void check() }, 900)
          return
        }
        // The callback uses the revision read before login. A stale write
        // leaves the connected account available for an explicit retry.
        try {
          if (status === 'connected') await enable()
        } catch { /* The settings page offers manual activation on a failed write. */ }
        finally { if (current === attempt) stop() }
      }
      timer = setTimeout(() => { void check() }, 900)
      return result
    },
    storeCredential: async (ref, value) => {
      const response = await ctx.remote.credentials.set(ref, value)
      return response.ok ? undefined : response.error.message
    },
    removeCredential: async (ref) => {
      const response = await ctx.remote.credentials.unset(ref)
      return response.ok ? undefined : response.error.message
    },
    writeSettings: async (ns, ops, expectedRevision) => {
      const response = await ctx.remote.settings.mutate(ns, ops, expectedRevision)
      if (response.ok) return { kind: 'written', view: response.value }
      const { code, message } = response.error
      if (code === 'settings/conflict') return { kind: 'conflict', message }
      if (code === 'settings/rejected') return { kind: 'refused', message }
      return { kind: 'unconfirmed', message }
    },
    discoverModels: async (settingsNs, request) => {
      const response = await ctx.remote.llm.discoverModels(settingsNs, request)
      return response.ok
        ? { kind: 'found', models: response.value }
        : { kind: 'refused', message: response.error.message }
    },
  }
}
