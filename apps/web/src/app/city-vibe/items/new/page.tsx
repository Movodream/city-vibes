import { redirect } from "next/navigation";
import { getDb, getCities, getPolicies, getSettings } from "@cv/db";
import { requireUser } from "@/lib/session";
import { toEditorDefaults } from "@/lib/alert-form";
import { ItemEditor } from "@/components/item-editor";
import { saveItem } from "../actions";
import Link from "next/link";
import { loadCategories, activeOnly } from "@/lib/categories";
import { PageHead } from "@/components/kit";

export default async function NewItem({ searchParams }: { searchParams: Promise<{ error?: string; cat?: string }> }) {
  const user = await requireUser();
  if (!["RESEARCHER", "SUPER_ADMIN"].includes(user.role)) redirect("/city-vibe");
  const { error, cat } = await searchParams;
  const db = await getDb();
  const categories = await loadCategories(db);
  const picked = activeOnly(categories).find((c) => c.code === cat);
  if (!picked) return (
    <>
      <PageHead title="New city vibe" description="Pick the category that fits. The next form asks only what that category needs." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {activeOnly(categories).map((c) => (
          <Link key={c.code} href={`/city-vibe/items/new?cat=${c.code}`} className="rounded-xl border bg-white p-4 transition hover:-translate-y-0.5 hover:border-brand-purple/50 hover:shadow-md">
            <strong className="text-sm font-bold">{c.name}</strong>
            <span className="mt-1.5 block text-xs text-muted-foreground">{c.subtypes.join(", ")}</span>
          </Link>
        ))}
      </div>
    </>
  );
  const [docs, policies] = await Promise.all([getCities(db), getPolicies(db)]);
  const reviewDue = new Date(new Date().getTime() + (policies.get(picked.code)?.freshnessMinutes ?? 60) * 60_000);
  const cities = docs.filter((c) => user.role === "SUPER_ADMIN" || user.cityNames.length === 0 || user.cityNames.includes(c.code)).map((c) => ({ code: c.code, name: c.name, tz: c.timezone }));
  return (
    <ItemEditor action={saveItem} cities={cities} categories={categories} languages={(await getSettings(db)).languages} defaults={toEditorDefaults({ categoryCode: picked.code, priority: policies.get(picked.code)?.urgency, reviewDueAt: reviewDue }, categories)} lockCategory policies={Object.fromEntries(policies)} error={error}
      title={`New ${picked.name.toLowerCase()} city vibe`}
      statuses={{ approval: "Draft", verification: "Pending", publication: "Unpublished", incident: "Upcoming" }} meta={{ createdBy: user.name, revision: "1 · Draft" }} />
  );
}
