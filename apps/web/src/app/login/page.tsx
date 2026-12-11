import { Button } from "@/components/ui/button";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { rateLimit } from "@/lib/ratelimit";
import { authenticate, setSessionCookie, getUser } from "@/lib/session";
import { Brand } from "@/components/icons";

async function login(formData: FormData) {
  "use server";
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  // Brute-force guard: per account and per client address (in-memory, per server instance).
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!rateLimit(`login:e:${email}`, 8, 10 * 60_000).ok || !rateLimit(`login:ip:${ip}`, 30, 10 * 60_000).ok) redirect("/login?error=rate");
  let token: string | null = null;
  try { token = await authenticate(email, String(formData.get("password") ?? "")); } catch (e) { console.error("login: database unreachable", (e as Error).message); redirect("/login?error=down"); }
  if (!token) redirect("/login?error=1");
  await setSessionCookie(token);
  redirect("/city-vibe");
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getUser()) redirect("/city-vibe");
  const { error } = await searchParams;
  return (
    <main className="loginwrap">
      <form action={login} className="card logincard">
        <Brand size={22} />
        <h1 style={{ margin: "22px 0 18px" }}>Sign in</h1>
        {error && <div role="alert" className="errorbar">{error === "rate" ? "Too many attempts. Wait a few minutes before trying again." : error === "down" ? "We can’t reach the database right now. Check your network or try again in a minute." : "That email and password don’t match an active account. Check both and try again."}</div>}
        <div style={{ display: "grid", gap: 16 }}>
          <label>Work email<input name="email" type="email" required autoComplete="username" placeholder="name@company.com" /></label>
          <label>Password<input name="password" type="password" required autoComplete="current-password" placeholder="Enter password" /></label>
          <div><Button variant="default">Sign in</Button></div>
        </div>
      </form>
    </main>
  );
}
