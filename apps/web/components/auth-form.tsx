"use client";

import { LoaderCircle, LockKeyhole, Mail, UserRound } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Link, useRouter } from "../i18n/navigation";
import { apiRequest } from "../lib/api-client";
import { authErrorMessageKey, buildAuthCallbackUrl } from "../lib/auth";
import { createClient } from "../lib/supabase/client";
import { AuthShell } from "./auth-shell";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [pending, startTransition] = useTransition();

  function submit(formData: FormData) {
    setError(undefined); setNotice(undefined);
    startTransition(async () => {
      try {
        const email = String(formData.get("email") ?? "");
        const password = String(formData.get("password") ?? "");
        const supabase = createClient();
        if (mode === "login") {
          const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
          if (authError) throw authError;
          await apiRequest("/v1/me", {
            method: "PATCH",
            body: JSON.stringify({ locale })
          }).catch(() => undefined);
          router.replace("/dashboard"); router.refresh();
        } else {
          const displayName = String(formData.get("displayName") ?? "");
          const { data, error: authError } = await supabase.auth.signUp({
            email,
            password,
            options: {
              data: { display_name: displayName },
              emailRedirectTo: buildAuthCallbackUrl(
                window.location.origin,
                locale,
                "confirmation",
              ),
            },
          });
          if (authError) throw authError;
          if (data.session) {
            await apiRequest("/v1/me", {
              method: "PATCH",
              body: JSON.stringify({ locale })
            }).catch(() => undefined);
            router.replace("/dashboard"); router.refresh();
          } else setNotice(t("checkEmail"));
        }
      } catch (caught) {
        setError(t(authErrorMessageKey(caught)));
      }
    });
  }

  return (
    <AuthShell>
      <h1 className="auth-heading text-3xl font-black sm:text-4xl">{t(mode)}</h1>
      <form action={submit} className="mt-7 space-y-4">
        {mode === "register" ? (
          <label className="block">
            <span className="auth-label">{t("name")}</span>
            <span className="auth-field">
              <UserRound size={18} aria-hidden="true" />
              <input required name="displayName" autoComplete="name" />
            </span>
          </label>
        ) : null}
        <label className="block">
          <span className="auth-label">{t("email")}</span>
          <span className="auth-field">
            <Mail size={18} aria-hidden="true" />
            <input required type="email" name="email" autoComplete="email" />
          </span>
        </label>
        <label className="block">
          <span className="auth-label">{t("password")}</span>
          <span className="auth-field">
            <LockKeyhole size={18} aria-hidden="true" />
            <input required minLength={8} type="password" name="password" autoComplete={mode === "login" ? "current-password" : "new-password"} />
          </span>
        </label>
        {mode === "login" ? (
          <div className="text-right">
            <Link className="auth-link auth-recovery" href="/auth/forgot-password">
              {t("forgotPassword")}
            </Link>
          </div>
        ) : null}
        {error ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}
        {notice ? <p role="status" className="rounded-xl bg-[#e2f0f5] p-3 text-sm text-[#245b70]">{notice}</p> : null}
        <button disabled={pending} className="auth-submit">
          {t(mode === "login" ? "submitLogin" : "submitRegister")}
          {pending && <LoaderCircle className="animate-spin" size={16} aria-hidden="true" />}
        </button>
      </form>
      <p className="mt-6 border-t border-[#d7e5eb] pt-5 text-center text-sm leading-relaxed text-[#4d6875]">
        {t(mode === "login" ? "noAccount" : "hasAccount")}{" "}
        <Link className="auth-link" href={mode === "login" ? "/auth/register" : "/auth/login"}>{t(mode === "login" ? "register" : "login")}</Link>
      </p>
    </AuthShell>
  );
}
