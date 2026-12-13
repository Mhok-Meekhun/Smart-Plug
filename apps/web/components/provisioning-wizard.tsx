"use client";

import { Check, Clipboard, House, LoaderCircle, Router, ShieldCheck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { roomName } from "../lib/rooms";
import { FormEvent, useEffect, useState, useTransition } from "react";
import { Link, useRouter } from "../i18n/navigation";
import { apiRequest } from "../lib/api-client";
import { demoMode } from "../lib/supabase/config";

type Home = { id: string; name: string };
type Room = { id: string; homeId: string; name: string };
type VirtualPairing = { id: string; hardwareId: string; pairingCode: string; expiresAt: string; expiresInSeconds: number; virtual: true };
type ClaimResult = {
  device: { id: string; name: string; type: string; lifecycleStatus: string };
  credential: { id: string; credentialId: string; status: string; secretReturnedOnce: true };
  virtual: boolean;
  brokerRegistration: "PENDING";
};

export function ProvisioningWizard() {
  const t = useTranslations("Provisioning");
  const locale = useLocale();
  const demo = demoMode();
  const router = useRouter();
  const mode = demo ? "virtual" : "physical";
  const [registeredId, setRegisteredId] = useState<string>();
  const [homes, setHomes] = useState<Home[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [homeId, setHomeId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [pairing, setPairing] = useState<VirtualPairing>();
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    apiRequest<Home[]>("/v1/homes")
      .then((values) => { if (active) { setHomes(values); setHomeId(values[0]?.id ?? ""); } })
      .catch(() => active && setError(t("loadFailed")))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [t]);

  useEffect(() => {
    if (!homeId) { setRooms([]); setRoomId(""); return; }
    let active = true;
    apiRequest<Room[]>(`/v1/homes/${homeId}/rooms`)
      .then((values) => { if (active) { setRooms(values); setRoomId(values[0]?.id ?? ""); } })
      .catch(() => active && setError(t("loadFailed")));
    return () => { active = false; };
  }, [homeId, t]);

  function createVirtualCode() {
    setError(undefined); setCopied(false);
    startTransition(async () => {
      try {
        const value = await apiRequest<VirtualPairing>("/v1/provisioning/virtual", { method: "POST" });
        setPairing(value);
        setCode(value.pairingCode);
      } catch { setError(t("codeFailed")); }
    });
  }

  function copyCode() {
    if (!code) return;
    void navigator.clipboard.writeText(code).then(() => setCopied(true));
  }

  function claim(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!homeId || !roomId) return;
    const data = new FormData(event.currentTarget);
    setError(undefined);
    startTransition(async () => {
      try {
        const name = String(data.get("name") ?? "");
        if (mode === "physical") {
          const device = await apiRequest<{ id: string }>("/v1/devices/physical", {
            method: "POST",
            body: JSON.stringify({ homeId, roomId, name }),
          });
          setRegisteredId(device.id);
          return;
        }
        const result = await apiRequest<ClaimResult>("/v1/provisioning/claim", {
          method: "POST",
          body: JSON.stringify({ pairingCode: code, homeId, roomId, name, icon: "plug" })
        });
        // The one-time virtual secret is intentionally never rendered, logged, or persisted in browser storage.
        router.push(`/devices/${result.device.id}`);
        router.refresh();
      } catch { setError(t(mode === "physical" ? "registrationFailed" : "claimFailed")); }
    });
  }

  if (loading) return <div className="panel flex min-h-80 items-center justify-center gap-2 p-8 text-sm font-bold text-[#5d6b71]"><LoaderCircle className="animate-spin" size={19}/>{t("loading")}</div>;
  if (!homes.length) return <div className="panel flex min-h-72 flex-col items-center justify-center p-8 text-center"><House size={36} className="text-[#259544]"/><h2 className="mt-4 text-xl font-black">{t("homeRequired")}</h2><p className="mt-2 max-w-md text-sm leading-6 text-[#5d6b71]">{t("homeRequiredBody")}</p><Link href="/home/rooms" className="mt-5 rounded-2xl bg-[#0e3545] px-5 py-3 font-bold text-white">{t("manageHome")}</Link></div>;

  if (registeredId) return (
    <section className="panel mx-auto max-w-3xl p-6 md:p-7">
      <h2 className="text-xl font-bold">{t("registered")}</h2>
      <p className="mt-2 text-sm text-(--ui-muted)">Device ID</p>
      <code className="my-3 block break-all">{registeredId}</code>
      <Link className="ruan-action" href={`/devices/${registeredId}`}>{t("openDevice")}</Link>
    </section>
  );

  return <div className="mx-auto max-w-3xl">
      <form onSubmit={claim} className="panel setup-step p-6 md:p-7">
        <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-black">{t(mode === "physical" ? "registerDevice" : "pairingCode")}</h2>{code ? <span className="inline-flex items-center gap-1 rounded-full bg-[#e2f0f5] px-3 py-1 text-xs font-bold text-[#1c7b38]"><Check size={14}/>{t("ready")}</span> : null}</div>
        {mode === "virtual" ? <div className="mt-4"><button type="button" onClick={createVirtualCode} disabled={pending} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[#b9d9c0] bg-[#eff8f1] font-bold text-[#1c7e38] disabled:opacity-60">{pending ? <LoaderCircle className="animate-spin" size={18}/> : <Router size={18}/>} {pairing ? t("replaceCode") : t("generateCode")}</button>{pairing ? <p className="mt-2 text-center text-xs text-[#46545d]">{t("expires", { value: new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date(pairing.expiresAt)) })}</p> : null}</div> : <p className="mt-3 text-sm leading-6 text-[#5d6b71]">{t("physicalCodeHelp")}</p>}
        {mode === "virtual" && <label className="mt-5 block"><span className="mb-2 block text-sm font-bold">{t("codeLabel")}</span><div className="flex rounded-2xl border border-[#d1e1e8] bg-white px-4"><input required value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} minLength={16} maxLength={24} autoComplete="one-time-code" placeholder="ABCD-EF01-2345-6789" className="h-12 min-w-0 flex-1 font-mono tracking-[.08em] outline-none"/><button type="button" onClick={copyCode} aria-label={t("copy")} className="px-2 text-[#67736a]"><Clipboard size={18}/></button></div>{copied ? <span role="status" className="mt-2 block text-xs font-bold text-[#218740]">{t("copied")}</span> : null}</label>}

        <div className="mt-6 grid gap-4 sm:grid-cols-2"><label><span className="mb-2 block text-sm font-bold">{t("home")}</span><select value={homeId} onChange={(event) => setHomeId(event.target.value)} className="h-12 w-full rounded-2xl border border-[#d1e1e8] bg-white px-4">{homes.map((home) => <option key={home.id} value={home.id}>{home.name}</option>)}</select></label><label><span className="mb-2 block text-sm font-bold">{t("room")}</span><select required value={roomId} onChange={(event) => setRoomId(event.target.value)} className="h-12 w-full rounded-2xl border border-[#d1e1e8] bg-white px-4"><option value="">{t("selectRoom")}</option>{rooms.map((room) => <option key={room.id} value={room.id}>{roomName(room, locale)}</option>)}</select></label></div>
        <label className="mt-4 block"><span className="mb-2 block text-sm font-bold">{t("deviceName")}</span><input required name="name" maxLength={120} placeholder={t("namePlaceholder")} className="h-12 w-full rounded-2xl border border-[#d1e1e8] px-4"/></label>
        {error ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p> : null}
        <button disabled={pending || !roomId || (mode === "virtual" && !code)} className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#0e3545] font-bold text-white disabled:opacity-50">{pending ? <LoaderCircle className="animate-spin" size={18}/> : <ShieldCheck size={18}/>} {t(mode === "physical" ? "registerDevice" : "claim")}</button>
        {mode === "virtual" && <p className="mt-3 text-center text-xs leading-5 text-[#46545d]">{t("credentialNotice")}</p>}
      </form>
  </div>;
}
