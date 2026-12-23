import type {
  GameBoxScorePlayerLine,
  GameInactiveOrDnpItem,
  GameNarrativePayload,
  GameOfficialReportData,
  GameReportTeamSide,
} from '../../types/nba';
import type { SortPrimitive } from '../../utils/tableSort';

export type ModalTabId = 'scouting' | 'shotmap' | 'timeline' | 'headToHead' | 'boxscore';

export interface MatchupColors {
  awayColor: string;
  homeColor: string;
  awayUsedSecondary: boolean;
}

export function formatDurationHuman(mins: number | null): string | null {
  if (!mins || mins <= 0) return null;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m} min`;
}

export function ScoutingTabSuspenseFallback({ label }: { label: string }) {
  return (
    <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg p-6 space-y-4 animate-pulse">
      <div className="flex items-center gap-2 text-xs text-orange-400">
        <span className="inline-block w-2 h-2 rounded-full bg-orange-400" />
        <span>{label}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="h-24 bg-[#0B1120] border border-[#1E293B] rounded-lg" />
        <div className="h-24 bg-[#0B1120] border border-[#1E293B] rounded-lg" />
      </div>
      <div className="h-48 bg-[#0B1120] border border-[#1E293B] rounded-lg" />
    </div>
  );
}

export type TeamStatsSortCol = 'label' | 'away' | 'home' | 'diff' | 'pulse';

export function resolveBoxscorePlayerSortValue(
  p: GameBoxScorePlayerLine,
  colKey: string
): SortPrimitive {
  switch (colKey) {
    case 'name':
      return p.name;
    case 'min':
      return p.minutes;
    case 'pts':
      return p.points;
    case 'fgm':
      return p.fgm;
    case 'fga':
      return p.fga;
    case 'fgPct':
      return p.fgPct;
    case 'fg3m':
      return p.fg3m;
    case 'fg3a':
      return p.fg3a;
    case 'fg3Pct':
      return p.fg3Pct;
    case 'ftm':
      return p.ftm;
    case 'fta':
      return p.fta;
    case 'ftPct':
      return p.ftPct;
    case 'oreb':
      return p.oreb;
    case 'dreb':
      return p.dreb;
    case 'reb':
      return p.rebounds;
    case 'ast':
      return p.assists;
    case 'stl':
      return p.steals;
    case 'blk':
      return p.blocks;
    case 'tov':
      return p.turnovers;
    case 'pf':
      return p.fouls;
    case 'plusMinus':
      return p.plusMinus;
    case 'gameScore':
      return p.gameScore;
    case 'tsPct':
      return p.tsPct;
    case 'usgEst':
      return p.usgEst || 0;
    default:
      return p.points;
  }
}

export function buildCompletePasoBMarkdown(
  report: GameOfficialReportData,
  narrative: GameNarrativePayload | null
): string {
  const lines: string[] = [];
  lines.push(`# ${report.pasoBTitle}`);
  if (narrative?.pressHeadline) {
    lines.push(`**${narrative.pressHeadline}**`);
  }
  if (narrative?.pressLead) {
    lines.push(`_${narrative.pressLead}_`);
  }
  lines.push('');

  if (narrative?.tacticalKeys && narrative.tacticalKeys.length > 0) {
    lines.push('## 3 CLAVES TÁCTICAS DEL PARTIDO');
    for (const tk of narrative.tacticalKeys) {
      lines.push(`- **${tk.title}**: ${tk.summary}`);
    }
    lines.push('');
  }

  if (report.periods.length > 0) {
    const qHeaders = report.periods.map((p) => p.label).join(' | ');
    const awayQs = report.periods.map((p) => p.awayScore).join(' | ');
    const homeQs = report.periods.map((p) => p.homeScore).join(' | ');
    lines.push(`| Equipo | ${qHeaders} | FINAL |`);
    lines.push(
      `| :--- | ${report.periods.map(() => ':---:').join(' | ')} | :---: |`
    );
    lines.push(
      `| **${report.away.abbr}** | ${awayQs} | **${report.away.score}** |`
    );
    lines.push(
      `| **${report.home.abbr}** | ${homeQs} | **${report.home.score}** |`
    );
    lines.push('');
  }

  lines.push('## GUION Y PUNTO DE QUIEBRE');
  lines.push(
    narrative?.gameFlowSection ||
      `Encuentro decidido con marcador ${report.away.score}-${report.home.score} y tramo clave en ${report.decisivePeriodLabel}.`
  );
  lines.push('');

  lines.push('## PIZARRA, AJUSTES Y ROTACIÓN');
  lines.push(
    narrative?.chalkboardSection ||
      `Eficiencia ofensiva: ${report.away.abbr} ${report.away.totals.offRtg.toFixed(1)} vs ${report.home.abbr} ${report.home.totals.offRtg.toFixed(1)}.`
  );
  lines.push('');

  if (narrative?.defensiveMatchupsSection) {
    lines.push('## EMPAREJAMIENTOS Y PIZARRA DEFENSIVA');
    lines.push(narrative.defensiveMatchupsSection);
    if (narrative.tacticalProfile) {
      const tp = narrative.tacticalProfile;
      lines.push(
        `Four Factors: ${tp.away.abbr} (eFG ${tp.away.efgPct}% · TOV ${tp.away.tovPct}% · OREB ${tp.away.orebPct}% · FTr ${tp.away.ftRate}%) vs ${tp.home.abbr} (eFG ${tp.home.efgPct}% · TOV ${tp.home.tovPct}% · OREB ${tp.home.orebPct}% · FTr ${tp.home.ftRate}%). Factor decisivo: ${tp.decisiveFactorLabel}.`
      );
    }
    lines.push('');
  }

  if (narrative?.dynamicSpotlight) {
    lines.push(`## ${narrative.dynamicSpotlight.title.toUpperCase()}`);
    lines.push(narrative.dynamicSpotlight.body);
    lines.push('');
  }

  lines.push('## FACTOR X Y DUELO DE LÍDERES');
  if (narrative?.xFactorSection) {
    lines.push(narrative.xFactorSection);
    lines.push('');
  }

  lines.push('## ESPAÑOLES');
  lines.push(
    narrative?.spanishSection || report.spanishPlayersReport.summaryLine
  );
  lines.push('');

  if (narrative?.postgameQuotes && narrative.postgameQuotes.length > 0) {
    lines.push('## VOCES DEL VESTUARIO');
    for (const q of narrative.postgameQuotes) {
      lines.push(
        `> «${q.quoteEs}» — **${q.speaker}**${q.teamAbbr ? ` (${q.teamAbbr})` : ''}${q.sourceTitle ? ` · ${q.sourceTitle}` : ''}`
      );
    }
    lines.push('');
  }

  lines.push('## CARA A CARA: EQUIPOS');
  lines.push(
    `| Métrica | ${report.away.name} (${report.away.abbr}) | ${report.home.name} (${report.home.abbr}) | Ventaja |`
  );
  lines.push('| :--- | :---: | :---: | :---: |');
  for (const r of report.teamComparisonRows) {
    lines.push(
      `| ${r.label} | ${r.awayDisplay} | ${r.homeDisplay} | ${r.diffDisplay} |`
    );
  }
  lines.push('');

  lines.push('## PARTE DE BAJAS E INCIDENCIAS');
  for (const side of [report.away, report.home]) {
    if (side.absencesAndDnp.length === 0) {
      lines.push(`- **${side.name} (${side.abbr})**: Sin bajas ni ausencias registradas.`);
    } else {
      const formattedAbs = side.absencesAndDnp
        .map(
          (a) =>
            `#${a.jersey} ${a.name} [${a.statusLabel || 'Baja'} — ${a.note}]`
        )
        .join('; ');
      lines.push(`- **${side.name} (${side.abbr})**: ${formattedAbs}`);
    }
  }
  lines.push('');

  lines.push('## CARA A CARA: LÍDERES INDIVIDUALES (17 CATEGORÍAS)');
  lines.push(
    `| Categoría | ${report.away.abbr} (Visitante) | ${report.home.abbr} (Local) | Ventaja |`
  );
  lines.push('| :--- | :--- | :--- | :---: |');
  for (const l of report.leaderComparisonRows) {
    lines.push(
      `| ${l.categoryLabel} | ${l.awayFormatted} | ${l.homeFormatted} | ${l.diffDisplay || '—'} |`
    );
  }
  lines.push('');

  lines.push('## 05. HITOS, VEREDICTO Y PODIO');
  if (narrative?.verdictSection) {
    lines.push(narrative.verdictSection);
    lines.push('');
  }

  const formatPodiumLine = (side: GameReportTeamSide) =>
    side.podium
      .map(
        (p) =>
          `${'⭐'.repeat(p.stars)} #${p.jersey} ${p.name} (${p.points}P/${p.rebounds}R/${p.assists}A)`
      )
      .join(' | ');

  lines.push('**Podio del Partido:**');
  lines.push(`- **${report.away.name}**: ${formatPodiumLine(report.away)}`);
  lines.push(`- **${report.home.name}**: ${formatPodiumLine(report.home)}`);
  lines.push('');

  lines.push('## 06. PRÓXIMOS PARTIDOS');
  for (const side of [report.away, report.home]) {
    const ng = side.nextGame;
    const rivalStr = ng.hasScheduledGame
      ? `${ng.isHome ? 'vs' : '@'} ${ng.opponentName} (${ng.opponentAbbr})`
      : ng.opponentName;
    const arenaStr = ng.arenaName
      ? `${ng.arenaName}${ng.arenaCity ? `, ${ng.arenaCity}` : ''}`
      : 'Por confirmar';
    const fatigueStr = ng.fatigueDetail ? ` · Descanso: ${ng.fatigueDetail}` : '';
    lines.push(
      `- **${side.name} (${side.abbr})**: Balance ${ng.record} · ${ng.conferenceRank}º Conf. ${ng.conference} · Racha ${ng.streakCode} | Próximo rival: ${rivalStr} · ${ng.dateFormatted} (${ng.timeFormatted}) · Estadio: ${arenaStr}${fatigueStr}`
    );
  }

  return lines.join('\n');
}

