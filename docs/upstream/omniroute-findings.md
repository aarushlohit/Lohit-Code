# Upstream findings: OmniRoute and FreeLLMAPI

**Method:** read-only shallow `git clone` of each public repo on 2026-12-12, reading docs only.
**Not done:** installing, running or calling either gateway. Every row below is a
*documentation claim* until the Phase 0 spike marks it verified.

| Repo | Commit inspected | License (LICENSE file) | Latest tag |
| --- | --- | --- | --- |
| cheaper-inference/OmniRoute | `68b36be` (main, 2026-12-12) | MIT | `v3.8.55` (`package.json` on main: 3.8.56) |
| tashfeenahmed/freellmapi | `dc8228c` (main, 2026-12-11) | MIT | not checked |

## OmniRoute: contract-relevant claims

| Topic | Documented claim | Source file | Status |
| --- | --- | --- | --- |
| Base URL | `http://localhost:20128/v1` | README.md | unverified |
| Endpoints | `/v1/models`, `/v1/chat/completions`, `/v1/responses`, `/v1/embeddings` | README, docs/ | unverified |
| Auth | `Authorization: Bearer <omniroute key>` created in the dashboard | README.md | unverified |
| Bind default | `API_HOST` / `OMNIROUTE_SERVER_HOST` default `0.0.0.0` | docs/reference/ENVIRONMENT.md | unverified, **override required** |
| Auth default | `REQUIRE_API_KEY=false`; does **not** gate `GET /v1/models` | docs/reference/ENVIRONMENT.md | unverified, **override required** |
| Tool calling | Per provider: `native` / `emulated` (regex `<tool>` parsing) / `none` (tools silently dropped) | docs/reference/PROVIDER_REFERENCE.md | unverified |
| Tool messages | assistant `tool_calls` paired with later `role:"tool"` results; `parallel_tool_calls` is passed through | docs/reference/OPENAI_COMPATIBILITY.md | unverified |
| Usage | `stream_options.include_usage` supported "where usage is available" | docs/reference/OPENAI_COMPATIBILITY.md | unverified |
| Free-only | `freeAccessPolicy: "strict"` (opt-in, off by default) admits only entries with `hardStopGuaranteed`; `excludeTosAvoid` removes `tos:"avoid"` entries | docs/routing/STRICT_ZERO_COST.md, FREE_TIERS.md | unverified |
| Fallback | Routing can cascade Subscription → API key → Cheap → Free tiers | README.md | means **never use `auto`** |
| Free capacity | "~135M tokens/month" documented recurring headline; capacity may be zero on a fresh install | docs/reference/FREE_TIERS.md | catalog claim, not an entitlement |
| Resilience | Provider circuit breaker after 8 (OAuth) / 12 (API key) failures; per-connection cooldown | README.md | gateway-owned |

### Provider classes the blueprint rules out

PROVIDER_REFERENCE.md lists auth types `Web cookie`, `No-auth` (for example anonymous
reverse-engineered browser sessions) and credential import, alongside API key and OAuth.
The README advertises "TLS stealth" and proxies for "AI blocked" cases. ADR-002 §5 excludes
all of these. Only official APIs with the user's own key or official OAuth are allowed.

## FreeLLMAPI: notable claims

- README headline: "10.1 billion tokens per month, 87 providers, 1,313 endpoints". These are catalog claims (blueprint §2).
- Disclaimer: "for personal experimentation and learning, not production". It says each upstream
  provider's terms still apply when proxied. It has a premium paid catalog feed ($19/yr).
- Decision: external, opt-in only (ADR-002 §8).
