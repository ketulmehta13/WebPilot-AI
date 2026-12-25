"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Download, Trash2 } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { DateTime } from "@/components/shared/date-time";
import { Field } from "@/components/shared/field";
import { LoadError, PageHeader, Rows } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useResource } from "@/hooks/use-resource";
import { api, applyFieldErrors } from "@/lib/api";
import { APPROVAL_MODES, PROVIDERS } from "@/lib/constants";
import { deviceName } from "@/lib/format";
import { changePasswordSchema } from "@/lib/validations/auth";
import { domainsText } from "@/lib/validations/common";

const APPROVAL_LABELS = { consequential: "Before consequential steps", every_action: "Before every click and form entry" };
const PROVIDER_LABELS = { default: "Default of the engine", anthropic: "Anthropic Claude", gemini: "Google Gemini", openai: "OpenAI" };

export function SettingsPage() {
  const { data, error, reload } = useResource("/user");
  return (
    <div className="stagger space-y-8">
      <PageHeader title="Settings" />
      {error && <LoadError error={error} onRetry={reload} />}
      {!data && !error && [0, 1, 2].map((i) => <Rows key={i} count={2} />)}
      {data && (
        <>
          <Preferences user={data} />
          {data.emailEnabled && <Emails user={data} onChange={reload} />}
          <Notes /><Password /><Devices /><Account />
        </>
      )}
    </div>
  );
}

/** Title and help on the left, controls on the right; one column on small screens. */
function Panel({ title, description, children }) {
  return (
    <section aria-label={title} className="grid gap-x-8 gap-y-3 xl:grid-cols-[15rem_minmax(0,1fr)]">
      <div>
        <h2 className="text-section">{title}</h2>
        <p className="mt-1 text-[13px] break-words text-muted-foreground">{description}</p>
      </div>
      <div className="panel p-5 sm:p-6">{children}</div>
    </section>
  );
}

const preferencesSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80),
  allowedDomains: domainsText,
  blockedDomains: domainsText,
  approvalMode: z.enum(APPROVAL_MODES),
  provider: z.enum(PROVIDERS),
  maxSteps: z.coerce.number("Enter a number").int("Enter a whole number").min(5, "At least 5").max(60, "At most 60"),
});
const firstError = (e) => (Array.isArray(e) ? e.find(Boolean) : e);

