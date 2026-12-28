import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Crown,
  Flame,
  History,
  RefreshCw,
  Trophy,
} from 'lucide-react';
import type {
  ExperienceMode,
  GameDayLinealTitlesPayload,
  LinealTitleKind,
  LinealTitleReignSummary,
  LinealTitleTrackState,
  PlayerSummary,
  TeamSummary,
} from '../../types/nba';
import { TeamLogo } from '../NbaVisuals';
import { SectionErrorBoundary } from '../SectionErrorBoundary';
import { ExportImageButton } from '../ExportImageButton';
import { SocialExportToolbar } from './SocialExportToolbar';
import {
  buildDualTitleClubPng,
  buildDualTitleClubSocialConfig,
  buildLinealHoldersComparisonPng,
  buildLinealOverviewSocialConfig,
  buildLinealRankingPng,
  buildLinealRecordsComparisonPng,
  buildLinealRecordsSocialConfig,
  buildLinealReignInspectorPng,
  buildLinealTimelineSnapshotBlob,
  buildLinealTransfersPng,
} from '../../utils/exportLinealTitlesCard';

const GameScoutingReportModal = lazy(() =>
  import('../GameScoutingReportModal').then((m) => ({
    default: m.GameScoutingReportModal,
  }))
);

interface StandingsLinealTitlesTabProps {
  teams: TeamSummary[];
  players?: PlayerSummary[];
  experienceMode: ExperienceMode;
  onInspectTeam: (teamId: string) => void;
  onInspectEntity?: (type: 'player' | 'team', id: string) => void;
}

type TimelineFocus = 'both' | 'king' | 'potato';
type RankingMode = 'king' | 'potato' | 'combined';
type RankingSortKey = 'totalDays' | 'reignsCount' | 'longestReignDays' | 'totalReignGames';
type TransferFilter = 'all' | 'king' | 'potato';

const MONTHS_ES_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

const WEEKDAYS_ES_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

function formatShortDateEs(dateIso: string): string {
  const parts = String(dateIso || '').slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return dateIso;
  const [, month, day] = parts;
  return `${day} ${MONTHS_ES_SHORT[month - 1] || ''}`;
}

function formatWeekdayDateEs(dateIso: string): string {
  const parts = String(dateIso || '').slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return dateIso;
  const [year, month, day] = parts;
  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const wd = WEEKDAYS_ES_SHORT[dt.getUTCDay()] || '';
  return `${wd} ${day} ${MONTHS_ES_SHORT[month - 1] || ''}`;
}

function formatDaysLabel(days: number): string {
  return days === 1 ? '1 día' : `${days} días`;
}

function formatReignGamesLabel(kind: LinealTitleKind, count: number): string {
  if (kind === 'king') {
    return count === 1 ? '1 defensa' : `${count} defensas`;
  }
  return count === 1 ? '1 derrota' : `${count} derrotas`;
}

function formatJourneyLabel(
  journey: 'king_to_potato' | 'potato_to_king' | 'both_directions'
): string {
  if (journey === 'both_directions') return 'Ida y vuelta';
  if (journey === 'king_to_potato') return 'Del trono a la patata';
  return 'De la patata al trono';
}

function buildMonthMarkers(startIso: string, endIso: string): Array<{ label: string; pct: number }> {
  const [y1, m1, d1] = startIso.slice(0, 10).split('-').map(Number);
  const [y2, m2, d2] = endIso.slice(0, 10).split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return [];
  const startMs = Date.UTC(y1, m1 - 1, d1);
  const endMs = Date.UTC(y2, m2 - 1, d2);
  const totalDays = Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);

  const markers: Array<{ label: string; pct: number }> = [
    { label: formatShortDateEs(startIso), pct: 0 },
  ];

  let curY = y1;
  let curM = m1 + 1;
  if (curM > 12) {
    curM = 1;
    curY += 1;
  }

  while (curY < y2 || (curY === y2 && curM <= m2)) {
    const ms = Date.UTC(curY, curM - 1, 1);
    const offsetDays = Math.round((ms - startMs) / 86_400_000);
    if (offsetDays > 3 && offsetDays < totalDays - 3) {
      markers.push({
        label: `1 ${MONTHS_ES_SHORT[curM - 1] || ''}`,
        pct: (offsetDays / totalDays) * 100,
      });
    }
    curM += 1;
    if (curM > 12) {
      curM = 1;
      curY += 1;
    }
  }

  markers.push({ label: formatShortDateEs(endIso), pct: 100 });
  return markers;
}

interface HolderHeroColumnProps {
  track: LinealTitleTrackState;
  totalSeasonDays: number;
  onInspectTeam: (teamId: string) => void;
  onOpenReport: (eventId: string) => void;
}

