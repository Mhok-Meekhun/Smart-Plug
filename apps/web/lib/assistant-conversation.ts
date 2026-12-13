import type { CommandDraft } from "./assistant-command";

export const voiceConfirmationWindow = 30_000;
export type VoiceConfirmation = { draft: CommandDraft; expiresAt: number };
export type VoiceReply = { text: string; draft?: CommandDraft };

export function voiceDecision(text: string, draft: CommandDraft | undefined, confirmation: VoiceConfirmation | undefined, now: number) {
  const phrase = text.trim().toLowerCase().replace(/[.!?。！？]+$/, "").trim();
  if (/^(?:(?:ไม่ใช่|ยกเลิก)(?:\s*(?:ครับ|ค่ะ|คะ))?|cancel|no)$/.test(phrase)) return "cancel";
  if (!/^(?:(?:ใช่|ยืนยัน)(?:\s*(?:ครับ|ค่ะ|คะ))?|yes|confirm)$/.test(phrase)) return "command";
  return confirmation && draft === confirmation.draft && now < confirmation.expiresAt ? "confirm" : "stale";
}
