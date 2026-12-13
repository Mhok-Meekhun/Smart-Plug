import {
  AirVent, CookingPot, Fan, LampFloor, Microwave, Monitor, Plug, Refrigerator,
  WashingMachine, type LucideIcon,
} from "lucide-react";

const appliances = [
  { pattern: /\b(tv|television)\b|ทีวี|โทรทัศน์/i, icon: Monitor },
  { pattern: /\bfan\b|พัดลม/i, icon: Fan },
  { pattern: /\b(lamp|light)\b|โคม|ไฟส่อง/i, icon: LampFloor },
  { pattern: /\b(fridge|refrigerator)\b|ตู้เย็น/i, icon: Refrigerator },
  { pattern: /\bkettle\b|กาต้มน้ำ/i, icon: CookingPot },
  { pattern: /washing machine|\bwasher\b|เครื่องซักผ้า/i, icon: WashingMachine },
  { pattern: /air[ -]?conditioner|\b(a\/?c)\b|แอร์|เครื่องปรับอากาศ/i, icon: AirVent },
  { pattern: /microwave|ไมโครเวฟ/i, icon: Microwave },
];

export function ApplianceIcon({ name, size = 52 }: { name: string; size?: number }) {
  const match = appliances.findIndex(({ pattern }) => pattern.test(name));
  const cell = match < 0 ? 8 : match;
  return <span
    className="appliance-render"
    style={{ width: size, height: size, backgroundPosition: `${(cell % 3) * 50}% ${Math.floor(cell / 3) * 50}%` }}
    aria-hidden="true"
  />;
}

export function ApplianceLineIcon({ name, icon, size = 20 }: {
  name: string;
  icon?: LucideIcon | undefined;
  size?: number;
}) {
  const Icon = icon ?? appliances.find(({ pattern }) => pattern.test(name))?.icon ?? Plug;
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true" />;
}
