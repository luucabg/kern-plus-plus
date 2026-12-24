/** Constant-size continuation eligibility over the complete durable Session. */
import type {} from './types.ts'
import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import type { SessionSeq } from '@deepseek-ai/dsh-session/types'
import { brandNumber } from '@deepseek-ai/dsh-brand'
import { z } from 'zod'

// Explicit manual requests use a fixed product policy, independent of automatic retry configuration.
const CONTINUABLE_FAILURES: ReadonlySet<string> = new Set([
  'RATE_LIMIT', 'SERVER', 'TIMEOUT', 'TRANSPORT', 'EMPTY_RESPONSE', 'STREAM_CLOSED', 'INVALID_TOOL_ARGUMENTS',
])

const endingSchema = z.number().int().nonnegative().transform(brandNumber<SessionSeq>).nullable()
const stateSchema = z.object({
  admitted: z.boolean(),
  settlement: z.enum(['attempt', 'partial']).nullable(),
  ending: endingSchema,
})

/** Recoverable manual-continuation facts over admitted user input and empty retry messages. */
export type ContinuationState = z.infer<typeof stateSchema>

const EMPTY: ContinuationState = { admitted: false, settlement: null, ending: null }

/** An explicit continuation requires admitted human input and a settled model request. */
export const continuationProjectionDefinition = {
  key: 'conversationContinuation',
  stateVersion: 5,
  stateSchema,
  init: (): ContinuationState => EMPTY,
  apply: (state, event) => {
    switch (event.type) {
      case 'turn/start':
        return EMPTY
      case 'step/start':
      case 'tool/call':
      case 'tool/result':
        return state.settlement === null ? state : { ...state, settlement: null }
      case 'assistant/message': {
        const partial = event.surfaceOp === 'append' && event.data.interrupted === true
          && !event.data.message.content.some(block => block.type === 'tool-call')
        const settlement = partial ? 'partial' : null
        return state.settlement === settlement ? state : { ...state, settlement }
      }
      case 'user/message':
        return !state.admitted && event.surfaceOp === 'append'
          && ((event.data.source.kind === 'user' && event.data.content.length > 0)
            || (event.data.source.kind === 'retry' && event.data.content.length === 0))
          ? { ...state, admitted: true } : state
      case 'assistant/attempt':
        return state.settlement === 'attempt' ? state : { ...state, settlement: 'attempt' }
      case 'turn/end': {
        const { reason } = event.data
        const failure = reason.kind === 'error' && CONTINUABLE_FAILURES.has(reason.error.code) && state.settlement === 'attempt'
        // A graceful shutdown settles the stream as an attempt or a partial reply.
        // User stops, crashes with unknown tool outcomes and active tools stay ineligible.
        const shutdown = reason.kind === 'aborted' && reason.reason.kind === 'disposed' && state.settlement !== null
        const ending = state.admitted && (failure || shutdown) ? event.seq : null
        return ending === null ? EMPTY : { ...EMPTY, ending }
      }
      default:
        return state
    }
  },
  wire: {
    viewSchema: endingSchema,
    view: (state: ContinuationState) => state.ending,
  },
} satisfies ProjectionDefinition<'conversationContinuation', ContinuationState>
