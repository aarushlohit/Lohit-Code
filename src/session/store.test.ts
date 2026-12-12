import { afterAll, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Message } from "../provider/types"
import { SessionStore } from "./store"

const dirs: string[] = []
afterAll(() => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))))

describe("SessionStore", () => {
  test("create, append, read back in order", () => {
    const s = new SessionStore(":memory:")
    const info = s.create({ title: "t", directory: "/w", model: "m" })
    expect(info.id).toMatch(/^ses_/)
    const msgs: Message[] = [
      { role: "user", content: "hi" },
      { role: "assistant", content: "", toolCalls: [{ id: "c", name: "read", arguments: "{}" }] },
      { role: "tool", toolCallId: "c", content: "x" },
    ]
    s.append(info.id, msgs.slice(0, 1))
    s.append(info.id, msgs.slice(1))
    expect(s.messages(info.id)).toEqual(msgs)
  })

  test("survives reopening (resume after restart)", async () => {
    const dir = await mkdtemp(join(tmpdir(), "lohit-db-"))
    dirs.push(dir)
    const path = join(dir, "nested", "lohit.db")
    const a = new SessionStore(path)
    const { id } = a.create({ title: "persist", directory: "/w", model: "m" })
    a.append(id, [{ role: "user", content: "remember me" }])
    a.close()
    const b = new SessionStore(path)
    expect(b.get(id)?.title).toBe("persist")
    expect(b.messages(id)).toEqual([{ role: "user", content: "remember me" }])
    b.close()
  })

  test("list orders by most recently updated; delete cascades", () => {
    const s = new SessionStore(":memory:")
    const a = s.create({ title: "a", directory: "/w", model: "m" })
    const b = s.create({ title: "b", directory: "/w", model: "m" })
    s.append(a.id, [{ role: "user", content: "bump" }])
    expect(s.list().map((x) => x.title)[0]).toBe("a")
    s.delete(a.id)
    expect(s.get(a.id)).toBeUndefined()
    expect(s.messages(a.id)).toEqual([])
    expect(s.list().map((x) => x.id)).toEqual([b.id])
  })

  test("append to unknown session throws", () => {
    expect(() => new SessionStore(":memory:").append("ses_nope", [{ role: "user", content: "x" }])).toThrow()
  })
})
