import Link from "next/link";
import { getDb, getCities, listPublicFeed, type PublicItem } from "@cv/db";
import { loadCategories } from "@/lib/categories";
import { requireUser } from "@/lib/session";
import { cityName, hm, hmz } from "@/lib/format";
import { Card, Empty, FilterBar, PageHead, Row } from "@/components/kit";
import { FilterSelect } from "@/components/filters";
import { PulseCard, pulseFrom } from "@/components/pulse";

/** The same card the customer app shows, built from the public feed. */
const toCard = (p: PublicItem) => {
  const first = p.windows[0], last = p.windows[p.windows.length - 1];
  return {
    ...pulseFrom({ categoryCode: p.categoryCode }, new Date()),
    state: p.state === "ONGOING" ? ("Ongoing" as const) : ("Upcoming" as const),
    title: p.title, flash: p.flashText, city: cityName(p.cityId),
    time: first && last ? `${hm(first.start)}–${hm(last.end)} IST` : undefined,
    action: p.actionText ?? undefined,
    source: p.source[0] ? `Source: ${p.source[0].issuer}${p.verifiedAt ? ` · ${hm(p.verifiedAt)} IST` : ""}` : undefined,
  };
};

function Phone({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="mb-2 text-sm font-bold">{title}</h2>
      <div className="grid max-h-[640px] gap-3 overflow-y-auto rounded-[28px] border-[6px] border-slate-800 bg-slate-50 p-3.5 shadow-lg">{children}</div>
    </div>
  );
}

export default async function Customer({ searchParams }: { searchParams: Promise<{ cat?: string; item?: string; city?: string }> }) {
  const { cat = "", item, city } = await searchParams;
  const user = await requireUser();
  const db = await getDb();
  const categories = await loadCategories(db);
  const mine = (await getCities(db)).filter((c) => user.role === "SUPER_ADMIN" || user.cityIds.length === 0 || user.cityIds.includes(c.code));
  const cityId = mine.find((c) => c.code === city)?.code ?? mine[0]?.code ?? "";
  const feed = cityId ? await listPublicFeed(db, cityId) : [];
  const filtered = feed.filter((p) => !cat || p.categoryCode === cat);
  const detail = feed.find((p) => p.publicId === item) ?? feed[0];
  const none = <Empty title="Nothing is live right now">Approved alerts appear here while they are active.</Empty>;

  return (
    <>
      <PageHead title="Customer preview" description={`Exactly what customers in ${cityName(cityId)} can see in the app right now. Only approved, live alerts appear.`}
        actions={mine.length > 1 ? <FilterSelect name="city" value={cityId} label="City" options={mine.map((c) => [c.code, c.name] as [string, string])} /> : undefined} />
      <div className="grid gap-6 md:grid-cols-2 xl:max-w-4xl">
        <Phone title="City Pulse list">
          <FilterBar><FilterSelect name="cat" value={cat} label="Category" options={[["", "All categories"], ...categories.map((c) => [c.code, c.name] as [string, string])]} /></FilterBar>
          {filtered.length === 0 ? none : filtered.map((p) => <Link key={p.publicId} href={`/city-vibe/customer?item=${p.publicId}${cat ? `&cat=${cat}` : ""}`} className="rounded-xl transition hover:ring-2 hover:ring-brand-purple/40"><PulseCard d={toCard(p)} /></Link>)}
        </Phone>
        <Phone title="When a customer taps an alert">
          {!detail ? none : (<>
            <PulseCard d={toCard(detail)} />
            <Card title="What you need to know"><p className="text-sm">{detail.description}</p></Card>
            {detail.actionText && <Card title="What you should do"><p className="text-sm">{detail.actionText}</p></Card>}
            <Card><Row label="Last checked">{detail.verifiedAt ? hmz(detail.verifiedAt) : "—"}</Row></Card>
          </>)}
        </Phone>
      </div>
    </>
  );
}
