import { describe, expect, test } from "bun:test"
import { MockProvider, say } from "../provider/mock"
import { ProviderError } from "../provider/types"
import { denyReason, PolicyGuardedProvider } from "./free-only"

const policy = { freeOnly: true, allowedModels: [{ id: "groq/llama", evidence: "https://example/pricing 2026-12-12" }] }

describe("free-only policy", () => {
  test("allowlisted model passes", () => expect(denyReason(policy, "groq/llama")).toBeUndefined())
  test("unknown model denied (fail closed)", () => expect(denyReason(policy, "openai/gpt-x")).toContain("allowedModels"))
  test("'free' in the name proves nothing", () => expect(denyReason(policy, "some/model:free")).toBeDefined())
  test("auto routing alias denied even if allowlisted", () => {
    expect(denyReason({ ...policy, allowedModels: [{ id: "auto", evidence: "x" }] }, "auto")).toContain("routing alias")
    expect(denyReason(policy, "auto/coding")).toContain("routing alias")
  })
  test("empty model denied", () => expect(denyReason(policy, "")).toBeDefined())
  test("freeOnly=false allows anything non-empty", () => expect(denyReason({ freeOnly: false, allowedModels: [] }, "x/y")).toBeUndefined())

  test("guard refuses BEFORE calling the inner provider", async () => {
    const inner = new MockProvider([say("hi")])
    const guarded = new PolicyGuardedProvider(inner, policy)
    let err: unknown
    try {
      await Array.fromAsync(guarded.stream({ model: "paid/model", messages: [] }))
    } catch (e) {
      err = e
    }
    expect(err).toBeInstanceOf(ProviderError)
    expect((err as ProviderError).kind).toBe("policy")
    expect(inner.requests).toHaveLength(0)
  })

  test("guard passes allowlisted requests through", async () => {
    const events = await Array.fromAsync(new PolicyGuardedProvider(new MockProvider([say("hi")]), policy).stream({ model: "groq/llama", messages: [] }))
    expect(events.at(-1)).toEqual({ type: "finish", reason: "stop" })
  })
})
