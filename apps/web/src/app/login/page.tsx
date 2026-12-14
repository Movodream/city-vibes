import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { rateLimit } from "@/lib/ratelimit";
import { authenticate, setSessionCookie, getUser } from "@/lib/session";
import { LoginForm } from "@/components/login-form";
import { checkLogin } from "@/lib/login-check";

async function login(formData: FormData) {
  "use server";
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const bad = checkLogin(email, password);
  if (bad.email || bad.password) redirect(`/login?error=${bad.email ? "email" : "password"}`);
  // Brute-force guard: per account and per client address (in-memory, per server instance).
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!rateLimit(`login:e:${email}`, 8, 10 * 60_000).ok || !rateLimit(`login:ip:${ip}`, 30, 10 * 60_000).ok) redirect("/login?error=rate");
  let token: string | null = null;
  try { token = await authenticate(email, password); } catch (e) { console.error("login: database unreachable", (e as Error).message); redirect("/login?error=down"); }
  if (!token) redirect("/login?error=1");
  await setSessionCookie(token);
  redirect("/city-vibe");
}

const MESSAGE: Record<string, string> = {
  email: "Enter a valid work email, like name@company.com.",
  password: "Enter your password.",
  rate: "Too many attempts. Wait a few minutes before trying again.",
  down: "We can’t reach the database right now. Try again in a minute.",
};

// The cities sit on two rings around the sign-in card, like a radar. Positions are fixed, so the page renders the same on the server and in the browser.
const RINGS: { r: number; cities: string[]; offset: number }[] = [
  { r: 330, offset: -90, cities: ["Mumbai", "Delhi", "Bengaluru", "Chennai", "Hyderabad"] },
  { r: 450, offset: -60, cities: ["Pune", "Amritsar", "Jaipur", "Udaipur", "Goa", "Ahmedabad"] },
];
const dots = RINGS.flatMap(({ r, cities, offset }) => cities.map((name, i) => {
  const a = ((offset + (360 / cities.length) * i) * Math.PI) / 180;
  return { name, x: 500 + r * Math.cos(a), y: 500 + r * Math.sin(a) };
}));

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getUser()) redirect("/city-vibe");
  const { error } = await searchParams;
  return (
    <main className="relative isolate grid min-h-dvh place-items-center overflow-hidden bg-background px-4 py-6 sm:py-10">
      {/* The pulse: rings that spread out from the card, with the cities placed on them. */}
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -z-10 size-[max(1000px,104vmin)] -translate-x-1/2 -translate-y-1/2">
        {[0, 1, 2].map((n) => <span key={n} className="login-pulse absolute inset-0 rounded-full border border-brand-purple/40" style={{ animationDelay: `${n * 2.4}s` }} />)}
        <svg viewBox="0 0 1000 1000" className="absolute inset-0 size-full">
          <defs><linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1199FF" /><stop offset=".55" stopColor="#7C5CFF" /><stop offset="1" stopColor="#FD29BA" /></linearGradient></defs>
          {RINGS.map(({ r }) => <circle key={r} cx="500" cy="500" r={r} fill="none" stroke="url(#ring)" strokeOpacity=".22" strokeWidth="1.5" />)}
          <circle cx="500" cy="500" r="230" fill="none" stroke="url(#ring)" strokeOpacity=".12" strokeWidth="1.5" strokeDasharray="2 9" strokeLinecap="round" />
          {dots.map((d) => (
            <g key={d.name}>
              <circle cx={d.x} cy={d.y} r="5" fill="url(#ring)" />
              <circle cx={d.x} cy={d.y} r="11" fill="none" stroke="#7C5CFF" strokeOpacity=".2" />
              <text x={d.x} y={d.y + 28} textAnchor="middle" className="fill-[#172033]/60 text-[15px] font-semibold max-lg:hidden">{d.name}</text>
            </g>))}
        </svg>
        <div className="absolute inset-0 [background:radial-gradient(closest-side,transparent_90%,#F7F8FC_100%)]" />
      </div>

      <div className="w-full max-w-[26rem]">
        <div className="rounded-[28px] border border-white bg-white/90 p-7 shadow-[0_30px_80px_-30px_rgba(124,92,255,.45),0_2px_6px_rgba(23,32,51,.06)] ring-1 ring-[#172033]/[0.06] backdrop-blur sm:p-9">
          <div className="flex items-center gap-2.5 text-xl font-extrabold tracking-tighter">
            <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-brand-blue via-brand-purple to-brand-pink text-lg font-black text-white shadow-md shadow-brand-purple/30">i</span>
            <span>iZhinga<i className="not-italic text-brand-pink">.</i></span>
          </div>

          <LoginForm action={login} serverError={error ? (MESSAGE[error] ?? "That email and password don’t match.") : undefined} />
          <p className="mt-7 border-t pt-5 text-center text-xs text-muted-foreground">Access is by invitation. Ask your administrator if you need an account.</p>
        </div>
      </div>
    </main>
  );
}
