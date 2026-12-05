import { EnergyTest } from "../../../../../../components/energy-test";

export default async function EnergyTestPage({ params }: { params: Promise<{ deviceId: string }> }) {
  const { deviceId } = await params;
  return <EnergyTest deviceId={deviceId} />;
}
