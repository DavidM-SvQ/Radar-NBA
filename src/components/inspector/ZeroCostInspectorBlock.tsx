import { useEffect, useState } from 'react';
import { ArrowUpRight, Loader2, Sparkles } from 'lucide-react';
import type {
  ZeroCostMetricId,
  ZeroCostPlayerRow,
  ZeroCostScope,
  ZeroCostTeamRow,
} from '../../types/nba';
import {
  fetchZeroCostAnalyticsClient,
  peekCachedZeroCostAnalytics,
  type IndexedZeroCostAnalytics,
} from '../../utils/zeroCostClient';

interface ZeroCostInspectorBlockProps {
  entityType: 'player' | 'team';
  entityId: string;
  teamAbbr?: string;
  onOpenZeroCostHub?: (scope: ZeroCostScope, metricId: ZeroCostMetricId) => void;
}

interface MetricCell {
  metricId: ZeroCostMetricId;
  label: string;
  primary: string;
  secondary: string;
  tone?: 'positive' | 'negative' | 'accent' | 'warning' | 'sky' | 'neutral';
}

function fmtSigned(v: number | null | undefined, dec = 1, suffix = ''): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return `${v > 0 ? '+' : ''}${v.toFixed(dec)}${suffix}`;
}

function fmtNum(v: number | null | undefined, dec = 1, suffix = ''): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return `${v.toFixed(dec)}${suffix}`;
}

function fmtMoney(v: number | null | undefined, signed = false): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const abs = Math.abs(v).toFixed(1);
  if (!signed) return `$${abs}M`;
  if (v > 0.05) return `+$${abs}M`;
  if (v < -0.05) return `-$${abs}M`;
  return '$0.0M';
}

function toneClass(tone?: MetricCell['tone']): string {
  switch (tone) {
    case 'positive':
      return 'text-emerald-400';
    case 'negative':
      return 'text-rose-400';
    case 'accent':
      return 'text-orange-400';
    case 'warning':
      return 'text-amber-300';
    case 'sky':
      return 'text-sky-400';
    default:
      return 'text-slate-100';
  }
}

function buildPlayerCells(p: ZeroCostPlayerRow): MetricCell[] {
  return [
    {
      metricId: 'smoe',
      label: '01 · SMOE eFG%',
      primary: fmtSigned(p.smoeEfg, 1, '%'),
      secondary: `xEFG% ${fmtNum(p.expectedEfgPct, 1, '%')} · Real ${fmtNum(p.realEfgPct, 1, '%')}`,
      tone:
        p.smoeEfg !== null
          ? p.smoeEfg >= 2
            ? 'positive'
            : p.smoeEfg <= -2
            ? 'negative'
            : 'neutral'
          : 'neutral',
    },
    {
      metricId: 'heliocentrism',
      label: '02 · Heliocentrismo',
      primary:
        p.heliocentrismIndex !== null
          ? `${p.heliocentrismIndex.toFixed(0)} / 100`
          : '—',
      secondary: `Off-Ball ${fmtNum(p.offBallIndex, 0)} · ${p.creatorArchetype || 'Sin perfil'}`,
      tone:
        p.creatorArchetype === 'Heliocéntrico'
          ? 'accent'
          : p.creatorArchetype === 'Conector Off-Ball'
          ? 'sky'
          : 'neutral',
    },
    {
      metricId: 'ghost_assists',
      label: '03 · Asist. Fantasma',
      primary: p.ghostAstPg !== null ? `${p.ghostAstPg.toFixed(2)} /p` : '—',
      secondary: `Creación ${fmtNum(p.totalCreationPtsPg, 1, ' pts')} · Conv. ${fmtNum(p.teammateConvPct, 0, '%')}`,
      tone: p.ghostAstPg !== null && p.ghostAstPg >= 4 ? 'accent' : 'sky',
    },
    {
      metricId: 'motor_fatigue',
      label: '04 · Motor y Fatiga B2B',
      primary:
        p.milesPer36 !== null
          ? `${p.milesPer36.toFixed(2)} mi/36`
          : p.b2bPtsDelta !== null
          ? `${fmtSigned(p.b2bPtsDelta, 1)} PTS B2B`
          : 'Sin muestra B2B',
      secondary:
        p.milesPer36 !== null
          ? p.b2bGames > 0
            ? `Δ PTS B2B ${fmtSigned(p.b2bPtsDelta, 1)} (${p.b2bGames} PJ)`
            : 'Sin muestra B2B aún'
          : p.b2bGames > 0
          ? `B2B ${fmtNum(p.b2bPtsPg, 1)} vs Desc. ${fmtNum(p.restedPtsPg, 1)} (${p.b2bGames} PJ)`
          : 'Sin partidos B2B registrados',
      tone:
        p.b2bPtsDelta !== null
          ? p.b2bPtsDelta >= 1
            ? 'positive'
            : p.b2bPtsDelta <= -1.5
            ? 'negative'
            : 'sky'
          : 'sky',
    },
    {
      metricId: 'defense_boxout',
      label: '05 · Impacto DFG y Hustle',
      primary: fmtSigned(p.dfgImpactScore, 1),
      secondary: `Disrup./36 ${fmtNum(p.hustleDisruption36, 1)} · Reb.BO ${fmtNum(p.boxOutTeamRebsPg, 1)}`,
      tone:
        p.dfgImpactScore !== null
          ? p.dfgImpactScore >= 3
            ? 'positive'
            : p.dfgImpactScore <= -3
            ? 'negative'
            : 'neutral'
          : 'neutral',
    },
    {
      metricId: 'foul_magnet',
      label: '06 · Imán de Faltas /36',
      primary: fmtSigned(p.foulMagnet36, 2),
      secondary: `PFD ${fmtNum(p.pfdPg, 1)} · PF ${fmtNum(p.pfPg, 1)} · Infr. ${fmtNum(p.violationsPer36, 2)}/36`,
      tone:
        p.foulMagnet36 !== null
          ? p.foulMagnet36 >= 1
            ? 'positive'
            : p.foulMagnet36 <= -1
            ? 'negative'
            : 'neutral'
          : 'neutral',
    },
    {
      metricId: 'playoff_riser',
      label: '07 · Playoff Riser',
      primary:
        p.playoffRiserScore !== null
          ? fmtSigned(p.playoffRiserScore, 1)
          : 'Sin muestra PO',
      secondary:
        p.playoffGames > 0
          ? `${p.playoffTier || 'Estable'} · ${p.playoffGames} PJ PO · Δ PTS ${fmtSigned(p.poPtsDelta, 1)}`
          : 'Sin partidos de Playoffs registrados',
      tone:
        p.playoffTier === 'Playoff Riser'
          ? 'positive'
          : p.playoffTier === 'Playoff Dropper'
          ? 'negative'
          : 'neutral',
    },
    {
      metricId: 'contract_surplus',
      label: '08 · Excedente Salarial',
      primary: fmtMoney(p.contractSurplusM, true),
      secondary: `Salario ${fmtMoney(p.salaryM)} · Valor ${fmtMoney(p.estimatedValueM)}`,
      tone:
        p.contractSurplusM !== null
          ? p.contractSurplusM >= 3
            ? 'positive'
            : p.contractSurplusM <= -3
            ? 'negative'
            : 'neutral'
          : 'neutral',
    },
    {
      metricId: 'pace_dependency',
      label: '10 · Pace Push y On/Off',
      primary: fmtSigned(p.pacePush, 2, ' pos'),
      secondary: `On/Off Net ${fmtSigned(p.onOffNetDiff, 1)} · ${Math.round(p.onOffMinOn)} min`,
      tone:
        p.onOffNetDiff !== null
          ? p.onOffNetDiff >= 2.5
            ? 'positive'
            : p.onOffNetDiff <= -2.5
            ? 'negative'
            : 'sky'
          : 'neutral',
    },
  ];
}

