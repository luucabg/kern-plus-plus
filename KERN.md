# Kern++ for Windows

## Start on Windows

On a prepared checkout, double-click **[Kern++.cmd](Kern%2B%2B.cmd)**. Keep the launcher open. On Windows the app’s close button hides the window. Launch it again to bring it back. For a fresh checkout, follow [Build from source](#build-from-source).

The desktop keeps the interface loaded at startup while the project rebuilds. To use a new build, wait for it to finish, choose **Application → Exit**, then open **Kern++.cmd** again.

If the workspace stays empty for ten seconds, choose **Reload workspace**. The button goes away if the client finishes loading. Opening the launcher again also rechecks an empty view before reloading it. A mounted session keeps its drafts. If the view still fails to open, choose **Application → Exit** and start Kern++ again. Keep your browser profile and workspace data in place.

1. Open a workspace. Start with a clean branch or a disposable copy. In **Standard mode**, choose **Read Only** to explore or **Workspace Write** for tasks that need local changes.
2. Open **Models & accounts**. Connect a provider and select a model from the composer. The adjacent reasoning control offers only the levels configured for that model. On a narrow panel, the controls collapse to icons.
3. Give the agent a success criterion and the project's test command. For example, ask it to reproduce a failing test, make the smallest appropriate change, rerun it and list any checks it skipped.
4. Use **Files** and **Terminal** to inspect the work. For a running web app, enter its local address in **Browser** and ask the agent to check it. Verify the site and model when Kern++ requests access.
5. Review the diff and the last completed action. If you quit Kern++ while a model is responding, reopen that conversation with an empty composer and choose **Continue generating** when offered. This starts a new turn and can consume quota. A deliberate **Stop**, a crash or an interrupted tool requires checking the workspace before sending a follow-up.

## Working on an existing codebase

In **Standard mode**, give Kern++ the expected behavior and a way to check it. For example, “Reproduce the reported issue, fix it, test a nearby case that should still work and report anything you could not verify.” The desktop applies three safeguards automatically.

- **Reading.** Long, contiguous source reads use occasional line markers. The model can ask for every line number when precision matters. The markers change how the selected window is presented. They do not remove source lines or increase the read limit.
- **Editing.** If the same unanchored block matches twice in the current patch region, preflight stops the patch and names two candidate lines. The agent can add unique context and retry. Always review changes that use explicit anchors.
- **Checking.** A passing command can hide a previous test failure. A note highlights recognized failure summaries even when the shell exits successfully. For a recognized assertion failure, the note asks the agent to check the contract or an independent example before changing the test. Repeated, identical pytest frames in the same complete output can reference their first occurrence. Exceptions and assertion differences remain visible. Review blocked tests separately and treat them as unverified.

## Search in the browser

Press **Ctrl+T** to open a tab and **Ctrl+L** to focus its address bar. Press **Enter** to visit an address or search Google. Use the magnifying glass to choose DuckDuckGo instead. Kern++ remembers the choice on this device. If a site asks for verification, complete it yourself or choose the other engine and submit your search again.

Suggestions use recent pages from the same conversation and browser profile. Choose one with the arrow keys and **Enter**, or press **Escape** to dismiss the list. Kern++ keeps this list in memory, omits query strings and fragments, and clears it when you close the conversation's last browser tab. Temporary tabs skip suggestions. Typing does not send queries to either search engine. The agent's web search tool has its own provider settings.

## Browser permissions

In **Settings → Browser**, choose how the agent gets access and which actions it can take. There is no 15-minute sharing timer. Use **Chat mode** to work on the web without project tools.

- **Ask once per chat** is the default. Ask the agent to inspect a visible page or open a site's home page. With **Read links**, **Open for this chat** opens a new Personal tab. Kern++ asks before contacting a new site and remembers your approval for that site, chat, model and profile until you quit. **Ask every time** asks again after the tab is hidden or you leave the site.
- **Site exceptions** override the default. Enter an exact origin such as `https://docs.example.com` or `http://localhost:3000`. Subdomains and other ports are separate. **Block** prevents agent access. You can still browse manually.
- **Always allow** lets the selected model read a visible Personal tab on request, including signed-in pages. With **Read links**, an explicit **Always allow** exception lets the agent open that site's home page without asking. The global default still asks once per chat before contacting a new site. Project tabs ask at least once per chat. Temporary tabs always ask.
- **Read links** permits reading, scrolling and opening eligible documentation and article links on the same origin. Kern++ navigates directly without running the link's click handler. Other clicks, typing and screenshots need approval. **Ask before clicks** reviews every click, text entry and screenshot. **Observe only** disables all three.

Press **Esc** or **Stop sharing** to interrupt pending requests and pause automatic access in the chat. Choose **Share with agent** to resume. Previous input cannot be undone. Site rules survive restarts. One-time approvals and chat grants do not.

## Models and accounts

| Connection | Setup and limits |
| --- | --- |
| ChatGPT | Choose **Continue with ChatGPT**, then finish in the system browser. Kern++ uses [official local authorization](https://developers.openai.com/siwc/token-sharing-open-source/) and the plan's [available models and direct inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference). No Codex installation or API key is required. One account can be active. Eligibility, credits and [preview limits](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) apply. |
| DeepSeek API | Enter a provider key in the application. Check the API pricing and the model ID before use. |
| Vultr | Select **Add model provider → Custom model API → Vultr**. Enter an inference key and choose **Create provider**. The built-in Flash 1214 free route requires a zero-price listing with no funding requirement before generation. Set limits at the provider. Other routes may charge. |
| Refuseless | Select **Add model provider → Custom model API → Refuseless** for [DeepSeek V4.1 Flash 1214 Abliterated](https://api.refuseless.com/models/deepseek-v4.1-flash-abliterated) (`deepseek-v4.1-flash-abliterated`). Enter a separate Refuseless key and choose **Create provider**. Requests use prepaid credits. [Reasoning](https://docs.refuseless.com/guides/reasoning) defaults to Low and also supports Off, High and Max. |
| Other APIs | Configure a compatible endpoint and the provider's exact model ID. Check its protocol, tool support, context length, pricing and reasoning options. A catalog entry alone does not establish support for all features. |

Changing the model keeps the visible conversation and tool history. **A new provider can receive that history**, including excerpts from files and past tool results. Start a new conversation if the history should stay with one provider. Check auxiliary models separately. The ChatGPT plan route has no paid API-key fallback.

The agent loop, permissions and session events come from [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). [PI](https://github.com/earendil-works/pi) adapters translate the conversation for each provider. A single loop keeps tool results and approvals in one place. A future engine can be evaluated against the same tasks before changing the desktop's interaction model.

The [Codex app server](https://developers.openai.com/codex/app-server/) is a useful reference for separating the UI from the agent lifecycle. Kern++ keeps account access in the provider layer and makes approvals a host responsibility. The coding prompt asks for a reproducible failure and an observed result, informed by [Claude Code's verification guidance](https://code.claude.com/docs/en/best-practices). [PI's compaction reference](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/compaction.md) informs the distinction between summarizing history and resuming unfinished work.

Private state is routed separately from visible text. The adapter binds it to the originating model and provider, with protocol and endpoint checks for newly recorded sessions. Older untagged history cannot establish endpoint identity. Start fresh when replacing an older provider or changing its account. No client can reconstruct private blocks a provider withheld or an interrupted stream never delivered.

## Understanding a slow response

Open **Usage** under the completed answer. If the button is hidden, choose **Detailed** under **Performance & usage** in Settings. The panel needs the complete turn history and at least one usable provider report.

- **Waiting for output** adds the waits for the first token of each request. That token can be reasoning or a tool call.
- **Generation** adds the time from each first token to its completed message. The speed includes all reported output, including reasoning. Tool execution is separate. If timing or usage is incomplete, some readings stay hidden.
- A **≥** marks a known minimum. If some attempts lack usage data, **Usage reported** shows how many contributed to the totals. Those turns omit cache percentages, timing and speed. A single breakdown can also have its own minimum. Cached input is part of the prompt. Reasoning is part of the output. Neither should be counted twice.

The speed in the composer covers the session. It pairs each measured output with that attempt’s own streaming time. The wait before a retry still contributes to elapsed time. These figures describe delivery at the client. A remote provider controls batching, accelerator capacity and speculative decoding.

After an unreported attempt, the session total is also a minimum. Detailed mode shows the measured buckets with **≥**. Compact mode hides the session cache rate. A failed request with placeholder zeros leaves the previous context reading in place until the next report.

## Keeping context across long tasks

**Settings → General → Context compaction** defaults to **Adaptive**. Use **Standard** for the original DSH summary with recent excerpts. To request a checkpoint in either mode, type `/compact` in an idle chat. The preference persists across restarts. A checkpoint changes what the model sees on the next step. The original conversation still exists on disk.

- **Adaptive** checks the destination model’s capacity, output allowance, current history and incoming messages before a step. It keeps recent exchanges in their original form when space allows. The summarizer receives older history and instructions to retain goals, corrections, decisions, changed files, actual checks, open errors and next steps. It can still miss a detail. Keep permanent project rules in the repository.
- **Cache and recovery.** Kern++ keeps the prompt prefix and tool definitions stable for the summary request when possible. A checkpoint changes later requests, so cache hits depend on the provider. If the summary input is too large, Adaptive first shortens long tool results in that request. It can then process smaller groups of complete exchanges. The rest stays available to the next step.
- **Long tool chains.** If there is no useful checkpoint left, Adaptive can shorten the middle of large, successful text results already read by a later step. It starts with the oldest and keeps the original in the session log. After a provider rejects the context, more than one result may be shortened before retrying.
- **Both modes** protect pending tool calls, unread results and active reasoning. If these alone exceed the window, the request can still fail. Choose a larger window or reduce the next input. Incorrect or missing provider metadata can affect when compaction starts. Check the context length of custom models. Summary calls use the configured summary model or the conversation route and can count against usage.

The policy builds on [DSH’s compaction engine](packages/compaction/compaction-basic/README.md). [Codex](https://github.com/openai/codex/blob/main/codex-rs/core/src/compact.rs) and [PI](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/compaction.md) informed the treatment of pending input and recent history. [Claude Code’s context guidance](https://code.claude.com/docs/en/how-claude-code-works) and [DeepSeek’s tool-call requirements](https://api-docs.deepseek.com/guides/thinking_mode/) informed the distinction between older evidence and the active reasoning sequence.

## Privacy and permissions

- **Storage.** The launcher uses `%LOCALAPPDATA%\KernPlusPlus\Home` for the agent and `%LOCALAPPDATA%\KernPlusPlus\Chromium` for Electron. Windows DPAPI protects the local credential file under your Windows account. Session history, reasoning, tool results and attachments are separate from that vault. Treat the home directory and its backups as sensitive.
- **Network.** The launcher disables DSH product telemetry and feedback uploads. Kern++ skips the upstream remote feature configuration request and keeps the local sign-in URL out of the launch console. Model calls, web requests, sign-in and provider catalog checks use external services. Standard mode uses relative local workspace paths in its working-directory and file-policy messages. Commands, project instructions, explicit extra roots and file contents can still reveal paths or secrets. Review your workspace, tools and provider selection.
- **Browser.** Personal shares a persistent Chromium profile across projects. Project separates browsing by workspace. Temporary uses an in-memory partition. **Restore page** revisits a saved address without starting a new agent share. Sites control session expiry. There is no separate password manager or import of personal Chrome credentials.
- **Sharing.** The current model can receive visible page content, and approved screenshots can include private information. Tool results stay in the conversation. Page loads can run site code. Sign-in, payment and sensitive controls have additional restrictions. Review [browser permissions](#browser-permissions) before allowing signed-in sites.
- **Forms.** The agent can request permission to fill an empty text input or text area. Review the text and target before allowing it. A click to submit requires separate approval. Pages can react to typing, including by saving a draft. After a click, Kern++ checks for an updated view. When the control signals that it is busy, the agent waits up to two seconds and reports an unresolved state instead of resubmitting. Some pages give no busy signal. Check the visible result before retrying.
- **Computer Use.** Grant access only to the intended Windows app. Accessibility text can reach the selected model. Choose **Plugins → Computer Use → Action permissions**. **Observe only** permits accessibility reads. **Ask first** also allows individual requests for input and screenshots. **Navigation** adds virtual pointer movement and supported Windows accessibility scroll actions without repeated prompts. Clicks, typing, system wheel events, screenshots and launching an app still require a decision. A remembered app grant does not authorize these actions.
- **Take control.** Press **Stop** in the conversation, or **Ctrl+Alt+K** on Windows to interrupt all active Computer Use turns. The global shortcut is registered only during those turns and can be unavailable if already in use. Changing action permissions also interrupts them. Stopping cannot undo actions already delivered. Shell permissions are separate. Avoid full access on untrusted projects.

## Build from source

The development build was checked on Windows x64 with Node 26.15.1, pnpm 11.28.5 and .NET SDK 10.0.405. The native capture builds use MSVC C++ and the Windows SDK. Run these commands from the repository root in a Developer PowerShell with the tools on PATH.

```powershell
$env:DSH_CLIENT_TITLE = 'Kern++'
pnpm.cmd install --frozen-lockfile
pnpm.cmd run build:artifacts
pnpm.cmd run build:check
pnpm.cmd --dir apps/desktop run prepare:primary-runtime
pnpm.cmd --dir packages/computer-use/cua-windows run build:native:x64
pnpm.cmd --dir packages/computer-use/app-cast run build:native
pnpm.cmd --dir apps/desktop run build:native
node apps/desktop/scripts/check-kern-vault.mjs
.\Kern++.cmd
```

The two C++ build steps above are the source path for capture. The development machine used the [pinned helper verifier](apps/desktop/scripts/prepare-kern-windows.ps1) instead. It accepts a directory containing the four signed Windows x64 native helpers and original `frame-forwarding.json` extracted from the [upstream 0.3.0-rc.5 Windows archive](https://download.deepseek.com/dsh-desk/bin/win-x64/stable/deepseek-harness-0.3.0-rc.5-win-x64.exe). It verifies the hashes, publisher and signatures before copying. The repository does not ship these binaries. The main source tree remains based on DSH 0.4.0-alpha.1.

## Verification

The table below covers synthetic tasks. The project trials later in this section use pinned public checkouts. Each result describes the tested configuration.

| Scenario | What was observed |
| --- | --- |
| Coding and recovery | In separate, narrowly scoped desktop workspaces, Astra and Flash 1214 each repaired duplicate reservations and passed six checks. Flash skipped the initial failing run in that scenario. After an interrupted request, the desktop restored its conversation and resumed with the three prior reasoning blocks and one empty field intact. |
| Standard mode with browser | DeepSeek used PowerShell, file tools and a shared tab in a running local app. Three checks failed initially. All five passed after one source file changed. With one approved click, it verified the page changed from 16 to 10 pending units. A human supplied the test server, shared the page and ran independent checks. |
| Provider change | After restart, the operator changed models in the same conversation and shared the restored page again. GPT-6.3 Astra inspected the source and page and confirmed the breakdown of 6, 4 and 0. The guarded outgoing requests carried the previous result. The checks found no matching private DeepSeek reasoning. Returning to DeepSeek preserved the tool history across both providers and restored its own reasoning fields. The model gave the same breakdown. |
| Protocols | Live Vultr requests included exact matching reasoning fields across tool calls when supplied. ChatGPT accepted streamed Responses requests with tools. Astra did not return encrypted reasoning in the checked calls, so encrypted replay has only local test coverage. Direct DeepSeek, Refuseless and SandBase inference remain unverified. |
| Context recovery | A forced overflow on synthetic history exercised a real summary and a resumed request after a JSON round trip. Flash 1214 on Vultr and Astra on ChatGPT each retained four target facts and returned the expected answer. The outgoing DeepSeek reasoning matched the original exactly. This checks transport and continuity. It cannot measure internal reuse or establish the maximum usable window. |
| Desktop compaction | With a local test provider, an automatic checkpoint left two streamed reasoning fields intact through restart. Manual `/compact` worked in both modes. The desktop restored the saved mode and checkpoint after exit. |
| Shared-tab controls | A scripted driver in the desktop app followed a local documentation link without invoking a page click handler, used fresh IDs from the returned viewport, and waited for approval on a report button and an empty field. Esc dismissed a pending click with no side effect. Observe only blocked input and scrolled a nested pane. |
| Windows Computer Use | A scripted driver in the desktop app exercised real Windows Forms controls, live preview, a screenshot, approved text and click input, a denied wheel action and a stop shortcut from another window. Accessibility scrolling advanced nine rows in a scrollable field. Applications can reject unsupported actions. Elevated windows and minimized capture need further validation. |

Useful offline checks include the [context recovery tests](packages/compaction/compaction-basic/tests/compaction-basic.spec.ts), [protocol round trips](packages/llm/llm-pi-ai/tests/protocol-roundtrip.spec.ts) and the [desktop browser tests](apps/desktop/tests/agent-browser.spec.ts). The [ChatGPT plan check](packages/llm/llm-pi-ai/tests/chatgpt-plan.live.spec.ts) and [Vultr replay check](packages/llm/llm-pi-ai/tests/vultr-replay.live.spec.ts) require explicit opt-in and network access. Never put credentials or browser profiles in the checkout.

### Paired coding trials · December 2026

Each row is a single live run on an isolated copy of the same starting project for that task. The first pair used **DeepSeek V4.1 Flash 1214** through Vultr Chat Completions. The second used **GPT-6.3 Astra** through ChatGPT. Both used medium reasoning, workspace writes, a 15-minute deadline and no additional permissions. We kept each harness’s own prompts, tools and sandbox. Cache state, transport latency and tool overhead differed.

| Model | Project | Harness | External groups | Submitted tests | Elapsed |
| --- | --- | --- | ---: | --- | ---: |
| Flash | Ticket desk | Kern++ | 8/8 | 7 passed | 559 s |
| Flash | Ticket desk | DSH | 7/8 | 6 passed | 668 s |
| Flash | Meter import | Kern++ | 8/8 | 13 passed | 900 s, timed out |
| Flash | Meter import | DSH | 8/8 | 7 passed | 900 s, timed out |
| Astra | Ticket desk | Kern++ | 8/8 | 6 passed | 203 s |
| Astra | Ticket desk | Codex | 8/8 | 6 passed | 136 s |
| Astra | Meter import | Kern++ | 8/8 | Failed | 171 s |
| Astra | Meter import | Codex | 8/8 | 9 passed | 139 s |

**What counted.** A complete result required the agent to finish on time, all eight independent behavior groups to pass and the submitted project suite to pass. The agents made all project edits. The operator ran the submitted suites and external checks afterward without repairing the code. These results cover two projects and cannot establish a general ranking.

- **Ticket desk.** The Node.js task covered concurrent updates, persistence, failed writes and browser drafts. The operator verified browser behavior in Chrome with a conflict and a failed request. DSH saved the note and recovered the draft. It missed a stricter display requirement in the check, which expected the saved note to stay visible after retry.
- **Meter import.** The Python task covered multi-file CSV imports, SQLite transactions, time zones, duplicates, rollback, diagnostics and dry runs. A corrected check excludes digits in paths and counts the first nonblank line after a blank header as line two. All submissions were measured with this correction. Kern++ with Astra hit a Windows temporary directory restriction. Its added tests failed independently on a stray quote inside an unquoted field. Kern++ with Flash recovered from a similar permission error and got its tests passing, but left temporary databases and timed out before delivering a final answer. DSH also recovered from the permissions problem and passed its tests but reached the same deadline. A separate probe after the trials found that all four submissions accepted a stray quote in an unquoted CSV field.
- **Follow-up.** The Windows shell tool now describes compatible test options. On four recorded Python error messages, referencing identical stacks reduced the model-facing text from 122,802 to 80,618 characters. Each message could be reconstructed exactly. This is a measurement of text size. The effect on task completion and token billing remains unmeasured.

We used the Kern++ build with the Windows interruption shortcut and [upstream DSH 0.4.0-alpha.1](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.4.0-alpha.1) through the SDK agent profile. In a checkout with full history, `git rev-parse ":/^Scope native navigation to approved controls and interrupt Computer Use from any Windows app"` identifies the exact Kern++ revision tested. Codex used the official CLI 0.180.0-alpha.5 with user configuration, web search, additional apps and subagents disabled. Setup failures excluded from scoring included two interrupted Kern++ ticket attempts during instrumentation setup and one read-only Codex import attempt before the Windows sandbox was provisioned. The scored runs kept the original deadlines.

### DeepSeek Flash 1214 · December 24

We ran three fresh synthetic projects on Windows through the SDK with the Standard coding preset. Each pair used the same starting commit, instructions from the user, seed, Vultr model route, tool names, medium effort with thinking enabled, 65,536 maximum output tokens per request and a 20-minute deadline per project. Each harness kept its own system prompt and tool descriptions. Runs were serial. Server load and cache state could vary.

| Harness | Graph planner | Concurrent cache | Schedule and CSV | Completed | Model requests | Input / cached | Output / reasoning | Total | Observed tok/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [DSH 0.4.0-alpha.1](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.4.0-alpha.1) | 8/8 | 7/8 | 8/8 | 2/3 | 26 | 398,468 / 301,632 | 25,090 / 11,121 | 26m 56s | 17.69 |
| Kern++ with range editing and experimental instructions | 8/8 | 7/8 | 8/8 | 2/3 | 22 | 330,587 / 243,328 | 25,850 / 12,330 | 30m 50s | 14.83 |

All six submissions preserved and passed the project tests, added regression tests and caught three subsequent faults per project. Both missed the same prewritten rule. If a loader threw synchronously, a second immediate call retried before the first caller could observe its rejection. Both correctly shared asynchronous rejections and retried after settlement. The task wording also admits an immediate retry after a synchronous throw. Under that interpretation both would pass.

**What changed.** On the first two projects, the build before range editing scored 16/16 with 17,057 output tokens. The experimental version scored 15/16 with 16,920. We retained the original coding instructions. A single run per version cannot isolate a prompt effect.

**What we verified.** Every nonempty tool-linked reasoning replay matched the original streamed data, including 54 of 54 in Kern++ and 76 of 76 in DSH. Kern++ used `reasoning_content`. DSH used an alias on this route. Exact transmission cannot establish internal reuse. The stream occupied 94% of elapsed time for Kern++ and 88% for DSH. Here the rate uses provider output less one token per response, divided by time between the first and last content-bearing chunks. The desktop uses message settlement as the end of the interval.

**Shorter edits.** None of the three tasks required the new range syntax. In a separate directed trial the model first supplied the exact block together with its line range, then retried with just the endpoints. The [updated edit tool](packages/fs/tool-fs/README.md) accepted the original call in a local desktop replay. A stale or incomplete read still fails. On 290 eligible replacements sampled from 50 upstream commits, the shortened arguments reproduced every file exactly. An offline tokenizer estimated 70,138 versus 54,294 tokens for those arguments alone. The extra schema also costs about 70 input tokens before caching. Whole-task savings have not been established.

### Field Notes · retained configuration

We ran a separate project after restoring the original coding instructions. Each harness implemented quoted search, Unicode matching, pagination, a terminal view and a JSON endpoint. Both passed **8/8** external groups, including 60 deterministic combinations, and caught all three injected regressions. Both adjusted their own test data or expectations after a failing run. The operator ran the external checks without editing either submission.

| Harness | Project tests | Requests | Input / cached | Output / reasoning | Exact reasoning replays | Elapsed | Observed tok/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| DSH 0.4.0-alpha.1 | 13/13 | 10 | 194,607 / 142,528 | 14,285 / 9,312 | 37/37 | 16m 26s | 15.18 |
| Kern++ | 14/14 | 9 | 179,212 / 133,184 | 15,682 / 11,131 | 29/29 | 14m 56s | 18.05 |

Kern++ generated 1,397 more tokens and finished 90 seconds sooner on this task. Observed delivery was faster. Neither run used the range syntax. One matched pair on a shared service cannot establish a general advantage. We keep this result separate from the three experimental pairs above.

To locate the original and retained configurations in a checkout with full history, run `git rev-parse ":/^Locate rejected desktop patch hunks without disclosing file contents"` and `git rev-parse ":/^Wait for workspace selection and an editable composer across locales"`.

### Real projects with Flash 1214

We asked DeepSeek V4.1 Flash 1214 to add subcommand aliases to [Click 8.5.1](https://github.com/pallets/click/tree/8.5.1) and heading ID prefixes to [Python-Markdown 3.11.4](https://github.com/Python-Markdown/markdown/tree/3.11.4). The operator prepared isolated checkouts with dependencies, set the task and ran independent checks after each attempt. The agents investigated, edited and ran their own commands without hints or repairs. The scored checks were fixed in advance and stayed outside the workspace.

Within each project we matched the task, tracked files, Vultr model route, seed, medium thinking and limits. Each run had up to 45 minutes and 65,536 tokens per response. The runner checked both limits before each request and stopped at 48 calls or 60,000 reported output tokens. The final call could cross the token threshold. Kern++ and [DSH](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.4.0-alpha.1) used Standard via the SDK with the same 31 tool names and [Chat Completions](https://api.vultrinference.com/docs/reference/create-chat-completion). Codex CLI 0.180.0-alpha.5.1 used [Vultr’s Codex integration](https://api.vultrinference.com/docs/integrations/codex) with Responses and its own tools. The runs used separate writable workspaces on the same Windows x64 client with 12 logical CPUs and Python 3.12.14, one at a time. Server hardware was unknown. Instructions, sandbox details, service load and cache state differed. The table summarizes local request counters and independent test reports. Raw sessions remain outside this repository.

| Project | Harness | Groups | Requests | Input / cached | Output / reasoning | Elapsed |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Click | DSH | 10/10 | 17 | 796,631 / 654,272 | 21,012 / 12,277 | 18m 20s |
| Click | Kern++ before | 10/10 | 26 | 1,687,647 / 1,428,736 | 26,189 / 16,982 | 28m 02s |
| Click | Kern++ after | 10/10 | 27 | 1,414,880 / 1,188,992 | 34,820 / 24,966 | 41m 07s |
| Click | Codex CLI | 10/10 | 35 | 1,816,408 / 1,671,360 | 31,134 / 19,158 | 21m 30s |
| Markdown | DSH | 12/12 | 46 | 3,112,926 / 2,957,120 | 42,387 / 28,016 | 27m 34s |
| Markdown | Kern++ after | 12/12 | 29 | ≥1,491,057 / ≥1,369,088 | ≥36,193 / ≥26,010 | 23m 11s |
| Markdown | Codex CLI | 12/12 | 39 | 2,006,869 / 1,895,680 | 47,278 / 37,363 | 26m 55s |

Cached and reasoning tokens are included in input and output respectively. Each row represents one attempt. We excluded one earlier Codex run on Click because the local measurement proxy incorrectly rejected a request while settling the preceding one.

**Click.** All four submissions passed the original 342 selected tests and their added tests. Each new test failed on the untouched tree. With one module excluded because it blocked collection, the broader run reproduced the same 27 failures and errors on all versions, including the original. A later cross-check found duplicate help entries in every implementation when a lazy group listed the same command twice. Some submitted tests also disagreed about completion order, which was unspecified.

For identical selected reads and pytest outputs from Kern++ after the changes, the two renderers produced 49,023 and 34,317 tokens respectively with the Flash tokenizer. This controlled comparison measures only the selected tool text. Across the two live Kern++ runs, total input fell by 16% and output rose by 33%. The latter run spent over 14 minutes generating the first patch and its reasoning. DSH used fewer input and output tokens than either Kern++ run on Click.

**Python-Markdown.** All three submissions passed the original suite with 111 skips, plus 10 new tests for Kern++ and Codex or 11 for DSH. Each new test failed on the untouched tree. In a separate cross-check, Kern++ and DSH passed each other’s tests and those written by Codex. Both independently caught the same issue in the Codex submission. An escaped heading ID gained the prefix, but an exact local link still pointed to the old ID.

Kern++ recovered from an interrupted stream and two HTTP 502s. The elapsed time includes all 29 requests. Only 26 returned usage. The ≥ figures are lower bounds and cannot establish a token advantage. On the three selected Markdown reads, the old and new formats used 22,425 and 18,311 tokens with the same source text.

**Continuity.** The updated Kern++ sent back all 340 expected reasoning fields on Click and 314 on Markdown. DSH sent back 103 and 948 respectively using a different field name. These are exact matches against prior streams, counting each appearance in a subsequent request. The measurements cannot establish how the server used that state. After the first Click request, all 26 subsequent calls in the updated Kern++ preserved the previous messages and tool definitions. Two still reported zero cached tokens. The model’s reasoning effort stayed at medium throughout.

**Repair after a failed test.** We also introduced a two-line regression in Click’s styled wrapping and kept its tests unchanged. We compared the updated build above with a follow-up that added a PowerShell stdin example and an assertion reminder. Both used 10 calls, independently reproduced the failure, restored the exact upstream file and passed 37 formatting tests and three independent checks. Output rose from 3,248 to 3,653 tokens. Both used valid multiline syntax and corrected a mistake in their own probe, so this pair does not establish a performance gain.

In a checkout with full history, `git rev-parse ":/^Report matched Flash 1214 trials and observed generation limits"` identifies the earlier build. Use `git rev-parse ":/^Keep long code reads precise and reject ambiguous desktop patches before writing"` for the one with grouped line markers, ambiguity checks and better test diagnostics. The follow-up is `git rev-parse ":/^Give Windows agents a multiline probe and check expectations after assertion failures"`.

### Next priorities

1. **Programming.** Validate larger existing repositories with real dependencies, long-running servers, migrations and end-to-end checks. Track which steps still require manual intervention.
2. **Autonomy and privacy.** Improve recovery from partial tool failures, review permissions across native apps, harden local history storage and review outstanding dependency advisories before installer distribution.
3. **Efficiency.** Examine long tool sequences, repeated instructions and cache misses under equivalent model and task conditions. Compare correctness first, then time and usage.
