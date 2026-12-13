import { getTranslations } from "next-intl/server";
import { ProvisioningWizard } from "../../../../../components/provisioning-wizard";

export default async function AddDevicePage() {
  const t = await getTranslations("Provisioning");
  return (
    <main className="setup-device-page mx-auto max-w-6xl px-5 py-8 md:px-8 lg:px-10 lg:py-12">
      <h1 className="mb-7 text-3xl font-black tracking-[-.04em] md:text-5xl">{t("title")}</h1>
      <ProvisioningWizard />
    </main>
  );
}
