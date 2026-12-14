import { ChevronDown, Minus, Plus } from 'lucide-react';
import type { PlayerGameLog } from '../../types/nba';
import type { SortPrimitive } from '../../utils/tableSort';
import {
  DEFAULT_PLAYER_LOG_COLUMNS,
  DEFAULT_TEAM_LOG_COLUMNS,
  formatMetricNumber,
  MAX_PLAYER_LOG_COLUMNS,
  MAX_TEAM_LOG_COLUMNS,
  PLAYER_LOG_COLUMNS_MAP,
  PLAYER_METRICS_MAP,
  TEAM_LOG_COLUMNS_MAP,
  type InspectorReferenceMode,
  type OwnBaselineMode,
} from '../../utils/playerInspectorAnalytics';
import { NBA_ALL_KPIS_MAP } from '../../utils/nbaInspectorAllKpis';
import { MetricInfoTooltip } from '../MetricUiHelpers';

export function resolvePlayerLogGameSortValue(
  g: PlayerGameLog,
  key: string
): SortPrimitive {
  switch (key) {
    case 'date':
      return g.date;
    case 'opponent':
      return `${g.opponentAbbr} ${g.result}`;
    case 'fg_split':
      return g.fgm * 100 + g.fga;
    case 'fg2_split':
      return (
        Math.max(0, g.fgm - g.fg3m) * 100 + Math.max(0, g.fga - g.fg3a)
      );
    case 'fg3_split':
      return g.fg3m * 100 + g.fg3a;
    case 'ft_split':
      return g.ftm * 100 + g.fta;
    case 'nbaFantasyPts':
      return (
        g.points +
        1.2 * g.rebounds +
        1.5 * g.assists +
        3 * g.steals +
        3 * g.blocks -
        g.turnovers
      );
    case 'dd2':
      return [g.points, g.rebounds, g.assists, g.steals, g.blocks].filter(
        (x) => x >= 10
      ).length >= 2
        ? 1
        : 0;
    case 'td3':
      return [g.points, g.rebounds, g.assists, g.steals, g.blocks].filter(
        (x) => x >= 10
      ).length >= 3
        ? 1
        : 0;
    case 'isStarter':
      return g.isStarter === true ? 2 : g.isStarter === false ? 1 : 0;
    case 'restDays':
      return g.restDays !== null && g.restDays !== undefined ? g.restDays : -1;
    case 'tovPer36':
      return g.minutes > 0 ? (g.turnovers / g.minutes) * 36 : 0;
    case 'pfPer36':
      return g.minutes > 0 ? (g.fouls / g.minutes) * 36 : 0;
    case 'pctFga2pt':
      return g.fga > 0 ? ((g.fga - g.fg3a) / g.fga) * 100 : 0;
    case 'pctFga3pt':
      return g.fga > 0 ? (g.fg3a / g.fga) * 100 : 0;
    case 'pctPts2pt':
      return g.points > 0
        ? ((Math.max(0, g.fgm - g.fg3m) * 2) / g.points) * 100
        : 0;
    case 'pctPts3pt':
      return g.points > 0 ? ((g.fg3m * 3) / g.points) * 100 : 0;
    case 'pctPtsFt':
      return g.points > 0 ? (g.ftm / g.points) * 100 : 0;
    default: {
      const mDef = PLAYER_METRICS_MAP[key];
      if (mDef) return mDef.gameValue(g);
      const colDef = PLAYER_LOG_COLUMNS_MAP[key];
      if (colDef?.numericForTone) return colDef.numericForTone(g);
      if (colDef) {
        const rendered = colDef.renderCell(g);
        const match = rendered.replace(',', '.').match(/[+-]?\d+(?:\.\d+)?/);
        return match ? Number(match[0]) : rendered;
      }
      return g.date;
    }
  }
}

