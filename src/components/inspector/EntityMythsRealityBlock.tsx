import { useMemo } from 'react';
import { ArrowRight, CheckCircle2, HelpCircle, Scale, XCircle } from 'lucide-react';
import type { PlayerSummary, TeamSummary } from '../../types/nba';
import { peekCachedZeroCostAnalytics } from '../../utils/zeroCostClient';
import {
  evaluatePlayerMyths,
  evaluateTeamMyths,
  type MythCheckResult,
} from '../../utils/mythsRealityEngine';

interface EntityMythsRealityBlockProps {
  entityType: 'team' | 'player';
  team?: TeamSummary;
  player?: PlayerSummary;
  allTeams: TeamSummary[];
  allPlayers: PlayerSummary[];
  onOpenMythsHub?: (
    entityType: 'team' | 'player',
    entityId: string,
    teamAbbr?: string
  ) => void;
}

function getVerdictUi(verdict: MythCheckResult['verdict']) {
  if (verdict === 'confirmed') {
    return {
      text: 'text-emerald-400',
      Icon: CheckCircle2,
    };
  }
  if (verdict === 'busted') {
    return {
      text: 'text-rose-400',
      Icon: XCircle,
    };
  }
  return {
    text: 'text-amber-300',
    Icon: HelpCircle,
  };
}

export function EntityMythsRealityBlock({
  entityType,
  team,
  player,
  allTeams,
  allPlayers,
  onOpenMythsHub,
}: EntityMythsRealityBlockProps) {
  const topMyths = useMemo(() => {
    const zc = peekCachedZeroCostAnalytics();
    if (entityType === 'team' && team) {
      return evaluateTeamMyths(team, allTeams, allPlayers, zc).slice(0, 3);
    }
    if (entityType === 'player' && player) {
      return evaluatePlayerMyths(player, allTeams, zc).slice(0, 3);
    }
    return [];
  }, [entityType, team, player, allTeams, allPlayers]);

  if (topMyths.length === 0) return null;

  const targetId = entityType === 'team' ? String(team?.id || '') : String(player?.id || '');
  const targetAbbr =
    entityType === 'team'
      ? String(team?.abbreviation || '')
      : String(player?.teamAbbr || '');

  return (
    <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 sm:p-5 space-y-3.5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Scale className="w-4 h-4 text-orange-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-100">
              Mitos vs Realidad (Verificación Automática)
            </h3>
            <span className="text-[11px] text-slate-400">
              · Top {topMyths.length} hallazgos 26–27
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Contraste determinista de narrativas populares frente a las métricas reales del curso.
          </p>
        </div>

        {onOpenMythsHub && targetId && (
          <button
            type="button"
            onClick={() => onOpenMythsHub(entityType, targetId, targetAbbr)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#0B1120] border border-[#334155] text-slate-200 hover:border-orange-500/60 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Ver expediente completo</span>
            <ArrowRight className="w-3 h-3 text-orange-400" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {topMyths.map((m) => {
          const ui = getVerdictUi(m.verdict);
          const Icon = ui.Icon;
          return (
            <div
              key={m.id}
              className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3 space-y-2 flex flex-col justify-between"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1.5 text-[10px]">
                  <span className="text-slate-400 truncate">{m.categoryLabelEs}</span>
                  <span className={`inline-flex items-center gap-1 font-bold shrink-0 ${ui.text}`}>
                    <Icon className="w-3 h-3" />
                    <span>{m.verdictLabelEs}</span>
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-100 leading-snug">
                  {m.claimQuestionEs}
                </div>
                <p className="text-[11px] text-slate-300 leading-snug">
                  {m.headlineEs}
                </p>
              </div>

              <div className="pt-2 border-t border-[#1E293B]/70 flex items-center justify-between gap-2 font-mono tabular-nums text-[10px]">
                <span className="text-slate-400 truncate">
                  {m.evidenceMetrics[0]?.label}:{' '}
                  <strong className="text-slate-200">{m.evidenceMetrics[0]?.value}</strong>
                </span>
                {m.evidenceMetrics[1] && (
                  <span className="text-slate-500 shrink-0">
                    {m.evidenceMetrics[1].value}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
