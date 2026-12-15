import { useEffect, useRef, useState } from 'react';

type SaveFn<T> = (payload: T) => Promise<unknown>;

export function useAutoSave<T = unknown>(payload: T, saveFn: SaveFn<T>, delay = 1000, enabled = true) {
  const timer = useRef<number | null>(null);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const lastPayloadKey = useRef<string | null>(null);
  const payloadKey = JSON.stringify(payload);
  const payloadRef = useRef(payload);
  payloadRef.current = payload;
  const saveFnRef = useRef(saveFn);

  useEffect(() => {
    saveFnRef.current = saveFn;
  }, [saveFn]);

  useEffect(() => {
    if (!enabled || !saveFnRef.current) return;
    if (lastPayloadKey.current !== null && payloadKey === lastPayloadKey.current) return;
    lastPayloadKey.current = payloadKey;

    setStatus('saving');
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      try {
        await saveFnRef.current(payloadRef.current);
        setStatus('saved');
        setLastSavedAt(new Date().toISOString());
      } catch (error) {
        console.error('autosave failed', error);
        setStatus('error');
      }
    }, delay);

    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [delay, enabled, payloadKey]);

  return { status, lastSavedAt };
}
