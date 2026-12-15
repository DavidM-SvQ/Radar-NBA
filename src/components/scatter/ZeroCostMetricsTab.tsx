import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Info,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
} from 'lucide-react';
import type {
  ZeroCostMetricId,
  ZeroCostPlayerRow,
  ZeroCostScope,
  ZeroCostTeamRow,
} from '../../types/nba';
import type { IndexedZeroCostAnalytics } from '../../utils/zeroCostClient';
import {
  ZERO_COST_METRIC_CATALOG,
  ZERO_COST_METRIC_MAP,
} from '../../utils/zeroCostMetricsEngine';
import {
  buildTableSnapshotBlob,
  type SnapshotCellTone,
  type TableSnapshotColumn,
  type TableSnapshotRow,
} from '../../utils/exportImageCard';
import { ExportImageButton } from '../ExportImageButton';
import { TeamLogo } from '../NbaVisuals';

interface ZeroCostMetricsTabProps {
  data: IndexedZeroCostAnalytics | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  watchlistIds: Set<string>;
  onToggleWatchlist: (key: string) => void;
  onInspectEntity: (type: 'player' | 'team', id: string) => void;
  onOpenInScatter: (
    scope: 'teams' | 'players',
    xId: string,
    yId: string,
    sizeId?: string
  ) => void;
  initialScope?: ZeroCostScope;
  initialMetricId?: ZeroCostMetricId;
}

interface ColumnDef<TRow> {
  key: string;
  label: string;
  align?: 'left' | 'right';
  widthWeight?: number;
  sortValue: (row: TRow) => number | string | null;
  format: (row: TRow) => string;
  subtext?: (row: TRow) => string | undefined;
  tone?: (row: TRow) => SnapshotCellTone;
  emphasize?: boolean;
}

function fmtNum(v: number | null | undefined, dec = 1, suffix = ''): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return `${v.toFixed(dec)}${suffix}`;
}

