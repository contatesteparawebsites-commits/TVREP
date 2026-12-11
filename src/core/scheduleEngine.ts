import type { ChannelInfo, DayCode, PeriodCode, TvMode, VideoEntry } from './types';

const DAY_CODES: DayCode[] = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];
const WEEKDAYS: DayCode[] = ['SEG', 'TER', 'QUA', 'QUI', 'SEX'];
const MON_SAT: DayCode[] = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];

export const RANDOM_START_MIN = 5;
export const RANDOM_START_MAX = 120;

export function currentDayCode(date = new Date()): DayCode {
  return DAY_CODES[date.getDay()];
}

export function currentPeriodCode(date = new Date()): PeriodCode {
  const hour = date.getHours();
  if (hour >= 0 && hour < 5) return 'MADRUGADA';
  if (hour >= 5 && hour < 12) return 'MANHA';
  if (hour >= 12 && hour < 18) return 'TARDE';
  return 'NOITE';
}

export function isVideoEligible(video: VideoEntry, mode: TvMode, date = new Date()): boolean {
  if (video.c90) return true;
  if (mode === 'PADRAO') return true;
  if (mode === 'KIDS') return video.kids;
  if (mode === 'MUSICA') return video.musica;

  if (mode === 'AOVIVO') {
    const day = currentDayCode(date);
    const period = currentPeriodCode(date);
    const dayRule = video.dia || 'TODOS';
    const dayOk =
      dayRule === 'TODOS' ||
      (dayRule === 'SEMANA' && WEEKDAYS.includes(day)) ||
      (dayRule === 'SEG_A_SAB' && MON_SAT.includes(day)) ||
      (dayRule.includes('|') && dayRule.split('|').includes(day)) ||
      dayRule === day;

    if (!dayOk) return false;
    return Array.isArray(video.horarios) && video.horarios.includes(period);
  }

  return true;
}

export function getEligibleVideos(channel: ChannelInfo, mode: TvMode, date = new Date()): VideoEntry[] {
  return channel.videos.filter((v) => isVideoEligible(v, mode, date));
}

export function pickNextVideo(
  channel: ChannelInfo,
  mode: TvMode,
  recentIds: string[],
  brokenIds: Set<string>,
  excludeVideoId?: string,
  date = new Date(),
): VideoEntry | null {
  const eligible = getEligibleVideos(channel, mode, date);
  if (eligible.length === 0) return null;

  let candidates = eligible.filter((v) => v.id !== excludeVideoId && !brokenIds.has(v.id));
  if (candidates.length === 0) {
    candidates = eligible.filter((v) => v.id !== excludeVideoId);
  }
  if (candidates.length === 0) {
    candidates = eligible;
  }

  const avoidCount = Math.min(300, Math.floor((eligible.length * 2) / 3));
  if (avoidCount > 0 && recentIds.length > 0) {
    const recentSet = new Set(recentIds.slice(-avoidCount));
    const fresh = candidates.filter((v) => !recentSet.has(v.id));
    if (fresh.length > 0) {
      candidates = fresh;
    } else {
      let oldest = candidates[0];
      let oldestIdx = Infinity;
      for (const item of candidates) {
        const idx = recentIds.lastIndexOf(item.id);
        if (idx < oldestIdx) {
          oldestIdx = idx;
          oldest = item;
        }
      }
      candidates = [oldest];
    }
  }

  return candidates[Math.floor(Math.random() * candidates.length)] ?? null;
}

export function pickPoolVideo(
  channels: ChannelInfo[],
  mode: 'KIDS' | 'MUSICA',
  recentIds: string[],
  brokenIds: Set<string>,
  excludeVideoId?: string,
): { channel: ChannelInfo; video: VideoEntry } | null {
  const allMatches: Array<{ channel: ChannelInfo; video: VideoEntry }> = [];
  for (const ch of channels) {
    if (ch.hidden) continue;
    for (const v of ch.videos) {
      const ok = mode === 'MUSICA' ? v.musica : v.kids;
      if (ok) {
        allMatches.push({ channel: ch, video: v });
      }
    }
  }
  if (allMatches.length === 0) return null;

  let candidates = allMatches.filter(
    (entry) => entry.video.id !== excludeVideoId && !brokenIds.has(entry.video.id),
  );
  if (candidates.length === 0) candidates = allMatches;

  const recentSet = new Set(recentIds);
  const fresh = candidates.filter((entry) => !recentSet.has(entry.video.id));
  if (fresh.length > 0) candidates = fresh;

  return candidates[Math.floor(Math.random() * candidates.length)] ?? null;
}

export function computeRandomStartTime(
  videoId: string,
  mode: TvMode,
  shortDurations: Record<string, number>,
): number {
  if (mode === 'MUSICA') return 1;
  const duration = Number(shortDurations[videoId] || 0);
  if (duration > 0) {
    if (duration < 180) return 0;
    const maxStart = Math.min(RANDOM_START_MAX, duration / 2);
    return Math.floor(RANDOM_START_MIN + Math.random() * Math.max(0, maxStart - RANDOM_START_MIN));
  }
  return Math.floor(RANDOM_START_MIN + Math.random() * (RANDOM_START_MAX - RANDOM_START_MIN));
}

const SONG_JUNK_RE =
  /(^|[^A-Za-zÀ-ÿ0-9])(official|oficial|music video|video ?clipe|videoclip|music|musical|video|vídeo|clipe|clip|remasterizad[oa]|remastered|remaster|hd|hq|4k|\d{3,4}p|lyrics?|legendad[oa]|audio|áudio|visualizer|mv|upscaled?|restaurad[oa]|restored|high quality|alta qualidade|full|versão original|upgrade|stereo)(?=$|[^A-Za-zÀ-ÿ0-9])/gi;

function stripSongJunk(part: string): string {
  return part
    .replace(SONG_JUNK_RE, '$1')
    .replace(/[\s\-–—|,:\/+&]+$/g, '')
    .replace(/^[\s\-–—|,:\/+&]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function cleanSongTitle(rawTitle: string): string {
  if (!rawTitle) return rawTitle;
  const hasJunk = (part: string) => {
    SONG_JUNK_RE.lastIndex = 0;
    const matched = SONG_JUNK_RE.test(part);
    SONG_JUNK_RE.lastIndex = 0;
    return matched;
  };

  const withoutParens = rawTitle.replace(/\s*([\(\[\{])([^\)\]\}]*)[\)\]\}]/g, (full, _open, inner) => {
    if (!hasJunk(inner)) return full;
    const rest = stripSongJunk(inner);
    return /[A-Za-zÀ-ÿ]{2,}/.test(rest.replace(/\b(19|20)\d\d\b/g, '')) ? ` (${rest})` : '';
  });

  const parts = withoutParens.split(/\s+[-–—|•]\s+/);
  const kept = parts
    .map((p, idx) => (idx === 0 || !hasJunk(p) ? p.trim() : stripSongJunk(p)))
    .filter((p, idx) => idx === 0 || /[A-Za-zÀ-ÿ]{2,}/.test(p.replace(/\b(19|20)\d\d\b/g, '')));

  return kept.join(' - ').trim() || rawTitle.trim();
}
