# Status: implemented / tested / planned / blocked

_Updated 2026-12-12. Nothing counts as "done" without evidence._

| Item | Owner | State | Evidence |
| --- | --- | --- | --- |
| OpenAI-compatible streaming provider (SSE, tool-call fragments, errors, cancel, idle timeout) | Claude | **Implemented + tested** | `src/provider/*.test.ts` against a fake HTTP gateway |
| Free-only policy guard (allowlist + evidence, `auto` banned, fail closed) | Claude | **Implemented + tested** | `src/policy/free-only.test.ts` |
| Config (global < project < env, token env-only, strict schema) | Claude | **Implemented + tested** | `src/config/config.test.ts` |
| Session store (SQLite, WAL, migrations, resume) | Claude | **Implemented + tested** | `src/session/store.test.ts` |
| CLI: chat / run / models / sessions / doctor | Claude | **Implemented**, manual e2e against `scripts/fake-gateway.ts` | no automated CLI test yet |
| Exercise 1: tool registry | You | **Assigned** (tests red) | `src/tool/registry.test.ts` |
| Exercise 2: read tool | You | **Assigned** (tests red) | `src/tool/read.test.ts` |
| Exercise 3: agent loop | You | **Assigned** (tests red) | `src/agent/loop.test.ts` |
| Live OmniRoute integration | — | **Blocked**: needs your install, key and consent | ADR-002 checklist |
| M2: TUI, grep/glob/edit/bash with approvals | — | Planned | ADR-003 |
| M3: server + client split, build/plan agents | — | Planned | ADR-003 |
| M4: MCP, AGENTS.md, custom agents/commands, compaction | — | Planned | ADR-003 |

## Open decisions
1. Final name (working name: Lohit Code / `lohit`). 2. ~~License~~ **Decided: Apache-2.0** (LICENSE in repo).
3. First real allowlisted model (free, documented hard stop, native tool calling).
