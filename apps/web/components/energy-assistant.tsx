"use client";

import { ArrowUpRight, AudioLines, LoaderCircle, Plus, Send, X } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link } from "../i18n/navigation";
import { deviceDisplayName, isConnectedDevice } from "../lib/device-display";
import { apiRequest } from "../lib/api-client";
import {
  assistantFallback, canControlDevice, interpretCommand, isClockTime, resolveAssistantChoice, routineConflict, routineDays,
  type AssistantDevice, type AssistantIntent, type CommandDraft, type RoutineDraft,
} from "../lib/assistant-command";
import { voiceDecision, type VoiceConfirmation, type VoiceReply } from "../lib/assistant-conversation";
import { thaiLabel, thaiSpeechText } from "../lib/thai-speech";
import { roomName } from "../lib/rooms";
import { AssistantConversation } from "./assistant-conversation";
import { AssistantSpeech } from "./assistant-speech";
import { AssistantVoice, voiceCommandMaxLength } from "./assistant-voice";

type Home = { id: string; name: string; timezone: string };
type Message = { id: string; speaker: "user" | "assistant"; text: string };
export type AssistantPose = "greeting" | "listening" | "thinking" | "speaking" | "success";
type Clarification = Extract<AssistantIntent, { kind: "clarify" }>;
type Confirmation = { confirmed: boolean; desiredRelayState: boolean };

