import type {
  AnomalySignal,
  AutoStreaksConfigValues,
  ComparisonMetricRow,
  ConsistencyEntry,
  PlayerGameLog,
  PlayerSummary,
  RangeSelection,
  StreakEntry,
  TeamGameLog,
  TeamSummary,
  ThresholdSettings,
  TrendBreakoutAlert,
  TrendBreakoutAxis,
  WindowComparisonStrip,
  WindowSize,
} from '../types/nba';
import { detectConfigurableActiveStreaks } from './autoStreaksEngine';

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return sum / values.length;
}

export function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const avg = mean(values);
  let sqDiffSum = 0;
  for (let i = 0; i < values.length; i++) {
    const diff = values[i] - avg;
    sqDiffSum += diff * diff;
  }
  return Math.sqrt(sqDiffSum / values.length);
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function normalizeSearchText(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function formatSigned(val: number, decimals = 1, suffix = ''): string {
  const fixed = Math.abs(val).toFixed(decimals);
  if (val > 0.04) return `+${fixed}${suffix}`;
  if (val < -0.04) return `-${fixed}${suffix}`;
  return `0.0${suffix}`;
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
}

export function computePlayerTakeaways(
  player: PlayerSummary,
  windowSize: WindowSize
): string[] {
  const games = player.games;
  if (games.length < 2) {
    return ['Muestra insuficiente de partidos para desglosar patrones contextuales.'];
  }

  const winSlice = games.slice(0, Math.min(windowSize, games.length));
  const notes: string[] = [];

  // 1. Role/Volume (MIN + FGA + USG%) vs Shooting Efficiency (TS% + 3P%)
  const baseMin = mean(games.map((g) => g.minutes));
  const winMin = mean(winSlice.map((g) => g.minutes));
  const minDiff = winMin - baseMin;

  const baseFga = mean(games.map((g) => g.fga));
  const winFga = mean(winSlice.map((g) => g.fga));
  const fgaDiff = winFga - baseFga;

  const baseUsg = mean(games.map((g) => g.usgEst));
  const winUsg = mean(winSlice.map((g) => g.usgEst));
  const usgDiff = winUsg - baseUsg;

  const baseTs = mean(games.map((g) => g.tsPct));
  const winTs = mean(winSlice.map((g) => g.tsPct));
  const tsDiff = winTs - baseTs;

  const basePts = mean(games.map((g) => g.points));
  const winPts = mean(winSlice.map((g) => g.points));
  const ptsDiff = winPts - basePts;

  if (Math.abs(minDiff) >= 3.2 || Math.abs(usgDiff) >= 3.8) {
    const dir = minDiff >= 0 && usgDiff >= -1 ? 'expansión' : 'reducción';
    notes.push(
      `Cambio estructural de rol (${dir}): promedia ${winMin.toFixed(1)} MIN (${formatSigned(
        minDiff
      )}), ${winUsg.toFixed(1)}% de Uso USG% (${formatSigned(
        usgDiff,
        1,
        ' pp'
      )}) y ${winFga.toFixed(1)} tiros/PJ en los últimos ${winSlice.length} PJ.`
    );
  } else if (ptsDiff >= 3.5 && tsDiff >= 7.5 && Math.abs(usgDiff) < 2.5) {
    notes.push(
      `Pico de eficiencia pura: firma un ${winTs.toFixed(
        1
      )}% en Tiro Verdadero (TS%) frente a su ${baseTs.toFixed(
        1
      )}% base sin subida relevante de uso ni minutos (vigilar regresión).`
    );
  } else if (ptsDiff <= -3.5 && tsDiff <= -7.5 && usgDiff >= -1.5 && minDiff >= -1.5) {
    notes.push(
      `Oportunidad de rebote positivo: cae a un ${winTs.toFixed(
        1
      )}% TS reciente (base ${baseTs.toFixed(
        1
      )}%), pero mantiene intactos su Uso (${winUsg.toFixed(1)}% USG) y minutos.`
    );
  }

  // 2. Official NBA.com Advanced / Zone / Hustle context if available
  if (player.advanced) {
    const adv = player.advanced;
    if (adv.ptsPaint >= 10 || adv.pts2ndChance >= 3.2) {
      notes.push(
        `Dominio interior (NBA.com): genera ${adv.ptsPaint.toFixed(
          1
        )} PTS en la pintura y ${adv.pts2ndChance.toFixed(
          1
        )} PTS de 2ª oportunidad por noche (${adv.orebPct.toFixed(1)}% OREB%).`
      );
    } else if (adv.deflections >= 2.8 || adv.contestedShots >= 8.5) {
      notes.push(
        `Alto impacto intangible (Hustle): registra ${adv.deflections.toFixed(
          1
        )} desvíos y ${adv.contestedShots.toFixed(
          1
        )} tiros punteados por partido (DefRtg ${adv.defRtg.toFixed(1)}).`
      );
    } else if (adv.pie >= 15.0) {
      notes.push(
        `Impacto élite NBA.com: ${adv.pie.toFixed(1)}% PIE con Net Rating en pista de ${formatSigned(
          adv.netRtg
        )} (${adv.astPct.toFixed(1)}% AST%).`
      );
    }
  }

  // 3. Home vs Away split
  const homeGames = games.filter((g) => g.isHome);
  const awayGames = games.filter((g) => !g.isHome);
  if (homeGames.length >= 3 && awayGames.length >= 3) {
    const homePts = mean(homeGames.map((g) => g.points));
    const awayPts = mean(awayGames.map((g) => g.points));
    const splitDiff = homePts - awayPts;
    if (Math.abs(splitDiff) >= 2.8) {
      notes.push(
        splitDiff > 0
          ? `Factor cancha marcado: rinde +${splitDiff.toFixed(1)} PTS mejor como local (${homePts.toFixed(1)} en casa vs ${awayPts.toFixed(1)} fuera).`
          : `Especialista visitante: anota +${Math.abs(splitDiff).toFixed(1)} PTS más a domicilio (${awayPts.toFixed(1)} fuera vs ${homePts.toFixed(1)} en casa).`
      );
    }
  }

  // 4. Back-to-Back (0 rest days)
  const b2bGames = games.filter((g) => g.isBackToBack);
  const restedGames = games.filter((g) => !g.isBackToBack);
  if (b2bGames.length >= 2 && restedGames.length >= 4) {
    const b2bPts = mean(b2bGames.map((g) => g.points));
    const restPts = mean(restedGames.map((g) => g.points));
    const b2bDiff = b2bPts - restPts;
    if (Math.abs(b2bDiff) >= 2.2) {
      notes.push(
        `Impacto Back-to-Back (${b2bGames.length} PJ sin descanso): promedia ${b2bPts.toFixed(1)} PTS (${formatSigned(b2bDiff)} respecto a partidos descansado).`
      );
    }
  }

  // 5. Consistency & Game Score band
  const ptsSd = stdDev(games.map((g) => g.points));
  const avgGmSc = mean(games.map((g) => g.gameScore));
  if (games.length >= 4) {
    const floor = Math.max(0, basePts - ptsSd);
    const ceil = basePts + ptsSd;
    notes.push(
      `Banda habitual (1σ): oscila entre ${floor.toFixed(1)} y ${ceil.toFixed(
        1
      )} PTS (±${ptsSd.toFixed(1)}) con valoración media de ${avgGmSc.toFixed(1)} GmSc.`
    );
  }

  return notes;
}

export function computeTeamTakeaways(
  team: TeamSummary,
  windowSize: WindowSize
): string[] {
  const games = team.games;
  if (games.length < 2) {
    return ['Muestra corta de partidos completados en el modo de temporada seleccionado.'];
  }

  const winSlice = games.slice(0, Math.min(windowSize, games.length));
  const notes: string[] = [];

  const baseOff = mean(games.map((g) => g.offRtg));
  const winOff = mean(winSlice.map((g) => g.offRtg));
  const baseDef = mean(games.map((g) => g.defRtg));
  const winDef = mean(winSlice.map((g) => g.defRtg));
  const baseNet = mean(games.map((g) => g.netRtg));
  const winNet = mean(winSlice.map((g) => g.netRtg));
  const netDelta = winNet - baseNet;

  if (Math.abs(netDelta) >= 3.2) {
    notes.push(
      `Giro en Net Rating reciente (${winSlice.length} PJ): firma ${formatSigned(
        winNet
      )} pts/100 pos. (${formatSigned(netDelta)} vs base), con OffRtg ${winOff.toFixed(
        1
      )} y DefRtg ${winDef.toFixed(1)}.`
    );
  }

  const basePace = mean(games.map((g) => g.pace));
  const winPace = mean(winSlice.map((g) => g.pace));
  const paceDelta = winPace - basePace;
  if (Math.abs(paceDelta) >= 2.2) {
    notes.push(
      paceDelta > 0
        ? `Aceleración de ritmo real (Pace): juega a ${winPace.toFixed(
            1
          )} posesiones/48m en el tramo reciente (${formatSigned(paceDelta)} sobre su media de ${basePace.toFixed(1)}).`
        : `Desaceleración táctica: baja a ${winPace.toFixed(
            1
          )} posesiones/48m (${formatSigned(paceDelta)} frente a su Pace base de ${basePace.toFixed(1)}).`
    );
  }

  if (team.advanced) {
    const adv = team.advanced;
    notes.push(
      `Cuatro Factores y Zona (NBA.com): ${adv.efgPct.toFixed(1)}% eFG · ${adv.orebPct.toFixed(
        1
      )}% OREB · ${adv.tovPct.toFixed(1)}% TOV · ${adv.ptsPaint.toFixed(
        1
      )} PTS en pintura/PJ.`
    );
  }

  const b2b = games.filter((g) => g.isBackToBack);
  if (b2b.length >= 2) {
    const b2bWins = b2b.filter((g) => g.result === 'W').length;
    const b2bNet = mean(b2b.map((g) => g.netRtg));
    notes.push(
      `Rendimiento en Back-to-Back: balance ${b2bWins}-${
        b2b.length - b2bWins
      } con Net Rating medio de ${formatSigned(b2bNet)} sin descanso.`
    );
  }

  return notes;
}

export function resolveEffectiveWindowSize(
  totalGames: number,
  windowSize: WindowSize
): number {
  if (totalGames <= 1) return totalGames;
  if (totalGames > windowSize) return windowSize;
  return Math.max(2, Math.min(totalGames - 1, Math.ceil(totalGames * 0.55)));
}

export function calcWeighted3Pct(games: PlayerGameLog[]): number {
  if (games.length === 0) return 0;
  let fg3m = 0;
  let fg3a = 0;
  for (let i = 0; i < games.length; i++) {
    fg3m += games[i].fg3m;
    fg3a += games[i].fg3a;
  }
  return fg3a > 0 ? (fg3m / fg3a) * 100 : 0;
}

export function calcWeightedTsPct(games: PlayerGameLog[]): number {
  if (games.length === 0) return 0;
  let pts = 0;
  let fga = 0;
  let fta = 0;
  for (let i = 0; i < games.length; i++) {
    pts += games[i].points;
    fga += games[i].fga;
    fta += games[i].fta;
  }
  const denom = 2 * (fga + 0.44 * fta);
  return denom > 0 ? (pts / denom) * 100 : 0;
}

export function calcWeightedEfgPct(games: PlayerGameLog[]): number {
  if (games.length === 0) return 0;
  let fgm = 0;
  let fg3m = 0;
  let fga = 0;
  for (let i = 0; i < games.length; i++) {
    fgm += games[i].fgm;
    fg3m += games[i].fg3m;
    fga += games[i].fga;
  }
  return fga > 0 ? ((fgm + 0.5 * fg3m) / fga) * 100 : 0;
}

function buildWindowStrip<T>(
  games: T[],
  calcSlice: (arr: T[]) => number
): WindowComparisonStrip {
  return {
    season: round1(calcSlice(games)),
    l3: round1(calcSlice(games.slice(0, Math.min(3, games.length)))),
    l5: round1(calcSlice(games.slice(0, Math.min(5, games.length)))),
    l10: round1(calcSlice(games.slice(0, Math.min(10, games.length)))),
  };
}

function pickBestStreakForEntity(
  streaksByEntity: Map<string, StreakEntry[]>,
  entityKey: string,
  preferredAxis?: TrendBreakoutAxis
): StreakEntry | null {
  const list = streaksByEntity.get(entityKey);
  if (!list || list.length === 0) return null;
  if (preferredAxis) {
    const axisMatch = list.find((s) => s.breakoutAxis === preferredAxis);
    if (axisMatch) return axisMatch;
  }
  return list[0];
}

export function detectTrendBreakouts(
  players: PlayerSummary[],
  settings: ThresholdSettings,
  activeStreaks: StreakEntry[] = []
): TrendBreakoutAlert[] {
  const alerts: TrendBreakoutAlert[] = [];
  const { windowSize, minZScore, minMinutes } = settings;
  const sensScale = Math.max(0.68, Math.min(1.55, minZScore / 1.2));

  const streaksByEntity = new Map<string, StreakEntry[]>();
  for (const st of activeStreaks) {
    if (st.entityType !== 'player') continue;
    const key = `player:${st.entityId}`;
    const bucket = streaksByEntity.get(key);
    if (bucket) bucket.push(st);
    else streaksByEntity.set(key, [st]);
  }

  for (const player of players) {
    const games = player.games;
    if (games.length < 3) continue;

    const effWinSize = resolveEffectiveWindowSize(games.length, windowSize);
    const winGames = games.slice(0, effWinSize);

    const baseMin = mean(games.map((g) => g.minutes));
    const winMin = mean(winGames.map((g) => g.minutes));
    // Allow players who meet minMinutes either across season OR in recent rotation expansion
    if (baseMin < minMinutes && winMin < minMinutes) continue;

    const minDelta = winMin - baseMin;
    const baseUsg = mean(games.map((g) => g.usgEst));
    const winUsg = mean(winGames.map((g) => g.usgEst));
    const usgDelta = winUsg - baseUsg;

    const baseFga = mean(games.map((g) => g.fga));
    const winFga = mean(winGames.map((g) => g.fga));
    const fgaDelta = winFga - baseFga;

    const baseTsa = mean(games.map((g) => g.fga + 0.44 * g.fta));
    const winTsa = mean(winGames.map((g) => g.fga + 0.44 * g.fta));

    // =========================================================================
    // AXIS 1: TIRO EXTERIOR (3P%, 3PM y Volumen 3PA)
    // =========================================================================
    const base3pa = mean(games.map((g) => g.fg3a));
    const win3pa = mean(winGames.map((g) => g.fg3a));
    const delta3pa = win3pa - base3pa;
    const win3paTotal = winGames.reduce((s, g) => s + g.fg3a, 0);
    const base3paTotal = games.reduce((s, g) => s + g.fg3a, 0);

    if (
      (base3pa >= 3.2 || win3pa >= 4.0) &&
      win3paTotal >= Math.max(8, effWinSize * 2.8) &&
      base3paTotal >= 12
    ) {
      const base3pm = mean(games.map((g) => g.fg3m));
      const win3pm = mean(winGames.map((g) => g.fg3m));
      const delta3pm = win3pm - base3pm;

      const base3Pct = calcWeighted3Pct(games);
      const win3Pct = calcWeighted3Pct(winGames);
      const delta3Pct = win3Pct - base3Pct;

      const sd3pm = Math.max(stdDev(games.map((g) => g.fg3m)), 0.9);
      const z3pm = delta3pm / sd3pm;

      const qual3Games = games.filter((g) => g.fg3a >= 3);
      const sd3Pct = Math.max(
        qual3Games.length >= 3 ? stdDev(qual3Games.map((g) => g.fg3Pct)) * 0.62 : 10.5,
        9.2
      );
      const z3Pct = delta3Pct / sd3Pct;

      const passesMakes =
        Math.abs(delta3pm) >= 1.15 * sensScale && Math.abs(z3pm) >= 0.95 * sensScale;
      const passesPct =
        Math.abs(delta3Pct) >= 9.5 * sensScale && Math.abs(delta3pm) >= 0.7;
      const passesVolShift =
        Math.abs(delta3pa) >= 2.2 * sensScale && Math.abs(delta3pm) >= 0.85;

      if (passesMakes || passesPct || passesVolShift) {
        const usePctPrimary =
          Math.abs(z3Pct) >= Math.abs(z3pm) * 1.08 && Math.abs(delta3Pct) >= 9.0;
        const primaryZ = usePctPrimary ? z3Pct : z3pm;
        const isPos = (usePctPrimary ? delta3Pct : delta3pm) >= 0;
        const absZ = Math.abs(primaryZ);
        const severity: TrendBreakoutAlert['severity'] =
          absZ >= 2.0 ? 'extreme' : absZ >= 1.45 ? 'high' : 'notable';

        let sustainabilityLabel = 'Cambio sostenido por volumen';
        let sustainabilityTone: TrendBreakoutAlert['sustainabilityTone'] = 'solid';
        if (isPos) {
          if (delta3pa >= 1.3) {
            sustainabilityLabel = `Luz verde exterior (${formatSigned(delta3pa, 1, ' 3PA')})`;
            sustainabilityTone = 'solid';
          } else if (delta3Pct >= 11.5) {
            sustainabilityLabel = 'Muñeca muy caliente (vigilar regresión)';
            sustainabilityTone = 'warning';
          } else {
            sustainabilityLabel = 'Alza sólida en el perímetro';
            sustainabilityTone = 'solid';
          }
        } else {
          if (delta3pa >= -0.8 && win3pa >= 4.0) {
            sustainabilityLabel = 'Sequía con volumen intacto (rebote probable)';
            sustainabilityTone = 'warning';
          } else {
            sustainabilityLabel = 'Frenazo en volumen y acierto triple';
            sustainabilityTone = 'negative';
          }
        }

        const matchedStreak = pickBestStreakForEntity(
          streaksByEntity,
          `player:${player.id}`,
          'exterior'
        );

        const baseVal = usePctPrimary ? base3Pct : base3pm;
        const winVal = usePctPrimary ? win3Pct : win3pm;
        const absDelta = winVal - baseVal;
        const pctDelta = (absDelta / Math.max(usePctPrimary ? 25 : 1.0, baseVal)) * 100;

        alerts.push({
          id: `brk-${player.id}-exterior`,
          playerId: player.id,
          playerName: player.name,
          teamAbbr: player.teamAbbr,
          position: player.position || '—',
          axis: 'exterior',
          axisLabel: 'Tiro Exterior',
          direction: isPos ? 'positive' : 'negative',
          severity,
          badgeLabel: isPos ? 'Explosión exterior' : 'Sequía exterior',
          metricKey: usePctPrimary ? 'fg3Pct' : 'fg3m',
          metricLabel: usePctPrimary ? 'Acierto Triple (3P%)' : 'Triples / PJ (3PM)',
          unit: usePctPrimary ? '%' : ' 3PM',
          decimals: 1,
          baselineAvg: round1(baseVal),
          windowAvg: round1(winVal),
          absDelta: round1(absDelta),
          pctDelta: round1(pctDelta),
          zScore: round1(primaryZ),
          breakoutScore: round1(absZ + Math.min(0.65, win3pa / 14)),
          sampleGames: effWinSize,
          baselineGames: games.length,
          windows: usePctPrimary
            ? buildWindowStrip(games, calcWeighted3Pct)
            : buildWindowStrip(games, (arr) => mean(arr.map((g) => g.fg3m))),
          secondaryLabel: `${win3pm.toFixed(1)}/${win3pa.toFixed(1)} 3PM-A (${win3Pct.toFixed(
            1
          )}%) · Base ${base3pm.toFixed(1)}/${base3pa.toFixed(1)} (${base3Pct.toFixed(1)}%)`,
          headlineSimple: isPos
            ? 'Racha encendida desde el triple'
            : 'Atasco reciente desde la línea de tres',
          detailSimple: isPos
            ? `Mete ${win3pm.toFixed(1)} triples por noche al ${win3Pct.toFixed(
                1
              )}% en sus últimos ${effWinSize} PJ (su media era ${base3pm.toFixed(
                1
              )} al ${base3Pct.toFixed(1)}%).`
            : `Cae a ${win3pm.toFixed(1)} triples por partido (${win3Pct.toFixed(
                1
              )}%) frente a ${base3pm.toFixed(1)} (${base3Pct.toFixed(1)}%) en la temporada.`,
          headlineAdvanced: isPos
            ? `Ruptura al alza en perímetro (${formatSigned(delta3Pct, 1, ' pp')} 3P% · ${formatSigned(
                delta3pa,
                1,
                ' 3PA'
              )})`
            : `Ruptura a la baja en perímetro (${formatSigned(delta3Pct, 1, ' pp')} 3P% · ${formatSigned(
                delta3pa,
                1,
                ' 3PA'
              )})`,
          detailAdvanced: `Pasa de ${base3pm.toFixed(1)}/${base3pa.toFixed(1)} (${base3Pct.toFixed(
            1
          )}%) a ${win3pm.toFixed(1)}/${win3pa.toFixed(1)} (${win3Pct.toFixed(
            1
          )}%) en ${effWinSize} PJ.`,
          sustainabilityLabel,
          sustainabilityTone,
          activeStreakLabel: matchedStreak ? matchedStreak.thresholdLabel : null,
          activeStreakCount: matchedStreak ? matchedStreak.count : 0,
        });
      }
    }

    // =========================================================================
    // AXIS 2: MINUTOS Y USO (MIN, USG%, TCI / TSA)
    // =========================================================================
    const sdMin = Math.max(stdDev(games.map((g) => g.minutes)), 2.5);
    const zMin = minDelta / sdMin;
    const sdUsg = Math.max(stdDev(games.map((g) => g.usgEst)), 3.1);
    const zUsg = usgDelta / sdUsg;

    const passesMinShift =
      Math.abs(minDelta) >= 3.8 * sensScale && Math.abs(zMin) >= 0.95 * sensScale;
    const passesUsgShift =
      (baseUsg >= 13 || winUsg >= 18) &&
      Math.abs(usgDelta) >= 3.6 * sensScale &&
      Math.abs(zUsg) >= 0.92 * sensScale;
    const passesDualRoleShift =
      (minDelta >= 2.6 * sensScale &&
        (usgDelta >= 2.4 * sensScale || fgaDelta >= 2.2 * sensScale)) ||
      (minDelta <= -2.6 * sensScale &&
        (usgDelta <= -2.4 * sensScale || fgaDelta <= -2.2 * sensScale));

    if (passesMinShift || passesUsgShift || passesDualRoleShift) {
      const useUsgPrimary =
        passesUsgShift && Math.abs(zUsg) >= Math.abs(zMin) * 0.98;
      const primaryZ = useUsgPrimary ? zUsg : zMin;
      const isPos = (useUsgPrimary ? usgDelta : minDelta) >= 0;
      const absZ = Math.max(Math.abs(zMin), Math.abs(zUsg));
      const severity: TrendBreakoutAlert['severity'] =
        absZ >= 2.0 ? 'extreme' : absZ >= 1.45 ? 'high' : 'notable';

      const baseVal = useUsgPrimary ? baseUsg : baseMin;
      const winVal = useUsgPrimary ? winUsg : winMin;
      const absDelta = winVal - baseVal;
      const pctDelta = (absDelta / Math.max(12, baseVal)) * 100;

      const matchedStreak = pickBestStreakForEntity(
        streaksByEntity,
        `player:${player.id}`,
        'minutes_usage'
      );

      let sustainabilityLabel = isPos
        ? `Expansión estructural (${formatSigned(fgaDelta, 1, ' TCI')})`
        : `Contracción de rol (${formatSigned(fgaDelta, 1, ' TCI')})`;
      const sustainabilityTone: TrendBreakoutAlert['sustainabilityTone'] = isPos
        ? 'solid'
        : 'negative';

      if (isPos && minDelta >= 3.0 && usgDelta >= 2.2) {
        sustainabilityLabel = 'Doble salto: más minutos y más balón';
      } else if (!isPos && minDelta <= -3.0 && usgDelta <= -2.0) {
        sustainabilityLabel = 'Pierde minutos y cuota de tiros';
      }

      alerts.push({
        id: `brk-${player.id}-minutes_usage`,
        playerId: player.id,
        playerName: player.name,
        teamAbbr: player.teamAbbr,
        position: player.position || '—',
        axis: 'minutes_usage',
        axisLabel: 'Minutos y Uso',
        direction: isPos ? 'positive' : 'negative',
        severity,
        badgeLabel: isPos ? 'Salto de rol y uso' : 'Recorte de rol/uso',
        metricKey: useUsgPrimary ? 'usgEst' : 'minutes',
        metricLabel: useUsgPrimary ? 'Uso Ofensivo (USG%)' : 'Minutos (MIN)',
        unit: useUsgPrimary ? '%' : ' MIN',
        decimals: 1,
        baselineAvg: round1(baseVal),
        windowAvg: round1(winVal),
        absDelta: round1(absDelta),
        pctDelta: round1(pctDelta),
        zScore: round1(primaryZ),
        breakoutScore: round1(absZ + (Math.abs(fgaDelta) >= 2.5 ? 0.45 : 0.15)),
        sampleGames: effWinSize,
        baselineGames: games.length,
        windows: useUsgPrimary
          ? buildWindowStrip(games, (arr) => mean(arr.map((g) => g.usgEst)))
          : buildWindowStrip(games, (arr) => mean(arr.map((g) => g.minutes))),
        secondaryLabel: `${winMin.toFixed(1)} MIN (${formatSigned(
          minDelta,
          1
        )}) · ${winUsg.toFixed(1)}% USG (${formatSigned(
          usgDelta,
          1,
          ' pp'
        )}) · ${winFga.toFixed(1)} TCI`,
        headlineSimple: isPos
          ? 'Gana peso claro en pista y en ataque'
          : 'Pierde minutos o protagonismo con balón',
        detailSimple: isPos
          ? `Juega ${winMin.toFixed(1)} min (${formatSigned(
              minDelta,
              1
            )}) y lanza ${winFga.toFixed(1)} tiros por noche en sus últimos ${effWinSize} PJ.`
          : `Baja a ${winMin.toFixed(1)} min (${formatSigned(
              minDelta,
              1
            )}) y ${winFga.toFixed(1)} tiros intentados en el tramo reciente.`,
        headlineAdvanced: isPos
          ? `Expansión de rotación/uso (${formatSigned(minDelta, 1, ' MIN')} · ${formatSigned(
              usgDelta,
              1,
              ' pp USG'
            )})`
          : `Contracción de rotación/uso (${formatSigned(minDelta, 1, ' MIN')} · ${formatSigned(
              usgDelta,
              1,
              ' pp USG'
            )})`,
        detailAdvanced: `Promedia ${winMin.toFixed(1)} MIN, ${winUsg.toFixed(
          1
        )}% USG y ${winFga.toFixed(1)} FGA frente a ${baseMin.toFixed(
          1
        )} MIN / ${baseUsg.toFixed(1)}% USG base.`,
        sustainabilityLabel,
        sustainabilityTone,
        activeStreakLabel: matchedStreak ? matchedStreak.thresholdLabel : null,
        activeStreakCount: matchedStreak ? matchedStreak.count : 0,
      });
    }

    // =========================================================================
    // AXIS 3: EFICIENCIA (TS%, eFG% y Conversión anotadora)
    // =========================================================================
    const winTsaSum = winGames.reduce((s, g) => s + g.fga + 0.44 * g.fta, 0);
    if (
      (baseTsa >= 7.5 || winTsa >= 8.5) &&
      winTsaSum >= Math.max(20, effWinSize * 7.2)
    ) {
      const baseTs = calcWeightedTsPct(games);
      const winTs = calcWeightedTsPct(winGames);
      const tsDelta = winTs - baseTs;

      const baseEfg = calcWeightedEfgPct(games);
      const winEfg = calcWeightedEfgPct(winGames);
      const efgDelta = winEfg - baseEfg;

      const qualTsGames = games.filter((g) => g.fga + 0.44 * g.fta >= 5);
      const sdTs = Math.max(
        qualTsGames.length >= 3 ? stdDev(qualTsGames.map((g) => g.tsPct)) * 0.72 : 7.5,
        6.8
      );
      const zTs = tsDelta / sdTs;

      const passesTs =
        Math.abs(tsDelta) >= 7.2 * sensScale && Math.abs(zTs) >= 0.9 * sensScale;
      const passesEfg =
        Math.abs(efgDelta) >= 7.8 * sensScale && Math.abs(tsDelta) >= 5.5;

      if (passesTs || passesEfg) {
        const isPos = tsDelta >= 0;
        const absZ = Math.abs(zTs);
        const severity: TrendBreakoutAlert['severity'] =
          absZ >= 2.0 ? 'extreme' : absZ >= 1.45 ? 'high' : 'notable';

        let sustainabilityLabel = 'Cambio en selección de tiro';
        let sustainabilityTone: TrendBreakoutAlert['sustainabilityTone'] = 'warning';
        if (isPos) {
          if (usgDelta >= 1.5 || minDelta >= 2.2) {
            sustainabilityLabel = 'Eficiencia alta asumiendo más volumen';
            sustainabilityTone = 'solid';
          } else {
            sustainabilityLabel = 'Varianza alta en tiro (vigilar regresión)';
            sustainabilityTone = 'warning';
          }
        } else {
          if (usgDelta >= -1.2 && minDelta >= -1.5) {
            sustainabilityLabel = 'Mantiene rol intacto (candidato a rebote)';
            sustainabilityTone = 'warning';
          } else {
            sustainabilityLabel = 'Caída conjunta de eficiencia y peso ofensivo';
            sustainabilityTone = 'negative';
          }
        }

        const matchedStreak = pickBestStreakForEntity(
          streaksByEntity,
          `player:${player.id}`,
          'efficiency'
        );

        const winGmSc = mean(winGames.map((g) => g.gameScore));
        const baseGmSc = mean(games.map((g) => g.gameScore));
        const pctDelta = (tsDelta / Math.max(38, baseTs)) * 100;

        alerts.push({
          id: `brk-${player.id}-efficiency`,
          playerId: player.id,
          playerName: player.name,
          teamAbbr: player.teamAbbr,
          position: player.position || '—',
          axis: 'efficiency',
          axisLabel: 'Eficiencia',
          direction: isPos ? 'positive' : 'negative',
          severity,
          badgeLabel: isPos ? 'Pico de eficiencia' : 'Bache de eficiencia',
          metricKey: 'tsPct',
          metricLabel: 'Tiro Verdadero (TS%)',
          unit: '%',
          decimals: 1,
          baselineAvg: round1(baseTs),
          windowAvg: round1(winTs),
          absDelta: round1(tsDelta),
          pctDelta: round1(pctDelta),
          zScore: round1(zTs),
          breakoutScore: round1(absZ + Math.min(0.55, winTsa / 32)),
          sampleGames: effWinSize,
          baselineGames: games.length,
          windows: buildWindowStrip(games, calcWeightedTsPct),
          secondaryLabel: `eFG% ${winEfg.toFixed(1)}% (${formatSigned(
            efgDelta,
            1,
            ' pp'
          )}) · GmSc ${winGmSc.toFixed(1)} (${formatSigned(
            winGmSc - baseGmSc,
            1
          )}) · ${winTsa.toFixed(1)} TSA`,
          headlineSimple: isPos
            ? 'Estado de gracia convirtiendo sus tiros'
            : 'Mala racha de puntería global',
          detailSimple: isPos
            ? `Sube al ${winTs.toFixed(1)}% de acierto real (TS%) en sus últimos ${effWinSize} PJ frente al ${baseTs.toFixed(
                1
              )}% de su temporada.`
            : `Baja al ${winTs.toFixed(1)}% de acierto real (TS%) en sus últimos ${effWinSize} PJ (su media habitual es ${baseTs.toFixed(
                1
              )}%).`,
          headlineAdvanced: isPos
            ? `Pico de eficiencia verdadera (${formatSigned(tsDelta, 1, ' pp')} TS% · ${formatSigned(
                efgDelta,
                1,
                ' pp'
              )} eFG%)`
            : `Regresión negativa de eficiencia (${formatSigned(tsDelta, 1, ' pp')} TS% · ${formatSigned(
                efgDelta,
                1,
                ' pp'
              )} eFG%)`,
          detailAdvanced: `Firma ${winTs.toFixed(1)}% TS y ${winEfg.toFixed(
            1
          )}% eFG sobre ${winTsa.toFixed(1)} posesiones de tiro/PJ (base ${baseTs.toFixed(
            1
          )}% TS).`,
          sustainabilityLabel,
          sustainabilityTone,
          activeStreakLabel: matchedStreak ? matchedStreak.thresholdLabel : null,
          activeStreakCount: matchedStreak ? matchedStreak.count : 0,
        });
      }
    }
  }

  return alerts.sort((a, b) => b.breakoutScore - a.breakoutScore);
}

export function detectAnomalies(
  players: PlayerSummary[],
  teams: TeamSummary[],
  settings: ThresholdSettings,
  activeStreaks: StreakEntry[] = []
): AnomalySignal[] {
  const signals: AnomalySignal[] = [];
  const { windowSize, minZScore, minPctDelta, minMinutes } = settings;

  const streaksByEntity = new Map<string, StreakEntry[]>();
  for (const st of activeStreaks) {
    const key = `${st.entityType}:${st.entityId}`;
    const bucket = streaksByEntity.get(key);
    if (bucket) bucket.push(st);
    else streaksByEntity.set(key, [st]);
  }

  // 1. Player anomalies (Basic Production + Exterior Shooting + Role/Usage + Efficiency)
  for (const player of players) {
    const games = player.games;
    if (games.length < 3) continue;

    const effWinSize = resolveEffectiveWindowSize(games.length, windowSize);
    const winGames = games.slice(0, effWinSize);

    const avgMin = mean(games.map((g) => g.minutes));
    const winMin = mean(winGames.map((g) => g.minutes));
    if (avgMin < minMinutes && winMin < minMinutes) continue;

    const takeaways = computePlayerTakeaways(player, windowSize);
    const subtitle = `${player.teamAbbr} · ${player.position} · Base ${games.length} PJ`;
    const entityStreakKey = `player:${player.id}`;
    const generalStreak = pickBestStreakForEntity(streaksByEntity, entityStreakKey);

    const minDelta = winMin - avgMin;
    const baseFga = mean(games.map((g) => g.fga));
    const winFga = mean(winGames.map((g) => g.fga));
    const fgaDelta = winFga - baseFga;

    const baseUsg = mean(games.map((g) => g.usgEst));
    const winUsg = mean(winGames.map((g) => g.usgEst));
    const usgDelta = winUsg - baseUsg;

    const baseTs = calcWeightedTsPct(games);
    const winTs = calcWeightedTsPct(winGames);
    const tsDelta = winTs - baseTs;

    // A) Primary Boxscore & Game Score impact outliers
    const metricsToCheck: Array<{
      key: 'points' | 'rebounds' | 'assists' | 'pra' | 'gameScore';
      label: string;
      minBase: number;
      minAbsDelta: number;
    }> = [
      { key: 'points', label: 'Puntos (PTS)', minBase: 10, minAbsDelta: 3.5 },
      { key: 'rebounds', label: 'Rebotes (REB)', minBase: 4.5, minAbsDelta: 2.0 },
      { key: 'assists', label: 'Asistencias (AST)', minBase: 3.5, minAbsDelta: 1.8 },
      { key: 'pra', label: 'PTS+REB+AST', minBase: 18, minAbsDelta: 5.0 },
      { key: 'gameScore', label: 'Valoración (GmSc)', minBase: 9.5, minAbsDelta: 3.5 },
    ];

    let bestCompositeSignal: AnomalySignal | null = null;

    for (const m of metricsToCheck) {
      const series = games.map((g) => g[m.key]);
      const base = mean(series);
      if (base < m.minBase) continue;
      const sd = Math.max(stdDev(series), base * 0.13);
      const winVal = mean(winGames.map((g) => g[m.key]));
      const absDelta = winVal - base;
      if (Math.abs(absDelta) < m.minAbsDelta) continue;
      const pctDelta = (absDelta / base) * 100;
      const zScore = absDelta / sd;

      const passesThreshold =
        Math.abs(zScore) >= minZScore && Math.abs(pctDelta) >= minPctDelta * 0.78;
      if (!passesThreshold) continue;

      const isPositive = absDelta > 0;
      let sustainabilityLabel = isPositive
        ? 'Respaldado por uso y volumen'
        : 'Caída de producción';
      let sustainabilityTone: 'solid' | 'warning' | 'negative' = isPositive
        ? 'solid'
        : 'negative';

      if (isPositive && minDelta < 1.2 && usgDelta < 1.5 && tsDelta >= 8.0) {
        sustainabilityLabel = 'Inflado por TS% alto (vigilar regresión)';
        sustainabilityTone = 'warning';
      } else if (!isPositive && minDelta > -1.2 && usgDelta > -1.5 && tsDelta <= -8.0) {
        sustainabilityLabel = 'Bache de tiro con mismo Uso (rebote)';
        sustainabilityTone = 'warning';
      } else if (isPositive && (minDelta >= 3.0 || usgDelta >= 3.2 || fgaDelta >= 2.5)) {
        sustainabilityLabel = `Sólido (${formatSigned(usgDelta, 1, '% USG')} / ${formatSigned(
          minDelta,
          1,
          ' MIN'
        )})`;
        sustainabilityTone = 'solid';
      }

      const candidate: AnomalySignal = {
        id: `player-${player.id}-${m.key}`,
        entityType: 'player',
        entityId: player.id,
        entityName: player.name,
        subtitle,
        teamAbbr: player.teamAbbr,
        category: m.key === 'gameScore' ? 'advanced_shift' : isPositive ? 'surge' : 'slump',
        categoryLabel:
          m.key === 'gameScore'
            ? isPositive
              ? 'Pico impacto global GmSc'
              : 'Caída impacto global GmSc'
            : isPositive
            ? 'Explosión estadística'
            : 'Bajón acusado',
        metricKey: m.key,
        metricLabel: m.label,
        baselineAvg: round1(base),
        windowAvg: round1(winVal),
        absDelta: round1(absDelta),
        pctDelta: round1(pctDelta),
        zScore: round1(zScore),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel,
        sustainabilityTone,
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g[m.key]))),
        activeStreakLabel: generalStreak ? generalStreak.thresholdLabel : null,
        activeStreakCount: generalStreak ? generalStreak.count : 0,
      };

      if (m.key === 'points' || m.key === 'rebounds' || m.key === 'assists') {
        signals.push(candidate);
      } else if (
        !bestCompositeSignal ||
        Math.abs(candidate.zScore) > Math.abs(bestCompositeSignal.zScore)
      ) {
        bestCompositeSignal = candidate;
      }
    }

    if (bestCompositeSignal) {
      signals.push(bestCompositeSignal);
    }

    // B) Usage Rate (USG%), Minutes (MIN), Field Goal Attempts (FGA) & Free Throw Attempts (FTA)
    const usgSeries = games.map((g) => g.usgEst);
    const usgSd = Math.max(stdDev(usgSeries), 3.2);
    const usgZ = usgDelta / usgSd;
    const usgPctChange = (usgDelta / Math.max(12, baseUsg)) * 100;
    const roleStreak = pickBestStreakForEntity(
      streaksByEntity,
      entityStreakKey,
      'minutes_usage'
    );

    if (
      baseUsg >= 14 &&
      Math.abs(usgDelta) >= 4.0 &&
      (Math.abs(usgZ) >= minZScore * 0.9 || Math.abs(usgPctChange) >= minPctDelta * 0.95)
    ) {
      signals.push({
        id: `player-${player.id}-usg`,
        entityType: 'player',
        entityId: player.id,
        entityName: player.name,
        subtitle,
        teamAbbr: player.teamAbbr,
        category: 'role_shift',
        categoryLabel: usgDelta > 0 ? 'Salto en Uso de balón' : 'Pérdida de Uso ofensivo',
        metricKey: 'usgEst',
        metricLabel: 'Uso Ofensivo (USG%)',
        unit: '%',
        baselineAvg: round1(baseUsg),
        windowAvg: round1(winUsg),
        absDelta: round1(usgDelta),
        pctDelta: round1(usgPctChange),
        zScore: round1(usgZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          usgDelta > 0
            ? `Absorbe ${formatSigned(fgaDelta)} tiros/PJ (${formatSigned(minDelta, 1, ' MIN')})`
            : `Cede ${formatSigned(fgaDelta)} tiros/PJ (${formatSigned(minDelta, 1, ' MIN')})`,
        sustainabilityTone: usgDelta > 0 ? 'solid' : 'negative',
        contextNote: takeaways[0] || '',
        takeaways,
        breakoutAxis: 'minutes_usage',
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.usgEst))),
        activeStreakLabel: roleStreak ? roleStreak.thresholdLabel : null,
        activeStreakCount: roleStreak ? roleStreak.count : 0,
      });
    }

    // B2) Minutes (independent from USG% so "Minutos" filter captures every rotation shift)
    const minSeries = games.map((g) => g.minutes);
    const minSd = Math.max(stdDev(minSeries), 2.5);
    const minZ = minDelta / minSd;
    const minPct = (minDelta / Math.max(1, avgMin)) * 100;
    if (
      Math.abs(minDelta) >= 4.2 &&
      (Math.abs(minZ) >= minZScore * 0.9 || Math.abs(minPct) >= minPctDelta * 0.88)
    ) {
      signals.push({
        id: `player-${player.id}-minutes`,
        entityType: 'player',
        entityId: player.id,
        entityName: player.name,
        subtitle,
        teamAbbr: player.teamAbbr,
        category: 'role_shift',
        categoryLabel: minDelta > 0 ? 'Aumento de minutos' : 'Recorte de minutos',
        metricKey: 'minutes',
        metricLabel: 'Minutos (MIN)',
        unit: ' MIN',
        baselineAvg: round1(avgMin),
        windowAvg: round1(winMin),
        absDelta: round1(minDelta),
        pctDelta: round1(minPct),
        zScore: round1(minZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          minDelta > 0
            ? `Uso ${formatSigned(usgDelta, 1, '% USG')} · ${formatSigned(fgaDelta, 1, ' TCI')}`
            : 'Recorte de rotación',
        sustainabilityTone: minDelta > 0 ? 'solid' : 'negative',
        contextNote: takeaways[0] || '',
        takeaways,
        breakoutAxis: 'minutes_usage',
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.minutes))),
        activeStreakLabel: roleStreak ? roleStreak.thresholdLabel : null,
        activeStreakCount: roleStreak ? roleStreak.count : 0,
      });
    }

    // B3) Field Goal Attempts (Tiros intentados — FGA)
    const fgaSeries = games.map((g) => g.fga);
    const fgaSd = Math.max(stdDev(fgaSeries), 2.1);
    const fgaZ = fgaDelta / fgaSd;
    const fgaPct = (fgaDelta / Math.max(4, baseFga)) * 100;
    if (
      (baseFga >= 6.5 || winFga >= 8.0) &&
      Math.abs(fgaDelta) >= 2.8 &&
      Math.abs(fgaZ) >= minZScore * 0.9
    ) {
      signals.push({
        id: `player-${player.id}-fga`,
        entityType: 'player',
        entityId: player.id,
        entityName: player.name,
        subtitle,
        teamAbbr: player.teamAbbr,
        category: 'role_shift',
        categoryLabel:
          fgaDelta > 0 ? 'Más volumen de tiro (TCI)' : 'Menos volumen de tiro (TCI)',
        metricKey: 'fga',
        metricLabel: 'Tiros intentados (TCI)',
        unit: ' TCI',
        baselineAvg: round1(baseFga),
        windowAvg: round1(winFga),
        absDelta: round1(fgaDelta),
        pctDelta: round1(fgaPct),
        zScore: round1(fgaZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          fgaDelta > 0
            ? `Asume más lanzamientos (${formatSigned(minDelta, 1, ' MIN')})`
            : `Reduce lanzamientos (${formatSigned(minDelta, 1, ' MIN')})`,
        sustainabilityTone: fgaDelta > 0 ? 'solid' : 'negative',
        contextNote: takeaways[0] || '',
        takeaways,
        breakoutAxis: 'minutes_usage',
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.fga))),
        activeStreakLabel: roleStreak ? roleStreak.thresholdLabel : null,
        activeStreakCount: roleStreak ? roleStreak.count : 0,
      });
    }

    // B4) Free Throw Attempts (Tiros libres intentados — FTA)
    const baseFta = mean(games.map((g) => g.fta));
    const winFta = mean(winGames.map((g) => g.fta));
    const ftaDelta = winFta - baseFta;
    const ftaSd = Math.max(stdDev(games.map((g) => g.fta)), 1.5);
    const ftaZ = ftaDelta / ftaSd;
    const ftaPct = (ftaDelta / Math.max(1.5, baseFta)) * 100;
    if (
      (baseFta >= 2.5 || winFta >= 3.8) &&
      Math.abs(ftaDelta) >= 1.9 &&
      Math.abs(ftaZ) >= minZScore * 0.95
    ) {
      signals.push({
        id: `player-${player.id}-fta`,
        entityType: 'player',
        entityId: player.id,
        entityName: player.name,
        subtitle,
        teamAbbr: player.teamAbbr,
        category: ftaDelta > 0 ? 'surge' : 'slump',
        categoryLabel:
          ftaDelta > 0 ? 'Más viajes a la línea (TL)' : 'Menos tiros libres (TL)',
        metricKey: 'fta',
        metricLabel: 'Tiros libres intentados (TLI)',
        unit: ' TLI',
        baselineAvg: round1(baseFta),
        windowAvg: round1(winFta),
        absDelta: round1(ftaDelta),
        pctDelta: round1(ftaPct),
        zScore: round1(ftaZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          ftaDelta > 0 ? 'Agresividad atacando el aro' : 'Menor generación de faltas',
        sustainabilityTone: ftaDelta > 0 ? 'solid' : 'warning',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.fta))),
        activeStreakLabel: generalStreak ? generalStreak.thresholdLabel : null,
        activeStreakCount: generalStreak ? generalStreak.count : 0,
      });
    }

    // C) Exterior 3-Point Shooting Divergence (3PM / 3P% with real volume guard)
    const base3pa = mean(games.map((g) => g.fg3a));
    const win3pa = mean(winGames.map((g) => g.fg3a));
    const win3paSum = winGames.reduce((s, g) => s + g.fg3a, 0);
    if (
      (base3pa >= 3.5 || win3pa >= 4.5) &&
      win3paSum >= Math.max(9, effWinSize * 3.0)
    ) {
      const base3pm = mean(games.map((g) => g.fg3m));
      const win3pm = mean(winGames.map((g) => g.fg3m));
      const delta3pm = win3pm - base3pm;
      const base3Pct = calcWeighted3Pct(games);
      const win3Pct = calcWeighted3Pct(winGames);
      const delta3Pct = win3Pct - base3Pct;
      const z3pm = delta3pm / Math.max(stdDev(games.map((g) => g.fg3m)), 0.95);
      const z3Pct = delta3Pct / 10.2;
      const extStreak = pickBestStreakForEntity(
        streaksByEntity,
        entityStreakKey,
        'exterior'
      );

      if (
        Math.abs(delta3Pct) >= Math.max(10.0, minPctDelta * 0.62) &&
        Math.abs(delta3pm) >= 0.8 &&
        Math.abs(z3Pct) >= minZScore * 0.85
      ) {
        signals.push({
          id: `player-${player.id}-fg3Pct`,
          entityType: 'player',
          entityId: player.id,
          entityName: player.name,
          subtitle,
          teamAbbr: player.teamAbbr,
          category: 'exterior_shift',
          categoryLabel:
            delta3Pct > 0 ? 'Ruptura en Tiro Exterior' : 'Sequía en Tiro Exterior',
          metricKey: 'fg3Pct',
          metricLabel: 'Acierto Triple (3P%)',
          unit: '%',
          baselineAvg: round1(base3Pct),
          windowAvg: round1(win3Pct),
          absDelta: round1(delta3Pct),
          pctDelta: round1((delta3Pct / Math.max(25, base3Pct)) * 100),
          zScore: round1(z3Pct),
          sampleGames: effWinSize,
          baselineGames: games.length,
          sustainabilityLabel:
            delta3Pct > 0
              ? win3pa - base3pa >= 1.3
                ? `Luz verde (${win3pm.toFixed(1)}/${win3pa.toFixed(1)} 3PM-A)`
                : `Racha caliente (${win3pm.toFixed(1)}/${win3pa.toFixed(1)} 3PM-A)`
              : win3pa >= base3pa - 0.8
              ? `Mantiene ${win3pa.toFixed(1)} 3PA/PJ (rebote)`
              : 'Caída de volumen exterior',
          sustainabilityTone:
            delta3Pct > 0 && win3pa - base3pa >= 1.3 ? 'solid' : 'warning',
          contextNote: `Convierte ${win3pm.toFixed(1)} de ${win3pa.toFixed(
            1
          )} triples/PJ frente a ${base3pm.toFixed(1)} de ${base3pa.toFixed(1)} en su base.`,
          takeaways,
          breakoutAxis: 'exterior',
          windows: buildWindowStrip(games, calcWeighted3Pct),
          activeStreakLabel: extStreak ? extStreak.thresholdLabel : null,
          activeStreakCount: extStreak ? extStreak.count : 0,
        });
      } else if (
        Math.abs(delta3pm) >= 1.25 &&
        Math.abs(z3pm) >= minZScore * 0.92
      ) {
        signals.push({
          id: `player-${player.id}-fg3m`,
          entityType: 'player',
          entityId: player.id,
          entityName: player.name,
          subtitle,
          teamAbbr: player.teamAbbr,
          category: 'exterior_shift',
          categoryLabel:
            delta3pm > 0 ? 'Explosión de Triples (3PM)' : 'Bajón de Triples (3PM)',
          metricKey: 'fg3m',
          metricLabel: 'Triples Anotados (3PM)',
          unit: ' 3PM',
          baselineAvg: round1(base3pm),
          windowAvg: round1(win3pm),
          absDelta: round1(delta3pm),
          pctDelta: round1((delta3pm / Math.max(1.0, base3pm)) * 100),
          zScore: round1(z3pm),
          sampleGames: effWinSize,
          baselineGames: games.length,
          sustainabilityLabel: `${win3Pct.toFixed(1)}% 3P sobre ${win3pa.toFixed(
            1
          )} 3PA/PJ`,
          sustainabilityTone: delta3pm > 0 ? 'solid' : 'negative',
          contextNote: takeaways[0] || '',
          takeaways,
          breakoutAxis: 'exterior',
          windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.fg3m))),
          activeStreakLabel: extStreak ? extStreak.thresholdLabel : null,
          activeStreakCount: extStreak ? extStreak.count : 0,
        });
      }
    }

    // D) True Shooting (TS%) Efficiency Divergence (weighted across window)
    const winTsaSum = winGames.reduce((s, g) => s + g.fga + 0.44 * g.fta, 0);
    if (winTsaSum >= Math.max(20, effWinSize * 7.2) && games.length >= 3) {
      if (Math.abs(tsDelta) >= Math.max(8.2, minPctDelta * 0.55)) {
        const tsZ = tsDelta / Math.max(stdDev(games.map((g) => g.tsPct)) * 0.78, 7.2);
        if (Math.abs(tsZ) >= minZScore * 0.85) {
          const effStreak = pickBestStreakForEntity(
            streaksByEntity,
            entityStreakKey,
            'efficiency'
          );
          signals.push({
            id: `player-${player.id}-tsPct`,
            entityType: 'player',
            entityId: player.id,
            entityName: player.name,
            subtitle,
            teamAbbr: player.teamAbbr,
            category: 'shooting_variance',
            categoryLabel:
              tsDelta > 0 ? 'Fiebre de eficiencia TS%' : 'Hundimiento en TS%',
            metricKey: 'tsPct',
            metricLabel: 'Tiro Verdadero (TS%)',
            unit: '%',
            baselineAvg: round1(baseTs),
            windowAvg: round1(winTs),
            absDelta: round1(tsDelta),
            pctDelta: round1((tsDelta / Math.max(35, baseTs)) * 100),
            zScore: round1(tsZ),
            sampleGames: effWinSize,
            baselineGames: games.length,
            sustainabilityLabel:
              tsDelta > 0
                ? usgDelta >= 1.5
                  ? 'Eficiencia + más volumen'
                  : 'Varianza alta (probable regresión)'
                : usgDelta >= -1.2
                ? 'Candidato a rebote de acierto'
                : 'Caída de eficiencia y uso',
            sustainabilityTone:
              tsDelta > 0 && usgDelta >= 1.5 ? 'solid' : 'warning',
            contextNote: takeaways[0] || '',
            takeaways,
            breakoutAxis: 'efficiency',
            windows: buildWindowStrip(games, calcWeightedTsPct),
            activeStreakLabel: effStreak ? effStreak.thresholdLabel : null,
            activeStreakCount: effStreak ? effStreak.count : 0,
          });
        }
      }
    }

    // D2) Field Goal Percentage (FG% — weighted across window, available in Simple & Advanced)
    const calcWeightedFgPct = (arr: PlayerGameLog[]) => {
      const made = arr.reduce((s, g) => s + g.fgm, 0);
      const att = arr.reduce((s, g) => s + g.fga, 0);
      return att > 0 ? (made / att) * 100 : mean(arr.map((g) => g.fgPct));
    };
    const winFgaSum = winGames.reduce((s, g) => s + g.fga, 0);
    if (winFgaSum >= Math.max(18, effWinSize * 6.5) && games.length >= 3) {
      const baseFgPct = calcWeightedFgPct(games);
      const winFgPct = calcWeightedFgPct(winGames);
      const fgPctDelta = winFgPct - baseFgPct;
      if (Math.abs(fgPctDelta) >= Math.max(8.5, minPctDelta * 0.55)) {
        const fgPctZ =
          fgPctDelta / Math.max(stdDev(games.map((g) => g.fgPct)) * 0.78, 7.5);
        if (Math.abs(fgPctZ) >= minZScore * 0.9) {
          signals.push({
            id: `player-${player.id}-fgPct`,
            entityType: 'player',
            entityId: player.id,
            entityName: player.name,
            subtitle,
            teamAbbr: player.teamAbbr,
            category: 'shooting_variance',
            categoryLabel:
              fgPctDelta > 0 ? 'Racha de acierto (TC%)' : 'Bajón de acierto (TC%)',
            metricKey: 'fgPct',
            metricLabel: 'Acierto de campo (TC%)',
            unit: '%',
            baselineAvg: round1(baseFgPct),
            windowAvg: round1(winFgPct),
            absDelta: round1(fgPctDelta),
            pctDelta: round1((fgPctDelta / Math.max(30, baseFgPct)) * 100),
            zScore: round1(fgPctZ),
            sampleGames: effWinSize,
            baselineGames: games.length,
            sustainabilityLabel:
              fgPctDelta > 0
                ? `${winFga.toFixed(1)} TCI/PJ con mano caliente`
                : `${winFga.toFixed(1)} TCI/PJ con bache de puntería`,
            sustainabilityTone: 'warning',
            contextNote: takeaways[0] || '',
            takeaways,
            breakoutAxis: 'efficiency',
            windows: buildWindowStrip(games, calcWeightedFgPct),
            activeStreakLabel: generalStreak ? generalStreak.thresholdLabel : null,
            activeStreakCount: generalStreak ? generalStreak.count : 0,
          });
        }
      }
    }

    // E) Defense (Steals & Blocks) and Turnovers
    const baseStl = mean(games.map((g) => g.steals));
    const winStl = mean(winGames.map((g) => g.steals));
    const stlDelta = winStl - baseStl;
    const stlZ = stlDelta / Math.max(stdDev(games.map((g) => g.steals)), 0.72);
    if (
      (baseStl >= 0.9 || winStl >= 1.8) &&
      Math.abs(stlDelta) >= 0.9 &&
      Math.abs(stlZ) >= minZScore
    ) {
      signals.push({
        id: `player-${player.id}-steals`,
        entityType: 'player',
        entityId: player.id,
        entityName: player.name,
        subtitle,
        teamAbbr: player.teamAbbr,
        category: stlDelta > 0 ? 'surge' : 'slump',
        categoryLabel:
          stlDelta > 0 ? 'Pico defensivo en robos' : 'Bajada en robos de balón',
        metricKey: 'steals',
        metricLabel: 'Robos (ROB)',
        unit: ' ROB',
        baselineAvg: round1(baseStl),
        windowAvg: round1(winStl),
        absDelta: round1(stlDelta),
        pctDelta: round1((stlDelta / Math.max(0.5, baseStl)) * 100),
        zScore: round1(stlZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          stlDelta > 0 ? 'Actividad en líneas de pase' : 'Menor actividad defensiva',
        sustainabilityTone: stlDelta > 0 ? 'solid' : 'warning',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.steals))),
        activeStreakLabel: generalStreak ? generalStreak.thresholdLabel : null,
        activeStreakCount: generalStreak ? generalStreak.count : 0,
      });
    }

    const baseBlk = mean(games.map((g) => g.blocks));
    const winBlk = mean(winGames.map((g) => g.blocks));
    const blkDelta = winBlk - baseBlk;
    const blkZ = blkDelta / Math.max(stdDev(games.map((g) => g.blocks)), 0.7);
    if (
      (baseBlk >= 0.8 || winBlk >= 1.6) &&
      Math.abs(blkDelta) >= 0.85 &&
      Math.abs(blkZ) >= minZScore
    ) {
      signals.push({
        id: `player-${player.id}-blocks`,
        entityType: 'player',
        entityId: player.id,
        entityName: player.name,
        subtitle,
        teamAbbr: player.teamAbbr,
        category: blkDelta > 0 ? 'surge' : 'slump',
        categoryLabel:
          blkDelta > 0 ? 'Protección del aro (Tapones)' : 'Menor intimidación (Tapones)',
        metricKey: 'blocks',
        metricLabel: 'Tapones (TAP)',
        unit: ' TAP',
        baselineAvg: round1(baseBlk),
        windowAvg: round1(winBlk),
        absDelta: round1(blkDelta),
        pctDelta: round1((blkDelta / Math.max(0.5, baseBlk)) * 100),
        zScore: round1(blkZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          blkDelta > 0 ? 'Presencia intimidatoria en pintura' : 'Menos tapones recientes',
        sustainabilityTone: blkDelta > 0 ? 'solid' : 'warning',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.blocks))),
        activeStreakLabel: generalStreak ? generalStreak.thresholdLabel : null,
        activeStreakCount: generalStreak ? generalStreak.count : 0,
      });
    }

    const baseTov = mean(games.map((g) => g.turnovers));
    const winTov = mean(winGames.map((g) => g.turnovers));
    const tovDelta = winTov - baseTov;
    const tovZ = tovDelta / Math.max(stdDev(games.map((g) => g.turnovers)), 0.95);
    if (
      (baseTov >= 1.6 || winTov >= 2.8) &&
      Math.abs(tovDelta) >= 1.15 &&
      Math.abs(tovZ) >= minZScore
    ) {
      signals.push({
        id: `player-${player.id}-turnovers`,
        entityType: 'player',
        entityId: player.id,
        entityName: player.name,
        subtitle,
        teamAbbr: player.teamAbbr,
        category: tovDelta < 0 ? 'surge' : 'slump',
        categoryLabel:
          tovDelta < 0 ? 'Mejor cuidado del balón (PER ↓)' : 'Alerta en pérdidas (PER ↑)',
        metricKey: 'turnovers',
        metricLabel: 'Pérdidas (PER)',
        unit: ' PER',
        baselineAvg: round1(baseTov),
        windowAvg: round1(winTov),
        absDelta: round1(tovDelta),
        pctDelta: round1((tovDelta / Math.max(0.8, baseTov)) * 100),
        zScore: round1(tovZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          tovDelta < 0 ? 'Toma de decisiones más limpia' : 'Pérdidas por encima de su media',
        sustainabilityTone: tovDelta < 0 ? 'solid' : 'negative',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.turnovers))),
        activeStreakLabel: generalStreak ? generalStreak.thresholdLabel : null,
        activeStreakCount: generalStreak ? generalStreak.count : 0,
      });
    }
  }

  // 2. Team anomalies (Net Rating, Offensive Rating, Defensive Rating & Real Pace)
  for (const team of teams) {
    const games = team.games;
    if (games.length < 3) continue;
    const effWinSize = resolveEffectiveWindowSize(games.length, windowSize);
    const winGames = games.slice(0, effWinSize);
    const takeaways = computeTeamTakeaways(team, windowSize);
    const subtitle = `Conf. ${team.conference} · Balance ${team.wins}-${team.losses}`;
    const teamStreak = pickBestStreakForEntity(streaksByEntity, `team:${team.id}`);

    // A) Net Rating shift (pts per 100 possessions)
    const netSeries = games.map((g) => g.netRtg);
    const baseNet = mean(netSeries);
    const sdNet = Math.max(stdDev(netSeries), 6.5);
    const winNet = mean(winGames.map((g) => g.netRtg));
    const netDelta = winNet - baseNet;
    const zNet = netDelta / sdNet;
    const pseudoNetPct = (netDelta / Math.max(8, Math.abs(baseNet) + 6)) * 100;

    if (
      Math.abs(netDelta) >= Math.max(4.8, minPctDelta * 0.34) &&
      (Math.abs(zNet) >= minZScore * 0.62 ||
        Math.abs(pseudoNetPct) >= minPctDelta * 1.35)
    ) {
      signals.push({
        id: `team-${team.id}-netRtg`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle,
        teamAbbr: team.abbreviation,
        category: 'team_shift',
        categoryLabel:
          netDelta > 0 ? 'Salto en Net Rating' : 'Desplome en Net Rating',
        metricKey: 'netRtg',
        metricLabel: 'Net Rating (/100 pos)',
        baselineAvg: round1(baseNet),
        windowAvg: round1(winNet),
        absDelta: round1(netDelta),
        pctDelta: round1(pseudoNetPct),
        zScore: round1(zNet),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          netDelta > 0 ? 'Dominio ajustado a ritmo' : 'Bache competitivo neto',
        sustainabilityTone: netDelta > 0 ? 'solid' : 'negative',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.netRtg))),
        activeStreakLabel: teamStreak ? teamStreak.streakLabel : null,
        activeStreakCount: teamStreak ? teamStreak.count : 0,
      });
    }

    // B) Offensive Rating (OffRtg) shift
    const offSeries = games.map((g) => g.offRtg);
    const baseOff = mean(offSeries);
    const sdOff = Math.max(stdDev(offSeries), 5.8);
    const winOff = mean(winGames.map((g) => g.offRtg));
    const offDelta = winOff - baseOff;
    const offZ = offDelta / sdOff;
    const offPct = (offDelta / Math.max(95, baseOff)) * 100;

    if (
      Math.abs(offDelta) >= Math.max(5.2, minPctDelta * 0.36) &&
      Math.abs(offZ) >= minZScore * 0.66
    ) {
      signals.push({
        id: `team-${team.id}-offRtg`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle,
        teamAbbr: team.abbreviation,
        category: 'team_shift',
        categoryLabel: offDelta > 0 ? 'Explosión OffRtg' : 'Atasco en OffRtg',
        metricKey: 'offRtg',
        metricLabel: 'Eficiencia Ofensiva (OffRtg)',
        baselineAvg: round1(baseOff),
        windowAvg: round1(winOff),
        absDelta: round1(offDelta),
        pctDelta: round1(offPct),
        zScore: round1(offZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          offDelta > 0 ? 'Ataque élite reciente' : 'Caída eficiencia ofensiva',
        sustainabilityTone: offDelta > 0 ? 'solid' : 'negative',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.offRtg))),
        activeStreakLabel: teamStreak ? teamStreak.streakLabel : null,
        activeStreakCount: teamStreak ? teamStreak.count : 0,
      });
    }

    // C) Defensive Rating (DefRtg — lower is better!)
    const defSeries = games.map((g) => g.defRtg);
    const baseDef = mean(defSeries);
    const sdDef = Math.max(stdDev(defSeries), 5.8);
    const winDef = mean(winGames.map((g) => g.defRtg));
    const defDelta = winDef - baseDef;
    const defZ = defDelta / sdDef;
    const defPct = (defDelta / Math.max(95, baseDef)) * 100;

    if (
      Math.abs(defDelta) >= Math.max(5.2, minPctDelta * 0.36) &&
      Math.abs(defZ) >= minZScore * 0.66
    ) {
      signals.push({
        id: `team-${team.id}-defRtg`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle,
        teamAbbr: team.abbreviation,
        category: 'team_shift',
        categoryLabel:
          defDelta < 0 ? 'Cerrojo defensivo (DefRtg ↓)' : 'Fragilidad atrás (DefRtg ↑)',
        metricKey: 'defRtg',
        metricLabel: 'Eficiencia Defensiva (DefRtg)',
        baselineAvg: round1(baseDef),
        windowAvg: round1(winDef),
        absDelta: round1(defDelta),
        pctDelta: round1(defPct),
        zScore: round1(defZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          defDelta < 0 ? 'Mejora defensiva sólida' : 'Sangría de puntos/100 pos',
        sustainabilityTone: defDelta < 0 ? 'solid' : 'negative',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.defRtg))),
        activeStreakLabel: teamStreak ? teamStreak.streakLabel : null,
        activeStreakCount: teamStreak ? teamStreak.count : 0,
      });
    }

    // D) Real Pace (possessions per 48m) shift
    const paceSeries = games.map((g) => g.pace);
    const basePace = mean(paceSeries);
    const sdPace = Math.max(stdDev(paceSeries), 3.0);
    const winPace = mean(winGames.map((g) => g.pace));
    const paceDelta = winPace - basePace;
    const paceZ = paceDelta / sdPace;
    const pacePct = (paceDelta / Math.max(90, basePace)) * 100;

    if (
      Math.abs(paceDelta) >= Math.max(2.8, minPctDelta * 0.18) &&
      Math.abs(paceZ) >= minZScore * 0.72
    ) {
      signals.push({
        id: `team-${team.id}-pace`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle,
        teamAbbr: team.abbreviation,
        category: 'team_shift',
        categoryLabel: paceDelta > 0 ? 'Subida de Ritmo (Pace)' : 'Freno de Ritmo (Pace)',
        metricKey: 'pace',
        metricLabel: 'Ritmo Posesiones (Pace)',
        baselineAvg: round1(basePace),
        windowAvg: round1(winPace),
        absDelta: round1(paceDelta),
        pctDelta: round1(pacePct),
        zScore: round1(paceZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          paceDelta > 0 ? 'Más posesiones por noche' : 'Baloncesto de media pista',
        sustainabilityTone: 'warning',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.pace))),
        activeStreakLabel: teamStreak ? teamStreak.streakLabel : null,
        activeStreakCount: teamStreak ? teamStreak.count : 0,
      });
    }

    // E) Basic Team Scoring (Puntos a favor / partido — Modo Sencillo)
    const ptsForSeries = games.map((g) => g.pointsFor);
    const basePtsFor = mean(ptsForSeries);
    const sdPtsFor = Math.max(stdDev(ptsForSeries), 7.0);
    const winPtsFor = mean(winGames.map((g) => g.pointsFor));
    const ptsForDelta = winPtsFor - basePtsFor;
    const ptsForZ = ptsForDelta / sdPtsFor;
    const ptsForPct = (ptsForDelta / Math.max(90, basePtsFor)) * 100;

    if (
      Math.abs(ptsForDelta) >= Math.max(5.5, minPctDelta * 0.34) &&
      Math.abs(ptsForZ) >= minZScore * 0.65
    ) {
      signals.push({
        id: `team-${team.id}-pointsFor`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle,
        teamAbbr: team.abbreviation,
        category: 'team_shift',
        categoryLabel:
          ptsForDelta > 0 ? 'Disparo anotador (Equipo)' : 'Sequía anotadora (Equipo)',
        metricKey: 'pointsFor',
        metricLabel: 'Puntos anotados / partido',
        baselineAvg: round1(basePtsFor),
        windowAvg: round1(winPtsFor),
        absDelta: round1(ptsForDelta),
        pctDelta: round1(ptsForPct),
        zScore: round1(ptsForZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          ptsForDelta > 0 ? 'Ritmo anotador al alza' : 'Descenso de puntos propios',
        sustainabilityTone: ptsForDelta > 0 ? 'solid' : 'negative',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.pointsFor))),
        activeStreakLabel: teamStreak ? teamStreak.streakLabel : null,
        activeStreakCount: teamStreak ? teamStreak.count : 0,
      });
    }

    // F) Basic Team Defense (Puntos recibidos / partido — lower is better — Modo Sencillo)
    const ptsAgSeries = games.map((g) => g.pointsAgainst);
    const basePtsAg = mean(ptsAgSeries);
    const sdPtsAg = Math.max(stdDev(ptsAgSeries), 7.0);
    const winPtsAg = mean(winGames.map((g) => g.pointsAgainst));
    const ptsAgDelta = winPtsAg - basePtsAg;
    const ptsAgZ = ptsAgDelta / sdPtsAg;
    const ptsAgPct = (ptsAgDelta / Math.max(90, basePtsAg)) * 100;

    if (
      Math.abs(ptsAgDelta) >= Math.max(5.5, minPctDelta * 0.34) &&
      Math.abs(ptsAgZ) >= minZScore * 0.65
    ) {
      signals.push({
        id: `team-${team.id}-pointsAgainst`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle,
        teamAbbr: team.abbreviation,
        category: 'team_shift',
        categoryLabel:
          ptsAgDelta < 0
            ? 'Muro defensivo (Pts recibidos ↓)'
            : 'Sangría defensiva (Pts recibidos ↑)',
        metricKey: 'pointsAgainst',
        metricLabel: 'Puntos recibidos / partido',
        baselineAvg: round1(basePtsAg),
        windowAvg: round1(winPtsAg),
        absDelta: round1(ptsAgDelta),
        pctDelta: round1(ptsAgPct),
        zScore: round1(ptsAgZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          ptsAgDelta < 0 ? 'Encajando muchos menos puntos' : 'Concediendo demasiados puntos',
        sustainabilityTone: ptsAgDelta < 0 ? 'solid' : 'negative',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.pointsAgainst))),
        activeStreakLabel: teamStreak ? teamStreak.streakLabel : null,
        activeStreakCount: teamStreak ? teamStreak.count : 0,
      });
    }

    // G) Basic Team Margin (Diferencial de puntos — Modo Sencillo)
    const diffSeries = games.map((g) => g.differential);
    const baseDiff = mean(diffSeries);
    const sdDiff = Math.max(stdDev(diffSeries), 7.5);
    const winDiff = mean(winGames.map((g) => g.differential));
    const diffDelta = winDiff - baseDiff;
    const diffZ = diffDelta / sdDiff;
    const pseudoDiffPct = (diffDelta / Math.max(8, Math.abs(baseDiff) + 6)) * 100;

    if (
      Math.abs(diffDelta) >= Math.max(5.2, minPctDelta * 0.34) &&
      (Math.abs(diffZ) >= minZScore * 0.64 ||
        Math.abs(pseudoDiffPct) >= minPctDelta * 1.35)
    ) {
      signals.push({
        id: `team-${team.id}-differential`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle,
        teamAbbr: team.abbreviation,
        category: 'team_shift',
        categoryLabel:
          diffDelta > 0 ? 'Despegue en Margen de Puntos' : 'Caída en Margen de Puntos',
        metricKey: 'differential',
        metricLabel: 'Margen de puntos (+/-)',
        baselineAvg: round1(baseDiff),
        windowAvg: round1(winDiff),
        absDelta: round1(diffDelta),
        pctDelta: round1(pseudoDiffPct),
        zScore: round1(diffZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          diffDelta > 0 ? 'Victorias más amplias recientemente' : 'Bache en el marcador',
        sustainabilityTone: diffDelta > 0 ? 'solid' : 'negative',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.differential))),
        activeStreakLabel: teamStreak ? teamStreak.streakLabel : null,
        activeStreakCount: teamStreak ? teamStreak.count : 0,
      });
    }

    // H) Team 3-Pointers Made (Triples anotados / partido)
    const t3mSeries = games.map((g) => g.fg3m);
    const baseT3m = mean(t3mSeries);
    const winT3m = mean(winGames.map((g) => g.fg3m));
    const t3mDelta = winT3m - baseT3m;
    const t3mZ = t3mDelta / Math.max(stdDev(t3mSeries), 2.5);
    if (Math.abs(t3mDelta) >= 2.2 && Math.abs(t3mZ) >= minZScore * 0.65) {
      signals.push({
        id: `team-${team.id}-fg3m`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle,
        teamAbbr: team.abbreviation,
        category: 'team_shift',
        categoryLabel:
          t3mDelta > 0 ? 'Lluvia de triples (Equipo)' : 'Sequía exterior (Equipo)',
        metricKey: 'fg3m',
        metricLabel: 'Triples anotados / partido',
        unit: ' 3PM',
        baselineAvg: round1(baseT3m),
        windowAvg: round1(winT3m),
        absDelta: round1(t3mDelta),
        pctDelta: round1((t3mDelta / Math.max(6, baseT3m)) * 100),
        zScore: round1(t3mZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          t3mDelta > 0 ? 'Producción exterior al alza' : 'Bajón en acierto/volumen triple',
        sustainabilityTone: t3mDelta > 0 ? 'solid' : 'warning',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.fg3m))),
        activeStreakLabel: teamStreak ? teamStreak.streakLabel : null,
        activeStreakCount: teamStreak ? teamStreak.count : 0,
      });
    }

    // I) Team Field Goal Percentage (Acierto de campo FG%)
    const calcTeamFgPct = (arr: TeamSummary['games']) => {
      const m = arr.reduce((s, g) => s + g.fgm, 0);
      const a = arr.reduce((s, g) => s + g.fga, 0);
      return a > 0 ? (m / a) * 100 : 47;
    };
    const baseTFg = calcTeamFgPct(games);
    const winTFg = calcTeamFgPct(winGames);
    const tFgDelta = winTFg - baseTFg;
    const tFgSeries = games.map((g) => (g.fga > 0 ? (g.fgm / g.fga) * 100 : 47));
    const tFgZ = tFgDelta / Math.max(stdDev(tFgSeries), 3.2);
    if (Math.abs(tFgDelta) >= 2.8 && Math.abs(tFgZ) >= minZScore * 0.65) {
      signals.push({
        id: `team-${team.id}-fgPct`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle,
        teamAbbr: team.abbreviation,
        category: 'team_shift',
        categoryLabel:
          tFgDelta > 0 ? 'Acierto colectivo disparado (TC%)' : 'Atasco de tiro colectivo (TC%)',
        metricKey: 'fgPct',
        metricLabel: 'Acierto de campo (TC%)',
        unit: '%',
        baselineAvg: round1(baseTFg),
        windowAvg: round1(winTFg),
        absDelta: round1(tFgDelta),
        pctDelta: round1((tFgDelta / Math.max(35, baseTFg)) * 100),
        zScore: round1(tFgZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          tFgDelta > 0 ? 'Eficacia muy superior en tiro' : 'Dificultad para convertir tiros',
        sustainabilityTone: 'warning',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, calcTeamFgPct),
        activeStreakLabel: teamStreak ? teamStreak.streakLabel : null,
        activeStreakCount: teamStreak ? teamStreak.count : 0,
      });
    }

    // J) Team Rebounds (Rebotes totales / partido)
    const tRebSeries = games.map((g) => g.reb);
    const baseTReb = mean(tRebSeries);
    const winTReb = mean(winGames.map((g) => g.reb));
    const tRebDelta = winTReb - baseTReb;
    const tRebZ = tRebDelta / Math.max(stdDev(tRebSeries), 4.0);
    if (Math.abs(tRebDelta) >= 3.4 && Math.abs(tRebZ) >= minZScore * 0.65) {
      signals.push({
        id: `team-${team.id}-reb`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle,
        teamAbbr: team.abbreviation,
        category: 'team_shift',
        categoryLabel:
          tRebDelta > 0 ? 'Dominio del rebote (Equipo)' : 'Problemas en el rebote (Equipo)',
        metricKey: 'reb',
        metricLabel: 'Rebotes totales / partido',
        unit: ' REB',
        baselineAvg: round1(baseTReb),
        windowAvg: round1(winTReb),
        absDelta: round1(tRebDelta),
        pctDelta: round1((tRebDelta / Math.max(30, baseTReb)) * 100),
        zScore: round1(tRebZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          tRebDelta > 0 ? 'Control de los tableros' : 'Cediendo capturas en el aro',
        sustainabilityTone: tRebDelta > 0 ? 'solid' : 'negative',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.reb))),
        activeStreakLabel: teamStreak ? teamStreak.streakLabel : null,
        activeStreakCount: teamStreak ? teamStreak.count : 0,
      });
    }

    // K) Team Offensive Rebounds (Rebotes ofensivos / partido)
    const tOrebSeries = games.map((g) => g.oreb);
    const baseTOreb = mean(tOrebSeries);
    const winTOreb = mean(winGames.map((g) => g.oreb));
    const tOrebDelta = winTOreb - baseTOreb;
    const tOrebZ = tOrebDelta / Math.max(stdDev(tOrebSeries), 2.5);
    if (Math.abs(tOrebDelta) >= 2.1 && Math.abs(tOrebZ) >= minZScore * 0.65) {
      signals.push({
        id: `team-${team.id}-oreb`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle,
        teamAbbr: team.abbreviation,
        category: 'team_shift',
        categoryLabel:
          tOrebDelta > 0 ? 'Fuerza en rebote ofensivo' : 'Menos segundas opciones',
        metricKey: 'oreb',
        metricLabel: 'Rebotes ofensivos / partido',
        unit: ' OR',
        baselineAvg: round1(baseTOreb),
        windowAvg: round1(winTOreb),
        absDelta: round1(tOrebDelta),
        pctDelta: round1((tOrebDelta / Math.max(5, baseTOreb)) * 100),
        zScore: round1(tOrebZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          tOrebDelta > 0 ? 'Más posesiones extra en ataque' : 'Menor carga al rebote ofensivo',
        sustainabilityTone: tOrebDelta > 0 ? 'solid' : 'warning',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.oreb))),
        activeStreakLabel: teamStreak ? teamStreak.streakLabel : null,
        activeStreakCount: teamStreak ? teamStreak.count : 0,
      });
    }

    // L) Team Assists (Asistencias / partido)
    const tAstSeries = games.map((g) => g.ast);
    const baseTAst = mean(tAstSeries);
    const winTAst = mean(winGames.map((g) => g.ast));
    const tAstDelta = winTAst - baseTAst;
    const tAstZ = tAstDelta / Math.max(stdDev(tAstSeries), 3.4);
    if (Math.abs(tAstDelta) >= 2.8 && Math.abs(tAstZ) >= minZScore * 0.65) {
      signals.push({
        id: `team-${team.id}-ast`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle,
        teamAbbr: team.abbreviation,
        category: 'team_shift',
        categoryLabel:
          tAstDelta > 0 ? 'Circulación fluida (Asistencias)' : 'Juego más estático (Asistencias)',
        metricKey: 'ast',
        metricLabel: 'Asistencias / partido',
        unit: ' AST',
        baselineAvg: round1(baseTAst),
        windowAvg: round1(winTAst),
        absDelta: round1(tAstDelta),
        pctDelta: round1((tAstDelta / Math.max(15, baseTAst)) * 100),
        zScore: round1(tAstZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          tAstDelta > 0 ? 'Más juego compartido en ataque' : 'Menos pases de canasta',
        sustainabilityTone: tAstDelta > 0 ? 'solid' : 'warning',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.ast))),
        activeStreakLabel: teamStreak ? teamStreak.streakLabel : null,
        activeStreakCount: teamStreak ? teamStreak.count : 0,
      });
    }

    // M) Team Turnovers (Pérdidas / partido — lower is better!)
    const tTovSeries = games.map((g) => g.tov);
    const baseTTov = mean(tTovSeries);
    const winTTov = mean(winGames.map((g) => g.tov));
    const tTovDelta = winTTov - baseTTov;
    const tTovZ = tTovDelta / Math.max(stdDev(tTovSeries), 2.6);
    if (Math.abs(tTovDelta) >= 2.0 && Math.abs(tTovZ) >= minZScore * 0.65) {
      signals.push({
        id: `team-${team.id}-tov`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle,
        teamAbbr: team.abbreviation,
        category: 'team_shift',
        categoryLabel:
          tTovDelta < 0 ? 'Cuidado del balón (Pérdidas ↓)' : 'Sangría de pérdidas (Pérdidas ↑)',
        metricKey: 'tov',
        metricLabel: 'Pérdidas / partido',
        unit: ' PER',
        baselineAvg: round1(baseTTov),
        windowAvg: round1(winTTov),
        absDelta: round1(tTovDelta),
        pctDelta: round1((tTovDelta / Math.max(8, baseTTov)) * 100),
        zScore: round1(tTovZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          tTovDelta < 0 ? 'Protección sólida de la posesión' : 'Regalando posesiones al rival',
        sustainabilityTone: tTovDelta < 0 ? 'solid' : 'negative',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.tov))),
        activeStreakLabel: teamStreak ? teamStreak.streakLabel : null,
        activeStreakCount: teamStreak ? teamStreak.count : 0,
      });
    }

    // N) Team Steals & Blocks (Defensa activa: Robos / Tapones)
    const tStlSeries = games.map((g) => g.stl);
    const baseTStl = mean(tStlSeries);
    const winTStl = mean(winGames.map((g) => g.stl));
    const tStlDelta = winTStl - baseTStl;
    const tStlZ = tStlDelta / Math.max(stdDev(tStlSeries), 1.9);
    if (Math.abs(tStlDelta) >= 1.6 && Math.abs(tStlZ) >= minZScore * 0.68) {
      signals.push({
        id: `team-${team.id}-stl`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle,
        teamAbbr: team.abbreviation,
        category: 'team_shift',
        categoryLabel:
          tStlDelta > 0 ? 'Presión defensiva (Robos ↑)' : 'Menor presión en pase (Robos ↓)',
        metricKey: 'stl',
        metricLabel: 'Robos / partido',
        unit: ' ROB',
        baselineAvg: round1(baseTStl),
        windowAvg: round1(winTStl),
        absDelta: round1(tStlDelta),
        pctDelta: round1((tStlDelta / Math.max(4, baseTStl)) * 100),
        zScore: round1(tStlZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          tStlDelta > 0 ? 'Generando transiciones desde defensa' : 'Menos balones robados',
        sustainabilityTone: tStlDelta > 0 ? 'solid' : 'warning',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.stl))),
        activeStreakLabel: teamStreak ? teamStreak.streakLabel : null,
        activeStreakCount: teamStreak ? teamStreak.count : 0,
      });
    }

    const tBlkSeries = games.map((g) => g.blk);
    const baseTBlk = mean(tBlkSeries);
    const winTBlk = mean(winGames.map((g) => g.blk));
    const tBlkDelta = winTBlk - baseTBlk;
    const tBlkZ = tBlkDelta / Math.max(stdDev(tBlkSeries), 1.6);
    if (Math.abs(tBlkDelta) >= 1.4 && Math.abs(tBlkZ) >= minZScore * 0.68) {
      signals.push({
        id: `team-${team.id}-blk`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle,
        teamAbbr: team.abbreviation,
        category: 'team_shift',
        categoryLabel:
          tBlkDelta > 0 ? 'Protección del aro (Tapones ↑)' : 'Menos intimidación (Tapones ↓)',
        metricKey: 'blk',
        metricLabel: 'Tapones / partido',
        unit: ' TAP',
        baselineAvg: round1(baseTBlk),
        windowAvg: round1(winTBlk),
        absDelta: round1(tBlkDelta),
        pctDelta: round1((tBlkDelta / Math.max(3, baseTBlk)) * 100),
        zScore: round1(tBlkZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          tBlkDelta > 0 ? 'Cerrando la pintura con tapones' : 'Descenso en tapones por noche',
        sustainabilityTone: tBlkDelta > 0 ? 'solid' : 'warning',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.blk))),
        activeStreakLabel: teamStreak ? teamStreak.streakLabel : null,
        activeStreakCount: teamStreak ? teamStreak.count : 0,
      });
    }

    // O) Team Effective FG% (Tiro efectivo eFG% — Avanzado)
    const tEfgSeries = games.map((g) => g.efgPct);
    const baseTEfg = mean(tEfgSeries);
    const winTEfg = mean(winGames.map((g) => g.efgPct));
    const tEfgDelta = winTEfg - baseTEfg;
    const tEfgZ = tEfgDelta / Math.max(stdDev(tEfgSeries), 3.6);
    if (Math.abs(tEfgDelta) >= 3.2 && Math.abs(tEfgZ) >= minZScore * 0.68) {
      signals.push({
        id: `team-${team.id}-efgPct`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle,
        teamAbbr: team.abbreviation,
        category: 'team_shift',
        categoryLabel:
          tEfgDelta > 0 ? 'Eficiencia de tiro élite (eFG%)' : 'Bajón en tiro efectivo (eFG%)',
        metricKey: 'efgPct',
        metricLabel: 'Tiro Efectivo (eFG%)',
        unit: '%',
        baselineAvg: round1(baseTEfg),
        windowAvg: round1(winTEfg),
        absDelta: round1(tEfgDelta),
        pctDelta: round1((tEfgDelta / Math.max(40, baseTEfg)) * 100),
        zScore: round1(tEfgZ),
        sampleGames: effWinSize,
        baselineGames: games.length,
        sustainabilityLabel:
          tEfgDelta > 0 ? 'Alta conversión ponderada 2P/3P' : 'Varianza negativa en el tiro',
        sustainabilityTone: 'warning',
        contextNote: takeaways[0] || '',
        takeaways,
        windows: buildWindowStrip(games, (arr) => mean(arr.map((g) => g.efgPct))),
        activeStreakLabel: teamStreak ? teamStreak.streakLabel : null,
        activeStreakCount: teamStreak ? teamStreak.count : 0,
      });
    }
  }

  return signals.sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore));
}

