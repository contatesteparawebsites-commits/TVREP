import type { ChannelInfo, PeriodCode, RawVideosLista, Tv90Catalog, VideoEntry } from './types';

export const CHANNEL_DEFINITIONS: Array<{ name: string; number: number }> = [
  { name: 'CULTURA', number: 2 },
  { name: 'SBT', number: 4 },
  { name: 'GLOBO', number: 5 },
  { name: 'RECORD', number: 7 },
  { name: 'MANCHETE', number: 9 },
  { name: 'BAND', number: 13 },
  { name: 'MTV', number: 32 },
];

export const EGG_CHANNEL_NUMBER = 1406;
export const EGG_VIDEO_ID = 'NmqjUwX2I6U';

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extracts a JSON literal assigned to `window.<varName> = ...` without eval.
 */
export function extractWindowJson<T>(scriptText: string, varName: string): T | null {
  const token = `window.${varName}`;
  const idx = scriptText.indexOf(token);
  if (idx === -1) return null;

  const eqIdx = scriptText.indexOf('=', idx + token.length);
  if (eqIdx === -1) return null;

  let start = eqIdx + 1;
  while (start < scriptText.length && /\s/.test(scriptText[start])) {
    start++;
  }
  const openChar = scriptText[start];
  if (openChar !== '{' && openChar !== '[') return null;

  const closeChar = openChar === '{' ? '}' : ']';
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < scriptText.length; i++) {
    const ch = scriptText[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === openChar) {
      depth++;
    } else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        const jsonSlice = scriptText.slice(start, i + 1);
        return JSON.parse(jsonSlice) as T;
      }
    }
  }

  return null;
}

export function expandAspectRatios(arMap: Record<string, string> | null | undefined): Map<string, number> {
  const map = new Map<string, number>();
  if (!arMap) return map;

  for (const [ratioStr, packedIds] of Object.entries(arMap)) {
    const ratio = Number(ratioStr);
    if (!(ratio >= 0.4 && ratio <= 3)) continue;
    const raw = String(packedIds || '');
    for (let i = 0; i + 11 <= raw.length; i += 11) {
      const id = raw.slice(i, i + 11);
      if (VIDEO_ID_RE.test(id)) {
        map.set(id, ratio);
      }
    }
  }

  // Known fixed entry from tv90.com.br
  if (!map.has('9h0IEoYdXXE')) {
    map.set('9h0IEoYdXXE', 16 / 9);
  }
  return map;
}

export function buildCatalogFromGlobals(globals: {
  TV90_LISTA?: RawVideosLista | null;
  TV90_C90?: string[] | null;
  TV90_AR?: Record<string, string> | null;
  TV90_CURTOS?: Record<string, number> | null;
  TV90_REMOVIDOS?: string[] | null;
}): Tv90Catalog {
  const lista = globals.TV90_LISTA;
  const removedIds = new Set<string>(Array.isArray(globals.TV90_REMOVIDOS) ? globals.TV90_REMOVIDOS : []);
  const channels: ChannelInfo[] = CHANNEL_DEFINITIONS.map((def) => {
    const rawList = lista?.canais?.[def.name] ?? [];
    const videos: VideoEntry[] = [];
    for (const row of rawList) {
      const id = row[0];
      if (!VIDEO_ID_RE.test(id) || removedIds.has(id)) continue;
      videos.push({
        id,
        dia: row[1] || 'TODOS',
        horarios: Array.isArray(row[2]) ? (row[2] as PeriodCode[]) : ['MANHA', 'TARDE', 'NOITE'],
        kids: Boolean(row[3]),
        musica: Boolean(row[4]),
      });
    }
    return {
      name: def.name,
      number: def.number,
      videos,
    };
  });

  const c90Raw = Array.isArray(globals.TV90_C90) ? globals.TV90_C90 : [];
  const c90Videos: VideoEntry[] = c90Raw
    .filter((id) => VIDEO_ID_RE.test(id) && !removedIds.has(id))
    .map((id) => ({
      id,
      dia: 'TODOS',
      horarios: ['MANHA', 'TARDE', 'NOITE', 'MADRUGADA'],
      kids: false,
      musica: false,
      c90: true,
    }));

  channels.push({
    name: 'CANAL 90',
    number: 90,
    hidden: true,
    videos: c90Videos,
  });

  channels.push({
    name: '1406',
    number: EGG_CHANNEL_NUMBER,
    hidden: true,
    egg: true,
    videos: [
      {
        id: EGG_VIDEO_ID,
        dia: 'TODOS',
        horarios: ['MANHA', 'TARDE', 'NOITE', 'MADRUGADA'],
        kids: false,
        musica: false,
        c90: true,
      },
    ],
  });

  return {
    version: lista?.v ?? 0,
    channels,
    aspectRatios: expandAspectRatios(globals.TV90_AR),
    shortDurations: globals.TV90_CURTOS ?? {},
    removedIds,
  };
}

export function parseVideosListaScript(scriptText: string): Tv90Catalog {
  const TV90_LISTA = extractWindowJson<RawVideosLista>(scriptText, 'TV90_LISTA');
  const TV90_C90 = extractWindowJson<string[]>(scriptText, 'TV90_C90');
  const TV90_AR = extractWindowJson<Record<string, string>>(scriptText, 'TV90_AR');
  const TV90_CURTOS = extractWindowJson<Record<string, number>>(scriptText, 'TV90_CURTOS');
  const TV90_REMOVIDOS = extractWindowJson<string[]>(scriptText, 'TV90_REMOVIDOS');

  if (!TV90_LISTA || !TV90_LISTA.canais) {
    throw new Error('Resposta inválida de /videos-lista.php: TV90_LISTA ausente.');
  }

  return buildCatalogFromGlobals({
    TV90_LISTA,
    TV90_C90,
    TV90_AR,
    TV90_CURTOS,
    TV90_REMOVIDOS,
  });
}
