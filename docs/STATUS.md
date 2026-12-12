# Status: implemented / tested / planned / blocked

_Updated 2026-12-12. Rule (§23): nothing is "done" without evidence._

| Item | State | Evidence |
| --- | --- | --- |
| ADR-001 Python, CLI-first, own harness | **Proposed**, needs acceptance | docs/adr/ADR-001-python-cli-own-harness.md |
| ADR-002 OmniRoute pin and hardened free-only profile | **Proposed**, partly **blocked** | docs/adr/ADR-002-omniroute-gateway.md |
| Upstream doc review (OmniRoute, FreeLLMAPI) | Done (docs only) | docs/upstream/omniroute-findings.md |
| Lab 00 logits/softmax/sampling | Exercise **assigned**; tests red until learner implements | labs/lab00_logits_softmax/ (17 tests; a private reference passed 17/17) |
| Live gateway spike | **Blocked**: needs the user's OmniRoute install, provider key and consent | ADR-002 checklist |
| Agent code (`src/`) | Not started, by design (Phase 1) | none |

## Open decisions (owner: maintainer)

1. Name: "Lohit Code" vs `codepilot` (the blueprint uses both). It decides the package and CLI name.
2. License: Apache-2.0 (recommended) or MIT.
3. First allowlisted provider/model with a documented hard stop and native tool calling.
4. Sandbox for test execution (Phase 3–4): container, bubblewrap or other.
