import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { api } from "./api";
import type { Destination } from "./types";

type Value = {
  destinations: Destination[] | null;
  /** False where no coordinator is set up to read what a shop sends. */
  takesMessages: boolean;
  error: string | null;
  refresh: () => Promise<void>;
};

const Context = createContext<Value | null>(null);

/** The places you can go and the seats confirmed right now. */
export function DestinationsProvider({ children }: { children: ReactNode }) {
  const [destinations, setDestinations] = useState<Destination[] | null>(null);
  const [takesMessages, setTakesMessages] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const latest = await api.destinations();
      setDestinations(latest.destinations);
      setTakesMessages(latest.takes_messages);
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Something went wrong.");
    }
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void refresh();
    }
    return onRecheck(() => void refresh());
  }, [refresh]);

  return <Context value={{ destinations, takesMessages, error, refresh }}>{children}</Context>;
}

export function useDestinations(): Value {
  const value = useContext(Context);
  if (!value) throw new Error("useDestinations needs its provider");
  return value;
}

/** Calls back when the page is looked at again or another tab changes a seat. */
export function onRecheck(recheck: () => void): () => void {
  const ifVisible = () => {
    if (document.visibilityState === "visible") recheck();
  };
  window.addEventListener("focus", ifVisible);
  window.addEventListener("online", ifVisible);
  document.addEventListener("visibilitychange", ifVisible);
  const channel = "BroadcastChannel" in window ? new BroadcastChannel("restrelay") : null;
  channel?.addEventListener("message", recheck);
  return () => {
    window.removeEventListener("focus", ifVisible);
    window.removeEventListener("online", ifVisible);
    document.removeEventListener("visibilitychange", ifVisible);
    channel?.close();
  };
}

export function announceChange() {
  if (!("BroadcastChannel" in window)) return;
  const channel = new BroadcastChannel("restrelay");
  channel.postMessage("changed");
  channel.close();
}
