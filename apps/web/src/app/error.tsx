"use client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid min-h-[60vh] place-items-center p-4">
      <Card className="w-full max-w-sm" role="alert">
        <CardContent className="grid gap-3">
          <h1 className="text-xl font-extrabold">Something went wrong</h1>
          <p className="text-sm text-muted-foreground">We couldn’t load this page. Try again. If it keeps happening, send the reference below to support.</p>
          {error.digest && <p className="text-xs text-muted-foreground">Reference: {error.digest}</p>}
          <div><Button variant="default" onClick={reset}>Try again</Button></div>
        </CardContent>
      </Card>
    </main>
  );
}
