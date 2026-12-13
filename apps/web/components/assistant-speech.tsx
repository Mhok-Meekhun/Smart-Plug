"use client";

import { Square, Volume2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { createThaiUtterance } from "../lib/assistant-output";

type Notice = "outputFailed" | "outputNoThaiVoice" | "outputUnsupported";

export function AssistantSpeech({ text, disabled }: { text: string; disabled: boolean }) {
  const t = useTranslations("Assistant");
  const active = useRef<SpeechSynthesisUtterance | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState<Notice>();

  const cancel = useCallback(() => {
    if (!active.current) return;
    active.current = null;
    window.speechSynthesis.cancel();
  }, []);

  useEffect(() => {
    window.speechSynthesis?.getVoices();
  }, []);

  useEffect(() => {
    setSpeaking(false);
    setNotice(undefined);
    return cancel;
  }, [cancel, disabled, text]);

  function play() {
    const synthesis = window.speechSynthesis;
    setNotice(undefined);

    if (active.current) {
      cancel();
      setSpeaking(false);
      return;
    }
    if (!synthesis || typeof SpeechSynthesisUtterance !== "function") {
      setNotice("outputUnsupported");
      return;
    }
    const utterance = createThaiUtterance(text);
    if (!utterance) {
      setNotice("outputNoThaiVoice");
      return;
    }
    const finish = (failure?: Notice) => {
      if (active.current !== utterance) return;
      active.current = null;
      setNotice(failure);
      setSpeaking(false);
    };
    utterance.onend = () => finish();
    utterance.onerror = () => finish("outputFailed");
    active.current = utterance;
    setSpeaking(true);
    try {
      synthesis.speak(utterance);
    } catch {
      finish("outputFailed");
    }
  }

  const Icon = speaking ? Square : Volume2;
  return (
    <>
      <button type="button" disabled={disabled} onClick={play} title={t("outputPrivacy")}>
        <Icon size={16} aria-hidden="true" />
        {t(speaking ? "outputStop" : "outputPlay")}
      </button>
      {notice && <span className="assistant-output-notice" role="status">{t(notice)}</span>}
    </>
  );
}
