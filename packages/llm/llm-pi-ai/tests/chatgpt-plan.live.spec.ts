/** Opt-in. Use only a ChatGPT plan connected in this app. Never print tokens or response bodies. */
import { join } from 'node:path'
import { it, vi } from 'vitest'
import LlmRuntime, { createUserMessage, createToolResultMessage, type Message } from '@deepseek-ai/dsh-llm'
import * as LlmPiAi from '@deepseek-ai/dsh-llm-pi-ai'
import { assemble } from './assemble.ts'
import { Context } from '@deepseek-ai/cordis'
import LocalCredentialProvider from '@deepseek-ai/dsh-credentials-local'
import { credentialStoreFrom } from '../src/auth.ts'
import { createModels } from '../src/models.ts'
import { resolveProfiles } from '../src/config.ts'

const home = process.env['KERN_ACCOUNT_HOME']
const enabled = process.platform === 'win32' && process.env['KERN_WINDOWS_VAULT'] === '1'
  && process.env['KERN_CHECK_CHATGPT'] === '1' && !!home

it.runIf(enabled)('checks the connected plan and preserves any returned ciphertext through a tool continuation', async () => {
  const ctx = new Context()
  let phase = 'profile'
  try {
    await ctx.plugin(LocalCredentialProvider, { path: join(home!, '.credentials.yaml'), watch: false })
    const credentials = credentialStoreFrom(ctx)
    const provider = resolveProfiles({ openai: { chatGPTOnly: true } }).get('openai')?.piProvider
    if (!provider || provider.auth.apiKey) throw Error()
    const models = createModels({ credentials })
    models.setProvider(provider)
    phase = 'plan grant'
    if ((await credentials.read('openai'))?.type !== 'oauth') throw Error()
    phase = 'official OAuth authorization'
    const signal = AbortSignal.timeout(20000)
    const access = (await models.getAuth('openai', { signal }))?.auth.apiKey
    if (!access) throw Error()
    phase = 'catalog'
    const response = await fetch('https://api.openai.com/v1/models', {
      headers: { authorization: 'Bearer ' + access }, cache: 'no-store', redirect: 'error', signal,
    })
    phase += ' HTTP ' + response.status
    if (!response.ok) throw Error()
    const data = await response.json() as { models: { slug: string; visibility: string; default_reasoning_level?: string; supported_reasoning_levels?: { effort: string }[] }[] }
    const available = data.models.filter(item => item.visibility === 'list')
    if (!available.length) throw Error()
    const candidate = available.find(m => models.getModel('openai', m.slug) && /^gpt-[a-zA-Z0-9.-]+$/u.test(m.slug))
    if (!candidate) throw Error()
    const model = candidate.slug
    console.log({ available: available.length, model, levels: candidate.supported_reasoning_levels?.map(i => i.effort),
      defaultLevel: candidate.default_reasoning_level })
    if (process.env['KERN_CHECK_CHATGPT_TOOL'] !== '1') return
    const send = globalThis.fetch
    let requests = 0
    let encrypted: string[] = []
    let received: string[] = []
    let replayMatched = false
    let completed = 0
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init)
      if (req.url === 'https://api.openai.com/v1/models' && req.method === 'GET') return send(req, { redirect: 'error' })
      if (req.url !== 'https://api.openai.com/v1/responses' || req.method !== 'POST' || ++requests > 2
        || req.headers.get('authorization') !== 'Bearer ' + access) throw Error()
      const body = await req.clone().json() as { include?: string[]; model: string; store: boolean; stream: boolean
        input: { type?: string; encrypted_content?: string }[] }
      if (!body.include?.includes('reasoning.encrypted_content') || body.model !== model || body.store !== false || body.stream !== true) throw Error()
      if (requests === 2) {
        replayMatched = JSON.stringify(encrypted) === JSON.stringify(
          body.input.flatMap(item => item.type === 'reasoning' && item.encrypted_content ? [item.encrypted_content] : []))
        if (!replayMatched) throw Error()
      }
      const result = await send(req, { redirect: 'error' })
      console.log({ request: requests, status: result.status })
      if (result.ok) {
        const events = (await result.clone().text()).split('\n').filter(line => /^data:\s*\{/u.test(line))
        const replies = new Set<string>()
        let withReasoning = false
        for (const event of events) {
          type Item = { type: string; encrypted_content?: string }
          const data = JSON.parse(event.slice(5)) as { type: string; item?: Item; response?: { output?: Item[] } }
          if (data.type === 'response.completed') completed++
          const items = data.type === 'response.completed' ? data.response?.output : data.item ? [data.item] : undefined
          for (const item of items ?? []) if (item.type === 'reasoning') {
            withReasoning = true
            if (item.encrypted_content) replies.add(item.encrypted_content)
          }
        }
        console.log({ completed, withReasoning, events: events.length, encrypted: replies.size })
        if (requests === 1) received = [...replies]
      }
      return result
    })
    await ctx.plugin(LlmRuntime)
    await ctx.plugin(LlmPiAi, { providers: { openai: { chatGPTOnly: true, reasoning: 'medium' } } })
    phase = 'account model selector'
    const offered = await ctx.llm.listModels('openai')
    const supported = available.filter(item => models.getModel('openai', item.slug)).map(item => item.slug)
    if (JSON.stringify(offered.map(item => item.id)) !== JSON.stringify(supported)) throw Error()
    console.log({ listed: offered.length, catalogOrder: true })
    const options = { provider: 'openai', model, signal: AbortSignal.timeout(85000), tools: [{
      name: 'lookup', description: 'Return the record for a positive numeric ticket.',
      parameters: { type: 'object', properties: { ticket: { type: 'integer' } }, required: ['ticket'], additionalProperties: false },
    }] }
    const prompt = createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text',
      text: 'Calculate this project schedule with parallel execution. A takes 4h, B takes 7h, C needs A and B then takes 5h, D needs A then takes 9h, E needs B then takes 8h, F needs C and D then takes 4h, G needs E and F then takes 3h. Use lookup exactly once with the earliest completion hour of G as the ticket number. Return only the quantity multiplied by the number of cases.' }] })
    phase = 'tool invocation'
    const first = await assemble(ctx, { ...options, messages: [prompt] })
    const call = first.message.content.find(b => b.type === 'tool-call')
    const state = first.message.source.kind === 'model' ? first.message.source.replayState as { blocks: { thinkingSignature?: string }[] } : undefined
    encrypted = state?.blocks.flatMap(b => {
      const value = b.thinkingSignature ? (JSON.parse(b.thinkingSignature) as { encrypted_content?: string }).encrypted_content : undefined
      return value ? [value] : []
    }) ?? []
    console.log({ kind: first.finish.kind, tool: call?.name === 'lookup', received: received.length, stored: encrypted.length })
    if (!call || call.name !== 'lookup' || JSON.parse(call.arguments).ticket !== 20 || JSON.stringify(encrypted) !== JSON.stringify(received)) throw Error()
    phase = 'restored continuation'
    const result = createToolResultMessage({ callId: call.id, content: [{ type: 'text', text: '{"quantity":17,"cases":6}' }], isError: false })
    const messages = JSON.parse(JSON.stringify([prompt, first.message, result])) as Message[]
    const second = await assemble(ctx, { ...options, messages })
    const correct = second.message.content.some(b => b.type === 'text' && b.text.trim() === '102')
    console.log({ kind: second.finish.kind, ciphertext: !received.length ? 'not-supplied' : replayMatched ? 'preserved' : 'lost', correct, requests })
    if (requests !== 2 || completed !== 2 || !replayMatched || !correct) throw Error()
  } catch {
    throw Error('Could not confirm ChatGPT access at ' + phase)
  } finally {
    vi.unstubAllGlobals()
    await ctx.fiber.dispose()
  }
}, 110000)
