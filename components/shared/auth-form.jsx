"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Mail, User } from "lucide-react";
import Link from "next/link";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { api, applyFieldErrors } from "@/lib/api";
import { loginSchema, registerSchema } from "@/lib/validations/auth";
import { cn } from "@/lib/utils";
import { Field } from "./field";
import { IconInput, PasswordInput } from "./icon-input";

// Repeating the password only guards against typing errors, so it is checked here and never sent.
const signUpSchema = z.object({ ...registerSchema.shape, confirmation: z.string() })
  .refine((v) => v.password === v.confirmation, { path: ["confirmation"], message: "The passwords do not match" });

const MODES = {
  login: { title: "Sign in", subtitle: "Welcome back.", schema: loginSchema, submit: "Sign in", other: ["New here?", "/register", "Create an account"] },
  register: { title: "Create your account", subtitle: "Your first task is a minute away.", schema: signUpSchema, submit: "Create account", other: ["Already have an account?", "/login", "Sign in"] },
};

const STRENGTH = ["Too short", "Okay", "Good", "Strong"];
function strengthOf(password) {
  if (password.length < 10) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter((k) => k.test(password)).length;
  return Math.min(3, 1 + (password.length >= 14) + (kinds >= 3));
}

function Strength({ control }) {
  const password = useWatch({ control, name: "password" });
  if (!password) return null;
  const level = strengthOf(password);
  return (
    <div className="flex items-center gap-1.5">
      {[1, 2, 3].map((i) => <span key={i} aria-hidden="true" className={cn("h-1 flex-1 rounded-full transition-colors", i <= level ? (level === 1 ? "bg-warning" : "bg-good") : "bg-secondary")} />)}
      <span className="w-16 text-right text-xs text-muted-foreground" aria-live="polite">{STRENGTH[level]}</span>
    </div>
  );
}

export function AuthForm({ mode }) {
  const { title, subtitle, schema, submit: submitLabel, other } = MODES[mode];
  const isNew = mode === "register";
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { email: "", password: "", ...(isNew && { name: "", confirmation: "" }) } });
  const { register, control, handleSubmit, setError, formState: { errors, isSubmitting } } = form;

  const submit = handleSubmit(async ({ confirmation: _, ...values }) => {
    try {
      await api(`/auth/${mode}`, { method: "POST", body: values });
      // Full page load so the server layout sees the new session cookie.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/dashboard");
    } catch (error) {
      if (!applyFieldErrors(error, form)) setError("root", { message: error.message });
    }
  });

  return (
    <>
      <h1 className="text-[28px] leading-tight font-semibold">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      <form method="post" onSubmit={submit} noValidate className="mt-6 space-y-4">
        {isNew && <Field label="Name" error={errors.name}>{(p) => <IconInput icon={User} {...p} {...register("name")} autoComplete="name" />}</Field>}
        <Field label="Email" error={errors.email}>{(p) => <IconInput icon={Mail} {...p} {...register("email")} type="email" autoComplete="email" />}</Field>
        <Field label="Password" error={errors.password} hint={isNew ? "At least 10 characters." : undefined}>
          {(p) => <PasswordInput {...p} {...register("password")} autoComplete={isNew ? "new-password" : "current-password"} />}
        </Field>
        {isNew && <Strength control={control} />}
        {isNew && <Field label="Confirm password" error={errors.confirmation}>{(p) => <PasswordInput {...p} {...register("confirmation")} autoComplete="new-password" />}</Field>}
        {!isNew && <p className="text-right text-[13px]"><Link href="/forgot-password" className="font-medium text-link underline-offset-4 hover:underline">Forgot password?</Link></p>}
        {errors.root && <p role="alert" className="text-sm text-destructive-text">{errors.root.message}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>{isSubmitting && <Loader2 className="animate-spin" />}{submitLabel}</Button>
        {isNew && <p className="text-xs text-muted-foreground">Use WebPilot only on websites where you are allowed to automate tasks.</p>}
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">{other[0]} <Link href={other[1]} className="font-medium text-link underline-offset-4 hover:underline">{other[2]}</Link></p>
    </>
  );
}
