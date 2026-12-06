"use client";

import { useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { PageHeader } from "@/components/shell/PageHeader";
import { ResumeCard } from "@/components/people/ResumeCard";
import { FACT_MAX, FACT_SECTIONS, factId, factsOf, type Fact, type FactSection } from "@/lib/profile/facts";
import { useProfile } from "@/lib/profile/store";
import type { ModelProfile } from "@/lib/profile/types";
import { Accounts } from "./Accounts";

/**
 * Everything about the creator, in one place they can edit any time: what step 1
 * filled in, their accounts, and their résumé. Not a step of the path. Any change
 * clears the last model run, so step 3 re-runs with it.
 */
export function Profile() {
  const { profile, patchProfile, ready } = useProfile();
  const edit = (patch: Partial<ModelProfile>) => patchProfile({ ...patch, model_run: null });
  const c = profile.constraints;
  const setConstraints = (next: Partial<NonNullable<ModelProfile["constraints"]>>) =>
    edit({ constraints: { ...(c ?? {}), ...next } as NonNullable<ModelProfile["constraints"]> });
  const name = profile.creator?.name ?? "";

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Your profile" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {ready && (
          <div className="mx-auto w-full max-w-[760px] px-6 pt-12 pb-20">
            <div className="flex items-center gap-5">
              <span className="cut grid size-16 shrink-0 place-items-center bg-ink text-[28px] font-bold text-white">
                {(name.trim()[0] ?? "?").toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <input
                  value={name}
                  onChange={(e) => edit({ creator: { ...profile.creator, name: e.target.value.slice(0, 60) } })}
                  placeholder="Your name"
                  aria-label="Your name"
                  className="display w-full bg-transparent text-[36px] leading-tight outline-none placeholder:text-faint sm:text-[44px]"
                />
                <textarea
                  value={profile.creator?.occupation ?? ""}
                  onChange={(e) => edit({ creator: { ...profile.creator, occupation: e.target.value.replace(/\n/g, " ").slice(0, 120) } })}
                  rows={1}
                  placeholder="What you do"
                  aria-label="What you do"
                  className="field-sizing-content w-full resize-none bg-transparent text-[15px] leading-6 text-muted outline-none placeholder:text-faint"
                />
              </div>
            </div>

            <Section title="Your time">
              <div className="grid gap-6 sm:grid-cols-3">
                <Field label="Hours a week">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={80}
                    value={c?.hours_per_week ?? ""}
                    onChange={(e) => setConstraints({ hours_per_week: e.target.value === "" ? (undefined as unknown as number) : Math.max(0, Math.min(80, Number(e.target.value))) })}
                    placeholder="e.g. 4"
                    className="h-11 w-24 border-b-[1.5px] border-line bg-transparent font-mono text-[18px] outline-none placeholder:font-sans placeholder:text-[14px] placeholder:text-faint focus:border-ink"
                  />
                </Field>
                <Field label="1:1 calls">
                  <div className="flex gap-1.5">
                    {[
                      { v: true, label: "Open to them" },
                      { v: false, label: "No calls" },
                    ].map((o) => (
                      <button
                        key={o.label}
                        type="button"
                        aria-pressed={c?.calls === o.v}
                        onClick={() => setConstraints({ calls: o.v })}
                        className={`h-11 px-3 text-[14px] font-semibold ${c?.calls === o.v ? "cut-xs bg-ink text-white" : "shadow-[inset_0_0_0_1.5px_var(--color-line)] hover:shadow-frame"}`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="Monthly goal (optional)">
                  <span className="flex items-center gap-1 font-mono text-[18px]">
                    $
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={c?.income_target ?? ""}
                      onChange={(e) => setConstraints({ income_target: e.target.value === "" ? null : Math.max(0, Number(e.target.value)) })}
                      placeholder="500"
                      className="h-11 w-28 border-b-[1.5px] border-line bg-transparent outline-none placeholder:text-faint focus:border-ink"
                    />
                  </span>
                </Field>
              </div>
            </Section>

            <Facts profile={profile} edit={edit} />

            <Section title="Accounts">
              <Accounts />
            </Section>

            <Section title="Track record">
              <ResumeCard />
            </Section>
          </div>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-14">
      <h2 className="display mb-5 text-[26px] leading-tight">{title}</h2>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="eyebrow mb-1.5 block">{label}</span>
      {children}
    </label>
  );
}

/** Facts from onboarding, grouped like a notebook. Edit, delete or add; once touched, the creator's list sticks. */
function Facts({ profile, edit }: { profile: ModelProfile; edit: (p: Partial<ModelProfile>) => void }) {
  const facts = factsOf(profile);
  const [fresh, setFresh] = useState<string | null>(null);
  const save = (next: Fact[]) => edit({ facts: next });
  const change = (id: string, text: string) => save(facts.map((f) => (f.id === id ? { ...f, text: text.slice(0, FACT_MAX) } : f)));
  const drop = (id: string) => save(facts.filter((f) => f.id !== id));
  const add = (section: FactSection) => {
    const id = factId();
    setFresh(id);
    save([...facts, { id, section, text: "" }]);
  };

  return (
    <section className="mt-14">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="display text-[26px] leading-tight">What we know about you</h2>
        {profile.facts && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Go back to the facts from your chat? Your edits here are lost.")) edit({ facts: undefined });
            }}
            className="eyebrow hover:text-ink"
          >
            Reset to your chat
          </button>
        )}
      </div>
      <div className="mt-6 space-y-8">
        {FACT_SECTIONS.map((sec) => {
          const list = facts.filter((f) => f.section === sec.id);
          return (
            <div key={sec.id}>
              <h3 className="text-[17px] font-bold">{sec.title}</h3>
              <ul className="mt-2">
                {list.map((f) => (
                  <li key={f.id} className="group flex items-start gap-3">
                    <span className="mt-[11px] size-1.5 shrink-0 bg-ink" />
                    <textarea
                      value={f.text}
                      autoFocus={f.id === fresh}
                      onChange={(e) => change(f.id, e.target.value.replace(/\n/g, " "))}
                      onBlur={() => {
                        if (!f.text.trim()) drop(f.id);
                        setFresh(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          add(sec.id);
                        }
                      }}
                      rows={1}
                      placeholder="A fact about you"
                      aria-label={`${sec.title}: fact`}
                      className="field-sizing-content min-h-7 flex-1 resize-none bg-transparent py-1 text-[15px] leading-6 outline-none placeholder:text-faint focus:bg-sidebar"
                    />
                    <button
                      type="button"
                      onClick={() => drop(f.id)}
                      aria-label="Delete this fact"
                      className="mt-1 grid size-7 shrink-0 place-items-center text-muted opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:text-ink focus-visible:opacity-100"
                    >
                      <X className="size-3.5" strokeWidth={2.5} />
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => add(sec.id)} className="eyebrow mt-1.5 inline-flex items-center gap-1.5 hover:text-ink">
                <Plus className="size-3" strokeWidth={2.5} /> Add
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
