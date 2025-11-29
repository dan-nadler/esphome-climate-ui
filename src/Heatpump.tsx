import { useEffect } from "react";
import { connectEventStream } from "./api";
import { useDeviceStore } from "./store";

export const Heatpump: React.FC<{ deviceURL: string; deviceName: string }> = ({
  deviceURL,
  deviceName,
}) => {
  // Subscribe to the whole store to show full current state
  const storeState = useDeviceStore((s) => s);

  // Connect an SSE stream scoped to this component's deviceURL
  useEffect(() => {
    const dispose = connectEventStream(deviceURL);
    return () => dispose();
  }, [deviceURL]);

  return (
    <div>
      <h2>Heatpump: {deviceName}</h2>
      <pre>{JSON.stringify(storeState, null, 2)}</pre>
    </div>
  );
};
