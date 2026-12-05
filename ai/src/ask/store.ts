// Audience responses on disk (fixtures pattern) until platform storage exists.
// ai/.store/responses.json, gitignored: it holds real people's answers.
import fs from "node:fs";
import path from "node:path";
import type { FirstDollarResponse } from "./index";

function file(): string {
  const cwd = process.cwd();
  const dir = process.env.FIRSTDOLLAR_STORE_DIR
    ?? (path.basename(cwd) === "ai" ? path.join(cwd, ".store") : fs.existsSync(path.join(cwd, "ai", "src")) ? path.join(cwd, "ai", ".store") : path.join(cwd, "..", "ai", ".store"));
  return path.join(dir, "responses.json");
}

function readAll(): FirstDollarResponse[] {
  try {
    return JSON.parse(fs.readFileSync(file(), "utf8")) as FirstDollarResponse[];
  } catch {
    return [];
  }
}

export function saveResponse(r: FirstDollarResponse): void {
  const all = readAll().filter((x) => x.id !== r.id);
  all.push(r);
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(all, null, 1));
}

export function listResponses(creatorId: string): FirstDollarResponse[] {
  return readAll().filter((r) => r.creatorId === creatorId);
}
