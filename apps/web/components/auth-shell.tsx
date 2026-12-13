import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "./language-switcher";

export function AuthShell({ children }: { children: ReactNode }) {
  const common = useTranslations("Common");

  return (
    <main className="auth-layout account-layout">
      <div className="account-frame">
        <header className="auth-topbar mb-4 flex items-center justify-between gap-3">
          <span className="ruan-logo ruan-logo-mobile" role="img" aria-label={common("appName")} />
          <LanguageSwitcher />
        </header>
        <section className="auth-card p-6 sm:p-8">
          {children}
        </section>
      </div>
    </main>
  );
}
