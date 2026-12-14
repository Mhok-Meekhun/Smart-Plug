import { afterEach, expect, it, vi } from "vitest";
import { AssistantController } from "./assistant.controller.js";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
const user = { id: "test-user", role: "authenticated" };

it("does not call the provider before a server key is configured", async () => {
  vi.stubEnv("OPENAI_API_KEY", "");
  const provider = vi.fn();
  vi.stubGlobal("fetch", provider);
  const controller = new AssistantController();
  expect(controller.status()).toEqual({ enabled: false });
  await expect(controller.interpret(user, { text: "ช่วยเปิดไฟหน่อย" })).rejects.toThrow();
  expect(provider).not.toHaveBeenCalled();
});

it("only returns a suggested command and limits repeated provider calls", async () => {
  vi.stubEnv("OPENAI_API_KEY", "unit-test-key");
  const provider = vi.fn(async (_url: string, _request: RequestInit) => Response.json({
    status: "completed", output: [{ type: "message", content: [
      { type: "output_text", text: '{"command":"เปิดไฟห้องนอน"}' }
    ] }]
  }));
  vi.stubGlobal("fetch", provider);
  const controller = new AssistantController();
  const devices = [{ name: "ไฟ", room: "ห้องนอน" }];
  const recentDevice = devices[0];
  for (let i = 0; i < 8; i++) {
    expect(await controller.interpret(user, { text: "ช่วยเปิดไฟห้องนอนให้หน่อย", devices, recentDevice, pendingRelayState: false }))
      .toEqual({ command: "เปิดไฟห้องนอน" });
  }
  await expect(controller.interpret(user, { text: "ช่วยเปิดไฟห้องนอนให้หน่อย" })).rejects.toThrow();
  expect(provider).toHaveBeenCalledTimes(8);
  const request = provider.mock.calls[0]![1];
  const payload = JSON.parse(String(request.body));
  expect(payload).toMatchObject({ model: "gpt-6-luna", reasoning: { effort: "none" }, max_output_tokens: 200 });
  expect(JSON.parse(payload.input)).toMatchObject({ devices, recentDevice, pendingRelayState: false });
});

it("uses the AI provider to answer questions with the supplied snapshot and no action tools", async () => {
  vi.stubEnv("OPENAI_API_KEY", "unit-test-key");
  const provider = vi.fn(async (_url: string, _request: RequestInit) => Response.json({
    status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "กำลังใช้ไฟ 40 วัตต์ครับ" }] }]
  }));
  vi.stubGlobal("fetch", provider);
  const controller = new AssistantController();
  const context = JSON.stringify({ devices: [{ name: "Smart Plug", state: { powerW: 40, connectionStatus: "ONLINE" } }] });
  expect(await controller.answer(user, { text: "ใช้ไฟเท่าไร", locale: "th", context, history: [] }))
    .toEqual({ answer: "กำลังใช้ไฟ 40 วัตต์ครับ" });
  const payload = JSON.parse(String(provider.mock.calls[0]![1].body));
  expect(JSON.parse(payload.input).context).toBe(context);
  expect(payload.tools).toBeUndefined();
  expect(payload.store).toBe(false);
});