function buildTeamCells(t: ZeroCostTeamRow): MetricCell[] {
  return [
    {
      metricId: 'smoe',
      label: '01 · Calidad Tiro y SMOE',
      primary: fmtSigned(t.smoeEfg, 2, '%'),
      secondary: `xEFG% ${fmtNum(t.expectedEfgPct, 1, '%')} · Calidad ${fmtSigned(t.shotQualityDelta, 1, '%')}`,
      tone:
        t.smoeEfg !== null
          ? t.smoeEfg >= 0.8
            ? 'positive'
            : t.smoeEfg <= -0.8
            ? 'negative'
            : 'neutral'
          : 'neutral',
    },
    {
      metricId: 'ghost_assists',
      label: '03 · Creación y Fantasma',
      primary: fmtNum(t.totalCreationPtsPg, 1, ' pts'),
      secondary: `Fantasma ${fmtNum(t.ghostAstPg, 1)}/p · Conv. ${fmtNum(t.teammateConvPct, 1, '%')}`,
      tone: 'sky',
    },
    {
      metricId: 'motor_fatigue',
      label: '04 · Impuesto Fatiga B2B',
      primary: fmtSigned(t.b2bWinPctDelta, 1, '%'),
      secondary:
        t.b2bGames > 0
          ? `B2B ${fmtNum(t.b2bWinPct, 0, '%')} vs Desc. ${fmtNum(t.restedWinPct, 0, '%')} (${t.b2bGames} PJ)`
          : `Millas/p ${fmtNum(t.distMilesPg, 2)}`,
      tone:
        t.b2bWinPctDelta !== null
          ? t.b2bWinPctDelta >= 4
            ? 'positive'
            : t.b2bWinPctDelta <= -6
            ? 'negative'
            : 'neutral'
          : 'neutral',
    },
    {
      metricId: 'defense_boxout',
      label: '05 · Impacto DFG y Box-Out',
      primary: fmtSigned(t.dfgImpactScore, 1),
      secondary: `DFG Diff ${fmtSigned(t.pctPlusMinus, 2, '%')} · Reb.BO ${fmtNum(t.boxOutTeamRebsPg, 1)}`,
      tone:
        t.dfgImpactScore !== null
          ? t.dfgImpactScore >= 4
            ? 'positive'
            : t.dfgImpactScore <= -4
            ? 'negative'
            : 'neutral'
          : 'neutral',
    },
    {
      metricId: 'foul_magnet',
      label: '06 · Imán de Faltas / PJ',
      primary: fmtSigned(t.foulMagnetPg, 2),
      secondary: `PFD ${fmtNum(t.pfdPg, 1)} · PF ${fmtNum(t.pfPg, 1)} · Infr. ${fmtNum(t.violationsPg, 2)}`,
      tone:
        t.foulMagnetPg !== null
          ? t.foulMagnetPg >= 0.8
            ? 'positive'
            : t.foulMagnetPg <= -0.8
            ? 'negative'
            : 'neutral'
          : 'neutral',
    },
    {
      metricId: 'contract_surplus',
      label: '08 · Nómina Lesionada',
      primary: fmtMoney(t.injuredPayrollM),
      secondary: `${t.injuredPayrollPct.toFixed(1)}% nómina · ${t.outOrDoubtfulCount} Out/Doubt`,
      tone:
        t.injuredPayrollM >= 35
          ? 'negative'
          : t.injuredPayrollM >= 15
          ? 'warning'
          : 'positive',
    },
    {
      metricId: 'luck_regression',
      label: '09 · Radar de Suerte',
      primary: fmtSigned(t.luckWinsDelta, 1, ' V'),
      secondary: `Pitag. ${t.pythagoreanWins.toFixed(1)} V · ${t.luckVerdict.split('·')[0].trim()}`,
      tone:
        t.luckWinsDelta >= 2.5
          ? 'warning'
          : t.luckWinsDelta <= -2.5
          ? 'positive'
          : 'neutral',
    },
    {
      metricId: 'pace_dependency',
      label: '10 · Dependencia Pilar #1',
      primary: t.pillarPlayerName || '—',
      secondary: `On/Off ${fmtSigned(t.pillarOnOffNetDiff, 1)} · Índ. ${fmtNum(t.starDependencyIndex, 1)}`,
      tone:
        t.starDependencyIndex !== null && t.starDependencyIndex >= 14
          ? 'warning'
          : 'accent',
    },
  ];
}