function Choice({ name, control, labels, ...props }) {
  return (
    <Controller name={name} control={control} render={({ field }) => (
      <Select value={field.value} onValueChange={field.onChange}>
        <SelectTrigger {...props} className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>{Object.entries(labels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
      </Select>
    )} />
  );
}

function Preferences({ user }) {
  const { preferences: p } = user;
  const form = useForm({
    resolver: zodResolver(preferencesSchema),
    defaultValues: { ...p, name: user.name, allowedDomains: p.allowedDomains.join(", "), blockedDomains: p.blockedDomains.join(", ") },
  });
  const { register, control, handleSubmit, reset, getValues, formState: { errors, isSubmitting, isDirty } } = form;
  const submit = handleSubmit(async ({ name, ...preferences }) => {
    try {
      await api("/user", { method: "PATCH", body: { name, preferences } });
      reset(getValues());
      toast.success("Settings saved");
    } catch (error) {
      toast.error(error.message);
    }
  });
  return (
    <form onSubmit={submit} noValidate className="space-y-8">
      <Panel title="Profile" description="Your name as shown in the app and in emails.">
        <div className="grid gap-5 lg:grid-cols-2">
          <Field label="Name" error={errors.name}>{(props) => <Input {...props} {...register("name")} autoComplete="name" />}</Field>
          <Field label="Email" hint="The address you sign in with.">{(props) => <Input {...props} value={user.email} readOnly className="text-muted-foreground" />}</Field>
        </div>
      </Panel>
      <Panel title="Task defaults" description="Changes apply to tasks you start from now on.">
        <div className="grid gap-5 lg:grid-cols-2">
          <Field label="Only allow these sites" error={firstError(errors.allowedDomains)} hint="Separate with commas; subdomains are included. Empty allows every public site.">{(props) => <Textarea {...props} {...register("allowedDomains")} rows={2} />}</Field>
          <Field label="Never visit these sites" error={firstError(errors.blockedDomains)} hint="Separate with commas; subdomains are included.">{(props) => <Textarea {...props} {...register("blockedDomains")} rows={2} />}</Field>
          <Field label="Step limit per task" error={errors.maxSteps} hint="Between 5 and 60. A task stops when it reaches the limit.">{(props) => <Input {...props} {...register("maxSteps")} type="number" min={5} max={60} />}</Field>
        </div>
      </Panel>
      <Panel title="Safety" description="Buying, sending, submitting and deleting always need your approval.">
        <Field label="Ask for approval" error={errors.approvalMode} hint="Choose how closely you want to follow each step.">{(props) => <Choice {...props} control={control} name="approvalMode" labels={APPROVAL_LABELS} />}</Field>
      </Panel>
      <Panel title="AI provider" description="The model that plans and carries out your tasks.">
        <Field label="Provider" error={errors.provider} hint="The engine needs a key for the provider you choose.">{(props) => <Choice {...props} control={control} name="provider" labels={PROVIDER_LABELS} />}</Field>
      </Panel>
      {(isDirty || isSubmitting) && (
        <div className="animate-rise-up sticky bottom-[calc(1rem+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center gap-2 rounded-2xl bg-popover px-4 py-3 shadow-float">
          <p role="status" className="flex-1 text-sm font-medium">Unsaved changes</p>
          <Button type="button" variant="ghost" onClick={() => reset()}>Discard</Button>
          <Button type="submit" disabled={isSubmitting}>Save settings</Button>
        </div>
      )}
    </form>
  );
}

function Emails({ user, onChange }) {
  const [sent, setSent] = useState(false);
  const act = (request, then) => request.then(then, (e) => toast.error(e.message));
  return (
    <Panel title="Email" description="Messages about tasks that run on a schedule.">
      {!user.emailVerified && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-warning/12 px-4 py-3 text-sm">
          <span>{sent ? "Link sent. Open it within 24 hours." : "Confirm your address to get emails."}</span>
          <Button size="sm" variant="outline" disabled={sent} onClick={() => act(api("/user/verification", { method: "POST" }), () => setSent(true))}>Send link</Button>
        </div>
      )}
      <label className="flex min-h-11 items-center justify-between gap-4 text-sm">
        <span>Email me when a scheduled task needs approval or ends</span>
        <Switch checked={user.preferences.emailNotifications} onCheckedChange={(emailNotifications) => act(api("/user", { method: "PATCH", body: { preferences: { emailNotifications } } }), onChange)} />
      </label>
    </Panel>
  );
}

function Notes() {
  const { data, error, reload } = useResource("/user/memories");
  const [content, setContent] = useState("");
  const [problem, setProblem] = useState(null);
  async function add(event) {
    event.preventDefault();
    try {
      await api("/user/memories", { method: "POST", body: { content } });
      setContent("");
      setProblem(null);
      reload();
    } catch (e) {
      setProblem(e);
    }
  }
  const remove = (id) => api(`/user/memories/${id}`, { method: "DELETE" }).catch((e) => toast.error(e.message)).then(reload);
  return (
    <Panel title="Notes for the agent" description="Facts and preferences the agent sees in every task, such as “Show prices in rupees”. Do not store passwords here.">
      {error && <LoadError error={error} onRetry={reload} />}
      {data?.length > 0 && (
        <ul className="mb-5 divide-y rounded-xl shadow-hairline">
          {data.map((m) => (
            <li key={m.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
              <span className="flex-1 break-words">{m.content}</span>
              <Button size="icon-sm" variant="ghost" aria-label={`Delete note: ${m.content}`} onClick={() => remove(m.id)}><Trash2 /></Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex flex-col items-start gap-3 *:first:w-full">
        <Field label="New note" error={problem}>{(props) => <Input {...props} value={content} maxLength={500} onChange={(e) => setContent(e.target.value)} />}</Field>
        <Button type="submit" variant="outline">Add note</Button>
      </form>
    </Panel>
  );
}

function Password() {
  const form = useForm({ resolver: zodResolver(changePasswordSchema), defaultValues: { currentPassword: "", newPassword: "" } });
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = form;
  const submit = handleSubmit(async (values) => {
    try {
      await api("/user/password", { method: "POST", body: values });
      reset();
      toast.success("Password changed. Other devices were signed out.");
    } catch (error) {
      if (!applyFieldErrors(error, form)) toast.error(error.message);
    }
  });
  return (
    <Panel title="Password" description="Changing it signs you out everywhere else.">
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="grid gap-5 lg:grid-cols-2">
        <Field label="Current password" error={errors.currentPassword}>{(props) => <Input {...props} {...register("currentPassword")} type="password" autoComplete="current-password" />}</Field>
        <Field label="New password" error={errors.newPassword} hint="At least 10 characters.">{(props) => <Input {...props} {...register("newPassword")} type="password" autoComplete="new-password" />}</Field>
        </div>
        <Button type="submit" variant="outline" disabled={isSubmitting}>Change password</Button>
      </form>
    </Panel>
  );
}

function Devices() {
  const { data, error, reload } = useResource("/user/sessions");
  const signOut = (path) => api(`/user/sessions${path}`, { method: "DELETE" }).catch((e) => toast.error(e.message)).then(reload);
  return (
    <Panel title="Signed-in devices" description="Sign out any device you do not recognise, then change your password.">
      {error && <LoadError error={error} onRetry={reload} />}
      <ul className="divide-y rounded-xl shadow-hairline">
        {data?.map((s) => (
          <li key={s.id} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 text-sm">
            <span><span className="font-medium">{deviceName(s.userAgent)}</span><span className="block text-xs text-muted-foreground">Signed in <DateTime value={s.signedInAt} /></span></span>
            {s.current ? <span className="text-xs text-muted-foreground">This device</span> : <Button size="sm" variant="outline" onClick={() => signOut(`/${s.id}`)}>Sign out</Button>}
          </li>
        ))}
      </ul>
      {data?.length > 2 && <Button className="mt-3" variant="outline" onClick={() => signOut("")}>Sign out all other devices</Button>}
    </Panel>
  );
}

function Account() {
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  async function remove(event) {
    event.preventDefault();
    if (!window.confirm("Delete your account with all tasks, reports and workflows? This cannot be undone.")) return;
    setBusy(true);
    try {
      await api("/user", { method: "DELETE", body: { password } });
      // Full page load, so nothing of the deleted account stays in memory.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/");
    } catch (error) {
      setProblem(error);
      setBusy(false);
    }
  }
  return (
    <>
      <Panel title="Your data" description="Your profile, notes, workflows, tasks and reports, without screenshots.">
        <Button asChild variant="outline"><a href="/api/user/export" download><Download />Download my data</a></Button>
      </Panel>
      <Panel title="Danger zone" description="Deletes your account with everything in it and stops running tasks. This cannot be undone.">
        <form onSubmit={remove} noValidate className="space-y-4">
          <div className="md:max-w-sm"><Field label="Password" error={problem} hint="Enter it to confirm that it is you.">{(props) => <Input {...props} value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="current-password" />}</Field></div>
          <Button type="submit" variant="destructive" disabled={busy}>Delete account</Button>
        </form>
      </Panel>
    </>
  );
}
