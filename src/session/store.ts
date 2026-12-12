import { Database } from "bun:sqlite"
import { mkdirSync } from "node:fs"
import { dirname } from "node:path"
import type { Message } from "../provider/types"

export interface SessionInfo {
  id: string
  title: string
  directory: string
  model: string
  createdAt: number
  updatedAt: number
}

const MIGRATIONS: string[] = [
  `CREATE TABLE session (
     id TEXT PRIMARY KEY,
     title TEXT NOT NULL,
     directory TEXT NOT NULL,
     model TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE TABLE message (
     session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
     seq INTEGER NOT NULL,
     role TEXT NOT NULL,
     body TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     PRIMARY KEY (session_id, seq)
   );`,
]

/** Durable session history. Messages are append-only, so a crash never corrupts earlier turns. */
export class SessionStore {
  private readonly db: Database

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true })
    this.db = new Database(path, { create: true, strict: true })
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")
    this.migrate()
  }

  private migrate() {
    const version = (this.db.query("PRAGMA user_version").get() as { user_version: number }).user_version
    for (let v = version; v < MIGRATIONS.length; v++) {
      this.db.transaction(() => {
        this.db.exec(MIGRATIONS[v]!)
        this.db.exec(`PRAGMA user_version = ${v + 1}`)
      })()
    }
  }

  create(input: { title: string; directory: string; model: string }): SessionInfo {
    const now = Date.now()
    const info: SessionInfo = { id: newId(), ...input, createdAt: now, updatedAt: now }
    this.db
      .query("INSERT INTO session VALUES ($id, $title, $directory, $model, $createdAt, $updatedAt)")
      .run({ ...info })
    return info
  }

  get(id: string): SessionInfo | undefined {
    return this.db.query(`SELECT ${COLS} FROM session WHERE id = ?`).get(id) as SessionInfo | null ?? undefined
  }

  list(limit = 20): SessionInfo[] {
    return this.db.query(`SELECT ${COLS} FROM session ORDER BY updated_at DESC LIMIT ?`).all(limit) as SessionInfo[]
  }

  append(sessionId: string, messages: Message[]) {
    if (!messages.length) return
    const now = Date.now()
    this.db.transaction(() => {
      const row = this.db.query("SELECT COALESCE(MAX(seq), -1) AS seq FROM message WHERE session_id = ?").get(sessionId) as { seq: number }
      let seq = row.seq
      const insert = this.db.query("INSERT INTO message VALUES (?, ?, ?, ?, ?)")
      for (const m of messages) insert.run(sessionId, ++seq, m.role, JSON.stringify(m), now)
      const res = this.db.query("UPDATE session SET updated_at = ? WHERE id = ?").run(now, sessionId)
      if (res.changes === 0) throw new Error(`unknown session ${sessionId}`)
    })()
  }

  messages(sessionId: string): Message[] {
    const rows = this.db.query("SELECT body FROM message WHERE session_id = ? ORDER BY seq").all(sessionId) as { body: string }[]
    return rows.map((r) => JSON.parse(r.body) as Message)
  }

  delete(sessionId: string) {
    this.db.query("DELETE FROM session WHERE id = ?").run(sessionId)
  }

  close() {
    this.db.close()
  }
}

const COLS = "id, title, directory, model, created_at AS createdAt, updated_at AS updatedAt"

/** Time-sortable id: ses_<base36 time><random>. */
function newId(): string {
  const rand = crypto.getRandomValues(new Uint8Array(6))
  return `ses_${Date.now().toString(36)}${Array.from(rand, (b) => b.toString(16).padStart(2, "0")).join("")}`
}
