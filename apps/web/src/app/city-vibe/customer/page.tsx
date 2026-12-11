import Link from "next/link";
import { getDb, listPublicFeed, type PublicItem } from "@cv/db";
import { CATALOG, categoryName } from "@cv/domain";
import { requireUser } from "@/lib/session";
import { cityName, hm, hmz } from "@/lib/format";
import { Icon } from "@/components/icons";
import { PageHead, Tag } from "@/components/kit";
import { FilterSelect } from "@/components/filters";

const card = (p: PublicItem) => {
  const w = p.windows;
  return {
    category: categoryName(p.categoryCode), state: p.state === "ONGOING" ? "Ongoing" : "Upcoming", title: p.title, flash: p.flashText, city: cityName(p.cityId),
    time: w.length ? `${hm(w[0]!.start)}–${hm(w[w.length - 1]!.end)} IST` : undefined, action: p.actionText, source: p.source[0] ? `Source: ${p.source[0].issuer}${p.verifiedAt ? ` · ${hm(p.verifiedAt)} IST` : ""}` : undefined,
  };
};
function Card({ p, href }: { p: PublicItem; href?: string }) {
  const d = card(p);
  const body = (<>
    <div className="pulsehead"><span className="cat">{d.category}</span><Tag tone={d.state === "Ongoing" ? "green" : "orange"}>{d.state}</Tag></div>
    <h3>{d.title}</h3><p>{d.flash}</p>
    <div className="where"><Icon name="location" />{d.city}{d.time ? ` · ${d.time}` : ""}</div>
    {d.action && <div className="actiontext">{d.action}</div>}{d.source && <div className="src">Source: {p.source[0]?.issuer}{p.verifiedAt ? ` · ${hm(p.verifiedAt)} IST` : ""}</div>}
  </>);
  return href ? <Link href={href} className="pulsecard link">{body}</Link> : <div className="pulsecard">{body}</div>;
}
const Bar = () => <div className="phonebar"><span>9:41</span><span>●●● ▰</span></div>;
const EmptyPhone = () => <div className="empty">No live updates right now.</div>;

export default async function Customer({ searchParams }: { searchParams: Promise<{ cat?: string; item?: string }> }) {
  const { cat = "", item } = await searchParams;
  const user = await requireUser();
  const cityId = user.cityIds[0] ?? "AMR";
  const feed = await listPublicFeed(await getDb(), cityId);
  const filtered = feed.filter((p) => !cat || p.categoryCode === cat);
  const detail = feed.find((p) => p.publicId === item) ?? feed[0];

  return (
    <>
      <PageHead title="City Pulse · customer app" />
      <div className="phonegallery">
        <div>
          <div className="eyebrow">01 / HOME INTEGRATION</div>
          <div className="device">
            <Bar />
            <div className="mobilehero">
              <div className="brandline">iZhinga<i style={{ color: "var(--pink)", fontStyle: "normal" }}>.</i></div>
              <div className="tiny" style={{ display: "flex", gap: 4, alignItems: "center" }}><Icon name="location" />{cityName(cityId)}{cityId === "AMR" ? ", Punjab" : ""}</div>
              <h2>Where are we going?</h2>
              <input readOnly placeholder="Search places, stays & more" aria-label="Search" />
            </div>
            <div className="grid equal" style={{ gap: 10 }}>{["✈ Flights", "▣ Hotels", "▤ Bus", "▧ Cabs"].map((t) => <div key={t} className="chip" style={{ justifyContent: "center", padding: 18, borderRadius: 10, margin: 0 }}>{t}</div>)}</div>
            <div className="cardhead" style={{ margin: "18px 0 10px" }}><h2>City Pulse</h2><Link href="#full" className="sub">View all →</Link></div>
            {feed.length === 0 ? <EmptyPhone /> : feed.slice(0, 2).map((p) => <Card key={p.publicId} p={p} href={`/city-vibe/customer?item=${p.publicId}`} />)}
            <div className="bottomnav"><div className="sel">Home</div><div>My Trip</div><div>Map</div><div>Help</div></div>
          </div>
        </div>

        <div id="full">
          <div className="eyebrow">02 / FULL FEED</div>
          <div className="device">
            <Bar />
            <div className="tiny">‹ Home &nbsp;/&nbsp; {cityName(cityId)}</div>
            <h2 style={{ fontSize: 26, letterSpacing: "-.8px" }}>City Pulse</h2>
            <FilterSelect name="cat" value={cat} label="Category" options={[["", "All"], ...CATALOG.map((c) => [c.code, c.name] as [string, string])]} />
            <div className="spacer" />
            {filtered.length === 0 ? <EmptyPhone /> : filtered.map((p) => <Card key={p.publicId} p={p} href={`/city-vibe/customer?item=${p.publicId}`} />)}
          </div>
        </div>

        <div>
          <div className="eyebrow">03 / ADVISORY DETAIL</div>
          <div className="device">
            <Bar />
            <div className="tiny" style={{ marginBottom: 6 }}>‹ City Pulse</div>
            {!detail ? <EmptyPhone /> : (<>
              <Card p={detail} />
              <h3 style={{ fontSize: 16, marginTop: 14 }}>What you need to know</h3><p>{detail.description}</p>
              {detail.actionText && <><h3 style={{ fontSize: 16, marginTop: 12 }}>What you should do</h3><p>{detail.actionText}</p></>}
              <div className="lineitem"><span>Last verified</span><strong>{detail.verifiedAt ? hmz(detail.verifiedAt) : "—"}</strong></div>
            </>)}
          </div>
        </div>
      </div>
    </>
  );
}
