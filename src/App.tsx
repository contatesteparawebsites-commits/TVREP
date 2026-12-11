import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Layers, Radio, Tv } from 'lucide-react';
import { NativePlayerApp } from './components/NativePlayerApp';
import { WrapperShell } from './components/WrapperShell';

type StrategyMode = 'A' | 'B';

export function App() {
  const [strategy, setStrategy] = useState<StrategyMode>('A');
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const platformLabel = window.tv90Desktop?.isElectron
    ? `Desktop · ${window.tv90Desktop.platform}`
    : Capacitor.isNativePlatform()
      ? `Mobile · ${Capacitor.getPlatform()}`
      : 'WEB PLAYER';

  const openExternal = (url: string) => {
    if (window.tv90Desktop?.isElectron) {
      window.tv90Desktop.openExternal(url).catch(() => {});
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="app-root">
      <header className="top-bar">
        <div className="brand-lockup">
          <div className="brand-mark"><Tv size={21} strokeWidth={2.2} /><span /></div>
          <div className="brand-copy">
            <span className="brand-title">TV<span>90</span></span>
            <span className="brand-caption">A televisão que atravessa o tempo</span>
          </div>
          <span className="platform-pill">{platformLabel}</span>
        </div>

        <div className="header-center-note">
          <Radio size={15} />
          <span>ARQUIVO DA TV BRASILEIRA</span>
          <i />
          <button type="button" className="link-inline" onClick={() => openExternal('https://tv90.com.br/')}>
            TV90.COM.BR
          </button>
        </div>

        <div className="header-right">
          <div className="live-clock"><span className="live-pulse" /><span>NO AR</span><strong>{now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</strong></div>
          <div className="strategy-switch" role="tablist" aria-label="Modo de reprodução">
            <button
              type="button"
              role="tab"
              aria-selected={strategy === 'A'}
              className={`switch-btn ${strategy === 'A' ? 'active' : ''}`}
              onClick={() => setStrategy('A')}
            >
              <Layers size={14} /> Player TV 90
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={strategy === 'B'}
              className={`switch-btn ${strategy === 'B' ? 'active' : ''}`}
              onClick={() => setStrategy('B')}
            >
              <Tv size={14} /> Site oficial
            </button>
          </div>
        </div>
      </header>

      <main className="main-area">
        {strategy === 'A' ? (
          <NativePlayerApp onOpenExternal={openExternal} />
        ) : (
          <WrapperShell onOpenExternal={openExternal} />
        )}
      </main>
    </div>
  );
}

export default App;
