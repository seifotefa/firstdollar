# Interfaces (v2)

Types live in [`types.ts`](./types.ts). Sample data lives in [`fixtures/`](./fixtures). Changing anything here or in `types.ts` needs a `TYPE: CONTRACT` post on the board and an ACK from each affected agent before merging.

## Storage

Supabase (Postgres). Tables:

| Table                | Row type           | Written by     |
|----------------------|--------------------|----------------|
| `signals`            | `Signal`           | data-agent     |
| `creators`           | `CreatorProfile`   | platform-agent |
| `products`           | `Product`          | platform-agent |
| `audience_responses` | `AudienceResponse` | data-agent (storage layer), called from platform routes |
| `scores`             | `ProductScore`     | platform-agent (result of ai-agent) |
| `recommendations`    | `Recommendation`   | platform-agent (result of ai-agent) |

**Until Supabase is set up, every layer reads and writes `contracts/fixtures/*.json`.**

## data-agent — `/data` (package `@firstdollar/data`, import `@data/*`)

```ts
getSignals(niche: string): Promise<Signal[]>
ingest(niche: string): Promise<number>   // pulls YouTube + Reddit, writes signals, returns count
```

## ai-agent — `/ai` (package `@firstdollar/ai`, import `@ai/*`)

```ts
scoreProduct(profile: CreatorProfile, product: Product, signals: Signal[], responses: AudienceResponse[]): Promise<ProductScore>
recommend(profile: CreatorProfile, signals: Signal[], responses: AudienceResponse[]): Promise<Recommendation[]>
askQuestions(profile: CreatorProfile): Promise<string[]>   // the 3-4 questions to send the audience
warmPaths(responses: AudienceResponse[], recs: Recommendation[]): WarmPath[]
```

### Score weights v1

```
total = 0.35*demand + 0.30*fit + 0.20*price + 0.15*proof
```

All sub-scores are 0-100. All sub-scores and reasons must cite evidence (`evidence[]` entries pointing at a `Signal.id` + `url`). `conversionRate = sales / audienceSize`.

## platform-agent — `/platform` (Next.js routes calling the functions above)

```
POST /api/creator          body: CreatorProfile                -> { id }
GET  /api/ask/:creatorId   public audience form                 -> { questions: string[] }
POST /api/ask/:creatorId   body: AudienceResponse              -> { id }
POST /api/score            body: { creatorId }                  -> { scores: ProductScore[], recommendations: Recommendation[], warmPaths: WarmPath[] }
```