export interface SeasonReferenceSlices {
  players2027?: PlayerSummary[];
  players2026?: PlayerSummary[];
  teams2027?: TeamSummary[];
  teams2026?: TeamSummary[];
}

export function detectActiveStreaks(
  players: PlayerSummary[],
  teams: TeamSummary[],
  minStreakGames = 5,
  windowSize: WindowSize = 5,
  seasonSlices?: SeasonReferenceSlices,
  streaksConfig?: AutoStreaksConfigValues | null
): StreakEntry[] {
  return detectConfigurableActiveStreaks(
    players,
    teams,
    minStreakGames,
    windowSize,
    seasonSlices,
    streaksConfig
  );
}

// Legacy reference kept only if needed internally
function _legacyUnusedStreaksReference(
  players: PlayerSummary[],
  teams: TeamSummary[],
  minStreakGames: number,
  windowSize: WindowSize = 5,
  seasonSlices?: SeasonReferenceSlices
): StreakEntry[] {
  void _legacyUnusedStreaksReference;
  const streaks: StreakEntry[] = [];

  const p27Map = new Map<string, PlayerGameLog[]>();
  if (seasonSlices?.players2027) {
    for (const p of seasonSlices.players2027) p27Map.set(p.id, p.games);
  }
  const p26Map = new Map<string, PlayerGameLog[]>();
  if (seasonSlices?.players2026) {
    for (const p of seasonSlices.players2026) p26Map.set(p.id, p.games);
  }

  const t27Map = new Map<string, TeamGameLog[]>();
  if (seasonSlices?.teams2027) {
    for (const t of seasonSlices.teams2027) t27Map.set(t.abbreviation, t.games);
  }
  const t26Map = new Map<string, TeamGameLog[]>();
  if (seasonSlices?.teams2026) {
    for (const t of seasonSlices.teams2026) t26Map.set(t.abbreviation, t.games);
  }

  for (const player of players) {
    const games = player.games;
    if (games.length < minStreakGames) continue;

    const games2027 =
      p27Map.get(player.id) ??
      games.filter((g) => g.seasonLabel === '2026-27');
    const games2026 =
      p26Map.get(player.id) ??
      games.filter((g) => g.seasonLabel === '2025-26');

    // Descartar jugadores que no hayan disputado ningún partido en la temporada actual (0 PJ en 2026-27)
    // para evitar rachas arrastradas de jugadores no activos o lesionados de larga duración
    if (games2027.length === 0) continue;

    const winSlice = games.slice(0, Math.min(windowSize, games.length));

    const checks: Array<{
      id: string;
      groupSingle?: string;
      metricLabel: string;
      thresholdLabel: string;
      isPositive: boolean;
      breakoutAxis?: TrendBreakoutAxis;
      unit?: string;
      test: (g: PlayerGameLog) => boolean;
      extract: (g: PlayerGameLog) => number;
      sliceAvg?: (arr: PlayerGameLog[]) => number | null;
    }> = [
      {
        id: 'pts40',
        groupSingle: 'pts',
        metricLabel: 'Puntos',
        thresholdLabel: '40+ PTS seguidos',
        isPositive: true,
        unit: ' PTS',
        test: (g) => g.points >= 40,
        extract: (g) => g.points,
      },
      {
        id: 'pts35',
        groupSingle: 'pts',
        metricLabel: 'Puntos',
        thresholdLabel: '35+ PTS seguidos',
        isPositive: true,
        unit: ' PTS',
        test: (g) => g.points >= 35,
        extract: (g) => g.points,
      },
      {
        id: 'pts30',
        groupSingle: 'pts',
        metricLabel: 'Puntos',
        thresholdLabel: '30+ PTS seguidos',
        isPositive: true,
        unit: ' PTS',
        test: (g) => g.points >= 30,
        extract: (g) => g.points,
      },
      {
        id: 'pts25',
        groupSingle: 'pts',
        metricLabel: 'Puntos',
        thresholdLabel: '25+ PTS seguidos',
        isPositive: true,
        unit: ' PTS',
        test: (g) => g.points >= 25,
        extract: (g) => g.points,
      },
      {
        id: 'pts20',
        groupSingle: 'pts',
        metricLabel: 'Puntos',
        thresholdLabel: '20+ PTS seguidos',
        isPositive: true,
        unit: ' PTS',
        test: (g) => g.points >= 20,
        extract: (g) => g.points,
      },
      {
        id: 'pts15',
        groupSingle: 'pts',
        metricLabel: 'Puntos',
        thresholdLabel: '15+ PTS seguidos',
        isPositive: true,
        unit: ' PTS',
        test: (g) => g.points >= 15,
        extract: (g) => g.points,
      },
      {
        id: 'reb10',
        metricLabel: 'Rebotes',
        thresholdLabel: '10+ REB seguidos',
        isPositive: true,
        unit: ' REB',
        test: (g) => g.rebounds >= 10,
        extract: (g) => g.rebounds,
      },
      {
        id: 'ast8',
        metricLabel: 'Asistencias',
        thresholdLabel: '8+ AST seguidas',
        isPositive: true,
        unit: ' AST',
        test: (g) => g.assists >= 8,
        extract: (g) => g.assists,
      },
      {
        id: '3pm6',
        groupSingle: '3pm',
        metricLabel: 'Triples',
        thresholdLabel: '6+ Triples anotados',
        isPositive: true,
        breakoutAxis: 'exterior',
        unit: ' 3PM',
        test: (g) => g.fg3m >= 6,
        extract: (g) => g.fg3m,
      },
      {
        id: '3pm5',
        groupSingle: '3pm',
        metricLabel: 'Triples',
        thresholdLabel: '5+ Triples anotados',
        isPositive: true,
        breakoutAxis: 'exterior',
        unit: ' 3PM',
        test: (g) => g.fg3m >= 5,
        extract: (g) => g.fg3m,
      },
      {
        id: '3pm4',
        groupSingle: '3pm',
        metricLabel: 'Triples',
        thresholdLabel: '4+ Triples anotados',
        isPositive: true,
        breakoutAxis: 'exterior',
        unit: ' 3PM',
        test: (g) => g.fg3m >= 4,
        extract: (g) => g.fg3m,
      },
      {
        id: '3pm3',
        groupSingle: '3pm',
        metricLabel: 'Triples',
        thresholdLabel: '3+ Triples anotados',
        isPositive: true,
        breakoutAxis: 'exterior',
        unit: ' 3PM',
        test: (g) => g.fg3m >= 3,
        extract: (g) => g.fg3m,
      },
      {
        id: '3pm2',
        groupSingle: '3pm',
        metricLabel: 'Triples',
        thresholdLabel: '2+ Triples anotados',
        isPositive: true,
        breakoutAxis: 'exterior',
        unit: ' 3PM',
        test: (g) => g.fg3m >= 2,
        extract: (g) => g.fg3m,
      },
      {
        id: 'pts_reb27',
        groupSingle: 'pts_reb',
        metricLabel: 'PTS+REB',
        thresholdLabel: '27+ PTS+REB seguidos',
        isPositive: true,
        unit: ' P+R',
        test: (g) => g.points + g.rebounds >= 27,
        extract: (g) => g.points + g.rebounds,
      },
      {
        id: 'pts_reb25',
        groupSingle: 'pts_reb',
        metricLabel: 'PTS+REB',
        thresholdLabel: '25+ PTS+REB seguidos',
        isPositive: true,
        unit: ' P+R',
        test: (g) => g.points + g.rebounds >= 25,
        extract: (g) => g.points + g.rebounds,
      },
      {
        id: 'pts_reb20',
        groupSingle: 'pts_reb',
        metricLabel: 'PTS+REB',
        thresholdLabel: '20+ PTS+REB seguidos',
        isPositive: true,
        unit: ' P+R',
        test: (g) => g.points + g.rebounds >= 20,
        extract: (g) => g.points + g.rebounds,
      },
      {
        id: 'pts_ast24',
        groupSingle: 'pts_ast',
        metricLabel: 'PTS+AST',
        thresholdLabel: '24+ PTS+AST seguidos',
        isPositive: true,
        unit: ' P+A',
        test: (g) => g.points + g.assists >= 24,
        extract: (g) => g.points + g.assists,
      },
      {
        id: 'pts_ast20',
        groupSingle: 'pts_ast',
        metricLabel: 'PTS+AST',
        thresholdLabel: '20+ PTS+AST seguidos',
        isPositive: true,
        unit: ' P+A',
        test: (g) => g.points + g.assists >= 20,
        extract: (g) => g.points + g.assists,
      },
      {
        id: 'pts_ast15',
        groupSingle: 'pts_ast',
        metricLabel: 'PTS+AST',
        thresholdLabel: '15+ PTS+AST seguidos',
        isPositive: true,
        unit: ' P+A',
        test: (g) => g.points + g.assists >= 15,
        extract: (g) => g.points + g.assists,
      },
      {
        id: 'pra35',
        groupSingle: 'pra',
        metricLabel: 'PRA',
        thresholdLabel: '35+ PRA seguidos',
        isPositive: true,
        unit: ' PRA',
        test: (g) => g.pra >= 35,
        extract: (g) => g.pra,
      },
      {
        id: 'pra30',
        groupSingle: 'pra',
        metricLabel: 'PRA',
        thresholdLabel: '30+ PRA seguidos',
        isPositive: true,
        unit: ' PRA',
        test: (g) => g.pra >= 30,
        extract: (g) => g.pra,
      },
      {
        id: 'pra25',
        groupSingle: 'pra',
        metricLabel: 'PRA',
        thresholdLabel: '25+ PRA seguidos',
        isPositive: true,
        unit: ' PRA',
        test: (g) => g.pra >= 25,
        extract: (g) => g.pra,
      },
      {
        id: 'hot_3pct',
        metricLabel: 'Acierto Triple',
        thresholdLabel: '42%+ en Triples (≥5 3PA)',
        isPositive: true,
        breakoutAxis: 'exterior',
        unit: '%',
        test: (g) => g.fg3a >= 5 && g.fg3Pct >= 42,
        extract: (g) => g.fg3Pct,
        sliceAvg: (arr) => {
          const att = arr.reduce((s, g) => s + g.fg3a, 0);
          return att > 0 ? round1(calcWeighted3Pct(arr)) : null;
        },
      },
      {
        id: 'min35',
        metricLabel: 'Minutos',
        thresholdLabel: '35+ MIN en pista seguidos',
        isPositive: true,
        breakoutAxis: 'minutes_usage',
        unit: ' MIN',
        test: (g) => g.minutes >= 35,
        extract: (g) => g.minutes,
      },
      {
        id: 'usg30',
        metricLabel: 'Uso Ofensivo',
        thresholdLabel: '30%+ USG uso de estrella (≥25 MIN)',
        isPositive: true,
        breakoutAxis: 'minutes_usage',
        unit: '%',
        test: (g) => g.minutes >= 25 && g.usgEst >= 30,
        extract: (g) => g.usgEst,
      },
      {
        id: 'hot_ts',
        metricLabel: 'Tiro Verdadero',
        thresholdLabel: '64%+ TS eficiencia élite (≥10 TCI)',
        isPositive: true,
        breakoutAxis: 'efficiency',
        unit: '%',
        test: (g) => g.fga >= 10 && g.tsPct >= 64,
        extract: (g) => g.tsPct,
        sliceAvg: (arr) => {
          const tsa = arr.reduce((s, g) => s + g.fga + 0.44 * g.fta, 0);
          return tsa > 0 ? round1(calcWeightedTsPct(arr)) : null;
        },
      },
      {
        id: 'gmsc22',
        metricLabel: 'Game Score',
        thresholdLabel: '22+ GmSc impacto élite',
        isPositive: true,
        breakoutAxis: 'efficiency',
        unit: '',
        test: (g) => g.gameScore >= 22,
        extract: (g) => g.gameScore,
      },
      // =========================================================
      // BACHES Y RACHAS NEGATIVAS DE JUGADORES (ALTA RELEVANCIA)
      // =========================================================
      {
        id: 'slump_sub10',
        groupSingle: 'slump_pts',
        metricLabel: 'Bache Anotador',
        thresholdLabel: 'Desplome anotador: ≤10 PTS (≥24 MIN)',
        isPositive: false,
        unit: ' PTS',
        test: (g) => g.minutes >= 24 && g.points <= 10,
        extract: (g) => g.points,
      },
      {
        id: 'slump_sub12',
        groupSingle: 'slump_pts',
        metricLabel: 'Bache Anotador',
        thresholdLabel: 'Sequía en anotación: ≤12 PTS (≥26 MIN)',
        isPositive: false,
        unit: ' PTS',
        test: (g) => g.minutes >= 26 && g.points <= 12,
        extract: (g) => g.points,
      },
      {
        id: 'cold_3pm_zero',
        metricLabel: 'Sequía Exterior',
        thresholdLabel: 'Cerrojo exterior: 0 Triples anotados (≥3 3PA)',
        isPositive: false,
        breakoutAxis: 'exterior',
        unit: ' 3PM',
        test: (g) => g.fg3a >= 3 && g.fg3m === 0,
        extract: (g) => g.fg3m,
      },
      {
        id: 'cold_3pct',
        metricLabel: 'Acierto Triple',
        thresholdLabel: 'Sequía <25% en Triples (≥4 3PA)',
        isPositive: false,
        breakoutAxis: 'exterior',
        unit: '%',
        test: (g) => g.fg3a >= 4 && g.fg3Pct < 25,
        extract: (g) => g.fg3Pct,
        sliceAvg: (arr) => {
          const att = arr.reduce((s, g) => s + g.fg3a, 0);
          return att > 0 ? round1(calcWeighted3Pct(arr)) : null;
        },
      },
      {
        id: 'cold_fg',
        metricLabel: 'Tiro de Campo',
        thresholdLabel: 'Bache en TC: <38% TC (≥8 TCI)',
        isPositive: false,
        breakoutAxis: 'efficiency',
        unit: '%',
        test: (g) => g.fga >= 8 && g.fgPct < 38,
        extract: (g) => g.fgPct,
        sliceAvg: (arr) => {
          const fga = arr.reduce((s, g) => s + g.fga, 0);
          const fgm = arr.reduce((s, g) => s + g.fgm, 0);
          return fga > 0 ? round1((fgm / fga) * 100) : null;
        },
      },
      {
        id: 'cold_ts',
        metricLabel: 'Tiro Verdadero',
        thresholdLabel: 'Desafinado total: <46% TS (≥10 TCI)',
        isPositive: false,
        breakoutAxis: 'efficiency',
        unit: '%',
        test: (g) => g.fga >= 10 && g.tsPct < 46,
        extract: (g) => g.tsPct,
        sliceAvg: (arr) => {
          const tsa = arr.reduce((s, g) => s + g.fga + 0.44 * g.fta, 0);
          return tsa > 0 ? round1(calcWeightedTsPct(arr)) : null;
        },
      },
      {
        id: 'cold_ft',
        metricLabel: 'Tiros Libres',
        thresholdLabel: 'Bache en TL: <50% TL (≥4 TLI)',
        isPositive: false,
        unit: '%',
        test: (g) => g.fta >= 4 && g.ftPct < 50,
        extract: (g) => g.ftPct,
        sliceAvg: (arr) => {
          const fta = arr.reduce((s, g) => s + g.fta, 0);
          const ftm = arr.reduce((s, g) => s + g.ftm, 0);
          return fta > 0 ? round1((ftm / fta) * 100) : null;
        },
      },
      {
        id: 'to4',
        groupSingle: 'to_neg',
        metricLabel: 'Pérdidas de Balón',
        thresholdLabel: 'Sangría grave: 4+ Pérdidas (TO)',
        isPositive: false,
        unit: ' TO',
        test: (g) => g.turnovers >= 4,
        extract: (g) => g.turnovers,
      },
      {
        id: 'to3',
        groupSingle: 'to_neg',
        metricLabel: 'Pérdidas de Balón',
        thresholdLabel: 'Sangría de pérdidas: 3+ Pérdidas (TO)',
        isPositive: false,
        unit: ' TO',
        test: (g) => g.turnovers >= 3,
        extract: (g) => g.turnovers,
      },
      {
        id: 'foul_trouble_4',
        groupSingle: 'fouls_neg',
        metricLabel: 'Problemas de Faltas',
        thresholdLabel: 'Castigo arbitral grave: 4+ Faltas (≥16 MIN)',
        isPositive: false,
        unit: ' Faltas',
        test: (g) => g.minutes >= 16 && g.fouls >= 4,
        extract: (g) => g.fouls,
      },
      {
        id: 'foul_trouble_3',
        groupSingle: 'fouls_neg',
        metricLabel: 'Problemas de Faltas',
        thresholdLabel: 'Castigo arbitral: 3+ Faltas (≥18 MIN)',
        isPositive: false,
        unit: ' Faltas',
        test: (g) => g.minutes >= 18 && g.fouls >= 3,
        extract: (g) => g.fouls,
      },
      {
        id: 'neg_pm10',
        groupSingle: 'pm_neg',
        metricLabel: 'Diferencial Plus/Minus',
        thresholdLabel: 'Hundimiento grave en pista: ± ≤ -10 (≥20 MIN)',
        isPositive: false,
        unit: ' ±',
        test: (g) => g.minutes >= 20 && g.plusMinus <= -10,
        extract: (g) => g.plusMinus,
      },
      {
        id: 'neg_pm8',
        groupSingle: 'pm_neg',
        metricLabel: 'Diferencial Plus/Minus',
        thresholdLabel: 'Hundimiento en pista: ± ≤ -8 (≥20 MIN)',
        isPositive: false,
        unit: ' ±',
        test: (g) => g.minutes >= 20 && g.plusMinus <= -8,
        extract: (g) => g.plusMinus,
      },
    ];

    // Find active streaks for each check
    const checkResults: Array<{
      check: (typeof checks)[number];
      count: number;
    }> = [];

    for (const c of checks) {
      let count = 0;
      for (let i = 0; i < games.length; i++) {
        if (c.test(games[i])) count++;
        else break;
      }
      if (count >= minStreakGames) {
        checkResults.push({ check: c, count });
      }
    }

    // Para checks del mismo grupo (ej. 3pm4 vs 3pm3 vs 3pm2),
    // seleccionamos el que sea más "impresionante":
    // - Preferimos el umbral más difícil si la racha es larga (≥ 80% de la racha máxima del grupo).
    // - Si la racha fácil es muchísimo más larga (ej. Curry 39 vs 5), nos quedamos con la larga.
    const groupBest = new Map<string, { check: (typeof checks)[number]; count: number }>();
    const eligibleResults: Array<{ check: (typeof checks)[number]; count: number }> = [];

    // Primero identificamos el máximo de cada grupo
    const maxCounts = new Map<string, number>();
    for (const res of checkResults) {
      if (res.check.groupSingle) {
        const curMax = maxCounts.get(res.check.groupSingle) || 0;
        if (res.count > curMax) maxCounts.set(res.check.groupSingle, res.count);
      }
    }

    for (const res of checkResults) {
      const gKey = res.check.groupSingle;
      if (!gKey) {
        eligibleResults.push(res);
        continue;
      }

      const existing = groupBest.get(gKey);
      const groupMax = maxCounts.get(gKey) || 0;

      if (!existing) {
        groupBest.set(gKey, res);
      } else {
        // Lógica de desempate/elección inteligente:
        // Si el nuevo es un umbral "más duro" (aparece antes en el array 'checks' por convención)
        // y su racha es al menos el 75% de la máxima del grupo, lo preferimos.
        const isHarder = checks.indexOf(res.check) < checks.indexOf(existing.check);
        const isMuchLonger = res.count > existing.count * 1.4;

        if (isMuchLonger) {
          groupBest.set(gKey, res);
        } else if (isHarder && res.count >= groupMax * 0.75) {
          groupBest.set(gKey, res);
        }
      }
    }

    for (const best of groupBest.values()) {
      eligibleResults.push(best);
    }

    for (const { check: c, count } of eligibleResults) {
        const evalSlice =
          c.sliceAvg ||
          ((arr: PlayerGameLog[]) =>
            arr.length > 0 ? round1(mean(arr.map(c.extract))) : null);

        const streakSlice = games.slice(0, count);
        const streakVal = evalSlice(streakSlice) ?? round1(mean(streakSlice.map(c.extract)));
        const winRef = evalSlice(winSlice) ?? round1(mean(winSlice.map(c.extract)));
        const currentSeasonAvg = evalSlice(games2027);
        const prevSeasonAvg = evalSlice(games2026);
        const fallbackBase =
          evalSlice(games) ?? round1(mean(games.map(c.extract)));
        const seasonBase = currentSeasonAvg ?? prevSeasonAvg ?? fallbackBase;

        streaks.push({
          id: `streak-p-${player.id}-${c.id}`,
          entityType: 'player',
          entityId: player.id,
          entityName: player.name,
          subtitle: `${player.teamAbbr} · ${player.position}`,
          teamAbbr: player.teamAbbr,
          streakLabel: `${count} PJ consecutivos`,
          metricLabel: c.metricLabel,
          thresholdLabel: c.thresholdLabel,
          count,
          windowAvgDuringStreak: streakVal,
          seasonBaseline: seasonBase,
          currentSeasonAvg,
          currentSeasonGames: games2027.length,
          prevSeasonAvg,
          prevSeasonGames: games2026.length,
          isPositive: c.isPositive,
          lastGameDate: games[0]?.date || '',
          breakoutAxis: c.breakoutAxis,
          windowAvgRef: winRef,
          windowDeltaVsSeason: round1(winRef - seasonBase),
          unit: c.unit,
        });
      }
    }

  for (const team of teams) {
    const games = team.games;
    if (games.length < minStreakGames) continue;

    const tGames2027 =
      t27Map.get(team.abbreviation) ??
      games.filter((g) => g.seasonLabel === '2026-27');
    const tGames2026 =
      t26Map.get(team.abbreviation) ??
      games.filter((g) => g.seasonLabel === '2025-26');

    // Descartar equipos sin partidos en la temporada actual
    if (tGames2027.length === 0) continue;

    const winSlice = games.slice(0, Math.min(windowSize, games.length));

    // 1. Racha de W / L (Victorias / Derrotas)
    const firstRes = games[0].result;
    let resCount = 0;
    for (let i = 0; i < games.length; i++) {
      if (games[i].result === firstRes) resCount++;
      else break;
    }
    if (resCount >= minStreakGames) {
      const slice = games.slice(0, resCount);
      const currentSeasonAvg =
        tGames2027.length > 0
          ? round1(mean(tGames2027.map((g) => g.netRtg)))
          : null;
      const prevSeasonAvg =
        tGames2026.length > 0
          ? round1(mean(tGames2026.map((g) => g.netRtg)))
          : null;
      const fallbackBase = round1(mean(games.map((g) => g.netRtg)));
      const seasonBase = currentSeasonAvg ?? prevSeasonAvg ?? fallbackBase;
      const winRef = round1(mean(winSlice.map((g) => g.netRtg)));

      streaks.push({
        id: `streak-t-${team.id}-wl`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle: `Conf. ${team.conference} · ${team.wins}-${team.losses}`,
        teamAbbr: team.abbreviation,
        streakLabel: `${resCount} ${firstRes === 'W' ? 'Victorias' : 'Derrotas'}`,
        metricLabel: 'Net Rating',
        thresholdLabel:
          firstRes === 'W' ? 'Victorias consecutivas' : 'Derrotas consecutivas',
        count: resCount,
        windowAvgDuringStreak: round1(mean(slice.map((g) => g.netRtg))),
        seasonBaseline: seasonBase,
        currentSeasonAvg,
        currentSeasonGames: tGames2027.length,
        prevSeasonAvg,
        prevSeasonGames: tGames2026.length,
        isPositive: firstRes === 'W',
        lastGameDate: games[0]?.date || '',
        windowAvgRef: winRef,
        windowDeltaVsSeason: round1(winRef - seasonBase),
        unit: '',
      });
    }

    // 2. Rachas estadísticas de equipo (Anotación, Defensa, Eficiencia, Triples, Asistencias, Rebotes, Robos, Tapones y Rachas Negativas)
    const teamChecks: Array<{
      id: string;
      groupSingle?: string;
      metricLabel: string;
      thresholdLabel: string;
      isPositive: boolean;
      breakoutAxis?: TrendBreakoutAxis;
      unit: string;
      test: (g: TeamGameLog) => boolean;
      extract: (g: TeamGameLog) => number;
      sliceAvg?: (arr: TeamGameLog[]) => number | null;
    }> = [
      // --- Rachas Positivas ---
      {
        id: 't_pts125',
        groupSingle: 't_pts',
        metricLabel: 'Puntos de Equipo',
        thresholdLabel: '125+ PTS anotados seguidos',
        isPositive: true,
        unit: ' PTS',
        test: (g) => g.pointsFor >= 125,
        extract: (g) => g.pointsFor,
      },
      {
        id: 't_pts120',
        groupSingle: 't_pts',
        metricLabel: 'Puntos de Equipo',
        thresholdLabel: '120+ PTS anotados seguidos',
        isPositive: true,
        unit: ' PTS',
        test: (g) => g.pointsFor >= 120,
        extract: (g) => g.pointsFor,
      },
      {
        id: 't_pts115',
        groupSingle: 't_pts',
        metricLabel: 'Puntos de Equipo',
        thresholdLabel: '115+ PTS anotados seguidos',
        isPositive: true,
        unit: ' PTS',
        test: (g) => g.pointsFor >= 115,
        extract: (g) => g.pointsFor,
      },
      {
        id: 't_pts110',
        groupSingle: 't_pts',
        metricLabel: 'Puntos de Equipo',
        thresholdLabel: '110+ PTS anotados seguidos',
        isPositive: true,
        unit: ' PTS',
        test: (g) => g.pointsFor >= 110,
        extract: (g) => g.pointsFor,
      },
      {
        id: 't_def_lt100',
        groupSingle: 't_def',
        metricLabel: 'Defensa de Equipo',
        thresholdLabel: 'Defensa candado: ≤100 PTS recibidos',
        isPositive: true,
        unit: ' PTS',
        test: (g) => g.pointsAgainst <= 100,
        extract: (g) => g.pointsAgainst,
      },
      {
        id: 't_def_lt105',
        groupSingle: 't_def',
        metricLabel: 'Defensa de Equipo',
        thresholdLabel: 'Defensa férrea: ≤105 PTS recibidos',
        isPositive: true,
        unit: ' PTS',
        test: (g) => g.pointsAgainst <= 105,
        extract: (g) => g.pointsAgainst,
      },
      {
        id: 't_def_lt110',
        groupSingle: 't_def',
        metricLabel: 'Defensa de Equipo',
        thresholdLabel: 'Solidez defensiva: ≤110 PTS recibidos',
        isPositive: true,
        unit: ' PTS',
        test: (g) => g.pointsAgainst <= 110,
        extract: (g) => g.pointsAgainst,
      },
      {
        id: 't_off_rtg120',
        groupSingle: 't_offrtg',
        metricLabel: 'Rating Ofensivo',
        thresholdLabel: '120+ OffRtg ofensiva aplastante',
        isPositive: true,
        breakoutAxis: 'efficiency',
        unit: '',
        test: (g) => g.offRtg >= 120,
        extract: (g) => g.offRtg,
      },
      {
        id: 't_off_rtg115',
        groupSingle: 't_offrtg',
        metricLabel: 'Rating Ofensivo',
        thresholdLabel: '115+ OffRtg ofensiva arrolladora',
        isPositive: true,
        breakoutAxis: 'efficiency',
        unit: '',
        test: (g) => g.offRtg >= 115,
        extract: (g) => g.offRtg,
      },
      {
        id: 't_net_rtg10',
        groupSingle: 't_netrtg',
        metricLabel: 'Net Rating',
        thresholdLabel: 'Dominio de rotación: NetRtg ≥ +10.0',
        isPositive: true,
        breakoutAxis: 'minutes_usage',
        unit: '',
        test: (g) => g.netRtg >= 10,
        extract: (g) => g.netRtg,
      },
      {
        id: 't_pace_fast',
        groupSingle: 't_pace',
        metricLabel: 'Ritmo de Juego',
        thresholdLabel: 'Ritmo frenético: ≥101 pos/partido',
        isPositive: true,
        breakoutAxis: 'minutes_usage',
        unit: ' pos',
        test: (g) => g.pace >= 101,
        extract: (g) => g.pace,
      },
      {
        id: 't3_16',
        groupSingle: 't_3pm',
        metricLabel: 'Triples de Equipo',
        thresholdLabel: '16+ Triples anotados seguidos',
        isPositive: true,
        breakoutAxis: 'exterior',
        unit: ' 3PM',
        test: (g) => g.fg3m >= 16,
        extract: (g) => g.fg3m,
      },
      {
        id: 't3_14',
        groupSingle: 't_3pm',
        metricLabel: 'Triples de Equipo',
        thresholdLabel: '14+ Triples anotados seguidos',
        isPositive: true,
        breakoutAxis: 'exterior',
        unit: ' 3PM',
        test: (g) => g.fg3m >= 14,
        extract: (g) => g.fg3m,
      },
      {
        id: 't3_12',
        groupSingle: 't_3pm',
        metricLabel: 'Triples de Equipo',
        thresholdLabel: '12+ Triples anotados seguidos',
        isPositive: true,
        breakoutAxis: 'exterior',
        unit: ' 3PM',
        test: (g) => g.fg3m >= 12,
        extract: (g) => g.fg3m,
      },
      {
        id: 'ast30',
        groupSingle: 't_ast',
        metricLabel: 'Asistencias de Equipo',
        thresholdLabel: '30+ Asistencias de equipo seguidas',
        isPositive: true,
        unit: ' AST',
        test: (g) => g.ast >= 30,
        extract: (g) => g.ast,
      },
      {
        id: 'ast28',
        groupSingle: 't_ast',
        metricLabel: 'Asistencias de Equipo',
        thresholdLabel: '28+ Asistencias de equipo seguidas',
        isPositive: true,
        unit: ' AST',
        test: (g) => g.ast >= 28,
        extract: (g) => g.ast,
      },
      {
        id: 'ast25',
        groupSingle: 't_ast',
        metricLabel: 'Asistencias de Equipo',
        thresholdLabel: '25+ Asistencias de equipo seguidas',
        isPositive: true,
        unit: ' AST',
        test: (g) => g.ast >= 25,
        extract: (g) => g.ast,
      },
      {
        id: 'reb48',
        groupSingle: 't_reb',
        metricLabel: 'Rebotes de Equipo',
        thresholdLabel: '48+ Rebotes colectivos seguidos',
        isPositive: true,
        unit: ' REB',
        test: (g) => g.reb >= 48,
        extract: (g) => g.reb,
      },
      {
        id: 'reb45',
        groupSingle: 't_reb',
        metricLabel: 'Rebotes de Equipo',
        thresholdLabel: '45+ Rebotes colectivos seguidos',
        isPositive: true,
        unit: ' REB',
        test: (g) => g.reb >= 45,
        extract: (g) => g.reb,
      },
      {
        id: 'fgpct50',
        groupSingle: 't_fgpct',
        metricLabel: 'Acierto Colectivo',
        thresholdLabel: '≥50% Tiro de campo colectivo',
        isPositive: true,
        breakoutAxis: 'efficiency',
        unit: '%',
        test: (g) => (g.fgPct ?? (g.fga > 0 ? (g.fgm / g.fga) * 100 : 0)) >= 50,
        extract: (g) => g.fgPct ?? (g.fga > 0 ? (g.fgm / g.fga) * 100 : 0),
        sliceAvg: (arr) => {
          const fga = arr.reduce((s, g) => s + g.fga, 0);
          const fgm = arr.reduce((s, g) => s + g.fgm, 0);
          return fga > 0 ? round1((fgm / fga) * 100) : null;
        },
      },
      {
        id: 'fg3pct40',
        groupSingle: 't_3pct',
        metricLabel: 'Acierto en Triples',
        thresholdLabel: '≥40% Triples colectivos',
        isPositive: true,
        breakoutAxis: 'exterior',
        unit: '%',
        test: (g) => (g.fg3Pct ?? (g.fg3a > 0 ? (g.fg3m / g.fg3a) * 100 : 0)) >= 40,
        extract: (g) => g.fg3Pct ?? (g.fg3a > 0 ? (g.fg3m / g.fg3a) * 100 : 0),
        sliceAvg: (arr) => {
          const fg3a = arr.reduce((s, g) => s + g.fg3a, 0);
          const fg3m = arr.reduce((s, g) => s + g.fg3m, 0);
          return fg3a > 0 ? round1((fg3m / fg3a) * 100) : null;
        },
      },
      {
        id: 'tov_lt10',
        groupSingle: 't_tov_low',
        metricLabel: 'Cuidado del Balón',
        thresholdLabel: 'Cuidado élite: ≤10 Pérdidas',
        isPositive: true,
        unit: ' TO',
        test: (g) => g.tov <= 10,
        extract: (g) => g.tov,
      },
      {
        id: 'stl10',
        groupSingle: 't_stl',
        metricLabel: 'Robos de Equipo',
        thresholdLabel: 'Manos rápidas: 10+ Robos de equipo',
        isPositive: true,
        unit: ' STL',
        test: (g) => g.stl >= 10,
        extract: (g) => g.stl,
      },
      {
        id: 'blk8',
        groupSingle: 't_blk',
        metricLabel: 'Tapones de Equipo',
        thresholdLabel: 'Muro defensivo: 8+ Tapones de equipo',
        isPositive: true,
        unit: ' BLK',
        test: (g) => g.blk >= 8,
        extract: (g) => g.blk,
      },

      // --- Rachas Negativas de Equipo ---
      {
        id: 'pts_lt100',
        groupSingle: 't_cold_pts',
        metricLabel: 'Ataque Colapsado',
        thresholdLabel: 'Colapso ofensivo: ≤100 PTS anotados',
        isPositive: false,
        unit: ' PTS',
        test: (g) => g.pointsFor <= 100,
        extract: (g) => g.pointsFor,
      },
      {
        id: 'pts_lt105',
        groupSingle: 't_cold_pts',
        metricLabel: 'Ataque Seco',
        thresholdLabel: 'Ataque espeso: ≤105 PTS anotados',
        isPositive: false,
        unit: ' PTS',
        test: (g) => g.pointsFor <= 105,
        extract: (g) => g.pointsFor,
      },
      {
        id: 'def_gt125',
        groupSingle: 't_bad_def',
        metricLabel: 'Defensa Abierta',
        thresholdLabel: 'Descalabro defensivo: 125+ PTS recibidos',
        isPositive: false,
        unit: ' PTS',
        test: (g) => g.pointsAgainst >= 125,
        extract: (g) => g.pointsAgainst,
      },
      {
        id: 'def_gt120',
        groupSingle: 't_bad_def',
        metricLabel: 'Defensa Frágil',
        thresholdLabel: 'Hemorragia defensiva: 120+ PTS recibidos',
        isPositive: false,
        unit: ' PTS',
        test: (g) => g.pointsAgainst >= 120,
        extract: (g) => g.pointsAgainst,
      },
      {
        id: 't_net_rtg_neg8',
        groupSingle: 't_netrtg_neg',
        metricLabel: 'Net Rating Negativo',
        thresholdLabel: 'Superados en rotación: NetRtg ≤ -8.0',
        isPositive: false,
        breakoutAxis: 'minutes_usage',
        unit: '',
        test: (g) => g.netRtg <= -8,
        extract: (g) => g.netRtg,
      },
      {
        id: 'tov18',
        groupSingle: 't_tov_high',
        metricLabel: 'Pérdidas de Equipo',
        thresholdLabel: 'Descontrol de balón: 18+ TO de equipo',
        isPositive: false,
        unit: ' TO',
        test: (g) => g.tov >= 18,
        extract: (g) => g.tov,
      },
      {
        id: 'tov16',
        groupSingle: 't_tov_high',
        metricLabel: 'Pérdidas de Equipo',
        thresholdLabel: 'Pérdidas masivas: 16+ TO de equipo',
        isPositive: false,
        unit: ' TO',
        test: (g) => g.tov >= 16,
        extract: (g) => g.tov,
      },
      {
        id: 'cold_fg_lt42',
        groupSingle: 't_cold_fg',
        metricLabel: 'Acierto en Tiro',
        thresholdLabel: 'Pésimo tiro colectivo: <42% TC',
        isPositive: false,
        breakoutAxis: 'efficiency',
        unit: '%',
        test: (g) => (g.fgPct ?? (g.fga > 0 ? (g.fgm / g.fga) * 100 : 0)) < 42,
        extract: (g) => g.fgPct ?? (g.fga > 0 ? (g.fgm / g.fga) * 100 : 0),
        sliceAvg: (arr) => {
          const fga = arr.reduce((s, g) => s + g.fga, 0);
          const fgm = arr.reduce((s, g) => s + g.fgm, 0);
          return fga > 0 ? round1((fgm / fga) * 100) : null;
        },
      },
      {
        id: 'cold_fg_lt44',
        groupSingle: 't_cold_fg',
        metricLabel: 'Acierto en Tiro',
        thresholdLabel: 'Mal tiro colectivo: <44% TC',
        isPositive: false,
        breakoutAxis: 'efficiency',
        unit: '%',
        test: (g) => (g.fgPct ?? (g.fga > 0 ? (g.fgm / g.fga) * 100 : 0)) < 44,
        extract: (g) => g.fgPct ?? (g.fga > 0 ? (g.fgm / g.fga) * 100 : 0),
        sliceAvg: (arr) => {
          const fga = arr.reduce((s, g) => s + g.fga, 0);
          const fgm = arr.reduce((s, g) => s + g.fgm, 0);
          return fga > 0 ? round1((fgm / fga) * 100) : null;
        },
      },
      {
        id: 'cold_3p_lt30',
        groupSingle: 't_cold_3p',
        metricLabel: 'Acierto en Triples',
        thresholdLabel: 'Manta mojada: <30% Triples colectivos',
        isPositive: false,
        breakoutAxis: 'exterior',
        unit: '%',
        test: (g) => (g.fg3Pct ?? (g.fg3a > 0 ? (g.fg3m / g.fg3a) * 100 : 0)) < 30,
        extract: (g) => g.fg3Pct ?? (g.fg3a > 0 ? (g.fg3m / g.fg3a) * 100 : 0),
        sliceAvg: (arr) => {
          const fg3a = arr.reduce((s, g) => s + g.fg3a, 0);
          const fg3m = arr.reduce((s, g) => s + g.fg3m, 0);
          return fg3a > 0 ? round1((fg3m / fg3a) * 100) : null;
        },
      },
      {
        id: 'low_ast20',
        groupSingle: 't_low_ast',
        metricLabel: 'Circulación de Balón',
        thresholdLabel: 'Juego individualista: ≤20 AST de equipo',
        isPositive: false,
        unit: ' AST',
        test: (g) => g.ast <= 20,
        extract: (g) => g.ast,
      },
    ];

    const teamCheckResults: Array<{
      check: (typeof teamChecks)[number];
      count: number;
    }> = [];

    for (const tc of teamChecks) {
      let count = 0;
      for (let i = 0; i < games.length; i++) {
        if (tc.test(games[i])) count++;
        else break;
      }
      if (count >= minStreakGames) {
        teamCheckResults.push({ check: tc, count });
      }
    }

    const tGroupBest = new Map<string, { check: (typeof teamChecks)[number]; count: number }>();
    const tEligibleResults: Array<{ check: (typeof teamChecks)[number]; count: number }> = [];

    const tMaxCounts = new Map<string, number>();
    for (const res of teamCheckResults) {
      if (res.check.groupSingle) {
        const curMax = tMaxCounts.get(res.check.groupSingle) || 0;
        if (res.count > curMax) tMaxCounts.set(res.check.groupSingle, res.count);
      }
    }

    for (const res of teamCheckResults) {
      const gKey = res.check.groupSingle;
      if (!gKey) {
        tEligibleResults.push(res);
        continue;
      }

      const existing = tGroupBest.get(gKey);
      const groupMax = tMaxCounts.get(gKey) || 0;

      if (!existing) {
        tGroupBest.set(gKey, res);
      } else {
        const isHarder = teamChecks.indexOf(res.check) < teamChecks.indexOf(existing.check);
        const isMuchLonger = res.count > existing.count * 1.4;

        if (isMuchLonger) {
          tGroupBest.set(gKey, res);
        } else if (isHarder && res.count >= groupMax * 0.75) {
          tGroupBest.set(gKey, res);
        }
      }
    }

    for (const best of tGroupBest.values()) {
      tEligibleResults.push(best);
    }

    for (const { check: tc, count } of tEligibleResults) {
      const evalSlice =
        tc.sliceAvg ||
        ((arr: TeamGameLog[]) =>
          arr.length > 0 ? round1(mean(arr.map(tc.extract))) : null);

      const streakSlice = games.slice(0, count);
      const streakVal = evalSlice(streakSlice) ?? round1(mean(streakSlice.map(tc.extract)));
      const winRef = evalSlice(winSlice) ?? round1(mean(winSlice.map(tc.extract)));
      const currentSeasonAvg = evalSlice(tGames2027);
      const prevSeasonAvg = evalSlice(tGames2026);
      const fallbackBase =
        evalSlice(games) ?? round1(mean(games.map(tc.extract)));
      const seasonBase = currentSeasonAvg ?? prevSeasonAvg ?? fallbackBase;

      streaks.push({
        id: `streak-t-${team.id}-${tc.id}`,
        entityType: 'team',
        entityId: team.id,
        entityName: team.name,
        subtitle: `Conf. ${team.conference} · ${team.wins}-${team.losses}`,
        teamAbbr: team.abbreviation,
        streakLabel: `${count} PJ consecutivos`,
        metricLabel: tc.metricLabel,
        thresholdLabel: tc.thresholdLabel,
        count,
        windowAvgDuringStreak: streakVal,
        seasonBaseline: seasonBase,
        currentSeasonAvg,
        currentSeasonGames: tGames2027.length,
        prevSeasonAvg,
        prevSeasonGames: tGames2026.length,
        isPositive: tc.isPositive,
        lastGameDate: games[0]?.date || '',
        breakoutAxis: tc.breakoutAxis,
        windowAvgRef: winRef,
        windowDeltaVsSeason: round1(winRef - seasonBase),
        unit: tc.unit,
      });
    }
  }

  return streaks.sort((a, b) => b.count - a.count);
}

