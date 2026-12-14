import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { PageHead } from "@/components/kit";
import { ImportForm } from "@/components/import-form";
import { importAction } from "./actions";

export default async function ImportPage() {
  const user = await requireUser();
  if (!["RESEARCHER", "SUPER_ADMIN"].includes(user.role)) redirect("/city-vibe/items");
  return (
    <>
      <PageHead title="Import from Excel" description="Bring in researched city vibes for any city. Each row becomes a draft that a person still verifies and approves before customers see it." />
      <ImportForm action={importAction} />
    </>
  );
}
