---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-23-replay-endpoint

English | [中文](2026-12-23-replay-endpoint.zh.md)

## Summary

Record an optional endpoint fingerprint in the terminal replay metadata of assistant messages and attempts. The fingerprint identifies a protocol and endpoint without storing the URL in the replay envelope.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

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
## Compatibility

Older records have no fingerprint. Kern++ accepts them and cannot establish the previous endpoint for those records. It withholds tagged private replay state on a known mismatch. Consumers that ignore the optional field can still read the response and block metadata. They cannot enforce this endpoint check. Keep old sessions on their original route.

<a id="verification"></a>
## Verification

The protocol round-trip tests passed, including a JSON save followed by a connection to a different server under the same provider and model. The outgoing request kept both tool pairs and omitted the original private reasoning and signature. Restoring the conversation left the saved messages unchanged.

<a id="dev-note"></a>
## Dev Note

None.
