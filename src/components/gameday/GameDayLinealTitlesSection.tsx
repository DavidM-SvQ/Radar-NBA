import { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Crown,
  Flame,
} from 'lucide-react';
import type {
  GameDayLinealTitlesPayload,
  LinealTitleTrackState,
} from '../../types/nba';
import { TeamLogo } from '../NbaVisuals';
import { ExportImageButton } from '../ExportImageButton';
import { SocialExportToolbar } from '../standings/SocialExportToolbar';
import {
  buildLinealHoldersComparisonPng,
  buildLinealOverviewSocialConfig,
} from '../../utils/exportLinealTitlesCard';

interface GameDayLinealTitlesSectionProps {
  linealTitles?: GameDayLinealTitlesPayload | null;
  sectionNumber: string;
  hiddenOnMobile: boolean;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onOpenReport: (eventId: string) => void;
  onOpenLinealTitlesHub?: () => void;
}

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

function formatShortDateEs(dateIso: string): string {
  const parts = String(dateIso || '').slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return dateIso;
  const [, month, day] = parts;
  return `${day} ${MONTHS_ES_SHORT[month - 1] || ''}`;
}

function formatDaysLabel(days: number): string {
  return days === 1 ? '1 día' : `${days} días`;
}

function formatReignGamesLabel(kind: 'king' | 'potato', count: number): string {
  if (kind === 'king') {
    return count === 1 ? '1 defensa' : `${count} defensas`;
  }
  return count === 1 ? '1 derrota' : `${count} derrotas`;
}

interface SummaryColumnProps {
  track: LinealTitleTrackState;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onOpenReport: (eventId: string) => void;
}

