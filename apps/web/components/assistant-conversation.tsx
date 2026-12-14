"use client";

import { Mic, Square } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { voiceConfirmationWindow, type VoiceConfirmation, type VoiceReply } from "../lib/assistant-conversation";
import { createThaiUtterance } from "../lib/assistant-output";
import { voiceCommandMaxLength, type Recognition, type SpeechWindow } from "./assistant-voice";

type Session = {
  recognition?: Recognition;
  utterance?: SpeechSynthesisUtterance;
  timer?: number;
  confirmation?: VoiceConfirmation;
  emptyTurns: number;
};

function release(session: Session) {
  window.clearTimeout(session.timer);
  session.recognition?.abort();
  if (session.utterance) window.speechSynthesis.cancel();
}

export function AssistantConversation({ disabled, onListening, onTurn }: {
  disabled: boolean;
  onListening: (active: boolean) => void;
  onTurn: (text: string, confirmation: VoiceConfirmation | undefined) => Promise<VoiceReply | undefined>;
}) {
  const t = useTranslations("Assistant");
  const session = useRef<Session | null>(null);
  const latestTurn = useRef(onTurn);
  const [phase, setPhase] = useState<"idle" | "starting" | "listening" | "processing" | "replying">("idle");
  const [notice, setNotice] = useState("");

  useEffect(() => { latestTurn.current = onTurn; }, [onTurn]);

  useEffect(() => {
    function closeSession() {
      const current = session.current;
      session.current = null;
      if (current) {
        release(current);
        onListening(false);
      }
    }
    function onVisibility() {
      if (!document.hidden) return;
      closeSession();
      setPhase("idle");
    }
    document.addEventListener("visibilitychange", onVisibility);
    window.speechSynthesis?.getVoices();
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      closeSession();
    };
  }, [onListening]);

  function stop(message = "") {
    const current = session.current;
    session.current = null;
    if (current) release(current);
    onListening(false);
    setPhase("idle");
    setNotice(message);
  }

  function start() {
    const browser = window as SpeechWindow;
    const Capture = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Capture) {
      setNotice(t("speechUnavailable"));
      return;
    }

    const RecognitionConstructor = Capture;
    const current: Session = { emptyTurns: 0 };
    session.current = current;
    setNotice("");
    onListening(true);
    listen();

    function resume() {
      current.timer = window.setTimeout(listen, 250);
    }

    function listen() {
      if (session.current !== current) return;
      setPhase("starting");
      let recognition: Recognition;
      try {
        recognition = new RecognitionConstructor();
      } catch {
        stop(t("speechFailed"));
        return;
      }
      current.recognition = recognition;
      let transcript = "";
      let transcriptReadyAt: number | undefined;
      recognition.lang = "th-TH";
      recognition.continuous = false;
      recognition.interimResults = false;
      const active = () => session.current === current && current.recognition === recognition;
      recognition.onstart = () => {
        if (!active()) return;
        window.clearTimeout(current.timer);
        setPhase("listening");
      };
      recognition.onresult = event => {
        if (!active()) return;
        transcript = Array.from(event.results, result => result[0]?.transcript ?? "").join(" ").trim();
        transcriptReadyAt = performance.now();
      };
      recognition.onerror = ({ error }) => {
        if (!active() || error === "no-speech") return;
        stop(t(error === "not-allowed" || error === "service-not-allowed" ? "speechPermission" :
          error === "network" ? "speechNetwork" : error === "audio-capture" ? "speechNoInput" : "speechFailed"));
      };
      recognition.onend = () => {
        if (!active()) return;
        delete current.recognition;
        if (!transcript) {
          if (++current.emptyTurns >= 3) stop(t("speechEmpty"));
          else resume();
          return;
        }
        if (transcriptReadyAt !== undefined) {
          performance.measure("ruan-assistant-recognition-finish", { start: transcriptReadyAt });
        }
        current.emptyTurns = 0;
        if (transcript.length > voiceCommandMaxLength) {
          delete current.confirmation;
          setNotice(t("speechTooLong"));
          resume();
          return;
        }
        setNotice("");
        setPhase("processing");
        void respond(transcript);
      };
      current.timer = window.setTimeout(() => {
        if (active()) stop(t("speechStartTimeout"));
      }, 30_000);
      try {
        recognition.start();
      } catch {
        stop(t("speechFailed"));
      }
    }

    async function respond(text: string) {
      const confirmation = current.confirmation;
      delete current.confirmation;
      try {
        const reply = await latestTurn.current(text, confirmation);
        if (session.current !== current) return;
        const message = reply && createThaiUtterance(reply.text);
        if (!reply) {
          resume();
          return;
        }
        if (!message) {
          stop(t("outputNoThaiVoice"));
          return;
        }

        current.utterance = message;
        setPhase("replying");
        message.onend = () => {
          if (session.current !== current) return;
          window.clearTimeout(current.timer);
          delete current.utterance;
          if (reply.draft) current.confirmation = { draft: reply.draft, expiresAt: Date.now() + voiceConfirmationWindow };
          resume();
        };
        message.onerror = () => { if (session.current === current) stop(t("outputFailed")); };
        current.timer = window.setTimeout(() => stop(t("outputFailed")), 25_000);
        window.speechSynthesis.speak(message);
      } catch {
        if (session.current === current) stop(t("speechFailed"));
      }
    }
  }

  const active = phase !== "idle";
  const labels = {
    starting: "speechStarting", listening: "speechListening",
    processing: "speechProcessing", replying: "conversationReplying"
  } as const;

  return (
    <div className="assistant-voice">
      <button type="button" className="assistant-primary" disabled={disabled && !active}
        onClick={() => active ? stop() : start()}>
        {active ? <Square size={16} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
        {t(active ? "speechStop" : "conversationStart")}
      </button>
      <p className="assistant-voice-privacy">{t("speechPrivacy")}</p>
      <p role="status">{phase === "idle" ? notice : t(labels[phase])}</p>
    </div>
  );
}
