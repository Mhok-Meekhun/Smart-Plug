import { getTranslations } from "next-intl/server";
import { LanguageSettings } from "../../../../../components/language-settings";
import { SettingsNav } from "../../../../../components/settings-nav";

export default async function LanguagePage() {
  const t = await getTranslations("Language");
  return (
    <main className="mx-auto max-w-5xl px-5 py-8 md:px-8 lg:px-10 lg:py-12">
      <SettingsNav />
      <h1 className="mb-7 text-3xl font-black tracking-[-.04em] md:text-5xl">{t("title")}</h1>
      <LanguageSettings />
    </main>
  );
}
