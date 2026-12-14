import { Button } from "@/components/ui/button";
import { redirect } from "next/navigation";
import {
  getDb, getSettings, saveSettings, defaultCityAliases, createCategory, updateCategory, setCategoryActive, deleteCategory, getCities, createCity, updateCity, deleteCity, getPolicies, savePolicy,
  listSources, createSource, updateSource, deleteSource, setSourceActive,
  listFeedSources, createFeedSource, updateFeedSource, deleteFeedSource, setFeedSourceActive,
  ValidationFailed, ForbiddenError, NotFoundError, type City,
} from "@cv/db";
import { categoryName, ICON_KEYS, EXPIRY_POLICIES, VERIFICATION_LEVELS, URGENCY_LEVELS } from "@cv/domain";
import { LuPower } from "react-icons/lu";
import { Icon, type IconName } from "@/components/icons";
import { requireUser } from "@/lib/session";
import { loadCategories } from "@/lib/categories";
import { FIELDS_LOCKED, type CategoryDef } from "@/lib/item-fields";
import { cityName } from "@/lib/format";
import { Card, Details, Empty, ErrorBar, Field, FilterBar, OkBar, PageHead, Tabs, Tag } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Pop } from "@/components/pop";
import { Pager } from "@/components/pager";
import { paging, slicePage } from "@/lib/paginate";
import { FilterSearch, FilterSelect, ClearFilters } from "@/components/filters";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const TABS = ["Cities", "Categories", "Sources", "General"];

const fail = (e: unknown) => {
  if (e instanceof ValidationFailed) return Object.values(e.fieldErrors).flat().join(". ");
  if (e instanceof ForbiddenError || e instanceof NotFoundError) return e.message;
  throw e;
};
/** Runs a change, then returns to the same tab with the result. */
async function run(tab: string, ok: string, f: (u: Awaited<ReturnType<typeof requireUser>>, db: Awaited<ReturnType<typeof getDb>>) => Promise<unknown>) {
  const user = await requireUser();
  let msg = "";
  try { await f(user, await getDb()); } catch (e) { msg = fail(e); }
  redirect(`/city-vibe/masters?tab=${tab}${msg ? `&error=${encodeURIComponent(msg)}` : `&ok=${encodeURIComponent(ok)}`}`);
}
const num = (v: FormDataEntryValue | null) => (String(v ?? "").trim() === "" ? null : Number(v));
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const cityNamesOf = (fd: FormData) => fd.getAll("cityNames").map(String);

async function addCity(fd: FormData) { "use server"; await run("Cities", "City added.", (u, db) => createCity(db, u, { name: str(fd, "name"), state: str(fd, "state"), lat: num(fd.get("lat")), lon: num(fd.get("lon")), aliases: str(fd, "aliases") })); }
async function editCity(fd: FormData) { "use server"; await run("Cities", "City updated.", (u, db) => updateCity(db, u, str(fd, "code"), { name: str(fd, "name"), state: str(fd, "state"), lat: num(fd.get("lat")), lon: num(fd.get("lon")), aliases: str(fd, "aliases") })); }
async function removeCity(fd: FormData) { "use server"; await run("Cities", "City deleted.", (u, db) => deleteCity(db, u, str(fd, "code"))); }

async function addSource(fd: FormData) { "use server"; await run("Sources", "Source added.", (u, db) => createSource(db, u, { name: str(fd, "name"), issuer: str(fd, "issuer"), url: str(fd, "url") || undefined, categoryCode: str(fd, "categoryCode"), cityNames: cityNamesOf(fd), mandatory: fd.get("mandatory") === "on" })); }
async function editSource(fd: FormData) { "use server"; await run("Sources", "Source updated.", (u, db) => updateSource(db, u, str(fd, "id"), { name: str(fd, "name"), issuer: str(fd, "issuer"), url: str(fd, "url") || undefined, categoryCode: str(fd, "categoryCode"), mandatory: fd.get("mandatory") === "on", cityNames: cityNamesOf(fd) })); }
async function removeSource(fd: FormData) { "use server"; await run("Sources", "Source deleted.", (u, db) => deleteSource(db, u, str(fd, "id"))); }
async function toggleSource(fd: FormData) { "use server"; await run("Sources", "Saved.", (u, db) => setSourceActive(db, u, str(fd, "id"), fd.get("active") === "1")); }