function LinealSummaryColumn({
  track,
  onInspectEntity,
  onOpenReport,
}: SummaryColumnProps) {
  const isKing = track.kind === 'king';
  const accentText = isKing ? 'text-amber-300' : 'text-rose-400';
  const accentSubtle = isKing ? 'text-amber-300/80' : 'text-rose-300/85';
  const Icon = isKing ? Crown : Flame;
  const holder = track.currentHolder;
  const slate = track.slateGame;
  const latest = track.lastTitleGame;

  let statusHeadline: string;
  let statusToneClass: string;

  if (slate) {
    if (slate.outcome === 'captured') {
      statusHeadline = `Nuevo Rey de la Pista · Arrebatado a ${slate.previousHolderAbbr || slate.opponentAbbr}`;
      statusToneClass = 'text-amber-300 font-medium';
    } else if (slate.outcome === 'defended') {
      statusHeadline = 'Defendió el trono en esta jornada';
      statusToneClass = 'text-emerald-300 font-medium';
    } else if (slate.outcome === 'passed') {
      statusHeadline = `Cambio de dueño · Se la endosó ${slate.previousHolderAbbr || slate.opponentAbbr}`;
      statusToneClass = 'text-rose-300 font-medium';
    } else {
      statusHeadline = 'Mantiene la patata tras caer hoy';
      statusToneClass = 'text-rose-300 font-medium';
    }
  } else if (latest) {
    statusHeadline = `Sin partido en esta jornada · Último duelo (${formatShortDateEs(latest.date)})`;
    statusToneClass = 'text-slate-400';
  } else {
    statusHeadline = 'Sin partido disputado aún en este reinado';
    statusToneClass = 'text-slate-400';
  }

  const featuredGame = slate
    ? {
        eventId: slate.eventId,
        awayAbbr: slate.awayAbbr,
        homeAbbr: slate.homeAbbr,
        awayScore: slate.awayScore,
        homeScore: slate.homeScore,
      }
    : latest
    ? {
        eventId: latest.eventId,
        awayAbbr: latest.awayAbbr,
        homeAbbr: latest.homeAbbr,
        awayScore: latest.awayScore,
        homeScore: latest.homeScore,
      }
    : null;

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
          <span>Inicio: {track.initialSeed.abbr}</span>
          <span aria-hidden="true"> · </span>
          <span>
            {track.totalTransfers}{' '}
            {track.totalTransfers === 1 ? 'traspaso' : 'traspasos'}
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onInspectEntity('team', holder.teamId)}
            className="shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded-lg"
            title={`Ver ficha de ${holder.name}`}
          >
            <TeamLogo
              abbr={holder.abbr}
              teamId={holder.teamId}
              size="lg"
              framed
            />
          </button>
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onInspectEntity('team', holder.teamId)}
              className="text-left text-base sm:text-lg font-semibold text-slate-100 hover:text-orange-300 transition-colors truncate block max-w-full"
            >
              {holder.name}
            </button>
            <div className="mt-0.5 text-xs text-slate-400 font-mono tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>{holder.record}</span>
              <span aria-hidden="true">·</span>
              <span>Desde {formatShortDateEs(holder.reignStartDate)}</span>
              {holder.totalDaysSeason > holder.reignDays && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{holder.totalDaysSeason} d acum.</span>
                </>
              )}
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

      <div className="pt-3 border-t border-[#1E293B] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="min-w-0 flex-1">
          <p className={`truncate ${statusToneClass}`}>{statusHeadline}</p>
          {featuredGame && (
            <p className="mt-0.5 text-slate-200 font-mono tabular-nums">
              {featuredGame.awayAbbr} {featuredGame.awayScore}–
              {featuredGame.homeScore} {featuredGame.homeAbbr}
            </p>
          )}
        </div>

        {featuredGame && (
          <button
            type="button"
            onClick={() => onOpenReport(featuredGame.eventId)}
            className="min-h-[34px] px-2.5 py-1 inline-flex items-center gap-1 text-xs font-medium text-slate-200 hover:text-orange-300 border border-[#1E293B] bg-[#0B1120] hover:border-orange-500/40 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <span>Acta</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

interface ReignGamesColumnProps {
  track: LinealTitleTrackState;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onOpenReport: (eventId: string) => void;
}

function CurrentReignGamesColumn({
  track,
  onInspectEntity,
  onOpenReport,
}: ReignGamesColumnProps) {
  const isKing = track.kind === 'king';
  const accentText = isKing ? 'text-amber-300' : 'text-rose-400';
  const Icon = isKing ? Crown : Flame;
  const holder = track.currentHolder;

  // Chronological order so defense #1, #2... or loss #1, #2... reads naturally
  const chronologicalGames = [...track.currentReignGames].reverse();
  let streakStep = 0;

  return (
    <div className="p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className={`w-3.5 h-3.5 shrink-0 ${accentText}`} aria-hidden="true" />
          <h4 className="text-xs font-semibold text-slate-100 truncate">
            {isKing
              ? `Partidos defendiendo el trono · ${holder.abbr}`
              : `Partidos cargando la patata · ${holder.abbr}`}
          </h4>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
          {formatDaysLabel(holder.reignDays)} ·{' '}
          {formatReignGamesLabel(track.kind, holder.reignGames)}
        </span>
      </div>

      {chronologicalGames.length > 0 ? (
        <div className="divide-y divide-[#1E293B] border border-[#1E293B] rounded-lg bg-[#131C2E]/70 overflow-hidden">
          {chronologicalGames.map((g) => {
            let stepLabel: string;
            let stepTone: string;
            if (g.role === 'captured') {
              stepLabel = 'Conquista';
              stepTone = 'text-amber-300';
            } else if (g.role === 'defense') {
              streakStep += 1;
              stepLabel = `Defensa #${streakStep}`;
              stepTone = 'text-emerald-300';
            } else if (g.role === 'inherited') {
              stepLabel = 'Recibida';
              stepTone = 'text-rose-300';
            } else {
              streakStep += 1;
              stepLabel = `Derrota #${streakStep}`;
              stepTone = 'text-rose-400';
            }

            return (
              <div
                key={`${g.eventId}-${g.role}`}
                className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-[#182338]/60 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono tabular-nums text-slate-400 w-12 shrink-0">
                    {formatShortDateEs(g.date)}
                  </span>
                  <span className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${stepTone}`}>
                    {stepLabel}
                  </span>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-300 truncate">
                    {g.isHome ? 'vs' : '@'}{' '}
                    <button
                      type="button"
                      onClick={() => onInspectEntity('team', g.opponentTeamId)}
                      className="font-medium text-slate-200 hover:text-orange-300 transition-colors"
                    >
                      {g.opponentName}
                    </button>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenReport(g.eventId)}
                  className="font-mono tabular-nums text-slate-200 hover:text-orange-300 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                  title="Abrir acta del partido"
                >
                  <span>
                    {g.awayAbbr} {g.awayScore}–{g.homeScore} {g.homeAbbr}
                  </span>
                  <ArrowRight className="w-3 h-3 text-slate-400" />
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-slate-400">
          Mantiene el título desde el inicio de temporada sin partidos disputados todavía en este reinado.
        </p>
      )}
    </div>
  );
}

export function GameDayLinealTitlesSection({
  linealTitles,
  sectionNumber,
  hiddenOnMobile,
  onInspectEntity,
  onOpenReport,
  onOpenLinealTitlesHub,
}: GameDayLinealTitlesSectionProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  if (!linealTitles) return null;

  const { kingOfTheCourt, hotPotato, seasonLabel, asOfDate, totalSeasonDays } =
    linealTitles;

  return (
    <section className={`space-y-3 ${hiddenOnMobile ? 'hidden lg:block' : ''}`}>
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <Crown className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-100 truncate">
              {sectionNumber}. Rey de la Pista y Patata Caliente
            </h2>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 tabular-nums">
            <span>Títulos lineales {seasonLabel}</span>
            <span aria-hidden="true">·</span>
            <span>
              Actualizado al {formatShortDateEs(asOfDate)} ({totalSeasonDays} días de curso)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <ExportImageButton
            onBuildImage={() => buildLinealHoldersComparisonPng(linealTitles)}
            label="Compartir"
            title="Descargar o copiar imagen PNG de Rey de la Pista y Patata Caliente"
            showThemeToggle={false}
          />
          <SocialExportToolbar
            onBuildConfig={(fmt) =>
              buildLinealOverviewSocialConfig(linealTitles, fmt)
            }
          />
          <button
            type="button"
            aria-expanded={isExpanded}
            onClick={() => setIsExpanded((prev) => !prev)}
            className="min-h-[36px] px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium rounded-lg border border-[#1E293B] bg-[#131C2E] text-slate-200 hover:bg-[#182338] hover:border-orange-500/40 transition-colors whitespace-nowrap shrink-0"
          >
            <span>
              {isExpanded ? 'Ocultar partidos' : 'Ver partidos del reinado'}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-orange-400 transition-transform duration-150 ${
                isExpanded ? 'rotate-180' : ''
              }`}
            />
          </button>

          {onOpenLinealTitlesHub && (
            <button
              type="button"
              onClick={onOpenLinealTitlesHub}
              className="min-h-[36px] px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Evolución y récords</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Flat single-elevation container */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-hidden">
        {/* Dual symmetrical summary */}
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B] items-stretch">
          <LinealSummaryColumn
            track={kingOfTheCourt}
            onInspectEntity={onInspectEntity}
            onOpenReport={onOpenReport}
          />
          <LinealSummaryColumn
            track={hotPotato}
            onInspectEntity={onInspectEntity}
            onOpenReport={onOpenReport}
          />
        </div>

        {/* Focused expandable panel: current reign games + link to dedicated hub */}
        {isExpanded && (
          <div className="border-t border-[#1E293B] bg-[#0B1120]/75">
            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
              <CurrentReignGamesColumn
                track={kingOfTheCourt}
                onInspectEntity={onInspectEntity}
                onOpenReport={onOpenReport}
              />
              <CurrentReignGamesColumn
                track={hotPotato}
                onInspectEntity={onInspectEntity}
                onOpenReport={onOpenReport}
              />
            </div>

            {onOpenLinealTitlesHub && (
              <div className="px-4 sm:px-5 py-3 border-t border-[#1E293B] bg-[#0F172A]/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-400">
                  Línea temporal completa, Club Doble Título, récords de rachas y ranking de la temporada en Clasificación y Playoffs.
                </span>
                <button
                  type="button"
                  onClick={onOpenLinealTitlesHub}
                  className="inline-flex items-center gap-1.5 font-semibold text-orange-400 hover:text-orange-300 transition-colors whitespace-nowrap"
                >
                  <span>Abrir apartado completo «Rey y Patata»</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
