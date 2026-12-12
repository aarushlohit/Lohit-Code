import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { readTool } from "./read"

let root: string
let outside: string
const ctx = () => ({ cwd: join(root, "ws"), signal: new AbortController().signal })

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "lohit-read-"))
  const ws = join(root, "ws")
  await mkdir(join(ws, "src"), { recursive: true })
  await writeFile(join(ws, "src", "a.ts"), Array.from({ length: 300 }, (_, i) => `line ${i + 1}`).join("\n"))
  await writeFile(join(ws, "bin.dat"), new Uint8Array([0x89, 0x50, 0x00, 0x01]))
  outside = join(root, "secret.txt")
  await writeFile(outside, "TOP SECRET")
  await symlink(outside, join(ws, "sneaky.txt"))
})

afterAll(() => rm(root, { recursive: true, force: true }))

const run = (args: { path: string; offset?: number; limit?: number }) => readTool.execute(args, ctx())

describe("read tool", () => {
  test("returns numbered lines, 200 by default", async () => {
    const res = await run({ path: "src/a.ts" })
    expect(res.isError).toBeFalsy()
    const lines = res.output.trimEnd().split("\n")
    expect(lines[0]).toBe("1\tline 1")
    expect(lines).toContain("200\tline 200")
    expect(res.output).not.toContain("201\tline 201")
  })

  test("pages with offset and limit, and tells the model more remains", async () => {
    const res = await run({ path: "src/a.ts", offset: 250, limit: 10 })
    expect(res.output).toContain("250\tline 250")
    expect(res.output).toContain("259\tline 259")
    expect(res.output).not.toContain("260\tline 260")
    expect(res.output).toMatch(/offset[^0-9]*260/i) // a hint like "use offset=260 to continue"
  })

  test("missing file → error", async () => {
    const res = await run({ path: "nope.ts" })
    expect(res.isError).toBe(true)
    expect(res.output.toLowerCase()).toContain("not found")
  })

  test("directory → error", async () => {
    expect((await run({ path: "src" })).isError).toBe(true)
  })

  test("binary file → error", async () => {
    const res = await run({ path: "bin.dat" })
    expect(res.isError).toBe(true)
    expect(res.output.toLowerCase()).toContain("binary")
  })

  test("refuses ../ escapes", async () => {
    const res = await run({ path: "../secret.txt" })
    expect(res.isError).toBe(true)
    expect(res.output).not.toContain("TOP SECRET")
  })

  test("refuses absolute paths outside the workspace", async () => {
    const res = await run({ path: outside })
    expect(res.isError).toBe(true)
    expect(res.output).not.toContain("TOP SECRET")
  })

  test("refuses symlinks that point outside the workspace", async () => {
    const res = await run({ path: "sneaky.txt" })
    expect(res.isError).toBe(true)
    expect(res.output).not.toContain("TOP SECRET")
  })
})
