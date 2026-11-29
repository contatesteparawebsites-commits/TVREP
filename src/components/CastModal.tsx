import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Cast,
  ExternalLink,
  Pause,
  Play,
  Power,
  RefreshCw,
  Square,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Tv90SmartTvSender } from '../core/remoteBridge';
import type { CastDeviceInfo, CastEventPayload, RemoteCommand, TvMode } from '../core/types';

interface CastModalProps {
  open: boolean;
  videoId?: string | null;
  videoTitle?: string;
  currentTime?: number;
  currentChannelNumber?: number;
  currentChannelName?: string;
  currentMode?: TvMode;
  onCastStarted?: (info: { device: CastDeviceInfo; castType: 'exact' | 'tv90_app' }) => void;
  onClose: () => void;
  onOpenExternal: (url: string) => void;
}

export function CastModal({
  open,
  videoId,
  videoTitle,
  currentTime = 0,
  currentChannelNumber,
  currentChannelName,
  currentMode,
  onCastStarted,
  onClose,
  onOpenExternal,
}: CastModalProps) {
  const isElectron = typeof window !== 'undefined' && Boolean(window.tv90Desktop?.isElectron);

  const [castType, setCastType] = useState<'exact' | 'tv90_app'>(videoId ? 'exact' : 'tv90_app');
  const [devices, setDevices] = useState<CastDeviceInfo[]>([]);
  const [scanning, setScanning] = useState(false);
  const [castState, setCastState] = useState<CastEventPayload>({ status: 'idle' });
  const [castError, setCastError] = useState('');

  const [pin, setPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinConnectedCode, setPinConnectedCode] = useState('');
  const [pinTvState, setPinTvState] = useState<Record<string, unknown> | null>(null);
  const [pinError, setPinError] = useState('');
  const senderRef = useRef<Tv90SmartTvSender | null>(null);

  useEffect(() => {
    if (!videoId && castType === 'exact') {
      setCastType('tv90_app');
    }
  }, [videoId, castType]);

  const scanDevices = useCallback(async () => {
    if (!window.tv90Desktop?.isElectron) return;
    setScanning(true);
    setCastError('');
    try {
      const list = await window.tv90Desktop.castDiscover();
      setDevices(list);
    } catch (err) {
      setCastError(err instanceof Error ? err.message : 'Falha ao buscar dispositivos na rede.');
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    if (!isElectron || !window.tv90Desktop) return;
    return window.tv90Desktop.onCastEvent((ev) => {
      setCastState(ev);
      if (ev.status === 'error' && ev.error) setCastError(ev.error);
    });
  }, [isElectron]);

  useEffect(() => {
    if (open && isElectron) {
      scanDevices();
    }
  }, [open, isElectron, scanDevices]);

  useEffect(() => () => senderRef.current?.disconnect(), []);

  const connectChromecast = async (dev: CastDeviceInfo) => {
    if (!window.tv90Desktop) return;
    setCastError('');
    try {
      const effectiveType = videoId ? castType : 'tv90_app';
      await window.tv90Desktop.castConnect(dev, {
        castType: effectiveType,
        videoId: videoId || undefined,
        title: videoTitle || undefined,
        currentTime,
        channelNumber: currentChannelNumber,
        channelName: currentChannelName,
        mode: currentMode,
      });
      onCastStarted?.({ device: dev, castType: effectiveType });
    } catch (err) {
      setCastError(err instanceof Error ? err.message : 'Não foi possível conectar ao Chromecast.');
    }
  };

  const stopChromecast = async () => {
    await window.tv90Desktop?.castDisconnect();
    setCastState({ status: 'idle' });
  };

  const sendActiveCommand = async (cmd: RemoteCommand, arg?: string) => {
    if (castState.status === 'connected') {
      await window.tv90Desktop?.castSend(cmd, arg);
    }
    if (pinConnectedCode && senderRef.current) {
      await senderRef.current.sendCommand(cmd, arg);
    }
  };

  const connectSmartTvPin = async () => {
    setPinError('');
    setPinBusy(true);
    try {
      senderRef.current?.disconnect();
      const sender = new Tv90SmartTvSender();
      senderRef.current = sender;
      const res = await sender.connectByPin(pin, {
        onState: (st) => setPinTvState(st),
        onDisconnected: () => {
          setPinConnectedCode('');
          setPinTvState(null);
        },
      });
      setPinConnectedCode(res.code);
      if (currentMode) {
        const modeMap: Record<TvMode, string> = {
          PADRAO: 'mode-padrao',
          AOVIVO: 'mode-aovivo',
          KIDS: 'mode-kids',
          MUSICA: 'mode-musica',
        };
        await sender.sendCommand('shortcut', modeMap[currentMode]);
      }
      if (currentChannelNumber) {
        for (const d of String(currentChannelNumber)) {
          await sender.sendCommand('digit', d);
        }
      }
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Não foi possível conectar à TV.');
    } finally {
      setPinBusy(false);
    }
  };

  const disconnectSmartTv = () => {
    senderRef.current?.disconnect();
    senderRef.current = null;
    setPinConnectedCode('');
    setPinTvState(null);
  };

  if (!open) return null;

  const isAnyConnected = castState.status === 'connected' || Boolean(pinConnectedCode);
  const activeState = castState.state || pinTvState;
  const activeCastType = castState.status === 'connected' ? castState.castType : 'tv90_app';

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Transmitir para TV">
      <div className="modal-card cast-card">
        <div className="modal-header">
          <div>
            <h2>Transmitir para a TV</h2>
            <p className="modal-sub">
              {videoTitle
                ? `No ar: CH ${String(currentChannelNumber ?? 0).padStart(2, '0')} ${currentChannelName ?? ''} — ${videoTitle}`
                : 'Envie a programação da TV 90 para Chromecast / Google TV ou Smart TV.'}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>

        {isAnyConnected && (
          <div className="cast-active-box">
            <div className="cast-active-head">
              <span>
                <Cast size={15} /> Transmitindo para{' '}
                <strong>
                  {castState.status === 'connected'
                    ? castState.device?.name
                    : `Smart TV (${pinConnectedCode})`}
                </strong>
                {activeState && typeof activeState.ch === 'number'
                  ? ` • CH ${String(activeState.ch).padStart(2, '0')} ${String(activeState.name ?? '')}`
                  : ''}
                {castState.playerState ? ` (${castState.playerState})` : ''}
              </span>
              <button
                type="button"
                className="dock-btn"
                onClick={castState.status === 'connected' ? stopChromecast : disconnectSmartTv}
              >
                <Square size={13} /> Parar
              </button>
            </div>
            <div className="cast-remote-row">
              {activeCastType === 'exact' ? (
                <>
                  <button type="button" className="dock-btn" onClick={() => sendActiveCommand('play')}>
                    <Play size={14} /> Play
                  </button>
                  <button type="button" className="dock-btn" onClick={() => sendActiveCommand('pause')}>
                    <Pause size={14} /> Pausar
                  </button>
                  <button type="button" className="dock-btn" onClick={() => sendActiveCommand('voldown')}>
                    VOL-
                  </button>
                  <button type="button" className="dock-btn" onClick={() => sendActiveCommand('volup')}>
                    <Volume2 size={14} /> VOL+
                  </button>
                  <button type="button" className="dock-btn" onClick={() => sendActiveCommand('mute')}>
                    <VolumeX size={14} /> Mudo
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="dock-btn" onClick={() => sendActiveCommand('power')}>
                    <Power size={14} /> Power
                  </button>
                  <button type="button" className="dock-btn" onClick={() => sendActiveCommand('chdown')}>
                    CH-
                  </button>
                  <button type="button" className="dock-btn" onClick={() => sendActiveCommand('chup')}>
                    CH+
                  </button>
                  <button type="button" className="dock-btn" onClick={() => sendActiveCommand('voldown')}>
                    VOL-
                  </button>
                  <button type="button" className="dock-btn" onClick={() => sendActiveCommand('volup')}>
                    <Volume2 size={14} /> VOL+
                  </button>
                  <button type="button" className="dock-btn" onClick={() => sendActiveCommand('mute')}>
                    <VolumeX size={14} /> Mudo
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        <section className="cast-section">
          <div className="cast-section-head">
            <h3>1. Chromecast / Google TV na rede</h3>
            {isElectron && (
              <button type="button" className="btn-ghost" onClick={scanDevices} disabled={scanning}>
                <RefreshCw size={14} className={scanning ? 'spin' : ''} />{' '}
                {scanning ? 'Buscando...' : 'Buscar TVs'}
              </button>
            )}
          </div>

          {isElectron && videoId && (
            <div className="cast-type-switch">
              <button
                type="button"
                className={`mode-chip ${castType === 'exact' ? 'active' : ''}`}
                onClick={() => setCastType('exact')}
              >
                Mesmo programa atual (vídeo exato)
              </button>
              <button
                type="button"
                className={`mode-chip ${castType === 'tv90_app' ? 'active' : ''}`}
                onClick={() => setCastType('tv90_app')}
              >
                App TV 90 na TV (mesmo canal)
              </button>
            </div>
          )}

          {!isElectron ? (
            <div className="cast-web-note">
              <p className="muted">
                No navegador web, o Chromecast usa o protocolo nativo do Google Chrome.
              </p>
              <button
                type="button"
                className="btn-primary"
                onClick={() => onOpenExternal('https://tv90.com.br/cast/controle.html')}
              >
                <ExternalLink size={15} /> Abrir transmissor no Chrome
              </button>
            </div>
          ) : (
            <div className="cast-device-list">
              {devices.length === 0 && !scanning && (
                <p className="muted">
                  Nenhum Chromecast encontrado na rede local ainda. Verifique se o PC e a TV estão no mesmo Wi-Fi.
                </p>
              )}
              {devices.map((dev) => (
                <div key={dev.id} className="cast-device-row">
                  <div>
                    <div className="cast-dev-name">{dev.name}</div>
                    <div className="cast-dev-meta">
                      {dev.model} • {dev.host}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={castState.status === 'connecting'}
                    onClick={() => connectChromecast(dev)}
                  >
                    <Cast size={14} />{' '}
                    {castState.status === 'connecting' && castState.device?.id === dev.id
                      ? 'Preparando...'
                      : 'Transmitir'}
                  </button>
                </div>
              ))}
              {castError && <p className="error-text">{castError}</p>}
            </div>
          )}
        </section>

        <section className="cast-section">
          <div className="cast-section-head">
            <h3>2. Smart TV pelo navegador (código de 4 dígitos)</h3>
          </div>
          <p className="muted">
            Abra <strong>tv90.com.br/tv</strong> no navegador da sua Smart TV e digite o código exibido na tela:
          </p>
          <div className="cast-pin-row">
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              placeholder="0000"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              className="pin-input vcr-font"
            />
            <button
              type="button"
              className="btn-primary"
              disabled={pinBusy || pin.length !== 4}
              onClick={connectSmartTvPin}
            >
              <Tv size={15} /> {pinBusy ? 'Conectando...' : 'Conectar na TV'}
            </button>
          </div>
          {pinError && <p className="error-text">{pinError}</p>}
        </section>
      </div>
    </div>
  );
}