function fmtSigned(v: number | null | undefined, dec = 1, suffix = ''): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(dec)}${suffix}`;
}

function fmtMoney(v: number | null | undefined, signed = false): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const abs = Math.abs(v).toFixed(1);
  if (signed) {
    if (v > 0.05) return `+$${abs}M`;
    if (v < -0.05) return `-$${abs}M`;
    return `$0.0M`;
  }
  return `$${abs}M`;
}

function deltaTone(
  v: number | null | undefined,
  posThreshold = 0.05,
  negThreshold = -0.05,
  invert = false
): SnapshotCellTone {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'muted';
  const effective = invert ? -v : v;
  if (effective >= posThreshold) return 'positive';
  if (effective <= negThreshold) return 'negative';
  return 'neutral';
}

function toneTextClass(tone: SnapshotCellTone | undefined, emphasize?: boolean): string {
  const weight = emphasize ? 'font-semibold' : 'font-normal';
  switch (tone) {
    case 'positive':
      return `${weight} text-emerald-400`;
    case 'negative':
      return `${weight} text-rose-400`;
    case 'accent':
      return `${weight} text-orange-400`;
    case 'warning':
      return `${weight} text-amber-300`;
    case 'sky':
      return `${weight} text-sky-400`;
    case 'muted':
      return `${weight} text-slate-500`;
    default:
      return emphasize ? 'font-semibold text-slate-100' : 'text-slate-200';
  }
}

interface OpticalCoverageFlags {
  hasPlayerSpeedDistance: boolean;
  hasTeamSpeedDistance: boolean;
  hasPlayerPossessions: boolean;
  hasPlayerCatchShoot: boolean;
  hasTeamDefRating: boolean;
  hasTeamOppFg3Pct: boolean;
}

function getPlayerColumns(
  metricId: ZeroCostMetricId,
  flags: OpticalCoverageFlags
): ColumnDef<ZeroCostPlayerRow>[] {
  switch (metricId) {
    case 'smoe':
      return [
        { key: 'gp', label: 'PJ', align: 'right', widthWeight: 0.6, sortValue: (r) => r.gp, format: (r) => String(r.gp), tone: () => 'muted' },
        { key: 'realFgPct', label: 'TC%', align: 'right', widthWeight: 0.85, sortValue: (r) => r.realFgPct, format: (r) => fmtNum(r.realFgPct, 1, '%') },
        { key: 'expectedFgPct', label: 'xFG%', align: 'right', widthWeight: 0.85, sortValue: (r) => r.expectedFgPct, format: (r) => fmtNum(r.expectedFgPct, 1, '%'), tone: () => 'muted' },
        { key: 'realEfgPct', label: 'eFG%', align: 'right', widthWeight: 0.85, sortValue: (r) => r.realEfgPct, format: (r) => fmtNum(r.realEfgPct, 1, '%') },
        { key: 'expectedEfgPct', label: 'xEFG%', align: 'right', widthWeight: 0.85, sortValue: (r) => r.expectedEfgPct, format: (r) => fmtNum(r.expectedEfgPct, 1, '%'), tone: () => 'sky' },
        { key: 'smoeEfg', label: 'SMOE eFG', align: 'right', widthWeight: 1.0, emphasize: true, sortValue: (r) => r.smoeEfg, format: (r) => fmtSigned(r.smoeEfg, 1, '%'), tone: (r) => deltaTone(r.smoeEfg, 2, -2) },
        { key: 'shotQualityDelta', label: 'Calidad', align: 'right', widthWeight: 0.9, sortValue: (r) => r.shotQualityDelta, format: (r) => fmtSigned(r.shotQualityDelta, 1, '%'), tone: (r) => deltaTone(r.shotQualityDelta, 1.5, -1.5) },
        { key: 'shotFgaTotal', label: 'FGA', align: 'right', widthWeight: 0.75, sortValue: (r) => r.shotFgaTotal, format: (r) => String(r.shotFgaTotal), tone: () => 'muted' },
      ];
    case 'heliocentrism': {
      const cols: ColumnDef<ZeroCostPlayerRow>[] = [
        { key: 'mpg', label: 'MPP', align: 'right', widthWeight: 0.7, sortValue: (r) => r.mpg, format: (r) => fmtNum(r.mpg, 1), tone: () => 'muted' },
        { key: 'usgPct', label: 'USG%', align: 'right', widthWeight: 0.8, sortValue: (r) => r.usgPct, format: (r) => fmtNum(r.usgPct, 1, '%') },
      ];
      if (flags.hasPlayerPossessions) {
        cols.push(
          { key: 'timeOfPossPg', label: 'Poses./p', align: 'right', widthWeight: 0.85, sortValue: (r) => r.timeOfPossPg, format: (r) => fmtNum(r.timeOfPossPg, 1, 'm') },
          { key: 'avgDribPerTouch', label: 'Botes/Toq', align: 'right', widthWeight: 0.9, sortValue: (r) => r.avgDribPerTouch, format: (r) => fmtNum(r.avgDribPerTouch, 2) }
        );
      }
      cols.push(
        { key: 'pctUastFgm', label: '% Sin As.', align: 'right', widthWeight: 0.9, sortValue: (r) => r.pctUastFgm, format: (r) => fmtNum(r.pctUastFgm, 1, '%') },
        { key: 'pctAstFgm', label: '% Asist.', align: 'right', widthWeight: 0.85, sortValue: (r) => r.pctAstFgm, format: (r) => fmtNum(r.pctAstFgm, 1, '%'), tone: () => 'muted' }
      );
      if (flags.hasPlayerCatchShoot) {
        cols.push({
          key: 'catchShootEfgPct',
          label: 'C&S eFG%',
          align: 'right',
          widthWeight: 0.9,
          sortValue: (r) => r.catchShootEfgPct,
          format: (r) => fmtNum(r.catchShootEfgPct, 1, '%'),
          tone: (r) => deltaTone((r.catchShootEfgPct ?? 54) - 54, 4, -4),
        });
      }
      cols.push(
        { key: 'heliocentrismIndex', label: 'Helio.', align: 'right', widthWeight: 0.9, emphasize: true, sortValue: (r) => r.heliocentrismIndex, format: (r) => fmtNum(r.heliocentrismIndex, 1), tone: () => 'accent' },
        { key: 'offBallIndex', label: 'Off-Ball', align: 'right', widthWeight: 0.9, emphasize: true, sortValue: (r) => r.offBallIndex, format: (r) => fmtNum(r.offBallIndex, 1), tone: () => 'sky' },
        { key: 'creatorArchetype', label: 'Perfil', align: 'left', widthWeight: 1.25, sortValue: (r) => r.creatorArchetype, format: (r) => r.creatorArchetype || '—', tone: (r) => (r.creatorArchetype === 'Heliocéntrico' ? 'accent' : r.creatorArchetype === 'Conector Off-Ball' ? 'sky' : 'neutral') }
      );
      return cols;
    }
    case 'ghost_assists':
      return [
        { key: 'astPg', label: 'AST', align: 'right', widthWeight: 0.75, sortValue: (r) => r.astPg, format: (r) => fmtNum(r.astPg, 1) },
        { key: 'potentialAstPg', label: 'Pot. AST', align: 'right', widthWeight: 0.85, sortValue: (r) => r.potentialAstPg, format: (r) => fmtNum(r.potentialAstPg, 1), tone: () => 'sky' },
        { key: 'ghostAstPg', label: 'Fantasma', align: 'right', widthWeight: 0.95, emphasize: true, sortValue: (r) => r.ghostAstPg, format: (r) => fmtNum(r.ghostAstPg, 2), tone: () => 'accent' },
        { key: 'teammateConvPct', label: '% Conv.', align: 'right', widthWeight: 0.9, sortValue: (r) => r.teammateConvPct, format: (r) => fmtNum(r.teammateConvPct, 1, '%'), tone: (r) => deltaTone(r.teammateConvDelta, 2.5, -2.5) },
        { key: 'secondaryAstPg', label: 'AST Sec.', align: 'right', widthWeight: 0.85, sortValue: (r) => r.secondaryAstPg, format: (r) => fmtNum(r.secondaryAstPg, 2) },
        { key: 'screenAstPtsPg', label: 'Pts Bloq.', align: 'right', widthWeight: 0.85, sortValue: (r) => r.screenAstPtsPg, format: (r) => fmtNum(r.screenAstPtsPg, 1) },
        { key: 'totalCreationPtsPg', label: 'Creación', align: 'right', widthWeight: 1.0, emphasize: true, sortValue: (r) => r.totalCreationPtsPg, format: (r) => fmtNum(r.totalCreationPtsPg, 1, ' pts'), tone: () => 'positive' },
      ];
    case 'motor_fatigue': {
      const cols: ColumnDef<ZeroCostPlayerRow>[] = flags.hasPlayerSpeedDistance
        ? [
            { key: 'mpg', label: 'MPP', align: 'right', widthWeight: 0.7, sortValue: (r) => r.mpg, format: (r) => fmtNum(r.mpg, 1), tone: () => 'muted' },
            { key: 'milesPer36', label: 'Millas/36', align: 'right', widthWeight: 0.95, emphasize: true, sortValue: (r) => r.milesPer36, format: (r) => fmtNum(r.milesPer36, 2), tone: () => 'sky' },
            { key: 'avgSpeed', label: 'Vel. mph', align: 'right', widthWeight: 0.85, sortValue: (r) => r.avgSpeed, format: (r) => fmtNum(r.avgSpeed, 2) },
          ]
        : [
            { key: 'gp', label: 'PJ', align: 'right', widthWeight: 0.6, sortValue: (r) => r.gp, format: (r) => String(r.gp), tone: () => 'muted' },
            { key: 'mpg', label: 'MPP', align: 'right', widthWeight: 0.7, sortValue: (r) => r.mpg, format: (r) => fmtNum(r.mpg, 1), tone: () => 'muted' },
            { key: 'restedGames', label: 'PJ Desc.', align: 'right', widthWeight: 0.75, sortValue: (r) => r.restedGames, format: (r) => String(r.restedGames), tone: () => 'muted' },
          ];
      cols.push(
        { key: 'b2bGames', label: 'PJ B2B', align: 'right', widthWeight: 0.7, sortValue: (r) => r.b2bGames, format: (r) => String(r.b2bGames), tone: () => 'sky' },
        { key: 'b2bPtsPg', label: 'PTS B2B', align: 'right', widthWeight: 0.85, sortValue: (r) => r.b2bPtsPg, format: (r) => fmtNum(r.b2bPtsPg, 1) },
        { key: 'restedPtsPg', label: 'PTS Desc.', align: 'right', widthWeight: 0.85, sortValue: (r) => r.restedPtsPg, format: (r) => fmtNum(r.restedPtsPg, 1), tone: () => 'muted' },
        { key: 'b2bPtsDelta', label: 'Δ PTS B2B', align: 'right', widthWeight: 0.95, emphasize: true, sortValue: (r) => r.b2bPtsDelta, format: (r) => fmtSigned(r.b2bPtsDelta, 1), tone: (r) => deltaTone(r.b2bPtsDelta, 1.0, -1.0) },
        { key: 'b2bTsDelta', label: 'Δ TS% B2B', align: 'right', widthWeight: 0.95, sortValue: (r) => r.b2bTsDelta, format: (r) => fmtSigned(r.b2bTsDelta, 1, '%'), tone: (r) => deltaTone(r.b2bTsDelta, 1.5, -1.5) }
      );
      return cols;
    }
    case 'defense_boxout':
      return [
        { key: 'mpg', label: 'MPP', align: 'right', widthWeight: 0.7, sortValue: (r) => r.mpg, format: (r) => fmtNum(r.mpg, 1), tone: () => 'muted' },
        { key: 'dFgaPg', label: 'dFGA/p', align: 'right', widthWeight: 0.8, sortValue: (r) => r.dFgaPg, format: (r) => fmtNum(r.dFgaPg, 1) },
        { key: 'pctPlusMinus', label: 'DFG% Diff', align: 'right', widthWeight: 0.9, sortValue: (r) => r.pctPlusMinus, format: (r) => fmtSigned(r.pctPlusMinus, 1, '%'), tone: (r) => deltaTone(r.pctPlusMinus, 1.5, -1.5, true) },
        { key: 'dfgImpactScore', label: 'Impacto DFG', align: 'right', widthWeight: 1.0, emphasize: true, sortValue: (r) => r.dfgImpactScore, format: (r) => fmtSigned(r.dfgImpactScore, 1), tone: (r) => deltaTone(r.dfgImpactScore, 3, -3) },
        { key: 'deflectionsPg', label: 'Desvíos', align: 'right', widthWeight: 0.8, sortValue: (r) => r.deflectionsPg, format: (r) => fmtNum(r.deflectionsPg, 1) },
        { key: 'hustleDisruption36', label: 'Disrup./36', align: 'right', widthWeight: 0.95, emphasize: true, sortValue: (r) => r.hustleDisruption36, format: (r) => fmtNum(r.hustleDisruption36, 1), tone: () => 'sky' },
        { key: 'boxOutsPg', label: 'Box-Outs', align: 'right', widthWeight: 0.85, sortValue: (r) => r.boxOutsPg, format: (r) => fmtNum(r.boxOutsPg, 1) },
        { key: 'boxOutTeamRebsPg', label: 'Reb. Eq. BO', align: 'right', widthWeight: 0.95, sortValue: (r) => r.boxOutTeamRebsPg, format: (r) => fmtNum(r.boxOutTeamRebsPg, 1), tone: () => 'positive' },
      ];
    case 'foul_magnet':
      return [
        { key: 'mpg', label: 'MPP', align: 'right', widthWeight: 0.7, sortValue: (r) => r.mpg, format: (r) => fmtNum(r.mpg, 1), tone: () => 'muted' },
        { key: 'pfdPg', label: 'F. Rec./p', align: 'right', widthWeight: 0.9, sortValue: (r) => r.pfdPg, format: (r) => fmtNum(r.pfdPg, 2), tone: () => 'positive' },
        { key: 'pfPg', label: 'F. Com./p', align: 'right', widthWeight: 0.9, sortValue: (r) => r.pfPg, format: (r) => fmtNum(r.pfPg, 2), tone: () => 'muted' },
        { key: 'foulMagnet36', label: 'Imán/36', align: 'right', widthWeight: 1.0, emphasize: true, sortValue: (r) => r.foulMagnet36, format: (r) => fmtSigned(r.foulMagnet36, 2), tone: (r) => deltaTone(r.foulMagnet36, 1.0, -1.0) },
        { key: 'violationsPer36', label: 'Infrac./36', align: 'right', widthWeight: 0.95, sortValue: (r) => r.violationsPer36, format: (r) => fmtNum(r.violationsPer36, 2), tone: (r) => deltaTone((r.violationsPer36 ?? 1) - 1.2, 0.5, -0.4, true) },
        { key: 'avoidableViolationsTotal', label: 'Evit. Tot.', align: 'right', widthWeight: 0.85, sortValue: (r) => r.avoidableViolationsTotal, format: (r) => r.avoidableViolationsTotal !== null ? String(r.avoidableViolationsTotal) : '—', tone: () => 'muted' },
      ];
    case 'playoff_riser':
      return [
        { key: 'playoffGames', label: 'PJ PO', align: 'right', widthWeight: 0.7, sortValue: (r) => r.playoffGames, format: (r) => String(r.playoffGames), tone: () => 'sky' },
        { key: 'regularGamesCareer', label: 'PJ RS', align: 'right', widthWeight: 0.75, sortValue: (r) => r.regularGamesCareer, format: (r) => String(r.regularGamesCareer), tone: () => 'muted' },
        { key: 'poPtsDelta', label: 'Δ PTS', align: 'right', widthWeight: 0.85, sortValue: (r) => r.poPtsDelta, format: (r) => fmtSigned(r.poPtsDelta, 1), tone: (r) => deltaTone(r.poPtsDelta, 1.0, -1.0) },
        { key: 'poTsDelta', label: 'Δ TS%', align: 'right', widthWeight: 0.85, sortValue: (r) => r.poTsDelta, format: (r) => fmtSigned(r.poTsDelta, 1, '%'), tone: (r) => deltaTone(r.poTsDelta, 1.0, -1.0) },
        { key: 'poAstTovDelta', label: 'Δ AST/TO', align: 'right', widthWeight: 0.9, sortValue: (r) => r.poAstTovDelta, format: (r) => fmtSigned(r.poAstTovDelta, 2), tone: (r) => deltaTone(r.poAstTovDelta, 0.15, -0.15) },
        { key: 'poRebDelta', label: 'Δ REB', align: 'right', widthWeight: 0.8, sortValue: (r) => r.poRebDelta, format: (r) => fmtSigned(r.poRebDelta, 1), tone: (r) => deltaTone(r.poRebDelta, 0.5, -0.5) },
        { key: 'playoffRiserScore', label: 'PO Delta', align: 'right', widthWeight: 0.95, emphasize: true, sortValue: (r) => r.playoffRiserScore, format: (r) => fmtSigned(r.playoffRiserScore, 1), tone: (r) => deltaTone(r.playoffRiserScore, 1.5, -1.5) },
        { key: 'playoffTier', label: 'Veredicto', align: 'left', widthWeight: 1.15, sortValue: (r) => r.playoffTier, format: (r) => r.playoffTier || '—', tone: (r) => (r.playoffTier === 'Playoff Riser' ? 'positive' : r.playoffTier === 'Playoff Dropper' ? 'negative' : 'muted') },
      ];
    case 'contract_surplus':
      return [
        { key: 'gp', label: 'PJ', align: 'right', widthWeight: 0.6, sortValue: (r) => r.gp, format: (r) => String(r.gp), tone: () => 'muted' },
        { key: 'gmScPg', label: 'GmSc', align: 'right', widthWeight: 0.75, sortValue: (r) => r.gmScPg, format: (r) => fmtNum(r.gmScPg, 1) },
        { key: 'salaryM', label: 'Salario', align: 'right', widthWeight: 0.9, sortValue: (r) => r.salaryM, format: (r) => fmtMoney(r.salaryM) },
        { key: 'estimatedValueM', label: 'Valor Est.', align: 'right', widthWeight: 0.95, sortValue: (r) => r.estimatedValueM, format: (r) => fmtMoney(r.estimatedValueM), tone: () => 'sky' },
        { key: 'contractSurplusM', label: 'Excedente', align: 'right', widthWeight: 1.05, emphasize: true, sortValue: (r) => r.contractSurplusM, format: (r) => fmtMoney(r.contractSurplusM, true), tone: (r) => deltaTone(r.contractSurplusM, 3, -3) },
        { key: 'costPer100GmScM', label: '$/100 GmSc', align: 'right', widthWeight: 0.95, sortValue: (r) => r.costPer100GmScM, format: (r) => fmtMoney(r.costPer100GmScM), tone: () => 'muted' },
        { key: 'tier', label: 'Escala', align: 'left', widthWeight: 0.9, sortValue: (r) => (r.isTwoWay ? 'Two-Way' : r.isRookieScale ? 'Rookie' : 'Estándar'), format: (r) => (r.isTwoWay ? 'Two-Way' : r.isRookieScale ? 'Rookie' : 'Estándar'), tone: (r) => (r.isRookieScale || r.isTwoWay ? 'warning' : 'muted') },
      ];
    case 'pace_dependency':
      return [
        { key: 'onOffMinOn', label: 'Min On', align: 'right', widthWeight: 0.8, sortValue: (r) => r.onOffMinOn, format: (r) => String(Math.round(r.onOffMinOn)), tone: () => 'muted' },
        { key: 'paceOn', label: 'Pace On', align: 'right', widthWeight: 0.85, sortValue: (r) => r.paceOn, format: (r) => fmtNum(r.paceOn, 1) },
        { key: 'paceOff', label: 'Pace Off', align: 'right', widthWeight: 0.85, sortValue: (r) => r.paceOff, format: (r) => fmtNum(r.paceOff, 1), tone: () => 'muted' },
        { key: 'pacePush', label: 'Pace Push', align: 'right', widthWeight: 1.0, emphasize: true, sortValue: (r) => r.pacePush, format: (r) => fmtSigned(r.pacePush, 2), tone: (r) => deltaTone(r.pacePush, 1.0, -1.0) },
        { key: 'onOffNetDiff', label: 'On/Off Net', align: 'right', widthWeight: 1.0, emphasize: true, sortValue: (r) => r.onOffNetDiff, format: (r) => fmtSigned(r.onOffNetDiff, 1), tone: (r) => deltaTone(r.onOffNetDiff, 2.0, -2.0) },
        { key: 'ptsPg', label: 'PTS', align: 'right', widthWeight: 0.75, sortValue: (r) => r.ptsPg, format: (r) => fmtNum(r.ptsPg, 1), tone: () => 'muted' },
      ];
    default:
      return [];
  }
}

function getTeamColumns(
  metricId: ZeroCostMetricId,
  flags: OpticalCoverageFlags
): ColumnDef<ZeroCostTeamRow>[] {
  switch (metricId) {
    case 'smoe':
      return [
        { key: 'winPct', label: 'Bal.', align: 'right', widthWeight: 0.75, sortValue: (r) => r.winPct, format: (r) => `${r.wins}-${r.losses}`, tone: () => 'muted' },
        { key: 'realFgPct', label: 'TC%', align: 'right', widthWeight: 0.85, sortValue: (r) => r.realFgPct, format: (r) => fmtNum(r.realFgPct, 1, '%') },
        { key: 'expectedFgPct', label: 'xFG%', align: 'right', widthWeight: 0.85, sortValue: (r) => r.expectedFgPct, format: (r) => fmtNum(r.expectedFgPct, 1, '%'), tone: () => 'muted' },
        { key: 'realEfgPct', label: 'eFG%', align: 'right', widthWeight: 0.85, sortValue: (r) => r.realEfgPct, format: (r) => fmtNum(r.realEfgPct, 1, '%') },
        { key: 'expectedEfgPct', label: 'xEFG%', align: 'right', widthWeight: 0.85, sortValue: (r) => r.expectedEfgPct, format: (r) => fmtNum(r.expectedEfgPct, 1, '%'), tone: () => 'sky' },
        { key: 'smoeEfg', label: 'SMOE eFG', align: 'right', widthWeight: 1.0, emphasize: true, sortValue: (r) => r.smoeEfg, format: (r) => fmtSigned(r.smoeEfg, 2, '%'), tone: (r) => deltaTone(r.smoeEfg, 0.8, -0.8) },
        { key: 'shotQualityDelta', label: 'Calidad', align: 'right', widthWeight: 0.9, sortValue: (r) => r.shotQualityDelta, format: (r) => fmtSigned(r.shotQualityDelta, 2, '%'), tone: (r) => deltaTone(r.shotQualityDelta, 0.6, -0.6) },
        { key: 'netRtg', label: 'NetRtg', align: 'right', widthWeight: 0.85, sortValue: (r) => r.netRtg, format: (r) => fmtSigned(r.netRtg, 1), tone: (r) => deltaTone(r.netRtg, 2, -2) },
      ];
    case 'ghost_assists':
      return [
        { key: 'astPg', label: 'AST', align: 'right', widthWeight: 0.8, sortValue: (r) => r.astPg, format: (r) => fmtNum(r.astPg, 1) },
        { key: 'potentialAstPg', label: 'Pot. AST', align: 'right', widthWeight: 0.85, sortValue: (r) => r.potentialAstPg, format: (r) => fmtNum(r.potentialAstPg, 1), tone: () => 'sky' },
        { key: 'ghostAstPg', label: 'Fantasma', align: 'right', widthWeight: 0.95, emphasize: true, sortValue: (r) => r.ghostAstPg, format: (r) => fmtNum(r.ghostAstPg, 1), tone: () => 'accent' },
        { key: 'teammateConvPct', label: '% Conv.', align: 'right', widthWeight: 0.9, sortValue: (r) => r.teammateConvPct, format: (r) => fmtNum(r.teammateConvPct, 1, '%') },
        { key: 'secondaryAstPg', label: 'AST Sec.', align: 'right', widthWeight: 0.85, sortValue: (r) => r.secondaryAstPg, format: (r) => fmtNum(r.secondaryAstPg, 1) },
        { key: 'screenAstPtsPg', label: 'Pts Bloq.', align: 'right', widthWeight: 0.9, sortValue: (r) => r.screenAstPtsPg, format: (r) => fmtNum(r.screenAstPtsPg, 1) },
        { key: 'totalCreationPtsPg', label: 'Creación', align: 'right', widthWeight: 1.0, emphasize: true, sortValue: (r) => r.totalCreationPtsPg, format: (r) => fmtNum(r.totalCreationPtsPg, 1, ' pts'), tone: () => 'positive' },
      ];
    case 'motor_fatigue': {
      const cols: ColumnDef<ZeroCostTeamRow>[] = [
        { key: 'winPct', label: 'Bal.', align: 'right', widthWeight: 0.75, sortValue: (r) => r.winPct, format: (r) => `${r.wins}-${r.losses}`, tone: () => 'muted' },
      ];
      if (flags.hasTeamSpeedDistance) {
        cols.push(
          { key: 'distMilesPg', label: 'Millas/p', align: 'right', widthWeight: 0.9, sortValue: (r) => r.distMilesPg, format: (r) => fmtNum(r.distMilesPg, 2), tone: () => 'sky' },
          { key: 'avgSpeed', label: 'Vel. mph', align: 'right', widthWeight: 0.85, sortValue: (r) => r.avgSpeed, format: (r) => fmtNum(r.avgSpeed, 2) }
        );
      } else {
        cols.push(
          { key: 'netRtg', label: 'NetRtg', align: 'right', widthWeight: 0.8, sortValue: (r) => r.netRtg, format: (r) => fmtSigned(r.netRtg, 1), tone: (r) => deltaTone(r.netRtg, 2, -2) },
          { key: 'restedGames', label: 'PJ Desc.', align: 'right', widthWeight: 0.75, sortValue: (r) => r.restedGames, format: (r) => String(r.restedGames), tone: () => 'muted' }
        );
      }
      cols.push(
        { key: 'b2bGames', label: 'PJ B2B', align: 'right', widthWeight: 0.7, sortValue: (r) => r.b2bGames, format: (r) => String(r.b2bGames), tone: () => 'sky' },
        { key: 'b2bWinPct', label: '%V B2B', align: 'right', widthWeight: 0.85, sortValue: (r) => r.b2bWinPct, format: (r) => fmtNum(r.b2bWinPct, 1, '%') },
        { key: 'restedWinPct', label: '%V Desc.', align: 'right', widthWeight: 0.85, sortValue: (r) => r.restedWinPct, format: (r) => fmtNum(r.restedWinPct, 1, '%'), tone: () => 'muted' },
        { key: 'b2bWinPctDelta', label: 'Δ %V B2B', align: 'right', widthWeight: 0.95, emphasize: true, sortValue: (r) => r.b2bWinPctDelta, format: (r) => fmtSigned(r.b2bWinPctDelta, 1, '%'), tone: (r) => deltaTone(r.b2bWinPctDelta, 4, -4) },
        { key: 'b2bNetDelta', label: 'Δ Net B2B', align: 'right', widthWeight: 0.95, sortValue: (r) => r.b2bNetDelta, format: (r) => fmtSigned(r.b2bNetDelta, 1), tone: (r) => deltaTone(r.b2bNetDelta, 2, -2) }
      );
      return cols;
    }
    case 'defense_boxout':
      return [
        flags.hasTeamDefRating
          ? { key: 'defRating', label: 'DefRtg', align: 'right', widthWeight: 0.85, sortValue: (r) => r.defRating, format: (r) => fmtNum(r.defRating, 1), tone: () => 'muted' }
          : { key: 'avgPointsAgainst', label: 'PA/p', align: 'right', widthWeight: 0.85, sortValue: (r) => r.avgPointsAgainst, format: (r) => fmtNum(r.avgPointsAgainst, 1), tone: () => 'muted' },
        { key: 'pctPlusMinus', label: 'DFG% Diff', align: 'right', widthWeight: 0.9, sortValue: (r) => r.pctPlusMinus, format: (r) => fmtSigned(r.pctPlusMinus, 2, '%'), tone: (r) => deltaTone(r.pctPlusMinus, 0.6, -0.6, true) },
        { key: 'dfgImpactScore', label: 'Impacto DFG', align: 'right', widthWeight: 1.0, emphasize: true, sortValue: (r) => r.dfgImpactScore, format: (r) => fmtSigned(r.dfgImpactScore, 1), tone: (r) => deltaTone(r.dfgImpactScore, 4, -4) },
        { key: 'deflectionsPg', label: 'Desvíos', align: 'right', widthWeight: 0.8, sortValue: (r) => r.deflectionsPg, format: (r) => fmtNum(r.deflectionsPg, 1) },
        { key: 'hustleDisruptionPg', label: 'Disrup./p', align: 'right', widthWeight: 0.9, sortValue: (r) => r.hustleDisruptionPg, format: (r) => fmtNum(r.hustleDisruptionPg, 1), tone: () => 'sky' },
        { key: 'boxOutsPg', label: 'Box-Outs', align: 'right', widthWeight: 0.85, sortValue: (r) => r.boxOutsPg, format: (r) => fmtNum(r.boxOutsPg, 1) },
        { key: 'boxOutTeamRebsPg', label: 'Reb. Eq. BO', align: 'right', widthWeight: 0.95, emphasize: true, sortValue: (r) => r.boxOutTeamRebsPg, format: (r) => fmtNum(r.boxOutTeamRebsPg, 1), tone: () => 'positive' },
        { key: 'boxOutTeamRebPct', label: '% BO→Reb', align: 'right', widthWeight: 0.9, sortValue: (r) => r.boxOutTeamRebPct, format: (r) => fmtNum(r.boxOutTeamRebPct, 1, '%'), tone: () => 'muted' },
      ];
    case 'foul_magnet':
      return [
        { key: 'winPct', label: 'Bal.', align: 'right', widthWeight: 0.75, sortValue: (r) => r.winPct, format: (r) => `${r.wins}-${r.losses}`, tone: () => 'muted' },
        { key: 'pfdPg', label: 'F. Rec./p', align: 'right', widthWeight: 0.9, sortValue: (r) => r.pfdPg, format: (r) => fmtNum(r.pfdPg, 1), tone: () => 'positive' },
        { key: 'pfPg', label: 'F. Com./p', align: 'right', widthWeight: 0.9, sortValue: (r) => r.pfPg, format: (r) => fmtNum(r.pfPg, 1), tone: () => 'muted' },
        { key: 'foulMagnetPg', label: 'Imán/p', align: 'right', widthWeight: 1.0, emphasize: true, sortValue: (r) => r.foulMagnetPg, format: (r) => fmtSigned(r.foulMagnetPg, 2), tone: (r) => deltaTone(r.foulMagnetPg, 0.8, -0.8) },
        { key: 'violationsPg', label: 'Infrac./p', align: 'right', widthWeight: 0.95, sortValue: (r) => r.violationsPg, format: (r) => fmtNum(r.violationsPg, 2), tone: (r) => deltaTone((r.violationsPg ?? 2) - 2.5, 0.5, -0.4, true) },
        { key: 'netRtg', label: 'NetRtg', align: 'right', widthWeight: 0.85, sortValue: (r) => r.netRtg, format: (r) => fmtSigned(r.netRtg, 1), tone: (r) => deltaTone(r.netRtg, 2, -2) },
      ];
    case 'contract_surplus':
      return [
        { key: 'winPct', label: 'Bal.', align: 'right', widthWeight: 0.75, sortValue: (r) => r.winPct, format: (r) => `${r.wins}-${r.losses}`, tone: () => 'muted' },
        { key: 'activePayrollM', label: 'Nómina Act.', align: 'right', widthWeight: 0.95, sortValue: (r) => r.activePayrollM, format: (r) => fmtMoney(r.activePayrollM) },
        { key: 'injuredPayrollM', label: 'Enfermería', align: 'right', widthWeight: 1.0, emphasize: true, sortValue: (r) => r.injuredPayrollM, format: (r) => fmtMoney(r.injuredPayrollM), tone: (r) => (r.injuredPayrollM >= 35 ? 'negative' : r.injuredPayrollM >= 15 ? 'warning' : 'positive') },
        { key: 'injuredPayrollPct', label: '% Lesion.', align: 'right', widthWeight: 0.85, sortValue: (r) => r.injuredPayrollPct, format: (r) => fmtNum(r.injuredPayrollPct, 1, '%'), tone: (r) => (r.injuredPayrollPct >= 20 ? 'negative' : r.injuredPayrollPct >= 10 ? 'warning' : 'muted') },
        { key: 'outOrDoubtfulCount', label: 'Out/Doubt', align: 'right', widthWeight: 0.8, sortValue: (r) => r.outOrDoubtfulCount, format: (r) => String(r.outOrDoubtfulCount), tone: (r) => (r.outOrDoubtfulCount >= 3 ? 'negative' : 'neutral') },
        { key: 'questionableCount', label: 'Quest.', align: 'right', widthWeight: 0.7, sortValue: (r) => r.questionableCount, format: (r) => String(r.questionableCount), tone: () => 'muted' },
        { key: 'topInjuredPlayerName', label: 'Baja Principal', align: 'left', widthWeight: 1.4, sortValue: (r) => r.topInjuredSalaryM ?? -1, format: (r) => (r.topInjuredPlayerName ? `${r.topInjuredPlayerName} (${fmtMoney(r.topInjuredSalaryM)})` : 'Sin bajas relevantes'), tone: (r) => (r.topInjuredPlayerName ? 'neutral' : 'muted') },
      ];
    case 'luck_regression': {
      const cols: ColumnDef<ZeroCostTeamRow>[] = [
        { key: 'wins', label: 'Bal.', align: 'right', widthWeight: 0.75, sortValue: (r) => r.wins, format: (r) => `${r.wins}-${r.losses}` },
        { key: 'pythagoreanWins', label: 'V. Pitag.', align: 'right', widthWeight: 0.85, sortValue: (r) => r.pythagoreanWins, format: (r) => fmtNum(r.pythagoreanWins, 1), tone: () => 'sky' },
        { key: 'luckWinsDelta', label: 'Δ Suerte', align: 'right', widthWeight: 0.9, emphasize: true, sortValue: (r) => r.luckWinsDelta, format: (r) => fmtSigned(r.luckWinsDelta, 1, ' V'), tone: (r) => (r.luckWinsDelta >= 2.5 ? 'warning' : r.luckWinsDelta <= -2.5 ? 'positive' : 'neutral') },
      ];
      if (flags.hasTeamOppFg3Pct) {
        cols.push(
          { key: 'oppFg3Pct', label: '%3P Rival', align: 'right', widthWeight: 0.85, sortValue: (r) => r.oppFg3Pct, format: (r) => fmtNum(r.oppFg3Pct, 1, '%') },
          { key: 'opp3PtLuckDelta', label: 'Δ 3P Rival', align: 'right', widthWeight: 0.9, sortValue: (r) => r.opp3PtLuckDelta, format: (r) => fmtSigned(r.opp3PtLuckDelta, 1, '%'), tone: (r) => deltaTone(r.opp3PtLuckDelta, 1.2, -1.2) }
        );
      } else {
        cols.push(
          { key: 'avgPointsFor', label: 'PF/p', align: 'right', widthWeight: 0.8, sortValue: (r) => r.avgPointsFor, format: (r) => fmtNum(r.avgPointsFor, 1), tone: () => 'muted' },
          { key: 'avgPointsAgainst', label: 'PA/p', align: 'right', widthWeight: 0.8, sortValue: (r) => r.avgPointsAgainst, format: (r) => fmtNum(r.avgPointsAgainst, 1), tone: () => 'muted' }
        );
      }
      cols.push(
        { key: 'clutchWinPct', label: '%V Cerrados', align: 'right', widthWeight: 0.85, sortValue: (r) => r.clutchWinPct, format: (r) => fmtNum(r.clutchWinPct, 1, '%') },
        { key: 'clutchVsOverallDelta', label: 'Δ Clutch', align: 'right', widthWeight: 0.85, sortValue: (r) => r.clutchVsOverallDelta, format: (r) => fmtSigned(r.clutchVsOverallDelta, 1, '%'), tone: (r) => deltaTone(r.clutchVsOverallDelta, 8, -8) },
        { key: 'luckVerdict', label: 'Lectura', align: 'left', widthWeight: 1.5, sortValue: (r) => r.luckCompositeScore, format: (r) => r.luckVerdict, tone: (r) => (r.luckVerdict.startsWith('Sobrevalorado') ? 'warning' : r.luckVerdict.startsWith('Infravalorado') ? 'positive' : 'muted') }
      );
      return cols;
    }
    case 'pace_dependency':
      return [
        { key: 'winPct', label: 'Bal.', align: 'right', widthWeight: 0.75, sortValue: (r) => r.winPct, format: (r) => `${r.wins}-${r.losses}`, tone: () => 'muted' },
        { key: 'pillarPlayerName', label: 'Pilar #1', align: 'left', widthWeight: 1.35, sortValue: (r) => r.pillarPlayerName, format: (r) => r.pillarPlayerName || '—', tone: () => 'accent' },
        { key: 'pillarOnOffNetDiff', label: 'On/Off Pilar', align: 'right', widthWeight: 0.95, emphasize: true, sortValue: (r) => r.pillarOnOffNetDiff, format: (r) => fmtSigned(r.pillarOnOffNetDiff, 1), tone: (r) => deltaTone(r.pillarOnOffNetDiff, 4, -2) },
        { key: 'pillarPacePush', label: 'Pace Push', align: 'right', widthWeight: 0.85, sortValue: (r) => r.pillarPacePush, format: (r) => fmtSigned(r.pillarPacePush, 2), tone: (r) => deltaTone(r.pillarPacePush, 1, -1) },
        { key: 'winPctWithPillar', label: '%V Con', align: 'right', widthWeight: 0.8, sortValue: (r) => r.winPctWithPillar, format: (r) => fmtNum(r.winPctWithPillar, 1, '%') },
        { key: 'winPctWithoutPillar', label: '%V Sin', align: 'right', widthWeight: 0.8, sortValue: (r) => r.winPctWithoutPillar, format: (r) => fmtNum(r.winPctWithoutPillar, 1, '%'), tone: () => 'muted' },
        { key: 'starDependencyIndex', label: 'Dependencia', align: 'right', widthWeight: 1.0, emphasize: true, sortValue: (r) => r.starDependencyIndex, format: (r) => fmtNum(r.starDependencyIndex, 1), tone: (r) => (r.starDependencyIndex !== null && r.starDependencyIndex >= 14 ? 'warning' : 'sky') },
      ];
    default:
      return [];
  }
}

export default function ZeroCostMetricsTab({
  data,
  loading,
  error,
  onRetry,
  watchlistIds,
  onToggleWatchlist,
  onInspectEntity,
  onOpenInScatter,
  initialScope,
  initialMetricId,
}: ZeroCostMetricsTabProps) {
  const [scope, setScope] = useState<ZeroCostScope>(() => {
    if (initialScope) return initialScope;
    if (initialMetricId) {
      const cat = ZERO_COST_METRIC_MAP.get(initialMetricId);
      if (cat && !cat.scopes.includes('player') && cat.scopes.includes('team')) {
        return 'team';
      }
    }
    return 'player';
  });
  const [metricId, setMetricId] = useState<ZeroCostMetricId>(
    () => initialMetricId || 'smoe'
  );
  const [showFormula, setShowFormula] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [confFilter, setConfFilter] = useState<'ALL' | 'East' | 'West'>('ALL');
  const [minGp, setMinGp] = useState<number>(20);
  const [minMpg, setMinMpg] = useState<number>(18);
  const [minPoGp, setMinPoGp] = useState<number>(20);
  const [excludeRookieContracts, setExcludeRookieContracts] = useState(false);
  const [onlyWatchlist, setOnlyWatchlist] = useState(false);

  // Sync deep-link props when navigated from Inspector
  useEffect(() => {
    if (initialMetricId && ZERO_COST_METRIC_MAP.has(initialMetricId)) {
      setMetricId(initialMetricId);
      const item = ZERO_COST_METRIC_MAP.get(initialMetricId)!;
      if (initialScope && item.scopes.includes(initialScope)) {
        setScope(initialScope);
      } else if (!item.scopes.includes(scope)) {
        setScope(item.scopes[0]);
      }
    } else if (initialScope) {
      setScope(initialScope);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMetricId, initialScope]);

  const activeMetric = ZERO_COST_METRIC_MAP.get(metricId) || ZERO_COST_METRIC_CATALOG[0];

  // Detect live coverage of optional optical tracking & team sub-endpoints
  const coverageFlags = useMemo<OpticalCoverageFlags>(() => {
    const players = data?.payload.players || [];
    const teams = data?.payload.teams || [];
    return {
      hasPlayerSpeedDistance: players.some((p) => p.milesPer36 !== null && p.milesPer36 > 0),
      hasTeamSpeedDistance: teams.some((t) => t.distMilesPg !== null && t.distMilesPg > 0),
      hasPlayerPossessions: players.some((p) => p.timeOfPossPg !== null && p.timeOfPossPg > 0),
      hasPlayerCatchShoot: players.some((p) => p.catchShootEfgPct !== null && p.catchShootEfgPct > 0),
      hasTeamDefRating: teams.some((t) => t.defRating !== null && t.defRating > 0),
      hasTeamOppFg3Pct: teams.some((t) => t.oppFg3Pct !== null && t.oppFg3Pct > 0),
    };
  }, [data]);

  const effectiveDefaultSortKey = useMemo(() => {
    if (metricId === 'motor_fatigue') {
      if (scope === 'player' && !coverageFlags.hasPlayerSpeedDistance) {
        return 'b2bPtsDelta';
      }
      if (scope === 'team' && !coverageFlags.hasTeamSpeedDistance) {
        return 'b2bWinPctDelta';
      }
    }
    return String(
      (scope === 'player'
        ? activeMetric.defaultSortKey.player
        : activeMetric.defaultSortKey.team) || ''
    );
  }, [
    metricId,
    scope,
    activeMetric,
    coverageFlags.hasPlayerSpeedDistance,
    coverageFlags.hasTeamSpeedDistance,
  ]);

  // Sorting state
  const [sortKey, setSortKey] = useState<string>(effectiveDefaultSortKey);
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>(activeMetric.defaultSortDir);

  useEffect(() => {
    setSortKey(effectiveDefaultSortKey);
    setSortDir(activeMetric.defaultSortDir);
  }, [effectiveDefaultSortKey, activeMetric]);

  const handleSelectMetric = (id: ZeroCostMetricId) => {
    const target = ZERO_COST_METRIC_MAP.get(id);
    if (!target) return;
    setMetricId(id);
    if (!target.scopes.includes(scope)) {
      setScope(target.scopes[0]);
    }
  };

  const handleSelectScope = (nextScope: ZeroCostScope) => {
    setScope(nextScope);
    if (!activeMetric.scopes.includes(nextScope)) {
      const firstForScope = ZERO_COST_METRIC_CATALOG.find((m) =>
        m.scopes.includes(nextScope)
      );
      if (firstForScope) setMetricId(firstForScope.id);
    }
  };

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setConfFilter('ALL');
    setMinGp(20);
    setMinMpg(18);
    setMinPoGp(20);
    setExcludeRookieContracts(false);
    setOnlyWatchlist(false);
  };

  const playerCols = useMemo(
    () => getPlayerColumns(metricId, coverageFlags),
    [metricId, coverageFlags]
  );
  const teamCols = useMemo(
    () => getTeamColumns(metricId, coverageFlags),
    [metricId, coverageFlags]
  );

  const filteredPlayers = useMemo<ZeroCostPlayerRow[]>(() => {
    if (!data || scope !== 'player') return [];
    const q = searchQuery.trim().toLowerCase();
    const defaultCol = playerCols.find((c) => c.key === effectiveDefaultSortKey);
    const list = data.payload.players.filter((p) => {
      if (confFilter !== 'ALL' && p.conference !== confFilter) return false;
      if (onlyWatchlist && !watchlistIds.has(`player:${p.playerId}`)) return false;
      if (q) {
        const hay = `${p.playerName} ${p.teamAbbr} ${p.teamName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (metricId === 'playoff_riser') {
        if (p.playoffGames < minPoGp || p.playoffRiserScore === null) return false;
      } else {
        if (p.gp < minGp || p.mpg < minMpg) return false;
      }
      if (metricId === 'contract_surplus') {
        if (p.contractSurplusM === null) return false;
        if (excludeRookieContracts && (p.isRookieScale || p.isTwoWay)) return false;
      }
      if (defaultCol) {
        const primaryVal = defaultCol.sortValue(p);
        if (primaryVal === null || primaryVal === undefined) return false;
      }
      return true;
    });

    const activeCol = playerCols.find((c) => c.key === sortKey) || defaultCol;
    return [...list].sort((a, b) => {
      const va = activeCol ? activeCol.sortValue(a) : null;
      const vb = activeCol ? activeCol.sortValue(b) : null;
      if (va === null && vb === null) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      if (typeof va === 'string' && typeof vb === 'string') {
        return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      const na = Number(va);
      const nb = Number(vb);
      return sortDir === 'asc' ? na - nb : nb - na;
    });
  }, [
    data,
    scope,
    searchQuery,
    confFilter,
    onlyWatchlist,
    watchlistIds,
    metricId,
    minPoGp,
    minGp,
    minMpg,
    excludeRookieContracts,
    playerCols,
    effectiveDefaultSortKey,
    sortKey,
    sortDir,
  ]);

  const filteredTeams = useMemo<ZeroCostTeamRow[]>(() => {
    if (!data || scope !== 'team') return [];
    const q = searchQuery.trim().toLowerCase();
    const defaultCol = teamCols.find((c) => c.key === effectiveDefaultSortKey);
    const list = data.payload.teams.filter((t) => {
      if (confFilter !== 'ALL' && t.conference !== confFilter) return false;
      if (onlyWatchlist && !watchlistIds.has(`team:${t.teamId}`)) return false;
      if (q) {
        const hay = `${t.teamName} ${t.teamAbbr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (defaultCol) {
        const primaryVal = defaultCol.sortValue(t);
        if (primaryVal === null || primaryVal === undefined) return false;
      }
      return true;
    });

    const activeCol = teamCols.find((c) => c.key === sortKey) || defaultCol;
    return [...list].sort((a, b) => {
      const va = activeCol ? activeCol.sortValue(a) : null;
      const vb = activeCol ? activeCol.sortValue(b) : null;
      if (va === null && vb === null) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      if (typeof va === 'string' && typeof vb === 'string') {
        return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      const na = Number(va);
      const nb = Number(vb);
      return sortDir === 'asc' ? na - nb : nb - na;
    });
  }, [
    data,
    scope,
    searchQuery,
    confFilter,
    onlyWatchlist,
    watchlistIds,
    teamCols,
    effectiveDefaultSortKey,
    sortKey,
    sortDir,
  ]);

  // 4-KPI Summary Strip
  const summaryKpis = useMemo(() => {
    if (scope === 'player') {
      const activeCol =
        playerCols.find((c) => c.key === sortKey) ||
        playerCols.find((c) => c.key === effectiveDefaultSortKey);
      const numericVals = filteredPlayers
        .map((r) => activeCol?.sortValue(r))
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      const avg =
        numericVals.length > 0
          ? numericVals.reduce((s, n) => s + n, 0) / numericVals.length
          : null;
      const leader = filteredPlayers[0] || null;
      const tail =
        filteredPlayers.length > 1
          ? filteredPlayers[filteredPlayers.length - 1]
          : null;
      return {
        leaderName: leader?.playerName || '—',
        leaderSub: leader ? `${leader.teamAbbr} · ${activeCol ? activeCol.format(leader) : ''}` : 'Sin datos',
        leaderId: leader?.playerId || null,
        avgDisplay: avg !== null ? (Math.abs(avg) >= 10 ? avg.toFixed(1) : avg.toFixed(2)) : '—',
        avgLabel: activeCol ? `Media muestra (${activeCol.label})` : 'Media muestra',
        tailName: tail?.playerName || '—',
        tailSub: tail ? `${tail.teamAbbr} · ${activeCol ? activeCol.format(tail) : ''}` : '—',
        tailId: tail?.playerId || null,
        count: filteredPlayers.length,
        totalPool: data?.payload.players.length || 0,
      };
    }

    const activeCol =
      teamCols.find((c) => c.key === sortKey) ||
      teamCols.find((c) => c.key === effectiveDefaultSortKey);
    const numericVals = filteredTeams
      .map((r) => activeCol?.sortValue(r))
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const avg =
      numericVals.length > 0
        ? numericVals.reduce((s, n) => s + n, 0) / numericVals.length
        : null;
    const leader = filteredTeams[0] || null;
    const tail =
      filteredTeams.length > 1 ? filteredTeams[filteredTeams.length - 1] : null;
    return {
      leaderName: leader?.teamName || '—',
      leaderSub: leader ? `${leader.wins}-${leader.losses} · ${activeCol ? activeCol.format(leader) : ''}` : 'Sin datos',
      leaderId: leader?.teamId || null,
      avgDisplay: avg !== null ? (Math.abs(avg) >= 10 ? avg.toFixed(1) : avg.toFixed(2)) : '—',
      avgLabel: activeCol ? `Media NBA (${activeCol.label})` : 'Media NBA',
      tailName: tail?.teamName || '—',
      tailSub: tail ? `${tail.wins}-${tail.losses} · ${activeCol ? activeCol.format(tail) : ''}` : '—',
      tailId: tail?.teamId || null,
      count: filteredTeams.length,
      totalPool: data?.payload.teams.length || 0,
    };
  }, [scope, filteredPlayers, filteredTeams, playerCols, teamCols, sortKey, effectiveDefaultSortKey, data]);

  const scatterJumpTarget = useMemo(() => {
    if (metricId === 'motor_fatigue') {
      if (scope === 'player' && !coverageFlags.hasPlayerSpeedDistance) {
        return { xId: 'minutes', yId: 'zc_b2bPtsDelta', sizeId: 'points' };
      }
      if (scope === 'team' && !coverageFlags.hasTeamSpeedDistance) {
        return { xId: 'netRtg', yId: 'zc_b2bWinPctDelta', sizeId: 'winPct' };
      }
    }
    return scope === 'player'
      ? activeMetric.scatterJump.player
      : activeMetric.scatterJump.team;
  }, [
    metricId,
    scope,
    activeMetric,
    coverageFlags.hasPlayerSpeedDistance,
    coverageFlags.hasTeamSpeedDistance,
  ]);

  const handleBuildExportPng = useCallback(async () => {
    const isPlayer = scope === 'player';
    const cols: TableSnapshotColumn[] = (isPlayer ? playerCols : teamCols).map((c) => ({
      key: c.key,
      label: c.label,
      align: c.align || 'right',
      widthWeight: c.widthWeight || 0.9,
    }));

    const rows: TableSnapshotRow[] = isPlayer
      ? filteredPlayers.slice(0, 15).map((r, idx) => {
          const cells: Record<string, { text: string; tone?: SnapshotCellTone }> = {};
          for (const col of playerCols) {
            cells[col.key] = {
              text: col.format(r),
              tone: col.tone ? col.tone(r) : 'neutral',
            };
          }
          return {
            rank: idx + 1,
            teamAbbr: r.teamAbbr,
            entityName: r.playerName,
            entitySubtext: `${r.teamAbbr} · ${r.position || 'NBA'} · ${r.gp} PJ`,
            cells,
          };
        })
      : filteredTeams.slice(0, 15).map((r, idx) => {
          const cells: Record<string, { text: string; tone?: SnapshotCellTone }> = {};
          for (const col of teamCols) {
            cells[col.key] = {
              text: col.format(r),
              tone: col.tone ? col.tone(r) : 'neutral',
            };
          }
          return {
            rank: idx + 1,
            teamAbbr: r.teamAbbr,
            entityName: r.teamName,
            entitySubtext: `${r.conference === 'East' ? 'Este' : 'Oeste'} · ${r.wins}-${r.losses}`,
            cells,
          };
        });

    const verdictText =
      summaryKpis.leaderName !== '—'
        ? `${summaryKpis.leaderName} lidera ${activeMetric.shortTitleEs} (${summaryKpis.leaderSub}) frente a una referencia de ${summaryKpis.avgDisplay} en ${summaryKpis.count} ${isPlayer ? 'jugadores cualificados' : 'franquicias NBA'}.`
        : `${activeMetric.titleEs} · Temporada 2026–27.`;

    return buildTableSnapshotBlob({
      filename: `radarnba-metricas-pro-${metricId}-${scope}.png`,
      categoryTag: `MÉTRICAS PRO ${activeMetric.index}/10 · ${isPlayer ? 'JUGADORES' : 'EQUIPOS'}`,
      title: activeMetric.titleEs,
      subtitle: activeMetric.subtitleEs,
      entityColumnLabel: isPlayer ? 'Jugador' : 'Franquicia',
      showRank: true,
      kpis: [
        { label: 'Líder #1', value: summaryKpis.leaderName, sublabel: summaryKpis.leaderSub, tone: 'accent' },
        { label: summaryKpis.avgLabel, value: summaryKpis.avgDisplay, tone: 'sky' },
        { label: 'Extremo opuesto', value: summaryKpis.tailName, sublabel: summaryKpis.tailSub, tone: 'neutral' },
        { label: 'Muestra', value: `${summaryKpis.count}`, sublabel: isPlayer ? 'Jugadores cualificados' : 'Equipos NBA', tone: 'muted' },
      ],
      columns: cols,
      rows,
      editorialVerdict: verdictText,
      editorialVerdictTone: 'accent',
      footerNote: `Cálculo determinista sobre datos locales oficiales NBA 2026–27 · ${activeMetric.sourcesEs}`,
    });
  }, [scope, playerCols, teamCols, filteredPlayers, filteredTeams, summaryKpis, activeMetric, metricId]);

  if (loading && !data) {
    return (
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-6 space-y-4">
        <div className="flex items-center gap-2 text-xs text-orange-400">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Calculando las 10 métricas avanzadas sobre los datos locales de la temporada...</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="h-14 rounded-md bg-[#0B1120] border border-[#1E293B] animate-pulse" />
          ))}
        </div>
        <div className="h-80 rounded-md bg-[#0B1120] border border-[#1E293B] animate-pulse" />
      </section>
    );
  }

  if (error && !data) {
    return (
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-rose-400">
          No se pudieron cargar las Métricas Pro
        </p>
        <p className="text-xs text-slate-400 max-w-md mx-auto">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-orange-500 text-slate-950 text-xs font-semibold hover:bg-orange-400 transition-colors whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Reintentar carga
        </button>
      </section>
    );
  }

  const benchmarks = data?.payload.benchmarks;
  const activeRowsCount = scope === 'player' ? filteredPlayers.length : filteredTeams.length;

  return (
    <div className="space-y-4">
      {/* 1. Metric Selector Grid (All 10 Metrics Always Visible & Direct) */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400">
              <span className="text-orange-400 font-semibold uppercase tracking-wider">
                Central de 10 Métricas Pro
              </span>
              <span>·</span>
              <span>Temporada {data?.payload.seasonLabel || '2026-27'}</span>
              <span>·</span>
              <span>
                {benchmarks
                  ? `${benchmarks.totalPlayersCount} jugadores · ${benchmarks.totalTeamsCount} equipos`
                  : 'Datos oficiales locales'}
              </span>
            </div>
          </div>

          {/* Scope switcher */}
          <div className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => handleSelectScope('player')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                scope === 'player'
                  ? 'bg-orange-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              Jugadores
            </button>
            <button
              type="button"
              onClick={() => handleSelectScope('team')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                scope === 'team'
                  ? 'bg-orange-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              Equipos (30)
            </button>
          </div>
        </div>

        {/* 10 metric selector cards (flat single-elevation) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {ZERO_COST_METRIC_CATALOG.map((item) => {
            const isSelected = item.id === metricId;
            const scopeTag =
              item.scopes.length === 2
                ? 'J · E'
                : item.scopes[0] === 'player'
                ? 'Jug.'
                : 'Eq.';
            const availableInCurrentScope = item.scopes.includes(scope);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectMetric(item.id)}
                className={`text-left px-2.5 py-2 rounded-md border transition-colors min-w-0 ${
                  isSelected
                    ? 'bg-orange-500/15 border-orange-500/70 text-slate-100'
                    : availableInCurrentScope
                    ? 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:border-slate-600 hover:text-white'
                    : 'bg-[#0B1120]/60 border-[#1E293B]/60 text-slate-500 hover:border-slate-600 hover:text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                  <span className={isSelected ? 'text-orange-400 font-bold' : 'text-slate-500'}>
                    {item.index}
                  </span>
                  <span className={isSelected ? 'text-orange-300' : 'text-slate-500'}>
                    {scopeTag}
                  </span>
                </div>
                <div className="text-xs font-semibold truncate mt-0.5">
                  {item.shortTitleEs}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Active Metric Header, Formula Toggle & Actions */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-orange-400">
                #{activeMetric.index}
              </span>
              <h3 className="text-sm sm:text-base font-bold text-slate-100">
                {activeMetric.titleEs}
              </h3>
              <span className="text-xs text-slate-500 font-mono">
                · {scope === 'player' ? 'Vista Jugadores' : 'Vista Equipos'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              {activeMetric.subtitleEs}
            </p>
            {metricId === 'motor_fatigue' &&
              ((scope === 'player' && !coverageFlags.hasPlayerSpeedDistance) ||
                (scope === 'team' && !coverageFlags.hasTeamSpeedDistance)) && (
                <p className="text-[11px] text-slate-500 mt-1">
                  Las columnas de distancia (Millas/36) y velocidad (Vel. mph) se activarán automáticamente al sincronizar el tracking óptico SpeedDistance de NBA.com; mientras tanto se muestra el impacto real en Back-to-Back sobre actas oficiales.
                </p>
              )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowFormula((v) => !v)}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#1E293B] bg-[#0B1120] text-xs font-medium text-slate-300 hover:text-white hover:border-slate-600 transition-colors whitespace-nowrap shrink-0"
            >
              <Info className="w-3.5 h-3.5 text-sky-400" />
              <span>Cómo se calcula</span>
              {showFormula ? (
                <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              )}
            </button>

            {scatterJumpTarget && (
              <button
                type="button"
                onClick={() =>
                  onOpenInScatter(
                    scope === 'player' ? 'players' : 'teams',
                    scatterJumpTarget.xId,
                    scatterJumpTarget.yId,
                    scatterJumpTarget.sizeId
                  )
                }
                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-orange-500/40 bg-orange-500/10 text-xs font-semibold text-orange-300 hover:bg-orange-500/20 hover:text-orange-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Abrir en Dispersión 2D</span>
              </button>
            )}

            <ExportImageButton
              onBuildImage={handleBuildExportPng}
              disabled={activeRowsCount === 0}
              label="Exportar PNG"
            />
          </div>
        </div>

        {/* Collapsible Formula & Benchmarks */}
        {showFormula && (
          <div className="bg-[#0B1120] border border-[#1E293B] rounded-md p-3 space-y-1.5 text-xs">
            <div className="text-slate-200 leading-relaxed">
              <span className="font-semibold text-sky-400">Fórmula: </span>
              {activeMetric.formulaEs}
            </div>
            <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>Fuentes: {activeMetric.sourcesEs}</span>
              {benchmarks && (
                <>
                  <span>·</span>
                  <span>NBA TC%: {benchmarks.leagueAvgFgPct.toFixed(1)}%</span>
                  <span>·</span>
                  <span>NBA eFG%: {benchmarks.leagueAvgEfgPct.toFixed(1)}%</span>
                  <span>·</span>
                  <span>NBA 3P% Rival: {benchmarks.leagueAvgOppFg3Pct.toFixed(1)}%</span>
                  <span>·</span>
                  <span>NBA Conv. AST: {benchmarks.leagueAvgTeammateConvPct.toFixed(1)}%</span>
                </>
              )}
            </div>
          </div>
        )}

        {/* 4-KPI Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            disabled={!summaryKpis.leaderId}
            onClick={() =>
              summaryKpis.leaderId && onInspectEntity(scope, summaryKpis.leaderId)
            }
            className="text-left bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/40 rounded-md px-3 py-2.5 transition-colors disabled:pointer-events-none"
          >
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
              Líder actual #1
            </div>
            <div className="text-sm font-bold text-slate-100 truncate mt-0.5">
              {summaryKpis.leaderName}
            </div>
            <div className="text-xs font-mono tabular-nums text-orange-400 truncate mt-0.5">
              {summaryKpis.leaderSub}
            </div>
          </button>

          <div className="bg-[#0B1120] border border-[#1E293B] rounded-md px-3 py-2.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 truncate">
              {summaryKpis.avgLabel}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-sky-400 mt-0.5">
              {summaryKpis.avgDisplay}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Referencia de la muestra activa
            </div>
          </div>

          <button
            type="button"
            disabled={!summaryKpis.tailId}
            onClick={() =>
              summaryKpis.tailId && onInspectEntity(scope, summaryKpis.tailId)
            }
            className="text-left bg-[#0B1120] border border-[#1E293B] hover:border-slate-600 rounded-md px-3 py-2.5 transition-colors disabled:pointer-events-none"
          >
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
              Extremo opuesto
            </div>
            <div className="text-sm font-bold text-slate-100 truncate mt-0.5">
              {summaryKpis.tailName}
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-400 truncate mt-0.5">
              {summaryKpis.tailSub}
            </div>
          </button>

          <div className="bg-[#0B1120] border border-[#1E293B] rounded-md px-3 py-2.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
              Muestra cualificada
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-100 mt-0.5">
              {summaryKpis.count}{' '}
              <span className="text-xs font-normal text-slate-500">
                / {summaryKpis.totalPool}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 truncate mt-0.5">
              {scope === 'player'
                ? metricId === 'playoff_riser'
                  ? `Mín. ${minPoGp} PJ en Playoffs`
                  : `Mín. ${minGp} PJ · ${minMpg} MPP`
                : '30 franquicias oficiales NBA'}
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#1E293B]">
          {/* Search */}
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                scope === 'player'
                  ? 'Filtrar jugador o equipo...'
                  : 'Filtrar franquicia...'
              }
              className="w-full pl-8 pr-3 py-1.5 rounded-md bg-[#0B1120] border border-[#1E293B] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-orange-500/60"
            />
          </div>

          {/* Conference */}
          <div className="inline-flex items-center rounded-md border border-[#1E293B] bg-[#0B1120] p-0.5 shrink-0">
            {(['ALL', 'East', 'West'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setConfFilter(c)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  confFilter === c
                    ? 'bg-orange-500/20 text-orange-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {c === 'ALL' ? 'NBA' : c === 'East' ? 'Este' : 'Oeste'}
              </button>
            ))}
          </div>

          {/* Threshold selectors (Player scope) */}
          {scope === 'player' && metricId === 'playoff_riser' && (
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 bg-[#0B1120] border border-[#1E293B] rounded-md px-2.5 py-1 shrink-0">
              <span>Mín. PJ PO</span>
              <select
                value={minPoGp}
                onChange={(e) => setMinPoGp(Number(e.target.value))}
                className="bg-transparent text-slate-100 font-mono font-semibold focus:outline-none cursor-pointer"
              >
                {[10, 20, 35, 50, 75].map((n) => (
                  <option key={n} value={n} className="bg-[#0B1120]">
                    {n}+
                  </option>
                ))}
              </select>
            </label>
          )}

          {scope === 'player' && metricId !== 'playoff_riser' && (
            <>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 bg-[#0B1120] border border-[#1E293B] rounded-md px-2.5 py-1 shrink-0">
                <span>Mín. PJ</span>
                <select
                  value={minGp}
                  onChange={(e) => setMinGp(Number(e.target.value))}
                  className="bg-transparent text-slate-100 font-mono font-semibold focus:outline-none cursor-pointer"
                >
                  {[5, 10, 20, 30, 45, 60].map((n) => (
                    <option key={n} value={n} className="bg-[#0B1120]">
                      {n}+
                    </option>
                  ))}
                </select>
              </label>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 bg-[#0B1120] border border-[#1E293B] rounded-md px-2.5 py-1 shrink-0">
                <span>Mín. MPP</span>
                <select
                  value={minMpg}
                  onChange={(e) => setMinMpg(Number(e.target.value))}
                  className="bg-transparent text-slate-100 font-mono font-semibold focus:outline-none cursor-pointer"
                >
                  {[8, 12, 18, 24, 28, 32].map((n) => (
                    <option key={n} value={n} className="bg-[#0B1120]">
                      {n}+
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}

          {scope === 'player' && metricId === 'contract_surplus' && (
            <button
              type="button"
              onClick={() => setExcludeRookieContracts((v) => !v)}
              className={`px-2.5 py-1.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                excludeRookieContracts
                  ? 'bg-orange-500/15 border-orange-500/60 text-orange-300'
                  : 'bg-[#0B1120] border-[#1E293B] text-slate-400 hover:text-slate-200'
              }`}
            >
              Excluir Rookie / Two-Way
            </button>
          )}

          {/* Watchlist filter */}
          <button
            type="button"
            onClick={() => setOnlyWatchlist((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              onlyWatchlist
                ? 'bg-amber-500/15 border-amber-500/60 text-amber-300'
                : 'bg-[#0B1120] border-[#1E293B] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${onlyWatchlist ? 'fill-amber-400 text-amber-400' : ''}`} />
            <span>Favoritos</span>
          </button>
        </div>

        {/* High-Density Data Table */}
        {activeRowsCount === 0 ? (
          <div className="bg-[#0B1120] border border-[#1E293B] rounded-md p-8 text-center space-y-2.5">
            <p className="text-sm font-semibold text-slate-200">
              No hay resultados con los filtros actuales
            </p>
            <p className="text-xs text-slate-400">
              Prueba a reducir el mínimo de partidos/minutos o limpiar la búsqueda.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#182338] border border-[#283548] text-xs font-medium text-slate-200 hover:text-white transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restablecer filtros
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto border border-[#1E293B] rounded-md bg-[#0B1120]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E293B] bg-[#0F172A] text-[11px] font-mono uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pl-3 pr-2 w-10 text-right">#</th>
                  <th className="py-2.5 px-2 min-w-[180px]">
                    {scope === 'player' ? 'Jugador' : 'Franquicia'}
                  </th>
                  {(scope === 'player' ? playerCols : teamCols).map((col) => {
                    const isSorted = sortKey === col.key;
                    return (
                      <th
                        key={col.key}
                        className={`py-2.5 px-2.5 whitespace-nowrap select-none cursor-pointer hover:text-slate-100 transition-colors ${
                          col.align === 'left' ? 'text-left' : 'text-right'
                        }`}
                        onClick={() => handleSort(col.key)}
                      >
                        <span
                          className={`inline-flex items-center gap-1 ${
                            col.align === 'left' ? '' : 'justify-end'
                          } ${isSorted ? 'text-orange-400' : ''}`}
                        >
                          <span>{col.label}</span>
                          {isSorted ? (
                            sortDir === 'desc' ? (
                              <ArrowDown className="w-3 h-3" />
                            ) : (
                              <ArrowUp className="w-3 h-3" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-35" />
                          )}
                        </span>
                      </th>
                    );
                  })}
                  <th className="py-2.5 pl-1 pr-3 w-9 text-center" aria-label="Favorito" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/60 text-xs">
                {scope === 'player'
                  ? filteredPlayers.slice(0, 120).map((row, idx) => {
                      const watchKey = `player:${row.playerId}`;
                      const isWatched = watchlistIds.has(watchKey);
                      return (
                        <tr
                          key={row.playerId}
                          onClick={() => onInspectEntity('player', row.playerId)}
                          className="hover:bg-[#131C2E] transition-colors cursor-pointer"
                        >
                          <td className="py-2 pl-3 pr-2 text-right font-mono tabular-nums text-[11px] text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <TeamLogo abbr={row.teamAbbr} size="xs" />
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-100 truncate">
                                  {row.playerName}
                                </div>
                                <div className="text-[10px] font-mono text-slate-500 truncate">
                                  {row.teamAbbr} · {row.position || 'NBA'} · {row.ptsPg.toFixed(1)} PTS
                                </div>
                              </div>
                            </div>
                          </td>
                          {playerCols.map((col) => (
                            <td
                              key={col.key}
                              className={`py-2 px-2.5 whitespace-nowrap ${
                                col.align === 'left'
                                  ? 'text-left'
                                  : 'text-right font-mono tabular-nums'
                              } ${toneTextClass(col.tone ? col.tone(row) : 'neutral', col.emphasize)}`}
                            >
                              {col.format(row)}
                            </td>
                          ))}
                          <td className="py-2 pl-1 pr-3 text-center">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleWatchlist(watchKey);
                              }}
                              aria-label={isWatched ? 'Quitar de favoritos' : 'Añadir a favoritos'}
                              className="p-1 text-slate-500 hover:text-amber-400 transition-colors"
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  isWatched ? 'fill-amber-400 text-amber-400' : ''
                                }`}
                              />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  : filteredTeams.map((row, idx) => {
                      const watchKey = `team:${row.teamId}`;
                      const isWatched = watchlistIds.has(watchKey);
                      return (
                        <tr
                          key={row.teamId}
                          onClick={() => onInspectEntity('team', row.teamId)}
                          className="hover:bg-[#131C2E] transition-colors cursor-pointer"
                        >
                          <td className="py-2 pl-3 pr-2 text-right font-mono tabular-nums text-[11px] text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <TeamLogo abbr={row.teamAbbr} size="xs" />
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-100 truncate">
                                  {row.teamName}
                                </div>
                                <div className="text-[10px] font-mono text-slate-500">
                                  {row.teamAbbr} · {row.conference === 'East' ? 'Este' : 'Oeste'}
                                </div>
                              </div>
                            </div>
                          </td>
                          {teamCols.map((col) => (
                            <td
                              key={col.key}
                              className={`py-2 px-2.5 whitespace-nowrap ${
                                col.align === 'left'
                                  ? 'text-left'
                                  : 'text-right font-mono tabular-nums'
                              } ${toneTextClass(col.tone ? col.tone(row) : 'neutral', col.emphasize)}`}
                            >
                              {col.format(row)}
                            </td>
                          ))}
                          <td className="py-2 pl-1 pr-3 text-center">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleWatchlist(watchKey);
                              }}
                              aria-label={isWatched ? 'Quitar de favoritos' : 'Añadir a favoritos'}
                              className="p-1 text-slate-500 hover:text-amber-400 transition-colors"
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  isWatched ? 'fill-amber-400 text-amber-400' : ''
                                }`}
                              />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
            {scope === 'player' && filteredPlayers.length > 120 && (
              <div className="px-3 py-2 border-t border-[#1E293B] text-[11px] font-mono text-slate-500 text-right">
                Mostrando top 120 de {filteredPlayers.length} jugadores cualificados · Usa el buscador o los filtros para acotar
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
