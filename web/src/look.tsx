import { type ReactNode, createContext, useContext, useEffect, useState } from "react";

export type Look = { size: "large" | "larger" | "largest"; contrast: "standard" | "strong" };

const KEY = "restrelay-look";
const START: Look = { size: "large", contrast: "standard" };

function saved(): Look {
  try {
    return { ...START, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return START;
  }
}

const Context = createContext<[Look, (change: Partial<Look>) => void]>([START, () => undefined]);

/** Only how the site looks is remembered on the device. */
export function LookProvider({ children }: { children: ReactNode }) {
  const [look, setLook] = useState(saved);
  useEffect(() => {
    document.documentElement.dataset.size = look.size;
    document.documentElement.dataset.contrast = look.contrast;
  }, [look]);
  const change = (part: Partial<Look>) => {
    const next = { ...look, ...part };
    setLook(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Storage can be blocked. The choice still applies to this page.
    }
  };
  return <Context value={[look, change]}>{children}</Context>;
}

export const useLook = () => useContext(Context);
