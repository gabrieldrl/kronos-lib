import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { KRONOS_DEFAULT_WORKER_URL } from '../defaults';

export interface KronosProviderProps {
  /**
   * Async function that returns a fresh delegated browser token.
   * Called on mount and whenever the current token is about to expire.
   */
  fetchToken: () => Promise<string | { token: string; expiresAt?: string | null }>;
  /** Base URL of the Kronos worker. Defaults to the production worker URL. */
  baseUrl?: string;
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

function normalizeTokenResponse(
  value: string | { token: string; expiresAt?: string | null },
): { token: string; expiresAt: string | null } {
  if (typeof value === 'string') {
    return { token: value, expiresAt: null };
  }
  return {
    token: value.token,
    expiresAt: value.expiresAt ?? null,
  };
}

export function KronosProvider({ baseUrl, fetchToken, children }: KronosProviderProps) {
  const resolvedBaseUrl = (baseUrl ?? KRONOS_DEFAULT_WORKER_URL).replace(/\/$/, '');
  const [token, setToken] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fetchTokenRef = useRef(fetchToken);
  fetchTokenRef.current = fetchToken;

  const fetchAndSchedule = useCallback(async () => {
    try {
      const tokenResult = normalizeTokenResponse(await fetchTokenRef.current());
      setToken(tokenResult.token);
      setIsReady(true);

      // Schedule refresh before expiry
      if (timerRef.current) clearTimeout(timerRef.current);
      const expiryMs =
        tokenResult.expiresAt != null
          ? new Date(tokenResult.expiresAt).getTime()
          : null;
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
    baseUrl: resolvedBaseUrl,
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
