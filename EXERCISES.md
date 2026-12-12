# Your exercises: the AI core

You write these. I wrote the plumbing around them. Each exercise has a contract in the source file's
header comment and a test file that is **red until you're done**.

```bash
bun install
bun run test:you        # your tests (red now: 0/27)
bun run test:core       # my plumbing tests (green: 37/37)
bun run typecheck
```

| # | File | Tests | What you learn |
|---|------|-------|----------------|
| 1 | `src/tool/registry.ts` | `registry.test.ts` (8) | Model output is untrusted: validate, never crash, bound output |
| 2 | `src/tool/read.ts` | `read.test.ts` (8) | Workspace containment: `realpath`, symlinks, `../`, binary detection, paging |
| 3 | `src/agent/loop.ts` | `loop.test.ts` (11) | The agent loop: streaming, tool round trips, max steps, cancellation, error handling |

Do them **in order**: 3 depends on 1.

**Useful pieces already there:** `toToolSpec()` and `MAX_TOOL_OUTPUT` in `src/tool/types.ts`;
`tool.parameters.safeParse()` (zod); `MockProvider`, `say()` and `callTool()` in `src/provider/mock.ts`.

## Try it for real (no credentials needed)

```bash
bun scripts/fake-gateway.ts &           # fake model on :20999
mkdir -p ~/.config/lohit && cat > ~/.config/lohit/lohit.json <<'JSON'
{ "model": "fake/coder", "allowedModels": [{ "id": "fake/coder", "evidence": "local fake gateway" }] }
JSON
export LOHIT_GATEWAY_URL=http://127.0.0.1:20999/v1 LOHIT_GATEWAY_TOKEN=dummy
bun run lohit doctor
bun run lohit run "what is in package.json"
```

Before your exercises are done, the CLI falls back to plain chat. When all three pass, the same command shows
`→ read {"path":"package.json"...}` and an answer built from the file. That's your agent working.

## When you're stuck

Ask me for a **hint**, not the answer. I'll point at the concept. When a test passes, send me the file
for review. Passing tests is the minimum, and the review covers design and edge cases.
