import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Clock,
  Flame,
  HeartPulse,
  Scale,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  FourFactorComparisonRow,
  MatchupTacticalPreview,
  MatchupTeamSidePreview,
} from '../utils/matchupPreviewEngine';
import type { PlayerSummary, TeamSummary } from '../types/nba';
import { PlayerAvatar, TeamLogo, getTeamBrandColors } from './NbaVisuals';
import { PlaytypeMatchupPanel } from './PlaytypeMatchupPanel';
import { renderPlaytypeTermsInline } from './editorialTextRenderers';

interface MatchupPreviewModalProps {
  preview: MatchupTacticalPreview;
  allGamesOfDay: MatchupTacticalPreview[];
  dateFullLabel: string;
  onSelectGame: (gameId: string) => void;
  onClose: () => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  allTeams?: TeamSummary[];
  allPlayers?: PlayerSummary[];
}

function formatSignedPts(n: number): string {
  if (Math.abs(n) < 0.05) return '0.0';
  return `${n > 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}`;
}

function formatMetricVal(row: FourFactorComparisonRow, val: number): string {
  if (row.key === 'netRtg') {
    return `${val > 0 ? '+' : ''}${val.toFixed(row.decimals)}`;
  }
  return `${val.toFixed(row.decimals)}${row.unit === '%' ? '%' : ''}`;
}

function computeBarShare(
  row: FourFactorComparisonRow
): { awayPct: number; homePct: number } {
  if (row.key === 'netRtg') {
    const shiftAway = Math.max(2, row.awayVal + 18);
    const shiftHome = Math.max(2, row.homeVal + 18);
    const total = shiftAway + shiftHome;
    return {
      awayPct: Math.round((shiftAway / total) * 100),
      homePct: Math.round((shiftHome / total) * 100),
    };
  }
  const safeAway = Math.max(0.1, row.awayVal);
  const safeHome = Math.max(0.1, row.homeVal);
  const total = safeAway + safeHome;
  return {
    awayPct: Math.round((safeAway / total) * 100),
    homePct: Math.round((safeHome / total) * 100),
  };
}

