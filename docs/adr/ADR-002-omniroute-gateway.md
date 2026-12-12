# ADR-002: Pin OmniRoute as an external, loopback-bound, free-only gateway

- **Status:** Proposed. Several items are **blocked on live verification** (see the end of this ADR).
- **Date:** 2026-12-12
- **Blueprint sections:** §2, §6, §15
- **Evidence:** a read-only shallow clone of `cheaper-inference/OmniRoute`, `main` @ `68b36be`
  (12 Dec 2026), plus tag listing. Details are in
  [`docs/upstream/omniroute-findings.md`](../upstream/omniroute-findings.md).
  **These are documentation claims. Nothing has been run against a live gateway.**

## Context

The agent needs OpenAI-compatible inference over free, authorized allowances. It must never
silently fall back to paid models, and it must never use credentials or access methods the
user is not authorized to use.

## Decision

1. **Integration mode:** OmniRoute runs as a **separate, user-managed process**. We do not
   vendor it, embed it or chain a second gateway behind it. We talk to it only over
   `/v1/models` and `/v1/chat/completions` through our own `ModelProvider` adapter.
2. **Pin:** target the latest **tagged release**, `v3.8.55` (tag object `dc272bf`). We pin a tag,
   not `main`: `main`'s `package.json` already says `3.8.56` and is not released. The pin is re-evaluated each
   milestone. The verified version and commit go into `docs/upstream/omniroute-findings.md`.
3. **Hardened deployment profile (required, because upstream defaults are unsafe for us):**
   - Upstream defaults `API_HOST` / `OMNIROUTE_SERVER_HOST` to **`0.0.0.0`**. We require
     **`127.0.0.1`**.
   - Upstream defaults `REQUIRE_API_KEY=false`. We require **`true`** and a dedicated
     OmniRoute API key for this agent. Note: per upstream docs, that flag **does not gate
     `GET /v1/models`**. `gateway doctor` must not treat a 401 there as proof that inference is protected.
4. **Free-only enforcement is defense in depth. We never trust the gateway alone:**
   - Gateway side: enable `freeAccessPolicy: "strict"` (opt-in upstream; it admits only
     catalog entries flagged `hardStopGuaranteed`) **and** `excludeTosAvoid: true`.
     Connect **no paid or subscription credentials** to the instance the agent uses.
   - Agent side: a local, human-reviewed **model allowlist** (`provider/model` IDs plus the
     evidence that each is free with a hard stop). Any model not on it is refused before the
     request is sent. Unknown billing status means refuse (fail closed). A `free` substring in a model name proves nothing.
   - Use a pinned model ID or a dedicated free-only combo. **Never `auto`**: upstream
     `auto` can cascade across Subscription → API key → Cheap → Free tiers.
5. **Permitted provider classes:** only providers reached through an **official API with
   the user's own API key or official OAuth**, whose terms allow this use. **Excluded
   by policy:** OmniRoute's `Web cookie`, `No-auth` reverse-engineered, browser-session,
   "TLS stealth" and credential-import providers. Many of these are listed upstream
   (for example `*-web`, `cloudflare-playground`, `duckduckgo-web`). They conflict with the
   blueprint's "legitimate, authorized credentials" rule.
6. **Tool calling:** action-capable sessions need models whose provider row says
   **`native`** tool calling. Upstream marks `emulated` (regex-parsed `<tool>` blocks) and
   `none` (the `tools` array is **silently dropped**). Emulated support is allowed only after our
   own contract tests show it is reliable. `none` is always rejected. Silent dropping of tools is
   exactly why the agent must check whether the model actually returned `tool_calls`, and
   must never assume it.
7. **Retries:** the gateway owns provider failover, circuit breakers and cooldowns. The agent
   performs **at most one** bounded transport retry, and only before any output was streamed.
8. **FreeLLMAPI:** not bundled. It is supported only as a user-configured external endpoint
   through the same adapter and the same allowlist. Its MIT license allows reuse, but its README
   states it is "for personal experimentation and learning, not production". We will
   document that, and it stays opt-in.

## Consequences

- Fresh installs may have **zero eligible models** until the user connects a qualifying
  provider. The agent must report this clearly instead of degrading.
- The strict policy may exclude providers that are really free but lack a documented
  hard stop. That is accepted: correctness over capacity.
- Maintaining the allowlist is manual work. Each entry records its source and date.

## Blocked until live verification (Phase 0 spike, needs user credentials and consent)

- [ ] OmniRoute `v3.8.55` installs and runs on loopback with `REQUIRE_API_KEY=true`.
- [ ] Confirm the actual API port (README: `20128`. ENVIRONMENT.md shows a split-port example on `20129`).
- [ ] `freeAccessPolicy` / `excludeTosAvoid` are settable as documented, and `/v1/models`
      reflects them.
- [ ] At least one allowlisted model with a `native` tool-call round trip (assistant
      `tool_calls` → `role:"tool"` result → final answer), both streaming and non-streaming.
- [ ] `stream_options.include_usage` returns usage. Record error bodies for 401, 429 and
      quota exhaustion.
- [ ] The provider's terms permit automated coding use. Record data-retention and training policy.
