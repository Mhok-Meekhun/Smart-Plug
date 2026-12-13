"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { Link } from "../i18n/navigation";
import { apiRequest } from "../lib/api-client";

type Device = {
  name: string;
  type: string;
  measurementReceivedAt: string | null;
  sessionEnergyKwh?: number | null;
  measurementBootId?: string | null;
  state: { connectionStatus: string } | null;
};
type Reading = { energy: number; receivedAt: string; bootId: string };
type Row = { at: string; elapsed: number; energy: number | null; receivedAt: string | null; bootId: string | null; status: string };

export function EnergyTest({ deviceId }: { deviceId: string }) {
  const th = useLocale() === "th";
  const [duration, setDuration] = useState(15);
  const [device, setDevice] = useState<Device>();
  const [connectionError, setConnectionError] = useState(false);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const latest = useRef<Reading | null>(null);
  const startedAt = useRef(0);
  const runningRef = useRef(false);
  const rowsRef = useRef<Row[]>([]);
  const lastSecond = useRef(-1);
  const requestInFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    try {
      const item = await apiRequest<Device>(`/v1/devices/${deviceId}`, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
      setDevice(item);
      const time = item.measurementReceivedAt;
      const { sessionEnergyKwh: energy, measurementBootId: bootId } = item;
      latest.current = item.type === "TELEMETRY_SMART_PLUG" && item.state?.connectionStatus === "ONLINE" &&
        time && Number.isFinite(Date.parse(time)) && typeof energy === "number" && Number.isFinite(energy) && bootId
        ? { energy, receivedAt: time, bootId } : null;
      setConnectionError(false);
    } catch {
      latest.current = null;
      setConnectionError(true);
    } finally {
      requestInFlight.current = false;
    }
  }, [deviceId]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 5_000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!runningRef.current) return;
      const now = Date.now();
      const seconds = Math.floor((now - startedAt.current) / 1000);
      if (seconds === lastSecond.current) return;
      lastSecond.current = seconds;
      const sample = latest.current;
      const age = sample ? now - Date.parse(sample.receivedAt) : Infinity;
      const valid = sample && age >= -5_000 && age < 20_000;
      const row: Row = {
        at: new Date(now).toISOString(), elapsed: seconds,
        energy: valid ? sample.energy : null,
        receivedAt: sample?.receivedAt ?? null,
        bootId: valid ? sample.bootId : null,
        status: valid ? "OK" : sample ? "STALE" : "UNAVAILABLE",
      };
      rowsRef.current = [...rowsRef.current, row];
      setRows(rowsRef.current);
      setElapsed(seconds);
      if (seconds >= duration * 60) {
        runningRef.current = false;
        setRunning(false);
        setFinished(true);
      }
    }, 250);
    return () => clearInterval(timer);
  }, [duration]);

  const start = () => {
    startedAt.current = Date.now();
    lastSecond.current = -1;
    rowsRef.current = [];
    setRows([]);
    setElapsed(0);
    setFinished(false);
    runningRef.current = true;
    setRunning(true);
    void refresh();
  };
  const stop = () => { runningRef.current = false; setRunning(false); setFinished(true); };
  const exportCsv = () => {
    const header = "browser_timestamp_iso,elapsed_seconds,session_energy_kwh,server_received_timestamp_iso,boot_id,status";
    const data = rowsRef.current.map((row) => [row.at, row.elapsed, row.energy ?? "", row.receivedAt ?? "", row.bootId ?? "", row.status].join(","));
    const url = URL.createObjectURL(new Blob(["\ufeff", [header, ...data].join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `energy-test-${new Date().toISOString().replace(/[:.]/g, "-")}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const first = rows[0];
  const last = rows.at(-1);
  let previousEnergy: number | null = null;
  let previousBootId: string | null = null;
  const meterReset = rows.some((row) => {
    if (row.energy == null) return false;
    const reset = previousBootId != null && (row.bootId !== previousBootId || (previousEnergy != null && row.energy < previousEnergy));
    previousEnergy = row.energy;
    previousBootId = row.bootId;
    return reset;
  });
  const delta = !meterReset && first?.energy != null && last?.energy != null && last.energy >= first.energy ? last.energy - first.energy : null;
  const clock = (iso: string | null | undefined) => iso ? new Intl.DateTimeFormat(th ? "th-TH" : "en-GB", { timeZone: "Asia/Bangkok", dateStyle: "short", timeStyle: "medium" }).format(new Date(iso)) : "—";
  const number = (n: number | null | undefined) => n == null ? "—" : n.toFixed(3);
  const hasSessionReading = device?.measurementBootId != null && device.sessionEnergyKwh != null;

  return <main className="mx-auto max-w-5xl px-5 py-8 md:px-8">
    <Link href={`/devices/${deviceId}`} className="text-sm font-bold text-[#285b70] underline">← {th ? "กลับไปหน้าอุปกรณ์" : "Back to device"}</Link>
    <h1 className="mt-6 text-3xl font-black text-[#24566b]">{th ? "ทดสอบพลังงาน" : "Energy monitoring test"}</h1>
    <p className="mt-2 text-sm text-slate-600">{device?.name ?? "…"} · {th ? "เวลาประเทศไทย" : "Bangkok time"}</p>
    <p className="mt-4 rounded-2xl bg-[#e5f2f6] p-4 text-sm text-[#24566b]">{th ? "หน้าเว็บบันทึกทุกวินาที แต่รับข้อมูลจากระบบทุก 5 วินาที จึงอาจเห็นค่าและเวลารับซ้ำ ค่าวัดจริงอัปเดตตามรอบส่งของอุปกรณ์" : "The page records every second and checks the API every 5 seconds. Repeated values and receipt times are expected."}</p>
    <p className="mt-2 text-sm text-slate-600">{th ? "เปิดหน้านี้และคอมพิวเตอร์ไว้ตลอด หลีกเลี่ยงโหมดพักเครื่อง หากปิดหรือรีเฟรชหน้า ข้อมูลในหน้านี้จะหาย กรุณาดาวน์โหลด CSV ก่อน" : "Keep this page and computer awake. Closing or refreshing clears this session; download CSV first."}</p>
    {device && device.type !== "TELEMETRY_SMART_PLUG" && <p role="alert" className="mt-4 font-bold text-red-700">{th ? "หน้านี้รองรับข้อมูลจาก Smart Plug จริงเท่านั้น" : "This test requires a real telemetry device."}</p>}
    {device?.type === "TELEMETRY_SMART_PLUG" && device.measurementReceivedAt && !hasSessionReading && (
      <p role="status" className="mt-4 text-sm text-amber-800">{th ? "รอค่าพลังงานรายรอบจาก firmware เวอร์ชันใหม่" : "Waiting for a session energy reading from the updated firmware."}</p>
    )}
    {connectionError && <p role="alert" className="mt-4 font-bold text-red-700">{th ? "ไม่สามารถดึงข้อมูลจากระบบได้" : "Unable to retrieve data."}</p>}
    <section className="panel mt-6 p-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-bold">{th ? "ระยะเวลาทดลอง" : "Duration"}<select disabled={running} value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="mt-1 block rounded-xl border border-slate-300 bg-white px-4 py-3"><option value={15}>15 {th ? "นาที" : "minutes"}</option><option value={30}>30 {th ? "นาที" : "minutes"}</option><option value={60}>60 {th ? "นาที" : "minutes"}</option></select></label>
        {!running ? <button disabled={device?.type !== "TELEMETRY_SMART_PLUG" || !hasSessionReading} onClick={start} className="rounded-xl bg-[#285b70] px-5 py-3 font-bold text-white disabled:opacity-40">{th ? "เริ่มทดลองใหม่" : "Start new test"}</button> : <button onClick={stop} className="rounded-xl bg-[#285b70] px-5 py-3 font-bold text-white">{th ? "หยุดทดลอง" : "Stop test"}</button>}
        <button disabled={!rows.length} onClick={exportCsv} className="rounded-xl border border-[#285b70] px-5 py-3 font-bold text-[#285b70] disabled:opacity-40">{th ? "ดาวน์โหลด CSV" : "Download CSV"}</button>
      </div>
      <p className="mt-4 text-sm font-bold" role="status">{running ? (th ? "กำลังบันทึก" : "Recording") : finished ? (th ? "หยุดบันทึกแล้ว" : "Stopped") : (th ? "ยังไม่ได้เริ่ม" : "Not started")} · {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {[[th ? "ค่าเริ่มต้น" : "Initial", number(first?.energy)], [th ? "ค่าล่าสุด" : "Latest", number(last?.energy)], [th ? "พลังงานเพิ่มขึ้น" : "Increase", number(delta)]].map(([label, value]) => <div className="rounded-2xl bg-slate-50 p-4" key={label}><p className="text-sm text-slate-600">{label}</p><p className="mt-1 text-2xl font-bold text-[#285b70]">{value} <span className="text-sm">kWh</span></p></div>)}
      </div>
      {finished && last && last.elapsed < duration * 60 && <p className="mt-3 text-sm text-amber-800">{th ? "หยุดก่อนครบเวลาที่เลือก" : "Stopped before the selected duration."}</p>}
      {meterReset && <p role="alert" className="mt-3 text-sm text-red-700">{th ? "ตัวนับพลังงานเริ่มใหม่ระหว่างทดลอง จึงคำนวณผลต่างของรอบนี้ไม่ได้" : "The energy counter restarted during the test. The increase for this test is unavailable."}</p>}
      <p className="mt-3 text-xs text-slate-600">{th ? "ค่าพลังงานในหน้านี้เริ่มจากศูนย์ทุกครั้งที่ ESP32 บูต ผลต่างของการทดลอง = ค่าล่าสุด − ค่าเริ่มต้น" : "Energy starts at zero each time the ESP32 boots. Test increase = latest − initial."}</p>
    </section>
    <section className="panel mt-5 p-5"><h2 className="font-bold">{th ? "บันทึกล่าสุด" : "Recent records"}</h2><div className="mt-3 max-h-96 overflow-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead><tr><th>{th ? "เวลาเว็บบันทึก" : "Browser time"}</th><th>{th ? "เวลารับจากอุปกรณ์" : "Server receipt time"}</th><th>kWh</th><th>{th ? "สถานะข้อมูล" : "Status"}</th></tr></thead><tbody>{rows.slice(-100).reverse().map((row) => <tr key={row.elapsed} className="border-t border-slate-100"><td className="py-2">{clock(row.at)}</td><td>{clock(row.receivedAt)}</td><td>{number(row.energy)}</td><td>{row.status}</td></tr>)}</tbody></table></div><p className="mt-3 text-xs text-slate-500">{th ? "ตารางแสดง 100 แถวล่าสุด ไฟล์ CSV มีทุกแถวที่บันทึกได้ เวลาบนเว็บอาจคลาดเคลื่อนหรือข้ามวินาทีหากเบราว์เซอร์พักการทำงาน" : "Showing the latest 100 rows; CSV contains all recorded rows. Browser throttling may skip seconds."}</p></section>
  </main>;
}
