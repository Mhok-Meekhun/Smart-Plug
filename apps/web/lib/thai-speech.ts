const labels: Record<string, string> = {
  "smart tv": "โทรทัศน์",
  "ceiling fan": "พัดลมเพดาน",
  "floor lamp": "โคมไฟตั้งพื้น",
  "refrigerator": "ตู้เย็น",
  "electric kettle": "กาต้มน้ำไฟฟ้า",
  "air conditioner": "เครื่องปรับอากาศ",
  "microwave": "เตาไมโครเวฟ",
  "dining lamp": "โคมไฟโต๊ะอาหาร",
  "washing machine": "เครื่องซักผ้า",
  "ruan residence": "บ้านเรือน",
};

const letters = "เอ บี ซี ดี อี เอฟ จี เอช ไอ เจ เค แอล เอ็ม เอ็น โอ พี คิว อาร์ เอส ที ยู วี ดับเบิลยู เอ็กซ์ วาย แซด".split(" ");
const digits = "ศูนย์ หนึ่ง สอง สาม สี่ ห้า หก เจ็ด แปด เก้า".split(" ");
const places = ["", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน"];

export function thaiLabel(text: string) {
  return labels[text.trim().toLowerCase()] ??
    text.replace(/[A-Za-z]+/g, word =>
      Array.from(word.toLowerCase(), letter => letters[letter.charCodeAt(0) - 97]).join(" ")
    );
}

function integerText(value: string): string {
  const normalized = value.replace(/^0+(?=\d)/, "");
  if (normalized === "0") return digits[0]!;
  if (normalized.length > 6) {
    const split = normalized.length - 6;
    const remainder = normalized.slice(split);
    return integerText(normalized.slice(0, split)) + "ล้าน" +
      (/^0+$/.test(remainder) ? "" : integerText(remainder));
  }
  return Array.from(normalized, (digit, index) => {
    const place = normalized.length - index - 1;
    if (digit === "0") return "";
    if (place === 1 && digit === "1") return "สิบ";
    if (place === 1 && digit === "2") return "ยี่สิบ";
    if (place === 0 && digit === "1" && index > 0) return "เอ็ด";
    return digits[Number(digit)]! + places[place]!;
  }).join("");
}

function timeText(hour: number, minute: number) {
  const hours = [
    "เที่ยงคืน", "ตีหนึ่ง", "ตีสอง", "ตีสาม", "ตีสี่", "ตีห้า", "หกโมงเช้า", "เจ็ดโมง",
    "แปดโมง", "เก้าโมง", "สิบโมง", "สิบเอ็ดโมง", "เที่ยงวัน", "บ่ายโมง", "บ่ายสองโมง", "บ่ายสามโมง",
    "สี่โมงเย็น", "ห้าโมงเย็น", "หกโมงเย็น", "หนึ่งทุ่ม", "สองทุ่ม", "สามทุ่ม", "สี่ทุ่ม", "ห้าทุ่ม",
  ];
  return hours[hour]! + (minute === 0 ? "" : minute === 30 ? "ครึ่ง" : integerText(String(minute)) + "นาที");
}

export function thaiSpeechText(text: string) {
  return thaiLabel(text
    .replace(/[๐-๙]/g, digit => String(digit.charCodeAt(0) - 0xe50))
    .replace(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/g, (_, hour, minute) => timeText(Number(hour), Number(minute)))
    .replace(/(-?\d[\d,]*(?:\.\d+)?)\s*(kWh|kW|THB|W|V|A)\b/gi, (_, value, unit: string) =>
      value + ({ kwh: "กิโลวัตต์ชั่วโมง", kw: "กิโลวัตต์", thb: "บาท", w: "วัตต์", v: "โวลต์", a: "แอมแปร์" }[unit.toLowerCase()] ?? ""))
    .replace(/(-?)(\d[\d,]*)(?:\.(\d+))?/g, (_, sign, integer: string, fraction?: string) =>
      (sign ? "ลบ" : "") + integerText(integer.replace(/,/g, "")) +
      (fraction ? "จุด" + Array.from(fraction, digit => digits[Number(digit)]).join("") : "")));
}
