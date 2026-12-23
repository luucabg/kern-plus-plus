---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-23-replay-endpoint

[English](2026-12-23-replay-endpoint.md) | 中文

## 概述

在助手消息和尝试记录的终止回放元数据中加入可选的端点指纹。指纹标识协议与端点，回放封装不保存网址。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-12-23-replay-endpoint
baseline: false
changes:
  - root: "event:assistant/attempt"
    previous: "2026-12-23-max-tokens-lowered-cap"
    after: "aa51ae520af7bfd0181cb2a6d3b4dd870c4b989ccc5fdf2fdaea62fa0d40f065"
    decision: same-version
  - root: "event:assistant/message"
    previous: "2026-12-23-max-tokens-lowered-cap"
    after: "1954d81aa86ce602d3933643a3894ee51e6a6bafe402525ba59b983cc8be6d8c"
    decision: same-version
```

<a id="compatibility"></a>
## 兼容性

旧记录没有指纹。Kern++ 接受这些记录，但无法确认原始端点。对于带指纹的记录，已知端点不一致时会排除私有回放状态。忽略可选字段的读取方仍能读取响应和分块元数据，但不能执行该端点检查。旧会话应继续使用原来的路由。

<a id="verification"></a>
## 验证

协议往返测试已通过，包括保存 JSON 后在相同提供商和模型下连接另一台服务器。发出的请求保留了两对工具调用和结果，去除了原有的私有推理和签名。会话恢复后保存的消息未被更改。

<a id="dev-note"></a>
## 开发备注

无。