export function computeLeaderBarSplit(
  awayVal: number,
  homeVal: number,
  lowerIsBetter?: boolean
): { awayPct: number; homePct: number } {
  if (Math.abs(awayVal - homeVal) < 0.04) {
    return { awayPct: 50, homePct: 50 };
  }
  let effAway = awayVal;
  let effHome = homeVal;

  if (awayVal < 0 || homeVal < 0) {
    const shift = Math.abs(Math.min(awayVal, homeVal)) + 2;
    effAway = awayVal + shift;
    effHome = homeVal + shift;
  }

  if (lowerIsBetter) {
    const invAway = Math.max(0.5, effHome + 0.5);
    const invHome = Math.max(0.5, effAway + 0.5);
    effAway = invAway;
    effHome = invHome;
  }

  const sum = effAway + effHome;
  if (sum <= 0) return { awayPct: 50, homePct: 50 };
  let awayPct = Math.min(88, Math.max(12, Math.round((effAway / sum) * 1000) / 10));
  if (effAway > effHome && awayPct < 52) awayPct = 52;
  if (effHome > effAway && awayPct > 48) awayPct = 48;
  return { awayPct, homePct: Math.round((100 - awayPct) * 10) / 10 };
}

export function MatchupPulseBar({
  awayPct,
  homePct,
  awayColor,
  homeColor,
  betterSide,
  size = 'sm',
  className = '',
  title,
}: {
  awayPct: number;
  homePct: number;
  awayColor: string;
  homeColor: string;
  betterSide: 'away' | 'home' | 'tie';
  size?: 'xs' | 'sm' | 'md';
  className?: string;
  title?: string;
}) {
  const heightClass =
    size === 'md' ? 'h-3' : size === 'sm' ? 'h-2.5' : 'h-2';
  const tickClass =
    size === 'md'
      ? 'top-[-3px] bottom-[-3px] w-[2px]'
      : size === 'sm'
      ? 'top-[-2.5px] bottom-[-2.5px] w-[2px]'
      : 'top-[-2px] bottom-[-2px] w-[1.5px]';

  return (
    <div
      title={title}
      className={`relative w-full ${heightClass} ${className}`}
    >
      <div className="w-full h-full rounded-full overflow-hidden flex bg-[#0B1120] ring-1 ring-white/10">
        <div
          className="h-full transition-opacity"
          style={{
            width: `${awayPct}%`,
            backgroundColor: awayColor,
            opacity: betterSide === 'home' ? 0.78 : 1,
          }}
        />
        <div
          className="h-full transition-opacity"
          style={{
            width: `${homePct}%`,
            backgroundColor: homeColor,
            opacity: betterSide === 'away' ? 0.78 : 1,
          }}
        />
      </div>
      {/* Exact 50% equilibrium marker line */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full bg-white shadow-[0_0_0_1px_rgba(11,17,32,0.95)] z-10 ${tickClass}`}
      />
    </div>
  );
}

export function getAbsenceStatusMeta(item: GameInactiveOrDnpItem): {
  label: string;
  textClass: string;
  cardClass: string;
  isTechnical: boolean;
} {
  const st = item.statusType;
  if (st === 'coach_decision' || st === 'gleague') {
    return {
      label:
        item.statusLabel ||
        (st === 'gleague' ? 'Decisión técnica · G-League' : 'Decisión técnica'),
      textClass: 'text-slate-600 dark:text-slate-400',
      cardClass:
        'bg-white dark:bg-[#131C2E]/80 border-[#D5E0EC] dark:border-[#1E293B] text-slate-800 dark:text-slate-200',
      isTechnical: true,
    };
  }
  if (st === 'foul_out') {
    return {
      label: item.statusLabel || 'Expulsado (6 faltas)',
      textClass: 'text-orange-700 dark:text-orange-400',
      cardClass:
        'bg-orange-50 dark:bg-orange-950/20 border-orange-300/80 dark:border-orange-500/35 text-slate-900 dark:text-slate-100',
      isTechnical: false,
    };
  }
  if (st === 'in_game_setback') {
    return {
      label: item.statusLabel || 'Percance en pista',
      textClass: 'text-amber-700 dark:text-amber-300',
      cardClass:
        'bg-amber-50 dark:bg-amber-950/20 border-amber-300/80 dark:border-amber-500/35 text-slate-900 dark:text-slate-100',
      isTechnical: false,
    };
  }
  if (st === 'rest' || st === 'suspension_personal') {
    return {
      label: item.statusLabel || (st === 'rest' ? 'Descanso' : 'Baja oficial'),
      textClass: 'text-amber-700 dark:text-amber-300',
      cardClass:
        'bg-amber-50/75 dark:bg-[#131C2E] border-amber-300/75 dark:border-amber-500/30 text-slate-900 dark:text-slate-100',
      isTechnical: false,
    };
  }
  return {
    label: item.statusLabel || 'Lesionado',
    textClass: 'text-rose-700 dark:text-rose-400',
    cardClass:
      'bg-rose-50 dark:bg-rose-950/15 border-rose-300/80 dark:border-rose-500/30 text-slate-900 dark:text-slate-100',
    isTechnical: false,
  };
}

export function sanitizeClientAbsenceNoteEs(raw: string, statusType?: string): string {
  let cleaned = (raw || '').trim();
  if (!cleaned) return '';
  if (statusType === 'foul_out') {
    cleaned = cleaned
      .replace(/^Expulsado por 6 faltas(?:\s+personales)?\s*(?:·\s*)?/i, '')
      .trim();
  } else if (statusType === 'injury') {
    cleaned = cleaned.replace(/^Baja por lesión\s+/i, 'Baja ').trim();
  }
  // Client-side safety net against any cached English words
  const englishGuard: Array<[RegExp, string]> = [
    [/\bNot\s+Specified\b/gi, ''],
    [/\bOut\s+for\s+season\b/gi, 'baja para el resto de la temporada'],
    [/\bDay-To-Day\b/gi, 'evolución diaria'],
    [/\bQuestionable\b/gi, 'duda médica'],
    [/\bDoubtful\b/gi, 'seria duda médica'],
    [/\bLeft\b/gi, 'izquierdo'],
    [/\bRight\b/gi, 'derecho'],
    [/\bSprain\b/gi, 'esguince'],
    [/\bStrain\b/gi, 'distensión'],
    [/\bSoreness\b/gi, 'molestias'],
    [/\bTightness\b/gi, 'sobrecarga'],
    [/\bFracture\b/gi, 'fractura'],
    [/\bContusion\b/gi, 'contusión'],
    [/\bIllness\b/gi, 'proceso vírico'],
    [/\bInflammation\b/gi, 'inflamación'],
    [/\bTendinopathy\b/gi, 'tendinopatía'],
    [/\bTendinitis\b/gi, 'tendinitis'],
    [/\bSurgery\b/gi, 'recuperación quirúrgica'],
    [/\bTorn\b|\bTear\b/gi, 'rotura'],
  ];
  for (const [rx, rep] of englishGuard) {
    cleaned = cleaned.replace(rx, rep);
  }
  if (
    /\b(?:has been ruled out|will not play|against the|expected to miss|game against)\b/i.test(
      cleaned
    )
  ) {
    const tailMatch = cleaned.match(/·\s*(Media\s+[\d.]+\s+PTS.*)$/i);
    cleaned = tailMatch
      ? `Baja por lesión confirmada en acta oficial · ${tailMatch[1]}`
      : 'Baja por lesión confirmada en acta oficial NBA';
  }
  cleaned = cleaned.replace(/\s{2,}/g, ' ').trim();
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function formatAbsenceDetailNote(item: GameInactiveOrDnpItem): string {
  if (item.statusType === 'foul_out') {
    const cleaned = sanitizeClientAbsenceNoteEs(item.note || '', item.statusType);
    const statsMatch = cleaned.match(/(\d+\s*PTS\s*·\s*\d+\s*REB.*)$/i);
    const statsTail = statsMatch ? ` · ${statsMatch[1]}` : '';
    const minPart =
      item.minutesPlayed !== undefined && item.minutesPlayed !== null
        ? `${item.minutesPlayed}'`
        : '';
    if (item.foulOutPeriod && item.foulOutClock) {
      return `${minPart ? `${minPart} · ` : ''}En el ${item.foulOutPeriod} faltando ${item.foulOutClock}${statsTail}`;
    }
    if (minPart) {
      return `${minPart}${statsTail}`;
    }
    return cleaned;
  }
  return sanitizeClientAbsenceNoteEs(item.note || '', item.statusType);
}

export interface HoveredSeasonHighTooltip {
  left: number;
  top: number;
  showBelow: boolean;
  playerName: string;
  teamAbbr: string;
  colLabel: string;
  displayValue: string;
  mode: 'sole' | 'tied';
  prevBestText: string | null;
  gamesPlayed: number;
  seasonLabel: string;
}
