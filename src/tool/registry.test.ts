import { describe, expect, test } from "bun:test"
import { z } from "zod"
import { ToolRegistry } from "./registry"
import { defineTool, MAX_TOOL_OUTPUT } from "./types"

const ctx = { cwd: "/tmp", signal: new AbortController().signal }

const add = defineTool({
  name: "add",
  description: "Add two numbers",
  parameters: z.object({ a: z.number(), b: z.number() }),
  readOnly: true,
  execute: async ({ a, b }) => ({ output: String(a + b) }),
})

const boom = defineTool({
  name: "boom",
  description: "Always throws",
  parameters: z.object({}),
  readOnly: true,
  execute: async () => {
    throw new Error("kaboom")
  },
})

const huge = defineTool({
  name: "huge",
  description: "Returns too much",
  parameters: z.object({}),
  readOnly: true,
  execute: async () => ({ output: "x".repeat(MAX_TOOL_OUTPUT + 5_000) }),
})

const call = (name: string, args: string) => ({ id: "c1", name, arguments: args })

describe("ToolRegistry", () => {
  test("register / get / specs", () => {
    const r = new ToolRegistry().register(add).register(boom)
    expect(r.get("add")).toBe(add)
    expect(r.get("nope")).toBeUndefined()
    const specs = r.specs()
    expect(specs.map((s) => s.name)).toEqual(["add", "boom"])
    expect(specs[0]!.parameters).toMatchObject({ type: "object", properties: { a: { type: "number" } }, required: ["a", "b"] })
  })

  test("rejects duplicate and invalid names", () => {
    const r = new ToolRegistry().register(add)
    expect(() => r.register(add)).toThrow()
    expect(() => r.register({ ...add, name: "Bad-Name" })).toThrow()
  })

  test("executes a valid call", async () => {
    const res = await new ToolRegistry().register(add).execute(call("add", '{"a":2,"b":3}'), ctx)
    expect(res).toMatchObject({ output: "5" })
    expect(res.isError).toBeFalsy()
  })

  test("unknown tool → error result naming the available tools", async () => {
    const res = await new ToolRegistry().register(add).execute(call("rm_rf", "{}"), ctx)
    expect(res.isError).toBe(true)
    expect(res.output).toContain("rm_rf")
    expect(res.output).toContain("add")
  })

  test("invalid JSON → error result", async () => {
    const res = await new ToolRegistry().register(add).execute(call("add", '{"a":2,'), ctx)
    expect(res.isError).toBe(true)
    expect(res.output.toLowerCase()).toContain("json")
  })

  test("schema violation → error result mentioning the bad field", async () => {
    const res = await new ToolRegistry().register(add).execute(call("add", '{"a":"two","b":3}'), ctx)
    expect(res.isError).toBe(true)
    expect(res.output).toContain("a")
  })

  test("tool exception → error result, never a throw", async () => {
    const res = await new ToolRegistry().register(boom).execute(call("boom", "{}"), ctx)
    expect(res.isError).toBe(true)
    expect(res.output).toContain("kaboom")
  })

  test("truncates oversized output and says so", async () => {
    const res = await new ToolRegistry().register(huge).execute(call("huge", "{}"), ctx)
    expect(res.output.length).toBeLessThanOrEqual(MAX_TOOL_OUTPUT + 200)
    expect(res.output.toLowerCase()).toContain("truncated")
  })
})
