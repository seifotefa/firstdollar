import type { Metadata } from "next";
import { CrowdLive } from "@/components/crowd/CrowdLive";
import { ProfileProvider } from "@/lib/profile/store";

// Read PUBLIC_BASE_URL on each request, so a restart with a new tunnel URL is enough (no rebuild).
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Live crowd · First Dollar", robots: { index: false } };

/**
 * The big screen for a live crowd demo: a QR code for the loaded creator's form,
 * the answers as they arrive, and the model's picks rerun on them.
 * Open it on the same origin as the app (localhost), where the profile lives.
 */
export default function Page() {
  const base = process.env.PUBLIC_BASE_URL?.trim() || null;
  return (
    <ProfileProvider>
      <CrowdLive baseUrl={base} />
    </ProfileProvider>
  );
}
