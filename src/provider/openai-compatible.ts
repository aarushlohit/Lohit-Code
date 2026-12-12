import { parseSSE } from "./sse"
import {
  ProviderError,
  type FinishReason,
  type GenerateRequest,
  type Message,
  type ModelInfo,
  type ModelProvider,
  type ProviderErrorKind,
  type StreamEvent,
  type ToolCall,
} from "./types"

export interface OpenAICompatibleOptions {
  /** e.g. http://127.0.0.1:20128/v1 */
  baseURL: string
  apiKey?: string
  /** Abort a request that produces no bytes for this long. */
  idleTimeoutMs?: number
  fetch?: typeof fetch
}

/** Talks to any OpenAI Chat Completions–compatible gateway (OmniRoute, FreeLLMAPI, ...). */
export class OpenAICompatibleProvider implements ModelProvider {
  private readonly baseURL: string
  private readonly fetchImpl: typeof fetch

  constructor(private readonly opts: OpenAICompatibleOptions) {
    this.baseURL = opts.baseURL.replace(/\/+$/, "")
    this.fetchImpl = opts.fetch ?? fetch
  }

  async listModels(signal?: AbortSignal): Promise<ModelInfo[]> {
    const res = await this.request("/models", { method: "GET", signal }).catch((err) => {
      throw normalizeError(err, { userAborted: signal?.aborted ?? false, idleAborted: false, partial: false })
    })
    const body = (await res.json().catch(() => null)) as { data?: { id: string; owned_by?: string }[] } | null
    if (!body || !Array.isArray(body.data)) throw new ProviderError("malformed", "GET /models: expected { data: [...] }")
    return body.data.map((m) => ({ id: m.id, ownedBy: m.owned_by }))
  }

  async *stream(req: GenerateRequest, signal?: AbortSignal): AsyncGenerator<StreamEvent> {
    const idle = new IdleTimer(this.opts.idleTimeoutMs ?? 60_000)
    const combined = signal ? AbortSignal.any([signal, idle.signal]) : idle.signal
    let emitted = false

    try {
      const res = await this.request("/chat/completions", {
        method: "POST",
        signal: combined,
        body: JSON.stringify(toWireRequest(req)),
      })
      if (!res.body) throw new ProviderError("malformed", "response has no body")

      // Tool-call fragments arrive keyed by `index`; buffer until the stream ends.
      const pending = new Map<number, { id?: string; name: string; args: string }>()
      let finish: FinishReason | undefined

      for await (const data of parseSSE(res.body)) {
        idle.reset()
        if (data === "[DONE]") break
        let chunk: WireChunk
        try {
          chunk = JSON.parse(data)
        } catch {
          throw new ProviderError("malformed", `invalid JSON in stream: ${data.slice(0, 120)}`, undefined, emitted)
        }
        if (chunk.error) throw new ProviderError(classifyMessage(chunk.error.message), chunk.error.message ?? "stream error", undefined, emitted)

        if (chunk.usage) {
          yield { type: "usage", usage: { inputTokens: chunk.usage.prompt_tokens, outputTokens: chunk.usage.completion_tokens } }
        }
        for (const choice of chunk.choices ?? []) {
          const delta = choice.delta ?? {}
          if (delta.content) {
            emitted = true
            yield { type: "text-delta", text: delta.content }
          }
          for (const frag of delta.tool_calls ?? []) {
            const idx = frag.index ?? 0
            const slot = pending.get(idx) ?? { name: "", args: "" }
            if (frag.id) slot.id = frag.id
            if (frag.function?.name) slot.name += frag.function.name
            if (frag.function?.arguments) slot.args += frag.function.arguments
            pending.set(idx, slot)
          }
          if (choice.finish_reason) finish = normalizeFinish(choice.finish_reason)
        }
      }

      const calls = [...pending.entries()].sort(([a], [b]) => a - b)
      for (const [idx, slot] of calls) {
        if (!slot.name) throw new ProviderError("malformed", `tool call #${idx} has no name`, undefined, true)
        const call: ToolCall = { id: slot.id ?? `call_${idx}`, name: slot.name, arguments: slot.args || "{}" }
        emitted = true
        yield { type: "tool-call", call }
      }
      yield { type: "finish", reason: finish ?? (calls.length ? "tool_calls" : "unknown") }
    } catch (err) {
      throw normalizeError(err, { userAborted: signal?.aborted ?? false, idleAborted: idle.signal.aborted, partial: emitted })
    } finally {
      idle.clear()
    }
  }

