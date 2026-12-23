/** Explicitly opt-in, synthetic, free-only. Never print the conversation, reasoning, credentials or raw errors. */
import { expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime, { createToolResultMessage, createUserMessage, type Message, type TokenUsage } from '@deepseek-ai/dsh-llm'
import * as LlmPiAi from '@deepseek-ai/dsh-llm-pi-ai'
import { assemble } from './assemble.ts'

// pi-ai inputTokens is uncached. Include cache hits and writes in the paired comparison.
function fullInput(usage?: TokenUsage): number | undefined {
  if (!usage) return undefined
  return usage.totalTokens === undefined
    ? usage.inputTokens + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0)
    : usage.totalTokens - usage.outputTokens
}

const model = 'deepseek-v4.1-flash-1214:free'
const endpoint = 'https://api.vultrinference.com/v1'
const enabled = process.env['KERN_CHECK_FREE_REPLAY'] === '1' && !!process.env['VULTR_INFERENCE_API_KEY']

it.runIf(enabled)('measures a real streamed Vultr tool continuation against an empty-reasoning control', async () => {
  const ctx = new Context()
  const send = globalThis.fetch
  let original = ''
  let phase = 'registration'
  const sent: boolean[] = []
  let priceChecks = 0
  let requests = 0
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init)
    if (req.url === endpoint + '/models?format=openrouter' && req.method === 'GET') {
      priceChecks++
    } else if (req.url === endpoint + '/chat/completions' && req.method === 'POST') {
      requests++
      const body = await req.clone().json() as { model: string; messages: {role: string; reasoning_content?: string}[] }
      if (requests > 3 || priceChecks !== requests || body.model !== model) throw Error('unapproved route')
      if (requests > 1) {
        const previous = body.messages.find(message => message.role === 'assistant')
        sent.push(previous?.reasoning_content === original)
        console.log({ request: requests, fields: Object.keys(previous ?? {}), exact: sent.at(-1), chars: previous?.reasoning_content?.length })
      }
    } else throw Error('unexpected destination')
    return send(req, { redirect: 'error' })
  })
  try {
    await ctx.plugin(LlmRuntime)
    await ctx.plugin(LlmPiAi, { providers: { vultr: {
      api: 'openai-completions', baseURL: endpoint, apiKeyEnv: 'VULTR_INFERENCE_API_KEY',
      reasoning: 'medium', models: [{ id: model, contextWindow: 1048576, maxTokens: 65536,
        reasoningEfforts: { off: null, minimal: 'minimal', low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' },
        compat: { thinkingFormat: 'deepseek', supportsReasoningEffort: true, supportsDeveloperRole: false,
          requiresThinkingAsText: false, requiresReasoningContentOnAssistantMessages: true } }],
    } } })
    const options = { provider: 'vultr', model, maxTokens: 1200, signal: AbortSignal.timeout(170000), tools: [{
      name: 'lookup', description: 'Get an integer for the given key.',
      parameters: { type: 'object', properties: { key: { type: 'number' } }, required: ['key'] },
    }] }
    const prompt = createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text',
      text: 'Call lookup exactly once with the smallest positive integer divisible by 8, 9 and 5. Then return only its result plus 7.' }] })
    phase = 'first stream'
    const first = await assemble(ctx, { ...options, messages: [prompt] })
    const call = first.message.content.find(b => b.type === 'tool-call')
    original = first.message.content.map(b => b.type === 'reasoning' ? b.text : '').join('')
    console.log({ first: first.finish.kind, reasoningPresent: original.length > 0, tokens: first.usage?.outputTokens, chars: original.length })
    if (!call || !original || JSON.parse(call.arguments).key !== 360) throw Error('no valid trace')
    const result = createToolResultMessage({ callId: call.id, content: [{ type: 'text', text: '35' }], isError: false })
    const saved = JSON.stringify([prompt, first.message, result])
    const history = JSON.parse(saved) as Message[]
    phase = 'restored continuation'
    const second = await assemble(ctx, { ...options, messages: history })
    const correct = second.message.content.some(b => b.type === 'text' && b.text.trim() === '42')
    console.log({ restored: second.finish.kind, correct, exactReplay: sent[0], cached: second.usage?.cacheReadTokens, input: fullInput(second.usage), output: second.usage?.outputTokens })
    expect(correct && sent[0] && JSON.stringify(history) === saved).toBe(true)
    phase = 'empty reasoning control'
    const control = JSON.parse(saved) as Message[]
    for (const message of control) {
      if (message.role !== 'assistant') continue
      for (const block of message.content) if (block.type === 'reasoning') block.text = ''
    }
    const third = await assemble(ctx, { ...options, messages: control })
    const delta = (fullInput(second.usage) ?? 0) - (fullInput(third.usage) ?? 0)
    console.log({ control: third.finish.kind, cached: third.usage?.cacheReadTokens, input: fullInput(third.usage), output: third.usage?.outputTokens, delta, priceChecks })
    expect(priceChecks === 3 && sent[1] === false && third.usage !== undefined && delta > 0).toBe(true)
  } catch {
    throw Error('Replay not confirmed during ' + phase)
  } finally {
    vi.unstubAllGlobals()
    await ctx.fiber.dispose()
  }
}, 175000)
