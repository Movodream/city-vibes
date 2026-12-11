"use client";
import { Button } from "@/components/ui/button";
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="loginwrap">
      <div className="card logincard" role="alert">
        <h1>Something went wrong</h1>
        <p className="muted" style={{ margin: "8px 0 16px" }}>We couldn’t load this page. Try again; if it keeps happening, share the reference below with support.</p>
        {error.digest && <p className="tiny" style={{ marginBottom: 14 }}>Reference: {error.digest}</p>}
        <Button variant="default" onClick={reset}>Try again</Button>
      </div>
    </div>
  );
}