  private async request(path: string, init: RequestInit): Promise<Response> {
    const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json, text/event-stream" }
    if (this.opts.apiKey) headers.authorization = `Bearer ${this.opts.apiKey}`
    const res = await this.fetchImpl(this.baseURL + path, { ...init, headers })
    if (!res.ok) {
      const text = await res.text().catch(() => "")
      const message = extractErrorMessage(text) ?? res.statusText
      throw new ProviderError(classifyStatus(res.status, message), `HTTP ${res.status}: ${message}`, res.status)
    }
    return res
  }
}

// ---- wire format -----------------------------------------------------------

interface WireChunk {
  choices?: {
    delta?: {
      content?: string | null
      tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[]
    }
    finish_reason?: string | null
  }[]
  usage?: { prompt_tokens?: number; completion_tokens?: number }
  error?: { message?: string }
}

function toWireMessage(m: Message): Record<string, unknown> {
  switch (m.role) {
    case "tool":
      return { role: "tool", tool_call_id: m.toolCallId, content: m.content }
    case "assistant":
      return {
        role: "assistant",
        content: m.content || null,
        ...(m.toolCalls?.length && {
          tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.arguments } })),
        }),
      }
    default:
      return { role: m.role, content: m.content }
  }
}

export function toWireRequest(req: GenerateRequest): Record<string, unknown> {
  return {
    model: req.model,
    stream: true,
    stream_options: { include_usage: true },
    messages: req.messages.map(toWireMessage),
    ...(req.tools?.length && {
      tools: req.tools.map((t) => ({ type: "function", function: t })),
    }),
    ...(req.temperature !== undefined && { temperature: req.temperature }),
    ...(req.maxTokens !== undefined && { max_tokens: req.maxTokens }),
  }
}

function normalizeFinish(r: string): FinishReason {
  return r === "stop" || r === "tool_calls" || r === "length" || r === "content_filter" ? r : r === "function_call" ? "tool_calls" : "unknown"
}

// ---- errors ----------------------------------------------------------------

function extractErrorMessage(text: string): string | undefined {
  try {
    const j = JSON.parse(text)
    return j?.error?.message ?? j?.message ?? (typeof j?.error === "string" ? j.error : undefined)
  } catch {
    return text.trim().slice(0, 300) || undefined
  }
}

function classifyMessage(msg = ""): ProviderErrorKind {
  return /quota|exhausted|insufficient|billing|credit/i.test(msg) ? "quota" : /rate.?limit/i.test(msg) ? "rate_limit" : "server"
}

function classifyStatus(status: number, msg: string): ProviderErrorKind {
  if (status === 401 || status === 403) return "auth"
  if (status === 402) return "quota"
  if (status === 429) return classifyMessage(msg) === "quota" ? "quota" : "rate_limit"
  if (status === 404) return "not_found"
  if (status === 408 || status === 504) return "timeout"
  if (status >= 500) return "server"
  return "bad_request"
}

function normalizeError(err: unknown, ctx: { userAborted: boolean; idleAborted: boolean; partial: boolean }): ProviderError {
  if (err instanceof ProviderError) {
    return err.partial || !ctx.partial ? err : new ProviderError(err.kind, err.message, err.status, true)
  }
  if (ctx.userAborted) return new ProviderError("cancelled", "request cancelled", undefined, ctx.partial)
  if (ctx.idleAborted) return new ProviderError("timeout", "no data received before idle timeout", undefined, ctx.partial)
  return new ProviderError("network", err instanceof Error ? err.message : String(err), undefined, ctx.partial)
}

class IdleTimer {
  private readonly controller = new AbortController()
  private timer: ReturnType<typeof setTimeout> | undefined
  readonly signal = this.controller.signal
  constructor(private readonly ms: number) {
    this.reset()
  }
  reset() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.controller.abort(), this.ms)
  }
  clear() {
    clearTimeout(this.timer)
  }
}
