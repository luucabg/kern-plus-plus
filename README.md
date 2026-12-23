# Kern++

English | [中文](README.zh.md)

A Windows desktop coding agent with a terminal, an integrated Chromium browser and a choice of model providers. Work in a repository, switch models in the same conversation and review the result beside the code.

**[Start on Windows](KERN.md#start-on-windows)** · [Models and accounts](KERN.md#models-and-accounts) · [Privacy and permissions](KERN.md#privacy-and-permissions) · [Build from source](KERN.md#build-from-source)

![Kern++ checking an inventory fix with the running application open in a shared browser tab](docs/assets/kern/browser.png)

In this run, DeepSeek reproduced three failing checks, changed one source file, passed all five checks and confirmed the count changed from 16 to 10 on the live page. A human prepared the local demo, shared the tab and approved the click. After a restart, GPT reviewed the same project and explained the result. The screenshots use an isolated development profile and synthetic data.

## Working in Kern++

- **Code and verify.** Open a workspace, inspect files, run tests and review edits. Standard mode offers coding tools, planning and subagents. Chat mode keeps the project tools out of the conversation.
- **Choose a model.** Connect an eligible ChatGPT plan through the official browser flow or configure a provider API. The reasoning control follows the selected model's capabilities.
- **Continue long tasks.** [Adaptive compaction](KERN.md#keeping-context-across-long-tasks) summarizes older history while protecting active reasoning and pending tool calls. Use `/compact` in an idle chat or switch to Standard in General settings.
- **Share a tab.** Share one visible page with a conversation. Choose Observe only, Ask first or Read links. Check highlighted controls before granting input. Press Esc to stop sharing.
- **Work with Windows apps.** Select an app and choose how much navigation to allow. Read its controls and follow the live view. Review sensitive actions individually and stop Computer Use from another window with **Ctrl+Alt+K** when available.

<details>
<summary>Review in the same conversation with a second provider</summary>

![A second provider checking the calculation against the shared page](docs/assets/kern/review.png)

</details>

<details>
<summary>Workspace, reasoning and account setup</summary>

![Kern++ workspace with shortcuts for Files, Terminal and Browser](docs/assets/kern/workspace.png)

![Model-specific reasoning levels in the composer](docs/assets/kern/reasoning.png)

![Models and accounts before any account is connected](docs/assets/kern/accounts.png)

</details>

## Project status

Windows x64 development preview. This repository distributes source code. There is no signed Kern++ installer. Start with a test project and review [what was verified and what remains open](KERN.md#verification).

Kern++ builds on [DeepSeek Harness 0.4.0-alpha.1](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.4.0-alpha.1) under the [MIT license](LICENSE). See the [original upstream README](UPSTREAM.md) for DSH documentation, contributors and citation information. Upstream installation commands and releases refer to DeepSeek Harness.
