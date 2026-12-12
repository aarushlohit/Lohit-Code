# ADR-003: TypeScript + Bun, OpenCode-class architecture, mixed build mode

- **Status:** Accepted (maintainer choice, 2026-12-12). Supersedes ADR-001's language choice.
- **Context:** The maintainer wants an agent at the level of OpenCode, an industry-standard open-source
  terminal coding agent (MIT). We follow its *architecture and features*. We do not copy its code, name, branding
  or visual design, and we do not claim parity with it.

## Decision

1. **Stack:** TypeScript (strict), Bun runtime, `bun:sqlite`, `bun test`, zod for schemas.
2. **Architecture**, after studying OpenCode (`anomalyco/opencode` @ `c542d43`):
   OpenCode splits **core** (agents, sessions, bus, config), **ai** (providers and loop), **server**
   (HTTP API in front of core) and a separate **tui** client (OpenTUI + Solid) that talks to the server.
   We adopt the same layering in stages:
   - **M1 (now):** one package with layers `provider/ policy/ config/ session/ tool/ agent/ cli/`. The
     agent loop yields typed events (`AgentEvent`), so any UI is just an event consumer.
   - **M2:** a full-screen TUI consuming the same events, plus the tools `grep`, `glob`, `edit` (approval) and `bash` (approval).
   - **M3:** an HTTP + SSE server around the core, with the TUI becoming a client; `build`/`plan` agents.
   - **M4:** MCP, project instructions (`AGENTS.md`), custom agents and commands, compaction.
3. **Ownership (mixed mode):** the maintainer writes the AI core: tool registry, tools, agent
   loop, and later context/compaction and subagents. Claude writes the plumbing: provider transport,
   config, policy, storage, CLI/TUI and server. That plumbing comes with tests, and the core comes with
   contracts and failing tests.
4. **Gateway:** unchanged (ADR-002). An OpenAI-compatible adapter, an agent-side free-only allowlist, no `auto`.

## Consequences

- `labs/lab00_logits_softmax` stays in Python/NumPy as a theory lab. Theory labs are language-independent.
- Bun-specific APIs (`bun:sqlite`, `Bun.serve`) tie us to Bun. That is acceptable, as OpenCode makes the same choice.
