# Lohit Code (working name)

An open-source terminal coding agent with an OpenCode-class architecture: streaming, tool-using,
session-persistent. It runs on **free** cloud model allowances through an OmniRoute gateway you control.
It is independently written, learning-first, and makes no parity claims.

```bash
bun install
bun run lohit --help
```

**Status: milestone 1.** Plumbing is done and tested (provider streaming, free-only guard, config, sessions,
CLI). The AI core (tool registry, `read` tool, agent loop) is being written by the maintainer: see
[EXERCISES.md](EXERCISES.md).

- Decisions: [`docs/adr/`](docs/adr/) · Progress: [`docs/STATUS.md`](docs/STATUS.md)
- Upstream research: [`docs/upstream/`](docs/upstream/)
