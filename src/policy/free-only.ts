import { ProviderError, type GenerateRequest, type ModelProvider } from "../provider/types"

export interface AllowedModel {
  /** Exact gateway model id, e.g. "groq/llama-3.3-70b-versatile". */
  id: string
  /** Where you verified it is free with a hard stop (URL + date). Required: no evidence, no entry. */
  evidence: string
}

export interface FreeOnlyPolicy {
  freeOnly: boolean
  allowedModels: AllowedModel[]
}

/** Router aliases that can cascade to paid tiers on OmniRoute (ADR-002 §4). */
const ROUTING_ALIASES = /^(auto)(\/|$)/i

/** Returns a reason string if the model is NOT allowed, otherwise undefined. Fail closed. */
export function denyReason(policy: FreeOnlyPolicy, model: string): string | undefined {
  if (!model) return "no model configured — run `lohit models` and set one"
  if (!policy.freeOnly) return undefined
  if (ROUTING_ALIASES.test(model)) return `"${model}" is a routing alias that may fall back to paid tiers`
  const entry = policy.allowedModels.find((m) => m.id === model)
  if (!entry) return `"${model}" is not in allowedModels (free-only mode). Add it with evidence that it is free with a hard stop.`
  if (!entry.evidence.trim()) return `"${model}" has no evidence recorded`
  return undefined
}

/** Decorator: refuses requests for non-allowlisted models BEFORE any byte leaves the machine. */
export class PolicyGuardedProvider implements ModelProvider {
  constructor(
    private readonly inner: ModelProvider,
    private readonly policy: FreeOnlyPolicy,
  ) {}

  listModels(signal?: AbortSignal) {
    return this.inner.listModels(signal)
  }

  async *stream(req: GenerateRequest, signal?: AbortSignal) {
    const reason = denyReason(this.policy, req.model)
    if (reason) throw new ProviderError("policy", reason)
    yield* this.inner.stream(req, signal)
  }
}