const feedInput = (fd: FormData) => ({ name: str(fd, "name"), url: str(fd, "url"), cityNames: cityNamesOf(fd), pollMinutes: Number(fd.get("pollMinutes")), autoDraft: fd.get("autoDraft") === "on" });
async function addFeed(fd: FormData) { "use server"; await run("Sources", "Automatic source added. It is checked within a few minutes.", (u, db) => createFeedSource(db, u, feedInput(fd))); }
async function editFeed(fd: FormData) { "use server"; await run("Sources", "Automatic source updated.", (u, db) => updateFeedSource(db, u, str(fd, "id"), feedInput(fd))); }
async function removeFeed(fd: FormData) { "use server"; await run("Sources", "Automatic source deleted.", (u, db) => deleteFeedSource(db, u, str(fd, "id"))); }
async function toggleFeed(fd: FormData) { "use server"; await run("Sources", "Saved.", (u, db) => setFeedSourceActive(db, u, str(fd, "id"), fd.get("active") === "1")); }

const catInput = (fd: FormData) => ({ name: str(fd, "name"), subtypes: str(fd, "subtypes"), fields: fd.has("fields") ? str(fd, "fields") : undefined });
async function addCategory(fd: FormData) { "use server"; await run("Categories", "Category added. It is available in every list now.", (u, db) => createCategory(db, u, catInput(fd))); }
async function editCategory(fd: FormData) { "use server"; await run("Categories", "Category updated.", (u, db) => updateCategory(db, u, str(fd, "code"), catInput(fd))); }
async function toggleCategory(fd: FormData) { "use server"; await run("Categories", "Saved.", (u, db) => setCategoryActive(db, u, str(fd, "code"), fd.get("active") === "1")); }
async function removeCategory(fd: FormData) { "use server"; await run("Categories", "Category deleted.", (u, db) => deleteCategory(db, u, str(fd, "code"))); }

async function saveGeneral(fd: FormData) { "use server"; await run("General", "Settings saved.", (u, db) => saveSettings(db, u, { languages: str(fd, "languages"), dueSoonMinutes: Number(fd.get("dueSoonMinutes")) })); }

async function savePolicyAction(fd: FormData) {
  "use server";
  await run("Categories", "Rules saved.", (u, db) => savePolicy(db, { id: u.id, role: u.role, cityNames: u.cityNames }, {
    categoryCode: str(fd, "categoryCode"), icon: str(fd, "icon"), expiry: str(fd, "expiry"), verification: str(fd, "verification"),
    urgency: str(fd, "urgency"), freshnessMinutes: Number(fd.get("freshnessMinutes")),
  }));
}

