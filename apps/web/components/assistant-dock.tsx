"use client";

import { AudioLines, PenLine, X } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "../i18n/navigation";
import { EnergyAssistant, type AssistantPose } from "./energy-assistant";

type Mode = "text" | "voice";

export function AssistantDock({ demo }: { demo: boolean }) {
  const t = useTranslations("Assistant");
  const pathname = usePathname();
  const [opened, setOpened] = useState(false);
  const [pose, setPose] = useState<AssistantPose>("greeting");
  const [mode, setMode] = useState<Mode>();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    dialog.current?.close();
  }, [pathname]);

  function open(next: Mode, button: HTMLButtonElement) {
    if (!dialog.current || dialog.current.open) return;
    trigger.current = button;
    setOpened(true);
    setMode(next);
    dialog.current.showModal();
  }

  function close() {
    setMode(undefined);
    dialog.current?.close();
  }

  return (
    <>
      {pathname !== "/assistant" && <div className="assistant-dock">
        <button type="button" className="assistant-dock-mascot" aria-haspopup="dialog" aria-controls="assistant-dock-dialog"
          aria-label={t("dockOpen")} onClick={event => open("text", event.currentTarget)}>
          <Image src={`/assistant/${pose}.png`} width={58} height={58} alt="" unoptimized />
        </button>
        <div className="assistant-dock-buttons">
          <button type="button" aria-haspopup="dialog" aria-controls="assistant-dock-dialog"
            aria-label={t("dockText")} title={t("dockText")} onClick={event => open("text", event.currentTarget)}>
            <PenLine size={20} aria-hidden="true" />
          </button>
          <button type="button" aria-haspopup="dialog" aria-controls="assistant-dock-dialog"
            aria-label={t("dockVoice")} title={t("dockVoice")} onClick={event => open("voice", event.currentTarget)}>
            <AudioLines size={20} aria-hidden="true" />
          </button>
        </div>
      </div>}
      <dialog id="assistant-dock-dialog" className="assistant-dock-dialog" ref={dialog} aria-labelledby="assistant-dock-title"
        onCancel={event => {
          event.preventDefault();
          close();
        }}
        onClose={() => {
          if (dialog.current?.open) return;
          setMode(undefined);
          trigger.current?.focus({ preventScroll: true });
        }}>
        <div className="assistant-dock-header">
          <h2 id="assistant-dock-title">{t("title")}</h2>
          <button type="button" aria-label={t("dockClose")} onClick={close}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {opened && <EnergyAssistant demo={demo} embedded entryMode={mode} onPoseChange={setPose} />}
      </dialog>
    </>
  );
}
