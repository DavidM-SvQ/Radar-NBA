import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Calendar } from 'lucide-react';
import type {
  CbaSeasonThresholds,
  TeamCapSheet,
  TeamFutureDraftInventory,
} from '../../types/nba';
import {
  formatSalaryCompact,
  getCbaTierVisualMeta,
} from '../../utils/contractsClient';
import {
  fetchFutureDraftPicksClient,
  peekCachedFutureDraftPicksClient,
} from '../../utils/draftClient';
import { buildFranchiseWarRoomProjection } from '../../utils/multiYearWarRoomEngine';

const FALLBACK_THRESHOLDS: CbaSeasonThresholds = {
  seasonLabel: '2026-27',
  salaryFloor: 148_465_000,
  salaryCap: 164_961_000,
  luxuryTax: 200_428_000,
  firstApron: 209_015_000,
  secondApron: 221_686_000,
  nonTaxpayerMle: 15_044_000,
  roomMle: 9_366_000,
  taxpayerMle: 6_064_000,
  biAnnualException: 5_477_000,
  rookieMinimum: 1_272_870,
  veteranMinimum: 2_296_274,
  twoWaySalary: 636_435,
};

interface TeamMultiYearOutlookBlockProps {
  teamAbbr: string;
  teamSheet: TeamCapSheet | null;
  thresholds?: CbaSeasonThresholds | null;
  onOpenTeamMultiYearCapSheet?: (teamAbbr: string) => void;
}

export function TeamMultiYearOutlookBlock({
  teamAbbr,
  teamSheet,
  thresholds = null,
  onOpenTeamMultiYearCapSheet,
}: TeamMultiYearOutlookBlockProps) {
  const [futureInventory, setFutureInventory] = useState<TeamFutureDraftInventory | null>(() => {
    const cached = peekCachedFutureDraftPicksClient();
    return (
      cached?.teams.find((t) => t.teamAbbr.toUpperCase() === teamAbbr.toUpperCase()) ?? null
    );
  });

  useEffect(() => {
    let active = true;
    const upper = teamAbbr.toUpperCase();
    const cached = peekCachedFutureDraftPicksClient();
    if (cached) {
      setFutureInventory(
        cached.teams.find((t) => t.teamAbbr.toUpperCase() === upper) ?? null
      );
      return;
    }
    fetchFutureDraftPicksClient(false)
      .then((payload) => {
        if (!active) return;
        setFutureInventory(
          payload.teams.find((t) => t.teamAbbr.toUpperCase() === upper) ?? null
        );
      })
      .catch(() => {
        // Degrade silently — salary projection still renders completely
      });
    return () => {
      active = false;
    };
  }, [teamAbbr]);

  const projection = useMemo(() => {
    if (!teamSheet) return null;
    return buildFranchiseWarRoomProjection({
      teamSheet,
      baseThresholds: thresholds || FALLBACK_THRESHOLDS,
      futurePicksInventory: futureInventory,
    });
  }, [teamSheet, thresholds, futureInventory]);

  if (!projection) return null;

  return (
    <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 sm:p-5 space-y-3.5 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-[#1E293B] pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Calendar className="w-4 h-4 text-orange-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-100">
              Horizonte Salarial 2026–2030 y Rondas
            </h3>
            {projection.totalInteractiveOptions > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-amber-300">
                · {projection.totalInteractiveOptions} PO/TO
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            {projection.editorialVerdictEs}
          </p>
        </div>

        {onOpenTeamMultiYearCapSheet && (
          <button
            type="button"
            onClick={() => onOpenTeamMultiYearCapSheet(teamAbbr)}
            className="h-8 px-3 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            <span>Abrir proyección interactiva 2026–2030</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        )}
      </div>

      {/* Compact 4-Season Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {projection.seasons.map((s) => {
          const tierMeta = getCbaTierVisualMeta(s.cbaTier);
          return (
            <div
              key={s.season}
              className="bg-[#0B1120] border border-[#1E293B] rounded-md p-2.5 space-y-1 font-mono tabular-nums"
            >
              <div className="flex items-center justify-between gap-1 text-[11px]">
                <span className="font-bold text-slate-200">{s.season}</span>
                <span className={`font-sans text-[10px] font-semibold truncate ${tierMeta.textClass}`}>
                  {tierMeta.shortLabel}
                </span>
              </div>
              <div className="text-sm font-bold text-white">
                {formatSalaryCompact(s.activePayroll)}
              </div>
              <div className="text-[10px] text-slate-400 flex items-center justify-between gap-1">
                <span>
                  {s.capSpace > 0 ? (
                    <span className="text-emerald-400 font-semibold">
                      Cap +{formatSalaryCompact(s.capSpace)}
                    </span>
                  ) : (
                    <span>
                      2ºA {s.distanceToSecondApron >= 0 ? '+' : '−'}
                      {formatSalaryCompact(Math.abs(s.distanceToSecondApron))}
                    </span>
                  )}
                </span>
                <span>{s.expiringPlayers.length} exp.</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Compact Draft Capital 2027–2033 Summary Row */}
      {projection.draftCapital.hasData && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-[#0B1120] border border-[#1E293B] rounded-md px-3 py-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-300">
            <span className="font-semibold text-slate-200">Draft 2027–2033:</span>
            <span className="font-mono tabular-nums text-sky-300 font-semibold">
              {projection.draftCapital.firstRoundTotal}×1ª ({projection.draftCapital.ownFirstRoundCount} prop. · {projection.draftCapital.externalFirstRoundCount} ext.)
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-mono tabular-nums">
              {projection.draftCapital.secondRoundTotal}×2ª
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-mono tabular-nums text-emerald-300">
              {projection.draftCapital.tradableFirstsEst} 1ªs traspasables
            </span>
          </div>

          {projection.draftCapital.stepienWarningYears.length > 0 && (
            <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              Sin 1ª en {projection.draftCapital.stepienWarningYears.join(', ')} (Stepien)
            </span>
          )}
        </div>
      )}
    </section>
  );
}
