import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  STATIC_SCHEDULE_2027,
  addDaysIso,
  getEasternTodayIso,
} from '../src/utils/staticSchedule.ts';

const ROOT_DIR = process.cwd();
const DAILY_MODULAR_FILES = [
  'data/nba-snapshot-2027.json.gz',
  'data/nba-bios.json.gz',
  'data/nba-advanced-core.json.gz',
  'data/nba-heroic-shots.json.gz',
  'data/nba-advanced-snapshot.json.gz',
];

function parseNumericFlag(name: string, fallback: number): number {
  const prefix = `--${name}=`;
  const hit = process.argv.find((arg) => arg.startsWith(prefix));
  if (!hit) return fallback;
  const val = Number(hit.slice(prefix.length));
  return Number.isFinite(val) ? val : fallback;
}

function readGzipJson(relPath: string): any {
  const fullPath = path.join(ROOT_DIR, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Archivo modular obligatorio ausente: ${relPath}`);
  }
  const rawBuf = fs.readFileSync(fullPath);
  if (rawBuf.byteLength < 64) {
    throw new Error(`Archivo modular vacío o corrupto (${rawBuf.byteLength} bytes): ${relPath}`);
  }
  const parsed = JSON.parse(zlib.gunzipSync(rawBuf).toString('utf8'));
  if (!parsed || typeof parsed !== 'object') {
    throw new Error(`JSON inválido dentro de ${relPath}`);
  }
  return parsed;
}

function main() {
  const maxAgeHours = parseNumericFlag('max-age-hours', 36);
  const prevGames = parseNumericFlag('prev-games', 0);
  const errors: string[] = [];

  console.log(
    `[RadarNBA Freshness Guard] Validando snapshots modulares (umbral <= ${maxAgeHours}h, prevGames=${prevGames})...`
  );

  // 1. Validate all 5 daily modular snapshots exist and decompress cleanly
  const parsedMap = new Map<string, any>();
  for (const relPath of DAILY_MODULAR_FILES) {
    try {
      const json = readGzipJson(relPath);
      parsedMap.set(relPath, json);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  const raw27 = parsedMap.get('data/nba-snapshot-2027.json.gz');
  if (!raw27) {
    errors.push('No se pudo cargar data/nba-snapshot-2027.json.gz para inspección de temporada.');
  } else {
    const seasonObj = raw27.data || raw27.season || raw27;
    const teams: any[] = Array.isArray(seasonObj?.teams) ? seasonObj.teams : [];
    const players: any[] = Array.isArray(seasonObj?.players) ? seasonObj.players : [];

    if (teams.length < 30) {
      errors.push(`Se esperaban 30 franquicias en nba-snapshot-2027.json.gz y hay ${teams.length}.`);
    }

    const eventIds = new Set<string>();
    let snapshotLastDate = '';
    for (const tm of teams) {
      const games = Array.isArray(tm?.games) ? tm.games : [];
      for (const g of games) {
        if (g?.eventId) eventIds.add(String(g.eventId));
        const d = typeof g?.date === 'string' ? g.date.slice(0, 10) : '';
        if (d && d > snapshotLastDate) snapshotLastDate = d;
      }
    }

    const gamesCount = eventIds.size;
    if (gamesCount > 0 && players.length < 250) {
      errors.push(
        `Volumen anómalo de jugadores en nba-snapshot-2027.json.gz: ${players.length} (mínimo esperado 250 con ${gamesCount} partidos).`
      );
    }
    if (prevGames > 0 && gamesCount < prevGames) {
      errors.push(
        `Regresión de partidos detectada: el snapshot tiene ${gamesCount} PJ frente a ${prevGames} previos.`
      );
    }

    const generatedAt = typeof raw27.generatedAt === 'string' ? raw27.generatedAt : null;
    const generatedMs = generatedAt ? Date.parse(generatedAt) : Number.NaN;
    const nowMs = Date.now();
    const ageHours = Number.isFinite(generatedMs)
      ? Math.round(((nowMs - generatedMs) / 3600000) * 10) / 10
      : null;

    if (ageHours === null) {
      errors.push('data/nba-snapshot-2027.json.gz no contiene una marca temporal generatedAt válida.');
    }

    // 2. Compare against completed regular-season games in STATIC_SCHEDULE_2027
    const todayIso = getEasternTodayIso();
    const completedSchedule = STATIC_SCHEDULE_2027.filter((sg) => {
      if (!/^00226\d{5}$/.test(sg.gameId)) return false;
      if (sg.dateIso > todayIso) return false;
      if (sg.dateTimeUtc) {
        const tipMs = Date.parse(sg.dateTimeUtc);
        if (!Number.isNaN(tipMs) && nowMs - tipMs < 210 * 60 * 1e3) return false;
      } else if (sg.dateIso === todayIso) {
        return false;
      }
      return true;
    }).sort((a, b) => a.dateIso.localeCompare(b.dateIso));

    const missingCompleted = completedSchedule.filter((sg) => !eventIds.has(sg.gameId));
    const internalHoles = snapshotLastDate
      ? missingCompleted.filter((sg) => sg.dateIso < snapshotLastDate)
      : [];

    if (internalHoles.length > 0) {
      const from = internalHoles[0].dateIso;
      const to = internalHoles[internalHoles.length - 1].dateIso;
      errors.push(
        `Hueco cronológico interno detectado: faltan ${internalHoles.length} partidos finalizados anteriores a ${snapshotLastDate} (rango ${from}..${to}).`
      );
    }

    // Only enforce 36h staleness when completed regular-season games exist that are still missing from disk
    if (missingCompleted.length > 0) {
      const oldestMissingDate = missingCompleted[0].dateIso;
      const newestMissingDate = missingCompleted[missingCompleted.length - 1].dateIso;
      const cutoffDate = addDaysIso(todayIso, -2);
      const isStaleByAge = ageHours !== null && ageHours > maxAgeHours;
      const isMultiDayLag = oldestMissingDate <= cutoffDate;

      if (isStaleByAge || isMultiDayLag) {
        errors.push(
          `Snapshot atrasado en temporada activa: faltan ${missingCompleted.length} partidos (${oldestMissingDate}..${newestMissingDate}), antigüedad=${ageHours ?? 'N/A'}h (umbral ${maxAgeHours}h).`
        );
      }
    }

    console.log(
      `[RadarNBA Freshness Guard] 2026-27 -> ${gamesCount} PJ · ${players.length} jugadores · última fecha=${snapshotLastDate || 'N/A'} · antigüedad=${ageHours ?? 'N/A'}h · pendientes=${missingCompleted.length}`
    );
  }

  if (errors.length > 0) {
    console.error('[CRÍTICO - RadarNBA Freshness Guard] Verificación FALLIDA:');
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log('[RadarNBA Freshness Guard] ✅ Todos los snapshots modulares están íntegros, sin huecos y dentro del umbral de frescura.');
  process.exit(0);
}

main();
