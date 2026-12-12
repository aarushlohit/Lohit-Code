import { afterAll, describe, expect, test } from "bun:test"
import { OpenAICompatibleProvider } from "./openai-compatible"
import { ProviderError, type StreamEvent } from "./types"

/** Fake gateway. Each test registers a handler by model name. */
type Handler = (body: any, req: Request) => Response | Promise<Response>
const handlers = new Map<string, Handler>()
let lastAuth: string | null = null

const server = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  async fetch(req) {
    lastAuth = req.headers.get("authorization")
    const url = new URL(req.url)
    if (url.pathname === "/v1/models") return Response.json({ object: "list", data: [{ id: "free/a", owned_by: "x" }, { id: "free/b" }] })
    if (url.pathname === "/v1/chat/completions") {
      const body = await req.json()
      return handlers.get(body.model)!(body, req)
    }
    return new Response("nope", { status: 404 })
  },
})
afterAll(() => server.stop(true))

const sse = (...chunks: unknown[]) =>
  new Response(chunks.map((c) => `data: ${typeof c === "string" ? c : JSON.stringify(c)}\n\n`).join(""), {
    headers: { "content-type": "text/event-stream" },
  })

const provider = (opts: Partial<ConstructorParameters<typeof OpenAICompatibleProvider>[0]> = {}) =>
  new OpenAICompatibleProvider({ baseURL: `http://127.0.0.1:${server.port}/v1/`, apiKey: "sk-test", ...opts })

const collect = (model: string, extra: object = {}, signal?: AbortSignal) =>
  Array.fromAsync(provider().stream({ model, messages: [{ role: "user", content: "hi" }], ...extra }, signal))

async function expectError(p: Promise<unknown>): Promise<ProviderError> {
  try {
    await p
  } catch (e) {
    expect(e).toBeInstanceOf(ProviderError)
    return e as ProviderError
  }
  throw new Error("expected a ProviderError")
}

describe("OpenAICompatibleProvider", () => {
  test("lists models with bearer auth", async () => {
    expect(await provider().listModels()).toEqual([{ id: "free/a", ownedBy: "x" }, { id: "free/b", ownedBy: undefined }])
    expect(lastAuth).toBe("Bearer sk-test")
  })

  test("streams text, usage and finish; sends stream + include_usage", async () => {
    let sent: any
    handlers.set("text", (body) => {
      sent = body
      return sse(
        { choices: [{ delta: { role: "assistant", content: "Hel" } }] },
        { choices: [{ delta: { content: "lo" } }] },
        { choices: [{ delta: {}, finish_reason: "stop" }] },
        { choices: [], usage: { prompt_tokens: 7, completion_tokens: 2 } },
        "[DONE]",
      )
    })
    const events = await collect("text")
    expect(sent).toMatchObject({ stream: true, stream_options: { include_usage: true } })
    expect(events).toEqual([
      { type: "text-delta", text: "Hel" },
      { type: "text-delta", text: "lo" },
      { type: "usage", usage: { inputTokens: 7, outputTokens: 2 } },
      { type: "finish", reason: "stop" },
    ])
  })

  test("assembles fragmented, interleaved tool calls and emits them only when complete", async () => {
    handlers.set("tools", () =>
      sse(
        { choices: [{ delta: { tool_calls: [{ index: 0, id: "call_a", function: { name: "read", arguments: "" } }] } }] },
        { choices: [{ delta: { tool_calls: [{ index: 1, id: "call_b", function: { name: "grep", arguments: '{"pat' } }] } }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '{"path":' } }] } }] },
        { choices: [{ delta: { tool_calls: [{ index: 1, function: { arguments: 'tern":"x"}' } }] } }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"a.ts"}' } }] } }] },
        { choices: [{ delta: {}, finish_reason: "tool_calls" }] },
        "[DONE]",
      ),
    )
    const events = await collect("tools")
    expect(events).toEqual<StreamEvent[]>([
      { type: "tool-call", call: { id: "call_a", name: "read", arguments: '{"path":"a.ts"}' } },
      { type: "tool-call", call: { id: "call_b", name: "grep", arguments: '{"pattern":"x"}' } },
      { type: "finish", reason: "tool_calls" },
    ])
  })

  test("serializes tool history in wire format", async () => {
    let sent: any
    handlers.set("wire", (body) => {
      sent = body
      return sse({ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] }, "[DONE]")
    })
    await collect("wire", {
      messages: [
        { role: "user", content: "hi" },
        { role: "assistant", content: "", toolCalls: [{ id: "c1", name: "read", arguments: "{}" }] },
        { role: "tool", toolCallId: "c1", content: "file" },
      ],
      tools: [{ name: "read", description: "d", parameters: { type: "object" } }],
    })
    expect(sent.messages).toEqual([
      { role: "user", content: "hi" },
      { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "read", arguments: "{}" } }] },
      { role: "tool", tool_call_id: "c1", content: "file" },
    ])
    expect(sent.tools).toEqual([{ type: "function", function: { name: "read", description: "d", parameters: { type: "object" } } }])
  })

  test.each([
    [401, { error: { message: "bad key" } }, "auth"],
    [429, { error: { message: "Rate limit exceeded" } }, "rate_limit"],
    [429, { error: { message: "Daily quota exhausted" } }, "quota"],
    [404, { error: { message: "model not found" } }, "not_found"],
    [503, "upstream down", "server"],
  ] as const)("HTTP %i → %s error", async (status, body, kind) => {
    handlers.set(`err${status}${kind}`, () => (typeof body === "string" ? new Response(body, { status }) : Response.json(body, { status })))
    const err = await expectError(collect(`err${status}${kind}`))
    expect(err.kind).toBe(kind)
    expect(err.status).toBe(status)
    expect(err.partial).toBe(false)
  })

  test("malformed JSON mid-stream after text → malformed, partial=true", async () => {
    handlers.set("bad", () => sse({ choices: [{ delta: { content: "par" } }] }, "{not json"))
    const err = await expectError(collect("bad"))
    expect(err.kind).toBe("malformed")
    expect(err.partial).toBe(true)
  })

  test("error object inside the stream is surfaced", async () => {
    handlers.set("streamerr", () => sse({ error: { message: "quota exceeded for today" } }))
    expect((await expectError(collect("streamerr"))).kind).toBe("quota")
  })

  test("user cancellation → cancelled", async () => {
    handlers.set("slow", () =>
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: "a" } }] })}\n\n`))
          },
        }),
        { headers: { "content-type": "text/event-stream" } },
      ),
    )
    const ac = new AbortController()
    const it = provider().stream({ model: "slow", messages: [] }, ac.signal)[Symbol.asyncIterator]()
    expect((await it.next()).value).toEqual({ type: "text-delta", text: "a" })
    ac.abort()
    const err = await expectError(it.next())
    expect(err.kind).toBe("cancelled")
    expect(err.partial).toBe(true)
  })

  test("idle timeout → timeout", async () => {
    handlers.set("hang", () => new Response(new ReadableStream({ start() {} }), { headers: { "content-type": "text/event-stream" } }))
    const p = provider({ idleTimeoutMs: 100 })
    const err = await expectError(Array.fromAsync(p.stream({ model: "hang", messages: [] })))
    expect(err.kind).toBe("timeout")
  })

  test("unreachable gateway → network", async () => {
    const p = new OpenAICompatibleProvider({ baseURL: "http://127.0.0.1:1/v1" })
    expect((await expectError(p.listModels())).kind).toBe("network")
  })
})
