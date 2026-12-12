/**
 * EXERCISE 3 — The agent loop (yours to implement). Contract: loop.test.ts.
 *
 * This is the core of every coding agent (OpenCode, Claude Code, Codex all share the shape):
 *
 *   repeat up to maxSteps:
 *     stream one model turn (history + tool specs)
 *     forward text deltas as they arrive; collect complete tool calls
 *     append the assistant message (text + toolCalls) to history  → yield {type:"message"}
 *     if no tool calls: done("stop")
 *     execute each tool call IN ORDER via the registry           → yield tool-call / tool-result
 *     append one {role:"tool"} message per call                   → yield {type:"message"}
 *   done("max_steps")
 *
 * Rules:
 *  - Never throw out of runAgent. Provider errors end with done("error", message).
 *  - If input.signal is aborted (before or during), end with done("cancelled") and stop
 *    calling the model or tools.
 *  - Exactly one {type:"done"} event, always last.
 *  - Do not mutate input.messages; build your own history array.
 */
import type { Message, ModelProvider, ToolCall } from "../provider/types"
import type { ToolRegistry } from "../tool/registry"
import type { ToolResult } from "../tool/types"

export type DoneReason = "stop" | "max_steps" | "cancelled" | "error"

export type AgentEvent =
  | { type: "text-delta"; text: string }
  | { type: "tool-call"; call: ToolCall }
  | { type: "tool-result"; call: ToolCall; result: ToolResult }
  /** A new message to append to the session (assistant or tool). The CLI persists these. */
  | { type: "message"; message: Message }
  | { type: "done"; reason: DoneReason; error?: string; steps: number }

export interface AgentInput {
  provider: ModelProvider
  model: string
  /** Full history so far, ending with the new user message. */
  messages: Message[]
  tools: ToolRegistry
  cwd: string
  maxSteps: number
  signal?: AbortSignal
}

export async function* runAgent(input: AgentInput): AsyncGenerator<AgentEvent> {
  throw new Error("TODO(exercise 3): implement runAgent")
}
