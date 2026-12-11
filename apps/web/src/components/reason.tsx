import { Button } from "@/components/ui/button";
import { act } from "@/app/city-vibe/items/actions";

export const Hidden = ({ id, lock, action, revisionId, back }: { id: string; lock: number; action: string; revisionId?: string; back?: string }) => (
  <>
    <input type="hidden" name="id" value={id} /><input type="hidden" name="lockVersion" value={lock} /><input type="hidden" name="action" value={action} />
    {revisionId && <input type="hidden" name="revisionId" value={revisionId} />}{back && <input type="hidden" name="back" value={back} />}
  </>
);

export function Direct({ id, lock, action, label, revisionId, primary, disabled, children, back }: { id: string; lock: number; action: string; label: string; revisionId?: string; primary?: boolean; disabled?: boolean; children?: React.ReactNode; back?: string }) {
  return (
    <form action={act} style={{ display: "grid", gap: 8 }}>
      <Hidden id={id} lock={lock} action={action} revisionId={revisionId} back={back} />{children}
      <Button disabled={disabled} variant={primary ? "default" : "outline"}>{label}</Button>
    </form>
  );
}

