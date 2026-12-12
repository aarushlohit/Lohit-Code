# ADR-001: Python, CLI-first, independently written agent harness

- **Status:** **Superseded by ADR-003** (2026-12-12): the maintainer chose TypeScript + Bun. The "own harness, no orchestration frameworks" decision (point 3) still applies.
- **Date:** 2026-12-12
- **Blueprint sections:** §1, §4, §23

## Context

The project's main goal is to master AI engineering by building the agent harness
yourself. The product, a terminal coding agent, comes second. The harness includes the
state machine, context engine, tools, policy, MCP, skills, subagents, hooks and memory.
High-level orchestration frameworks would hide exactly the parts the project exists to teach.

## Decision

1. **Language and runtime:** Python 3.12+ with `asyncio`. Development uses the version
   pinned in `.python-version`, and CI tests 3.12 and 3.13.
2. **Interface:** a CLI first, built with Typer and Rich. Textual waits until the core loop is stable.
   Core packages must not import the CLI or Rich. They expose typed interfaces, and the CLI is one consumer.
3. **Harness ownership:** the runtime, tool registry, policy gate, context assembly and
   verification are written in this repository. No LangChain, LangGraph, CrewAI or similar
   frameworks in core.
4. **Allowed infrastructure:** Pydantic for schemas, HTTPX (or the official OpenAI SDK
   behind our `ModelProvider` interface) for transport, the official MCP Python SDK, SQLite,
   ripgrep, pytest and pytest-asyncio. A dependency is acceptable when it solves a narrow,
   well-defined problem that is not the learning target.
5. **Packaging:** `pyproject.toml` managed with `uv`. Install with `pipx`/`uv tool`.
6. **Scaffolding rule:** create a module only when the current milestone needs it.

## Consequences

- More code to write and test than with a framework. That is intended.
- Interfaces (`ModelProvider`, `Tool`, `PolicyGate`, `SessionStore`) must be designed
  early so tests can inject mocks without network access or quota use.
- Python's GIL is irrelevant here: the workload is IO-bound (HTTP, subprocess).
- Contributors need Python 3.12+. Lower versions are not supported.

## Alternatives considered

| Option | Why not (for now) |
| --- | --- |
| TypeScript/Node (same stack as OmniRoute, OpenCode) | Fine technically, but the learner's goal and the blueprint name Python. Shared language with the gateway brings no benefit, because we integrate over HTTP. |
| Rust/Go | Steeper learning curve that competes with the AI-engineering focus. |
| LangGraph-style framework | Hides the state machine and context engineering, which are the learning targets. |

## Open items

- Project/package name (`Lohit Code` / `lohit` vs `codepilot`). See STATUS.md.
- Final license (Apache-2.0 recommended).
