"use server";
import { redirect } from "next/navigation";
import { getDb, createCity, deleteDraftItem, deleteAlert, deleteManyItems, NotFoundError, createDraft, editDraft, submit, verify, approve, returnOrReject, pause, resume, resolve, withdraw, getItemDetail, ConflictError, ForbiddenError, ValidationFailed } from "@cv/db";
import { TransitionError } from "@cv/domain";
import { requireUser } from "@/lib/session";
import { loadCategories } from "@/lib/categories";
import { parseItemForm } from "@/lib/alert-form";
import { NEW_CITY } from "@/lib/city-option";

const LABEL: Record<string, string> = {
  title: "Headline", flashText: "Short description", description: "Full description", subtypeCode: "Subtype", incidentStart: "Incident start", reviewDueAt: "Review due",
  windows: "Start and end time (the end must be after the start)", expectedEnd: "Expected end", linkedLocationIds: "Locations",
  expectedEndReason: "Expected end reason", cityName: "City", categoryCode: "Category",
};
const msgOf = (e: ValidationFailed) => {
  const keys = Object.keys(e.fieldErrors).map((k) => k.replace(/\.\d+/g, "").replace(/^details\./, "")).filter((k, i, a) => a.indexOf(k) === i);
  return `Fill in before submitting: ${keys.map((k) => LABEL[k] ?? k).join(", ")}.`;
};

/** Create (no id) or update (id + lockVersion) an item from the editor, then optionally send it for verification. */
export async function saveItem(formData: FormData) {
  let user = await requireUser();
  const db = await getDb();
  const intent = String(formData.get("intent") ?? "draft");
  const existing = String(formData.get("id") ?? "");
  const content = parseItemForm(formData, await loadCategories(db));
  let id = existing, err = "";
  const back = (m: string) => redirect(existing ? `/city-vibe/items/${existing}/edit?error=${encodeURIComponent(m)}` : `/city-vibe/items/new?cat=${encodeURIComponent(String(content.categoryCode ?? ""))}&error=${encodeURIComponent(m)}`);
  // "Add a new city" chosen in the form: create it first, then use it for this city vibe.
  if (content.cityName === NEW_CITY) {
    const num = (k: string) => { const v = String(formData.get(k) ?? "").trim(); return v === "" ? null : Number(v); };
    try {
      const code = await createCity(db, user, { name: String(formData.get("newCityName") ?? ""), state: String(formData.get("newCityState") ?? ""), lat: num("newCityLat"), lon: num("newCityLon") });
      content.cityName = code;
      if (user.role !== "SUPER_ADMIN" && user.cityNames.length > 0) user = { ...user, cityNames: [...user.cityNames, code] };
    } catch (e) {
      if (e instanceof ValidationFailed) back("New city: " + Object.values(e.fieldErrors).flat().join(". "));
      if (e instanceof ForbiddenError) back(e.message);
      throw e;
    }
  }
  try {
    if (existing) await editDraft(db, user, existing, Number(formData.get("lockVersion")), content);
    else id = (await createDraft(db, user, content)).id;
  } catch (e) {
    if (e instanceof ConflictError) err = "Someone else changed this item. Reload and try again.";
    else if (e instanceof ForbiddenError || e instanceof TransitionError) err = e.message;
    else if (e instanceof ValidationFailed) err = "Check the form: " + Object.keys(e.fieldErrors).join(", ");
    else throw e;
    redirect(existing ? `/city-vibe/items/${existing}/edit?error=${encodeURIComponent(err)}` : `/city-vibe/items/new?error=${encodeURIComponent(err)}`);
  }
  if (intent === "submit") {
    try {
      const { item } = await getItemDetail(db, user, id);
      await submit(db, user, id, item.lockVersion);
    } catch (e) {
      if (e instanceof ValidationFailed) err = msgOf(e);
      else if (e instanceof ConflictError || e instanceof ForbiddenError || e instanceof TransitionError) err = e.message;
      else throw e;
      redirect(`/city-vibe/items/${id}/edit?error=${encodeURIComponent("Saved as a draft. " + err)}`);
    }
  }
  redirect(`/city-vibe/items/${id}`);
}

