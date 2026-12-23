/** Model entitlements for a local, OAuth-only ChatGPT connection. */
import { createHash } from 'node:crypto'
import type { Api, CredentialStore, Model, Models, ModelThinkingLevel } from '@earendil-works/pi-ai'
import { LlmError } from '@deepseek-ai/dsh-llm'
import { THINKING_LEVELS } from './catalog.ts'

/** One account's public model capabilities. No response body or access token survives discovery. */
export interface ChatGPTListing {
  identity: string
  models: readonly Model<Api>[]
  defaults: ReadonlyMap<string, ModelThinkingLevel>
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function listing(body: unknown, models: Models, identity: string): ChatGPTListing {
  if (!object(body) || !Array.isArray(body['models'])) {
    throw new LlmError('Unexpected ChatGPT model catalog. Reconnect under Models & accounts.', 'MALFORMED_RESPONSE')
  }
  const offered = new Map<string, Model<Api>>()
  const defaults = new Map<string, ModelThinkingLevel>()
  for (const row of body['models']) {
    if (!object(row) || row['visibility'] !== 'list' || typeof row['slug'] !== 'string') continue
    const id = row['slug']
    const base = models.getModel('openai', id)
    if (!base || base.api !== 'openai-responses' || base.baseUrl !== 'https://api.openai.com/v1' || offered.has(id)) continue
    // Keep pi-ai's per-model protocol compatibility. Only accept metadata, never remote prompts,
    // host settings, tool definitions, executable code or URLs from the account catalog.
    const name = row['display_name']
    const window = row['context_window']
    const modalities = row['input_modalities']
    const input = Array.isArray(modalities) ? base.input.filter(value => modalities.includes(value)) : base.input
    if (!input.includes('text')) continue
    const model: Model<Api> = {
      ...base, input,
      ...typeof name === 'string' && name.trim() && name.length <= 120 ? { name: name.trim() } : {},
      ...typeof window === 'number' && Number.isSafeInteger(window) && window > 0 ? { contextWindow: window } : {},
    }
    const levels = row['supported_reasoning_levels']
    if (Array.isArray(levels) && levels.length > 0) {
      const supported = new Set(levels.flatMap(level => object(level) ? [level['effort']] : []))
      const map = { ...base.thinkingLevelMap }
      for (const level of THINKING_LEVELS) {
        const wire = base.thinkingLevelMap?.[level] ?? (level === 'off' ? 'none' : level)
        map[level] = supported.has(wire) ? wire : null
        if (supported.has(wire) && wire === row['default_reasoning_level']) defaults.set(id, level)
      }
      model.thinkingLevelMap = map
      model.reasoning = THINKING_LEVELS.some(level => level !== 'off' && map[level] != null)
    }
    offered.set(id, model)
  }
  return { identity, models: [...offered.values()], defaults }
}

async function fetchModels(access: string, models: Models, identity: string): Promise<ChatGPTListing> {
  try {
    const response = await fetch('https://api.openai.com/v1/models', {
      headers: { authorization: 'Bearer ' + access }, cache: 'no-store', credentials: 'omit',
      redirect: 'error', signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new LlmError(`ChatGPT model catalog unavailable (HTTP ${response.status}). Check your plan or reconnect.`, 'TRANSPORT')
    }
    return listing(await response.json(), models, identity)
  } catch (error) {
    if (error instanceof LlmError) throw error
    throw new LlmError('Could not load the ChatGPT model catalog. Check the connection and retry.', 'TRANSPORT')
  }
}

/** Cache public descriptors per grant. A logout, refresh or account switch invalidates the lookup. */
export class ChatGPTCatalog {
  private cached?: { key: string; until: number; request: Promise<ChatGPTListing> }

  constructor(private readonly models: Models, private readonly read: CredentialStore['read']) {}

  /**
   * Recheck the grant after SDK credential resolution and before dispatch.
   * @param expected - listing that identified the original ChatGPT grant.
   */
  async assertCurrent(expected: ChatGPTListing): Promise<void> {
    const current = await this.read('openai')
    if (current?.type !== 'oauth' || typeof current['clientId'] !== 'string'
      || createHash('sha256').update(current['clientId']).digest('hex') !== expected.identity
      || !Array.isArray(current['scopes']) || !current['scopes'].includes('chatgpt.tokens.use.direct')
      || createHash('sha256').update(current.access).digest('hex') !== this.cached?.key
      || await this.cached.request !== expected) {
      throw new LlmError('ChatGPT connection changed. Select the model again.', 'MISSING_CREDENTIAL')
    }
  }

  /**
   * Resolve the models available through a direct ChatGPT grant.
   * @param signal - cancellation of this caller, independent of concurrent first loads.
   * @returns the current listing or undefined without a usable connection.
   */
  async list(signal?: AbortSignal): Promise<ChatGPTListing | undefined> {
    signal?.throwIfAborted()
    const result = await this.models.getAuth('openai', signal ? { signal } : {})
      .catch(() => undefined)
    signal?.throwIfAborted()
    const access = result?.auth.apiKey
    if (!access || result.source !== 'OAuth') {
      delete this.cached
      return undefined
    }
    const grant = await this.read('openai')
    if (grant?.type !== 'oauth' || grant.access !== access || typeof grant['clientId'] !== 'string'
      || !Array.isArray(grant['scopes']) || !grant['scopes'].includes('chatgpt.tokens.use.direct')) {
      delete this.cached
      return undefined
    }
    const key = createHash('sha256').update(access).digest('hex')
    if (this.cached?.key !== key || this.cached.until <= Date.now()) {
      const identity = createHash('sha256').update(grant['clientId']).digest('hex')
      const request = fetchModels(access, this.models, identity)
      this.cached = { key, until: Date.now() + 180_000, request }
      void request.catch(() => { if (this.cached?.request === request) delete this.cached })
    }
    const current = this.cached
    const resultList = await current.request
    signal?.throwIfAborted()
    return this.cached === current ? resultList : undefined
  }
}
