import Link from "next/link";
import { LuPencil } from "react-icons/lu";
import { categoryName } from "@cv/domain";
import { Button } from "@/components/ui/button";
import { Details, Tag } from "@/components/kit";
import { Pop } from "@/components/pop";
import { cityName, hmz } from "@/lib/format";
import { dims } from "@/lib/status";
import type { AlertRow } from "@/lib/alerts";
import { deleteDraft, deleteAnyAlert } from "@/app/city-vibe/items/actions";

/** View, Edit and Delete for one city vibe in a list. The server still checks every rule; this only decides which buttons to offer. */
export function AlertActions({ row, role, now, back }: { row: AlertRow; role: string; now: Date; back: string }) {
  const { item, draft, published, shown } = row;
  const d = dims(item, draft, row.status, now);
  const id = String(item._id);
  const writer = ["RESEARCHER", "SUPER_ADMIN"].includes(role);
  const admin = role === "SUPER_ADMIN";
  // A super admin can edit any city vibe that is not mid-review (editing a live one starts a new version; the live one stays until it is approved).
  const canEdit = admin ? draft.approvalState !== "REVIEW" : writer && draft.approvalState !== "REVIEW" && !(published && draft.approvalState === "APPROVED");
  const canDelete = admin || (writer && !published && draft.approvalState === "DRAFT");
  const sent = Boolean(published) || draft.approvalState !== "DRAFT";
  return (
    <div className="flex justify-end gap-1.5">
      <Pop label="View" title={String(shown.title ?? "Untitled draft")} description={`${item.publicId} · ${categoryName(item.categoryCode)} · ${cityName(item.cityName)}`} size="md">
        <div className="grid gap-4">
          <div className="flex flex-wrap gap-1.5">
            <Tag tone={d.publication.tone}>{d.publication.label}</Tag><Tag tone={d.severity.tone}>{d.severity.label}</Tag><Tag tone={d.verification.tone}>{d.verification.label}</Tag><Tag tone={d.approval.tone}>{d.approval.label}</Tag>
          </div>
          <Details items={[["Short text", String(shown.flashText ?? "")], ["Next check due", shown.reviewDueAt ? hmz(shown.reviewDueAt) : ""], ["Description", String(shown.description ?? "")], ["Action for the reader", String(shown.actionText ?? "")]]} />
          <div className="flex justify-end"><Button asChild variant="default"><Link href={`/city-vibe/items/${id}`}>Open full details</Link></Button></div>
        </div>
      </Pop>
      {canEdit && <Button asChild variant="outline" size="sm" className="size-8 px-0 [&_svg]:size-4"><Link href={`/city-vibe/items/${id}/edit`} aria-label="Edit" title="Edit"><LuPencil /></Link></Button>}
      {canDelete && (
        <Pop label="Delete" title={sent ? "Delete this city vibe?" : "Delete this draft?"} danger>
          <form action={sent ? deleteAnyAlert : deleteDraft} className="grid gap-4"><input type="hidden" name="id" value={id} /><input type="hidden" name="from" value={back} />
            <p className="text-sm"><strong>{String(shown.title ?? "Untitled draft")}</strong> {sent ? <>is removed completely{row.status.key === "live" ? " and disappears from the customer app right away" : ""}. History keeps a note that it was deleted. This can’t be undone.</> : <>was never sent for review, so it is removed completely. This can’t be undone.</>}</p>
            <div className="flex justify-end"><Button variant="destructive">Yes, delete it</Button></div></form>
        </Pop>)}
    </div>
  );
}
