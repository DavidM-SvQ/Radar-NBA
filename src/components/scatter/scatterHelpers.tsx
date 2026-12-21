import { useState } from 'react';
import type {
  NbaAdvancedCategory,
  NbaHeroicShotCountSummary,
  PlayerSummary,
  TeamSummary,
} from '../../types/nba';
import { NBA_TEAMS_MAP } from '../../utils/teamLogos';
import type {
  PlayerWithSnapshot,
  TeamWithSnapshot,
} from '../../utils/scatterMetricsCatalog';
import type { IndexedZeroCostAnalytics } from '../../utils/zeroCostClient';

export type ScatterTabId = 'teams' | 'players' | 'correlation' | 'zero_cost' | 'myths';
export type AdvSnapshotCacheMap = Record<string, Record<string, any>>;
export type HeroicSnapshotCacheMap = Record<
  string,
  {
    playerCounts: Record<string, NbaHeroicShotCountSummary>;
    teamCounts: Record<string, NbaHeroicShotCountSummary>;
  }
>;

export function attachTeamSnapshotData(
  t: TeamSummary,
  tok: string,
  teamAdvCache: AdvSnapshotCacheMap,
  heroicCache: HeroicSnapshotCacheMap,
  zeroCostData?: IndexedZeroCostAnalytics | null
): TeamWithSnapshot {
  const lookup = <T,>(map: Record<string, T> | undefined): T | undefined => {
    if (!map) return undefined;
    return map[t.id] || map[`abbr:${String(t.abbreviation || '').toUpperCase()}`];
  };
  const heroicEntry = heroicCache[tok]?.teamCounts;
  const heroicCount = heroicEntry
    ? heroicEntry[t.id] || heroicEntry[String(t.abbreviation || '').toUpperCase()]
    : undefined;
  const zeroCostTeam =
    zeroCostData?.teamsById[String(t.id)] ||
    zeroCostData?.teamsByAbbr[String(t.abbreviation || '').toUpperCase()];

  return {
    ...t,
    advFourFactors: lookup(teamAdvCache[`${tok}:four_factors`]),
    advScoring: lookup(teamAdvCache[`${tok}:scoring`]),
    advZones: lookup(teamAdvCache[`${tok}:zones`]),
    advTracking: lookup(teamAdvCache[`${tok}:tracking`]),
    advDefHustle: lookup(teamAdvCache[`${tok}:defense_hustle`]),
    advClutch: lookup(teamAdvCache[`${tok}:clutch`]),
    advPlaytypes: lookup(teamAdvCache[`${tok}:playtypes`]),
    advViolations: lookup(teamAdvCache[`${tok}:violations`]),
    buzzerBeaters: heroicCount?.buzzerBeaters ?? 0,
    gameWinners: heroicCount?.gameWinners ?? 0,
    heroicLoaded: Boolean(heroicEntry),
    zeroCostTeam,
  };
}

export function attachPlayerSnapshotData(
  p: PlayerSummary,
  tok: string,
  playerAdvCache: AdvSnapshotCacheMap,
  heroicCache: HeroicSnapshotCacheMap,
  zeroCostData?: IndexedZeroCostAnalytics | null
): PlayerWithSnapshot {
  const heroicEntry = heroicCache[tok]?.playerCounts;
  const heroicCount = heroicEntry ? heroicEntry[p.id] : undefined;
  const zeroCostPlayer = zeroCostData?.playersById[String(p.id)];
  return {
    ...p,
    advFourFactors: playerAdvCache[`${tok}:four_factors`]?.[p.id],
    advScoring: playerAdvCache[`${tok}:scoring`]?.[p.id],
    advZones: playerAdvCache[`${tok}:zones`]?.[p.id],
    advTracking: playerAdvCache[`${tok}:tracking`]?.[p.id],
    advDefHustle: playerAdvCache[`${tok}:defense_hustle`]?.[p.id],
    advClutch: playerAdvCache[`${tok}:clutch`]?.[p.id],
    advPlaytypes: playerAdvCache[`${tok}:playtypes`]?.[p.id],
    advViolations: playerAdvCache[`${tok}:violations`]?.[p.id],
    buzzerBeaters: heroicCount?.buzzerBeaters ?? 0,
    gameWinners: heroicCount?.gameWinners ?? 0,
    heroicLoaded: Boolean(heroicEntry),
    zeroCostPlayer,
  };
}

