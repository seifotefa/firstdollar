import type { CreatorProfile } from "@contracts/types";
import creator from "@contracts/fixtures/creator.json";

// Skeleton only: proves the @contracts wiring. platform-agent builds the real UI.
const demo = creator as CreatorProfile;

export default function Home() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: 32 }}>
      <h1>Stanley</h1>
      <p>
        Contracts wired: {demo.name} · {demo.audienceSize.toLocaleString("en-US")} followers ·{" "}
        {demo.products.length} product(s)
      </p>
    </main>
  );
}