function renderTeamInjuryColumn(
  side: MatchupTeamSidePreview,
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void
) {
  return (
    <div className="space-y-4 min-w-0">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
        <button
          type="button"
          onClick={() => onInspectEntity('team', side.teamId)}
          className="inline-flex items-center gap-2 text-sm font-semibold text-white hover:text-orange-300 transition-colors min-w-0"
        >
          <TeamLogo abbr={side.abbr} teamId={side.teamId} size="xs" />
          <span className="truncate">{side.name}</span>
        </button>
        <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
          {side.injuries.length === 0
            ? 'Plantilla sana'
            : `−${side.vacatedMinutes.toFixed(0)} MIN · −${side.vacatedPoints.toFixed(1)} PTS`}
        </span>
      </div>

      {/* Absences list */}
      {side.injuries.length === 0 ? (
        <p className="text-xs text-slate-400">
          Sin bajas ni dudas relevantes en el parte médico oficial para este encuentro.
        </p>
      ) : (
        <div className="space-y-2">
          <div className="text-[11px] font-medium text-slate-400">
            Parte médico confirmado
          </div>
          <ul className="divide-y divide-[#1E293B]/70">
            {side.injuries.map((inj, idx) => {
              const isOut =
                inj.statusCode === 'out' ||
                inj.statusCode === 'ir' ||
                inj.statusCode === 'suspended';
              const isDoubtful = inj.statusCode === 'doubtful';
              const statusTone = isOut
                ? 'text-rose-300'
                : isDoubtful
                ? 'text-amber-300'
                : 'text-sky-300';
              return (
                <li
                  key={`${inj.playerId || inj.nameNorm}-${idx}`}
                  className="py-2 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 flex items-start gap-2">
                    {inj.playerId && (
                      <PlayerAvatar
                        playerId={inj.playerId}
                        name={inj.name}
                        teamAbbr={side.abbr}
                        size="xs"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {inj.playerId ? (
                          <button
                            type="button"
                            onClick={() => onInspectEntity('player', inj.playerId!)}
                            className="font-semibold text-slate-100 hover:text-orange-300 transition-colors text-left"
                          >
                            {inj.name}
                          </button>
                        ) : (
                          <span className="font-semibold text-slate-100">{inj.name}</span>
                        )}
                        <span className={`font-mono text-[11px] font-semibold ${statusTone}`}>
                          {inj.shortTag || inj.statusLabelEs}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                        {inj.detailEs}
                      </p>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums text-[11px] text-slate-300 shrink-0">
                    <div>{inj.pointsPg.toFixed(1)} PTS</div>
                    <div className="text-slate-500">{inj.minutesPg.toFixed(1)} MIN</div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Rotation beneficiaries */}
      {side.beneficiaries.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-[#1E293B]/70">
          <div className="text-[11px] font-medium text-emerald-300">
            Suplentes y rotación que absorben tiros / minutos
          </div>
          <ul className="divide-y divide-[#1E293B]/60">
            {side.beneficiaries.map((ben) => (
              <li
                key={ben.playerId}
                className="py-2 flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <PlayerAvatar
                    playerId={ben.playerId}
                    name={ben.name}
                    teamAbbr={side.abbr}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onInspectEntity('player', ben.playerId)}
                      className="font-semibold text-slate-100 hover:text-orange-300 transition-colors truncate block max-w-[180px]"
                    >
                      {ben.name}
                    </button>
                    <div className="text-[11px] text-slate-400 truncate">
                      {ben.roleShiftLabel}
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums text-[11px] shrink-0">
                  <div className="text-emerald-300 font-semibold">
                    +{ben.projectedMinDelta.toFixed(1)} MIN · +{ben.projectedPtsDelta.toFixed(1)} PTS
                  </div>
                  <div className="text-slate-400">
                    +{ben.projectedUsgDelta.toFixed(1)}% USG
                    {ben.empiricalGamesWithout >= 2 && ben.empiricalPtsDelta !== null
                      ? ` · real ${ben.empiricalPtsDelta >= 0 ? '+' : ''}${ben.empiricalPtsDelta.toFixed(1)}P`
                      : ''}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function MatchupPreviewModal({
  preview,
  allGamesOfDay,
  dateFullLabel,
  onSelectGame,
  onClose,
  onInspectEntity,
  allTeams = [],
  allPlayers = [],
}: MatchupPreviewModalProps) {
  const [ffScope, setFfScope] = useState<'season' | 'l10'>('season');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const { away, home, thermometer } = preview;
  const awayBrand = getTeamBrandColors(away.abbr);
  const homeBrand = getTeamBrandColors(home.abbr);
  const activeRows =
    ffScope === 'season' ? preview.fourFactorsSeason : preview.fourFactorsL10;
  const fourFactorsRows = activeRows.filter((r) => r.group === 'four_factors');
  const efficiencyRows = activeRows.filter((r) => r.group === 'efficiency');

  const favProb = thermometer.favoriteIsHome
    ? thermometer.homeWinProb
    : thermometer.awayWinProb;
  const absSpread = Math.abs(thermometer.projectedMarginHome).toFixed(1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Previa táctica ${away.abbr} en ${home.abbr}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] bg-[#0B1120] border border-[#1E293B] rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Bar + Same-Day Quick Switcher */}
        <div className="bg-[#131C2E] border-b border-[#1E293B] px-4 sm:px-6 py-3 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
              <span className="font-semibold text-orange-400">
                Previa Táctica · Próxima Jornada
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{dateFullLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-300">
                {preview.tipoffEs}
              </span>
              {preview.venue && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{preview.venue}</span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar previa táctica"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#1E293B] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Same-Day Game Switcher Ribbon (only if > 1 game on the next day) */}
        {allGamesOfDay.length > 1 && (
          <div className="bg-[#0F172A] border-b border-[#1E293B] px-4 sm:px-6 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {allGamesOfDay.map((g) => {
              const active = g.gameId === preview.gameId;
              return (
                <button
                  key={g.gameId}
                  type="button"
                  onClick={() => onSelectGame(g.gameId)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'bg-[#131C2E] text-slate-300 border border-[#1E293B] hover:text-white hover:border-slate-600'
                  }`}
                >
                  {g.away.abbr} @ {g.home.abbr}{' '}
                  <span className={active ? 'text-slate-950/75' : 'text-slate-500'}>
                    · {g.thermometer.awayWinProb}/{g.thermometer.homeWinProb}%
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Scrollable Tactical Dossier Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-6">
          {/* BLOCK 1: MATCHUP HERO + FAVORITE THERMOMETER */}
          <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-5">
            {/* Away vs Center Projection vs Home */}
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-4">
              {/* Away Team */}
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => onInspectEntity('team', away.teamId)}
                  className="shrink-0 hover:opacity-90 transition-opacity"
                  aria-label={`Ver ficha de ${away.name}`}
                >
                  <TeamLogo abbr={away.abbr} teamId={away.teamId} size="lg" />
                </button>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400">
                    Visitante · {away.conference}
                    {away.playoffSeed > 0 ? ` #${away.playoffSeed}` : ''}
                  </div>
                  <button
                    type="button"
                    onClick={() => onInspectEntity('team', away.teamId)}
                    className="text-base sm:text-lg font-bold text-white hover:text-orange-300 transition-colors truncate block text-left"
                  >
                    {away.name}
                  </button>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-slate-300 mt-0.5">
                    <span>{away.record}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-400">Fuera {away.homeRoadRecord}</span>
                    <span className="text-slate-600">·</span>
                    <span
                      className={
                        away.isBackToBack ? 'text-amber-300 font-semibold' : 'text-slate-400'
                      }
                    >
                      {away.isBackToBack ? 'B2B (0d)' : away.restLabel}
                    </span>
                  </div>
                </div>
              </div>

              {/* Center Projected Score */}
              <div className="text-center px-4 py-2.5 rounded-lg bg-[#0B1120] border border-[#1E293B] font-mono tabular-nums">
                <div className="text-[11px] font-sans text-slate-400">
                  Marcador proyectado
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight mt-0.5">
                  <span>{thermometer.projectedAwayScore}</span>
                  <span className="mx-2 text-slate-600">–</span>
                  <span>{thermometer.projectedHomeScore}</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Total {thermometer.projectedTotal} · Ritmo {thermometer.expectedPace.toFixed(1)} pos.
                </div>
              </div>

              {/* Home Team */}
              <div className="flex items-center md:flex-row-reverse gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => onInspectEntity('team', home.teamId)}
                  className="shrink-0 hover:opacity-90 transition-opacity"
                  aria-label={`Ver ficha de ${home.name}`}
                >
                  <TeamLogo abbr={home.abbr} teamId={home.teamId} size="lg" />
                </button>
                <div className="min-w-0 md:text-right">
                  <div className="text-[11px] text-slate-400">
                    Local · {home.conference}
                    {home.playoffSeed > 0 ? ` #${home.playoffSeed}` : ''}
                  </div>
                  <button
                    type="button"
                    onClick={() => onInspectEntity('team', home.teamId)}
                    className="text-base sm:text-lg font-bold text-white hover:text-orange-300 transition-colors truncate block md:ml-auto"
                  >
                    {home.name}
                  </button>
                  <div className="flex flex-wrap md:justify-end items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-slate-300 mt-0.5">
                    <span>{home.record}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-400">Casa {home.homeRoadRecord}</span>
                    <span className="text-slate-600">·</span>
                    <span
                      className={
                        home.isBackToBack ? 'text-amber-300 font-semibold' : 'text-slate-400'
                      }
                    >
                      {home.isBackToBack ? 'B2B (0d)' : home.restLabel}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Favorite Thermometer Bar */}
            <div className="space-y-2.5 pt-2 border-t border-[#1E293B]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-semibold text-white">
                  <Scale className="w-4 h-4 text-orange-400 shrink-0" />
                  <span>Termómetro de Favorito</span>
                  <span className="text-slate-500 font-normal">·</span>
                  <span className="text-orange-300 font-mono tabular-nums">
                    {thermometer.favoriteAbbr} {favProb}% ({thermometer.closenessLabel} · margen {thermometer.favoriteAbbr} +{absSpread})
                  </span>
                </div>
                <div className="font-mono tabular-nums text-slate-300">
                  {away.abbr} {thermometer.awayWinProb}% — {thermometer.homeWinProb}% {home.abbr}
                </div>
              </div>

              <div className="h-3.5 w-full rounded-full bg-[#0B1120] overflow-hidden flex border border-[#1E293B]">
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${thermometer.awayWinProb}%`,
                    backgroundColor: awayBrand.primary,
                  }}
                  title={`${away.name}: ${thermometer.awayWinProb}%`}
                />
                <div className="w-[2px] bg-[#0B1120] shrink-0" />
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${thermometer.homeWinProb}%`,
                    backgroundColor: homeBrand.primary,
                  }}
                  title={`${home.name}: ${thermometer.homeWinProb}%`}
                />
              </div>

              {/* Transparent 4-Factor Contribution Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2">
                {thermometer.factors.map((f) => {
                  const favorsHome = f.homeDeltaPts > 0.05;
                  const favorsAway = f.homeDeltaPts < -0.05;
                  const favoredTag = favorsHome
                    ? `${home.abbr} +${Math.abs(f.homeDeltaPts).toFixed(1)}`
                    : favorsAway
                    ? `${away.abbr} +${Math.abs(f.homeDeltaPts).toFixed(1)}`
                    : 'Neutro (0.0)';
                  return (
                    <div
                      key={f.id}
                      className="px-3 py-2 rounded-lg bg-[#0B1120] border border-[#1E293B] min-w-0"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-400 truncate">{f.label}</span>
                        <span
                          className={`font-mono tabular-nums font-semibold shrink-0 ${
                            favorsHome
                              ? 'text-emerald-300'
                              : favorsAway
                              ? 'text-sky-300'
                              : 'text-slate-400'
                          }`}
                        >
                          {favoredTag}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 leading-snug line-clamp-2">
                        {f.summary}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* BLOCK 1.5: VENTAJA DE DESCANSO, FATIGA Y CONTEXTO SOS 14D (Fase 37B) */}
          <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Clock className="w-4 h-4 text-orange-400 shrink-0" />
                <h3 className="text-sm font-bold text-white">
                  Ventaja de Descanso, Fatiga y Contexto SOS (14 días)
                </h3>
              </div>
              <span
                className={`text-xs font-mono tabular-nums font-semibold ${
                  preview.scheduleRestContext.restAdvantageDays >= 1
                    ? 'text-emerald-300'
                    : 'text-slate-300'
                }`}
              >
                {preview.scheduleRestContext.restAdvantageLabel}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                {
                  roleLabel: 'Visitante',
                  team: away,
                  ctx: preview.scheduleRestContext.away,
                  hasAdvantage: preview.scheduleRestContext.restAdvantageSide === 'away',
                },
                {
                  roleLabel: 'Local',
                  team: home,
                  ctx: preview.scheduleRestContext.home,
                  hasAdvantage: preview.scheduleRestContext.restAdvantageSide === 'home',
                },
              ].map(({ roleLabel, team, ctx, hasAdvantage }) => (
                <div
                  key={team.abbr}
                  className="p-3.5 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <TeamLogo abbr={team.abbr} teamId={team.teamId} size="xs" />
                      <span className="text-xs font-bold text-white truncate">
                        {team.shortName}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        · {roleLabel}
                      </span>
                    </div>
                    <span
                      className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${
                        ctx.isB2B
                          ? 'text-rose-400'
                          : hasAdvantage
                          ? 'text-emerald-300'
                          : 'text-slate-300'
                      }`}
                    >
                      {ctx.restLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums pt-2 border-t border-[#1E293B]/70">
                    <div>
                      <div className="font-sans text-slate-400">Carga 7d</div>
                      <div className="text-slate-100 font-semibold mt-0.5">
                        {ctx.gamesLast7d} PJ
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-slate-400">SOS Próx. 14d</div>
                      <div className="text-slate-100 font-semibold mt-0.5">
                        {ctx.sos14dGames > 0
                          ? `${ctx.sos14d.toFixed(1)} (#${ctx.sos14dRank})`
                          : '0 PJ'}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-slate-400">Fatiga 14d</div>
                      <div
                        className={`font-semibold mt-0.5 ${
                          ctx.fatigueTier14d === 'critical'
                            ? 'text-rose-400'
                            : ctx.fatigueTier14d === 'high'
                            ? 'text-amber-300'
                            : ctx.fatigueTier14d === 'favorable'
                            ? 'text-emerald-300'
                            : 'text-sky-300'
                        }`}
                      >
                        {ctx.fatigueScore14d.toFixed(0)} · {ctx.fatigueTierLabel14d}
                      </div>
                    </div>
                  </div>

                  <div className="text-[11px] pt-1.5 border-t border-[#1E293B]/70 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-slate-400">Alertas:</span>
                    {ctx.alerts.length > 0 ? (
                      <span className="font-mono font-semibold text-amber-300">
                        {ctx.alerts.join(' · ')}
                      </span>
                    ) : (
                      <span className="text-emerald-300">
                        Sin alertas (B2B / 3-en-4 / 4-en-6 / gira)
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* BLOCK 2: CLAVES DEL CRUCE */}
          <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-orange-400 shrink-0" />
              <h3 className="text-sm font-bold text-white">
                Claves Tácticas del Cruce
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {preview.tacticalKeys.map((k, idx) => (
                <div
                  key={k.id}
                  className="p-3 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-orange-400">
                      0{idx + 1}. {k.category}
                    </span>
                    {k.favoredAbbr && (
                      <span className="font-mono text-slate-300">
                        Ventaja {k.favoredAbbr}
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-[13px] font-semibold text-white leading-snug">
                    {renderPlaytypeTermsInline(k.headline, true)}
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {renderPlaytypeTermsInline(k.detail)}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* BLOCK 3: FOUR FACTORS & EFFICIENCY HEAD-TO-HEAD */}
          <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Activity className="w-4 h-4 text-orange-400 shrink-0" />
                  <span>Cara a Cara: Four Factors y Eficiencia</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Comparativa directa entre {away.shortName} ({away.abbr}) y{' '}
                  {home.shortName} ({home.abbr})
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B1120] border border-[#1E293B]">
                <button
                  type="button"
                  onClick={() => setFfScope('season')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    ffScope === 'season'
                      ? 'bg-orange-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Temporada 26–27
                </button>
                <button
                  type="button"
                  onClick={() => setFfScope('l10')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    ffScope === 'l10'
                      ? 'bg-orange-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Últimos 10 PJ
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {[
                { title: 'Four Factors (Dean Oliver)', rows: fourFactorsRows },
                { title: 'Eficiencia y Ritmo (por 100 pos.)', rows: efficiencyRows },
              ].map((block) => (
                <div key={block.title} className="space-y-3">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 pb-1.5 border-b border-[#1E293B]">
                    <span>{away.abbr}</span>
                    <span>{block.title}</span>
                    <span>{home.abbr}</span>
                  </div>
                  <div className="space-y-3">
                    {block.rows.map((row) => {
                      const { awayPct, homePct } = computeBarShare(row);
                      return (
                        <div key={row.key} className="space-y-1">
                          <div className="grid grid-cols-[72px_1fr_72px] items-center gap-2 text-xs">
                            <span
                              className={`font-mono tabular-nums font-semibold ${
                                row.edgeTeam === 'away'
                                  ? 'text-emerald-300'
                                  : 'text-slate-200'
                              }`}
                            >
                              {formatMetricVal(row, row.awayVal)}
                            </span>
                            <div className="text-center min-w-0">
                              <span className="text-slate-300 text-[11px] font-medium">
                                {row.label}
                              </span>
                              {row.edgeTeam !== 'even' && (
                                <span className="ml-1.5 text-[10px] font-mono text-slate-400">
                                  · {row.edgeTeam === 'home' ? home.abbr : away.abbr} (
                                  {row.deltaDisplay})
                                </span>
                              )}
                            </div>
                            <span
                              className={`font-mono tabular-nums font-semibold text-right ${
                                row.edgeTeam === 'home'
                                  ? 'text-emerald-300'
                                  : 'text-slate-200'
                              }`}
                            >
                              {formatMetricVal(row, row.homeVal)}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[#0B1120] overflow-hidden flex border border-[#1E293B]/70">
                            <div
                              className="h-full"
                              style={{
                                width: `${awayPct}%`,
                                backgroundColor:
                                  row.edgeTeam === 'away'
                                    ? awayBrand.primary
                                    : '#475569',
                              }}
                            />
                            <div className="w-[2px] bg-[#0B1120] shrink-0" />
                            <div
                              className="h-full"
                              style={{
                                width: `${homePct}%`,
                                backgroundColor:
                                  row.edgeTeam === 'home'
                                    ? homeBrand.primary
                                    : '#475569',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* BLOCK 3.5: PLAYTYPE MATCHUP SIMULATOR (11 SYNERGY ACTIONS) */}
          {(() => {
            const awayTeamObj = allTeams.find(
              (t) =>
                String(t.id) === String(away.teamId) ||
                String(t.abbreviation || '').toUpperCase() === away.abbr.toUpperCase()
            );
            const homeTeamObj = allTeams.find(
              (t) =>
                String(t.id) === String(home.teamId) ||
                String(t.abbreviation || '').toUpperCase() === home.abbr.toUpperCase()
            );
            if (!awayTeamObj || !homeTeamObj) return null;
            return (
              <PlaytypeMatchupPanel
                awayTeam={awayTeamObj}
                homeTeam={homeTeamObj}
                allTeams={allTeams}
                allPlayers={allPlayers}
                onInspectTeam={(teamId) => onInspectEntity('team', teamId)}
              />
            );
          })()}

          {/* BLOCK 4: RECENT FORM (L10) & REST CONTEXT */}
          <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-orange-400 shrink-0" />
              <h3 className="text-sm font-bold text-white">
                Forma Reciente (L10) y Contexto de Descanso
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[away, home].map((side) => (
                <div
                  key={side.abbr}
                  className="p-3.5 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <TeamLogo abbr={side.abbr} teamId={side.teamId} size="xs" />
                      <span className="text-xs font-bold text-white truncate">
                        {side.name}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-xs text-slate-300 shrink-0">
                      L10: <strong className="text-white">{side.l10Record}</strong> · Racha{' '}
                      <strong
                        className={
                          side.streakCode.startsWith('W')
                            ? 'text-emerald-300'
                            : side.streakCode.startsWith('L')
                            ? 'text-rose-300'
                            : 'text-slate-300'
                        }
                      >
                        {side.streakCode}
                      </strong>
                    </span>
                  </div>

                  {/* Sequence of last 10 results (most recent on right) */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] text-slate-500 mr-1">Últimos 10:</span>
                    {[...side.l10Sequence].reverse().map((res, i) => (
                      <span
                        key={i}
                        className={`w-6 h-6 rounded flex items-center justify-center font-mono text-[11px] font-bold ${
                          res === 'W'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                            : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                        }`}
                      >
                        {res}
                      </span>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#1E293B] font-mono tabular-nums text-xs">
                    <div>
                      <div className="text-[10px] font-sans text-slate-400">NetRtg L10</div>
                      <div
                        className={`font-bold ${
                          side.l10Metrics.netRtg >= 0
                            ? 'text-emerald-300'
                            : 'text-rose-300'
                        }`}
                      >
                        {formatSignedPts(side.l10Metrics.netRtg)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-slate-400">PTS Favor / Contra</div>
                      <div className="font-bold text-slate-100">
                        {side.l10Metrics.ptsFor.toFixed(1)} / {side.l10Metrics.ptsAgainst.toFixed(1)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-slate-400">Descanso</div>
                      <div
                        className={`font-bold ${
                          side.isBackToBack ? 'text-amber-300' : 'text-slate-100'
                        }`}
                      >
                        {side.isBackToBack ? 'Back-to-Back' : side.restLabel}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* BLOCK 5: CONFIRMED INJURIES & ROTATION BENEFICIARIES */}
          <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HeartPulse className="w-4 h-4 text-rose-400 shrink-0" />
                <h3 className="text-sm font-bold text-white">
                  Bajas Confirmadas y Beneficiarios de Tiros / Minutos
                </h3>
              </div>
              {(away.injuryImpactPts > 0 || home.injuryImpactPts > 0) && (
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  Impacto estimado en margen: {away.abbr} −{away.injuryImpactPts.toFixed(1)} pts ·{' '}
                  {home.abbr} −{home.injuryImpactPts.toFixed(1)} pts
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {renderTeamInjuryColumn(away, onInspectEntity)}
              {renderTeamInjuryColumn(home, onInspectEntity)}
            </div>
          </section>

          {/* BLOCK 6: ACTIVE STREAKS AT STAKE + SEASON H2H PRECEDENTS */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Streaks at Stake */}
            <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Flame className="w-4 h-4 text-orange-400 shrink-0" />
                  <span>Rachas Activas en Juego</span>
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {preview.streaksAtStake.length} activas
                </span>
              </div>

              {preview.streaksAtStake.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Ningún jugador ni franquicia de este cruce entra con una racha destacada en curso bajo los umbrales activos.
                </p>
              ) : (
                <ul className="divide-y divide-[#1E293B]/70">
                  {preview.streaksAtStake.map((st) => (
                    <li
                      key={st.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onInspectEntity(st.entityType, st.entityId)}
                            className="font-semibold text-white hover:text-orange-300 transition-colors truncate"
                          >
                            {st.entityName}
                          </button>
                          <span className="font-mono text-[11px] text-slate-400">
                            {st.teamAbbr}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                          {st.label}
                          {st.avgValueDisplay ? ` · media ${st.avgValueDisplay}` : ''}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-orange-300 shrink-0">
                        {st.streakLength} PJ
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Season H2H Precedents */}
            <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>Precedentes H2H (2026–27)</span>
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-300">
                  {preview.h2hSeriesSummary.label}
                </span>
              </div>

              {preview.h2hMeetings.length === 0 ? (
                <p className="text-xs text-slate-400 leading-relaxed">
                  Primer enfrentamiento oficial entre {away.shortName} y {home.shortName} en la temporada 2026–27. Sin precedentes directos previos este curso.
                </p>
              ) : (
                <ul className="divide-y divide-[#1E293B]/70">
                  {preview.h2hMeetings.map((m) => (
                    <li
                      key={m.eventId}
                      className="py-2.5 space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
                        <span className="text-slate-400">{m.date}</span>
                        <span className="font-bold text-white">
                          {m.awayAbbr} {m.awayScore} – {m.homeScore} {m.homeAbbr}
                        </span>
                        <span className="text-emerald-300">
                          Ganó {m.winnerAbbr} (+{m.margin})
                        </span>
                      </div>
                      {m.topPerformer && (
                        <div className="text-[11px] text-slate-400 flex items-center justify-between gap-2">
                          <span>
                            MVP del duelo:{' '}
                            <button
                              type="button"
                              onClick={() =>
                                onInspectEntity('player', m.topPerformer!.playerId)
                              }
                              className="text-slate-200 font-medium hover:text-orange-300 transition-colors"
                            >
                              {m.topPerformer.name}
                            </button>{' '}
                            ({m.topPerformer.teamAbbr})
                          </span>
                          <span className="font-mono tabular-nums text-slate-300">
                            {m.topPerformer.line}
                          </span>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
