#!/usr/bin/env bun
import { homedir } from "node:os"
import { join } from "node:path"
import { createInterface } from "node:readline/promises"
import { parseArgs } from "node:util"
import { runAgent, type AgentEvent } from "../agent/loop"
import { gatewayWarnings, loadConfig, type Config } from "../config/config"
import { denyReason, PolicyGuardedProvider } from "../policy/free-only"
import { OpenAICompatibleProvider } from "../provider/openai-compatible"
import { ProviderError, type Message, type ModelProvider } from "../provider/types"
import { SessionStore } from "../session/store"
import { readTool } from "../tool/read"
import { ToolRegistry } from "../tool/registry"

const c = {
  dim: (s: string) => `\x1b[2m${s}\x1b[22m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[22m`,
  red: (s: string) => `\x1b[31m${s}\x1b[39m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[39m`,
  cyan: (s: string) => `\x1b[36m${s}\x1b[39m`,
  green: (s: string) => `\x1b[32m${s}\x1b[39m`,
}

const SYSTEM_PROMPT = (cwd: string) =>
  [
    "You are Lohit, a terminal coding assistant working in the user's repository.",
    `Workspace root: ${cwd}`,
    "Use tools to inspect files instead of guessing. Be concise. Never claim to have run or verified something you did not.",
  ].join("\n")

const HELP = `${c.bold("lohit")} — open-source terminal coding agent (milestone 1)

Usage:
  lohit                     interactive session (same as \`lohit chat\`)
  lohit chat [--session ID] interactive session; resume with --session
  lohit run "<prompt>"      one-shot prompt, prints the answer
  lohit models              list models the gateway exposes
  lohit sessions            list recent sessions
  lohit doctor              check config, gateway and free-only policy

Options:
  -m, --model ID            override model for this run
  -h, --help

In a session: /help /tools /session /quit · Ctrl+C cancels the current turn`

async function main() {
  const { values, positionals } = parseArgs({
    args: Bun.argv.slice(2),
    allowPositionals: true,
    options: {
      model: { type: "string", short: "m" },
      session: { type: "string", short: "s" },
      help: { type: "boolean", short: "h" },
    },
  })
  if (values.help) return console.log(HELP)

  const cfg = await loadConfig()
  if (values.model) cfg.model = values.model
  const cmd = positionals[0] ?? "chat"

  switch (cmd) {
    case "doctor":
      return doctor(cfg)
    case "models":
      return listModels(cfg)
    case "sessions":
      return listSessions()
    case "run": {
      const prompt = positionals.slice(1).join(" ").trim()
      if (!prompt) throw new Error('usage: lohit run "<prompt>"')
      return oneShot(cfg, prompt)
    }
    case "chat":
      return chat(cfg, values.session)
    default:
      console.log(HELP)
      process.exitCode = 2
  }
}

// ---- wiring ----------------------------------------------------------------

function makeProvider(cfg: Config): ModelProvider {
  const raw = new OpenAICompatibleProvider({ baseURL: cfg.gateway.url, apiKey: cfg.gatewayToken, idleTimeoutMs: cfg.gateway.idleTimeoutMs })
  return new PolicyGuardedProvider(raw, cfg)
}

function makeTools(): ToolRegistry | undefined {
  try {
    return new ToolRegistry().register(readTool)
  } catch (e) {
    if (isTodo(e)) return undefined
    throw e
  }
}

function openStore(): SessionStore {
  const base = process.env.XDG_DATA_HOME || join(homedir(), ".local", "share")
  return new SessionStore(join(base, "lohit", "lohit.db"))
}

const isTodo = (e: unknown) => e instanceof Error && e.message.startsWith("TODO(exercise")

/**
 * Runs one user turn. Uses your agent loop (exercise 3) when it exists; until then falls
 * back to a plain streaming reply with no tools so the CLI is usable from day one.
 */