export function computeConsistencyTable(
  players: PlayerSummary[],
  minMinutes: number,
  windowSize: WindowSize = 5
): ConsistencyEntry[] {
  const rows: ConsistencyEntry[] = [];

  for (const p of players) {
    const games = p.games;
    if (games.length < 3) continue;
    const minAvg = mean(games.map((g) => g.minutes));
    if (minAvg < minMinutes) continue;

    const ptsArr = games.map((g) => g.points);
    const praArr = games.map((g) => g.pra);
    const gmScAvg = mean(games.map((g) => g.gameScore));

    const ptsAvg = mean(ptsArr);
    const ptsSd = stdDev(ptsArr);
    const praAvg = mean(praArr);
    const praSd = stdDev(praArr);

    const winSlice = games.slice(0, Math.min(windowSize, games.length));
    const ptsWin = mean(winSlice.map((g) => g.points));
    const praWin = mean(winSlice.map((g) => g.pra));
    const tsBase = calcWeightedTsPct(games);
    const tsWin = calcWeightedTsPct(winSlice);

    const cvPra = praSd / Math.max(10, praAvg);
    const rawScore = Math.round(100 - (cvPra - 0.12) * 210);
    const consistencyScore = Math.max(18, Math.min(98, rawScore));

    let profileLabel = 'Estable';
    if (consistencyScore >= 78) profileLabel = 'Reloj suizo';
    else if (consistencyScore >= 62) profileLabel = 'Estable';
    else if (consistencyScore >= 46) profileLabel = 'Variable';
    else profileLabel = 'Todo o nada';

    const threshold85 = ptsAvg * 0.85;
    const hits = games.filter((g) => g.points >= threshold85).length;
    const hitRate20Pts = Math.round((hits / games.length) * 100);

    rows.push({
      entityId: p.id,
      entityName: p.name,
      teamAbbr: p.teamAbbr,
      position: p.position,
      gamesPlayed: games.length,
      minutesAvg: round1(minAvg),
      ptsAvg: round1(ptsAvg),
      ptsStdDev: round1(ptsSd),
      ptsFloor: round1(Math.max(0, ptsAvg - ptsSd)),
      ptsCeiling: round1(ptsAvg + ptsSd),
      praAvg: round1(praAvg),
      praStdDev: round1(praSd),
      praFloor: round1(Math.max(0, praAvg - praSd)),
      praCeiling: round1(praAvg + praSd),
      gmScAvg: round1(gmScAvg),
      consistencyScore,
      profileLabel,
      hitRate20Pts,
      windowGames: winSlice.length,
      ptsWindowAvg: round1(ptsWin),
      ptsWindowDelta: round1(ptsWin - ptsAvg),
      praWindowAvg: round1(praWin),
      praWindowDelta: round1(praWin - praAvg),
      tsSeasonAvg: round1(tsBase),
      tsWindowAvg: round1(tsWin),
      tsWindowDelta: round1(tsWin - tsBase),
    });
  }

  return rows.sort((a, b) => b.consistencyScore - a.consistencyScore);
}