export const STORAGE_LOG_COLS_KEY = 'radarnba_inspector_log_cols_v1';
export const STORAGE_TEAM_LOG_COLS_KEY = 'radarnba_inspector_team_log_cols_v2';
export const STORAGE_INSPECTOR_SCALE_KEY = 'radarnba_inspector_stat_scale_v1';
export const STORAGE_PLAYER_ALL_NBA_KPIS_KEY = 'radarnba_inspector_player_nba_kpis_v3';
export const STORAGE_TEAM_ALL_NBA_KPIS_KEY = 'radarnba_inspector_team_nba_kpis_v3';

export function loadSavedTeamLogColumns(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_TEAM_LOG_COLS_KEY);
    if (!raw) return [...DEFAULT_TEAM_LOG_COLUMNS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_TEAM_LOG_COLUMNS];
    const valid = parsed
      .map(String)
      .filter((k) => Boolean(TEAM_LOG_COLUMNS_MAP[k]))
      .slice(0, MAX_TEAM_LOG_COLUMNS);
    return valid.length > 0 ? valid : [...DEFAULT_TEAM_LOG_COLUMNS];
  } catch {
    return [...DEFAULT_TEAM_LOG_COLUMNS];
  }
}

export function loadSavedLogColumns(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_LOG_COLS_KEY);
    if (!raw) return [...DEFAULT_PLAYER_LOG_COLUMNS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_PLAYER_LOG_COLUMNS];
    const valid = parsed
      .map(String)
      .filter((k) => Boolean(PLAYER_LOG_COLUMNS_MAP[k]))
      .slice(0, MAX_PLAYER_LOG_COLUMNS);
    return valid.length > 0 ? valid : [...DEFAULT_PLAYER_LOG_COLUMNS];
  } catch {
    return [...DEFAULT_PLAYER_LOG_COLUMNS];
  }
}

export function loadSavedCustomNbaKpiKeys(
  storageKey: string,
  scope: 'player' | 'team'
): string[] | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const valid = parsed
      .map(String)
      .filter((k) => {
        const def = NBA_ALL_KPIS_MAP[k];
        return Boolean(def && (def.scope === 'both' || def.scope === scope));
      });
    return valid.length > 0 ? valid : null;
  } catch {
    return null;
  }
}

export interface ReferenceSelectorBarProps {
  mode: InspectorReferenceMode;
  onChangeMode: (mode: InspectorReferenceMode) => void;
  ownMode: OwnBaselineMode;
  onChangeOwnMode: (mode: OwnBaselineMode) => void;
  ownCustomK: number;
  maxGames: number;
  onChangeOwnCustomK: (k: number) => void;
  ownShortLabel: string;
  ownLabelOverride?: string;
  excludeLatestInCustomK?: boolean;
  onChangeExcludeLatestInCustomK?: (val: boolean) => void;
}

