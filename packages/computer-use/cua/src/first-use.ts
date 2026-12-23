/** Shared Host/Client identity and discriminator for the one-time Computer Use introduction notice. */
import type { AskUserQuestionItem } from '@deepseek-ai/dsh-user-questions/types'

/** Question identifier for the one-time Computer Use introduction before the first application selection. */
export const CUA_FIRST_USE_QUESTION_ID = 'cua-first-use'

/** Fixed acknowledgement option label for the first-use notice. */
export const CUA_FIRST_USE_ACK = 'Got it'

const LEAD = 'Choose which apps Kern++ can read and control.'
const REST = 'Approve apps individually. Window text and screenshots may reach your selected model. Some actions can change window focus. Taking over your mouse or keyboard requires separate approval. Use Stop in the conversation to halt the task. Manage permissions in Plugins → Computer Use.'

/** Host-owned first-use notice payload; ordinary model questions cannot supply `detail`. */
export const CUA_FIRST_USE_QUESTION = {
  id: CUA_FIRST_USE_QUESTION_ID,
  question: 'New feature: computer use',
  detail: `${LEAD} ${REST}`,
  options: [{ label: CUA_FIRST_USE_ACK }],
} as const

/** Notice `detail` a macOS Host sends; it adds the system permissions the user grants in the plugin settings. */
export const CUA_FIRST_USE_MACOS_DETAIL = `${LEAD} Computer use needs the Accessibility and Screen Recording permissions. Open Plugin settings and grant them before you start. ${REST}`

/**
 * Check whether a pending user question is the Host-emitted Computer Use first-use notice.
 * Requires one of the exact host-only `detail` texts and the fixed single option so model-supplied questions
 * reusing `cua-first-use` keep their ordinary renderer and answer handling.
 * @param item Candidate question item.
 * @returns True only for the Host-emitted Computer Use first-use notice.
 */
export function isCuaFirstUseQuestion(
  item: Pick<AskUserQuestionItem, 'id' | 'question' | 'detail' | 'options' | 'multiSelect' | 'intent'>,
): boolean {
  return item.id === CUA_FIRST_USE_QUESTION_ID
    && item.intent === undefined
    && item.multiSelect !== true
    && item.question === CUA_FIRST_USE_QUESTION.question
    && (item.detail === CUA_FIRST_USE_QUESTION.detail || item.detail === CUA_FIRST_USE_MACOS_DETAIL)
    && item.options?.length === 1
    && item.options[0]?.label === CUA_FIRST_USE_ACK
}
