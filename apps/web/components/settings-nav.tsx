"use client";

import { CircleDollarSign, House, Languages, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "../i18n/navigation";

const items = [
  { href: "/home/rooms", key: "home", icon: House },
  { href: "/settings/profile", key: "profile", icon: UserRound },
  { href: "/settings/language", key: "language", icon: Languages },
  { href: "/settings/electricity", key: "electricity", icon: CircleDollarSign }
] as const;

export function SettingsNav() {
  const pathname = usePathname();
  const t = useTranslations("SettingsNav");

  return (
    <nav aria-label={t("label")} className="settings-nav">
      {items.map(({ href, key, icon: Icon }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
          >
            <Icon size={17} aria-hidden="true" />
            {t(key)}
          </Link>
        );
      })}
    </nav>
  );
}