export async function act(formData: FormData) {
  const user = await requireUser();
  const id = String(formData.get("id"));
  const action = String(formData.get("action"));
  const lock = Number(formData.get("lockVersion"));
  const reason = String(formData.get("reason") ?? "");
  const db = await getDb();
  let msg = "";
  try {
    switch (action) {
      case "submit": await submit(db, user, id, lock); break;
      case "verify": await verify(db, user, id, { ok: true, verifiedUntil: new Date(Date.now() + Number(formData.get("hours") ?? 6) * 3600_000), note: reason || undefined }); break;
      case "verify_fail": await verify(db, user, id, { ok: false, note: reason }); break;
      case "approve": await approve(db, user, id, lock, String(formData.get("revisionId"))); break;
      case "return": case "reject": await returnOrReject(db, user, id, action, reason); break;
      case "pause": await pause(db, user, id, lock, reason); break;
      case "resume": await resume(db, user, id, lock, reason); break;
      case "resolve": await resolve(db, user, id, lock, reason); break;
      case "withdraw": await withdraw(db, user, id, lock, reason); break;
    }
  } catch (e) {
    if (e instanceof ValidationFailed) msg = Object.values(e.fieldErrors).flat().join(". ") || "Check the form and try again.";
    else if (e instanceof ConflictError) msg = "Someone else changed this city vibe. Reload the page and try again.";
    else if (e instanceof ForbiddenError || e instanceof TransitionError) msg = e.message;
    else throw e;
  }
  const back = String(formData.get("back") ?? "");
  const base = back.startsWith("/city-vibe") ? back : `/city-vibe/items/${id}`;
  redirect(msg ? `${base}${base.includes("?") ? "&" : "?"}error=${encodeURIComponent(msg)}` : base);
}


/** Super admin: delete a city vibe in any state. */
export async function deleteAnyAlert(formData: FormData) {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  const from = String(formData.get("from") ?? "");
  const back = from.startsWith("/city-vibe/") && !from.startsWith("//") ? from : "/city-vibe/items";
  try { await deleteAlert(await getDb(), user, id); }
  catch (e) {
    if (e instanceof ForbiddenError || e instanceof NotFoundError) redirect(`${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(back);
}

/** Delete a draft that was never sent for review. */
export async function deleteDraft(formData: FormData) {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  const from = String(formData.get("from") ?? "");
  const back = from.startsWith("/city-vibe/") && !from.startsWith("//") ? from : "";
  const withMsg = (m: string) => `${back || `/city-vibe/items/${id}`}${(back || "").includes("?") ? "&" : "?"}error=${encodeURIComponent(m)}`;
  try { await deleteDraftItem(await getDb(), user, id); }
  catch (e) {
    if (e instanceof ValidationFailed || e instanceof ForbiddenError) redirect(withMsg(e instanceof ValidationFailed ? Object.values(e.fieldErrors).flat().join(". ") : e.message));
    throw e;
  }
  redirect(back || "/city-vibe/items");
}

/** Delete several city vibes the user ticked. A super admin can delete any; a researcher only drafts never sent for review. Each failure is skipped and counted. */
export async function deleteManyAlerts(formData: FormData) {
  const user = await requireUser();
  const ids = [...new Set(formData.getAll("ids").map(String))].slice(0, 200);
  const from = String(formData.get("from") ?? "");
  const back = from.startsWith("/city-vibe/") && !from.startsWith("//") ? from : "/city-vibe/items";
  const to = (k: "ok" | "error", m: string) => `${back}${back.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(m)}`;
  if (ids.length === 0) redirect(to("error", "Nothing was selected."));
  const db = await getDb();
  const { removed, skipped } = await deleteManyItems(db, user, ids);
  const done = removed.length;
  const noun = (n: number) => `${n} city vibe${n === 1 ? "" : "s"}`;
  if (done === 0) redirect(to("error", `Nothing was deleted. ${noun(skipped)} ${skipped === 1 ? "has" : "have"} already been sent for review, so can’t be deleted.`));
  redirect(to("ok", `Deleted ${noun(done)}.${skipped ? ` Skipped ${noun(skipped)} that can’t be deleted.` : ""}`));
}
