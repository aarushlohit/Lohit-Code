/**
 * EXERCISE 1 — Tool registry (yours to implement). Contract: registry.test.ts.
 *
 * The registry is the boundary between "the model asked for X" and "the app does X".
 * Model output is UNTRUSTED: unknown names, broken JSON and wrong argument types must
 * become error results the model can read and recover from — never crashes.
 */
import type { ToolCall, ToolSpec } from "../provider/types"
import { MAX_TOOL_OUTPUT, type Tool, type ToolContext, type ToolResult } from "./types"

export class ToolRegistry {
  /** Add a tool. Throw if the name is taken or not /^[a-z][a-z0-9_]*$/. */
  register(tool: Tool): this {
    throw new Error("TODO(exercise 1): implement ToolRegistry.register")
  }

  get(name: string): Tool | undefined {
    throw new Error("TODO(exercise 1): implement ToolRegistry.get")
  }

  /** Specs for every registered tool, in registration order (use toToolSpec). */
  specs(): ToolSpec[] {
    throw new Error("TODO(exercise 1): implement ToolRegistry.specs")
  }

  /**
   * Validate and run one model-requested call. NEVER throws. Returns isError results for:
   * unknown tool, invalid JSON, schema-invalid args, and exceptions thrown by the tool.
   * Truncate output longer than MAX_TOOL_OUTPUT and say that you did.
   */
  async execute(call: ToolCall, ctx: ToolContext): Promise<ToolResult> {
    throw new Error("TODO(exercise 1): implement ToolRegistry.execute")
  }
}

// Silence "unused" until you implement:
void MAX_TOOL_OUTPUT
