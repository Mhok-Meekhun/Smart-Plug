import { getTranslations } from "next-intl/server";
import { EnergyAssistant } from "../../../../components/energy-assistant";
import { demoMode } from "../../../../lib/supabase/config";

export async function generateMetadata() {
  const t = await getTranslations("Assistant");
  return { title: t("title") };
}

export default async function AssistantPage() {
  return <EnergyAssistant demo={demoMode()} />;
}