/** A tick-list of cities for a form. */
function CityChecks({ cities, selected }: { cities: City[]; selected?: string[] }) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-xs font-semibold">Cities</legend>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1">
        {cities.map((c) => <label key={c.code} className="flex items-center gap-2 text-sm"><input type="checkbox" name="cityNames" value={c.code} defaultChecked={!selected || selected.includes(c.code)} className="size-4 accent-[#7C5CFF]" />{c.name}</label>)}
      </div>
    </fieldset>
  );
}
const CategorySelect = ({ value, categories }: { value?: string; categories: CategoryDef[] }) => <NativeSelect name="categoryCode" defaultValue={value}>{categories.filter((c) => c.active || c.code === value).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</NativeSelect>;
const Active = ({ on }: { on: boolean }) => <Tag tone={on ? "green" : "gray"}>{on ? "On" : "Off"}</Tag>;
const Del = ({ action, id, name, hint, title, field = "id" }: { action: (fd: FormData) => Promise<void>; id: string; name: string; hint: string; title: string; field?: string }) => (
  <Pop label="Delete" title={title} danger><form action={action} className="grid gap-3"><input type="hidden" name={field} value={id} /><p className="text-sm"><strong>Delete {name}?</strong> {hint}</p><div className="flex justify-end"><Button variant="destructive">Yes, delete</Button></div></form></Pop>
);

export default async function Masters({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  if (!["CITY_MANAGER", "SUPER_ADMIN"].includes(user.role)) redirect("/city-vibe");
  const sp = await searchParams;
  const tab = TABS.includes(sp.tab ?? "") ? sp.tab! : "Cities";
  const db = await getDb();
  const [cities, manual, feeds, policies, categories, settings] = await Promise.all([getCities(db), listSources(db), listFeedSources(db), getPolicies(db), loadCategories(db), getSettings(db)]);
  const mine = cities.filter((c) => user.role === "SUPER_ADMIN" || user.cityNames.length === 0 || user.cityNames.includes(c.code));
  // Search and filters for each table. Every table has its own parameter names so they do not clash.
  const f = (k: string) => sp[k] ?? "";
  const has = (k: string, ...texts: (string | undefined)[]) => { const t = f(k).trim().toLowerCase(); return !t || texts.some((x) => (x ?? "").toLowerCase().includes(t)); };
  const stateOk = (k: string, active: boolean) => !f(k) || (f(k) === "on") === active;
  const fCities = cities.filter((c) => has("cq", c.name, c.state, c.code, ...(c.aliases ?? [])));
  const fCats = categories.filter((c) => has("gq", c.name, c.subtypes.join(" ")) && stateOk("gstate", c.active) && (!f("gtype") || (f("gtype") === "own") === !c.builtin));
  const fManual = manual.filter((s) => has("mq", s.name, s.issuer) && (!f("mcat") || s.categoryCode === f("mcat")) && stateOk("mstate", s.active));
  const fFeeds = feeds.filter((s) => has("fq", s.name, s.url) && stateOk("fstate", s.active));
  const gpg = paging(sp, fCats.length, "g"), cpg = paging(sp, fCities.length, "c"), mpg = paging(sp, fManual.length, "m"), fpg = paging(sp, fFeeds.length, "f");
  const isSuper = user.role === "SUPER_ADMIN";
  const cityList = (ids: string[]) => (!ids.length || ids.length >= cities.length ? "All cities" : ids.map(cityName).join(", "));

  const cityForm = (c?: City) => (
    <>
      {c && <input type="hidden" name="code" value={c.code} />}
      <Field label="City name" hint={c ? "The name is the city’s ID in the app and the database, so it can’t be changed. Delete the city and add it again to correct it." : "Use the full name. This is exactly what the mobile app shows and receives."}><Input name="name" required defaultValue={c?.name} placeholder="Chandigarh" readOnly={Boolean(c)} className={c ? "bg-slate-50 text-muted-foreground" : undefined} /></Field>
      <Field label="State"><Input name="state" required defaultValue={c?.state} /></Field>
      <Field label="Latitude (optional)" hint="Helps match official weather alerts by map location"><Input name="lat" type="number" step="any" defaultValue={c?.lat ?? ""} /></Field>
      <Field label="Longitude (optional)"><Input name="lon" type="number" step="any" defaultValue={c?.lon ?? ""} /></Field>
      <Field label="Other names (optional)" hint="Names that official weather alerts also use for this city, separated by commas."><Input name="aliases" defaultValue={c ? (c.aliases ?? defaultCityAliases(c.name)).join(", ") : ""} placeholder="Bangalore, Bengaluru Urban" /></Field>
    </>
  );
  const categoryForm = (c?: CategoryDef) => (
    <>
      {c && <input type="hidden" name="code" value={c.code} />}
      <Field label="Category name"><Input name="name" required minLength={2} maxLength={40} defaultValue={c?.name} placeholder="Festivals & Fairs" /></Field>
      <Field label="Types, one per line" hint="The choices people pick from when creating a city vibe in this category. Renaming a type does not change city vibes already created."><Textarea name="subtypes" required rows={6} defaultValue={c?.subtypes.join("\n")} placeholder={"Street fair\nTemple festival"} /></Field>
      {c && FIELDS_LOCKED(c.code)
        ? <p className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">The extra details for this category are checked by a fixed rule, so they can’t be changed.</p>
        : <Field label="Extra details to ask for, one per line" hint="Optional. Each line becomes a text box on the city vibe form. Renaming one starts a new box, so old answers stay with old city vibes."><Textarea name="fields" rows={5} defaultValue={c?.fields.map((f) => f.label).join("\n")} placeholder={"Organiser\nEntry fee"} /></Field>}
    </>
  );
  const manualForm = (s?: (typeof manual)[number]) => (
    <>
      {s && <input type="hidden" name="id" value={String(s._id)} />}
      <Field label="Name"><Input name="name" required defaultValue={s?.name} placeholder="Traffic police notices" /></Field>
      <Field label="Issued by"><Input name="issuer" required defaultValue={s?.issuer} /></Field>
      <Field label="Link" hint="Optional. Must start with http or https."><Input name="url" type="url" defaultValue={s?.url ?? ""} /></Field>
      <Field label="Category"><CategorySelect value={s?.categoryCode} categories={categories} /></Field>
      <CityChecks cities={mine} selected={s?.cityNames} />
      <Label className="items-center justify-between rounded-lg border p-2.5 text-sm font-semibold"><span>Checked every shift</span><Switch name="mandatory" defaultChecked={s?.mandatory} /></Label>
    </>
  );
  const feedForm = (s?: (typeof feeds)[number]) => (
    <>
      {s && <input type="hidden" name="id" value={String(s._id)} />}
      <Field label="Name"><Input name="name" required defaultValue={s?.name} placeholder="NDMA SACHET: Punjab" /></Field>
      <Field label="Feed address" hint="An official NDMA SACHET feed, starting with https://sachet.ndma.gov.in"><Input name="url" type="url" required defaultValue={s?.url} placeholder="https://sachet.ndma.gov.in/…" /></Field>
      <CityChecks cities={mine} selected={s?.cityNames} />
      <Field label="Check every (minutes)"><Input name="pollMinutes" type="number" min={5} max={1440} required defaultValue={s?.pollMinutes ?? 10} /></Field>
      <Label className="items-center justify-between rounded-lg border p-2.5 text-sm font-semibold"><span>Create a draft automatically</span><Switch name="autoDraft" defaultChecked={s ? s.autoDraft : true} /></Label>
    </>
  );

  return (
    <>
      <PageHead title="Settings" description="The lists and rules the whole system uses: cities, category rules, and the sources your team checks." />
      <ErrorBar>{sp.error}</ErrorBar>
      <OkBar>{sp.ok}</OkBar>
      <div className="mb-3"><Tabs base="/city-vibe/masters" tabs={TABS} current={tab} /></div>

      {tab === "Cities" && (
        <Card title="Cities" description="Where city vibes can be created. You can also add a city while creating a city vibe." flush
          action={<Pop label="+ Add city" title="Add a city" description="It becomes available in every list straight away." variant="default"><form action={addCity} className="grid gap-3">{cityForm()}<Button variant="default">Add city</Button></form></Pop>}>
          <div className="px-4 pt-3"><FilterBar><FilterSearch name="cq" value={f("cq")} placeholder="Search city or state" /><ClearFilters names={["cq"]} /></FilterBar></div>
          <Table>
            <TableHeader><TableRow><TableHead className="w-px" /><TableHead>City</TableHead><TableHead className="hidden sm:table-cell">State</TableHead><TableHead className="hidden md:table-cell">Map location</TableHead></TableRow></TableHeader>
            <TableBody>{slicePage(fCities, cpg).map((c) => (
              <TableRow key={c.code}>
                <TableCell><div className="flex justify-start gap-1.5">
                  <Pop label="View" title={c.name} description="City details"><Details items={[["State", c.state], ["Code", c.code], ["Time zone", c.timezone], ["Map location", c.lat !== null ? `${c.lat}, ${c.lon}` : ""]]} /></Pop>
                  <Pop label="Edit" title={`Edit ${c.name}`}><form action={editCity} className="grid gap-3">{cityForm(c)}<Button variant="default">Save changes</Button></form></Pop>
                  {isSuper && <Del action={removeCity} title={`Delete ${c.name}`} id={c.code} field="code" name={c.name} hint="This only works if no city vibes, staff or shifts use it." />}
                </div></TableCell>
                <TableCell><strong>{c.name}</strong></TableCell><TableCell className="hidden sm:table-cell">{c.state || "—"}</TableCell>
                <TableCell className="hidden md:table-cell">{c.lat !== null ? `${c.lat}, ${c.lon}` : "—"}</TableCell>
                
              </TableRow>))}</TableBody>
          </Table>
          {fCities.length === 0 && <Empty title="Nothing matches these filters">Try different words or clear the filters.</Empty>}
          <Pager p={cpg} keyPrefix="c" noun="cities" />
        </Card>
      )}

      {tab === "Categories" && (
        <Card title="Categories" description={`The kinds of city vibes your team can create.${isSuper ? " Add your own, rename them, and change the types and extra details each one asks for." : " Only a super admin can change them."}`} flush
          action={isSuper ? <Pop label="+ Add category" title="Add a category" description="It appears in every list, filter and form straight away." variant="default"><form action={addCategory} className="grid gap-3">{categoryForm()}<div className="flex justify-end"><Button variant="default">Add category</Button></div></form></Pop> : undefined}>
          <div className="px-4 pt-3"><FilterBar><FilterSearch name="gq" value={f("gq")} placeholder="Search category or type" /><FilterSelect name="gtype" value={f("gtype")} label="Kind" options={[["", "All kinds"], ["std", "Standard"], ["own", "Yours"]]} /><FilterSelect name="gstate" value={f("gstate")} label="Status" options={[["", "Any status"], ["on", "On"], ["off", "Off"]]} /><ClearFilters names={["gq","gtype","gstate"]} /></FilterBar></div>
          <Table>
            <TableHeader><TableRow><TableHead className="w-px" /><TableHead>Category</TableHead><TableHead className="hidden md:table-cell">Ends when</TableHead><TableHead className="hidden md:table-cell">Checking</TableHead><TableHead className="hidden sm:table-cell">Urgency</TableHead><TableHead className="hidden lg:table-cell">Check again after</TableHead><TableHead className="hidden sm:table-cell">Status</TableHead></TableRow></TableHeader>
            <TableBody>{slicePage(fCats, gpg).map((c) => { const p = policies.get(c.code)!; return (
              <TableRow key={c.code} className={c.active ? undefined : "opacity-60"}>
                <TableCell><div className="flex gap-1.5">
                  <Pop label="View" title={c.name} description={c.builtin ? "Standard category" : "Your category"}>
                    <Details items={[["Types", c.subtypes.join(", ")], ["Extra details", c.fields.map((f) => f.label).join(", ")], ["Ends when", EXPIRY_POLICIES[p.expiry]], ["Checking", VERIFICATION_LEVELS[p.verification]], ["Urgency", p.urgency], ["Check again after", `${p.freshnessMinutes} minutes`], ["Status", c.active ? "On" : "Off"]]} />
                  </Pop>
                  {isSuper && <>
                    <Pop label="Edit" title={`Edit ${c.name}`}><form action={editCategory} className="grid gap-3">{categoryForm(c)}<div className="flex justify-end"><Button variant="default">Save changes</Button></div></form></Pop>
                    <Pop label="Rules" title={`Rules: ${c.name}`} description="Defaults for new city vibes in this category.">
                      <form action={savePolicyAction} className="grid gap-3"><input type="hidden" name="categoryCode" value={c.code} />
                        <Field label="Icon"><NativeSelect name="icon" defaultValue={p.icon}>{ICON_KEYS.map((k) => <option key={k} value={k}>{k}</option>)}</NativeSelect></Field>
                        <Field label="City Vibe ends when"><NativeSelect name="expiry" defaultValue={p.expiry}>{Object.entries(EXPIRY_POLICIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
                        <Field label="How it is checked"><NativeSelect name="verification" defaultValue={p.verification}>{Object.entries(VERIFICATION_LEVELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
                        <Field label="Urgency"><NativeSelect name="urgency" defaultValue={p.urgency}>{URGENCY_LEVELS.map((u) => <option key={u}>{u}</option>)}</NativeSelect></Field>
                        <Field label="Check again after (minutes)"><Input name="freshnessMinutes" type="number" min={5} max={10080} required defaultValue={p.freshnessMinutes} /></Field>
                        <div className="flex justify-end"><Button variant="default">Save rules</Button></div></form>
                    </Pop>
                    <form action={toggleCategory}><input type="hidden" name="code" value={c.code} /><input type="hidden" name="active" value={c.active ? "0" : "1"} />
                      <Button variant="outline" size="sm" aria-label={c.active ? "Turn off" : "Turn on"} title={c.active ? "Turn off" : "Turn on"} className={`size-8 px-0 [&_svg]:size-4 ${c.active ? "text-emerald-700" : "text-muted-foreground"}`}><LuPower /></Button></form>
                    {!c.builtin && <Del action={removeCategory} id={c.code} field="code" name={c.name} title={`Delete ${c.name}`} hint="This only works if no city vibes, sources or assignments use it. Otherwise turn it off." />}
                  </>}
                </div></TableCell>
                <TableCell className="min-w-44 whitespace-normal"><strong><span className="mr-2 inline-grid size-6 place-items-center rounded-md bg-sky-50 align-middle text-brand-blue"><Icon name={p.icon as IconName} /></span>{c.name}</strong> {!c.builtin && <Tag tone="purple">Yours</Tag>}{!c.active && <span className="sm:hidden"> <Tag tone="gray">Off</Tag></span>}<div className="mt-0.5 max-w-xs text-xs font-normal text-muted-foreground">{c.subtypes.join(", ")}</div></TableCell>
                <TableCell className="hidden md:table-cell">{EXPIRY_POLICIES[p.expiry]}</TableCell><TableCell className="hidden md:table-cell">{VERIFICATION_LEVELS[p.verification]}</TableCell>
                <TableCell className="hidden sm:table-cell">{p.urgency}</TableCell><TableCell className="hidden lg:table-cell">{p.freshnessMinutes} min</TableCell>
                <TableCell className="hidden sm:table-cell"><Active on={c.active} /></TableCell>
              </TableRow>); })}</TableBody>
          </Table>
          {fCats.length === 0 && <Empty title="Nothing matches these filters">Try different words or clear the filters.</Empty>}
          <Pager p={gpg} keyPrefix="g" noun="categories" />
        </Card>
      )}

      {tab === "General" && (
        <Card title="General" description={isSuper ? "Business settings that used to be fixed. Changes apply straight away." : "Only a super admin can change these."}>
          <form action={saveGeneral} className="grid max-w-xl gap-4">
            <Field label="Languages a city vibe can be written in" hint="Language codes separated by commas, for example en-IN, hi-IN, pa-IN."><Input name="languages" required defaultValue={settings.languages.join(", ")} disabled={!isSuper} /></Field>
            <Field label="Warn that a city vibe is due for a check this many minutes ahead" hint="Used for the “Due soon” list on the Overview."><Input name="dueSoonMinutes" type="number" min={5} max={720} required defaultValue={settings.dueSoonMinutes} disabled={!isSuper} /></Field>
            {isSuper && <div><Button variant="default">Save settings</Button></div>}
          </form>
        </Card>
      )}

      {tab === "Sources" && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <Card title="Sources checked by hand" description="Official pages your staff check each shift in Daily checks." flush
            action={<Pop label="+ Add source" title="Add a source to check" description="Staff will see it in Daily checks." variant="default"><form action={addSource} className="grid gap-3">{manualForm()}<Button variant="default">Add source</Button></form></Pop>}>
            {manual.length === 0 ? <Empty title="No sources yet">Add the official page for each category, so staff know what to check.</Empty> : (<>
              <div className="px-4 pt-3"><FilterBar><FilterSearch name="mq" value={f("mq")} placeholder="Search source or issuer" /><FilterSelect name="mcat" value={f("mcat")} label="Category" options={[["", "All categories"], ...categories.map((c) => [c.code, c.name] as [string, string])]} /><FilterSelect name="mstate" value={f("mstate")} label="Status" options={[["", "Any status"], ["on", "On"], ["off", "Off"]]} /><ClearFilters names={["mq","mcat","mstate"]} /></FilterBar></div>
          <Table>
                <TableHeader><TableRow><TableHead className="w-px" /><TableHead>Source</TableHead><TableHead className="hidden md:table-cell">Category</TableHead><TableHead className="hidden lg:table-cell">Cities</TableHead><TableHead className="hidden sm:table-cell">Checked</TableHead><TableHead className="hidden sm:table-cell">Status</TableHead></TableRow></TableHeader>
                <TableBody>{slicePage(fManual, mpg).map((s) => (
                  <TableRow key={String(s._id)}>
                <TableCell><div className="flex justify-start gap-1.5">
                      <form action={toggleSource}><input type="hidden" name="id" value={String(s._id)} /><input type="hidden" name="active" value={s.active ? "0" : "1"} /><Button variant="outline" size="sm" aria-label={s.active ? "Turn off" : "Turn on"} title={s.active ? "Turn off" : "Turn on"} className={`size-8 px-0 [&_svg]:size-4 ${s.active ? "text-emerald-700" : "text-muted-foreground"}`}><LuPower /></Button></form>
                      <Pop label="View" title={s.name} description="Source details"><Details items={[["Issued by", s.issuer], ["Category", categoryName(s.categoryCode)], ["Cities", cityList(s.cityNames)], ["Checked", s.mandatory ? "Every shift" : "Optional"], ["Status", s.active ? "On" : "Off"], ["Link", s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-sky-700 hover:underline">{s.url}</a> : ""]]} /></Pop>
                      <Pop label="Edit" title="Edit source"><form action={editSource} className="grid gap-3">{manualForm(s)}<Button variant="default">Save changes</Button></form></Pop>
                      <Del action={removeSource} title="Delete source" id={String(s._id)} name={s.name} hint="If checks were already logged against it, turn it off instead." />
                    </div></TableCell>
                    <TableCell className="min-w-36 whitespace-normal"><strong>{s.name}</strong> <span className="sm:hidden"><Active on={s.active} /></span><div className="text-xs text-muted-foreground">{s.issuer}{s.url && <> · <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-sky-700 hover:underline">Open ↗</a></>}</div></TableCell>
                    <TableCell className="hidden md:table-cell">{categoryName(s.categoryCode)}</TableCell><TableCell className="hidden whitespace-normal lg:table-cell">{cityList(s.cityNames)}</TableCell>
                    <TableCell className="hidden sm:table-cell">{s.mandatory ? <Tag tone="purple">Every shift</Tag> : "Optional"}</TableCell><TableCell className="hidden sm:table-cell"><Active on={s.active} /></TableCell>
                    
                  </TableRow>))}</TableBody>
              </Table>
          {fManual.length === 0 && <Empty title="Nothing matches these filters">Try different words or clear the filters.</Empty>}</>)}
            <Pager p={mpg} keyPrefix="m" noun="sources" />
          </Card>

          <Card title="Automatic sources" description="Official feeds read by the system. New warnings land in the Automated inbox, and nothing goes live until a person approves it." flush
            action={<Pop label="+ Add automatic source" title="Add an automatic source" description="An official NDMA SACHET feed the system reads on a schedule." variant="default"><form action={addFeed} className="grid gap-3">{feedForm()}<Button variant="default">Add source</Button></form></Pop>}>
            {feeds.length === 0 ? <Empty title="No automatic sources">Add an official NDMA SACHET feed to collect weather warnings automatically.</Empty> : (<>
              <div className="px-4 pt-3"><FilterBar><FilterSearch name="fq" value={f("fq")} placeholder="Search feed name or address" /><FilterSelect name="fstate" value={f("fstate")} label="Status" options={[["", "Any status"], ["on", "On"], ["off", "Off"]]} /><ClearFilters names={["fq","fstate"]} /></FilterBar></div>
          <Table>
                <TableHeader><TableRow><TableHead className="w-px" /><TableHead>Source</TableHead><TableHead className="hidden lg:table-cell">Cities</TableHead><TableHead className="hidden md:table-cell">Checks every</TableHead><TableHead className="hidden sm:table-cell">Status</TableHead></TableRow></TableHeader>
                <TableBody>{slicePage(fFeeds, fpg).map((s) => (
                  <TableRow key={String(s._id)}>
                <TableCell><div className="flex justify-start gap-1.5">
                      <form action={toggleFeed}><input type="hidden" name="id" value={String(s._id)} /><input type="hidden" name="active" value={s.active ? "0" : "1"} /><Button variant="outline" size="sm" aria-label={s.active ? "Turn off" : "Turn on"} title={s.active ? "Turn off" : "Turn on"} className={`size-8 px-0 [&_svg]:size-4 ${s.active ? "text-emerald-700" : "text-muted-foreground"}`}><LuPower /></Button></form>
                      <Pop label="View" title={s.name} description="Automatic source details"><Details items={[["Feed address", s.url], ["Cities", cityList(s.cityNames)], ["Checks every", `${s.pollMinutes} minutes`], ["Drafts", s.autoDraft ? "Created automatically" : "Not created automatically"], ["Status", !s.active ? "Off" : s.fetchStatus === "OK" ? "Working" : s.fetchStatus === "FAILED" ? "Not working" : "Not checked yet"], ["Last checked", s.lastFetchedAt ? s.lastFetchedAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : ""], ["Last problem", s.lastError ?? ""]]} /></Pop>
                      <Pop label="Edit" title="Edit automatic source"><form action={editFeed} className="grid gap-3">{feedForm(s)}<Button variant="default">Save changes</Button></form></Pop>
                      <Del action={removeFeed} title="Delete automatic source" id={String(s._id)} name={s.name} hint="If alerts were already collected from it, turn it off instead." />
                    </div></TableCell>
                    <TableCell className="min-w-36 whitespace-normal"><strong>{s.name}</strong><div className="max-w-40 truncate sm:max-w-xs text-xs text-muted-foreground">{s.url}</div>{s.lastError && <div className="text-xs text-rose-700">{s.lastError}</div>}</TableCell>
                    <TableCell className="hidden whitespace-normal lg:table-cell">{cityList(s.cityNames)}</TableCell><TableCell className="hidden md:table-cell">{s.pollMinutes} min{s.autoDraft ? " · drafts automatically" : ""}</TableCell>
                    <TableCell className="hidden whitespace-normal sm:table-cell">{!s.active ? <Tag tone="gray">Off</Tag> : s.fetchStatus === "OK" ? <Tag tone="green">Working</Tag> : s.fetchStatus === "FAILED" ? <Tag tone="red">Not working</Tag> : <Tag tone="gray">Not checked yet</Tag>}</TableCell>
                    
                  </TableRow>))}</TableBody>
              </Table>
          {fFeeds.length === 0 && <Empty title="Nothing matches these filters">Try different words or clear the filters.</Empty>}</>)}
            <Pager p={fpg} keyPrefix="f" noun="sources" />
          </Card>
        </div>
      )}
    </>
  );
}
