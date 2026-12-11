import { Button } from "@/components/ui/button";
import Link from "next/link";
export default function NotFound() {
  return (
    <div className="loginwrap">
      <div className="card logincard">
        <h1>Page not found</h1>
        <p className="muted" style={{ margin: "8px 0 16px" }}>That page doesn’t exist, or you don’t have access to it.</p>
        <Button asChild variant="default"><Link href="/city-vibe">Go to overview</Link></Button>
      </div>
    </div>
  );
}
