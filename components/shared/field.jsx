import { useId } from "react";
import { Label } from "@/components/ui/label";

/** Label, control, hint and error, wired together for assistive technology. `children` receives the control's props. */
export function Field({ label, hint, error, children }) {
  const id = useId();
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="text-[13px] text-destructive-text">{error.message}</p>}
    </div>
  );
}
