import { ConnectedDashboard } from "../../../../components/connected-dashboard";
import { demoMode } from "../../../../lib/supabase/config";
import "./dashboard.css";

export default function DashboardPage() {
  return <ConnectedDashboard demo={demoMode()} />;
}
