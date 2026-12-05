# Interfaces (v3)

Types live in [`types.ts`](./types.ts) (zod schemas plus inferred TS types). Sample data lives in [`fixtures/`](./fixtures). Changing anything here or in `types.ts` needs a `TYPE: CONTRACT` post on the board and an ACK from each affected agent before merging.

Model input and output are defined by [`model/schema.md`](../model/schema.md); the HTTP API by [`api/INTEGRATION.md`](../api/INTEGRATION.md).

## The flow

```
platform (screens) ──► ai: interviewTurn / buildProfile ──► Profile (no candidates)
platform ──► Apify (own handle) ──► Profile.audience
platform ──► ai: recommendOne(profile) ──► model API POST /run ──► RecommendOneResult ──► platform screens
```

## platform → ai — `/ai` (package `@firstdollar/ai`, import `@ai/*`)

Every LLM step. Backend: local Claude Code (`claude -p`) by default; Codex and the Anthropic API are optional.

```ts
// Step 1: About you
startInterview(opts?: { audienceKnown?: boolean }): InterviewState
interviewTurn(state: InterviewState, message: string, attachments?: Attachment[]): Promise<{ state: InterviewState; reply: string }>
buildProfile(state: InterviewState, opts?: { audience?: Partial<Audience>; audienceSources?: Record<string, string>; creator?: { name?: string; handle?: string } }): Promise<ProfileInput>
// Profile extraction includes the 8 factor scores (Profile.factors) with verbatim quotes.

// Step 2: Your people
readInsightsScreenshots(imagePaths: string[]): Promise<Partial<Audience>>
proposeSegments(profile: ProfileInput): Promise<Segment[]>
mergeAudience(...parts: Partial<Audience>[]): Audience

// Step 3: Your first product
recommendOne(profile: ProfileInput): Promise<RecommendOneResult>
// Generates candidate products, runs the model, keeps tickets with p_at_least_one_sale >= 0.5
// inside the creator's hours, and returns the one with the quickest time to first dollar:
//   build days  = creation_hours / hours_per_week * 7
//   launch day  = first launch day where cumulative expected sales >= 0.69 (≈50% chance of a sale)
// Throws ProfileIncompleteError (problems + questions to ask) when the profile cannot run.

// People layer: audience questionnaire
askQuestions(profile: ProfileInput): Promise<string[]>   // the 3-4 questions for /api/ask/:creatorId
// AudienceResponse[] feed back into segments and fit scores.

// Step 5: Launch week
launchCopy(profile: Profile, result: RecommendOneResult): Promise<{ day: number; channel: string; text: string }[]>   // posts and DMs on the model's launch days
```

Signatures marked here are the target; check `ai/src/index.ts` on the `ai` branch for what is live.

## platform → Apify

Platform calls a no-login Instagram profile actor for the creator's **own** handle, only after the creator consents. The result is mapped into `Profile.audience` (`followers`, `avg_views_per_post`, `posts`, `engagement_rate`) and its source recorded in `Profile.sources`. Insights screenshots go through `readInsightsScreenshots` and are merged with `mergeAudience`.

## ai → model API

```
POST http://localhost:8787/run?seed=42&rank_by=p_sale    body: Profile    -> ModelResult
GET  http://localhost:8787/health                                         -> { ok, engine_version }
```

Base URL comes from `MODEL_API_URL`. Errors are JSON `{ error, message, problems? }` (`ModelProblems`).

## Platform routes (owned by Seif)

```
POST /api/interview          body: { state, message, attachments? }   -> { state, reply }
POST /api/profile            body: { state, audience? }               -> ProfileInput
POST /api/audience/instagram body: { handle, consent: true }          -> Partial<Audience>
POST /api/audience/insights  multipart: screenshots                   -> Partial<Audience>
POST /api/recommend          body: ProfileInput                       -> RecommendOneResult
GET  /api/ask/:creatorId     public audience form                     -> { questions: string[] }
POST /api/ask/:creatorId     body: AudienceResponse                   -> { id }
```

No routes are live on `origin/platform` yet (the app keeps progress in the browser); `/api/recommend` and `/api/ask/*` are the first two needed. Seif may rename the others; post a `TYPE: CONTRACT` if so.

## Storage

Without Supabase the app keeps progress in the browser and every layer reads `contracts/fixtures/*.json`. With Supabase: `profiles` (`Profile`), `runs` (`RecommendOneResult`), `audience_responses` (`AudienceResponse`). Platform writes all three.

## Deprecated (v2)

`Signal`, `ProductScore`, `Recommendation`, `WarmPath`, `scoreProduct`, `recommend`, `warmPaths` and the 0.35/0.30/0.20/0.15 weights are replaced by the model. The types stay in `types.ts` marked `@deprecated` until every agent ACKs, then they are deleted.
