/**
 * Model-facing literal edits use the execution host's atomic editText and optional policy guard.
 * Line ranges additionally require the version and complete text of a recent local read.
 * @module @deepseek-ai/dsh-tool-fs/src/edit
 */

import { modelPath } from './model-path.ts'
import type { Context } from '@deepseek-ai/cordis'
import { ToolArgsError, defineTool } from '@deepseek-ai/dsh-tools'
import { ESCALATION_SCHEMA_FIELDS } from '@deepseek-ai/dsh-sandbox'
import type { DiffCallView, DiffResultView, GenericCallView, ToolResult } from '@deepseek-ai/dsh-tools'
import type { ReadRanges } from './read-ranges.ts'
import type {} from '@deepseek-ai/dsh-fs'
import { computeHunkDiffs, diffsFromMeta } from './diff.ts'
import { remediateFsError } from './error.ts'
import { mutationResult } from './mutation-result.ts'
import type { CallFileSelection } from './exec-host.ts'
import type { FsSandboxController } from './sandbox.ts'

/** Validated `edit` arguments after defaulting. */
interface EditInput {
  filePath: string
  oldString: string
  newString: string
  replaceAll: boolean
}

/**
 * The `edit` tool's validated arguments: the base parameters plus the two
 * escalation fields, advertised only under a confining `ctx.fs` (absent from
 * the schema otherwise, so the validator rejects them before `execute`).
 */
interface EditToolArgs {
  file_path: string
  old_string: string
  new_string: string
  replace_all?: boolean
  line_range?: string
  sandbox_permissions?: string
  justification?: string
}

/**
 * Validate value constraints the schema DSL can't express: a non-blank
 * `file_path`, a non-empty `old_string`, and distinct text for literal edits.
 * Range edits compare the replacement with the expanded lines at execution.
 * @param args - the schema-validated raw tool arguments.
 * @returns the camelCased input with `replace_all` defaulted to false.
 */
export function parseEditArgs(args: EditToolArgs): EditInput {
  if (args.file_path.trim().length === 0) throw new ToolArgsError(['file_path must be a non-empty string'])
  if (args.old_string.length === 0) throw new ToolArgsError(['old_string must be a non-empty string'])
  if (args.line_range === undefined && args.old_string === args.new_string) throw new ToolArgsError(['old_string and new_string must differ'])
  return {
    filePath: args.file_path,
    oldString: args.old_string,
    newString: args.new_string,
    replaceAll: args.replace_all ?? false,
  }
}

/**
 * Format an edit success (single-match or replace-all) as a Claude-style model-facing message.
 * @param displayPath - the backend-resolved path shown to the model.
 * @param replaceAll - selects the all-occurrences wording over the single-replacement one.
 * @returns the confirmation sentence the model sees as the tool result.
 */
export function formatEditOutput(displayPath: string, replaceAll: boolean): string {
  return replaceAll
    ? `The file ${displayPath} has been updated. All occurrences were successfully replaced.`
    : `The file ${displayPath} has been updated successfully.`
}

/**
 * Register the `edit` tool and its system-prompt guidance with the same lifetime.
 * @param ctx - the plugin context; registrations are effects scoped to it, and execution uses the files of each call's execution host.
 * @param sandbox - the shared sandbox-escalation API (advertisement, mode stamping, denial mapping).
 * @param selection - the plugin's selection of each call's files.
 * @param ranges - optional local read windows for version-checked edits.
 */
