import { describe, expect, test } from "bun:test"
import { parseSSE } from "./sse"

function streamOf(...chunks: (string | Uint8Array)[]) {
  const enc = new TextEncoder()
  return new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(typeof ch === "string" ? enc.encode(ch) : ch)
      c.close()
    },
  })
}

const all = async (s: ReadableStream<Uint8Array>) => Array.fromAsync(parseSSE(s))

describe("parseSSE", () => {
  test("basic events", async () => {
    expect(await all(streamOf("data: a\n\ndata: b\n\n"))).toEqual(["a", "b"])
  })

  test("event split mid-line across chunks", async () => {
    expect(await all(streamOf("da", "ta: hel", "lo\n", "\n"))).toEqual(["hello"])
  })

  test("CRLF split between chunks is one line break, not two", async () => {
    expect(await all(streamOf("data: x\r", "\ndata: y\r\n\r\n"))).toEqual(["x\ny"])
  })

  test("comments and other fields ignored", async () => {
    expect(await all(streamOf(": keep-alive\nevent: msg\nid: 1\ndata: z\n\n"))).toEqual(["z"])
  })

  test("UTF-8 char split across chunks", async () => {
    const bytes = new TextEncoder().encode("data: héllo\n\n")
    const cut = bytes.indexOf(0xc3) + 1
    expect(await all(streamOf(bytes.slice(0, cut), bytes.slice(cut)))).toEqual(["héllo"])
  })

  test("final event without trailing blank line is flushed", async () => {
    expect(await all(streamOf("data: last"))).toEqual(["last"])
  })
})