export function ZeroCostInspectorBlock({
  entityType,
  entityId,
  teamAbbr,
  onOpenZeroCostHub,
}: ZeroCostInspectorBlockProps) {
  const [data, setData] = useState<IndexedZeroCostAnalytics | null>(() =>
    peekCachedZeroCostAnalytics()
  );
  const [loading, setLoading] = useState<boolean>(() => !peekCachedZeroCostAnalytics());

  useEffect(() => {
    let active = true;
    fetchZeroCostAnalyticsClient(false)
      .then((indexed) => {
        if (!active) return;
        setData(indexed);
      })
      .catch(() => {
        // Silent degradation inside overview drawer
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const playerRow =
    entityType === 'player' && data ? data.playersById[String(entityId)] || null : null;
  const teamRow =
    entityType === 'team' && data
      ? data.teamsById[String(entityId)] ||
        (teamAbbr ? data.teamsByAbbr[teamAbbr.toUpperCase()] : null) ||
        null
      : null;

  if (loading && !data) {
    return (
      <section className="space-y-2">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-400" />
          <span>Cargando Perfil Avanzado (Métricas Pro)...</span>
        </div>
      </section>
    );
  }

  if (entityType === 'player' && !playerRow) return null;
  if (entityType === 'team' && !teamRow) return null;

  const cells =
    entityType === 'player' && playerRow
      ? buildPlayerCells(playerRow)
      : teamRow
      ? buildTeamCells(teamRow)
      : [];

  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-orange-400 shrink-0" />
          <h3 className="text-sm font-semibold text-slate-100 truncate">
            Perfil Avanzado · Métricas Pro (2026–27)
          </h3>
        </div>
        {onOpenZeroCostHub && (
          <button
            type="button"
            onClick={() => onOpenZeroCostHub(entityType, 'smoe')}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-orange-400 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Abrir Central (10)</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          entityType === 'player' ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
        } bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden`}
      >
        {cells.map((cell) => {
          const clickable = Boolean(onOpenZeroCostHub);
          const Tag = clickable ? 'button' : 'div';
          return (
            <Tag
              key={cell.metricId}
              {...(clickable
                ? {
                    type: 'button' as const,
                    onClick: () => onOpenZeroCostHub?.(entityType, cell.metricId),
                  }
                : {})}
              className={`text-left p-3 border-b sm:border-r border-[#1E293B] space-y-1 transition-colors ${
                clickable ? 'hover:bg-[#182338] cursor-pointer group' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-1 text-[11px]">
                <span className="font-mono text-slate-400 truncate">
                  {cell.label}
                </span>
                {clickable && (
                  <ArrowUpRight className="w-3 h-3 text-slate-600 group-hover:text-orange-400 transition-colors shrink-0" />
                )}
              </div>
              <div
                className={`text-sm font-bold font-mono tabular-nums truncate ${toneClass(
                  cell.tone
                )}`}
              >
                {cell.primary}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                {cell.secondary}
              </div>
            </Tag>
          );
        })}
      </div>
    </section>
  );
}
