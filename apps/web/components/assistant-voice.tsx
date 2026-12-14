"use client";

import { Mic, Square } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

export const voiceCommandMaxLength = 160;

export type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

export type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export function AssistantVoice({ disabled, onTranscript, onListening, onUseKeyboard }: {
  disabled: boolean;
  onTranscript: (text: string) => void;
  onListening: (active: boolean) => void;
  onUseKeyboard: () => void;
}) {
  const t = useTranslations("Assistant");
  const locale = useLocale();
  const session = useRef<Recognition | null>(null);
  const startTimer = useRef<number | undefined>(undefined);
  const [status, setStatus] = useState<"idle" | "starting" | "listening" | "processing">("idle");
  const [notice, setNotice] = useState("");

  useEffect(() => () => {
    window.clearTimeout(startTimer.current);
    const active = session.current;
    session.current = null;
    if (active) {
      active.abort();
      onListening(false);
    }
  }, [onListening]);

  function start() {
    if (session.current) return;
    const browser = window as SpeechWindow;
    const Constructor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Constructor) {
      setNotice(t("speechUnavailable"));
      return;
    }

    let recognition: Recognition;
    try {
      recognition = new Constructor();
    } catch {
      setNotice(t("speechFailed"));
      return;
    }

    const finish = () => {
      window.clearTimeout(startTimer.current);
      session.current = null;
      setStatus("idle");
      onListening(false);
    };
    recognition.lang = locale === "th" ? "th-TH" : "en-US";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onstart = () => {
      if (session.current === recognition) {
        window.clearTimeout(startTimer.current);
        setStatus("listening");
      }
    };
    recognition.onresult = event => {
      if (session.current !== recognition) return;
      const text = Array.from(event.results, result => result[0]?.transcript ?? "").join(" ").trim();
      const canReview = text.length > 0 && text.length <= voiceCommandMaxLength;
      setNotice(t(canReview ? "speechReview" : text ? "speechTooLong" : "speechEmpty"));
      finish();
      if (canReview) onTranscript(text);
    };
    recognition.onerror = event => {
      if (session.current !== recognition) return;
      const message = event.error === "not-allowed" || event.error === "service-not-allowed"
        ? "speechPermission" : event.error === "no-speech" ? "speechEmpty" :
          event.error === "network" ? "speechNetwork" : event.error === "audio-capture" ? "speechNoInput" : "speechFailed";
      setNotice(t(message));
      finish();
    };
    recognition.onend = () => {
      if (session.current !== recognition) return;
      setNotice(t("speechEmpty"));
      finish();
    };

    session.current = recognition;
    setNotice("");
    setStatus("starting");
    onListening(true);
    startTimer.current = window.setTimeout(() => {
      if (session.current !== recognition) return;
      finish();
      recognition.abort();
      setNotice(t("speechStartTimeout"));
    }, 30_000);
    try {
      recognition.start();
    } catch {
      setNotice(t("speechFailed"));
      finish();
    }
  }

  function stop() {
    const active = session.current;
    if (!active) return;
    window.clearTimeout(startTimer.current);
    setStatus("processing");
    try {
      active.stop();
    } catch {
      session.current = null;
      active.abort();
      setNotice(t("speechEmpty"));
      setStatus("idle");
      onListening(false);
    }
  }

  const recording = status === "starting" || status === "listening";
  return (
    <div className="assistant-voice">
      <button type="button" className="assistant-primary" disabled={disabled || status === "processing"} onClick={recording ? stop : start}>
        {recording ? <Square size={16} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
        {t(recording ? "speechStop" : "speechStart")}
      </button>
      <p className="assistant-voice-privacy">{t("speechPrivacy")}</p>
      <p role="status">{status === "idle" ? notice :
        t(status === "starting" ? "speechStarting" : status === "listening" ? "speechListening" : "speechProcessing")}</p>
      {status === "idle" && notice && notice !== t("speechReview") && (
        <button type="button" className="mt-2" onClick={onUseKeyboard}>{t("speechUseKeyboard")}</button>
      )}
    </div>
  );
}
