import { homedir } from "node:os"
import { join } from "node:path"
import { z } from "zod"

/**
 * Config precedence (later wins): defaults < ~/.config/lohit/lohit.json < ./lohit.json < env.
 * The gateway token is read ONLY from the environment, never from a file that could be committed.
 */
export const ConfigSchema = z
  .object({
    gateway: z
      .object({
        url: z.string().url().default("http://127.0.0.1:20128/v1"),
        idleTimeoutMs: z.number().int().positive().default(60_000),
      })
      .strict()
      .default({ url: "http://127.0.0.1:20128/v1", idleTimeoutMs: 60_000 }),
    model: z.string().default(""),
    freeOnly: z.boolean().default(true),
    allowedModels: z.array(z.object({ id: z.string().min(1), evidence: z.string().min(1) }).strict()).default([]),
    maxSteps: z.number().int().positive().max(100).default(12),
  })
  .strict()

export type Config = z.infer<typeof ConfigSchema> & { gatewayToken?: string; sources: string[] }

type Env = Record<string, string | undefined>

export async function loadConfig(opts: { cwd?: string; home?: string; env?: Env } = {}): Promise<Config> {
  const cwd = opts.cwd ?? process.cwd()
  const env = opts.env ?? process.env
  const files = [join(opts.home ?? homedir(), ".config", "lohit", "lohit.json"), join(cwd, "lohit.json")]

  let merged: Record<string, unknown> = {}
  const sources: string[] = []
  for (const path of files) {
    const file = Bun.file(path)
    if (!(await file.exists())) continue
    let parsed: unknown
    try {
      parsed = await file.json()
    } catch (e) {
      throw new Error(`${path}: invalid JSON (${(e as Error).message})`)
    }
    if (parsed && typeof parsed === "object" && "gatewayToken" in parsed) {
      throw new Error(`${path}: do not put gatewayToken in a config file; use LOHIT_GATEWAY_TOKEN`)
    }
    merged = deepMerge(merged, parsed as Record<string, unknown>)
    sources.push(path)
  }

  if (env.LOHIT_GATEWAY_URL) merged = deepMerge(merged, { gateway: { url: env.LOHIT_GATEWAY_URL } })
  if (env.LOHIT_MODEL) merged.model = env.LOHIT_MODEL
  if (env.LOHIT_FREE_ONLY !== undefined) merged.freeOnly = !/^(0|false|no)$/i.test(env.LOHIT_FREE_ONLY)

  const result = ConfigSchema.safeParse(merged)
  if (!result.success) {
    throw new Error(`invalid config (${sources.join(", ") || "defaults/env"}):\n${z.prettifyError(result.error)}`)
  }
  return { ...result.data, gatewayToken: env.LOHIT_GATEWAY_TOKEN || undefined, sources }
}

function deepMerge(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const out = { ...a }
  for (const [k, v] of Object.entries(b)) {
    const prev = out[k]
    out[k] =
      v && typeof v === "object" && !Array.isArray(v) && prev && typeof prev === "object" && !Array.isArray(prev)
        ? deepMerge(prev as Record<string, unknown>, v as Record<string, unknown>)
        : v
  }
  return out
}

/** Remote gateways must use TLS (ADR-002 / blueprint §15). */
export function gatewayWarnings(cfg: Config): string[] {
  const url = new URL(cfg.gateway.url)
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
  const w: string[] = []
  if (!loopback && url.protocol !== "https:") w.push(`gateway ${url.host} is remote but not HTTPS`)
  if (!cfg.gatewayToken) w.push("LOHIT_GATEWAY_TOKEN is not set (OmniRoute should run with REQUIRE_API_KEY=true)")
  if (!cfg.freeOnly) w.push("free-only mode is OFF — requests may incur charges")
  return w
}
