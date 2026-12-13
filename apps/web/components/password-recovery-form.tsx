"use client";

import { ArrowRight, LoaderCircle, LockKeyhole, Mail } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { Link, useRouter } from "../i18n/navigation";
import {
  authErrorMessageKey,
  buildAuthCallbackUrl,
  parseRecoverySessionFragment,
} from "../lib/auth";
import {
  createClient,
  createRecoveryRequestClient,
} from "../lib/supabase/client";
import { AuthShell } from "./auth-shell";

export function PasswordRecoveryForm({
  mode,
}: {
  mode: "request" | "update";
}) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [recoveryReady, setRecoveryReady] = useState(mode === "request");
  const [checkingRecovery, setCheckingRecovery] = useState(mode === "update");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (mode !== "update") return;

    let active = true;
    const supabase = createClient();

    async function prepareRecoverySession() {
      try {
        const fragment = parseRecoverySessionFragment(window.location.hash);
        if (fragment && "error" in fragment) {
          throw { code: "session_not_found" };
        }

        if (fragment) {
          const { error: sessionError } = await supabase.auth.setSession({
            access_token: fragment.accessToken,
            refresh_token: fragment.refreshToken,
          });
          if (sessionError) throw sessionError;

          window.history.replaceState(
            window.history.state,
            "",
            `${window.location.pathname}${window.location.search}`,
          );
        }

        const { data, error: userError } = await supabase.auth.getUser();
        if (userError || !data.user) {
          throw userError ?? { code: "session_not_found" };
        }

        if (active) setRecoveryReady(true);
      } catch {
        if (active) setError(t("recoveryExpired"));
      } finally {
        if (active) setCheckingRecovery(false);
      }
    }

    void prepareRecoverySession();
    return () => {
      active = false;
    };
  }, [mode, t]);

  function submit(formData: FormData) {
    setError(undefined);
    setNotice(undefined);
    startTransition(async () => {
      try {
        if (mode === "request") {
          const supabase = createRecoveryRequestClient();
          const email = String(formData.get("email") ?? "");
          const { error: authError } =
            await supabase.auth.resetPasswordForEmail(email, {
              redirectTo: buildAuthCallbackUrl(
                window.location.origin,
                locale,
                "recovery",
              ),
            });
          if (authError) throw authError;
          setNotice(t("recoverySent"));
          return;
        }

        if (!recoveryReady) {
          setError(t("recoveryExpired"));
          return;
        }

        const supabase = createClient();
        const password = String(formData.get("password") ?? "");
        const confirmation = String(formData.get("passwordConfirmation") ?? "");
        if (password !== confirmation) {
          setError(t("passwordMismatch"));
          return;
        }
        const { error: authError } = await supabase.auth.updateUser({ password });
        if (authError) throw authError;
        router.replace("/dashboard");
        router.refresh();
      } catch (caught) {
        setError(t(authErrorMessageKey(caught)));
      }
    });
  }

  return (
    <AuthShell>
      <h1 className="auth-heading text-3xl font-black sm:text-4xl">
        {t(mode === "request" ? "forgotPasswordTitle" : "resetPasswordTitle")}
      </h1>
      {(mode === "request" || recoveryReady) && (
        <p className="mt-3 text-sm leading-6 text-[#69746c]">
          {t(mode === "request" ? "forgotPasswordBody" : "resetPasswordBody")}
        </p>
      )}

      {checkingRecovery ? (
        <p
          role="status"
          className="mt-8 flex items-center gap-3 rounded-xl bg-green-50 p-4 text-sm text-green-800"
        >
          <LoaderCircle className="animate-spin" size={19} />
          {t("checkingRecovery")}
        </p>
      ) : null}

      {!checkingRecovery && mode === "update" && !recoveryReady ? (
        <div className="mt-8 space-y-4">
          {error ? (
            <p
              role="alert"
              className="rounded-xl bg-red-50 p-3 text-sm text-red-700"
            >
              {error}
            </p>
          ) : null}
          <Link
            className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[#0e3545] font-bold text-white shadow-lg shadow-green-900/15 transition hover:bg-[#167b34]"
            href="/auth/forgot-password"
          >
            {t("requestNewRecovery")}
            <ArrowRight size={18} />
          </Link>
        </div>
      ) : null}

      {!checkingRecovery && (mode === "request" || recoveryReady) ? (
        <form action={submit} className="mt-8 space-y-4">
          {mode === "request" ? (
            <label className="block">
              <span className="auth-label">
                {t("email")}
              </span>
              <span className="auth-field">
                <Mail size={18} aria-hidden="true" />
                <input
                  required
                  type="email"
                  name="email"
                  autoComplete="email"

                />
              </span>
            </label>
          ) : (
            <>
              <PasswordField label={t("newPassword")} name="password" />
              <PasswordField
                label={t("confirmPassword")}
                name="passwordConfirmation"
              />
            </>
          )}

          {error ? (
            <p
              role="alert"
              className="rounded-xl bg-red-50 p-3 text-sm text-red-700"
            >
              {error}
            </p>
          ) : null}
          {notice ? (
            <p
              role="status"
              className="rounded-xl bg-green-50 p-3 text-sm text-green-800"
            >
              {notice}
            </p>
          ) : null}

          <button
            disabled={pending}
            className="auth-submit"
          >
            {pending ? (
              <LoaderCircle className="animate-spin" size={19} />
            ) : null}
            {t(mode === "request" ? "sendRecovery" : "savePassword")}
            <ArrowRight size={18} />
          </button>
        </form>
      ) : null}

      <p className="mt-6 text-center text-sm text-[#69746c]">
        <Link className="auth-link" href="/auth/login">
          {t("backToLogin")}
        </Link>
      </p>
    </AuthShell>
  );
}

function PasswordField({ label, name }: { label: string; name: string }) {
  return (
    <label className="block">
      <span className="auth-label">{label}</span>
      <span className="auth-field">
        <LockKeyhole size={18} aria-hidden="true" />
        <input required minLength={8} type="password" name={name} autoComplete="new-password"  />
      </span>
    </label>
  );
}
