"use client";

import Link from "next/link";
import { PageHeader } from "@/components/shell/PageHeader";
import { StepGate } from "@/components/step/StepGate";
import { useProfile } from "@/lib/profile/store";
import { Setup } from "./Setup";
import { Workspace } from "./Workspace";

/** Step 4: write the product the model picked. */
export function BuildIt() {
  return (
    <StepGate step="build">
      <Body />
    </StepGate>
  );
}

function Body() {
  const { profile } = useProfile();
  if (profile.build) return <Workspace key={profile.build.created_at} />;
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Build it" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {profile.model_run?.result.tickets.length ? (
          <Setup />
        ) : (
          <div className="grid h-full place-items-center px-6">
            <div className="max-w-sm text-center">
              <p className="text-[24px] font-semibold tracking-[-0.03em]">Run the model first</p>
              <p className="mt-2 text-[14px] leading-6 text-muted">Step 3 picks what you build here.</p>
              <Link href="/product" className="btn btn-primary mt-6">
                Go to your first product
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
