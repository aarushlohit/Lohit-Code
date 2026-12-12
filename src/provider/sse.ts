/**
 * Minimal Server-Sent Events parser: bytes in, `data:` payloads out.
 * Handles chunk boundaries anywhere (mid-line, mid-UTF-8 char), CRLF, comments,
 * and multi-line data fields. Spec: https://html.spec.whatwg.org/multipage/server-sent-events.html
 */
export async function* parseSSE(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder()
  let buffer = ""
  let data: string[] = []

  function* flushLine(line: string): Generator<string> {
    if (line === "") {
      if (data.length) yield data.join("\n")
      data = []
      return
    }
    if (line.startsWith(":")) return // comment / keep-alive
    const colon = line.indexOf(":")
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? "" : line.slice(colon + 1)
    if (value.startsWith(" ")) value = value.slice(1)
    if (field === "data") data.push(value)
  }

  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true })
    let nl: number
    while ((nl = buffer.search(/\r\n|\r|\n/)) !== -1) {
      // A lone trailing "\r" may be the first half of "\r\n" split across chunks.
      if (nl === buffer.length - 1 && buffer[nl] === "\r") break
      const line = buffer.slice(0, nl)
      buffer = buffer.slice(nl + (buffer.startsWith("\r\n", nl) ? 2 : 1))
      yield* flushLine(line)
    }
  }
  buffer += decoder.decode()
  if (buffer) yield* flushLine(buffer)
  yield* flushLine("")
}
