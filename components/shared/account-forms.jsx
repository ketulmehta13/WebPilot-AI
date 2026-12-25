"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Mail } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { api, applyFieldErrors } from "@/lib/api";
import { forgotPasswordSchema, resetPasswordSchema } from "@/lib/validations/auth";
import { Field } from "./field";
import { IconInput, PasswordInput } from "./icon-input";

const linkClass = "font-medium text-link underline-offset-4 hover:underline";
// Read when the form is sent. The part after "#" is never sent to a server by the browser itself.
const tokenFromLink = () => window.location.hash.slice(1);

function Done({ title, children, href, action }) {
  return (
    <div role="status">
      <h1 className="text-[28px] leading-tight font-semibold">{title}</h1>
      <p className="mt-3 text-sm text-muted-foreground">{children}</p>
      <p className="mt-6 text-sm"><Link href={href} className={linkClass}>{action}</Link></p>
    </div>
  );
}

const Problem = ({ error }) => error && <p role="alert" className="text-sm text-destructive-text">{error.message}</p>;

export function ForgotPassword() {
  const [sentTo, setSentTo] = useState(null);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: "" },
  });
  const submit = handleSubmit(async (values) => {
    try {
      await api("/auth/forgot-password", { method: "POST", body: values });
      setSentTo(values.email);
    } catch (error) {
      setError("root", { message: error.message });
    }
  });

  if (sentTo) {
    return <Done title="Check your email" href="/login" action="Back to sign in">If {sentTo} has an account, a link to choose a new password is on its way. It works for one hour.</Done>;
  }
  return (
    <>
      <h1 className="text-[28px] leading-tight font-semibold">Reset password</h1>
      <form method="post" onSubmit={submit} noValidate className="mt-6 space-y-4">
        <Field label="Email" error={errors.email}>{(p) => <IconInput icon={Mail} {...p} {...register("email")} type="email" autoComplete="email" />}</Field>
        <Problem error={errors.root} />
        <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>{isSubmitting && <Loader2 className="animate-spin" />}Send link</Button>
      </form>
      <p className="mt-6 text-sm"><Link href="/login" className={linkClass}>Back to sign in</Link></p>
    </>
  );
}

export function ResetPassword() {
  const [done, setDone] = useState(false);
  const form = useForm({ resolver: zodResolver(resetPasswordSchema.pick({ password: true })), defaultValues: { password: "" } });
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = form;
  const submit = handleSubmit(async ({ password }) => {
    try {
      await api("/auth/reset-password", { method: "POST", body: { token: tokenFromLink(), password } });
      setDone(true);
    } catch (error) {
      if (error.fields?.password) applyFieldErrors(error, form);
      else setError("root", { message: error.message });
    }
  });

  if (done) return <Done title="Password changed" href="/login" action="Sign in">All devices were signed out. Sign in with your new password.</Done>;
  return (
    <>
      <h1 className="text-[28px] leading-tight font-semibold">Choose a new password</h1>
      <form method="post" onSubmit={submit} noValidate className="mt-6 space-y-4">
        <Field label="New password" error={errors.password} hint="At least 10 characters.">
          {(p) => <PasswordInput {...p} {...register("password")} autoComplete="new-password" />}
        </Field>
        <Problem error={errors.root} />
        <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>{isSubmitting && <Loader2 className="animate-spin" />}Save password</Button>
      </form>
      <p className="mt-6 text-sm"><Link href="/forgot-password" className={linkClass}>Send a new link</Link></p>
    </>
  );
}

/** Needs a click, so that mail scanners which open links do not confirm an address. */
export function VerifyEmail() {
  const [state, setState] = useState({});
  async function confirm() {
    setState({ busy: true });
    try {
      await api("/auth/verify-email", { method: "POST", body: { token: tokenFromLink() } });
      setState({ done: true });
    } catch (error) {
      setState({ error });
    }
  }
  if (state.done) return <Done title="Email confirmed" href="/dashboard" action="Go to the dashboard">You can now get emails about your scheduled tasks.</Done>;
  return (
    <>
      <h1 className="text-[28px] leading-tight font-semibold">Confirm your email</h1>
      <p className="mt-3 mb-6 text-sm text-muted-foreground">Confirm that this address belongs to your WebPilot account.</p>
      <div className="space-y-4">
        <Problem error={state.error} />
        <Button size="lg" className="w-full" disabled={state.busy} onClick={confirm}>{state.busy && <Loader2 className="animate-spin" />}Confirm</Button>
      </div>
    </>
  );
}
