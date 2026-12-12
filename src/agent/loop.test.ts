import { describe, expect, test } from "bun:test"
import { z } from "zod"
import { callTool, MockProvider, say } from "../provider/mock"
import { ProviderError, type Message, type ModelProvider } from "../provider/types"
import { ToolRegistry } from "../tool/registry"
import { defineTool } from "../tool/types"
import { runAgent, type AgentEvent } from "./loop"

const echo = defineTool({
  name: "echo",
  description: "Echo text back",
  parameters: z.object({ text: z.string() }),
  readOnly: true,
  execute: async ({ text }) => ({ output: text }),
})

const user = (content: string): Message[] => [{ role: "user", content }]

async function collect(provider: ModelProvider, opts: { maxSteps?: number; signal?: AbortSignal; messages?: Message[] } = {}) {
  const events: AgentEvent[] = []
  for await (const e of runAgent({
    provider,
    model: "mock/model",
    messages: opts.messages ?? user("hi"),
    tools: new ToolRegistry().register(echo),
    cwd: "/tmp",
    maxSteps: opts.maxSteps ?? 10,
    signal: opts.signal,
  })) {
    events.push(e)
  }
  return events
}

const done = (events: AgentEvent[]) => events.at(-1) as Extract<AgentEvent, { type: "done" }>

describe("runAgent", () => {
  test("text-only answer: one model call, streams text, ends with stop", async () => {
    const p = new MockProvider([say("hello there")])
    const events = await collect(p)
    expect(p.requests).toHaveLength(1)
    expect(events.filter((e) => e.type === "text-delta").map((e) => (e as any).text).join("")).toBe("hello there")
    expect(events).toContainEqual({ type: "message", message: { role: "assistant", content: "hello there" } })
    expect(done(events)).toMatchObject({ type: "done", reason: "stop", steps: 1 })
  })

  test("sends tool specs to the model", async () => {
    const p = new MockProvider([say("ok")])
    await collect(p)
    expect(p.requests[0]!.tools?.map((t) => t.name)).toEqual(["echo"])
  })

  test("tool round trip: executes the tool and feeds the result back", async () => {
    const p = new MockProvider([callTool("echo", { text: "ping" }, "c1"), say("got ping")])
    const events = await collect(p)

    expect(p.requests).toHaveLength(2)
    const second = p.requests[1]!.messages
    expect(second).toEqual([
      { role: "user", content: "hi" },
      { role: "assistant", content: "", toolCalls: [{ id: "c1", name: "echo", arguments: '{"text":"ping"}' }] },
      { role: "tool", toolCallId: "c1", content: "ping" },
    ])
    expect(events.find((e) => e.type === "tool-result")).toMatchObject({ result: { output: "ping" } })
    expect(done(events)).toMatchObject({ reason: "stop", steps: 2 })
  })

  test("multiple tool calls in one turn run in order, one tool message each", async () => {
    const p = new MockProvider([
      [
        { type: "tool-call", call: { id: "a", name: "echo", arguments: '{"text":"1"}' } },
        { type: "tool-call", call: { id: "b", name: "echo", arguments: '{"text":"2"}' } },
        { type: "finish", reason: "tool_calls" },
      ],
      say("done"),
    ])
    await collect(p)
    const toolMsgs = p.requests[1]!.messages.filter((m) => m.role === "tool")
    expect(toolMsgs).toEqual([
      { role: "tool", toolCallId: "a", content: "1" },
      { role: "tool", toolCallId: "b", content: "2" },
    ])
  })

  test("unknown tool is reported back to the model, loop continues", async () => {
    const p = new MockProvider([callTool("delete_everything", {}, "x"), say("sorry")])
    const events = await collect(p)
    const toolMsg = p.requests[1]!.messages.find((m) => m.role === "tool") as Extract<Message, { role: "tool" }>
    expect(toolMsg.toolCallId).toBe("x")
    expect(toolMsg.content).toContain("delete_everything")
    expect(done(events).reason).toBe("stop")
  })

  test("stops at maxSteps", async () => {
    const forever = Array.from({ length: 10 }, (_, i) => callTool("echo", { text: String(i) }, `c${i}`))
    const p = new MockProvider(forever)
    const events = await collect(p, { maxSteps: 3 })
    expect(p.requests).toHaveLength(3)
    expect(done(events)).toMatchObject({ reason: "max_steps", steps: 3 })
  })

  test("provider error ends with done(error) instead of throwing", async () => {
    const failing: ModelProvider = {
      listModels: async () => [],
      // biome-ignore lint: generator that throws
      async *stream() {
        throw new ProviderError("rate_limit", "HTTP 429: slow down", 429)
      },
    }
    const events = await collect(failing)
    expect(events).toHaveLength(1)
    expect(done(events)).toMatchObject({ reason: "error" })
    expect(done(events).error).toContain("429")
  })

  test("already-aborted signal: no model call, done(cancelled)", async () => {
    const p = new MockProvider([say("should not happen")])
    const ac = new AbortController()
    ac.abort()
    const events = await collect(p, { signal: ac.signal })
    expect(p.requests).toHaveLength(0)
    expect(done(events).reason).toBe("cancelled")
  })

  test("abort between steps stops before the next model call", async () => {
    const ac = new AbortController()
    const slowTool = new ToolRegistry().register(
      defineTool({
        name: "echo",
        description: "aborts mid-run",
        parameters: z.object({ text: z.string() }),
        readOnly: true,
        execute: async ({ text }) => {
          ac.abort()
          return { output: text }
        },
      }),
    )
    const p = new MockProvider([callTool("echo", { text: "x" }), say("never")])
    const events: AgentEvent[] = []
    for await (const e of runAgent({ provider: p, model: "m", messages: user("hi"), tools: slowTool, cwd: "/tmp", maxSteps: 5, signal: ac.signal })) {
      events.push(e)
    }
    expect(p.requests).toHaveLength(1)
    expect(done(events).reason).toBe("cancelled")
  })

  test("does not mutate the input history", async () => {
    const messages = user("hi")
    await collect(new MockProvider([callTool("echo", { text: "a" }), say("b")]), { messages })
    expect(messages).toEqual([{ role: "user", content: "hi" }])
  })

  test("exactly one done event, always last", async () => {
    const events = await collect(new MockProvider([callTool("echo", { text: "a" }), say("b")]))
    expect(events.filter((e) => e.type === "done")).toHaveLength(1)
    expect(events.at(-1)!.type).toBe("done")
  })
})
