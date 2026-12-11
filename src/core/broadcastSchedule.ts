import type { ChannelInfo, TvMode, VideoEntry } from './types';
import { getEligibleVideos } from './scheduleEngine';

/** Unknown YouTube runtimes get a conservative program slot; known shorts use catalog metadata. */
export const ESTIMATED_PROGRAM_SECONDS = 20 * 60;
const SCHEDULE_EPOCH = Date.UTC(2020, 0, 1);

export interface BroadcastSlot {
  video: VideoEntry;
  index: number;
  startedAt: number;
  endsAt: number;
  offsetSeconds: number;
  durationSeconds: number;
  lineupSize: number;
}

function hashText(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function stableLineup(videos: VideoEntry[], channel: ChannelInfo, dayNumber: number): VideoEntry[] {
  // Keep a repeatable station playlist, rotating it slightly each day like a real schedule.
  const ordered = [...videos].sort((a, b) => {
    const ah = hashText(`${channel.number}:${a.id}`);
    const bh = hashText(`${channel.number}:${b.id}`);
    return ah - bh || a.id.localeCompare(b.id);
  });
  if (ordered.length < 2) return ordered;
  const offset = hashText(`${channel.number}:${dayNumber}`) % ordered.length;
  return [...ordered.slice(offset), ...ordered.slice(0, offset)];
}

/**
 * Resolve what a linear channel is airing at a wall-clock instant. The playlist and
 * slot lengths are deterministic, so a channel opened on another device (or days
 * later) lands on the same program and seeks to the elapsed point in that program.
 */
export function resolveBroadcast(
  channel: ChannelInfo,
  mode: TvMode,
  shortDurations: Record<string, number>,
  date = new Date(),
): BroadcastSlot | null {
  const eligible = getEligibleVideos(channel, mode, date);
  if (!eligible.length) return null;

  const dayNumber = Math.floor(date.getTime() / 86_400_000);
  const lineup = stableLineup(eligible, channel, dayNumber);
  const durations = lineup.map((video) => {
    const known = Math.floor(Number(shortDurations[video.id] ?? 0));
    return known > 0 ? Math.max(30, known) : ESTIMATED_PROGRAM_SECONDS;
  });
  const cycleLength = durations.reduce((sum, duration) => sum + duration, 0);
  const stationOffset = hashText(`TV90:${channel.number}`) % cycleLength;
  const elapsed = Math.max(0, Math.floor((date.getTime() - SCHEDULE_EPOCH) / 1000));
  let cursor = (elapsed + stationOffset) % cycleLength;

  for (let index = 0; index < lineup.length; index++) {
    const durationSeconds = durations[index];
    if (cursor < durationSeconds) {
      const offsetSeconds = cursor;
      return {
        video: lineup[index],
        index,
        startedAt: date.getTime() - offsetSeconds * 1000,
        endsAt: date.getTime() + (durationSeconds - offsetSeconds) * 1000,
        offsetSeconds,
        durationSeconds,
        lineupSize: lineup.length,
      };
    }
    cursor -= durationSeconds;
  }

  return null;
}

export function formatClock(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function formatRemaining(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const remainingSeconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
}
