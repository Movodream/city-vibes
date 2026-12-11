import { redirect } from "next/navigation";
import { getDb, getPolicies } from "@cv/db";
import { requireUser } from "@/lib/session";
import { CITY, toEditorDefaults } from "@/lib/alert-form";
import { ItemEditor } from "@/components/item-editor";
import { saveItem } from "../actions";
import Link from "next/link";
import { CATALOG } from "@cv/domain";
import { PageHead } from "@/components/kit";

export default async function NewItem({ searchParams }: { searchParams: Promise<{ error?: string; cat?: string }> }) {
  const user = await requireUser();
  if (!["RESEARCHER", "SUPER_ADMIN"].includes(user.role)) redirect("/city-vibe");
  const { error, cat } = await searchParams;
  const picked = CATALOG.find((c) => c.code === cat);
  if (!picked) return (
    <>
      <PageHead title="Create city item" />
      <div className="catgrid">
        {CATALOG.map((c) => (
          <Link key={c.code} href={`/city-vibe/items/new?cat=${c.code}`} className="catcard">
            <strong>{c.name}</strong>
            <span>{c.subtypes.join(" · ")}</span>
          </Link>
        ))}
      </div>
    </>
  );
  const db = await getDb();
  const [docs, policies] = await Promise.all([db.collection("cities").find().sort({ name: 1 }).toArray(), getPolicies(db)]);
  const reviewDue = new Date(new Date().getTime() + (policies.get(picked.code)?.freshnessMinutes ?? 60) * 60_000);
  const cities = docs.length ? docs.map((c) => ({ code: String(c.code ?? c._id), name: String(c.name), tz: String(c.timezone ?? c.tz ?? CITY.tz) })) : [CITY];
  return (
    <ItemEditor action={saveItem} cities={cities} defaults={toEditorDefaults({ categoryCode: picked.code, priority: policies.get(picked.code)?.urgency, reviewDueAt: reviewDue })} lockCategory policies={Object.fromEntries(policies)} error={error}
      title={`New ${picked.name.toLowerCase()} item`}
      statuses={{ approval: "Draft", verification: "Pending", publication: "Unpublished", incident: "Upcoming" }} meta={{ createdBy: user.name, revision: "1 · Draft" }} />
  );
}