export function ReferenceSelectorBar({
  mode,
  onChangeMode,
  ownMode,
  onChangeOwnMode,
  ownCustomK,
  maxGames,
  onChangeOwnCustomK,
  ownLabelOverride,
  excludeLatestInCustomK = false,
  onChangeExcludeLatestInCustomK,
}: ReferenceSelectorBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
        <button
          type="button"
          onClick={() => onChangeMode('nba')}
          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            mode === 'nba'
              ? 'bg-orange-500 text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          Media NBA
        </button>
        <button
          type="button"
          onClick={() => onChangeMode('own')}
          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            mode === 'own'
              ? 'bg-orange-500 text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          {ownLabelOverride || 'Datos propios'}
        </button>
      </div>

      {mode === 'own' && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-400 whitespace-nowrap">
            frente a:
          </span>
          <div className="relative">
            <select
              aria-label="Rango de datos propios para comparar"
              value={ownMode}
              onChange={(e) =>
                onChangeOwnMode(e.target.value as OwnBaselineMode)
              }
              className="appearance-none bg-[#0B1120] border border-[#283548] hover:border-slate-600 rounded-lg pl-2.5 pr-7 py-1 text-xs text-slate-200 font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500 transition-colors"
            >
              <option value="prev_25_no_last">Base 03A/03B (25 PJ previos s/último)</option>
              <option value="both_seasons">2025/26 + 2026/27 completa</option>
              <option value="season_2027">Temporada 2026/27</option>
              <option value="season_2026">Temporada 2025/26</option>
              <option value="same_date_2026">Misma fecha 2025/26</option>
              <option value="outside_sample">Resto fuera de muestra</option>
              <option value="custom_last_k">Últimos K partidos propios</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
          </div>

          {ownMode === 'custom_last_k' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex items-center gap-1 bg-[#0B1120] border border-[#283548] rounded-lg px-1.5 py-0.5">
                <button
                  type="button"
                  aria-label="Restar un partido al rango propio"
                  onClick={() => onChangeOwnCustomK(Math.max(1, ownCustomK - 1))}
                  className="p-0.5 text-slate-400 hover:text-white transition-colors"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, maxGames)}
                  value={ownCustomK}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    if (!Number.isNaN(n)) {
                      onChangeOwnCustomK(
                        Math.max(1, Math.min(Math.max(1, maxGames), n))
                      );
                    }
                  }}
                  className="w-10 bg-transparent text-center font-mono tabular-nums text-xs text-orange-300 font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75"
                />
                <span className="text-[10px] text-slate-400 font-mono">PJ</span>
                <button
                  type="button"
                  aria-label="Sumar un partido al rango propio"
                  onClick={() =>
                    onChangeOwnCustomK(
                      Math.min(Math.max(1, maxGames), ownCustomK + 1)
                    )
                  }
                  className="p-0.5 text-slate-400 hover:text-white transition-colors"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
              {onChangeExcludeLatestInCustomK && (
                <button
                  type="button"
                  onClick={() => onChangeExcludeLatestInCustomK(!excludeLatestInCustomK)}
                  title="Activa para excluir el último partido disputado (como 03A/03B) y evitar que esa noche altere la media"
                  className={`px-2 py-1 text-[11px] rounded-md border transition-colors whitespace-nowrap ${
                    excludeLatestInCustomK
                      ? 'bg-orange-500/15 border-orange-500/40 text-orange-300 font-semibold'
                      : 'bg-[#0B1120] border-[#283548] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {excludeLatestInCustomK ? 'Sin último PJ ✓' : 'Incl. último PJ'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export interface MetricPercentileInfo {
  percentile: number;
  label: string;
  deltaVsNba: number;
  nbaMean: number;
  barColorClass: string;
  badgeColorClass: string;
}

export function computePercentileAndDelta(
  val: number,
  allVals: number[],
  nbaMean: number,
  lowerIsBetter = false
): MetricPercentileInfo {
  const validVals = (allVals || []).filter((v) => Number.isFinite(v));
  if (validVals.length === 0 || !Number.isFinite(val)) {
    return {
      percentile: 50,
      label: 'Media',
      deltaVsNba: 0,
      nbaMean,
      barColorClass: 'bg-sky-400',
      badgeColorClass: 'text-slate-300',
    };
  }

  const deltaVsNba = val - nbaMean;
  const sorted = [...validVals].sort((a, b) => a - b);
  const count = sorted.length;
  let lowerCount = 0;
  for (let i = 0; i < count; i++) {
    if (sorted[i] < val) lowerCount++;
  }
  let pct = Math.round((lowerCount / Math.max(1, count)) * 100);
  pct = Math.max(1, Math.min(99, pct));

  if (lowerIsBetter) {
    pct = 100 - pct;
  }

  let label = `P${pct}`;
  let barColorClass = 'bg-sky-400';
  let badgeColorClass = 'text-sky-300';

  if (pct >= 95) {
    label = 'Top 5%';
    barColorClass = 'bg-emerald-400';
    badgeColorClass = 'text-emerald-300';
  } else if (pct >= 80) {
    label = `Top ${100 - pct}%`;
    barColorClass = 'bg-emerald-500';
    badgeColorClass = 'text-emerald-400';
  } else if (pct >= 60) {
    label = `P${pct}`;
    barColorClass = 'bg-sky-400';
    badgeColorClass = 'text-sky-300';
  } else if (pct >= 40) {
    label = `P${pct}`;
    barColorClass = 'bg-amber-400';
    badgeColorClass = 'text-amber-300';
  } else if (pct >= 20) {
    label = `P${pct}`;
    barColorClass = 'bg-orange-400';
    badgeColorClass = 'text-orange-300';
  } else {
    label = `Inf ${pct}%`;
    barColorClass = 'bg-rose-500';
    badgeColorClass = 'text-rose-300';
  }

  return {
    percentile: pct,
    label,
    deltaVsNba,
    nbaMean,
    barColorClass,
    badgeColorClass,
  };
}

export interface KpiPercentileCardProps {
  label: string;
  value: string;
  numericVal: number;
  allLeagueVals: number[];
  nbaMean: number;
  helpKey?: string;
  decimals?: number;
  suffix?: string;
  signed?: boolean;
  lowerIsBetter?: boolean;
}

export function KpiPercentileCard({
  label,
  value,
  numericVal,
  allLeagueVals,
  nbaMean,
  helpKey,
  decimals = 1,
  suffix = '',
  signed = false,
  lowerIsBetter = false,
}: KpiPercentileCardProps) {
  const info = computePercentileAndDelta(
    numericVal,
    allLeagueVals,
    nbaMean,
    lowerIsBetter
  );

  const deltaFormatted = formatMetricNumber(
    info.deltaVsNba,
    decimals,
    suffix,
    true
  );

  return (
    <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 flex flex-col justify-between space-y-2.5 transition-all hover:border-[#334155] shadow-sm">
      <div className="flex items-center justify-between gap-1.5 text-xs">
        <span className="font-medium text-slate-300 truncate inline-flex items-center gap-1">
          <span>{label}</span>
          {helpKey && (
            <MetricInfoTooltip helpKey={helpKey} iconClassName="w-3.5 h-3.5" align="left" />
          )}
        </span>
        <span
          className={`text-[10px] font-mono font-semibold shrink-0 whitespace-nowrap ${info.badgeColorClass}`}
        >
          {info.label}
        </span>
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-100">
          {value}
        </span>
        <div className="text-right font-mono text-xs tabular-nums">
          <span
            className={
              Math.abs(info.deltaVsNba) < 0.05
                ? 'text-slate-400'
                : (info.deltaVsNba > 0 && !lowerIsBetter) ||
                  (info.deltaVsNba < 0 && lowerIsBetter)
                ? 'text-emerald-400 font-semibold'
                : 'text-rose-400 font-semibold'
            }
          >
            {deltaFormatted}
          </span>
          <span className="text-[10px] text-slate-400 block">vs Media NBA</span>
        </div>
      </div>

      <div className="w-full space-y-1">
        <div className="relative h-1.5 bg-[#0B1120] rounded-full overflow-hidden border border-[#1E293B]">
          <div
            className={`h-full rounded-full transition-all duration-300 ${info.barColorClass}`}
            style={{ width: `${info.percentile}%` }}
          />
        </div>
        <div className="flex justify-between text-[10.5px] text-slate-400 font-mono">
          <span>P0</span>
          <span>Media NBA: {nbaMean.toFixed(decimals)}{suffix}</span>
          <span>P100</span>
        </div>
      </div>
    </div>
  );
}

export function InspectorTabSuspenseFallback({ label = 'Cargando pestaña...' }: { label?: string }) {
  return (
    <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-8 text-center text-xs text-slate-400 animate-pulse">
      {label}
    </div>
  );
}
