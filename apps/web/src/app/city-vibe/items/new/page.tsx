import { redirect } from "next/navigation";
import { getDb, getCities, getPolicies } from "@cv/db";
import { requireUser } from "@/lib/session";
import { toEditorDefaults } from "@/lib/alert-form";
import { ItemEditor } from "@/components/item-editor";
import { saveItem } from "../actions";
import { loadCategories, activeOnly } from "@/lib/categories";

export default async function NewItem({ searchParams }: { searchParams: Promise<{ error?: string; cat?: string }> }) {
  const user = await requireUser();
  if (!["RESEARCHER", "SUPER_ADMIN"].includes(user.role)) redirect("/city-vibe");
  const { error, cat } = await searchParams;
  const db = await getDb();
  const categories = await loadCategories(db);
  const active = activeOnly(categories);
  const picked = active.find((c) => c.code === cat) ?? active[0];
  if (!picked) redirect("/city-vibe");
  const [docs, policies] = await Promise.all([getCities(db), getPolicies(db)]);
  const reviewDue = new Date(new Date().getTime() + (policies.get(picked.code)?.freshnessMinutes ?? 60) * 60_000);
  const cities = docs.filter((c) => user.role === "SUPER_ADMIN" || user.cityNames.length === 0 || user.cityNames.includes(c.code)).map((c) => ({ code: c.code, name: c.name }));
  return (
    <ItemEditor action={saveItem} cities={cities} categories={categories} defaults={toEditorDefaults({ categoryCode: picked.code, priority: policies.get(picked.code)?.urgency, reviewDueAt: reviewDue }, categories)} policies={Object.fromEntries(policies)} error={error}
      title="New city vibe"
      statuses={{ approval: "Draft", verification: "Pending", publication: "Unpublished", incident: "Upcoming" }} meta={{ createdBy: user.name, revision: "1 · Draft" }} />
  );
}
