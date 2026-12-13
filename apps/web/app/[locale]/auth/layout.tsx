import { ArrowRight } from "lucide-react";
import { getLocale } from "next-intl/server";
import { AuthShell } from "../../../components/auth-shell";
import { Link } from "../../../i18n/navigation";
import { demoMode } from "../../../lib/supabase/config";

export default async function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  if (!demoMode()) return children;
  const thai = (await getLocale()) === "th";

  return (
    <AuthShell>
      <h1 className="auth-heading text-3xl font-black">{thai ? "ทดลองใช้ RUAN AI" : "Explore RUAN AI"}</h1>
      <p className="mt-3 text-sm leading-6 text-[#46545d]">
        {thai ? "ทดลองด้วยข้อมูลจำลองได้โดยไม่ต้องสมัครบัญชี" : "Try the app with simulated data. No account is needed."}
      </p>
      <Link href="/dashboard" className="auth-submit mt-6">
        {thai ? "เปิดแดชบอร์ดเดโม" : "Open demo dashboard"}
        <ArrowRight size={18} aria-hidden="true" />
      </Link>
    </AuthShell>
  );
}
