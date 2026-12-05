"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { PageHeader } from "@/components/shell/PageHeader";
import { StepGate } from "@/components/step/StepGate";
import { nextStep } from "@/lib/pathway";
import { useProfile } from "@/lib/profile/store";
import { AskYourPeople } from "./AskYourPeople";

/** Step 2: the network. One link, who passes it on, and what the model counts. Accounts and résumé live on the Profile page. */
export function YourPeople() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Your people" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <StepGate step="people">
          <Network />
        </StepGate>
      </div>
    </div>
  );
}

function Network() {
  const router = useRouter();
  const { profile, completeStep } = useProfile();
  const followers = (profile.socials ?? []).reduce((s, x) => s + x.followers, 0) || profile.audience?.followers || 0;

  return (
    <div className="mx-auto w-full max-w-[760px] px-6 pt-12 pb-20">
      <h1 className="display mb-10 text-[44px] leading-[0.95] sm:text-[56px]">
        Who do
        <br />
        you know?
      </h1>

      <AskYourPeople />

      <div className="mt-12 flex flex-wrap items-center gap-4 border-t border-line pt-8">
        <button
          type="button"
          onClick={() => {
            completeStep("people");
            router.push(nextStep("people")!.href);
          }}
          className="btn btn-primary h-12 px-6 text-[15px]"
        >
          Continue to your first product
          <ArrowRight className="size-4" strokeWidth={2.5} />
        </button>
        <span className="text-[13px] text-muted">
          {followers ? `${new Intl.NumberFormat("en", { notation: "compact" }).format(followers)} followers counted from ` : "Followers come from "}
          <Link href="/profile" className="font-semibold text-ink underline underline-offset-2">
            your profile
          </Link>
          .
        </span>
      </div>
    </div>
  );
}
