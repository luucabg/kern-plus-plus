# Kern++

[English](README.md) | 中文

Kern++ 是一款适用于 Windows 的桌面编程智能体，提供终端、内置 Chromium 浏览器和多个模型提供商。你可以在仓库中工作，在同一段对话里切换模型，并对照代码查看运行结果。

**[在 Windows 上启动](KERN.md#start-on-windows)** · [模型与账户](KERN.md#models-and-accounts) · [隐私与权限](KERN.md#privacy-and-permissions) · [从源码构建](KERN.md#build-from-source)

![Kern++ 在共享标签页中运行应用并核对库存修复结果](docs/assets/kern/browser.png)

本次演示中，DeepSeek 复现了三项检查失败，修改了一个源文件，通过全部五项检查，并确认页面上的数值从 16 变为 10。操作人员准备了本地演示环境，共享标签页并批准点击。重启后，GPT 审查了同一个项目并解释了结果。截图使用独立的开发配置和合成数据。

## 使用 Kern++

- **编写和验证代码。** 打开工作区、检查文件、运行测试并审查修改。Standard 模式提供编程工具、规划和子智能体。Chat 模式不向模型提供项目工具。
- **选择模型。** 通过官方浏览器流程连接符合条件的 ChatGPT 方案，或配置提供商的 API。推理选项会随所选模型的能力而变化。
- **继续长任务。** [自适应压缩](KERN.md#keeping-context-across-long-tasks)汇总较早的历史，同时保留当前的推理和待完成的工具调用。可以在空闲对话中使用 `/compact`，或在 General 设置中切换到 Standard。
- **共享标签页。** 向当前对话共享一个可见页面。选择 Observe only、Ask first 或 Read links。批准输入前，先核对高亮的控件。按 Esc 停止共享。
- **操作 Windows 应用。** 选择应用并确定允许的导航范围。读取控件，查看实时画面，逐项审批敏感操作。快捷键可用时，在其他窗口按 **Ctrl+Alt+K** 即可停止 Computer Use。

<details>
<summary>在同一段对话中使用第二个提供商复查</summary>

![第二个提供商对照共享页面检查计算结果](docs/assets/kern/review.png)

</details>

<details>
<summary>工作区、推理与账户设置</summary>

![Kern++ 工作区及文件、终端和浏览器快捷入口](docs/assets/kern/workspace.png)

![输入框提供所选模型支持的推理级别](docs/assets/kern/reasoning.png)

![连接账户前的模型与账户界面](docs/assets/kern/accounts.png)

</details>

## 项目状态

Windows x64 开发预览版。此仓库提供源代码。目前没有已签名的 Kern++ 安装程序。请先使用测试项目，查看[已验证的内容和待解决的问题](KERN.md#verification)。

Kern++ 基于 [DeepSeek Harness 0.4.0-alpha.1](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.4.0-alpha.1)，采用 [MIT 许可证](LICENSE)。DSH 文档、贡献者和引用信息见[上游项目原始说明](UPSTREAM.md)。上游的安装命令和发布版本适用于 DeepSeek Harness。
