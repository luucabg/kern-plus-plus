# Kern++ for Windows

## Start here

On the prepared Windows checkout, double-click **Kern++.cmd**. This opens a separate desktop profile in `%LOCALAPPDATA%\KernPlusPlus`. Keep the launcher running. The older Kern++ installation and DSH home are independent.

1. Choose a workspace. Start with a disposable project and check the permission selector before asking the agent to run a task.
2. Open **Models & accounts**. For a ChatGPT plan, choose **Continue with ChatGPT** and complete authorization in the system browser. The connector uses the [official local sign-in flow](https://developers.openai.com/siwc/token-sharing-open-source/). Eligible Responses requests depend on the plan and [preview limits](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations). The direct profile excludes API-key fallback. It does not read Codex credentials.
3. For Vultr, choose **Add model provider → Custom model API → Vultr**. Enter the inference key in the application and choose **Create provider**. The unchanged Flash 1214 preset starts at Medium. The free route checks for zero catalog prices and no funding requirement before each generation. Check your account limits separately. Other IDs and providers may incur charges.
4. Choose the model in the composer. Click the selected model and choose **Effort** to change it. Existing profiles keep their settings. **Models & accounts → Reasoning continuity** shows the scope of the checks below.
5. In the right panel, open **Browser**. Personal shares a persistent profile across projects. Project scopes it to one workspace. Temporary uses a fresh in-memory partition without a saved address. Switching clears the current document. Use **Restore page** to revisit a saved address. Search terms entered in the address bar can be sent to DuckDuckGo.

## What the live checks show

Two completed paired checks used `deepseek-v4.1-flash-1214:free` on Vultr via Chat Completions, Medium effort, a synthetic lookup tool and no project data. The harness streamed and assembled a real tool call, serialized and restored the conversation, then sent the tool result twice. The second continuation used an empty reasoning field as the control. Both restored runs returned the expected answer. Input counts include reported cache hits.

| Paired check | Exact characters replayed | Input with / empty | Output with / empty |
| --- | ---: | ---: | ---: |
| After fixing the gateway mapping | 179 | 418 / 369 | 17 / 38 |
| After enforcing provider and endpoint isolation | 204 | 439 / 369 | 16 / 26 |

The initial transport check had returned a correct answer despite a mismatch in the submitted reasoning. The corrected checks compare the outgoing field with the full assembled text in memory. Provider usage changed by 49 and 70 input tokens. This supports receipt and accounting. It cannot demonstrate how the model used those tokens internally. Cache state varied, order was fixed, and these checks establish neither a general multiplier nor a performance lead over upstream DSH.

| Route | Preserved state and evidence |
| --- | --- |
| DeepSeek native Messages | Local serialization tests for thinking blocks, ordered tool calls and signatures. [DeepSeek's thinking guide](https://api-docs.deepseek.com/guides/thinking_mode) also describes the tool continuation rules for Chat Completions. No direct live API result. |
| Vultr Flash 1214 | Live result above. The adapter repairs alternate reasoning fields for matching DeepSeek-compatible tool calls only. |
| SandBase | Catalog access worked. The catalog did not establish zero price or the exact 1214 ID. No inference was submitted. |
| OpenAI Responses | Local streaming and round-trip checks preserve supplied encrypted reasoning items and IDs. The ChatGPT desktop sign-in URL, PKCE listener and cancellation were checked. No completed account grant or live inference was tested. |
| Other Chat Completions and Messages routes | Local tests cover signed details, redacted blocks, cross-protocol tool pairs and return to the original model. Gateways can ignore or change fields. |

## Why one agent loop

The [upstream DSH engine](https://github.com/deepseek-ai/deepseek-harness) remains the reference for tool execution, session events, reasoning assembly, prefix binding and caching. Running a second agent loop would require reconciling two tool ledgers and permission systems. The [Codex client](https://github.com/openai/codex/blob/main/codex-rs/core/src/client.rs) and [login server](https://github.com/openai/codex/blob/main/codex-rs/login/src/server.rs) informed the separation of authentication and conversation state. The earlier Kern++ informed browser profile isolation, account setup and UI checks. No previous installation data was imported. See [LICENSE](LICENSE) for upstream licensing.

Only a matching model and provider receive private reasoning. Newly recorded endpoint fingerprints also isolate changes to a server or protocol under the same name. Older untagged history cannot prove endpoint identity. Use a fresh session before repointing legacy profiles or changing the account behind a provider. Visible messages and tool results travel with the conversation. Review them before switching providers, including auxiliary models.

Compaction retains an active reasoning and tool chain, including its adjacent user prompt. Older completed turns can be summarized. If the active turn alone exceeds the context window, pruning or a smaller task may still be necessary. Interrupted streams cannot restore state the provider never finished sending. Local tests cover overflow, JSONL recovery, and switching away and back. The live checks used a JSON round trip, separate from the disk recovery tests.

## Build and verification

Windows x64 development prerequisites include Node 26.15.1, pnpm 11.28.5 and .NET SDK 10.0.405. The native app-capture path also requires MSVC C++ tools. In PowerShell from a fresh checkout with those tools available, use the following commands.

```powershell
$env:DSH_CLIENT_TITLE = 'Kern++'
pnpm.cmd install --frozen-lockfile
pnpm.cmd run build:artifacts
pnpm.cmd run build:check
pnpm.cmd --dir apps/desktop run prepare:primary-runtime
pnpm.cmd --dir packages/computer-use/cua-windows run build:native:x64
node apps/desktop/scripts/check-kern-vault.mjs
.\Kern++.cmd
```

For offline protocol checks run `pnpm.cmd exec vitest run packages/llm/llm-pi-ai/tests/protocol-roundtrip.spec.ts`. The [live test](packages/llm/llm-pi-ai/tests/vultr-replay.live.spec.ts) is skipped unless both `KERN_CHECK_FREE_REPLAY=1` and `VULTR_INFERENCE_API_KEY` are set in the test process. It submits up to three requests after independent price checks. Keep secrets out of the repository.

## Limits and priorities

- **Privacy and stability.** The Windows launcher encrypts the credential store using current-user DPAPI. Session files retain sensitive tool results and reasoning locally and are outside that vault. Protect the home directory and backups. Kern++ Desktop blocks the upstream automatic DeepSeek session-log attachment. A repository-wide dependency audit still reports critical advisories for cross-spawn and Vite. Review reachability and update affected tooling before broader distribution.
- **Coding and account validation.** Verify a complete ChatGPT grant, actual model availability, account limits and long coding tasks on authorized accounts. A single OpenAI profile is supported here. Automatic account rotation is unavailable.
- **Browser and Computer Use.** Chromium persistence was checked across processes for persistent cookies and local storage. Sites control session expiry. There is no separate password manager. The Windows controller and animator built, but shared-texture capture needs the C++ toolchain for end-to-end testing. Manual browsing was verified separately from autonomous interaction.
- **Efficiency.** Compare longer tool chains with upstream DSH under matched settings before drawing throughput or token conclusions. This desktop preview has no signed installer. Upstream publishing workflows remain inactive in this private fork.
