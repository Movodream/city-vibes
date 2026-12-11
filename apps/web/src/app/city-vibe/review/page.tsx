import { Button } from "@/components/ui/button";
import Link from "next/link";
import { getDb } from "@cv/db";
import { categoryName } from "@cv/domain";
import { requireUser } from "@/lib/session";
import { loadAlertRows } from "@/lib/alerts";
import { dims } from "@/lib/status";
import { cityName, hmz } from "@/lib/format";
import { Card, Empty, PageHead, Tabs, Tag } from "@/components/kit";

const TABS = ["Pending verification", "Pending approval", "Returned", "Rejected"];
const MATCH: Record<string, (k: string, g: string) => boolean> = {
  "Pending verification": (_k, g) => g === "verify", "Pending approval": (_k, g) => g === "approve",
  Returned: (k) => k === "returned", Rejected: (k) => k === "rejected",
};

export default async function Review({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const sp = await searchParams;
  const tab = TABS.includes(sp.tab ?? "") ? sp.tab! : TABS[0]!;
  const user = await requireUser();
  const now = new Date();
  const all = await loadAlertRows(await getDb(), user, now, 200);
  const rows = all.filter((r) => MATCH[tab]!(r.status.key, r.status.group));
  const count = (t: string) => all.filter((r) => MATCH[t]!(r.status.key, r.status.group)).length;

  return (
    <>
      <PageHead title="Review queue" />
      <Card title="Review worklist">
        <Tabs base="/city-vibe/review" tabs={TABS} current={tab} />
        {rows.length === 0 ? <Empty title={`Nothing ${tab.toLowerCase()}`}>{count("Pending verification") + count("Pending approval") === 0 ? "New submissions will appear here." : "Try another tab."}</Empty> : (
          <div className="tablewrap"><table>
            <thead><tr><th>Item</th><th>City</th><th>Severity</th><th>Verification</th><th>Approval</th><th>Review due</th><th>Action</th></tr></thead>
            <tbody>{rows.map((r) => { const d = dims(r.item, r.draft, r.status, now); return (
              <tr key={String(r.item._id)}>
                <td><Link className="tablelink" href={`/city-vibe/items/${r.item._id}`}>{String(r.shown.title ?? "Untitled draft")}</Link><div className="tiny">{r.item.publicId} · {categoryName(r.item.categoryCode)}</div></td>
                <td>{cityName(r.item.cityId)}</td><td><Tag tone={d.severity.tone}>{d.severity.label}</Tag></td>
                <td><Tag tone={d.verification.tone}>{d.verification.label}</Tag></td><td><Tag tone={d.approval.tone}>{d.approval.label}</Tag></td>
                <td>{r.shown.reviewDueAt ? hmz(r.shown.reviewDueAt) : "—"}</td>
                <td><Button asChild variant="outline" size="sm"><Link href={`/city-vibe/items/${r.item._id}`}>Inspect revision</Link></Button></td>
              </tr>); })}</tbody>
          </table></div>
        )}
      </Card>
      <div className="spacer" />
      <div className="grid equal">
        <Card title="Verifier checklist">
          {["Issuer and reference match", "Impact and geographic scope checked", "Freshness and expiry checked"].map((l) => (
            <div className="lineitem" key={l}><span>{l}</span><Tag>Required</Tag></div>
          ))}
        </Card>
        <Card title="Approval safeguards">
          <p>Approval is revision-specific. High-risk items cannot be self-approved. Returning or rejecting requires a reason.</p>
        </Card>
      </div>
    </>
  );
}
