import type { Context as PiContext } from '@earendil-works/pi-ai'

type WireAssistant = {
  role?: string
  tool_calls?: { id?: string }[]
  reasoning?: unknown
  reasoning_text?: unknown
  reasoning_content?: unknown
  reasoning_details?: unknown
  reasoning_opaque?: unknown
}

/**
 * Some gateways stream an alternate reasoning field but require reasoning_content on
 * continuation. Match the exact originating route and ordered call ids. Never guess by turn
 * position, use a foreign message, flatten encrypted reasoning or mutate the saved transcript.
 * @param context - request history filtered for the selected route.
 * @param provider - destination provider.
 * @param model - exact destination model.
 * @param mode - restore a DeepSeek trace by call ID, or only move an existing unambiguous alias.
 * @returns a transformation for tool calls and plain aliases emitted on the same assistant message.
 */
export function deepSeekToolReplay(
  context: PiContext, provider: string, model: string, mode: 'deepseek' | 'alias',
): (payload: unknown) => unknown {
  const traces = new Map<string, string | undefined>()
  for (const message of context.messages) {
    if (message.role !== 'assistant') continue
    const calls = message.content.filter(block => block.type === 'toolCall').map(block => block.id)
    if (!calls.length) continue
    const key = JSON.stringify(calls)
    if (traces.has(key) || message.provider !== provider || message.model !== model || message.api !== 'openai-completions') {
      traces.set(key, undefined)
      continue
    }
    const blocks = message.content.filter(block => block.type === 'thinking')
    const clear = blocks.every(block => !block.redacted) ? blocks.map(block => block.thinking).join('') : undefined
    traces.set(key, clear)
  }
  return (payload: unknown): unknown => {
    const body = payload as { messages?: WireAssistant[] }
    if (!Array.isArray(body.messages)) return payload
    const messages = body.messages.map((message) => {
      if (message.role !== 'assistant' || message.reasoning_opaque !== undefined || message.reasoning_details !== undefined) return message
      const candidate = message.reasoning ?? message.reasoning_text
      const alias = typeof candidate === 'string' && (message.reasoning === undefined || message.reasoning_text === undefined)
        ? candidate : undefined
      // An opt-in gateway may only move a field already present on this exact message.
      if (mode === 'alias' && (message.reasoning_content !== '' || !alias)) return message
      let trace: string | undefined
      if (message.tool_calls?.length) {
        trace = traces.get(JSON.stringify(message.tool_calls.map(call => call.id)))
        if (mode === 'alias' && alias !== trace) return message
      } else if (context.tools?.length && message.reasoning_content === '') {
        trace = alias
      }
      if (!trace || message.reasoning_content === trace) return message
      const repaired = { ...message, reasoning_content: trace }
      if (repaired.reasoning === trace) delete repaired.reasoning
      if (repaired.reasoning_text === trace) delete repaired.reasoning_text
      return repaired
    })
    return { ...body, messages }
  }
}
