import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

export interface KronosProviderProps {
  /** Base URL of the Kronos worker (e.g. "https://kronos-worker.example.com") */
  baseUrl: string;
  /**
   * Async function that returns a fresh frontend token string.
   * Called on mount and whenever the current token is about to expire.
   */
  getToken: () => Promise<string>;
  children: React.ReactNode;
}

export interface KronosContextValue {
  baseUrl: string;
  token: string | null;
  isReady: boolean;
  refreshToken: () => Promise<void>;
}

const KronosContext = createContext<KronosContextValue | null>(null);

const REFRESH_BUFFER_MS = 5 * 60 * 1000; // refresh 5 min before expiry

function parseTokenExpiry(token: string): number | null {
  try {
    const withoutPrefix = token.startsWith('kr_ft_') ? token.slice(6) : token;
    const payloadB64 = withoutPrefix.split('.')[0];
    if (!payloadB64) return null;
    const base64 = payloadB64.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = atob(padded);
    const payload = JSON.parse(json) as { exp?: number };
    if (typeof payload.exp === 'number') {
      return payload.exp * 1000; // convert to ms
    }
  } catch {
    // ignore parse errors
  }
  return null;
}

export function KronosProvider({ baseUrl, getToken, children }: KronosProviderProps) {
  const [token, setToken] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const fetchAndSchedule = useCallback(async () => {
    try {
      const newToken = await getTokenRef.current();
      setToken(newToken);
      setIsReady(true);

      // Schedule refresh before expiry
      if (timerRef.current) clearTimeout(timerRef.current);
      const expiryMs = parseTokenExpiry(newToken);
      if (expiryMs) {
        const delayMs = Math.max(expiryMs - Date.now() - REFRESH_BUFFER_MS, 10_000);
        timerRef.current = setTimeout(() => {
          void fetchAndSchedule();
        }, delayMs);
      }
    } catch (err) {
      console.error('[KronosProvider] Failed to fetch token:', err);
      setIsReady(true); // still mark ready so UI can show error state
    }
  }, []);

  useEffect(() => {
    void fetchAndSchedule();
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [fetchAndSchedule]);

  const refreshToken = useCallback(async () => {
    await fetchAndSchedule();
  }, [fetchAndSchedule]);

  const value: KronosContextValue = {
    baseUrl: baseUrl.replace(/\/$/, ''),
    token,
    isReady,
    refreshToken,
  };

  return (
    <KronosContext.Provider value={value}>
      {children}
    </KronosContext.Provider>
  );
}

export function useKronosContext(): KronosContextValue | null {
  return useContext(KronosContext);
}
