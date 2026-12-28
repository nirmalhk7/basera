import { useEffect, useEffectEvent } from 'react';
import type { AreaSelection } from '@/types/research';

const SCOPE_DURATION_MS = 15 * 60 * 1000;

export function useTemporaryScopeExpiry(scope: AreaSelection | null, onExpire: () => void) {
  const expireScope = useEffectEvent(onExpire);
  useEffect(() => {
    if (!scope) return;
    const expiresAt = Date.now() + SCOPE_DURATION_MS;
    const expire = () => {
      if (Date.now() >= expiresAt) expireScope();
    };
    const timer = window.setTimeout(expire, SCOPE_DURATION_MS);
    document.addEventListener('visibilitychange', expire);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', expire);
    };
  }, [scope]);
}
