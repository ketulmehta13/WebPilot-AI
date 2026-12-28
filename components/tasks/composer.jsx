"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, ChevronDown, ListChecks, Loader2, Scale, Search, SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Field } from "@/components/shared/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, applyFieldErrors } from "@/lib/api";
import { submitOnce } from "@/lib/idempotency";
import { cn } from "@/lib/utils";
import { domainsText } from "@/lib/validations/common";
import { createTaskSchema } from "@/lib/validations/task";
import { useLiveStore } from "@/store/live";

const schema = z.object({ ...createTaskSchema.shape, allowedDomains: domainsText });

const EXAMPLES = [
  { label: "Compare plans", icon: Scale, about: "Free plans of three hosting providers", prompt: "Compare the current free plans of Vercel, Netlify and Cloudflare Pages: bandwidth, build minutes and limits on commercial use." },
  { label: "Collect top stories", icon: ListChecks, about: "The 10 top stories on Hacker News", prompt: "Collect the title, points and link of the 10 top stories on Hacker News right now.", startUrl: "https://news.ycombinator.com" },
  { label: "Look up a release", icon: Search, about: "The latest Python and what changed", prompt: "Find the latest stable Python release, its release date and the three biggest changes in it.", startUrl: "https://www.python.org" },
];
const IDEAS = [
  "Compare the free plans of three hosting providers",
  "Collect the 10 top stories on Hacker News",
  "Find the latest Python release and what changed",
  "List the opening hours of museums in Ahmedabad",
];

/** Types example tasks into the placeholder until the user writes something. */
function useTypedPlaceholder(ref) {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let idea = 0;
    let length = 0;
    let timer;
    function step() {
      const box = ref.current;
      if (!box || box.value) return;
      const text = IDEAS[idea];
      box.placeholder = text.slice(0, ++length);
      if (length < text.length) timer = setTimeout(step, 45);
      else {
        idea = (idea + 1) % IDEAS.length;
        length = 0;
        timer = setTimeout(step, 2600);
      }
    }
    timer = setTimeout(step, 900);
    return () => clearTimeout(timer);
  }, [ref]);
}

export function TaskComposer() {
  const router = useRouter();
  const id = useId();
  const box = useRef(null);
  const [open, setOpen] = useState(false);
  const mustWait = useLiveStore((s) => s.runner && !s.runner.online && !s.runner.quickMode);
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { prompt: "", startUrl: "", allowedDomains: "" } });
  const { register, handleSubmit, setValue, formState: { errors, isSubmitting } } = form;
  const { ref: registerPrompt, ...prompt } = register("prompt");
  const domainsError = errors.allowedDomains?.root ?? errors.allowedDomains?.[0] ?? errors.allowedDomains;
  const expanded = open || !!errors.startUrl || !!domainsError;
  useTypedPlaceholder(box);

  const submit = handleSubmit(async (values) => {
    try {
      const task = await submitOnce(JSON.stringify(values), (idempotencyKey) =>
        api("/tasks", { method: "POST", body: values, idempotencyKey }));
      router.push(`/dashboard/tasks/${task.id}`);
    } catch (error) {
      if (!applyFieldErrors(error, form)) toast.error(error.message);
    }
  });

  function fillExample({ prompt: text, startUrl = "" }) {
    setValue("prompt", text, { shouldValidate: true });
    setValue("startUrl", startUrl);
    setOpen(!!startUrl);
    box.current?.focus();
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="composer panel p-3">
        <label htmlFor={id} className="sr-only">What should be done?</label>
        <Textarea
          {...prompt} id={id} ref={(node) => { registerPrompt(node); box.current = node; }}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !isSubmitting) { e.preventDefault(); submit(); } }}
          rows={4} autoFocus placeholder="Describe the result you want"
          aria-invalid={errors.prompt ? true : undefined} aria-describedby={errors.prompt ? `${id}-error` : undefined}
          className="min-h-32 resize-none border-0 bg-transparent px-3 py-2 text-base focus-visible:ring-0 md:text-base dark:bg-transparent"
        />
        {errors.prompt && <p id={`${id}-error`} role="alert" className="px-3 pb-2 text-[13px] text-destructive-text">{errors.prompt.message}</p>}
        {expanded && (
          <div className="animate-fade-up grid gap-4 border-t px-3 py-4 lg:grid-cols-2">
            <Field label="Start page (optional)" error={errors.startUrl} hint="Leave empty to let the agent choose.">
              {(props) => <Input {...props} {...register("startUrl")} type="url" placeholder="https://example.com" />}
            </Field>
            <Field label="Only visit these sites (optional)" error={domainsError} hint="Separate with commas.">
              {(props) => <Input {...props} {...register("allowedDomains")} placeholder="example.com, docs.example.com" />}
            </Field>
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" aria-expanded={expanded} onClick={() => setOpen(!expanded)}>
            <SlidersHorizontal />Options<ChevronDown className={cn("transition-transform duration-200", expanded && "rotate-180")} />
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Starting…" : mustWait ? "Add to the queue" : "Start task"}{isSubmitting ? <Loader2 className="animate-spin" /> : <ArrowRight />}
          </Button>
        </div>
      </div>
      <p className="mt-4 text-center text-xs text-muted-foreground">The agent asks before it buys, sends, submits or deletes anything.<span className="pointer-coarse:hidden"> Press Ctrl + Enter to start.</span></p>
      <h2 className="mt-10 text-sm font-semibold">Or start from an example</h2>
      <ul className="mt-3 grid gap-3 sm:grid-cols-3">
        {EXAMPLES.map(({ icon: Icon, ...example }) => (
          <li key={example.label}>
            <button type="button" onClick={() => fillExample(example)} className="panel card-hover flex size-full flex-col items-start p-4 text-left">
              <Icon className="size-4 text-link" aria-hidden="true" />
              <span className="mt-3 block text-sm font-medium">{example.label}</span>
              <span className="mt-1 block text-[13px] leading-snug text-muted-foreground">{example.about}</span>
            </button>
          </li>
        ))}
      </ul>
    </form>
  );
}
