import type { StepId } from "@/lib/pathway";
import { STEPS } from "@/lib/pathway";
import { PageHeader } from "@/components/shell/PageHeader";
import { StepGate } from "./StepGate";

/** Placeholder for steps that are not built yet. */
export function ComingNext({ step }: { step: StepId }) {
  const meta = STEPS.find((s) => s.id === step)!;
  return (
    <div className="flex h-full flex-col">
      <PageHeader title={meta.title} />
      <div className="min-h-0 flex-1">
        <StepGate step={step}>
          <div className="grid h-full place-items-center px-6">
            <div className="max-w-sm text-center">
              <p className="text-[24px] font-semibold tracking-[-0.03em]">{meta.title}</p>
              <p className="mt-2 text-[14px] text-muted">This step isn&apos;t built yet.</p>
            </div>
          </div>
        </StepGate>
      </div>
    </div>
  );
}
