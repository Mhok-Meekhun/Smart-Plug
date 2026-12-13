import { getTranslations } from "next-intl/server";
import { ScheduleManager } from "../../../../components/schedule-manager";

export default async function SchedulesPage() {
  const t = await getTranslations("Schedules");
  return (
    <main className="mx-auto max-w-6xl px-5 py-8 md:px-8 lg:px-10 lg:py-12">
      <h1 className="mb-7 text-3xl font-black tracking-[-.04em] md:text-5xl">{t("title")}</h1>
      <ScheduleManager />
    </main>
  );
}
