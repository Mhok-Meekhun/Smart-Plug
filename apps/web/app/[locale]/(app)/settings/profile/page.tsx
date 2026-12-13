import { getTranslations } from "next-intl/server";
import { ProfileSettings } from "../../../../../components/profile-settings";
import { SettingsNav } from "../../../../../components/settings-nav";

export default async function SettingsPage() {
  const t = await getTranslations("Profile");
  return (
    <main className="mx-auto max-w-5xl px-5 py-8 md:px-8 lg:px-10 lg:py-12">
      <SettingsNav />
      <h1 className="mb-7 text-3xl font-black tracking-[-.04em] md:text-5xl">{t("title")}</h1>
      <ProfileSettings />
    </main>
  );
}
