import { useEffect, useMemo, useRef, useState } from 'react';

export type AspectMode = 'orig' | 'zoom' | 'estica';

interface YouTubeStageProps {
  videoId: string | null;
  startSeconds: number;
  volume: number; // 0..100
  muted: boolean;
  crtEnabled: boolean;
  captionsEnabled?: boolean;
  aspectMode: AspectMode;
  knownRatio?: number;
  powered: boolean;
  onVideoStarted?: () => void;
  onVideoEnded?: () => void;
  onVideoError?: (code: number) => void;
  onTimeUpdate?: (seconds: number) => void;
}

export function YouTubeStage({
  videoId,
  startSeconds,
  volume,
  muted,
  crtEnabled,
  captionsEnabled = false,
  aspectMode,
  knownRatio,
  powered,
  onVideoStarted,
  onVideoEnded,
  onVideoError,
  onTimeUpdate,
}: YouTubeStageProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const staticCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const startedRef = useRef(false);
  const [tuningStatic, setTuningStatic] = useState(true);

  const embedUrl = useMemo(() => {
    if (!videoId || !powered) return '';
    const origin =
      typeof window !== 'undefined' && window.location.origin.startsWith('http')
        ? window.location.origin
        : 'https://tv90.com.br';

    const params = new URLSearchParams({
      autoplay: '1',
      start: String(Math.max(0, Math.floor(startSeconds))),
      controls: '0',
      rel: '0',
      modestbranding: '1',
      playsinline: '1',
      iv_load_policy: '3',
      cc_load_policy: captionsEnabled ? '1' : '0',
      cc_lang_pref: captionsEnabled ? 'pt' : 'zz',
      hl: 'pt-BR',
      fs: '0',
      disablekb: '1',
      enablejsapi: '1',
      origin,
    });
    if (muted || volume === 0) {
      params.set('mute', '1');
    }
    return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
  }, [videoId, startSeconds, powered, captionsEnabled]);

  const sendCommand = (func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  };

  const syncCaptions = (enable: boolean) => {
    if (enable) {
      sendCommand('loadModule', ['captions']);
      sendCommand('setOption', ['captions', 'track', { languageCode: 'pt' }]);
      return;
    }
    sendCommand('unloadModule', ['captions']);
    sendCommand('unloadModule', ['cc']);
    sendCommand('setOption', ['captions', 'track', {}]);
  };

  useEffect(() => {
    startedRef.current = false;
    if (videoId && powered) {
      setTuningStatic(true);
      // Fallback caso o evento onStateChange demore a chegar
      const fallbackReveal = window.setTimeout(() => {
        setTuningStatic(false);
      }, 2800);
      return () => window.clearTimeout(fallbackReveal);
    }
    setTuningStatic(false);
    return undefined;
  }, [videoId, embedUrl, powered]);

  useEffect(() => {
    if (!tuningStatic || !powered) return;
    const canvas = staticCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const drawNoise = () => {
      const w = canvas.width;
      const h = canvas.height;
      const img = ctx.createImageData(w, h);
      const data = img.data;
      for (let i = 0; i < data.length; i += 4) {
        const v = (Math.random() * 255) | 0;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      rafId = requestAnimationFrame(drawNoise);
    };
    rafId = requestAnimationFrame(drawNoise);
    return () => cancelAnimationFrame(rafId);
  }, [tuningStatic, powered]);

  useEffect(() => {
    if (!powered || !videoId) return;
    const onMsg = (ev: MessageEvent) => {
      if (!ev.origin.includes('youtube')) return;
      if (ev.source !== iframeRef.current?.contentWindow) return;
      if (typeof ev.data !== 'string') return;
      try {
        const data = JSON.parse(ev.data) as {
          event?: string;
          info?: number | { playerState?: number; errorCode?: number; currentTime?: number };
        };
        if (typeof data.info === 'object' && typeof data.info?.currentTime === 'number') {
          onTimeUpdate?.(data.info.currentTime);
        }
        const ps =
          data.event === 'onStateChange' && typeof data.info === 'number'
            ? data.info
            : typeof data.info === 'object'
              ? data.info?.playerState
              : undefined;

        if (data.event === 'onReady' || data.event === 'onApiChange') {
          syncCaptions(captionsEnabled);
        }

        if (ps === 1) {
          syncCaptions(captionsEnabled);
          window.setTimeout(() => setTuningStatic(false), 350);
          if (!startedRef.current) {
            startedRef.current = true;
            onVideoStarted?.();
          }
        } else if (ps === 3) {
          syncCaptions(captionsEnabled);
        } else if (ps === 0) {
          setTuningStatic(true);
          onVideoEnded?.();
        }

        if (data.event === 'onError' && typeof data.info === 'number') {
          setTuningStatic(true);
          onVideoError?.(data.info);
        } else if (typeof data.info === 'object' && typeof data.info?.errorCode === 'number') {
          setTuningStatic(true);
          onVideoError?.(data.info.errorCode);
        }
      } catch {
        // Ignora mensagens não JSON
      }
    };

    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [powered, videoId, captionsEnabled, onVideoStarted, onVideoEnded, onVideoError, onTimeUpdate]);

  useEffect(() => {
    if (!powered || !videoId) return;
    syncCaptions(captionsEnabled);
  }, [captionsEnabled, powered, videoId]);

  useEffect(() => {
    if (!powered || !videoId) return;
    if (muted || volume === 0) {
      sendCommand('mute');
    } else {
      sendCommand('unMute');
      sendCommand('setVolume', [volume]);
    }
  }, [volume, muted, powered, videoId]);

  const ratio = knownRatio && knownRatio > 0 ? knownRatio : 4 / 3;
  const stageClass =
    aspectMode === 'zoom'
      ? 'yt-frame aspect-zoom'
      : aspectMode === 'estica'
        ? 'yt-frame aspect-stretch'
        : 'yt-frame aspect-orig';

  return (
    <div className="tv-stage">
      {!powered ? (
        <div className="tv-off-screen">
          <div className="tv-off-dot" />
          <p className="vcr-font">TV DESLIGADA — PRESSIONE POWER OU ENTER</p>
        </div>
      ) : embedUrl ? (
        <div
          className="yt-aspect-box"
          style={aspectMode === 'orig' ? { aspectRatio: String(ratio) } : undefined}
        >
          <iframe
            ref={iframeRef}
            key={embedUrl}
            className={`${stageClass}${tuningStatic ? ' is-tuning' : ''}`}
            src={embedUrl}
            title="Sinal de TV"
            allow="autoplay; encrypted-media; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => {
              const win = iframeRef.current?.contentWindow;
              if (!win) return;
              [0, 150, 350, 900, 1800].forEach((delay) => {
                window.setTimeout(() => {
                  win.postMessage(
                    JSON.stringify({ event: 'listening', id: 'tv90-native', channel: 'widget' }),
                    '*',
                  );
                  syncCaptions(captionsEnabled);
                  if (muted || volume === 0) sendCommand('mute');
                  else {
                    sendCommand('unMute');
                    sendCommand('setVolume', [volume]);
                  }
                }, delay);
              });
            }}
          />
        </div>
      ) : (
        <div className="tv-off-screen">
          <p className="vcr-font">SEM SINAL NESTE HORÁRIO / MODO</p>
        </div>
      )}

      {powered && tuningStatic && (
        <canvas
          ref={staticCanvasRef}
          width={240}
          height={135}
          className="tv-static-canvas"
          aria-hidden="true"
        />
      )}

      {crtEnabled && powered && <div className="crt-scanlines" aria-hidden="true" />}
    </div>
  );
}