export function ScatterTabSuspenseFallback({ label }: { label: string }) {
  return (
    <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-6 space-y-4 animate-pulse">
      <div className="flex items-center gap-2 text-xs text-orange-400">
        <span className="inline-block w-2 h-2 rounded-full bg-orange-400" />
        <span>{label}</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        <div className="h-14 bg-[#0B1120] border border-[#1E293B] rounded-lg" />
        <div className="h-14 bg-[#0B1120] border border-[#1E293B] rounded-lg" />
        <div className="h-14 bg-[#0B1120] border border-[#1E293B] rounded-lg" />
        <div className="h-14 bg-[#0B1120] border border-[#1E293B] rounded-lg" />
        <div className="h-14 bg-[#0B1120] border border-[#1E293B] rounded-lg" />
        <div className="h-14 bg-[#0B1120] border border-[#1E293B] rounded-lg" />
      </div>
      <div className="h-[440px] bg-[#0B1120] border border-[#1E293B] rounded-lg" />
    </div>
  );
}

export function isPlayerRookie(p: PlayerSummary): boolean {
  if (typeof p.fromYear === 'number' && p.fromYear > 0) {
    return p.fromYear >= 2026;
  }
  if (typeof p.experienceYears === 'number' && p.experienceYears >= 0) {
    return p.experienceYears === 0;
  }
  return false;
}

export const TEAM_TO_DIV: Record<string, string> = {
  BOS: 'Atlantic', BKN: 'Atlantic', NYK: 'Atlantic', PHI: 'Atlantic', TOR: 'Atlantic',
  CHI: 'Central', CLE: 'Central', DET: 'Central', IND: 'Central', MIL: 'Central',
  ATL: 'Southeast', CHA: 'Southeast', MIA: 'Southeast', ORL: 'Southeast', WAS: 'Southeast',
  DEN: 'Northwest', MIN: 'Northwest', OKC: 'Northwest', POR: 'Northwest', UTA: 'Northwest',
  GSW: 'Pacific', LAC: 'Pacific', LAL: 'Pacific', PHX: 'Pacific', SAC: 'Pacific',
  DAL: 'Southwest', HOU: 'Southwest', MEM: 'Southwest', NOP: 'Southwest', SAS: 'Southwest',
};

export const DIVISIONS = ['Atlantic', 'Central', 'Southeast', 'Northwest', 'Pacific', 'Southwest'];

export function getTeamScatterLogoUrl(abbr: string): string {
  const cleanAbbr = (abbr || 'NBA').toUpperCase().trim();
  const meta = NBA_TEAMS_MAP[cleanAbbr];
  if (meta?.espnSlug) {
    return `https://a.espncdn.com/i/teamlogos/nba/500/${meta.espnSlug}.png`;
  }
  return `https://a.espncdn.com/i/teamlogos/nba/500/${cleanAbbr.toLowerCase()}.png`;
}

export interface EnrichedTeamMetricData {
  id: string;
  name: string;
  shortName: string;
  abbreviation: string;
  logoUrl: string;
  primaryColor: string;
  secondaryColor: string;
  conference: 'Este' | 'Oeste';
  division: string;
  wins: number;
  losses: number;
  winPct: number;
  streakCode: string;
  stats: Record<string, number | null>;
}

export const SCATTER_ADVANCED_CATEGORIES: NbaAdvancedCategory[] = [
  'four_factors',
  'scoring',
  'zones',
  'tracking',
  'defense_hustle',
  'clutch',
  'playtypes',
  'violations',
];

