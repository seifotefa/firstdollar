// npm run voice:sync -w ai [-- --dry-run]
// Creates or updates the FirstDollar agent on ElevenLabs from agent.config.json + prompt.ts.
// Client tools are created/updated by exact name (POST/PATCH /v1/convai/tools) and attached by tool_ids.
// Needs ELEVENLABS_API_KEY (server only). Set ELEVENLABS_AGENT_ID to update an existing agent; without it
// a new agent is created and its id printed. ELEVENLABS_VOICE_ID overrides the default voice.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FIRST_MESSAGE, PROMPT_VERSION, SYSTEM_PROMPT } from "../prompt";

const here = path.dirname(fileURLToPath(import.meta.url));
const API = "https://api.elevenlabs.io/v1/convai";

for (const f of [path.join(here, "../../../.env.local"), path.join(here, "../../../platform/.env.local"), path.join(here, "../../.env")]) {
  try {
    if (fs.existsSync(f)) process.loadEnvFile(f);
  } catch {
    // ignore unreadable env files
  }
}

export type ToolSpec = {
  name: string;
  description: string;
  expects_response: boolean;
  response_timeout_secs: number;
  pre_tool_speech?: "auto" | "force" | "off";
  parameters: { type: "object"; properties: Record<string, Record<string, unknown>>; required: string[] };
};
export type AgentConfig = {
  name: string;
  language: string;
  llm: string; // pinned: the ElevenLabs default (deepseek flash) called tools unreliably in live tests
  voice_id_default: string;
  turn?: { turn_eagerness?: "patient" | "normal" | "eager"; turn_timeout?: number };
  asr_keywords?: string[];
  dynamic_variable_placeholders: Record<string, string>;
  client_events: string[];
  overrides: Record<string, unknown>;
  tools: ToolSpec[];
};

export function loadConfig(): AgentConfig {
  return JSON.parse(fs.readFileSync(path.join(here, "agent.config.json"), "utf8")) as AgentConfig;
}

export function toolBody(t: ToolSpec) {
  return { tool_config: { type: "client", ...t } };
}

export function agentBody(cfg: AgentConfig, toolIds: string[]) {
  return {
    name: cfg.name,
    tags: ["firstdollar"],
    conversation_config: {
      agent: {
        first_message: FIRST_MESSAGE,
        language: cfg.language,
        prompt: { prompt: SYSTEM_PROMPT, llm: cfg.llm, tool_ids: toolIds },
        dynamic_variables: { dynamic_variable_placeholders: cfg.dynamic_variable_placeholders },
      },
      tts: { voice_id: process.env.ELEVENLABS_VOICE_ID || cfg.voice_id_default },
      ...(cfg.turn ? { turn: cfg.turn } : {}),
      ...(cfg.asr_keywords?.length ? { asr: { keywords: cfg.asr_keywords } } : {}),
      conversation: { client_events: cfg.client_events },
    },
    platform_settings: { overrides: { conversation_config_override: cfg.overrides } },
  };
}

async function api(method: string, url: string, body?: unknown): Promise<any> {
  const res = await fetch(url, {
    method,
    headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY!, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url.replace(API, "")} -> ${res.status}: ${text.slice(0, 500)}`);
  return text ? JSON.parse(text) : {};
}

async function findTool(name: string): Promise<string | null> {
  let cursor: string | undefined;
  do {
    const q = new URLSearchParams({ types: "client", search: name, page_size: "100", ...(cursor ? { cursor } : {}) });
    const page = await api("GET", `${API}/tools?${q}`);
    const hit = (page.tools ?? []).find((t: any) => t.tool_config?.name === name);
    if (hit) return hit.id as string;
    cursor = page.has_more ? page.next_cursor : undefined;
  } while (cursor);
  return null;
}

async function main() {
  const dry = process.argv.includes("--dry-run");
  const cfg = loadConfig();
  if (dry) {
    console.log(JSON.stringify({ tools: cfg.tools.map(toolBody), agent: agentBody(cfg, cfg.tools.map((t) => `<id:${t.name}>`)) }, null, 2));
    return;
  }
  if (!process.env.ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY is not set (put it in .env.local; it never goes to the browser)");

  const ids: string[] = [];
  for (const t of cfg.tools) {
    const existing = await findTool(t.name);
    const res = existing ? await api("PATCH", `${API}/tools/${existing}`, toolBody(t)) : await api("POST", `${API}/tools`, toolBody(t));
    ids.push(res.id ?? existing);
    console.log(`${existing ? "updated" : "created"} tool ${t.name} (${res.id ?? existing})`);
  }

  const body = agentBody(cfg, ids);
  const agentId = process.env.ELEVENLABS_AGENT_ID;
  if (agentId) {
    await api("PATCH", `${API}/agents/${agentId}`, { ...body, version_description: `prompt ${PROMPT_VERSION}` });
    console.log(`updated agent ${agentId} (prompt ${PROMPT_VERSION})`);
  } else {
    const res = await api("POST", `${API}/agents/create`, body);
    console.log(`created agent ${res.agent_id} (prompt ${PROMPT_VERSION})\nAdd to .env.local:  ELEVENLABS_AGENT_ID=${res.agent_id}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((err) => {
    console.error(`voice:sync failed: ${(err as Error).message}`);
    process.exit(1);
  });
}
