import { Button } from "@/components/ui/button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb, getPolicies, savePolicy, listSources, createSource, setSourceActive, ValidationFailed, ForbiddenError, NotFoundError } from "@cv/db";
import { CATALOG, categoryName, ICON_KEYS, EXPIRY_POLICIES, VERIFICATION_LEVELS, URGENCY_LEVELS } from "@cv/domain";
import { Icon, type IconName } from "@/components/icons";
import { requireUser } from "@/lib/session";
import { Card, Empty, ErrorBar, PageHead, Tabs, Tag } from "@/components/kit";

const TABS = ["Cities", "Categories", "Subtypes", "Policies", "Sources"];
const back = (msg?: string) => redirect(`/city-vibe/masters?tab=Sources${msg ? `&error=${encodeURIComponent(msg)}` : ""}`);
const fail = (e: unknown) => {
  if (e instanceof ValidationFailed) return Object.values(e.fieldErrors).flat().join(". ");
  if (e instanceof ForbiddenError || e instanceof NotFoundError) return e.message;
  throw e;
};

async function add(fd: FormData) {
  "use server";
  const user = await requireUser();
  let msg = "";
  try {
    await createSource(await getDb(), user, {
      name: String(fd.get("name") ?? ""), issuer: String(fd.get("issuer") ?? ""), url: String(fd.get("url") ?? "") || undefined,
      categoryCode: String(fd.get("categoryCode") ?? ""), cityIds: ["AMR"], mandatory: fd.get("mandatory") === "on",
    });
  } catch (e) { msg = fail(e); }
  back(msg);
}
async function toggle(fd: FormData) {
  "use server";
  const user = await requireUser();
  let msg = "";
  try { await setSourceActive(await getDb(), user, String(fd.get("id")), fd.get("active") === "1"); } catch (e) { msg = fail(e); }
  back(msg);
}

async function savePolicyAction(fd: FormData) {
  "use server";
  const user = await requireUser();
  let msg = "";
  try {
    await savePolicy(await getDb(), { id: user.id, role: user.role, cityIds: user.cityIds }, {
      categoryCode: String(fd.get("categoryCode")), icon: String(fd.get("icon")), expiry: String(fd.get("expiry")), verification: String(fd.get("verification")),
      urgency: String(fd.get("urgency")), freshnessMinutes: Number(fd.get("freshnessMinutes")),
    });
  } catch (e) { msg = fail(e); }
  redirect(`/city-vibe/masters?tab=Policies${msg ? `&error=${encodeURIComponent(msg)}` : ""}`);
}