async function* turn(cfg: Config, provider: ModelProvider, history: Message[], signal: AbortSignal): AsyncGenerator<AgentEvent> {
  const tools = makeTools()
  if (tools) {
    try {
      const gen = runAgent({ provider, model: cfg.model, messages: history, tools, cwd: process.cwd(), maxSteps: cfg.maxSteps, signal })
      const first = await gen.next()
      if (!first.done) yield first.value
      yield* gen
      return
    } catch (e) {
      if (!isTodo(e)) throw e
    }
  }
  yield* plainTurn(cfg, provider, history, signal)
}

async function* plainTurn(cfg: Config, provider: ModelProvider, history: Message[], signal: AbortSignal): AsyncGenerator<AgentEvent> {
  let text = ""
  try {
    for await (const ev of provider.stream({ model: cfg.model, messages: history }, signal)) {
      if (ev.type === "text-delta") {
        text += ev.text
        yield ev
      }
    }
    yield { type: "message", message: { role: "assistant", content: text } }
    yield { type: "done", reason: "stop", steps: 1 }
  } catch (e) {
    const cancelled = e instanceof ProviderError && e.kind === "cancelled"
    yield { type: "done", reason: cancelled ? "cancelled" : "error", error: (e as Error).message, steps: 1 }
  }
}

function render(ev: AgentEvent) {
  switch (ev.type) {
    case "text-delta":
      process.stdout.write(ev.text)
      break
    case "tool-call":
      process.stdout.write(`\n${c.cyan("→")} ${c.dim(`${ev.call.name} ${truncate(ev.call.arguments, 100)}`)}\n`)
      break
    case "tool-result":
      process.stdout.write(
        `  ${ev.result.isError ? c.red("✗") : c.green("✓")} ${c.dim(ev.result.title ?? truncate(ev.result.output.split("\n")[0] ?? "", 100))}\n`,
      )
      break
    case "done":
      process.stdout.write("\n")
      if (ev.reason === "error") console.error(c.red(`error: ${ev.error}`))
      if (ev.reason === "cancelled") console.error(c.yellow("cancelled"))
      if (ev.reason === "max_steps") console.error(c.yellow(`stopped after ${ev.steps} steps (maxSteps)`))
      break
  }
}

const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)

function preflight(cfg: Config): boolean {
  const reason = denyReason(cfg, cfg.model)
  if (reason) {
    console.error(c.red(`blocked: ${reason}`))
    console.error(c.dim("run `lohit doctor` for details"))
    process.exitCode = 1
    return false
  }
  return true
}

// ---- commands --------------------------------------------------------------

async function oneShot(cfg: Config, prompt: string) {
  if (!preflight(cfg)) return
  const ac = new AbortController()
  process.once("SIGINT", () => ac.abort())
  const history: Message[] = [{ role: "system", content: SYSTEM_PROMPT(process.cwd()) }, { role: "user", content: prompt }]
  for await (const ev of turn(cfg, makeProvider(cfg), history, ac.signal)) {
    render(ev)
    if (ev.type === "done" && ev.reason !== "stop") process.exitCode = 1
  }
}

