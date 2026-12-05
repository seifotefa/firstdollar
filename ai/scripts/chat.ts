// Terminal harness (dev only, no UI).
//   npm run chat -w ai -- interview            talk to FirstDollar, then get your one product
//   npm run chat -w ai -- ask:follower         answer the questionnaire as a follower (or ask:buyer, ask:friend)
//   npm run chat -w ai -- recommend [file]     run recommendOne on a saved profile (default: last interview)
// In the interview: /attach <path> to share a resume or LinkedIn PDF, /quit to stop.
import fs from "node:fs";
import path from "node:path";
import { stdin, stdout } from "node:process";
import readline from "node:readline/promises";
import { type Relationship, audienceTurn, extractResponse, startAudience } from "../src/ask";
import { saveResponse } from "../src/ask/store";
import { type Attachment, buildProfile, interviewTurn, startInterview } from "../src/interview";
import { ProfileIncompleteError, recommendOne } from "../src/recommend";
import type { ProfileInput } from "../src/types";
import { fetchExample } from "./marcus";

const STORE = path.resolve(process.cwd(), path.basename(process.cwd()) === "ai" ? ".store" : "ai/.store");
const LAST = path.join(STORE, "last-profile.json");
const rl = readline.createInterface({ input: stdin, output: stdout });
const say = (who: string, text: string) => console.log(`\n${who}: ${text}`);

function attachment(file: string): Attachment {
  const buf = fs.readFileSync(file);
  const ext = path.extname(file).toLowerCase();
  if (ext === ".pdf") return { name: path.basename(file), mime: "application/pdf", bytesBase64: buf.toString("base64") };
  return { name: path.basename(file), mime: "text/plain", text: buf.toString("utf8") };
}

async function showRecommendation(profile: ProfileInput): Promise<void> {
  console.log("\n(generating candidates and running the model...)");
  try {
    const r = await recommendOne(profile);
    say("FirstDollar", `Your quickest path to a first dollar: "${r.product.name}" (${r.product.type}, $${r.ticket.price}).`);
    console.log(`  About ${r.timeToFirstDollarDays} days: ${r.buildDays} days to build + first sale by launch day ${r.launchDay}${r.slow ? " (slow)" : ""}.`);
    r.why.forEach((w) => console.log(`  - ${w}`));
    if (r.note) console.log(`  Note: ${r.note}`);
    if (r.alternatives.length) console.log(`  Next fastest: ${r.alternatives.map((a) => `${a.name} (${a.timeToFirstDollarDays} days)`).join("; ")}`);
  } catch (err) {
    if (err instanceof ProfileIncompleteError) say("FirstDollar", `I still need: ${err.questions.join(" ")}`);
    else say("error", (err as Error).message);
  }
}

async function interviewMode(): Promise<void> {
  let state = startInterview();
  say("FirstDollar", state.turns[0].text);
  let pending: Attachment[] = [];
  while (!state.done) {
    const line = (await rl.question("\nyou: ")).trim();
    if (line === "/quit") return;
    if (line.startsWith("/attach ")) {
      try {
        pending.push(attachment(line.slice(8).trim()));
        console.log("  (attached; it goes with your next message)");
      } catch (err) {
        console.log(`  (could not read file: ${(err as Error).message})`);
      }
      continue;
    }
    const res = await interviewTurn(state, line, pending);
    pending = [];
    state = res.state;
    say("FirstDollar", res.reply);
  }
  console.log("\n(building your profile...)");
  const profile = await buildProfile(state);
  fs.mkdirSync(STORE, { recursive: true });
  fs.writeFileSync(LAST, JSON.stringify(profile, null, 1));
  console.log(`(profile saved to ${LAST})`);
  await showRecommendation(profile);
}

async function loadProfile(file?: string): Promise<ProfileInput> {
  if (file) return JSON.parse(fs.readFileSync(file, "utf8"));
  if (fs.existsSync(LAST)) return JSON.parse(fs.readFileSync(LAST, "utf8"));
  console.log("(no saved interview; using the model's example persona)");
  return fetchExample();
}

async function askMode(relationship: Relationship): Promise<void> {
  const profile = await loadProfile(process.argv[3]);
  let session = startAudience(profile, relationship);
  say("FirstDollar", session.turns[0].text);
  while (!session.done) {
    const res = await audienceTurn(profile, session, await rl.question("\nyou: "));
    session = res.session;
    if (res.nextQuestion) say("FirstDollar", res.nextQuestion);
  }
  const consent = /^y/i.test(await rl.question(`\nShare your answers with ${profile.creator?.name ?? "the creator"}? (y/n) `));
  const response = await extractResponse(profile, session, consent);
  if (!response) return say("FirstDollar", "Got it. Nothing was saved.");
  saveResponse(response);
  say("FirstDollar", "Thanks! Saved:");
  console.log(JSON.stringify(response, null, 1));
}

const mode = process.argv[2] ?? "interview";
try {
  if (mode === "interview") await interviewMode();
  else if (mode.startsWith("ask:")) await askMode(mode.slice(4) as Relationship);
  else if (mode === "recommend") await showRecommendation(await loadProfile(process.argv[3]));
  else console.log("usage: chat [interview | ask:follower | ask:buyer | ask:friend | recommend [file]]");
} finally {
  rl.close();
}