export default async function Masters({ searchParams }: { searchParams: Promise<{ tab?: string; error?: string }> }) {
  const user = await requireUser();
  if (!["CITY_MANAGER", "SUPER_ADMIN"].includes(user.role)) redirect("/city-vibe");
  const sp = await searchParams;
  const tab = TABS.includes(sp.tab ?? "") ? sp.tab! : "Cities";
  const db = await getDb();
  const [cities, sources, policies] = await Promise.all([db.collection("cities").find().sort({ name: 1 }).toArray(), listSources(db), getPolicies(db)]);
  const canEditPolicy = user.role === "SUPER_ADMIN";

  return (
    <>
      <PageHead title="Masters & policies"
        actions={<Button asChild variant="default"><Link href="/city-vibe/masters?tab=Sources#add">+ Add master</Link></Button>} />
      <ErrorBar>{sp.error}</ErrorBar>
      <Card title="Master registry">
        <Tabs base="/city-vibe/masters" tabs={TABS} current={tab} />
        {tab === "Cities" && (
          <div className="tablewrap"><table>
            <thead><tr><th>City</th><th>State</th><th>Timezone</th><th>Status</th></tr></thead>
            <tbody>{cities.map((c) => <tr key={String(c._id)}><td>{String(c.name)}</td><td>{String(c.state ?? "—")}</td><td>{String(c.timezone)}</td><td><Tag tone="green">Active</Tag></td></tr>)}</tbody>
          </table></div>
        )}
        {tab === "Categories" && (
          <div className="tablewrap"><table>
            <thead><tr><th>Category</th><th>Code</th><th>Subtypes</th><th>Urgency</th><th>Verification</th><th>Status</th></tr></thead>
            <tbody>{CATALOG.map((c) => { const p = policies.get(c.code)!; return <tr key={c.code}><td><span className="rowicon"><Icon name={p.icon as IconName} /></span> {c.name}</td><td>{c.code}</td><td>{c.subtypes.length}</td><td>{p.urgency}</td><td>{p.verification === "STRICT" ? <Tag tone="purple">Strict</Tag> : <Tag>Standard</Tag>}</td><td><Tag tone="green">Active</Tag></td></tr>; })}</tbody>
          </table></div>
        )}
        {tab === "Subtypes" && (
          <div className="tablewrap"><table>
            <thead><tr><th>Category</th><th>Subtypes</th></tr></thead>
            <tbody>{CATALOG.map((c) => <tr key={c.code}><td>{c.name}</td><td style={{ whiteSpace: "normal" }}>{c.subtypes.map((s) => <span key={s} className="chip">{s}</span>)}</td></tr>)}</tbody>
          </table></div>
        )}
        {tab === "Policies" && (
          <div className="tablewrap"><table>
            <thead><tr><th>Category</th><th>Icon</th><th>Ends when</th><th>Verification</th><th>Urgency</th><th>Fresh for (min)</th>{canEditPolicy && <th />}</tr></thead>
            <tbody>{CATALOG.map((c) => { const p = policies.get(c.code)!; const f = `pol-${c.code}`; return (
              <tr key={c.code}>
                <td><span className="rowicon"><Icon name={p.icon as IconName} /></span> <strong>{c.name}</strong></td>
                {canEditPolicy ? (<>
                  <td><select form={f} name="icon" defaultValue={p.icon}>{ICON_KEYS.map((k) => <option key={k} value={k}>{k}</option>)}</select></td>
                  <td><select form={f} name="expiry" defaultValue={p.expiry}>{Object.entries(EXPIRY_POLICIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                  <td><select form={f} name="verification" defaultValue={p.verification}>{Object.entries(VERIFICATION_LEVELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                  <td><select form={f} name="urgency" defaultValue={p.urgency}>{URGENCY_LEVELS.map((u) => <option key={u}>{u}</option>)}</select></td>
                  <td><input form={f} name="freshnessMinutes" type="number" min={5} max={10080} defaultValue={p.freshnessMinutes} style={{ width: 90 }} /></td>
                  <td><form id={f} action={savePolicyAction}><input type="hidden" name="categoryCode" value={c.code} /><Button variant="outline" size="sm">Save</Button></form></td>
                </>) : (<>
                  <td>{p.icon}</td><td>{EXPIRY_POLICIES[p.expiry]}</td><td>{VERIFICATION_LEVELS[p.verification]}</td><td>{p.urgency}</td><td>{p.freshnessMinutes}</td>
                </>)}
              </tr>); })}</tbody>
          </table></div>
        )}
        {tab === "Sources" && (
          sources.length === 0 ? <Empty title="No sources yet">Researchers check these every shift. Add the official sources for each category below.</Empty> : (
            <div className="tablewrap"><table>
              <thead><tr><th>Source</th><th>Issuer</th><th>Category</th><th>Cadence</th><th>Status</th><th /></tr></thead>
              <tbody>{sources.map((s) => (
                <tr key={String(s._id)}>
                  <td><strong>{s.name}</strong>{s.url && <div className="tiny"><a href={s.url} target="_blank" rel="noopener noreferrer" style={{ color: "#147ec1" }}>Open source ↗</a></div>}</td>
                  <td>{s.issuer}</td><td>{categoryName(s.categoryCode)}</td><td>{s.mandatory ? <Tag tone="purple">Every shift</Tag> : "Optional"}</td>
                  <td><Tag tone={s.active ? "green" : "gray"}>{s.active ? "Active" : "Off"}</Tag></td>
                  <td><form action={toggle}><input type="hidden" name="id" value={String(s._id)} /><input type="hidden" name="active" value={s.active ? "0" : "1"} />
                    <Button variant={s.active ? "destructive" : "outline"} size="sm">{s.active ? "Turn off" : "Turn on"}</Button></form></td>
                </tr>))}</tbody>
            </table></div>)
        )}
      </Card>
      {tab === "Sources" && (
        <>
          <div className="spacer" />
          <Card title="Add a source" className="" >
            <form action={add} id="add" className="fieldgrid">
              <label>Name<input name="name" required placeholder="Traffic police notices" /></label>
              <label>Issued by<input name="issuer" required /></label>
              <label>Link<input name="url" type="url" /><span className="hint">Optional. Must start with http or https.</span></label>
              <label>Category<select name="categoryCode">{CATALOG.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
              <label className="switchrow full"><span>Check every shift</span><input type="checkbox" name="mandatory" /></label>
              <div className="full"><Button variant="default">Add source</Button></div>
            </form>
          </Card>
        </>
      )}
    </>
  );
}
