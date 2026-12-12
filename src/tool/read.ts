/**
 * EXERCISE 2 — `read` tool (yours to implement). Contract: read.test.ts.
 *
 * Security is the point of this exercise: the model chooses `path`, so treat it as hostile.
 * Resolve it against ctx.cwd, follow symlinks (fs.promises.realpath), and refuse anything
 * whose real path is outside the real workspace root.
 *
 * Output format: one line per file line, "<lineNumber>\t<text>", numbered from 1.
 */
import { z } from "zod"
import { defineTool } from "./types"

export const readTool = defineTool({
  name: "read",
  description:
    "Read a text file in the workspace. Returns numbered lines. Use offset/limit to page through large files.",
  parameters: z.object({
    path: z.string().describe("File path, relative to the workspace root"),
    offset: z.number().int().min(1).optional().describe("1-based line to start at (default 1)"),
    limit: z.number().int().min(1).max(2000).optional().describe("Max lines to return (default 200)"),
  }),
  readOnly: true,
  async execute(args, ctx) {
    throw new Error("TODO(exercise 2): implement the read tool")
  },
})
