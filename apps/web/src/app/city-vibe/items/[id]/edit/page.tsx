import { redirect } from "next/navigation";
import { getPolicies, getDb, getItemDetail } from "@cv/db";
import { requireUser } from "@/lib/session";
import { CITY, toEditorDefaults } from "@/lib/alert-form";
import { statusOf, dims } from "@/lib/status";
import { ItemEditor } from "@/components/item-editor";
import { saveItem } from "../../actions";

export default async function EditItem({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const user = await requireUser();
  if (!["RESEARCHER", "SUPER_ADMIN"].includes(user.role)) redirect(`/city-vibe/items/${id}`);
  const db = await getDb();
  const { item, revisions } = await getItemDetail(db, user, id);
  const draft = revisions.find((r) => r._id.equals(item.draftRevisionId))!;
  if (draft.approvalState === "REVIEW") redirect(`/city-vibe/items/${id}`);
  const published = item.publishedRevisionId ? revisions.find((r) => r._id.equals(item.publishedRevisionId!)) : undefined;
  const now = new Date();
  const d = dims(item, draft, statusOf(item, draft, published, now), now);
  const [docs, policies] = await Promise.all([db.collection("cities").find().sort({ name: 1 }).toArray(), getPolicies(db)]);
  const cities = docs.length ? docs.map((c) => ({ code: String(c.code ?? c._id), name: String(c.name), tz: String(c.timezone ?? c.tz ?? CITY.tz) })) : [CITY];
  const tz = String((draft.content as Record<string, unknown>).timezone ?? CITY.tz);
  return (
    <ItemEditor action={saveItem} cities={cities} defaults={toEditorDefaults(draft.content, tz)} error={error} policies={Object.fromEntries(policies)} hidden={{ id, lockVersion: String(item.lockVersion) }}
      title={`Edit ${item.publicId}`}
      statuses={{ approval: d.approval.label, verification: d.verification.label, publication: d.publication.label, incident: d.incident.label }}
      meta={{ createdBy: user.name, revision: `${draft.revisionNo} · ${d.approval.label}` }} />
  );
}