export function EnergyAssistant({ demo, embedded = false, entryMode, onPoseChange }: {
  demo: boolean;
  embedded?: boolean;
  entryMode?: "text" | "voice" | undefined;
  onPoseChange?: (pose: AssistantPose) => void;
}) {
  const t = useTranslations("Assistant");
  const locale = useLocale();
  const [homes, setHomes] = useState<Home[]>([]);
  const [devices, setDevices] = useState<AssistantDevice[]>([]);
  const [homeId, setHomeId] = useState("");
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [pose, setPose] = useState<AssistantPose>("greeting");
  const [draft, setDraft] = useState<CommandDraft>();
  const [clarification, setClarification] = useState<Clarification>();
  const [liveEnabled, setLiveEnabled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [listening, setListening] = useState(false);
  const [pageVoice, setPageVoice] = useState(false);
  const [routineSaved, setRoutineSaved] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const reply = useRef<VoiceReply | undefined>(undefined);
  const routineId = useRef("");
  const relayKey = useRef("");
  const recentRelay = useRef<{ deviceId: string; expiresAt: number } | undefined>(undefined);
  const planHeading = useRef<HTMLHeadingElement>(null);
  const inputField = useRef<HTMLInputElement>(null);
  const id = useId();
  const messageId = embedded ? id + "-message" : "assistant-message";
  const chatId = embedded ? id + "-chat" : "assistant-chat-title";
  const planId = embedded ? id + "-plan" : "assistant-plan-heading";
  const Surface = embedded ? "div" : "main";
  const handsFree = (demo || liveEnabled) && locale === "th" && (!embedded || Boolean(entryMode));
  const voiceMode = entryMode === "voice" || (!embedded && pageVoice);
  const speechAvailable = locale === "th" && (!embedded || Boolean(entryMode));
  const spokenReply = messages.findLast(message => message.speaker === "assistant")?.text ?? t("outputWelcome");

  useEffect(() => { onPoseChange?.(pose); }, [onPoseChange, pose]);

  const onListening = useCallback((active: boolean) => {
    setListening(active);
    if (active) setPose("listening");
  }, []);

  useEffect(() => {
    if (entryMode === "text" && loadState === "ready") {
      inputField.current?.focus({ preventScroll: true });
    }
  }, [entryMode, loadState]);

  const home = homes.find(item => item.id === homeId);
  const homeDevices = devices.filter(device => device.homeId === homeId);
  const controllable = homeDevices.filter(device => canControlDevice(device, demo));
  const target = draft?.kind === "relay" ? homeDevices.find(device => device.id === draft.deviceId) : undefined;

  useEffect(() => {
    if (embedded && !entryMode) return;
    let active = true;
    setLoadState("loading");
    Promise.all([
      apiRequest<Home[]>("/v1/homes", { cache: "no-store" }),
      apiRequest<AssistantDevice[]>("/v1/devices", { cache: "no-store" }),
      demo ? null : apiRequest<{ enabled: boolean }>("/v1/assistant/status", { cache: "no-store" }).catch(() => null)
    ])
      .then(([homeItems, deviceItems, status]) => {
        if (!active) return;
        setLiveEnabled(status?.enabled === true);
        setHomes(homeItems);
        setDevices(deviceItems.filter((device) => demo || isConnectedDevice(device))
          .map((device) => ({ ...device, name: deviceDisplayName(device) })));
        setHomeId(current => homeItems.some(item => item.id === current) ? current : homeItems[0]?.id ?? "");
        setLoadState("ready");
      })
      .catch(() => { if (active) setLoadState("error"); });
    return () => { active = false; };
  }, [demo, embedded, entryMode, loadAttempt]);

  function tell(text: string, speaker: Message["speaker"] = "assistant", readBack?: CommandDraft) {
    if (speaker === "assistant") reply.current = readBack ? { text, draft: readBack } : { text };
    appendMessage(text, speaker);
  }

  function appendMessage(text: string, speaker: Message["speaker"]) {
    const message = { id: crypto.randomUUID(), text, speaker };
    setMessages(previous => [...previous.slice(-7), message]);
  }

  const displayLabel = (text: string) => locale === "th" ? thaiLabel(text) : text;
  const displayTime = (text: string) => locale === "th" ? thaiSpeechText(text) : text;
  const displayDate = (date: string) => locale === "th"
    ? thaiSpeechText(new Intl.DateTimeFormat("th-TH", { dateStyle: "long", timeZone: "Asia/Bangkok" }).format(new Date(date)))
    : date.split("-").reverse().join("/");

  function labelDevice(device: AssistantDevice) {
    const name = displayLabel(device.name);
    return device.room ? `${name} · ${displayLabel(roomName(device.room, locale))}` : name;
  }

  function preview(next: CommandDraft) {
    routineId.current = next.kind === "routine" ? crypto.randomUUID() : "";
    relayKey.current = next.kind === "relay" ? crypto.randomUUID() : "";
    setDraft(next);
    setPose("thinking");
    setError("");
    setClarification(undefined);
    const deviceLabel = (id: string) => {
      const device = homeDevices.find(item => item.id === id);
      return device ? labelDevice(device).replace(" · ", " ") : "";
    };
    if (next.kind === "routine") {
      const plan = next.steps.map(step =>
        t("conversationStep", { action: t(step.relayState ? "on" : "off"), device: deviceLabel(step.deviceId), time: displayTime(step.time) })
      ).join(", ");
      const days = t(next.weekdays.length === 5 ? "weekdays" : next.weekdays.length === 2 ? "weekend" : "everyDay");
      const when = next.date ? displayDate(next.date) : days;
      tell(t("conversationRoutine", { plan, when }), "assistant", next);
    } else {
      tell(t("conversationRelay", { action: t(next.relayState ? "on" : "off"), device: deviceLabel(next.deviceId) }), "assistant", next);
    }
    requestAnimationFrame(() => {
      planHeading.current?.focus({ preventScroll: true });
      planHeading.current?.scrollIntoView({ block: "nearest" });
    });
  }

  async function send(text: string, fromVoice = false) {
    const phrase = text.trim();
    if (!phrase || !home || running.current || (listening && !fromVoice)) return;
    setInput("");
    setError("");
    tell(phrase, "user");
    const previous = clarification ?? (draft?.kind === "routine" ? draft : undefined);
    let intent: AssistantIntent = interpretCommand(phrase, homeDevices, previous, new Date(), demo);
    const choice = intent.kind === "clarify" ? intent : previous?.kind === "clarify" && intent.kind === "no-device" ? previous : undefined;
    const contextDevices = choice ? homeDevices.filter(device => choice.deviceIds.includes(device.id)) : homeDevices;
    const recent = recentRelay.current;
    const recentDevice = recent && recent.expiresAt > Date.now()
      ? contextDevices.find(device => device.id === recent.deviceId && canControlDevice(device, demo))
      : undefined;
    const recentRoom = recentDevice?.room ? roomName(recentDevice.room, "th") : undefined;
    const recentDeviceLabel = recentDevice && recentDevice.name.length <= 64
      ? { name: recentDevice.name, room: recentRoom && recentRoom.length <= 64 ? recentRoom : undefined }
      : undefined;
    const candidates = liveEnabled ? assistantFallback(phrase, intent, contextDevices, demo) : null;
    if (candidates && phrase.length <= voiceCommandMaxLength) {
      setDraft(undefined);
      running.current = true;
      setSaving(true);
      setPose("thinking");
      const started = performance.now();
      try {
        const { command } = await apiRequest<{ command: string }>("/v1/assistant/interpret", {
          method: "POST",
          body: JSON.stringify({
            text: phrase, devices: candidates, recentDevice: recentDeviceLabel,
            pendingRelayState: previous?.kind === "clarify" ? previous.relayState : undefined,
            previousWakeTime: previous?.kind === "routine" ? previous.wakeTime : undefined,
          })
        });
        const normalized = command
          ? interpretCommand(command, contextDevices, previous, new Date(), demo)
          : { kind: "unsupported" } as const;
        if (intent.kind === "clarify") {
          intent = resolveAssistantChoice(intent, normalized, recentDevice?.id);
        } else if (intent.kind === "relay" || intent.kind === "routine") {
          const sameAction = intent.kind === "routine" ? normalized.kind === "routine"
            : (normalized.kind === "relay" || normalized.kind === "clarify") && normalized.relayState === intent.relayState;
          if (sameAction) intent = normalized;
          else if (previous?.kind !== "clarify") intent = { kind: "unsupported" };
        } else if (intent.kind === "unsupported" || (normalized.kind !== "load" && normalized.kind !== "device-count" && normalized.kind !== "unsupported")) {
          intent = normalized;
        }
      } catch {
        if (intent.kind !== "unsupported") {
          tell(t("interpretUnavailable"));
          setPose("speaking");
          return;
        }
      } finally {
        performance.measure("ruan-assistant-interpret", { start: started });
        running.current = false;
        setSaving(false);
      }
    }
    setClarification(undefined);
    if (!demo && !liveEnabled && intent.kind !== "load" && intent.kind !== "device-count" && intent.kind !== "unsupported") {
      setPose("speaking");
      tell(t("liveReadOnly"));
      return;
    }
    if (!demo && intent.kind === "routine" && (home.timezone !== "Asia/Bangkok" || intent.steps.length !== 1 ||
      !homeDevices.some(device => device.id === intent.steps[0]?.deviceId && canControlDevice(device, false)))) {
      setDraft(undefined);
      setPose("speaking");
      tell(t("liveScheduleUnavailable"));
      return;
    }

    switch (intent.kind) {
      case "device-count":
      case "load":
      case "unsupported": {
        const requestedHome = home.id;
        running.current = true;
        setSaving(true);
        setPose("thinking");
        try {
          const latest = (await apiRequest<AssistantDevice[]>("/v1/devices"))
            .filter((device) => demo || isConnectedDevice(device))
            .map((device) => ({ ...device, name: deviceDisplayName(device) }));
          setDevices(latest);
          const inHome = latest.filter(device => device.homeId === requestedHome);
          const details = await Promise.all(inHome.slice(0, 10).map(device =>
            apiRequest<Record<string, unknown>>(`/v1/devices/${device.id}`, { cache: "no-store" }).catch(() => null)
          ));
          const context = JSON.stringify({ home: home.name, demo, capturedAt: new Date().toISOString(), devices: inHome.slice(0, 10).map((device, index) => ({
            name: device.name, room: device.room?.name ?? null, type: device.type, state: device.state,
            frequencyHz: details[index]?.frequencyHz ?? null, powerFactor: details[index]?.powerFactor ?? null,
            phaseRelation: details[index]?.phaseRelation ?? null, reactiveMagnitudeVar: details[index]?.reactiveMagnitudeVar ?? null,
            sessionEnergyKwh: details[index]?.sessionEnergyKwh ?? null, measurementReceivedAt: details[index]?.measurementReceivedAt ?? null
          })) });
          const history = messages.slice(-6).map(({ speaker, text: content }) => ({ speaker, text: content.slice(0, 1000) }));
          const result = await apiRequest<{ answer: string }>("/v1/assistant/answer", {
            method: "POST", body: JSON.stringify({ text: phrase, locale: locale === "th" ? "th" : "en", context, history })
          });
          tell(result.answer);
        } catch {
          tell(t("requestFailed"));
        } finally {
          setPose("speaking");
          running.current = false;
          setSaving(false);
        }
        break;
      }
      case "relay":
      case "routine":
        preview(intent);
        break;
      case "clarify":
        setDraft(undefined);
        setClarification(intent);
        setPose("listening");
        tell(t("whichDevice"));
        break;
      case "no-device":
      case "bad-time":
        setDraft(undefined);
        setPose("speaking");
        tell(t(intent.kind === "no-device" ? "noDevice" : "badTime"));
        break;
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(input);
  }

  function changeHome(next: string) {
    recentRelay.current = undefined;
    setHomeId(next);
    setDraft(undefined);
    setClarification(undefined);
    setMessages([]);
    setError("");
    setInput("");
    setRoutineSaved(false);
    setPose("greeting");
  }

  function updateRoutine(next: RoutineDraft) {
    setDraft(next);
    setError("");
  }

  async function confirm(fromVoice = false) {
    if ((!demo && !liveEnabled) || !draft || !home || running.current || (listening && !fromVoice)) return;
    if (draft.kind === "routine") {
      if (!draft.steps.length || draft.steps.some(step => !isClockTime(step.time))) {
        setError(t("invalidRoutine"));
        if (fromVoice) tell(t("invalidRoutine"));
        return;
      }
      if (routineConflict(draft.steps)) {
        setError(t("duplicate"));
        if (fromVoice) tell(t("duplicate"));
        return;
      }
    }
    running.current = true;
    setSaving(true);
    setPose("thinking");
    setError("");
    try {
      if (draft.kind === "relay") {
        const current = await apiRequest<AssistantDevice>(`/v1/devices/${draft.deviceId}`);
        if (current.homeId !== home.id || !canControlDevice(current, demo) || current.state?.connectionStatus !== "ONLINE") {
          setError(t("deviceUnavailable"));
          if (fromVoice) tell(t("deviceUnavailable"));
          setPose("speaking");
          return;
        }
        const result = await apiRequest<Confirmation & { commandId?: string }>(`/v1/devices/${draft.deviceId}/commands/relay`, {
          method: "POST",
          ...(demo ? {} : { headers: { "Idempotency-Key": relayKey.current } }),
          body: JSON.stringify({ relayState: draft.relayState }),
        });
        if (result.confirmed || (!demo && result.commandId)) {
          recentRelay.current = { deviceId: current.id, expiresAt: Date.now() + 120_000 };
        }
        const description = { device: displayLabel(deviceDisplayName(current)), action: t(draft.relayState ? "on" : "off") };
        if (result.confirmed && result.desiredRelayState === draft.relayState) {
          tell(t(demo ? "relaySaved" : "liveRelayAck", description));
        } else if (!demo && result.commandId) {
          tell(t("liveRelayQueued", description));
          void reportRelay(current.id, result.commandId, description);
        } else {
          throw new Error("Relay unconfirmed");
        }
      } else if (!demo) {
        const step = draft.steps[0];
        if (!step || draft.steps.length !== 1 || home.timezone !== "Asia/Bangkok" ||
          !homeDevices.some(device => device.id === step.deviceId && canControlDevice(device, false))) throw new Error("Unsupported schedule");
        await apiRequest("/v1/schedules", {
          method: "POST",
          body: JSON.stringify({
            name: t("scheduledAt", { time: step.time }), deviceId: step.deviceId,
            desiredRelayState: step.relayState, timezone: home.timezone,
            ...(draft.date ? { kind: "ONCE", executeAt: `${draft.date}T${step.time}:00+07:00` } :
              { kind: "REPEATING", localTime: step.time, weekdays: draft.weekdays })
          })
        });
        tell(t("routineSaved", { count: 1 }));
        setRoutineSaved(true);
      } else {
        await apiRequest("/v1/schedules/routine", {
          method: "POST",
          body: JSON.stringify({
            id: routineId.current, homeId: home.id, name: t(draft.scheduledRelay ? "scheduledAt" : "wakeAt", { time: draft.wakeTime }),
            weekdays: draft.weekdays, steps: draft.steps, date: draft.date,
          }),
        });
        tell(t("routineSaved", { count: draft.steps.length }));
        setRoutineSaved(true);
      }
      setDraft(undefined);
      setPose("success");
      requestAnimationFrame(() => inputField.current?.focus({ preventScroll: true }));
    } catch (cause) {
      const message = t(cause instanceof Error && cause.message === "Routine schedule conflict" ? "scheduleConflict" : "requestFailed");
      setError(message);
      if (fromVoice) tell(message);
      setPose("speaking");
    } finally {
      running.current = false;
      setSaving(false);
    }
  }

  async function reportRelay(deviceId: string, commandId: string, description: { action: string; device: string }) {
    const deadline = Date.now() + 35_000;
    while (Date.now() < deadline) {
      await new Promise(resolve => window.setTimeout(resolve, 1200));
      const result = await apiRequest<Confirmation & { status: string }>(
        `/v1/devices/${deviceId}/commands/relay/${commandId}`, { signal: AbortSignal.timeout(4000) }
      ).catch(() => null);
      if (result?.confirmed) {
        appendMessage(t("liveRelayAck", description), "assistant");
        return;
      }
      if (result && ["FAILED", "CANCELLED", "TIMED_OUT"].includes(result.status)) break;
    }
    appendMessage(t("liveRelayUnconfirmed", description), "assistant");
  }

  async function voiceTurn(text: string, confirmation: VoiceConfirmation | undefined) {
    reply.current = undefined;
    const decision = voiceDecision(text, draft, confirmation, Date.now());
    if (decision === "command") {
      await send(text, true);
    } else {
      tell(text, "user");
      if (decision === "confirm") {
        await confirm(true);
      } else {
        setDraft(undefined);
        setClarification(undefined);
        setError("");
        setPose("speaking");
        tell(t(decision === "cancel" ? "conversationCancelled" : "conversationRepeat"));
      }
    }
    return reply.current;
  }

  const exampleKeys = demo ? ["loadExample", "relayExample", "routineExample"] as const : ["loadExample", "statusExample"] as const;

  return (
    <Surface className="assistant-page">
      <header className="assistant-header">
        <Image src={`/assistant/${pose}.png`} alt="" width={96} height={96} unoptimized data-pose={pose} />
        <div>
          {!embedded && <h1>{t("title")}</h1>}
          {homes.length > 1 ? (
            <label className="assistant-home">
              {t("home")}
              <select value={homeId} disabled={saving || listening} onChange={event => changeHome(event.target.value)}>
                {homes.map(item => <option key={item.id} value={item.id}>{displayLabel(item.name)}</option>)}
              </select>
            </label>
          ) : home && <p>{home.name}</p>}
        </div>
      </header>

      {loadState !== "ready" || !home ? (
        <div className="assistant-panel assistant-start">
          {loadState === "loading" ? (
            <p role="status"><LoaderCircle className="animate-spin" size={18} aria-hidden="true" />{t("loading")}</p>
          ) : loadState === "error" ? (
            <>
              <p role="alert">{t("loadFailed")}</p>
              <button type="button" onClick={() => setLoadAttempt(attempt => attempt + 1)}>{t("retry")}</button>
            </>
          ) : (
            <>
              {speechAvailable && <AssistantSpeech text={spokenReply} disabled={false} />}
              <p>
                <button type="button" onClick={() => setLoadAttempt(attempt => attempt + 1)}>{t("retry")}</button>
                <Link href="/home/rooms">{t("addHome")} <ArrowUpRight size={15} aria-hidden="true" /></Link>
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="assistant-layout" data-has-draft={Boolean(draft)}>
          <section className="assistant-panel assistant-chat" aria-labelledby={chatId}>
            <div className="assistant-chat-heading">
              <h2 id={chatId}>{t("chat")}</h2>
              <div className="assistant-chat-actions">
                {speechAvailable && (
                  <AssistantSpeech text={spokenReply} disabled={listening || saving} />
                )}
                {!embedded && !handsFree && (
                  <button type="button" aria-pressed={pageVoice} onClick={() => setPageVoice(active => !active)}>
                    <AudioLines size={16} aria-hidden="true" />{t("dockVoice")}
                  </button>
                )}
              </div>
            </div>
            {handsFree && <AssistantConversation disabled={saving} onListening={onListening} onTurn={voiceTurn} />}
            {!handsFree && voiceMode && (
              <AssistantVoice disabled={saving} onListening={onListening}
                onUseKeyboard={() => inputField.current?.focus()} onTranscript={text => {
                setInput(text);
                setPose("speaking");
                requestAnimationFrame(() => inputField.current?.focus());
              }} />
            )}
            <div className="assistant-messages" role="log" aria-label={t("conversation")}>
              {messages.length === 0 ? <p>{t(demo ? "welcome" : "liveWelcome")}</p> : messages.map(message => (
                <p data-speaker={message.speaker} key={message.id}>
                  <span className="sr-only">{t(message.speaker === "user" ? "you" : "assistant")}</span>
                  {message.text}
                </p>
              ))}
            </div>
            {clarification && (
              <ul className="assistant-choices" aria-label={t("choices")}>
                {homeDevices.filter(device => clarification.deviceIds.includes(device.id)).map(device => (
                  <li key={device.id}>
                    <button type="button" onClick={() => preview({ kind: "relay", deviceId: device.id, relayState: clarification.relayState })}>
                      {labelDevice(device)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {routineSaved && <Link className="assistant-schedules-link" href="/schedules">
              {t("viewSchedules")} <ArrowUpRight size={15} aria-hidden="true" />
            </Link>}
            {messages.length === 0 && !voiceMode && (
              <div className="assistant-examples">
                {exampleKeys.map(key => <button key={key} type="button" disabled={saving || listening} onClick={() => void send(t(key))}>{t(key)}</button>)}
              </div>
            )}
            <form className="assistant-composer" onSubmit={submit}>
              <label htmlFor={messageId}>{t("message")}</label>
              <div>
                <input id={messageId} ref={inputField} value={input} autoComplete="off" maxLength={voiceCommandMaxLength}
                  placeholder={t(demo ? "routineExample" : "loadExample")} disabled={saving || listening} onChange={event => {
                    setInput(event.target.value);
                    if (event.target.value.trim()) setPose("listening");
                  }} />
                <button type="submit" className="assistant-primary" disabled={saving || listening || !input.trim()}>
                  <Send size={16} aria-hidden="true" />{t("send")}
                </button>
              </div>
            </form>
          </section>

          {draft && (
            <section className="assistant-panel assistant-plan" aria-labelledby={planId}>
              <h2 id={planId} ref={planHeading} tabIndex={-1}>{t("review")}</h2>
              {draft.kind === "relay" ? (
                <dl className="assistant-relay">
                  <div><dt>{t("device")}</dt><dd>{target && displayLabel(target.name)}</dd></div>
                  {target?.room && <div><dt>{t("room")}</dt><dd>{displayLabel(roomName(target.room, locale))}</dd></div>}
                  <div><dt>{t("action")}</dt><dd>{t(draft.relayState ? "on" : "off")}</dd></div>
                </dl>
              ) : (
                <>
                  <div className="assistant-routine-heading">
                    <h3>{t(draft.scheduledRelay ? "scheduledAt" : "wakeAt", { time: displayTime(draft.wakeTime) })}</h3>
                    {draft.date ? <p>{displayDate(draft.date)}</p> : <label className="assistant-field">
                      {t("repeat")}
                      <select value={draft.weekdays.length === 5 ? "weekdays" : draft.weekdays.length === 2 ? "weekend" : "all"}
                        disabled={saving || listening} onChange={event => {
                          const choice = event.target.value as keyof typeof routineDays;
                          updateRoutine({ ...draft, weekdays: [...routineDays[choice]] });
                        }}>
                        <option value="all">{t("everyDay")}</option>
                        <option value="weekdays">{t("weekdays")}</option>
                        <option value="weekend">{t("weekend")}</option>
                      </select>
                    </label>}
                  </div>
                  {draft.steps.map((step, index) => (
                    <fieldset className="assistant-step" key={index} disabled={saving || listening}>
                      <legend className="sr-only">{t("step", { count: index + 1 })}</legend>
                      <label className="assistant-field assistant-step-device">{t("device")}
                        <select value={step.deviceId} onChange={event => updateRoutine({
                          ...draft, steps: draft.steps.map((item, i) => i === index ? { ...item, deviceId: event.target.value } : item),
                        })}>
                          {controllable.map(device => <option key={device.id} value={device.id}>{labelDevice(device)}</option>)}
                        </select>
                      </label>
                      <label className="assistant-field">{t("action")}
                        <select value={step.relayState ? "on" : "off"} onChange={event => updateRoutine({
                          ...draft, steps: draft.steps.map((item, i) => i === index ? { ...item, relayState: event.target.value === "on" } : item),
                        })}>
                          <option value="on">{t("on")}</option>
                          <option value="off">{t("off")}</option>
                        </select>
                      </label>
                      <label className="assistant-field">{t("time")}
                        <input type="time" required value={step.time} onChange={event => updateRoutine({
                          ...draft, steps: draft.steps.map((item, i) => i === index ? { ...item, time: event.target.value } : item),
                        })} />
                      </label>
                      <button type="button" className="assistant-remove" aria-label={t("removeStep", { count: index + 1 })}
                        onClick={() => updateRoutine({ ...draft, steps: draft.steps.filter((_, i) => index !== i) })}>
                        <X size={17} aria-hidden="true" />
                      </button>
                    </fieldset>
                  ))}
                  <button type="button" className="assistant-add-step" disabled={saving || listening || !controllable.length} onClick={() => {
                    if (!controllable[0]) return;
                    updateRoutine({ ...draft, steps: [...draft.steps, { deviceId: controllable[0].id, time: draft.wakeTime, relayState: true }] });
                  }}><Plus size={16} aria-hidden="true" />{t("addStep")}</button>
                </>
              )}
              {error && <p className="assistant-error" role="alert">{error}</p>}
              <div className="assistant-plan-actions">
                <button type="button" className="assistant-primary" disabled={saving || listening || (draft.kind === "routine" && !draft.steps.length)}
                  onClick={() => void confirm()}>
                  {saving && <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />}
                  {t(demo ? (draft.kind === "routine" ? "saveRoutine" : "confirm") : "liveConfirm")}
                </button>
                <button type="button" disabled={saving} onClick={() => {
                  setDraft(undefined);
                  setError("");
                  setPose("speaking");
                  inputField.current?.focus();
                }}>{t("cancel")}</button>
              </div>
            </section>
          )}
        </div>
      )}
    </Surface>
  );
}
