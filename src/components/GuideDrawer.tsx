import { Tv, Radio, Baby, Music, SkipForward } from 'lucide-react';
import { currentDayCode, currentPeriodCode, getEligibleVideos } from '../core/scheduleEngine';
import type { ChannelInfo, TvMode } from '../core/types';

interface GuideDrawerProps {
  open: boolean;
  channels: ChannelInfo[];
  currentChannelIdx: number;
  currentMode: TvMode;
  onSelectChannel: (idx: number) => void;
  onSelectMode: (mode: TvMode) => void;
  onNextVideo: () => void;
  onClose: () => void;
}

const MODE_LABELS: Array<{ id: TvMode; label: string; desc: string; icon: typeof Tv }> = [
  { id: 'PADRAO', label: 'Clássico', desc: 'Programação contínua dos canais', icon: Tv },
  { id: 'AOVIVO', label: 'Ao Vivo', desc: 'Grade por dia e horário real', icon: Radio },
  { id: 'KIDS', label: 'Kids', desc: 'Desenhos e infantis', icon: Baby },
  { id: 'MUSICA', label: 'Música', desc: 'Clipes anos 70, 80 e 90', icon: Music },
];

export function GuideDrawer({
  open,
  channels,
  currentChannelIdx,
  currentMode,
  onSelectChannel,
  onSelectMode,
  onNextVideo,
  onClose,
}: GuideDrawerProps) {
  if (!open) return null;

  const day = currentDayCode();
  const period = currentPeriodCode();

  return (
    <aside className="guide-drawer" aria-label="Guia de Programação">
      <div className="guide-header">
        <div>
          <span className="guide-kicker">EPG • {day} • {period}</span>
          <h3>Canais &amp; Modos</h3>
        </div>
        <button type="button" className="btn-ghost" onClick={onClose}>
          Fechar
        </button>
      </div>

      <div className="mode-grid">
        {MODE_LABELS.map((m) => {
          const Icon = m.icon;
          const active = currentMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              className={`mode-chip ${active ? 'active' : ''}`}
              onClick={() => onSelectMode(m.id)}
            >
              <Icon size={15} />
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      <div className="channel-list">
        {channels
          .map((ch, idx) => ({ ch, idx }))
          .filter(({ ch }) => !ch.hidden)
          .map(({ ch, idx }) => {
            const eligibleCount = getEligibleVideos(ch, currentMode).length;
            const active = idx === currentChannelIdx;
            return (
              <button
                key={ch.number}
                type="button"
                className={`channel-row ${active ? 'active' : ''}`}
                onClick={() => onSelectChannel(idx)}
              >
                <span className="ch-num vcr-font">{String(ch.number).padStart(2, '0')}</span>
                <span className="ch-name">{ch.name}</span>
                <span className="ch-count">{eligibleCount} vídeos</span>
              </button>
            );
          })}
      </div>

      <button type="button" className="btn-primary full-width" onClick={onNextVideo}>
        <SkipForward size={16} /> Pular para próximo programa
      </button>
    </aside>
  );
}
