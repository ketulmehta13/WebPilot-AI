"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, applyFieldErrors } from "@/lib/api";
import { loginSchema, registerSchema } from "@/lib/validations/auth";
import { cn } from "@/lib/utils";
import { Field } from "./field";

const MODES = {
  login: { title: "Sign in", schema: loginSchema, submit: "Sign in", other: ["New here?", "/register", "Create an account"] },
  register: { title: "Create your account", schema: registerSchema, submit: "Create account", other: ["Already have an account?", "/login", "Sign in"] },
};

export function AuthForm({ mode }) {
  const { title, schema, submit: submitLabel, other } = MODES[mode];
  const isNew = mode === "register";
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { email: "", password: "", ...(isNew && { name: "" }) } });
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = form;

  const submit = handleSubmit(async (values) => {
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
      <h1 className="text-3xl font-bold">{title}</h1>
      <form method="post" onSubmit={submit} noValidate className="mt-6 space-y-4">
        {isNew && <Field label="Name" error={errors.name}>{(p) => <Input {...p} {...register("name")} autoComplete="name"  />}</Field>}
        <Field label="Email" error={errors.email}>{(p) => <Input {...p} {...register("email")} type="email" autoComplete="email"  />}</Field>
        <Field label="Password" error={errors.password} hint={isNew ? "At least 10 characters." : undefined}>
          {(p) => <Input {...p} {...register("password")} type="password" autoComplete={isNew ? "new-password" : "current-password"}  />}
        </Field>
        {errors.root && <p role="alert" className="text-sm text-destructive">{errors.root.message}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>{submitLabel}</Button>
      </form>
      {!isNew && <p className="mt-6 text-sm"><Link href="/forgot-password" className="font-bold underline underline-offset-2">Forgot your password?</Link></p>}
      <p className={cn("text-sm text-muted-foreground", isNew ? "mt-6" : "mt-2")}>{other[0]} <Link href={other[1]} className="font-bold text-foreground underline underline-offset-2">{other[2]}</Link></p>
    </>
  );
}
