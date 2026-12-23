/** A free alias must still be free when the request is sent. Never send a credential or prompt to discovery. */
import { LlmError } from '@deepseek-ai/dsh-llm'

/**
 * Refuse generation if the official public catalog cannot confirm a free route.
 * @param base - inference API base to verify.
 * @param model - exact free model alias.
 * @param tools - whether this request requires tool support.
 * @param signal - cancellation for the caller's check.
 */
export async function verifyVultrPrice(base: string, model: string, tools: boolean, signal: AbortSignal): Promise<void> {
  const fail = (): never => {
    throw new LlmError('Vultr did not confirm a free route with the requested capabilities. No prompt was sent.', 'INVALID_CONFIG')
  }
  if (base !== 'https://api.vultrinference.com/v1') return fail()
  try {
    const response = await fetch(base + '/models?format=openrouter', {
      redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    })
    if (!response.ok) return fail()
    const result = await response.json() as {
      data: {
        id: string
        pricing: Record<string, unknown>
        requires_funding?: boolean
        supported_parameters: string[]
      }[]
    }
    const matches = result.data.filter(entry => entry.id === model)
    const route = matches[0]
    if (matches.length !== 1 || route === undefined || route.requires_funding !== false
      || route.pricing['prompt'] === undefined || route.pricing['completion'] === undefined
      || !Object.values(route.pricing).every(cost => typeof cost === 'string' && /^0+(?:\.0+)?$/u.test(cost))
      || (tools && !route.supported_parameters.includes('tools'))) return fail()
  } catch {
    signal.throwIfAborted()
    return fail()
  }
}
