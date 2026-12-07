"use client";

import { useId, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";

type CurrentLimitFormProps = {
  maxCurrentA: number;
  limitMa: number | null;
  supported: boolean;
  canEdit: boolean;
  confirmed: boolean;
  status: string | null | undefined;
  save: (limitMa: number) => Promise<void>;
};

export function CurrentLimitForm({ maxCurrentA, limitMa, supported, canEdit, confirmed, status, save }: CurrentLimitFormProps) {
  const t = useTranslations("CurrentLimit");
  const inputId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<"invalid" | "saveFailed" | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !supported || !canEdit) return;
    const entry = String(new FormData(event.currentTarget).get("currentLimitA") ?? "");
    const currentLimitMa = Math.round(Number(entry) * 1_000);
    if (!/^\d+(?:\.\d{1,3})?$/.test(entry) || currentLimitMa < 20 || currentLimitMa > Math.round(maxCurrentA * 1_000)) {
      setError("invalid");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await save(currentLimitMa);
      setDraft(null);
    } catch {
      setError("saveFailed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel p-5 md:p-6">
      <h2 className="font-black">{t("title")}</h2>
      <p className="mt-1 text-xs leading-5 text-[#556573]">{!supported ? t("unsupported") : t("description")}</p>
      {supported && !canEdit && <p className="mt-2 text-sm text-[#9f2d20]">{t("notAvailable")}</p>}
        <form onSubmit={submit} className="mt-4">
          <label htmlFor={inputId} className="text-sm font-semibold">{t("label")}</label>
          <div className="mt-2 flex flex-wrap gap-2">
            <div className="flex min-w-28 flex-1 items-center rounded-xl border border-[#c7d3ce] bg-white focus-within:ring-2 focus-within:ring-[#315f72]">
            <input id={inputId} name="currentLimitA" type="number" inputMode="decimal" required
              min={0.02} max={maxCurrentA} step={0.001}
              value={draft ?? (limitMa == null || status === "DISARMED" ? "" : String(limitMa / 1000))}
              onChange={(event) => setDraft(event.target.value)} disabled={saving || !supported || !canEdit}
              placeholder={t("placeholder")}
              className="min-w-0 flex-1 rounded-xl bg-transparent px-3 py-2 text-sm outline-none" />
            <span aria-hidden="true" className="pr-3 text-sm font-bold text-[#315f72]">A</span>
            </div>
            <button type="submit" disabled={saving || !supported || !canEdit} className="rounded-xl bg-[#315f72] px-4 py-2 text-sm font-bold text-white disabled:opacity-60">
              {saving ? t("saving") : t("save")}
            </button>
          </div>
          <p className="mt-2 text-xs text-[#556573]">{t("range", { max: maxCurrentA })}</p>
        </form>
      {status === "DISARMED" && <p role="status" className="mt-3 text-sm font-bold text-[#9f2d20]">{t("disarmed")}</p>}
      {status !== "DISARMED" && limitMa != null && <p role="status" className="mt-3 text-sm">{t(confirmed ? "active" : "pending", { limit: limitMa / 1000 })}</p>}
      {supported && status === "OVERCURRENT" && <p role="status" className="mt-2 text-sm text-[#9f2d20]">{t("tripped")}</p>}
      {supported && status === "METER_UNAVAILABLE" && <p role="status" className="mt-2 text-sm text-[#9f2d20]">{t("meterUnavailable")}</p>}
      {supported && status === "STORAGE_ERROR" && <p role="status" className="mt-2 text-sm text-[#9f2d20]">{t("storageError")}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-[#9f2d20]">{t(error, { max: maxCurrentA })}</p>}
    </section>
  );
}