export function sliceGamesByRange<
  T extends { date: string; isHome: boolean; isBackToBack: boolean }
>(games: T[], sel: RangeSelection): T[] {
  switch (sel.preset) {
    case 'last_3':
      return games.slice(0, 3);
    case 'last_5':
      return games.slice(0, 5);
    case 'last_10':
      return games.slice(0, 10);
    case 'prev_5':
      return games.slice(5, 10);
    case 'prev_10':
      return games.slice(10, 20);
    case 'home_only':
      return games.filter((g) => g.isHome);
    case 'away_only':
      return games.filter((g) => !g.isHome);
    case 'b2b_only':
      return games.filter((g) => g.isBackToBack);
    case 'rested_only':
      return games.filter((g) => !g.isBackToBack);
    case 'custom_dates': {
      return games.filter((g) => {
        const day = g.date.slice(0, 10);
        if (sel.startDate && day < sel.startDate) return false;
        if (sel.endDate && day > sel.endDate) return false;
        return true;
      });
    }
    case 'season_all':
    default:
      return games;
  }
}

export function comparePlayerSlices(
  sliceA: PlayerGameLog[],
  sliceB: PlayerGameLog[]
): { rows: ComparisonMetricRow[]; insights: string[] } {
  const calc = (arr: PlayerGameLog[]) => {
    if (arr.length === 0) {
      return {
        pts: 0,
        min: 0,
        reb: 0,
        oreb: 0,
        ast: 0,
        stocks: 0,
        tov: 0,
        plusMinus: 0,
        fga: 0,
        fgPct: 0,
        fg3m: 0,
        fg3Pct: 0,
        fta: 0,
        usgEst: 0,
        tsPct: 0,
        efgPct: 0,
        gameScore: 0,
        astTo: 0,
        pra: 0,
      };
    }
    const fgm = arr.reduce((s, g) => s + g.fgm, 0);
    const fga = arr.reduce((s, g) => s + g.fga, 0);
    const fg3m = arr.reduce((s, g) => s + g.fg3m, 0);
    const fg3a = arr.reduce((s, g) => s + g.fg3a, 0);
    const fta = arr.reduce((s, g) => s + g.fta, 0);
    const ptsTot = arr.reduce((s, g) => s + g.points, 0);
    const astTot = arr.reduce((s, g) => s + g.assists, 0);
    const tovTot = arr.reduce((s, g) => s + g.turnovers, 0);
    const tsDenom = 2 * (fga + 0.44 * fta);

    return {
      pts: mean(arr.map((g) => g.points)),
      min: mean(arr.map((g) => g.minutes)),
      reb: mean(arr.map((g) => g.rebounds)),
      oreb: mean(arr.map((g) => g.oreb)),
      ast: mean(arr.map((g) => g.assists)),
      stocks: mean(arr.map((g) => g.stocks)),
      tov: mean(arr.map((g) => g.turnovers)),
      plusMinus: mean(arr.map((g) => g.plusMinus)),
      fga: mean(arr.map((g) => g.fga)),
      fgPct: fga > 0 ? (fgm / fga) * 100 : 0,
      fg3m: mean(arr.map((g) => g.fg3m)),
      fg3Pct: fg3a > 0 ? (fg3m / fg3a) * 100 : 0,
      fta: mean(arr.map((g) => g.fta)),
      usgEst: mean(arr.map((g) => g.usgEst)),
      tsPct: tsDenom > 0 ? (ptsTot / tsDenom) * 100 : 0,
      efgPct: fga > 0 ? ((fgm + 0.5 * fg3m) / fga) * 100 : 0,
      gameScore: mean(arr.map((g) => g.gameScore)),
      astTo: tovTot > 0 ? astTot / tovTot : astTot,
      pra: mean(arr.map((g) => g.pra)),
    };
  };

  const a = calc(sliceA);
  const b = calc(sliceB);

  const defs: Array<{
    key: keyof typeof a;
    label: string;
    unit: string;
    group: 'basic' | 'advanced';
    inverseGood?: boolean;
  }> = [
    // Basic
    { key: 'pts', label: 'Puntos por partido', unit: 'PTS', group: 'basic' },
    { key: 'min', label: 'Minutos en pista', unit: 'MIN', group: 'basic' },
    { key: 'reb', label: 'Rebotes totales', unit: 'REB', group: 'basic' },
    { key: 'oreb', label: 'Rebotes ofensivos', unit: 'OR', group: 'basic' },
    { key: 'ast', label: 'Asistencias', unit: 'AST', group: 'basic' },
    { key: 'stocks', label: 'Robos + Tapones (Stocks)', unit: 'STK', group: 'basic' },
    { key: 'fga', label: 'Tiros de campo intentados', unit: 'TCI', group: 'basic' },
    { key: 'fgPct', label: 'Acierto en tiros de campo', unit: '%', group: 'basic' },
    { key: 'fg3m', label: 'Triples anotados', unit: '3PM', group: 'basic' },
    { key: 'fg3Pct', label: 'Porcentaje en triples', unit: '%', group: 'basic' },
    { key: 'fta', label: 'Tiros libres intentados', unit: 'TLI', group: 'basic' },
    {
      key: 'tov',
      label: 'Pérdidas de balón',
      unit: 'PER',
      group: 'basic',
      inverseGood: true,
    },
    // Advanced
    { key: 'usgEst', label: 'Uso ofensivo estimado (USG%)', unit: '%', group: 'advanced' },
    { key: 'tsPct', label: 'Tiro Verdadero (TS%)', unit: '%', group: 'advanced' },
    { key: 'efgPct', label: 'Tiro de Campo Efectivo (eFG%)', unit: '%', group: 'advanced' },
    { key: 'gameScore', label: 'Valoración Game Score (GmSc)', unit: 'GmSc', group: 'advanced' },
    { key: 'plusMinus', label: 'Impacto Más/Menos en pista', unit: '+/-', group: 'advanced' },
    { key: 'astTo', label: 'Ratio Asistencias / Pérdida', unit: 'A/P', group: 'advanced' },
    { key: 'pra', label: 'Producción combinada (PRA)', unit: 'PRA', group: 'advanced' },
  ];

  const rows: ComparisonMetricRow[] = defs.map((d) => {
    const valA = round1(a[d.key]);
    const valB = round1(b[d.key]);
    const absDiff = round1(valA - valB);
    const denom =
      d.key === 'plusMinus' ? Math.max(6, Math.abs(b[d.key]) + 4) : Math.abs(b[d.key]);
    const pctDiff = round1(denom > 0 ? ((a[d.key] - b[d.key]) / denom) * 100 : 0);
    return {
      key: d.key,
      label: d.label,
      unit: d.unit,
      group: d.group,
      rangeAValue: valA,
      rangeBValue: valB,
      absDiff,
      pctDiff,
      inverseGood: d.inverseGood,
    };
  });

  const insights: string[] = [];
  if (sliceA.length > 0 && sliceB.length > 0) {
    const ptsDiff = a.pts - b.pts;
    const usgDiff = a.usgEst - b.usgEst;
    const tsDiff = a.tsPct - b.tsPct;
    const minDiff = a.min - b.min;

    if (Math.abs(ptsDiff) >= 2.0) {
      insights.push(
        `Variación anotadora de ${formatSigned(ptsDiff)} PTS en Tramo A (${a.pts.toFixed(
          1
        )} vs ${b.pts.toFixed(1)} en Tramo B).`
      );
    }
    if (Math.abs(usgDiff) >= 2.2 || Math.abs(minDiff) >= 2.5) {
      insights.push(
        `Cambio en cuota de protagonismo: ${formatSigned(
          usgDiff,
          1,
          ' pp'
        )} en Uso USG% (${a.usgEst.toFixed(1)}% vs ${b.usgEst.toFixed(
          1
        )}%) y ${formatSigned(minDiff)} MIN.`
      );
    }
    if (Math.abs(tsDiff) >= 4.0) {
      insights.push(
        `Eficiencia real de tiro (TS%): pasa de ${b.tsPct.toFixed(
          1
        )}% en Tramo B a ${a.tsPct.toFixed(1)}% en Tramo A (${formatSigned(
          tsDiff,
          1,
          ' pp'
        )}).`
      );
    }
    if (insights.length === 0) {
      insights.push(
        'Volumen de uso (USG%) y eficiencia verdadera (TS%) muy homogéneos entre ambos tramos.'
      );
    }
  }

  return { rows, insights };
}