async function chat(cfg: Config, resumeId?: string) {
  if (!preflight(cfg)) return
  const provider = makeProvider(cfg)
  const store = openStore()
  const tools = makeTools()

  let session = resumeId ? store.get(resumeId) : undefined
  if (resumeId && !session) throw new Error(`no session ${resumeId}`)
  const history: Message[] = session ? store.messages(session.id) : [{ role: "system", content: SYSTEM_PROMPT(process.cwd()) }]

  console.log(c.bold("lohit") + c.dim(` · ${cfg.model} · free-only ${cfg.freeOnly ? "on" : c.red("OFF")} · ${process.cwd()}`))
  if (!tools) console.log(c.yellow("tools not implemented yet (exercises 1–3) — plain chat mode"))
  if (session) console.log(c.dim(`resumed ${session.id} (${history.length} messages)`))
  for (const w of gatewayWarnings(cfg)) console.log(c.yellow(`warning: ${w}`))
  console.log(c.dim("/help for commands, Ctrl+C cancels a turn, /quit exits\n"))

  const rl = createInterface({ input: process.stdin, output: process.stdout })
  let active: AbortController | undefined
  rl.on("SIGINT", () => {
    if (active) active.abort()
    else rl.close()
  })

  try {
    while (true) {
      let line: string
      try {
        line = (await rl.question(c.cyan("› "))).trim()
      } catch {
        break // closed (Ctrl+C / Ctrl+D at prompt)
      }
      if (!line) continue
      if (line.startsWith("/")) {
        const [name] = line.slice(1).split(/\s+/)
        if (name === "quit" || name === "exit") break
        if (name === "help") console.log(HELP)
        else if (name === "tools") console.log(tools ? tools.specs().map((t) => `  ${t.name} — ${t.description}`).join("\n") : "  (none yet)")
        else if (name === "session") console.log(session ? session.id : "(not saved yet)")
        else console.log(c.yellow(`unknown command /${name}`))
        continue
      }

      if (!session) {
        session = store.create({ title: truncate(line, 60), directory: process.cwd(), model: cfg.model })
        store.append(session.id, history) // system prompt
      }
      const userMsg: Message = { role: "user", content: line }
      history.push(userMsg)
      store.append(session.id, [userMsg])

      active = new AbortController()
      try {
        for await (const ev of turn(cfg, provider, history, active.signal)) {
          render(ev)
          if (ev.type === "message") {
            history.push(ev.message)
            store.append(session.id, [ev.message])
          }
        }
      } finally {
        active = undefined
      }
    }
  } finally {
    rl.close()
    store.close()
    if (session) console.log(c.dim(`\nsession saved: ${session.id}  (resume: lohit chat --session ${session.id})`))
  }
}

async function listModels(cfg: Config) {
  const models = await makeProvider(cfg).listModels()
  for (const m of models) {
    const allowed = !denyReason(cfg, m.id)
    console.log(`${allowed ? c.green("✓") : c.dim("·")} ${m.id}${m.ownedBy ? c.dim(`  (${m.ownedBy})`) : ""}`)
  }
  console.log(c.dim(`\n${models.length} models · ✓ = usable under current policy (free-only ${cfg.freeOnly ? "on" : "off"})`))
}

function listSessions() {
  const store = openStore()
  const rows = store.list()
  if (!rows.length) console.log(c.dim("no sessions yet"))
  for (const s of rows) console.log(`${s.id}  ${c.dim(new Date(s.updatedAt).toLocaleString())}  ${s.title}`)
  store.close()
}

async function doctor(cfg: Config) {
  let ok = true
  const line = (good: boolean, msg: string) => {
    if (!good) ok = false
    console.log(`${good ? c.green("✓") : c.red("✗")} ${msg}`)
  }
  console.log(c.bold("config"))
  console.log(c.dim(`  sources: ${cfg.sources.length ? cfg.sources.join(", ") : "(defaults + env only)"}`))
  console.log(`  gateway: ${cfg.gateway.url}`)
  console.log(`  model:   ${cfg.model || c.red("(none)")}`)
  console.log(`  free-only: ${cfg.freeOnly ? "on" : c.red("OFF")} · allowlisted models: ${cfg.allowedModels.length}`)
  for (const w of gatewayWarnings(cfg)) console.log(c.yellow(`  warning: ${w}`))

  console.log(c.bold("\ngateway"))
  try {
    const models = await makeProvider(cfg).listModels(AbortSignal.timeout(10_000))
    line(true, `reachable, ${models.length} models listed`)
    const ids = new Set(models.map((m) => m.id))
    for (const m of cfg.allowedModels) line(ids.has(m.id), `allowlisted ${m.id} ${ids.has(m.id) ? "is offered by the gateway" : "is NOT offered by the gateway"}`)
    console.log(c.dim("  note: a 200 from /models does not prove inference requires auth (OmniRoute docs)"))
  } catch (e) {
    line(false, `cannot list models: ${(e as Error).message}`)
  }

  console.log(c.bold("\npolicy"))
  const reason = denyReason(cfg, cfg.model)
  line(!reason, reason ?? `model ${cfg.model} allowed`)
  console.log(c.bold("\nexercises"))
  line(!!makeTools(), "tool registry + read tool (exercises 1–2)")
  if (!ok) process.exitCode = 1
}

main().catch((e) => {
  console.error(c.red(`error: ${e instanceof Error ? e.message : String(e)}`))
  process.exitCode = 1
})
