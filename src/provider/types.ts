/**
 * Provider contract. Everything above this layer (agent loop, UI) depends only on these
 * types, never on HTTP or a specific gateway. Shapes follow OpenAI Chat Completions,
 * which OmniRoute and most gateways speak.
 */

export type Role = "system" | "user" | "assistant" | "tool"

export interface ToolCall {
  id: string
  name: string
  /** Raw JSON string exactly as the model produced it. */
  arguments: string
}

export type Message =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; content: string }

/** JSON-schema tool description sent to the model. */
export interface ToolSpec {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export interface GenerateRequest {
  model: string
  messages: Message[]
  tools?: ToolSpec[]
  temperature?: number
  maxTokens?: number
}

export interface Usage {
  inputTokens?: number
  outputTokens?: number
}

export type FinishReason = "stop" | "tool_calls" | "length" | "content_filter" | "unknown"

/**
 * Streamed events. Tool calls are only emitted once COMPLETE (all fragments buffered),
 * so consumers never see partial arguments (blueprint §6).
 */
export type StreamEvent =
  | { type: "text-delta"; text: string }
  | { type: "tool-call"; call: ToolCall }
  | { type: "usage"; usage: Usage }
  | { type: "finish"; reason: FinishReason }

export interface ModelInfo {
  id: string
  ownedBy?: string
}

export interface ModelProvider {
  listModels(signal?: AbortSignal): Promise<ModelInfo[]>
  stream(request: GenerateRequest, signal?: AbortSignal): AsyncIterable<StreamEvent>
}

export type ProviderErrorKind =
  | "auth"
  | "rate_limit"
  | "quota"
  | "bad_request"
  | "not_found"
  | "server"
  | "network"
  | "timeout"
  | "cancelled"
  | "malformed"
  | "policy"

export class ProviderError extends Error {
  constructor(
    readonly kind: ProviderErrorKind,
    message: string,
    readonly status?: number,
    /** True if any output was already streamed — never blindly retry in that case. */
    readonly partial = false,
  ) {
    super(message)
    this.name = "ProviderError"
  }
}