export function compareTeamSlices(
  sliceA: TeamGameLog[],
  sliceB: TeamGameLog[]
): { rows: ComparisonMetricRow[]; insights: string[] } {
  const calc = (arr: TeamGameLog[]) => {
    if (arr.length === 0) {
      return {
        winPct: 0,
        pf: 0,
        pa: 0,
        diff: 0,
        fg3m: 0,
        oreb: 0,
        reb: 0,
        ast: 0,
        offRtg: 0,
        defRtg: 0,
        netRtg: 0,
        pace: 0,
        efgPct: 0,
        tsPct: 0,
        orebPct: 0,
        tovPct: 0,
      };
    }
    const wins = arr.filter((g) => g.result === 'W').length;
    return {
      winPct: (wins / arr.length) * 100,
      pf: mean(arr.map((g) => g.pointsFor)),
      pa: mean(arr.map((g) => g.pointsAgainst)),
      diff: mean(arr.map((g) => g.differential)),
      fg3m: mean(arr.map((g) => g.fg3m)),
      oreb: mean(arr.map((g) => g.oreb)),
      reb: mean(arr.map((g) => g.reb)),
      ast: mean(arr.map((g) => g.ast)),
      offRtg: mean(arr.map((g) => g.offRtg)),
      defRtg: mean(arr.map((g) => g.defRtg)),
      netRtg: mean(arr.map((g) => g.netRtg)),
      pace: mean(arr.map((g) => g.pace)),
      efgPct: mean(arr.map((g) => g.efgPct)),
      tsPct: mean(arr.map((g) => g.tsPct)),
      orebPct: mean(arr.map((g) => g.orebPct)),
      tovPct: mean(arr.map((g) => g.tovPct)),
    };
  };

  const a = calc(sliceA);
  const b = calc(sliceB);

  const defs: Array<{
    key: keyof typeof a;
    label: string;
    unit: string;
    group: 'basic' | 'advanced';
    inverseGood?: boolean;
  }> = [
    // Basic
    { key: 'winPct', label: 'Porcentaje de victorias', unit: '%', group: 'basic' },
    { key: 'pf', label: 'Puntos anotados (Ataque)', unit: 'PTS', group: 'basic' },
    {
      key: 'pa',
      label: 'Puntos encajados (Defensa)',
      unit: 'PTS',
      group: 'basic',
      inverseGood: true,
    },
    { key: 'diff', label: 'Diferencial bruto de marcador', unit: 'DIF', group: 'basic' },
    { key: 'fg3m', label: 'Triples anotados por partido', unit: '3PM', group: 'basic' },
    { key: 'oreb', label: 'Rebotes ofensivos por partido', unit: 'OR', group: 'basic' },
    { key: 'ast', label: 'Asistencias por partido', unit: 'AST', group: 'basic' },
    // Advanced & Four Factors
    {
      key: 'offRtg',
      label: 'Eficiencia Ofensiva (OffRtg / 100 pos)',
      unit: 'ORTG',
      group: 'advanced',
    },
    {
      key: 'defRtg',
      label: 'Eficiencia Defensiva (DefRtg / 100 pos)',
      unit: 'DRTG',
      group: 'advanced',
      inverseGood: true,
    },
    {
      key: 'netRtg',
      label: 'Net Rating (Diferencial / 100 pos)',
      unit: 'NRTG',
      group: 'advanced',
    },
    {
      key: 'pace',
      label: 'Ritmo real (Pace · posesiones / 48m)',
      unit: 'POS',
      group: 'advanced',
    },
    {
      key: 'efgPct',
      label: '4 Factores: Tiro Efectivo (eFG%)',
      unit: '%',
      group: 'advanced',
    },
    {
      key: 'tsPct',
      label: 'Tiro Verdadero colectivo (TS%)',
      unit: '%',
      group: 'advanced',
    },
    {
      key: 'orebPct',
      label: '4 Factores: % Rebote Ofensivo (OREB%)',
      unit: '%',
      group: 'advanced',
    },
    {
      key: 'tovPct',
      label: '4 Factores: % Pérdidas por posesión (TOV%)',
      unit: '%',
      group: 'advanced',
      inverseGood: true,
    },
  ];

  const rows: ComparisonMetricRow[] = defs.map((d) => {
    const valA = round1(a[d.key]);
    const valB = round1(b[d.key]);
    const absDiff = round1(valA - valB);
    const denom =
      d.key === 'diff' || d.key === 'netRtg'
        ? Math.max(8, Math.abs(b[d.key]) + 5)
        : Math.abs(b[d.key]);
    const pctDiff = round1(denom > 0 ? ((a[d.key] - b[d.key]) / denom) * 100 : 0);
    return {
      key: d.key,
      label: d.label,
      unit: d.unit,
      group: d.group,
      rangeAValue: valA,
      rangeBValue: valB,
      absDiff,
      pctDiff,
      inverseGood: d.inverseGood,
    };
  });

  const insights: string[] = [];
  if (sliceA.length > 0 && sliceB.length > 0) {
    const netChange = a.netRtg - b.netRtg;
    const offChange = a.offRtg - b.offRtg;
    const defChange = a.defRtg - b.defRtg;
    const paceChange = a.pace - b.pace;

    if (Math.abs(netChange) >= 2.5) {
      insights.push(
        `El Net Rating varía en ${formatSigned(
          netChange
        )} pts/100 pos (${formatSigned(a.netRtg)} en Tramo A frente a ${formatSigned(
          b.netRtg
        )} en Tramo B).`
      );
    }
    if (Math.abs(offChange) >= Math.abs(defChange) && Math.abs(offChange) >= 2.5) {
      insights.push(
        `Impulsado por la eficiencia ofensiva: ${formatSigned(
          offChange
        )} en OffRtg (${a.efgPct.toFixed(1)}% eFG en Tramo A).`
      );
    } else if (Math.abs(defChange) >= 2.5) {
      insights.push(
        `Impulsado por la defensa: ${formatSigned(
          defChange
        )} en DefRtg (encaja ${a.defRtg.toFixed(1)} pts/100 pos en Tramo A).`
      );
    }
    if (Math.abs(paceChange) >= 2.0) {
      insights.push(
        `Cambio de velocidad: juega a ${a.pace.toFixed(
          1
        )} posesiones/48m (${formatSigned(paceChange)} respecto a Tramo B).`
      );
    }
    if (insights.length === 0) {
      insights.push(
        'Ratings por 100 posesiones y Cuatro Factores muy estables entre ambos periodos.'
      );
    }
  }

  return { rows, insights };
}
