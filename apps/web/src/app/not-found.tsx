import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-[60vh] place-items-center p-4">
      <Card className="w-full max-w-sm">
        <CardContent className="grid gap-3">
          <h1 className="text-xl font-extrabold">Page not found</h1>
          <p className="text-sm text-muted-foreground">That page doesn’t exist, or you don’t have access to it.</p>
          <div><Button asChild variant="default"><Link href="/city-vibe">Go to overview</Link></Button></div>
        </CardContent>
      </Card>
    </main>
  );
}