export function roundToMetricDecimals(value: number, decimals: number): number {
  const factor = Math.pow(10, Math.max(0, decimals));
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export const ADV_SNAPSHOT_FETCH_VERSION = '20261119b';

export function renderMeanReferenceLabel(
  axis: 'x' | 'y',
  text: string,
  color: string,
  textColor: string
) {
  return (props: any) => {
    const vb = props?.viewBox;
    if (!vb || typeof vb.x !== 'number' || typeof vb.y !== 'number') return null;
    const pillW = Math.max(102, Math.round(text.length * 6.05 + 14));
    const pillH = 18;
    if (axis === 'x') {
      const pillX = Math.max(52, vb.x - pillW / 2);
      const pillY = vb.y + 4;
      return (
        <g pointerEvents="none">
          <rect
            x={pillX}
            y={pillY}
            width={pillW}
            height={pillH}
            rx={4}
            fill="#0B1120"
            fillOpacity={0.92}
            stroke={color}
            strokeOpacity={0.8}
            strokeWidth={1}
          />
          <text
            x={pillX + pillW / 2}
            y={pillY + 12.5}
            textAnchor="middle"
            fill={textColor}
            fontSize={10}
            fontWeight={700}
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          >
            {text}
          </text>
        </g>
      );
    }
    const rightEdge = vb.x + (typeof vb.width === 'number' ? vb.width : 0);
    const pillX = Math.max(vb.x + 6, rightEdge - pillW - 6);
    const pillY = Math.max(28, vb.y - pillH - 3);
    return (
      <g pointerEvents="none">
        <rect
          x={pillX}
          y={pillY}
          width={pillW}
          height={pillH}
          rx={4}
          fill="#0B1120"
          fillOpacity={0.92}
          stroke={color}
          strokeOpacity={0.8}
          strokeWidth={1}
        />
        <text
          x={pillX + pillW / 2}
          y={pillY + 12.5}
          textAnchor="middle"
          fill={textColor}
          fontSize={10}
          fontWeight={700}
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          {text}
        </text>
      </g>
    );
  };
}

/**
 * Reusable Metric Info Tooltip (i)
 */
export function MetricInfoButton({
  title,
  desc,
  interpretation,
  unit,
  lowerIsBetter,
  align = 'center',
  placement = 'bottom',
}: {
  title: string;
  desc: string;
  interpretation?: string;
  unit?: string;
  lowerIsBetter?: boolean;
  align?: 'left' | 'right' | 'center';
  placement?: 'top' | 'bottom';
}) {
  const [open, setOpen] = useState(false);

  const alignClasses =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  const placementClasses =
    placement === 'top'
      ? 'bottom-full mb-2'
      : 'top-full mt-2';

  return (
    <div className="relative inline-flex items-center ml-1">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        className="w-4 h-4 rounded-full bg-slate-800 hover:bg-orange-500/20 text-slate-400 hover:text-orange-400 border border-slate-700/80 hover:border-orange-500/40 inline-flex items-center justify-center transition-colors text-[10px] font-bold"
        aria-label={`Información sobre ${title}`}
      >
        i
      </button>

      {open && (
        <div
          className={`absolute z-50 ${alignClasses} ${placementClasses} w-72 max-w-[min(288px,calc(100vw-36px))] p-3 bg-[#0B1120] border border-orange-500/60 rounded-lg shadow-2xl text-left pointer-events-none animate-in fade-in zoom-in-95 duration-150`}
          style={{ filter: 'drop-shadow(0 15px 25px rgba(0,0,0,0.75))' }}
        >
          <div className="flex items-center justify-between gap-1 border-b border-[#1E293B] pb-1.5 mb-1.5">
            <span className="font-bold text-xs text-orange-300 truncate">{title}</span>
            {unit && <span className="text-[10px] font-mono text-slate-400">Unidad: {unit}</span>}
          </div>
          <p className="text-[11px] text-slate-300 leading-relaxed">{desc}</p>
          {interpretation && (
            <div className={`mt-2 p-1.5 rounded text-[10px] leading-snug border ${
              lowerIsBetter
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                : 'bg-sky-500/10 border-sky-500/30 text-sky-200'
            }`}>
              {interpretation}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
