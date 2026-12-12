import { z } from "zod"
import type { ToolSpec } from "../provider/types"

/** What a tool may know about the world. Tools must never reach outside `cwd`. */
export interface ToolContext {
  /** Absolute workspace root. */
  cwd: string
  signal: AbortSignal
}

export interface ToolResult {
  /** Text sent back to the model. Keep it bounded. */
  output: string
  /** Short human label for the UI, e.g. "src/index.ts (lines 1-200)". */
  title?: string
  isError?: boolean
}

export interface Tool<P extends z.ZodType = z.ZodType> {
  name: string
  description: string
  parameters: P
  /** false = has side effects (writes, shell) and will need approval later. */
  readOnly: boolean
  execute(args: z.infer<P>, ctx: ToolContext): Promise<ToolResult>
}

/** Identity helper that gives you type inference for `args`. */
export function defineTool<P extends z.ZodType>(tool: Tool<P>): Tool<P> {
  return tool
}

/** Converts a tool's zod schema into the JSON-schema spec the model sees. */
export function toToolSpec(tool: Tool): ToolSpec {
  const { $schema: _drop, ...parameters } = z.toJSONSchema(tool.parameters) as Record<string, unknown>
  return { name: tool.name, description: tool.description, parameters }
}

/** Max characters of tool output returned to the model. */
export const MAX_TOOL_OUTPUT = 30_000
