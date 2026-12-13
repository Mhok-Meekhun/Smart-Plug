import { expect, it } from "vitest";
import { selectThaiVoice } from "./assistant-output";
import { thaiLabel, thaiSpeechText } from "./thai-speech";

const voice = (name: string, lang = "th-TH", localService = true) => ({
  name, lang, localService
});

it("prefers a known male voice among installed Thai voices", () => {
  const male = voice("Microsoft Niwat");
  expect(selectThaiVoice([voice("Kanya"), male])).toBe(male);
});

it("uses an installed Thai voice when the device has no identified male voice", () => {
  const thai = voice("Kanya", "th_TH");
  expect(selectThaiVoice([voice("Alex", "en-US"), thai])).toBe(thai);
});

it("does not choose remote or non-Thai voices", () => {
  expect(selectThaiVoice([voice("Niwat", "th-TH", false), voice("Alex", "en-US")])).toBeUndefined();
});

it("reads times and power measurements in Thai", () => {
  expect(thaiSpeechText("เวลา 08:30 และ 20:15 ใช้ไฟ 1,012.5 W"))
    .toBe("เวลา แปดโมงครึ่ง และ สองทุ่มสิบห้านาที ใช้ไฟ หนึ่งพันสิบสองจุดห้าวัตต์");
  expect(thaiSpeechText("00:00 12:00 13:00")).toBe("เที่ยงคืน เที่ยงวัน บ่ายโมง");
});

it("translates known labels and spells unfamiliar device names in Thai", () => {
  expect(thaiLabel("Ceiling fan")).toBe("พัดลมเพดาน");
  expect(thaiLabel("Plug X2")).toBe("พี แอล ยู จี เอ็กซ์2");
  expect(thaiSpeechText("เปิด Plug X2")).not.toMatch(/[A-Za-z0-9]/);
});
