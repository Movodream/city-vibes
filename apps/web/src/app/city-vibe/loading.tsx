export default function Loading() {
  const bar = (w: string, h = 14) => <div style={{ width: w, height: h, borderRadius: 6, background: "#e9edf5" }} />;
  return (
    <div aria-busy="true" aria-live="polite">
      <div style={{ display: "grid", gap: 10, marginBottom: 24 }}>{bar("120px", 10)}{bar("320px", 28)}{bar("420px")}</div>
      <div className="grid kpis">{[0, 1, 2, 3].map((i) => <div key={i} className="card kpi" style={{ height: 120 }} />)}</div>
      <div className="card" style={{ height: 260 }} />
      <span className="sr-only" style={{ position: "absolute", left: -9999 }}>Loading…</span>
    </div>
  );
}