export function applyEditTool(ctx: Context, sandbox: FsSandboxController, selection: CallFileSelection, ranges?: ReadRanges): void {
  ctx.tools.register(defineTool({
    name: 'edit',
    guidance: {
      order: 'TOOL_EDIT',
      text: 'Read a file before editing it unless you just created or edited it in this session.',
      retirement: 'The edit tool is no longer available. Its guidance no longer applies.',
    },
    description: 'Edit an existing UTF-8 text file by replacing literal text.',
    parameters: {
      file_path: {
        type: 'string', required: true,
        description: 'Path to edit, resolved by the filesystem backend. '
          + 'Provide `file_path` before `old_string` and `new_string` in the arguments.',
      },
      ...ranges ? {
        line_range: {
          type: 'string' as const,
          description: 'For a large local replacement, e.g. "10-35" inclusive in the latest read. Give old_string as just the first and last complete lines joined by a newline. Replaces all lines in that span. No replace_all or escalation.',
        },
      } : {},
      old_string: { type: 'string', required: true, description: ranges ? 'Literal text to replace, or both endpoint lines with line_range.' : 'Literal text to replace.' },
      new_string: { type: 'string', required: true, description: 'Literal replacement text. Use an empty string to delete the match.' },
      replace_all: { type: 'boolean', description: 'Replace all matches. Defaults to false; when false, old_string must appear exactly once.' },
      ...sandbox.escalationModes.length > 0 ? ESCALATION_SCHEMA_FIELDS.operation : {},
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          path: { type: 'string', required: true, description: 'Canonical absolute path in the filesystem execution world.' },
          before: { type: 'string', required: true },
          after: { type: 'string', required: true },
        },
      },
      render: (args, value) => [{
        type: 'text',
        text: formatEditOutput(modelPath(args.file_path, value.path), args.replace_all ?? false),
      }],
      presentationMeta: (_args, value) => ({
        path: value.path,
        diffs: computeHunkDiffs(value.path, value.before, value.after)
          .map(({ path, oldText, newText }) => ({ path, oldText, newText })),
      }),
    },
    host: 'bound',
    async execute(args: EditToolArgs, exec) {
      const input = parseEditArgs(args)
      let span
      if (args.line_range !== undefined) {
        if (!ranges || input.replaceAll || args.sandbox_permissions !== undefined || exec.host !== undefined) {
          throw new ToolArgsError(['line_range requires an enabled local edit without replace_all or escalation. Use a literal edit instead.'])
        }
        span = { ranges, range: args.line_range }
      }
      // Resolve the per-call sandbox policy (approved mode > session override
      // > backend default, plus the session cwd root) BEFORE anything executes.
      const policy = await sandbox.resolvePolicy('edit', args, exec)
      const files = await selection.files(exec)
      const target = await files.fs.resolve(input.filePath, files.resolveOptions)
      // Policy decisions and atomic provider failures share the model-facing remedy.
      let outcome
      try {
        const intent = await ctx.waterfall('fs/edit-intent', target, exec, () => undefined)
        const expanded = span?.ranges.expand(exec, target, span.range, input.oldString, intent?.version)
        const oldString = expanded?.oldString ?? input.oldString
        if (oldString === input.newString) throw new ToolArgsError(['The selected text already matches new_string.'])
        outcome = await files.fs.editText(
          target,
          { oldString, newString: input.newString, replaceAll: input.replaceAll },
          expanded ? { version: expanded.version } : intent,
          exec.signal,
          policy,
        )
      } catch (error: unknown) {
        // A sandbox denial becomes the shared [sandbox: …] marker (the model
        // recognizes it from bash); guarded mutation failures receive their
        // stable model-facing diagnostic; anything else passes through.
        throw remediateFsError(sandbox.mapError(error, policy), target.displayPath)
      }
      return mutationResult(ctx, files.fs, target, outcome, exec)
    },
    // Never show two endpoint lines as though they were the complete proposed removal.
    presentCall(args): DiffCallView | GenericCallView {
      if (typeof args.line_range === 'string') {
        return {
          card: 'generic', kind: 'edit', title: `Edit ${args.file_path} (lines ${args.line_range})`,
          locations: [{ path: args.file_path }], rawInput: args,
        }
      }
      return {
        card: 'diff',
        title: `Edit ${args.file_path}`,
        diffs: [{ path: args.file_path, oldText: args.old_string || null, newText: args.new_string }],
        locations: [{ path: args.file_path }],
      }
    },
    // Applied metadata replaces the call-time snippet; errors or malformed replay metadata use
    // the generic result rendering.
    presentResult(args, result: ToolResult): DiffResultView | undefined {
      if (result.isError) return undefined
      const diffs = diffsFromMeta(result.meta)
      if (diffs === undefined) return undefined
      return { card: 'diff', title: `Edit ${args.file_path}`, diffs }
    },
  }))
}
