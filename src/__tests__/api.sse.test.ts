import { describe, it, beforeEach, expect } from "vitest";
import { connectEventStream } from "../api";
import { useDeviceStore } from "../store";

class MockEventSource {
  url: string;
  listeners: Record<string, Function[]> = {};
  readyState = 0;
  constructor(url: string) {
    this.url = url;
  }
  addEventListener(type: string, cb: any) {
    this.listeners[type] = this.listeners[type] || [];
    this.listeners[type].push(cb);
  }
  close() {
    this.readyState = 2;
  }
  emit(type: string, data?: any) {
    (this.listeners[type] || []).forEach((fn) => fn({ data }));
  }
}

const nextTick = () => new Promise((r) => setTimeout(r));

describe("connectEventStream", () => {
  beforeEach(() => {
    useDeviceStore.setState({ devices: {}, connectionStatusByURL: {} });
  });

  it("updates store on lifecycle and state events", async () => {
    const baseURL = "http://device-1.local/";
    let instance: MockEventSource | undefined;
    const dispose = connectEventStream(baseURL, {
      EventSourceImpl: MockEventSource as any,
      onEventSource: (es) => {
        instance = es as unknown as MockEventSource;
      },
    });

    const eventsURL = new URL("events", baseURL).toString();

    // simulate open event
    instance!.emit("open");

    // simulate state events from the sample log
    instance!.emit(
      "state",
      JSON.stringify({ id: "sensor-thermostat_temperature", value: 18.5, state: "18.5 °C" })
    );

    instance!.emit(
      "state",
      JSON.stringify({
        id: "climate-basement_heatpump",
        mode: "HEAT",
        max_temp: "31.0",
        min_temp: "16.0",
        step: 0.5,
        action: "HEATING",
        state: "HEATING",
        fan_mode: "MEDIUM",
        current_temperature: "18.5",
        target_temperature: "19.0",
      })
    );

    await nextTick();

    const { devices, connectionStatusByURL } = useDeviceStore.getState();
    expect(connectionStatusByURL[eventsURL]).toBe("open");
    expect(devices["sensor-thermostat_temperature"].state).toBe("18.5 °C");
    expect(devices["climate-basement_heatpump"].state).toBe("HEATING");

    dispose();
    await nextTick();
    expect(useDeviceStore.getState().connectionStatusByURL[eventsURL]).toBeUndefined();
  });

  it("ignores non-JSON message payloads", async () => {
    const baseURL = "http://device-2.local/";
    let instance: MockEventSource | undefined;
    const dispose = connectEventStream(baseURL, {
      EventSourceImpl: MockEventSource as any,
      onEventSource: (es) => {
        instance = es as unknown as MockEventSource;
      },
    });

    instance!.emit("message", "not-json");
    await nextTick();

    // no devices should be added due to invalid payload
    const { devices } = useDeviceStore.getState();
    expect(Object.keys(devices).length).toBe(0);

    dispose();
  });

  it("supports multiple concurrent streams and updates independently", async () => {
    const base1 = "http://hp1.local/";
    const base2 = "http://hp2.local/";

    let es1: MockEventSource | undefined;
    let es2: MockEventSource | undefined;

    const dispose1 = connectEventStream(base1, {
      EventSourceImpl: MockEventSource as any,
      onEventSource: (es) => (es1 = es as unknown as MockEventSource),
    });
    const dispose2 = connectEventStream(base2, {
      EventSourceImpl: MockEventSource as any,
      onEventSource: (es) => (es2 = es as unknown as MockEventSource),
    });

    const url1 = new URL("events", base1).toString();
    const url2 = new URL("events", base2).toString();

    es1!.emit("open");
    es2!.emit("open");

    es1!.emit("state", JSON.stringify({ id: "sensor-1", state: "1" }));
    es2!.emit("state", JSON.stringify({ id: "sensor-2", state: "2" }));

    await nextTick();

    const { devices, connectionStatusByURL } = useDeviceStore.getState();
    expect(connectionStatusByURL[url1]).toBe("open");
    expect(connectionStatusByURL[url2]).toBe("open");
    expect(devices["sensor-1"].state).toBe("1");
    expect(devices["sensor-2"].state).toBe("2");

    dispose1();
    dispose2();

    await nextTick();
    const statuses = useDeviceStore.getState().connectionStatusByURL;
    expect(statuses[url1]).toBeUndefined();
    expect(statuses[url2]).toBeUndefined();
  });

  it("ignores state events missing id or state", async () => {
    const baseURL = "http://device-3.local/";
    let es: MockEventSource | undefined;
    connectEventStream(baseURL, {
      EventSourceImpl: MockEventSource as any,
      onEventSource: (inst) => (es = inst as unknown as MockEventSource),
    });

    es!.emit("open");

    // missing id
    es!.emit("state", JSON.stringify({ state: "ON" }));
    // missing state
    es!.emit("state", JSON.stringify({ id: "sensor-missing-state" }));

    await nextTick();

    expect(useDeviceStore.getState().devices["sensor-missing-state"]).toBeUndefined();
  });

  it("handles fallback 'message' event with valid JSON state", async () => {
    const baseURL = "http://device-4.local/";
    let es: MockEventSource | undefined;
    connectEventStream(baseURL, {
      EventSourceImpl: MockEventSource as any,
      onEventSource: (inst) => (es = inst as unknown as MockEventSource),
    });

    es!.emit("message", JSON.stringify({ id: "sensor-fallback", state: "OK" }));
    await nextTick();

    expect(useDeviceStore.getState().devices["sensor-fallback"].state).toBe("OK");
  });

  it("updates connection status to error on error event", async () => {
    const baseURL = "http://device-5.local/";
    let es: MockEventSource | undefined;
    connectEventStream(baseURL, {
      EventSourceImpl: MockEventSource as any,
      onEventSource: (inst) => (es = inst as unknown as MockEventSource),
    });

    const url = new URL("events", baseURL).toString();

    es!.emit("error");
    await nextTick();
    expect(useDeviceStore.getState().connectionStatusByURL[url]).toBe("error");

    es!.emit("open");
    await nextTick();
    expect(useDeviceStore.getState().connectionStatusByURL[url]).toBe("open");
  });

  it("upserts device fields, preserving previous fields when omitted", async () => {
    const baseURL = "http://device-6.local/";
    let es: MockEventSource | undefined;
    connectEventStream(baseURL, {
      EventSourceImpl: MockEventSource as any,
      onEventSource: (inst) => (es = inst as unknown as MockEventSource),
    });

    es!.emit(
      "state",
      JSON.stringify({ id: "climate-x", mode: "HEAT", target_temperature: "19.0", state: "HEATING" })
    );
    await nextTick();

    es!.emit("state", JSON.stringify({ id: "climate-x", state: "IDLE" }));
    await nextTick();

    const dev = useDeviceStore.getState().devices["climate-x"];
    expect(dev.state).toBe("IDLE");
    expect(dev.mode).toBe("HEAT");
    expect(dev.target_temperature).toBe("19.0");
  });

  it("ignores ping and log events for device state", async () => {
    const baseURL = "http://device-7.local/";
    let es: MockEventSource | undefined;
    connectEventStream(baseURL, {
      EventSourceImpl: MockEventSource as any,
      onEventSource: (inst) => (es = inst as unknown as MockEventSource),
    });

    es!.emit("ping", JSON.stringify({ hello: "world" }));
    es!.emit("log", JSON.stringify({ level: "info", msg: "ok" }));
    await nextTick();

    expect(Object.keys(useDeviceStore.getState().devices)).toHaveLength(0);
  });
});