function HolderHeroColumn({
  track,
  totalSeasonDays,
  onInspectTeam,
  onOpenReport,
}: HolderHeroColumnProps) {
  const isKing = track.kind === 'king';
  const accentText = isKing ? 'text-amber-300' : 'text-rose-400';
  const accentSubtle = isKing ? 'text-amber-300/85' : 'text-rose-300/85';
  const Icon = isKing ? Crown : Flame;
  const holder = track.currentHolder;
  const latest = track.lastTitleGame;
  const next = track.nextGame;
  const sharePct =
    totalSeasonDays > 0
      ? ((holder.totalDaysSeason / totalSeasonDays) * 100).toFixed(0)
      : '0';

  return (
    <div className="p-4 sm:p-5 flex flex-col justify-between gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className={`w-4 h-4 shrink-0 ${accentText}`} aria-hidden="true" />
          <h3 className={`text-sm font-semibold tracking-tight ${accentText}`}>
            {track.titleLabel}
          </h3>
        </div>
        <div className="text-[11px] text-slate-400 font-mono tabular-nums">
          <span>Semilla: {track.initialSeed.abbr}</span>
          <span aria-hidden="true"> · </span>
          <span>{track.totalTransfers} traspasos</span>
          <span aria-hidden="true"> · </span>
          <span>{track.records.uniqueTeamsCount} equipos</span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onInspectTeam(holder.teamId)}
            className="shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded-lg"
            title={`Ver ficha de ${holder.name}`}
          >
            <TeamLogo abbr={holder.abbr} teamId={holder.teamId} size="lg" framed />
          </button>
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onInspectTeam(holder.teamId)}
              className="text-left text-base sm:text-lg font-semibold text-slate-100 hover:text-orange-300 transition-colors truncate block max-w-full"
            >
              {holder.name}
            </button>
            <div className="mt-0.5 text-xs text-slate-400 font-mono tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>{holder.record}</span>
              <span aria-hidden="true">·</span>
              <span>Desde {formatShortDateEs(holder.reignStartDate)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {holder.totalDaysSeason} d acum. ({sharePct}%)
              </span>
            </div>
          </div>
        </div>

        <div className="text-right shrink-0 pl-2">
          <div className="text-xl sm:text-2xl font-semibold text-slate-100 font-mono tabular-nums leading-none">
            {formatDaysLabel(holder.reignDays)}
          </div>
          <div className={`mt-1 text-xs font-mono tabular-nums ${accentSubtle}`}>
            {formatReignGamesLabel(track.kind, holder.reignGames)}
          </div>
        </div>
      </div>

      <div className="pt-3 border-t border-[#1E293B] space-y-2 text-xs">
        {latest && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-400">
              Último en juego ({formatShortDateEs(latest.date)}):{' '}
              <span className="text-slate-200 font-mono tabular-nums">
                {latest.awayAbbr} {latest.awayScore}–{latest.homeScore}{' '}
                {latest.homeAbbr}
              </span>
            </span>
            <button
              type="button"
              onClick={() => onOpenReport(latest.eventId)}
              className="inline-flex items-center gap-1 text-slate-300 hover:text-orange-300 font-medium transition-colors whitespace-nowrap"
            >
              <span>Acta</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#1E293B]/60">
          <div className="flex items-center gap-1.5 text-slate-400 min-w-0">
            <CalendarClock className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            {next ? (
              <span className="truncate">
                Próximo duelo:{' '}
                <span className="text-slate-200 font-medium">
                  {next.isHome ? 'vs' : '@'}{' '}
                  <button
                    type="button"
                    onClick={() => onInspectTeam(next.opponentTeamId)}
                    className="hover:text-orange-300 transition-colors"
                  >
                    {next.opponentName}
                  </button>
                </span>{' '}
                <span className="font-mono tabular-nums text-slate-400">
                  ({next.opponentRecord})
                </span>
              </span>
            ) : (
              <span>Sin próximo duelo regular programado</span>
            )}
          </div>
          {next && (
            <span className="font-mono tabular-nums text-slate-300 whitespace-nowrap shrink-0">
              {formatWeekdayDateEs(next.date)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

interface TimelineLaneProps {
  track: LinealTitleTrackState;
  selectedReign: { kind: LinealTitleKind; reignNumber: number } | null;
  highlightTeamAbbr: string;
  onSelectReign: (kind: LinealTitleKind, reignNumber: number) => void;
}

function TimelineLane({
  track,
  selectedReign,
  highlightTeamAbbr,
  onSelectReign,
}: TimelineLaneProps) {
  const isKing = track.kind === 'king';
  const Icon = isKing ? Crown : Flame;
  const accentText = isKing ? 'text-amber-300' : 'text-rose-400';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5">
          <Icon className={`w-3.5 h-3.5 ${accentText}`} aria-hidden="true" />
          <span className={`font-semibold ${accentText}`}>{track.titleLabel}</span>
          <span className="text-slate-500" aria-hidden="true">·</span>
          <span className="text-slate-400 font-mono tabular-nums text-[11px]">
            {track.reigns.length} reinados
          </span>
        </div>
        <span className="text-[11px] text-slate-400">
          Pulsa cualquier tramo para inspeccionar sus partidos
        </span>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="min-w-[680px] flex items-stretch gap-0.5 h-11 bg-[#0B1120] p-1 rounded-lg border border-[#1E293B]">
          {track.reigns.map((reign) => {
            const isSelected =
              selectedReign?.kind === track.kind &&
              selectedReign?.reignNumber === reign.reignNumber;
            const isHighlighted =
              Boolean(highlightTeamAbbr) && reign.abbr === highlightTeamAbbr;
            const isDimmed =
              Boolean(highlightTeamAbbr) && reign.abbr !== highlightTeamAbbr;

            const weight = Math.max(0.75, reign.days);
            const baseBg = isKing
              ? reign.isActive
                ? 'bg-amber-400/25 border-amber-400/60 text-amber-100'
                : reign.reignNumber % 2 === 0
                ? 'bg-amber-500/14 border-amber-500/30 text-amber-200'
                : 'bg-amber-500/20 border-amber-500/35 text-amber-100'
              : reign.isActive
              ? 'bg-rose-500/28 border-rose-400/65 text-rose-100'
              : reign.reignNumber % 2 === 0
              ? 'bg-rose-500/14 border-rose-500/30 text-rose-200'
              : 'bg-rose-500/20 border-rose-500/35 text-rose-100';

            return (
              <button
                key={`${track.kind}-${reign.reignNumber}`}
                type="button"
                onClick={() => onSelectReign(track.kind, reign.reignNumber)}
                style={{ flexGrow: weight, flexBasis: 0 }}
                title={`#${reign.reignNumber} ${reign.name} · ${formatShortDateEs(reign.startDate)} – ${reign.isActive ? 'Actual' : formatShortDateEs(reign.endDate)} (${formatDaysLabel(reign.days)}, ${formatReignGamesLabel(track.kind, reign.reignGames)})`}
                className={`min-w-[28px] px-1 rounded border flex flex-col items-center justify-center transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${baseBg} ${
                  isSelected
                    ? 'ring-2 ring-orange-400 border-orange-400 brightness-125 z-10'
                    : isHighlighted
                    ? 'ring-1 ring-slate-100 border-slate-200 brightness-125'
                    : isDimmed
                    ? 'opacity-25 hover:opacity-75'
                    : 'hover:brightness-125'
                }`}
              >
                <span className="font-mono text-[10px] font-bold leading-tight truncate max-w-full">
                  {reign.abbr}
                </span>
                {reign.days >= 3 && (
                  <span className="font-mono tabular-nums text-[9px] opacity-80 leading-tight">
                    {reign.days}d
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface ReignInspectorProps {
  kind: LinealTitleKind;
  reign: LinealTitleReignSummary;
  seasonLabel: string;
  totalReigns: number;
  onPrevReign: () => void;
  onNextReign: () => void;
  onInspectTeam: (teamId: string) => void;
  onOpenReport: (eventId: string) => void;
}

function ReignInspectorPanel({
  kind,
  reign,
  seasonLabel,
  totalReigns,
  onPrevReign,
  onNextReign,
  onInspectTeam,
  onOpenReport,
}: ReignInspectorProps) {
  const isKing = kind === 'king';
  const accentText = isKing ? 'text-amber-300' : 'text-rose-400';
  const Icon = isKing ? Crown : Flame;
  let stepCounter = 0;

  return (
    <div className="border-t border-[#1E293B] bg-[#0B1120]/80 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onInspectTeam(reign.teamId)}
            className="shrink-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
          >
            <TeamLogo abbr={reign.abbr} teamId={reign.teamId} size="md" framed />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <Icon className={`w-3.5 h-3.5 shrink-0 ${accentText}`} aria-hidden="true" />
              <span className={`text-xs font-semibold ${accentText}`}>
                {isKing ? 'Rey de la Pista' : 'Patata Caliente'} · Reinado #{reign.reignNumber}
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => onInspectTeam(reign.teamId)}
                className="text-sm font-semibold text-slate-100 hover:text-orange-300 transition-colors"
              >
                {reign.name}
              </button>
              {reign.isActive && (
                <span className="text-xs font-medium text-emerald-400">· Vigente</span>
              )}
            </div>
            <div className="mt-0.5 text-xs text-slate-400 font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>
                {formatShortDateEs(reign.startDate)} →{' '}
                {reign.isActive ? 'Actualidad' : formatShortDateEs(reign.endDate)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-200 font-semibold">
                {formatDaysLabel(reign.days)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatReignGamesLabel(kind, reign.reignGames)}</span>
              {reign.acquiredFromAbbr && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isKing ? `Arrebatado a ${reign.acquiredFromAbbr}` : `Endosada por ${reign.acquiredFromAbbr}`}
                  </span>
                </>
              )}
              {reign.lostToAbbr && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isKing ? `Cedido ante ${reign.lostToAbbr}` : `Traspasada a ${reign.lostToAbbr}`}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <ExportImageButton
            onBuildImage={() =>
              buildLinealReignInspectorPng(kind, reign, seasonLabel)
            }
            label="Compartir reinado"
            title="Descargar o copiar PNG con los partidos de este reinado"
            showThemeToggle={false}
          />
          <button
            type="button"
            disabled={reign.reignNumber <= 1}
            onClick={onPrevReign}
            className="min-h-[34px] px-2.5 py-1 inline-flex items-center gap-1 text-xs font-medium rounded-lg border border-[#1E293B] bg-[#131C2E] text-slate-200 hover:bg-[#182338] disabled:opacity-35 transition-colors whitespace-nowrap"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Anterior</span>
          </button>
          <button
            type="button"
            disabled={reign.reignNumber >= totalReigns}
            onClick={onNextReign}
            className="min-h-[34px] px-2.5 py-1 inline-flex items-center gap-1 text-xs font-medium rounded-lg border border-[#1E293B] bg-[#131C2E] text-slate-200 hover:bg-[#182338] disabled:opacity-35 transition-colors whitespace-nowrap"
          >
            <span>Siguiente</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Games of the inspected reign */}
      <div className="border border-[#1E293B] rounded-lg bg-[#131C2E]/70 divide-y divide-[#1E293B] overflow-hidden">
        {reign.games.map((g) => {
          let label: string;
          let tone: string;
          if (g.role === 'captured') {
            label = 'Conquista';
            tone = 'text-amber-300';
          } else if (g.role === 'defense') {
            stepCounter += 1;
            label = `Defensa #${stepCounter}`;
            tone = 'text-emerald-300';
          } else if (g.role === 'inherited') {
            label = 'Recibida';
            tone = 'text-rose-300';
          } else {
            stepCounter += 1;
            label = `Derrota #${stepCounter}`;
            tone = 'text-rose-400';
          }

          return (
            <div
              key={`${g.eventId}-${g.role}`}
              className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-[#182338]/60 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="font-mono tabular-nums text-slate-400 w-12 shrink-0">
                  {formatShortDateEs(g.date)}
                </span>
                <span className={`font-medium w-24 shrink-0 ${tone}`}>{label}</span>
                <span className="text-slate-300 truncate">
                  {g.isHome ? 'vs' : '@'}{' '}
                  <button
                    type="button"
                    onClick={() => onInspectTeam(g.opponentTeamId)}
                    className="font-medium text-slate-100 hover:text-orange-300 transition-colors"
                  >
                    {g.opponentName}
                  </button>
                </span>
              </div>
              <button
                type="button"
                onClick={() => onOpenReport(g.eventId)}
                className="font-mono tabular-nums text-slate-200 hover:text-orange-300 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
              >
                <span>
                  {g.awayAbbr} {g.awayScore}–{g.homeScore} {g.homeAbbr}
                </span>
                <ArrowRight className="w-3 h-3 text-slate-400" />
              </button>
            </div>
          );
        })}

        {reign.lostGame && (
          <div className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs bg-[#0F172A]/80 hover:bg-[#182338]/70 transition-colors">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="font-mono tabular-nums text-slate-400 w-12 shrink-0">
                {formatShortDateEs(reign.lostGame.date)}
              </span>
              <span
                className={`font-medium w-24 shrink-0 ${
                  isKing ? 'text-rose-300' : 'text-emerald-300'
                }`}
              >
                {isKing ? 'Fin reinado' : 'Liberado'}
              </span>
              <span className="text-slate-300 truncate">
                {reign.lostGame.isHome ? 'vs' : '@'}{' '}
                <button
                  type="button"
                  onClick={() => onInspectTeam(reign.lostGame!.opponentTeamId)}
                  className="font-medium text-slate-100 hover:text-orange-300 transition-colors"
                >
                  {reign.lostGame.opponentName}
                </button>
              </span>
            </div>
            <button
              type="button"
              onClick={() => onOpenReport(reign.lostGame!.eventId)}
              className="font-mono tabular-nums text-slate-200 hover:text-orange-300 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
            >
              <span>
                {reign.lostGame.awayAbbr} {reign.lostGame.awayScore}–
                {reign.lostGame.homeScore} {reign.lostGame.homeAbbr}
              </span>
              <ArrowRight className="w-3 h-3 text-slate-400" />
            </button>
          </div>
        )}

        {reign.games.length === 0 && !reign.lostGame && (
          <div className="px-3.5 py-2.5 text-xs text-slate-400">
            Semilla inicial de temporada sin encuentros disputados todavía.
          </div>
        )}
      </div>
    </div>
  );
}

export function StandingsLinealTitlesTab({
  teams,
  players = [],
  experienceMode,
  onInspectTeam,
  onInspectEntity,
}: StandingsLinealTitlesTabProps) {
  const [payload, setPayload] = useState<GameDayLinealTitlesPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [timelineFocus, setTimelineFocus] = useState<TimelineFocus>('both');
  const [highlightTeamAbbr, setHighlightTeamAbbr] = useState<string>('');
  const [selectedReignRef, setSelectedReignRef] = useState<{
    kind: LinealTitleKind;
    reignNumber: number;
  } | null>(null);

  const [rankingMode, setRankingMode] = useState<RankingMode>('king');
  const [rankingSortKey, setRankingSortKey] = useState<RankingSortKey>('totalDays');
  const [rankingSortAsc, setRankingSortAsc] = useState<boolean>(false);

  const [transferFilter, setTransferFilter] = useState<TransferFilter>('all');
  const [transferTeamFilter, setTransferTeamFilter] = useState<string>('');

  const [activeReportEventId, setActiveReportEventId] = useState<string | null>(null);

  const loadLinealTitles = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const url = forceRefresh
        ? '/api/nba/lineal-titles?refresh=1'
        : '/api/nba/lineal-titles';
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error('No se pudo cargar la evolución de Rey de la Pista y Patata Caliente.');
      }
      const data = (await res.json()) as GameDayLinealTitlesPayload | null;
      if (!data) {
        throw new Error('Todavía no hay partidos oficiales registrados en 2026-27.');
      }
      setPayload(data);
      setSelectedReignRef((prev) =>
        prev ?? {
          kind: 'king',
          reignNumber: data.kingOfTheCourt.currentHolder.reignNumber,
        }
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Error de conexión al consultar los títulos lineales.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLinealTitles(false);
  }, [loadLinealTitles]);

  const allParticipantTeams = useMemo(() => {
    if (!payload) return [];
    const map = new Map<string, { abbr: string; name: string }>();
    for (const r of payload.kingOfTheCourt.daysLeaderboard) {
      map.set(r.abbr, { abbr: r.abbr, name: r.name });
    }
    for (const r of payload.hotPotato.daysLeaderboard) {
      map.set(r.abbr, { abbr: r.abbr, name: r.name });
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [payload]);

  const monthMarkers = useMemo(() => {
    if (!payload) return [];
    return buildMonthMarkers(payload.seasonStartDate, payload.asOfDate);
  }, [payload]);

  const selectedReignObj = useMemo(() => {
    if (!payload || !selectedReignRef) return null;
    const track =
      selectedReignRef.kind === 'king'
        ? payload.kingOfTheCourt
        : payload.hotPotato;
    const reign =
      track.reigns.find((r) => r.reignNumber === selectedReignRef.reignNumber) ||
      track.reigns[track.reigns.length - 1] ||
      null;
    if (!reign) return null;
    return {
      kind: selectedReignRef.kind,
      reign,
      totalReigns: track.reigns.length,
    };
  }, [payload, selectedReignRef]);

  const combinedLeaderboard = useMemo(() => {
    if (!payload) return [];
    const byAbbr = new Map<
      string,
      {
        teamId: string;
        abbr: string;
        name: string;
        record: string;
        kingDays: number;
        kingReigns: number;
        kingDefenses: number;
        potatoDays: number;
        potatoReigns: number;
        potatoLosses: number;
        isCurrentKing: boolean;
        isCurrentPotato: boolean;
      }
    >();
    for (const r of payload.kingOfTheCourt.daysLeaderboard) {
      byAbbr.set(r.abbr, {
        teamId: r.teamId,
        abbr: r.abbr,
        name: r.name,
        record: r.record,
        kingDays: r.totalDays,
        kingReigns: r.reignsCount,
        kingDefenses: r.totalReignGames,
        potatoDays: 0,
        potatoReigns: 0,
        potatoLosses: 0,
        isCurrentKing: r.isCurrentHolder,
        isCurrentPotato: false,
      });
    }
    for (const r of payload.hotPotato.daysLeaderboard) {
      const existing = byAbbr.get(r.abbr);
      if (existing) {
        existing.potatoDays = r.totalDays;
        existing.potatoReigns = r.reignsCount;
        existing.potatoLosses = r.totalReignGames;
        existing.isCurrentPotato = r.isCurrentHolder;
      } else {
        byAbbr.set(r.abbr, {
          teamId: r.teamId,
          abbr: r.abbr,
          name: r.name,
          record: r.record,
          kingDays: 0,
          kingReigns: 0,
          kingDefenses: 0,
          potatoDays: r.totalDays,
          potatoReigns: r.reignsCount,
          potatoLosses: r.totalReignGames,
          isCurrentKing: false,
          isCurrentPotato: r.isCurrentHolder,
        });
      }
    }
    return [...byAbbr.values()].sort(
      (a, b) =>
        b.kingDays - b.potatoDays - (a.kingDays - a.potatoDays) ||
        b.kingDays - a.kingDays ||
        a.abbr.localeCompare(b.abbr)
    );
  }, [payload]);

  const sortedSingleLeaderboard = useMemo(() => {
    if (!payload || rankingMode === 'combined') return [];
    const list =
      rankingMode === 'king'
        ? payload.kingOfTheCourt.daysLeaderboard
        : payload.hotPotato.daysLeaderboard;
    return [...list].sort((a, b) => {
      const av = a[rankingSortKey];
      const bv = b[rankingSortKey];
      const cmp = rankingSortAsc ? av - bv : bv - av;
      if (cmp !== 0) return cmp;
      return b.totalDays - a.totalDays || a.abbr.localeCompare(b.abbr);
    });
  }, [payload, rankingMode, rankingSortKey, rankingSortAsc]);

  const filteredTransfers = useMemo(() => {
    if (!payload) return [];
    const kingItems = payload.kingOfTheCourt.transfers.map((tr) => ({
      ...tr,
      kind: 'king' as const,
    }));
    const potatoItems = payload.hotPotato.transfers.map((tr) => ({
      ...tr,
      kind: 'potato' as const,
    }));
    let merged =
      transferFilter === 'king'
        ? kingItems
        : transferFilter === 'potato'
        ? potatoItems
        : [...kingItems, ...potatoItems];

    if (transferTeamFilter) {
      merged = merged.filter(
        (tr) =>
          tr.fromAbbr === transferTeamFilter || tr.toAbbr === transferTeamFilter
      );
    }

    return merged.sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.transferNumber - a.transferNumber ||
        a.kind.localeCompare(b.kind)
    );
  }, [payload, transferFilter, transferTeamFilter]);

  const handleSortClick = (key: RankingSortKey) => {
    if (rankingSortKey === key) {
      setRankingSortAsc((prev) => !prev);
    } else {
      setRankingSortKey(key);
      setRankingSortAsc(false);
    }
  };

  const handleInspectEntityBridge = useCallback(
    (entityType: 'player' | 'team', entityId: string) => {
      if (onInspectEntity) {
        onInspectEntity(entityType, entityId);
      } else if (entityType === 'team') {
        onInspectTeam(entityId);
      }
    },
    [onInspectEntity, onInspectTeam]
  );

  if (loading && !payload) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-2 bg-[#131C2E] border border-[#1E293B] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
          {[0, 1].map((i) => (
            <div key={i} className="p-5 space-y-3 animate-pulse">
              <div className="h-4 w-40 bg-[#1E293B] rounded" />
              <div className="h-10 w-64 bg-[#1E293B] rounded" />
              <div className="h-4 w-full bg-[#1E293B] rounded" />
            </div>
          ))}
        </div>
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-5 space-y-4 animate-pulse">
          <div className="h-4 w-56 bg-[#1E293B] rounded" />
          <div className="h-11 w-full bg-[#1E293B] rounded-lg" />
          <div className="h-11 w-full bg-[#1E293B] rounded-lg" />
        </div>
      </div>
    );
  }

  if (errorMsg || !payload) {
    return (
      <section className="bg-[#131C2E] border border-rose-500/40 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-rose-300">
            No se pudo cargar Rey de la Pista y Patata Caliente
          </p>
          <p className="text-xs text-slate-400 mt-1">
            {errorMsg || 'Sin datos disponibles para la temporada 2026-27.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadLinealTitles(true)}
          className="min-h-[38px] px-4 py-2 text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-slate-950 rounded-lg transition-colors whitespace-nowrap"
        >
          Reintentar
        </button>
      </section>
    );
  }

  const {
    kingOfTheCourt: king,
    hotPotato: potato,
    dualTitleTeams,
    seasonLabel,
    seasonStartDate,
    asOfDate,
    totalSeasonDays,
  } = payload;

  return (
    <div className="space-y-6">
      {/* Intro context bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-100">
            Evolución de temporada · Rey de la Pista y Patata Caliente
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Temporada regular {seasonLabel} · Del {formatShortDateEs(seasonStartDate)} al{' '}
            {formatShortDateEs(asOfDate)} ({totalSeasonDays} días computados) · Rey parte de{' '}
            {king.initialSeed.abbr} ({king.initialSeed.reason}) y Patata de{' '}
            {potato.initialSeed.abbr} ({potato.initialSeed.reason})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <ExportImageButton
            onBuildImage={() => buildLinealHoldersComparisonPng(payload)}
            label="Compartir resumen"
            title="Descargar o copiar tarjeta PNG con el Rey de la Pista y la Patata Caliente actuales"
          />
          <SocialExportToolbar
            onBuildConfig={(fmt) => buildLinealOverviewSocialConfig(payload, fmt)}
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadLinealTitles(true)}
            className="min-h-[34px] px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium rounded-lg border border-[#1E293B] bg-[#131C2E] text-slate-200 hover:bg-[#182338] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-orange-400 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* ZONE 1: Current Holders & Next Scheduled Bouts */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B] items-stretch">
          <HolderHeroColumn
            track={king}
            totalSeasonDays={totalSeasonDays}
            onInspectTeam={onInspectTeam}
            onOpenReport={setActiveReportEventId}
          />
          <HolderHeroColumn
            track={potato}
            totalSeasonDays={totalSeasonDays}
            onInspectTeam={onInspectTeam}
            onOpenReport={setActiveReportEventId}
          />
        </div>
      </section>

      {/* ZONE 2: Interactive Visual Season Timeline + Reign Inspector */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-100">
                Línea temporal de reinados {seasonLabel}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Anchura proporcional a los días calendario de cada reinado. Haz clic en cualquier tramo para ver todos sus partidos.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div
                role="tablist"
                aria-label="Filtrar carriles de la línea temporal"
                className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg"
              >
                {(
                  [
                    { id: 'both', label: 'Ambos' },
                    { id: 'king', label: 'Rey' },
                    { id: 'potato', label: 'Patata' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={timelineFocus === opt.id}
                    onClick={() => setTimelineFocus(opt.id)}
                    className={`min-h-[30px] px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      timelineFocus === opt.id
                        ? 'bg-orange-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <select
                aria-label="Resaltar franquicia en la línea temporal"
                value={highlightTeamAbbr}
                onChange={(e) => setHighlightTeamAbbr(e.target.value)}
                className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
              >
                <option value="">Resaltar franquicia: Todas</option>
                {allParticipantTeams.map((t) => (
                  <option key={t.abbr} value={t.abbr}>
                    {t.abbr} · {t.name}
                  </option>
                ))}
              </select>

              <ExportImageButton
                onBuildImage={() =>
                  buildLinealTimelineSnapshotBlob(payload, {
                    focus: timelineFocus,
                    highlightTeamAbbr: highlightTeamAbbr || undefined,
                  })
                }
                label="Exportar línea"
                title="Descargar o copiar imagen PNG de la línea temporal de reinados"
              />
            </div>
          </div>

          {/* Month scale header */}
          <div className="overflow-x-auto">
            <div className="min-w-[680px] relative h-4 text-[10px] font-mono tabular-nums text-slate-500 select-none">
              {monthMarkers.map((m, idx) => (
                <span
                  key={`${m.label}-${idx}`}
                  style={{
                    left: `${m.pct}%`,
                    transform:
                      idx === 0
                        ? 'translateX(0%)'
                        : idx === monthMarkers.length - 1
                        ? 'translateX(-100%)'
                        : 'translateX(-50%)',
                  }}
                  className="absolute top-0 whitespace-nowrap"
                >
                  {m.label}
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            {(timelineFocus === 'both' || timelineFocus === 'king') && (
              <TimelineLane
                track={king}
                selectedReign={selectedReignRef}
                highlightTeamAbbr={highlightTeamAbbr}
                onSelectReign={(k, n) => setSelectedReignRef({ kind: k, reignNumber: n })}
              />
            )}
            {(timelineFocus === 'both' || timelineFocus === 'potato') && (
              <TimelineLane
                track={potato}
                selectedReign={selectedReignRef}
                highlightTeamAbbr={highlightTeamAbbr}
                onSelectReign={(k, n) => setSelectedReignRef({ kind: k, reignNumber: n })}
              />
            )}
          </div>
        </div>

        {/* Clickable Reign Inspector */}
        {selectedReignObj && (
          <ReignInspectorPanel
            kind={selectedReignObj.kind}
            reign={selectedReignObj.reign}
            seasonLabel={seasonLabel}
            totalReigns={selectedReignObj.totalReigns}
            onPrevReign={() =>
              setSelectedReignRef((prev) =>
                prev && prev.reignNumber > 1
                  ? { ...prev, reignNumber: prev.reignNumber - 1 }
                  : prev
              )
            }
            onNextReign={() =>
              setSelectedReignRef((prev) =>
                prev && prev.reignNumber < selectedReignObj.totalReigns
                  ? { ...prev, reignNumber: prev.reignNumber + 1 }
                  : prev
              )
            }
            onInspectTeam={onInspectTeam}
            onOpenReport={setActiveReportEventId}
          />
        )}
      </section>

      {/* ZONE 3: Season Records Band (4 columns, single-elevation flat strip) */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-orange-400 shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-100">
              Récords de la temporada {seasonLabel}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ExportImageButton
              onBuildImage={() => buildLinealRecordsComparisonPng(payload)}
              label="Compartir récords"
              title="Descargar o copiar tarjeta PNG con los récords de la temporada"
            />
            <SocialExportToolbar
              onBuildConfig={(fmt) => buildLinealRecordsSocialConfig(payload, fmt)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#1E293B]">
          {/* Record 1: Longest single reign in days */}
          <div className="p-4 space-y-3">
            <div className="text-xs font-medium text-slate-400">
              Reinado más largo (días)
            </div>
            {king.records.longestReignByDays && (
              <button
                type="button"
                onClick={() =>
                  setSelectedReignRef({
                    kind: 'king',
                    reignNumber: king.records.longestReignByDays!.reignNumber,
                  })
                }
                className="w-full text-left flex items-center justify-between gap-2 group"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <TeamLogo
                    abbr={king.records.longestReignByDays.abbr}
                    teamId={king.records.longestReignByDays.teamId}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 group-hover:text-orange-300 truncate transition-colors">
                      {king.records.longestReignByDays.name}
                    </div>
                    <div className="text-[11px] text-amber-300/85 font-mono tabular-nums">
                      Rey · {formatShortDateEs(king.records.longestReignByDays.startDate)}–
                      {king.records.longestReignByDays.isActive
                        ? 'Hoy'
                        : formatShortDateEs(king.records.longestReignByDays.endDate)}
                    </div>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-sm font-semibold text-amber-300 shrink-0">
                  {king.records.longestReignByDays.days}d
                </span>
              </button>
            )}
            {potato.records.longestReignByDays && (
              <button
                type="button"
                onClick={() =>
                  setSelectedReignRef({
                    kind: 'potato',
                    reignNumber: potato.records.longestReignByDays!.reignNumber,
                  })
                }
                className="w-full text-left flex items-center justify-between gap-2 pt-2.5 border-t border-[#1E293B]/70 group"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <TeamLogo
                    abbr={potato.records.longestReignByDays.abbr}
                    teamId={potato.records.longestReignByDays.teamId}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 group-hover:text-orange-300 truncate transition-colors">
                      {potato.records.longestReignByDays.name}
                    </div>
                    <div className="text-[11px] text-rose-300/85 font-mono tabular-nums">
                      Patata · {formatShortDateEs(potato.records.longestReignByDays.startDate)}–
                      {potato.records.longestReignByDays.isActive
                        ? 'Hoy'
                        : formatShortDateEs(potato.records.longestReignByDays.endDate)}
                    </div>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-sm font-semibold text-rose-400 shrink-0">
                  {potato.records.longestReignByDays.days}d
                </span>
              </button>
            )}
          </div>

          {/* Record 2: Longest streak in games (defenses / losses in 1 reign) */}
          <div className="p-4 space-y-3">
            <div className="text-xs font-medium text-slate-400">
              Racha más larga (partidos)
            </div>
            {king.records.longestReignByGames && (
              <button
                type="button"
                onClick={() =>
                  setSelectedReignRef({
                    kind: 'king',
                    reignNumber: king.records.longestReignByGames!.reignNumber,
                  })
                }
                className="w-full text-left flex items-center justify-between gap-2 group"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <TeamLogo
                    abbr={king.records.longestReignByGames.abbr}
                    teamId={king.records.longestReignByGames.teamId}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 group-hover:text-orange-300 truncate transition-colors">
                      {king.records.longestReignByGames.name}
                    </div>
                    <div className="text-[11px] text-amber-300/85 font-mono tabular-nums">
                      Defensas seguidas · {king.records.longestReignByGames.days}d
                    </div>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-sm font-semibold text-amber-300 shrink-0">
                  {king.records.longestReignByGames.reignGames}
                </span>
              </button>
            )}
            {potato.records.longestReignByGames && (
              <button
                type="button"
                onClick={() =>
                  setSelectedReignRef({
                    kind: 'potato',
                    reignNumber: potato.records.longestReignByGames!.reignNumber,
                  })
                }
                className="w-full text-left flex items-center justify-between gap-2 pt-2.5 border-t border-[#1E293B]/70 group"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <TeamLogo
                    abbr={potato.records.longestReignByGames.abbr}
                    teamId={potato.records.longestReignByGames.teamId}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 group-hover:text-orange-300 truncate transition-colors">
                      {potato.records.longestReignByGames.name}
                    </div>
                    <div className="text-[11px] text-rose-300/85 font-mono tabular-nums">
                      Derrotas seguidas · {potato.records.longestReignByGames.days}d
                    </div>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-sm font-semibold text-rose-400 shrink-0">
                  {potato.records.longestReignByGames.reignGames}
                </span>
              </button>
            )}
          </div>

          {/* Record 3: Most accumulated days in season */}
          <div className="p-4 space-y-3">
            <div className="text-xs font-medium text-slate-400">
              Más días acumulados
            </div>
            {king.records.mostTotalDays && (
              <button
                type="button"
                onClick={() => onInspectTeam(king.records.mostTotalDays!.teamId)}
                className="w-full text-left flex items-center justify-between gap-2 group"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <TeamLogo
                    abbr={king.records.mostTotalDays.abbr}
                    teamId={king.records.mostTotalDays.teamId}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 group-hover:text-orange-300 truncate transition-colors">
                      {king.records.mostTotalDays.name}
                    </div>
                    <div className="text-[11px] text-amber-300/85 font-mono tabular-nums">
                      Rey · {king.records.mostTotalDays.reignsCount}{' '}
                      {king.records.mostTotalDays.reignsCount === 1 ? 'reinado' : 'reinados'} ·{' '}
                      {((king.records.mostTotalDays.totalDays / totalSeasonDays) * 100).toFixed(0)}%
                    </div>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-sm font-semibold text-amber-300 shrink-0">
                  {king.records.mostTotalDays.totalDays}d
                </span>
              </button>
            )}
            {potato.records.mostTotalDays && (
              <button
                type="button"
                onClick={() => onInspectTeam(potato.records.mostTotalDays!.teamId)}
                className="w-full text-left flex items-center justify-between gap-2 pt-2.5 border-t border-[#1E293B]/70 group"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <TeamLogo
                    abbr={potato.records.mostTotalDays.abbr}
                    teamId={potato.records.mostTotalDays.teamId}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 group-hover:text-orange-300 truncate transition-colors">
                      {potato.records.mostTotalDays.name}
                    </div>
                    <div className="text-[11px] text-rose-300/85 font-mono tabular-nums">
                      Patata · {potato.records.mostTotalDays.reignsCount}{' '}
                      {potato.records.mostTotalDays.reignsCount === 1 ? 'etapa' : 'etapas'} ·{' '}
                      {((potato.records.mostTotalDays.totalDays / totalSeasonDays) * 100).toFixed(0)}%
                    </div>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-sm font-semibold text-rose-400 shrink-0">
                  {potato.records.mostTotalDays.totalDays}d
                </span>
              </button>
            )}
          </div>

          {/* Record 4: Most reigns / league reach */}
          <div className="p-4 space-y-3">
            <div className="text-xs font-medium text-slate-400">
              Más veces poseedor
            </div>
            {king.records.mostReigns && (
              <button
                type="button"
                onClick={() => onInspectTeam(king.records.mostReigns!.teamId)}
                className="w-full text-left flex items-center justify-between gap-2 group"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <TeamLogo
                    abbr={king.records.mostReigns.abbr}
                    teamId={king.records.mostReigns.teamId}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 group-hover:text-orange-300 truncate transition-colors">
                      {king.records.mostReigns.name}
                    </div>
                    <div className="text-[11px] text-amber-300/85 font-mono tabular-nums">
                      Rey · {king.records.uniqueTeamsCount} equipos distintos
                    </div>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-sm font-semibold text-amber-300 shrink-0">
                  {king.records.mostReigns.reignsCount}×
                </span>
              </button>
            )}
            {potato.records.mostReigns && (
              <button
                type="button"
                onClick={() => onInspectTeam(potato.records.mostReigns!.teamId)}
                className="w-full text-left flex items-center justify-between gap-2 pt-2.5 border-t border-[#1E293B]/70 group"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <TeamLogo
                    abbr={potato.records.mostReigns.abbr}
                    teamId={potato.records.mostReigns.teamId}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 group-hover:text-orange-300 truncate transition-colors">
                      {potato.records.mostReigns.name}
                    </div>
                    <div className="text-[11px] text-rose-300/85 font-mono tabular-nums">
                      Patata · {potato.records.uniqueTeamsCount} equipos distintos
                    </div>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-sm font-semibold text-rose-400 shrink-0">
                  {potato.records.mostReigns.reignsCount}×
                </span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ZONE 4: Club Doble Título ("Del cielo al infierno") */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-orange-400 shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-100">
              Club Doble Título · Equipos que han tenido ambos
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              ({dualTitleTeams.length}{' '}
              {dualTitleTeams.length === 1 ? 'franquicia' : 'franquicias'})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ExportImageButton
              disabled={dualTitleTeams.length === 0}
              onBuildImage={() => buildDualTitleClubPng(payload)}
              label="Compartir club"
              title="Descargar o copiar tabla PNG del Club Doble Título"
            />
            <SocialExportToolbar
              disabled={dualTitleTeams.length === 0}
              onBuildConfig={(fmt) => buildDualTitleClubSocialConfig(payload, fmt)}
            />
          </div>
        </div>

        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
          {dualTitleTeams.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#0F172A] border-b border-[#1E293B] text-[11px] text-slate-400">
                  <tr>
                    <th className="py-2.5 pl-4 pr-3 font-medium">Equipo</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Trayectoria</th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap text-amber-300/90">
                      Rey de la Pista
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap text-rose-300/90">
                      Patata Caliente
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Balance días
                    </th>
                    <th className="py-2.5 pl-3 pr-4 font-medium w-40 hidden md:table-cell">
                      Reparto
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]">
                  {dualTitleTeams.map((row) => {
                    const total = Math.max(1, row.kingDays + row.potatoDays);
                    const kingPct = (row.kingDays / total) * 100;
                    const potatoPct = (row.potatoDays / total) * 100;
                    return (
                      <tr
                        key={row.abbr}
                        className="hover:bg-[#182338]/70 transition-colors"
                      >
                        <td className="py-2.5 pl-4 pr-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onInspectTeam(row.teamId)}
                              className="inline-flex items-center gap-2 font-semibold text-slate-100 hover:text-orange-300 transition-colors"
                            >
                              <TeamLogo abbr={row.abbr} teamId={row.teamId} size="xs" />
                              <span>{row.name}</span>
                            </button>
                            <span className="font-mono tabular-nums text-[11px] text-slate-400">
                              {row.record}
                            </span>
                            {row.isCurrentKing && (
                              <span className="text-[11px] font-medium text-amber-300">
                                · Rey actual
                              </span>
                            )}
                            {row.isCurrentPotato && (
                              <span className="text-[11px] font-medium text-rose-400">
                                · Patata actual
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                          {formatJourneyLabel(row.journey)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-amber-300">
                            {row.kingDays}d
                          </span>
                          <span className="text-slate-400">
                            {' '}
                            · {row.kingReigns}r · {row.kingDefenses} def
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-rose-400">
                            {row.potatoDays}d
                          </span>
                          <span className="text-slate-400">
                            {' '}
                            · {row.potatoReigns}r · {row.potatoLosses} der
                          </span>
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            row.netDays > 0
                              ? 'text-emerald-300'
                              : row.netDays < 0
                              ? 'text-rose-300'
                              : 'text-slate-300'
                          }`}
                        >
                          {row.netDays > 0 ? `+${row.netDays}d` : `${row.netDays}d`}
                        </td>
                        <td className="py-2.5 pl-3 pr-4 hidden md:table-cell">
                          <div className="w-full h-2 rounded-sm bg-[#0B1120] overflow-hidden flex">
                            <div
                              style={{ width: `${kingPct}%` }}
                              className="bg-amber-400/80 h-full"
                              title={`Rey: ${row.kingDays}d`}
                            />
                            <div
                              style={{ width: `${potatoPct}%` }}
                              className="bg-rose-500/80 h-full"
                              title={`Patata: ${row.potatoDays}d`}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-5 text-xs text-slate-400">
              Ninguna franquicia ha pasado todavía por ambos títulos en esta temporada.
            </div>
          )}
        </div>
      </section>

      {/* ZONE 5: Full Rankings + Complete Transfer Ledger */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        {/* 5A. Franchise Ranking Table */}
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100">
              Ranking acumulado de la temporada
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="Seleccionar ranking"
                className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg"
              >
                {(
                  [
                    { id: 'king', label: 'Rey' },
                    { id: 'potato', label: 'Patata' },
                    { id: 'combined', label: 'Combinado' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={rankingMode === opt.id}
                    onClick={() => setRankingMode(opt.id)}
                    className={`min-h-[30px] px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      rankingMode === opt.id
                        ? 'bg-orange-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <ExportImageButton
                onBuildImage={() =>
                  buildLinealRankingPng(
                    payload,
                    rankingMode,
                    rankingMode === 'combined'
                      ? combinedLeaderboard
                      : sortedSingleLeaderboard
                  )
                }
                label="Exportar"
                title="Descargar o copiar PNG del ranking acumulado actual"
                showThemeToggle={false}
              />
            </div>
          </div>

          <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
            <div className="max-h-[420px] overflow-y-auto overflow-x-auto">
              {rankingMode === 'combined' ? (
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#0F172A] border-b border-[#1E293B] text-[11px] text-slate-400">
                    <tr>
                      <th className="py-2.5 pl-3 pr-2 font-medium w-8">#</th>
                      <th className="py-2.5 px-2 font-medium">Equipo</th>
                      <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap text-amber-300/90">
                        Días Rey
                      </th>
                      <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap text-rose-300/90">
                        Días Patata
                      </th>
                      <th className="py-2.5 pl-2 pr-3 font-medium text-right whitespace-nowrap">
                        Neto
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B]">
                    {combinedLeaderboard.map((row, idx) => {
                      const net = row.kingDays - row.potatoDays;
                      return (
                        <tr
                          key={row.abbr}
                          className="hover:bg-[#182338]/60 transition-colors"
                        >
                          <td className="py-2 pl-3 pr-2 font-mono tabular-nums text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onInspectTeam(row.teamId)}
                              className="inline-flex items-center gap-2 text-slate-200 hover:text-orange-300 font-medium transition-colors"
                            >
                              <TeamLogo abbr={row.abbr} teamId={row.teamId} size="xs" />
                              <span>{row.name}</span>
                              {row.isCurrentKing && (
                                <span className="text-[11px] text-amber-300">· Rey</span>
                              )}
                              {row.isCurrentPotato && (
                                <span className="text-[11px] text-rose-400">· Patata</span>
                              )}
                            </button>
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-amber-300 font-semibold">
                            {row.kingDays > 0 ? `${row.kingDays}d` : '—'}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-rose-400 font-semibold">
                            {row.potatoDays > 0 ? `${row.potatoDays}d` : '—'}
                          </td>
                          <td
                            className={`py-2 pl-2 pr-3 text-right font-mono tabular-nums font-semibold ${
                              net > 0
                                ? 'text-emerald-300'
                                : net < 0
                                ? 'text-rose-300'
                                : 'text-slate-400'
                            }`}
                          >
                            {net > 0 ? `+${net}d` : `${net}d`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#0F172A] border-b border-[#1E293B] text-[11px] text-slate-400">
                    <tr>
                      <th className="py-2.5 pl-3 pr-2 font-medium w-8">#</th>
                      <th className="py-2.5 px-2 font-medium">Equipo</th>
                      <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSortClick('totalDays')}
                          className={`hover:text-slate-100 transition-colors ${
                            rankingSortKey === 'totalDays' ? 'text-orange-400 font-semibold' : ''
                          }`}
                        >
                          Días
                        </button>
                      </th>
                      <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSortClick('reignsCount')}
                          className={`hover:text-slate-100 transition-colors ${
                            rankingSortKey === 'reignsCount' ? 'text-orange-400 font-semibold' : ''
                          }`}
                        >
                          Reinados
                        </button>
                      </th>
                      <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSortClick('longestReignDays')}
                          className={`hover:text-slate-100 transition-colors ${
                            rankingSortKey === 'longestReignDays'
                              ? 'text-orange-400 font-semibold'
                              : ''
                          }`}
                        >
                          Máx.
                        </button>
                      </th>
                      <th className="py-2.5 pl-2 pr-3 font-medium text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSortClick('totalReignGames')}
                          className={`hover:text-slate-100 transition-colors ${
                            rankingSortKey === 'totalReignGames'
                              ? 'text-orange-400 font-semibold'
                              : ''
                          }`}
                        >
                          {rankingMode === 'king' ? 'Def.' : 'Der.'}
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B]">
                    {sortedSingleLeaderboard.map((row, idx) => (
                      <tr
                        key={row.abbr}
                        className={
                          row.isCurrentHolder
                            ? 'bg-[#182338]/90'
                            : 'hover:bg-[#182338]/55 transition-colors'
                        }
                      >
                        <td className="py-2 pl-3 pr-2 font-mono tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onInspectTeam(row.teamId)}
                            className="inline-flex items-center gap-2 hover:text-orange-300 transition-colors"
                          >
                            <TeamLogo abbr={row.abbr} teamId={row.teamId} size="xs" />
                            <span
                              className={
                                row.isCurrentHolder
                                  ? 'font-semibold text-slate-100'
                                  : 'text-slate-200'
                              }
                            >
                              {row.name}
                            </span>
                            {row.isCurrentHolder && (
                              <span
                                className={`text-[11px] font-medium ${
                                  rankingMode === 'king'
                                    ? 'text-amber-300'
                                    : 'text-rose-400'
                                }`}
                              >
                                · Actual
                              </span>
                            )}
                          </button>
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-slate-100">
                          {row.totalDays}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300">
                          {row.reignsCount}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300">
                          {row.longestReignDays}d
                        </td>
                        <td className="py-2 pl-2 pr-3 text-right font-mono tabular-nums text-slate-300">
                          {row.totalReignGames}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </section>

        {/* 5B. Filterable Complete Transfer Ledger */}
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <History className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-100">
                Historial de traspasos ({filteredTransfers.length})
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="Filtrar traspasos por categoría"
                className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg"
              >
                {(
                  [
                    { id: 'all', label: 'Todos' },
                    { id: 'king', label: 'Rey' },
                    { id: 'potato', label: 'Patata' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={transferFilter === opt.id}
                    onClick={() => setTransferFilter(opt.id)}
                    className={`min-h-[30px] px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      transferFilter === opt.id
                        ? 'bg-orange-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <select
                aria-label="Filtrar traspasos por equipo"
                value={transferTeamFilter}
                onChange={(e) => setTransferTeamFilter(e.target.value)}
                className="min-h-[36px] px-2.5 py-1 text-xs bg-[#131C2E] border border-[#1E293B] rounded-lg text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
              >
                <option value="">Todos los equipos</option>
                {allParticipantTeams.map((t) => (
                  <option key={t.abbr} value={t.abbr}>
                    {t.abbr} · {t.name}
                  </option>
                ))}
              </select>

              <ExportImageButton
                disabled={filteredTransfers.length === 0}
                onBuildImage={() => {
                  const catLabel =
                    transferFilter === 'king'
                      ? 'Rey de la Pista'
                      : transferFilter === 'potato'
                      ? 'Patata Caliente'
                      : 'Rey y Patata';
                  const fullLabel = transferTeamFilter
                    ? `${catLabel} (${transferTeamFilter})`
                    : catLabel;
                  return buildLinealTransfersPng(payload, filteredTransfers, fullLabel);
                }}
                label="Exportar"
                title="Descargar o copiar PNG del historial de traspasos filtrado"
                showThemeToggle={false}
              />
            </div>
          </div>

          <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
            <div className="max-h-[420px] overflow-y-auto overflow-x-auto">
              {filteredTransfers.length > 0 ? (
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#0F172A] border-b border-[#1E293B] text-[11px] text-slate-400">
                    <tr>
                      <th className="py-2.5 pl-3 pr-2 font-medium whitespace-nowrap">
                        Fecha
                      </th>
                      <th className="py-2.5 px-2 font-medium whitespace-nowrap">
                        Título
                      </th>
                      <th className="py-2.5 px-2 font-medium">Traspaso</th>
                      <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap">
                        Marcador
                      </th>
                      <th className="py-2.5 pl-2 pr-3 font-medium text-right whitespace-nowrap">
                        Saliente
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B]">
                    {filteredTransfers.map((tr) => {
                      const isKing = tr.kind === 'king';
                      return (
                        <tr
                          key={`${tr.kind}-${tr.eventId}-${tr.transferNumber}`}
                          className="hover:bg-[#182338]/70 transition-colors"
                        >
                          <td className="py-2 pl-3 pr-2 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                            {formatShortDateEs(tr.date)}
                          </td>
                          <td className="py-2 px-2 whitespace-nowrap">
                            <span
                              className={`text-[11px] font-medium ${
                                isKing ? 'text-amber-300' : 'text-rose-400'
                              }`}
                            >
                              {isKing ? 'Rey' : 'Patata'} #{tr.transferNumber}
                            </span>
                          </td>
                          <td className="py-2 px-2 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onInspectTeam(tr.fromTeamId)}
                                className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-100 transition-colors"
                                title={tr.fromName}
                              >
                                <TeamLogo
                                  abbr={tr.fromAbbr}
                                  teamId={tr.fromTeamId}
                                  size="xs"
                                />
                                <span className="font-mono">{tr.fromAbbr}</span>
                              </button>
                              <ArrowRight
                                className="w-3 h-3 text-slate-500 shrink-0"
                                aria-hidden="true"
                              />
                              <button
                                type="button"
                                onClick={() => onInspectTeam(tr.toTeamId)}
                                className="inline-flex items-center gap-1 text-slate-100 hover:text-orange-300 font-semibold transition-colors"
                                title={tr.toName}
                              >
                                <TeamLogo
                                  abbr={tr.toAbbr}
                                  teamId={tr.toTeamId}
                                  size="xs"
                                />
                                <span className="font-mono">{tr.toAbbr}</span>
                              </button>
                            </div>
                          </td>
                          <td className="py-2 px-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setActiveReportEventId(tr.eventId)}
                              className="font-mono tabular-nums text-slate-200 hover:text-orange-300 transition-colors"
                              title="Abrir acta del partido"
                            >
                              {tr.awayAbbr} {tr.awayScore}–{tr.homeScore}{' '}
                              {tr.homeAbbr}
                            </button>
                          </td>
                          <td className="py-2 pl-2 pr-3 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                            {tr.outgoingReignDays}d · {tr.outgoingReignGames}{' '}
                            {isKing ? 'def' : 'der'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <div className="p-5 text-xs text-slate-400">
                  No hay traspasos que coincidan con el filtro seleccionado.
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Inline Game Scouting Report Modal so users stay on the tab */}
      {activeReportEventId && (
        <SectionErrorBoundary
          variant="modal"
          sectionLabel="el Informe del Partido"
          resetKey={activeReportEventId}
          onClose={() => setActiveReportEventId(null)}
        >
          <Suspense
            fallback={
              <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
                <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl px-5 py-4 flex items-center gap-2.5 text-xs font-medium text-slate-200 shadow-2xl">
                  <RefreshCw className="w-4 h-4 text-orange-400 animate-spin shrink-0" />
                  <span>Cargando acta e informe del partido...</span>
                </div>
              </div>
            }
          >
            <GameScoutingReportModal
              eventId={activeReportEventId}
              experienceMode={experienceMode}
              onClose={() => setActiveReportEventId(null)}
              onInspectEntity={handleInspectEntityBridge}
              teams={teams}
              players={players}
            />
          </Suspense>
        </SectionErrorBoundary>
      )}
    </div>
  );
}
