import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Cast,
  ExternalLink,
  Menu,
  Power,
  RefreshCw,
  Tv,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CastModal } from './CastModal';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';

type WrapperProfile = 'tv_app' | 'site_cel';

interface WebviewElement extends HTMLElement {
  src: string;
  reload: () => void;
  executeJavaScript: (code: string) => Promise<unknown>;
}

interface WrapperShellProps {
  onOpenExternal: (url: string) => void;
}

export function WrapperShell({ onOpenExternal }: WrapperShellProps) {
  const [profile, setProfile] = useState<WrapperProfile>('tv_app');
  const [castOpen, setCastOpen] = useState(false);
  const [contextPos, setContextPos] = useState<{ x: number; y: number } | null>(null);
  const webviewRef = useRef<WebviewElement | null>(null);
  const isElectron = typeof window !== 'undefined' && Boolean(window.tv90Desktop?.isElectron);

  useEffect(() => {
    if (!isElectron || !window.tv90Desktop) return;
    return window.tv90Desktop.onWebviewContextMenu((pos) => {
      setContextPos(pos);
    });
  }, [isElectron]);

  const targetUrl =
    profile === 'tv_app'
      ? 'https://tv90.com.br/cast/index.html?modo=tv&app=1&local=1'
      : 'https://tv90.com.br/';

  const userAgent =
    profile === 'tv_app'
      ? 'Mozilla/5.0 (Linux; Android 13; TV90App/1.0) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36'
      : 'Mozilla/5.0 (Linux; Android 13; TV90Cel/1.0) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36';

  const sendAppKey = (cmd: string, arg?: string) => {
    const wv = webviewRef.current;
    if (!wv || !isElectron) return;
    const safeCmd = JSON.stringify(cmd);
    const safeArg = arg === undefined ? 'undefined' : JSON.stringify(arg);
    wv.executeJavaScript(
      `window.tv90AppKey ? window.tv90AppKey(${safeCmd}, ${safeArg}) : false;`,
    ).catch(() => {});
  };

  const sendAppBack = () => {
    const wv = webviewRef.current;
    if (!wv || !isElectron) return;
    wv.executeJavaScript(`window.tv90AppBack ? window.tv90AppBack() : false;`).catch(() => {});
  };

  return (
    <div className="wrapper-shell">
      <div className="wrapper-bar">
        <div className="wrapper-group">
          <span className="badge">Estratégia B • Wrapper Oficial</span>
          <button
            type="button"
            className={`dock-btn ${profile === 'tv_app' ? 'active' : ''}`}
            onClick={() => setProfile('tv_app')}
          >
            <Tv size={14} /> Modo TV (?app=1)
          </button>
          <button
            type="button"
            className={`dock-btn ${profile === 'site_cel' ? 'active' : ''}`}
            onClick={() => setProfile('site_cel')}
          >
            Modo Site (TV90Cel/)
          </button>
        </div>

        {isElectron && profile === 'tv_app' && (
          <div className="wrapper-group">
            <button type="button" className="dock-btn" onClick={() => sendAppKey('power')} title="Power">
              <Power size={14} />
            </button>
            <button type="button" className="dock-btn" onClick={() => sendAppKey('chdown')}>
              CH-
            </button>
            <button type="button" className="dock-btn" onClick={() => sendAppKey('chup')}>
              CH+
            </button>
            <button type="button" className="dock-btn" onClick={() => sendAppKey('voldown')}>
              VOL-
            </button>
            <button type="button" className="dock-btn" onClick={() => sendAppKey('volup')}>
              <Volume2 size={14} />
            </button>
            <button type="button" className="dock-btn" onClick={() => sendAppKey('mute')}>
              <VolumeX size={14} />
            </button>
            <button type="button" className="dock-btn" onClick={() => sendAppKey('menu')}>
              <Menu size={14} /> Menu
            </button>
            <button type="button" className="dock-btn" onClick={() => sendAppKey('ok')}>
              OK
            </button>
            <button type="button" className="dock-btn" onClick={sendAppBack}>
              <ArrowLeft size={14} /> Voltar
            </button>
          </div>
        )}

        <div className="wrapper-group">
          <button
            type="button"
            className="dock-btn"
            onClick={() => setCastOpen(true)}
            title="Transmitir para a TV"
          >
            <Cast size={14} /> Transmitir
          </button>
          {isElectron && (
            <button
              type="button"
              className="dock-btn"
              onClick={() => webviewRef.current?.reload()}
              title="Recarregar página"
            >
              <RefreshCw size={14} />
            </button>
          )}
          <button
            type="button"
            className="dock-btn"
            onClick={() => onOpenExternal(targetUrl)}
          >
            <ExternalLink size={14} /> Abrir no navegador
          </button>
        </div>
      </div>

      <div
        className="wrapper-stage"
        onContextMenu={(e) => {
          e.preventDefault();
          setContextPos({ x: e.clientX, y: e.clientY });
        }}
      >
        {isElectron ? (
          <webview
            key={`${profile}-${targetUrl}`}
            ref={(el) => {
              webviewRef.current = el as WebviewElement | null;
            }}
            src={targetUrl}
            useragent={userAgent}
            className="wrapper-frame"
            allowpopups
          />
        ) : (
          <iframe
            key={`${profile}-${targetUrl}`}
            src={targetUrl}
            title="Wrapper TV 90"
            className="wrapper-frame"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
          />
        )}
      </div>

      <CastModal
        open={castOpen}
        onClose={() => setCastOpen(false)}
        onOpenExternal={onOpenExternal}
      />
      <ContextMenu
        position={contextPos}
        items={
          [
            {
              id: 'cast',
              label: 'Transmitir para a TV...',
              icon: <Cast size={15} />,
              accent: true,
              onSelect: () => setCastOpen(true),
            },
            ...(isElectron
              ? [
                  {
                    id: 'reload',
                    label: 'Recarregar página',
                    icon: <RefreshCw size={15} />,
                    dividerBefore: true,
                    onSelect: () => webviewRef.current?.reload(),
                  },
                ]
              : []),
          ] as ContextMenuItem[]
        }
        onClose={() => setContextPos(null)}
      />
    </div>
  );
}
