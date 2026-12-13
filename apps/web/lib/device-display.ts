export function isConnectedDevice(device: { type: string }) {
  return device.type !== "SIMULATED_SMART_PLUG";
}

export function deviceDisplayName(device: { name: string; type?: string }) {
  return device.type === "TELEMETRY_SMART_PLUG" && device.name === "Smart Plug ESP32"
    ? "Smart Plug"
    : device.name;
}
