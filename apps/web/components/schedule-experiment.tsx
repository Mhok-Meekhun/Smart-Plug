"use client";

import { useEffect, useState } from "react";
import { useLocale } from "next-intl";

type Row = { scheduledOn: string; observedOn: string; scheduledOff: string; observedOff: string };
const emptyRows = (): Row[] => Array.from({ length: 5 }, () => ({ scheduledOn: "", observedOn: "", scheduledOff: "", observedOff: "" }));
const key = "ruan-schedule-experiment-v1";
const delta = (scheduled: string, actual: string) => {
  if (!scheduled || !actual) return "";
  const inBangkok = (value: string) => Date.parse(`${value.length === 16 ? `${value}:00` : value}+07:00`);
  const difference = (inBangkok(actual) - inBangkok(scheduled)) / 1000;
  return Number.isFinite(difference) ? String(difference) : "";
};

export function ScheduleExperiment() {
  const thai = useLocale() === "th";
  const [rows, setRows] = useState<Row[]>(emptyRows);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? "null");
      if (Array.isArray(value) && value.length === 5 && value.every((row) => row && ["scheduledOn", "observedOn", "scheduledOff", "observedOff"].every((field) => typeof row[field] === "string"))) setRows(value);
    } catch { /* Keep an empty form if stored data is invalid or unavailable. */ }
    setLoaded(true);
  }, []);
  function change(index: number, field: keyof Row, value: string) {
    const next = rows.map((row, i) => i === index ? { ...row, [field]: value } : row);
    setRows(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Export still works. */ }
  }
  function download() {
    const headings = ["Round", "Scheduled ON", "Observed ON", "ON difference (s)", "Scheduled OFF", "Observed OFF", "OFF difference (s)"];
    const lines = rows.map((row, i) => [String(i + 1), row.scheduledOn, row.observedOn, delta(row.scheduledOn, row.observedOn), row.scheduledOff, row.observedOff, delta(row.scheduledOff, row.observedOff)]);
    const csv = [headings, ...lines].map((line) => line.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "schedule-experiment.csv"; link.click(); URL.revokeObjectURL(url);
  }
  const fields: { key: keyof Row; label: string }[] = [
    { key: "scheduledOn", label: thai ? "เวลาเปิดที่ตั้ง" : "Scheduled ON" },
    { key: "observedOn", label: thai ? "เวลาเปิดจริงที่สังเกต" : "Observed ON" },
    { key: "scheduledOff", label: thai ? "เวลาปิดที่ตั้ง" : "Scheduled OFF" },
    { key: "observedOff", label: thai ? "เวลาปิดจริงที่สังเกต" : "Observed OFF" },
  ];
  return <section className="panel p-5 md:p-7">
    <h2 className="text-xl font-black">{thai ? "บันทึกผลการทดลองตั้งเวลา" : "Schedule experiment record"}</h2>
    <p className="mt-2 text-sm leading-6 text-[#5d6b71]">{thai ? "กรอกวันและเวลาจากนาฬิกาที่ตรงกัน รวมวินาที โดยสังเกตการเปิด–ปิดของโหลดจริง ผลต่าง = เวลาที่สังเกต − เวลาที่ตั้ง ข้อมูลบันทึกเฉพาะในเบราว์เซอร์นี้ โปรดดาวน์โหลดเก็บไว้" : "Enter matching dates and times including seconds. Observe the actual load. Difference = observed time − scheduled time. Data stays in this browser; download a copy."}</p>
    <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">{thai ? "รอบ" : "Run"}</th>{fields.slice(0, 2).map((f) => <th className="p-2" key={f.key}>{f.label}</th>)}<th className="p-2">Δ ON (s)</th>{fields.slice(2).map((f) => <th className="p-2" key={f.key}>{f.label}</th>)}<th className="p-2">Δ OFF (s)</th></tr></thead><tbody>{rows.map((row, index) => <tr key={index} className="border-t border-[#d1e1e8]"><td className="p-2">{index + 1}</td>{fields.map((field, position) => <FragmentCell key={field.key} field={field} row={row} index={index} position={position} onChange={change} />)}</tr>)}</tbody></table></div>
    <button type="button" disabled={!loaded} onClick={download} className="mt-4 rounded-2xl bg-[#285b70] px-5 py-3 font-bold text-white disabled:opacity-50">{thai ? "ดาวน์โหลด CSV สำหรับ Excel" : "Download CSV for Excel"}</button>
  </section>;
}
function FragmentCell({ field, row, index, position, onChange }: { field: { key: keyof Row; label: string }; row: Row; index: number; position: number; onChange: (index: number, field: keyof Row, value: string) => void }) {
  return <><td className="p-2"><input aria-label={`${field.label} ${index + 1}`} className="w-48 rounded-lg border border-[#d1e1e8] p-2" type="datetime-local" step="1" value={row[field.key]} onChange={(event) => onChange(index, field.key, event.target.value)} /></td>{position === 1 && <td className="p-2">{delta(row.scheduledOn, row.observedOn) || "—"}</td>}{position === 3 && <td className="p-2">{delta(row.scheduledOff, row.observedOff) || "—"}</td>}</>;
}
