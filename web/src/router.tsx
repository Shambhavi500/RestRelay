import {
  type AnchorHTMLAttributes,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

type Route = {
  path: string;
  query: URLSearchParams;
  go: (to: string, options?: { replace?: boolean }) => void;
};

const Context = createContext<Route | null>(null);

export function Router({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState(() => location.pathname + location.search);
  useEffect(() => {
    const back = () => setAddress(location.pathname + location.search);
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const go = useCallback((to: string, options?: { replace?: boolean }) => {
    history[options?.replace ? "replaceState" : "pushState"](null, "", to);
    setAddress(to);
    if (!options?.replace) window.scrollTo(0, 0);
  }, []);
  const route = useMemo(() => {
    const [path = "/", query] = address.split("?");
    return { path: path.replace(/(.)\/$/, "$1"), query: new URLSearchParams(query), go };
  }, [address, go]);
  return <Context value={route}>{children}</Context>;
}

export function useRoute(): Route {
  const route = useContext(Context);
  if (!route) throw new Error("useRoute needs a Router");
  return route;
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { to: string };

/** A real link, so new tabs, middle clicks and the Back button all work. */
export function Link({ to, onClick, ...rest }: LinkProps) {
  const { go } = useRoute();
  return (
    <a
      {...rest}
      href={to}
      onClick={(event) => {
        onClick?.(event);
        const plain = !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
        if (event.defaultPrevented || event.button !== 0 || !plain) return;
        event.preventDefault();
        go(to);
      }}
    />
  );
}

export function Redirect({ to }: { to: string }) {
  const { go } = useRoute();
  useEffect(() => go(to, { replace: true }), [go, to]);
  return null;
}
