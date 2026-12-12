/**
 * Deterministic fake OpenAI-compatible gateway for local development. No real model, no quota.
 *
 *   bun scripts/fake-gateway.ts            # listens on 127.0.0.1:20999
 *   LOHIT_GATEWAY_URL=http://127.0.0.1:20999/v1 LOHIT_MODEL=fake/coder bun run lohit
 *
 * Behaviour: if the request offers a `read` tool and the last message is from the user and
 * mentions a file name (word.ext), it asks to read that file (streamed in fragments, like real
 * providers). After a tool result, it replies with a short summary of what it received.
 * Otherwise it echoes the prompt.
 */
const port = Number(process.env.PORT ?? 20999)
const enc = new TextEncoder()

Bun.serve({
  port,
  hostname: "127.0.0.1",
  async fetch(req) {
    const { pathname } = new URL(req.url)
    if (pathname === "/v1/models") return Response.json({ object: "list", data: [{ id: "fake/coder", owned_by: "fake" }] })
    if (pathname !== "/v1/chat/completions") return new Response("not found", { status: 404 })

    const body = (await req.json()) as { messages: { role: string; content: string | null }[]; tools?: { function: { name: string } }[] }
    const last = body.messages.at(-1)!
    const canRead = body.tools?.some((t) => t.function.name === "read")
    const file = last.role === "user" ? last.content?.match(/[\w./-]+\.\w+/)?.[0] : undefined

    const chunks: unknown[] = []
    if (canRead && file) {
      const args = JSON.stringify({ path: file, limit: 20 })
      const mid = Math.floor(args.length / 2)
      chunks.push(
        { choices: [{ delta: { tool_calls: [{ index: 0, id: "call_1", function: { name: "read", arguments: args.slice(0, mid) } }] } }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: args.slice(mid) } }] } }] },
        { choices: [{ delta: {}, finish_reason: "tool_calls" }] },
      )
    } else {
      const text =
        last.role === "tool"
          ? `I read it. First line: "${(last.content ?? "").split("\n")[0]}". (${(last.content ?? "").split("\n").length} lines received)`
          : `You said: ${last.content}`
      for (const word of text.split(/(?<= )/)) chunks.push({ choices: [{ delta: { content: word } }] })
      chunks.push({ choices: [{ delta: {}, finish_reason: "stop" }] })
    }
    chunks.push({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } })

    const stream = new ReadableStream({
      async start(c) {
        for (const ch of chunks) {
          c.enqueue(enc.encode(`data: ${JSON.stringify(ch)}\n\n`))
          await Bun.sleep(15)
        }
        c.enqueue(enc.encode("data: [DONE]\n\n"))
        c.close()
      },
    })
    return new Response(stream, { headers: { "content-type": "text/event-stream" } })
  },
})
console.log(`fake gateway on http://127.0.0.1:${port}/v1`)
