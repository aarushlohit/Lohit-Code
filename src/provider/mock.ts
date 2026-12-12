import type { GenerateRequest, ModelProvider, StreamEvent } from "./types"

/**
 * Scripted provider for tests: each call to stream() plays the next "turn".
 * Every request is recorded so tests can assert what the agent sent back to the model.
 */
export class MockProvider implements ModelProvider {
  readonly requests: GenerateRequest[] = []
  private turn = 0

  constructor(private readonly turns: StreamEvent[][]) {}

  async listModels() {
    return [{ id: "mock/model" }]
  }

  async *stream(req: GenerateRequest, signal?: AbortSignal): AsyncGenerator<StreamEvent> {
    // structuredClone so later mutation of the agent's history doesn't rewrite what we recorded
    this.requests.push(structuredClone(req))
    const events = this.turns[this.turn++]
    if (!events) throw new Error(`MockProvider: no scripted turn #${this.turn} (agent called the model too many times)`)
    for (const e of events) {
      if (signal?.aborted) throw new DOMException("aborted", "AbortError")
      await Promise.resolve()
      yield e
    }
  }
}

/** Helpers to script turns concisely. */
export const say = (text: string): StreamEvent[] => [
  { type: "text-delta", text },
  { type: "finish", reason: "stop" },
]

export const callTool = (name: string, args: unknown, id = `call_${name}`): StreamEvent[] => [
  { type: "tool-call", call: { id, name, arguments: typeof args === "string" ? args : JSON.stringify(args) } },
  { type: "finish", reason: "tool_calls" },
]
