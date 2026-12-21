import { useCallback, useEffect, useState } from 'react';
import { fetchPublicTournament } from '../api';

export function useTournament() {
  const [tournament, setTournament] = useState(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const data = await fetchPublicTournament();
      setTournament(data);
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        reload();
      }
    };
    const handleFocus = () => reload();
    const handleStorage = (e) => {
      if (e.key === 'pkg_tournament_updated_at') {
        reload();
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('storage', handleStorage);

    let channel;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('pkg_tournament_updates');
      channel.onmessage = () => reload();
    }

    const intervalId = setInterval(reload, 15000);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('storage', handleStorage);
      if (channel) channel.close();
      clearInterval(intervalId);
    };
  }, [reload]);

  return { tournament, loading, reload };
}
