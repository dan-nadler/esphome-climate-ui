var requestOptions: RequestInit = {
  method: "GET",
  redirect: "follow",
};

export const getStatus = async (deviceURL: string, deviceName: string, detail: boolean) => {
  try {
    const url = new URL(`climate/${deviceName}`, deviceURL);
    if (detail) {
      url.searchParams.set("detail", "all");
    }
    const response = await fetch(url.toString(), requestOptions);
    const result = await response.json();
    console.log(result);
    return result;
  } catch (error) {
    console.log("error", error);
    throw error;
  }
}

import type { DeviceState } from "./store";
import { useDeviceStore } from "./store";

/**
 * Connect to the SSE `/events` endpoint and keep the Zustand store in sync.
 * Returns a function to close the connection.
 */
export function connectEventStream(
  baseURL: string,
  options?: { EventSourceImpl?: typeof EventSource; onEventSource?: (es: EventSource) => void }
): () => void {
  const eventsURL = new URL("events", baseURL).toString();

  const EventSourceCtor = options?.EventSourceImpl ?? EventSource;

  // reflect connection lifecycle in the store (per-URL)
  useDeviceStore.getState().setConnectionStatus(eventsURL, "connecting");

  const es = new EventSourceCtor(eventsURL);

  // allow tests to access the instance
  options?.onEventSource?.(es as unknown as EventSource);

  es.addEventListener("open", () => {
    useDeviceStore.getState().setConnectionStatus(eventsURL, "open");
  });

  es.addEventListener("error", () => {
    // EventSource will attempt to reconnect automatically
    useDeviceStore.getState().setConnectionStatus(eventsURL, "error");
  });

  // State updates (initial snapshot + incremental updates)
  es.addEventListener("state", (evt: MessageEvent) => {
    try {
      const payload = JSON.parse((evt as any).data) as DeviceState;
      if (payload && payload.id && typeof payload.state !== "undefined") {
        useDeviceStore.getState().upsertDevice(payload);
      }
    } catch (e) {
      console.warn("Failed to parse state event", e);
    }
  });

  // Keep-alive pings – no action needed
  es.addEventListener("ping", () => {});

  // Optional: log stream – forward to console
  es.addEventListener("log", (evt: MessageEvent) => {
    try {
      const data = JSON.parse((evt as any).data);
      console.debug("[SSE log]", data);
    } catch {
      console.debug("[SSE log]", (evt as any).data);
    }
  });

  // Fallback for servers that don't set the event type (default "message")
  es.addEventListener("message", (evt: MessageEvent) => {
    try {
      const payload = JSON.parse((evt as any).data);
      if (payload && payload.id && typeof payload.state !== "undefined") {
        useDeviceStore.getState().upsertDevice(payload as DeviceState);
      }
    } catch {
      // ignore non-JSON generic messages
    }
  });

  return () => {
    es.close();
    useDeviceStore.getState().setConnectionStatus(eventsURL, "closed");
    useDeviceStore.getState().clearConnectionStatus(eventsURL);
  };
}

