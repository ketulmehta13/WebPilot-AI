"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Field } from "@/components/shared/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, applyFieldErrors } from "@/lib/api";
import { submitOnce } from "@/lib/idempotency";
import { domainsText } from "@/lib/validations/common";
import { createTaskSchema } from "@/lib/validations/task";

const schema = z.object({ ...createTaskSchema.shape, allowedDomains: domainsText });

const EXAMPLES = [
  { label: "Compare", prompt: "Compare the current free plans of Vercel, Netlify and Cloudflare Pages: bandwidth, build minutes and limits on commercial use." },
  { label: "Collect", prompt: "Collect the title, points and link of the 10 top stories on Hacker News right now.", startUrl: "https://news.ycombinator.com" },
  { label: "Look up", prompt: "Find the latest stable Python release, its release date and the three biggest changes in it.", startUrl: "https://www.python.org" },
];

export function TaskComposer({ autoFocus = true }) {
  const router = useRouter();
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { prompt: "", startUrl: "", allowedDomains: "" } });
  const { register, handleSubmit, setValue, formState: { errors, isSubmitting } } = form;

  const submit = handleSubmit(async (values) => {
    try {
      const task = await submitOnce(JSON.stringify(values), (idempotencyKey) =>
        api("/tasks", { method: "POST", body: values, idempotencyKey }));
      router.push(`/dashboard/tasks/${task.id}`);
    } catch (error) {
      if (!applyFieldErrors(error, form)) toast.error(error.message);
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-5 rounded-xl border bg-card shadow-panel p-5">
      <Field label="What should be done?" error={errors.prompt}>
        {(props) => (
          <Textarea {...props} {...register("prompt")} rows={5} autoFocus={autoFocus} placeholder="Describe the result you want, and the site to use if you have one in mind." className="min-h-32 text-base md:text-base" />
        )}
      </Field>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Examples:</span>
        {EXAMPLES.map(({ label, prompt, startUrl = "" }) => (
          <Button key={label} type="button" variant="outline" size="sm" onClick={() => {
            setValue("prompt", prompt, { shouldValidate: true });
            setValue("startUrl", startUrl);
          }}>{label}</Button>
        ))}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Start page (optional)" error={errors.startUrl} hint="Leave empty to let the agent choose.">
          {(props) => <Input {...props} {...register("startUrl")} type="url" placeholder="https://example.com" />}
        </Field>
        <Field label="Only visit these sites (optional)" error={errors.allowedDomains?.root ?? errors.allowedDomains?.[0] ?? errors.allowedDomains} hint="Separate with commas. Empty uses the list from your settings.">
          {(props) => <Input {...props} {...register("allowedDomains")} placeholder="example.com, docs.example.com" />}
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-xs text-muted-foreground">The agent asks before it buys, sends, submits or deletes anything, and never fills in passwords or payment details.</p>
        <Button type="submit" size="lg" disabled={isSubmitting}>{isSubmitting ? "Starting…" : "Start task"} <ArrowRight /></Button>
      </div>
    </form>
  );
}
