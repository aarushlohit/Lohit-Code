import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { gatewayWarnings, loadConfig } from "./config"

let home: string
let cwd: string
beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), "lohit-home-"))
  cwd = await mkdtemp(join(tmpdir(), "lohit-cwd-"))
})
afterAll(async () => {
  await rm(home, { recursive: true, force: true })
  await rm(cwd, { recursive: true, force: true })
})

const writeGlobal = async (obj: unknown) => {
  await mkdir(join(home, ".config", "lohit"), { recursive: true })
  await writeFile(join(home, ".config", "lohit", "lohit.json"), JSON.stringify(obj))
}

describe("loadConfig", () => {
  test("defaults are safe: loopback, free-only, no model", async () => {
    const c = await loadConfig({ cwd, home, env: {} })
    expect(c.gateway.url).toBe("http://127.0.0.1:20128/v1")
    expect(c.freeOnly).toBe(true)
    expect(c.model).toBe("")
    expect(c.allowedModels).toEqual([])
  })

  test("precedence: global < project < env", async () => {
    await writeGlobal({ model: "global/m", maxSteps: 5, gateway: { idleTimeoutMs: 1000 } })
    await writeFile(join(cwd, "lohit.json"), JSON.stringify({ model: "project/m" }))
    const c = await loadConfig({ cwd, home, env: { LOHIT_MODEL: "env/m", LOHIT_GATEWAY_TOKEN: "t" } })
    expect(c.model).toBe("env/m")
    expect(c.maxSteps).toBe(5)
    expect(c.gateway).toEqual({ url: "http://127.0.0.1:20128/v1", idleTimeoutMs: 1000 })
    expect(c.gatewayToken).toBe("t")
    expect(c.sources).toHaveLength(2)
    await rm(join(cwd, "lohit.json"))
  })

  test("rejects a token stored in a config file", async () => {
    await writeFile(join(cwd, "lohit.json"), JSON.stringify({ gatewayToken: "sk-leak" }))
    await expect(loadConfig({ cwd, home, env: {} })).rejects.toThrow(/LOHIT_GATEWAY_TOKEN/)
    await rm(join(cwd, "lohit.json"))
  })

  test("rejects unknown keys and allowlist entries without evidence", async () => {
    await writeFile(join(cwd, "lohit.json"), JSON.stringify({ allowedModels: [{ id: "x" }] }))
    await expect(loadConfig({ cwd, home, env: {} })).rejects.toThrow(/invalid config/)
    await writeFile(join(cwd, "lohit.json"), JSON.stringify({ modle: "typo" }))
    await expect(loadConfig({ cwd, home, env: {} })).rejects.toThrow(/invalid config/)
    await rm(join(cwd, "lohit.json"))
  })

  test("warns on remote plain-HTTP gateway, missing token, free-only off", async () => {
    const c = await loadConfig({ cwd, home, env: { LOHIT_GATEWAY_URL: "http://10.0.0.5:20128/v1", LOHIT_FREE_ONLY: "false" } })
    const w = gatewayWarnings(c).join("\n")
    expect(w).toContain("not HTTPS")
    expect(w).toContain("LOHIT_GATEWAY_TOKEN")
    expect(w).toContain("free-only mode is OFF")
  })
})
