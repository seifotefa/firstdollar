import type { Metadata } from "next";
import { AskForm } from "@/components/ask/AskForm";
import { getPublicForm } from "@/lib/ask/store";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const form = await getPublicForm((await params).id);
  const title = form ? `${form.creator_first_name} asked for your help` : "First Dollar";
  return { title, description: "A few taps, about a minute.", robots: { index: false } };
}

export default async function Page({ params }: Props) {
  const form = await getPublicForm((await params).id);
  return <AskForm form={form} />;
}
