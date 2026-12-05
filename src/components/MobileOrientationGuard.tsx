import { useCallback, useEffect, useState } from 'react';
import { RotateCw, Smartphone } from 'lucide-react';

interface OrientationState {
  isMobileDevice: boolean;
  isPortrait: boolean;
  canAttemptLock: boolean;
}

function detectOrientationState(): OrientationState {
  if (typeof window === 'undefined') {
    return { isMobileDevice: false, isPortrait: false, canAttemptLock: false };
  }

  const hasCoarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const hasTouchPoints =
    'ontouchstart' in window ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
  const isMobileUA =
    typeof navigator !== 'undefined' &&
    /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile/i.test(navigator.userAgent);

  const width = window.innerWidth;
  const height = window.innerHeight;
  const shortSide = Math.min(width, height);

  // Never trigger on desktop browsers with mouse pointers; trigger on phones/touch mobile viewports
  const isMobileDevice = (isMobileUA || (hasCoarsePointer && hasTouchPoints)) && shortSide <= 900;
  const isPortrait = height > width;

  const orientationApi = window.screen?.orientation as
    | (ScreenOrientation & { lock?: (orientation: string) => Promise<void> })
    | undefined;
  const canAttemptLock = typeof orientationApi?.lock === 'function';

  return { isMobileDevice, isPortrait, canAttemptLock };
}

/**
 * Mobile landscape orientation guard:
 * - Detects mobile portrait orientation without interfering with desktop browsers.
 * - Offers a best-effort Screen Orientation API landscape lock where supported.
 * - Falls back cleanly to a clear rotate-your-device prompt when locking is unsupported
 *   or rejected by the browser (e.g., iOS Safari or non-fullscreen mobile tabs).
 */
export function MobileOrientationGuard() {
  const [state, setState] = useState<OrientationState>(() => detectOrientationState());
  const [lockMessage, setLockMessage] = useState<string | null>(null);
  const [locking, setLocking] = useState(false);

  const refresh = useCallback(() => {
    const next = detectOrientationState();
    setState(next);
    if (!next.isPortrait) {
      setLockMessage(null);
    }
  }, []);

  useEffect(() => {
    refresh();
    const timers: number[] = [];
    const scheduleRefresh = () => {
      refresh();
      timers.push(window.setTimeout(refresh, 120));
      timers.push(window.setTimeout(refresh, 320));
    };

    window.addEventListener('resize', scheduleRefresh);
    window.addEventListener('orientationchange', scheduleRefresh);
    window.visualViewport?.addEventListener('resize', scheduleRefresh);
    window.screen?.orientation?.addEventListener?.('change', scheduleRefresh);

    return () => {
      for (const id of timers) window.clearTimeout(id);
      window.removeEventListener('resize', scheduleRefresh);
      window.removeEventListener('orientationchange', scheduleRefresh);
      window.visualViewport?.removeEventListener('resize', scheduleRefresh);
      window.screen?.orientation?.removeEventListener?.('change', scheduleRefresh);
    };
  }, [refresh]);

  const handleRequestLandscape = async () => {
    if (locking) return;
    setLocking(true);
    setLockMessage(null);

    try {
      const docEl = document.documentElement as HTMLElement & {
        requestFullscreen?: () => Promise<void>;
      };
      // Many Android browsers require fullscreen before Screen Orientation lock is permitted
      if (!document.fullscreenElement && typeof docEl.requestFullscreen === 'function') {
        try {
          await docEl.requestFullscreen();
        } catch {
          // Proceed to try orientation lock anyway
        }
      }

      const orientationApi = window.screen?.orientation as
        | (ScreenOrientation & { lock?: (orientation: string) => Promise<void> })
        | undefined;

      if (typeof orientationApi?.lock === 'function') {
        await orientationApi.lock('landscape');
        refresh();
        return;
      }

      setLockMessage(
        'Automatic rotation is not supported by this browser. Please rotate your device sideways manually.',
      );
    } catch {
      setLockMessage(
        'Your browser does not allow automatic landscape lock here. Please turn your device sideways (and check that system rotation lock is off).',
      );
    } finally {
      setLocking(false);
    }
  };

  if (!state.isMobileDevice || !state.isPortrait) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rotate device to landscape"
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#121024]/96 text-[#fbf7ef]"
    >
      <div className="w-full max-w-xs rounded-3xl bg-[#191532] border border-amber-200/25 p-6 text-center shadow-2xl space-y-4">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-400/15 border border-amber-300/30 flex items-center justify-center text-amber-300">
          <div className="relative flex items-center justify-center">
            <Smartphone className="w-7 h-7 -rotate-90" />
            <RotateCw className="w-3.5 h-3.5 absolute -top-1.5 -right-2 text-amber-200" />
          </div>
        </div>

        <div className="space-y-1.5">
          <h2 className="font-display text-lg font-bold tracking-tight text-[#fbf7ef]">
            Rotate to Landscape
          </h2>
          <p className="text-xs leading-relaxed text-slate-300">
            Our Little World is designed for horizontal landscape play on mobile so movement,
            camera, and action controls stay comfortable and unobstructed.
          </p>
        </div>

        {state.canAttemptLock && (
          <button
            type="button"
            disabled={locking}
            onClick={() => void handleRequestLandscape()}
            className="w-full py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-[#19142c] font-display font-bold text-xs transition-colors cursor-pointer"
          >
            {locking ? 'Switching...' : 'Try Landscape Mode'}
          </button>
        )}

        <p className="text-[11px] leading-relaxed text-slate-400">
          {lockMessage ??
            'Turn your phone sideways to continue. Make sure your device rotation lock is turned off.'}
        </p>
      </div>
    </div>
  );
}
