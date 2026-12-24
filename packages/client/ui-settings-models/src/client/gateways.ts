/** Public Chat Completions presets. No endpoint inherits another provider's credentials. */
import type { ModelDraft } from './ModelListEditor.tsx'

interface GatewayPreset {
  name: string
  endpoint: string
  hint: string
  model?: ModelDraft
  effort?: string
}

const vultrFlash: ModelDraft = {
  id: 'deepseek-v4.1-flash-1214:free', name: 'DeepSeek V4.1 Flash 1214 · Free',
  contextWindow: 1048576, maxTokens: 65536,
  reasoningEfforts: { off: null, minimal: 'minimal', low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' },
  compat: { thinkingFormat: 'deepseek', supportsReasoningEffort: true, supportsDeveloperRole: false,
    requiresThinkingAsText: false, requiresReasoningContentOnAssistantMessages: true },
}

// https://docs.refuseless.com/api/models
// This gateway uses reasoning_effort even for Off. The native DeepSeek thinking toggle is different.
const refuselessFlash: ModelDraft = {
  id: 'deepseek-v4.1-flash-abliterated',
  name: 'DeepSeek V4.1 Flash 1214 Abliterated',
  input: ['text', 'image'],
  contextWindow: 1048576,
  maxTokens: 131072,
  reasoningEfforts: { off: 'off', low: 'low', high: 'high', max: 'max' },
  compat: {
    thinkingFormat: 'openai',
    supportsReasoningEffort: true,
    supportsDeveloperRole: false,
    supportsStore: false,
    maxTokensField: 'max_tokens',
    requiresThinkingAsText: false,
    requiresReasoningContentOnAssistantMessages: true,
  },
}

/** Billing and replay limits also apply when editing an existing Refuseless connection. */
export const refuseless: GatewayPreset = {
  name: 'Refuseless',
  endpoint: 'https://api.refuseless.com/v1',
  hint: 'Refuseless uses prepaid API credits. Reasoning continuity between tool calls is unverified.',
  model: refuselessFlash,
  effort: 'low',
}

/** Suggested connections in the custom provider form. */
export const gatewayPresets: readonly GatewayPreset[] = [
  {
    name: 'Vultr',
    endpoint: 'https://api.vultrinference.com/v1',
    hint: 'Kern++ checks pricing on the free route before each request. Other IDs may incur charges.',
    model: vultrFlash,
    effort: 'medium',
  },
  refuseless,
  {
    name: 'SandBase',
    endpoint: 'https://api.sandbase.ai/v1',
    hint: 'SandBase may charge for requests. Preservation of reasoning between tool calls is unverified.',
  },
]
