import { create } from "zustand";

export type DeviceState = {
  id: string;
  state: string;
  // The payload can include arbitrary additional fields (e.g. mode, fan_mode, temperatures, etc.)
  [key: string]: any;
};

export type ConnectionStatus = "idle" | "connecting" | "open" | "error" | "closed";

interface DeviceStoreState {
  devices: Record<string, DeviceState>;
  connectionStatusByURL: Record<string, ConnectionStatus>;
  setConnectionStatus: (url: string, s: ConnectionStatus) => void;
  clearConnectionStatus: (url: string) => void;
  upsertDevice: (device: DeviceState) => void;
  resetDevices: () => void;
}

export const useDeviceStore = create<DeviceStoreState>((set) => ({
  devices: {},
  connectionStatusByURL: {},
  setConnectionStatus: (url, s) =>
    set((prev) => ({
      connectionStatusByURL: { ...prev.connectionStatusByURL, [url]: s },
    })),
  clearConnectionStatus: (url) =>
    set((prev) => {
      const next = { ...prev.connectionStatusByURL };
      delete next[url];
      return { connectionStatusByURL: next } as Partial<DeviceStoreState> as DeviceStoreState;
    }),
  upsertDevice: (device) =>
    set((prev) => ({
      devices: {
        ...prev.devices,
        [device.id]: {
          ...(prev.devices[device.id] || {}),
          ...device,
        },
      },
    })),
  resetDevices: () => set({ devices: {} }),
}));
