import type {
  NbaAdvancedBenchmarkStat,
  NbaClutchEntry,
  NbaDefenseHustleEntry,
  NbaFourFactorsEntry,
  NbaPlayerDossierAdvancedResponse,
  NbaPlaytypeRow,
  NbaScoringSplitsEntry,
  NbaShotZonesEntry,
  NbaTeamDossierAdvancedResponse,
  NbaTrackingEntry,
  NbaViolationsEntry,
  PlayerGameLog,
  PlayerSummary,
  TeamGameLog,
  TeamSummary,
} from '../../types/nba';
import { formatSigned, mean, round1 } from '../analytics';

export type InspectorStatScale = 'per_game' | 'totals';

export type NbaKpiLayerId =
  | 'basic'
  | 'advanced'
  | 'scoring'
  | 'zones'
  | 'tracking'
  | 'hustle'
  | 'defense'
  | 'clutch'
  | 'playtypes'
  | 'violations';

export interface NbaKpiLayerMeta {
  id: NbaKpiLayerId;
  label: string;
  shortLabel: string;
}

export const NBA_KPI_LAYERS: NbaKpiLayerMeta[] = [
  { id: 'basic', label: '1. Básicas & Caja', shortLabel: '1. Básicas' },
  { id: 'advanced', label: '2. Avanzadas, 4 Factores & On/Off', shortLabel: '2. Avanzadas' },
  { id: 'scoring', label: '3. Tiro y Scoring Splits', shortLabel: '3. Scoring' },
  { id: 'zones', label: '4. Zonas de Tiro (Shot Zones)', shortLabel: '4. Zonas' },
  { id: 'tracking', label: '5. Tracking Óptico', shortLabel: '5. Tracking' },
  { id: 'hustle', label: '6. Hustle y Pintura', shortLabel: '6. Hustle' },
  { id: 'defense', label: '7. Defensa, DFG% y Rival', shortLabel: '7. Defensa' },
  { id: 'clutch', label: '8. Clutch (<5m, ±5)', shortLabel: '8. Clutch' },
  { id: 'playtypes', label: '9. Playtypes (Synergy)', shortLabel: '9. Playtypes' },
  { id: 'violations', label: '10. Infracciones, Faltas y Hitos', shortLabel: '10. Infracciones' },
];

export interface InspectorKpiContext {
  entityType: 'player' | 'team';
  statScale: InspectorStatScale;
  player?: PlayerSummary;
  team?: TeamSummary;
  playerDossier?: NbaPlayerDossierAdvancedResponse | null;
  teamDossier?: NbaTeamDossierAdvancedResponse | null;
  sampleGames?: PlayerGameLog[];
}

export interface InspectorNbaKpiDef {
  key: string;
  layer: NbaKpiLayerId;
  label: string;
  shortLabel: string;
  helpKey: string;
  scope: 'both' | 'player' | 'team';
  keywords?: string;
  isDefaultPlayer?: boolean;
  isDefaultTeam?: boolean;
  getDisplay: (ctx: InspectorKpiContext) => {
    text: string;
    subtext?: string;
    tone?: 'positive' | 'negative' | 'accent' | 'neutral';
  };
}

export function getGp(ctx: InspectorKpiContext): number {
  if (ctx.entityType === 'player' && ctx.player) {
    if (ctx.sampleGames && ctx.sampleGames.length > 0) {
      return ctx.sampleGames.length;
    }
    const s27 = ctx.player.games.filter((g) => g.seasonLabel === '2026-27').length;
    return Math.max(
      1,
      ctx.playerDossier?.tracking?.gp ||
        ctx.playerDossier?.defenseHustle?.gp ||
        ctx.player.gamesPlayed ||
        s27 ||
        ctx.player.games.length ||
        1
    );
  }
  if (ctx.entityType === 'team' && ctx.team) {
    return Math.max(
      1,
      ctx.teamDossier?.tracking?.gp ||
        ctx.teamDossier?.defenseHustle?.gp ||
        ctx.team.wins + ctx.team.losses ||
        ctx.team.games.length ||
        1
    );
  }
  return 1;
}

export function getZones(ctx: InspectorKpiContext): NbaShotZonesEntry | null | undefined {
  return ctx.entityType === 'player'
    ? ctx.playerDossier?.shotZones
    : ctx.teamDossier?.shotZones;
}
export function getClutch(ctx: InspectorKpiContext): NbaClutchEntry | null | undefined {
  return ctx.entityType === 'player'
    ? ctx.playerDossier?.clutch
    : ctx.teamDossier?.clutch;
}
export function getDefHustle(ctx: InspectorKpiContext): NbaDefenseHustleEntry | null | undefined {
  return ctx.entityType === 'player'
    ? ctx.playerDossier?.defenseHustle
    : ctx.teamDossier?.defenseHustle;
}
export function getTracking(ctx: InspectorKpiContext): NbaTrackingEntry | null | undefined {
  return ctx.entityType === 'player'
    ? ctx.playerDossier?.tracking
    : ctx.teamDossier?.tracking;
}
export function getScoring(ctx: InspectorKpiContext): NbaScoringSplitsEntry | null | undefined {
  return ctx.entityType === 'player'
    ? ctx.playerDossier?.scoring
    : ctx.teamDossier?.scoring;
}
export function getFourFactors(ctx: InspectorKpiContext): NbaFourFactorsEntry | null | undefined {
  return ctx.entityType === 'player'
    ? ctx.playerDossier?.fourFactors
    : ctx.teamDossier?.fourFactors;
}
export function getViolations(ctx: InspectorKpiContext): NbaViolationsEntry | null | undefined {
  return ctx.entityType === 'player'
    ? ctx.playerDossier?.violations
    : ctx.teamDossier?.violations;
}
export function getPlaytypesOff(ctx: InspectorKpiContext): NbaPlaytypeRow[] {
  return (
    (ctx.entityType === 'player'
      ? ctx.playerDossier?.playtypesOff
      : ctx.teamDossier?.playtypesOff) || []
  );
}
export function getPlaytypesDef(ctx: InspectorKpiContext): NbaPlaytypeRow[] {
  return (
    (ctx.entityType === 'player'
      ? ctx.playerDossier?.playtypesDef
      : ctx.teamDossier?.playtypesDef) || []
  );
}

export function fmtPerOrTot(
  perGameVal: number | undefined | null,
  ctx: InspectorKpiContext,
  decimalsPer = 1,
  decimalsTot = 0,
  suffix = '',
  signed = false
): string {
  if (typeof perGameVal !== 'number' || !Number.isFinite(perGameVal)) return '—';
  const gp = getGp(ctx);
  const v = ctx.statScale === 'totals' ? perGameVal * gp : perGameVal;
  const dec = ctx.statScale === 'totals' ? decimalsTot : decimalsPer;
  if (signed) return formatSigned(v, dec, suffix);
  return `${v.toFixed(dec)}${suffix}`;
}

export function fmtTotOrPerFromTotals(
  totalVal: number | undefined | null,
  ctx: InspectorKpiContext,
  decimalsPer = 2
): string {
  if (typeof totalVal !== 'number' || !Number.isFinite(totalVal)) return '—';
  const gp = getGp(ctx);
  if (ctx.statScale === 'totals') return `${Math.round(totalVal)}`;
  return (totalVal / gp).toFixed(decimalsPer);
}

export function fmtPctOrRaw(
  val: number | undefined | null,
  decimals = 1,
  suffix = '',
  signed = false
): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  if (signed) return formatSigned(val, decimals, suffix);
  return `${val.toFixed(decimals)}${suffix}`;
}

export function getTeamAvgOrTot(
  ctx: InspectorKpiContext,
  extractor: (g: TeamSummary['games'][number]) => number,
  decimalsPer = 1
): number | null {
  const t = ctx.team;
  if (!t || !t.games.length) return null;
  return mean(t.games.map(extractor));
}

export function getPlayerSeasonGames(p?: PlayerSummary) {
  if (!p) return [];
  const s27 = p.games.filter((g) => g.seasonLabel === '2026-27');
  return s27.length > 0 ? s27 : p.games;
}

export function getPlayerActiveGames(ctx: InspectorKpiContext): PlayerGameLog[] {
  if (ctx.sampleGames && ctx.sampleGames.length > 0) return ctx.sampleGames;
  return getPlayerSeasonGames(ctx.player);
}

export function isCustomPlayerSample(ctx: InspectorKpiContext): boolean {
  if (
    ctx.entityType !== 'player' ||
    !ctx.player ||
    !ctx.sampleGames ||
    ctx.sampleGames.length === 0
  ) {
    return false;
  }
  const s27 = getPlayerSeasonGames(ctx.player);
  if (ctx.sampleGames.length !== s27.length) return true;
  return (
    ctx.sampleGames[0]?.eventId !== s27[0]?.eventId ||
    ctx.sampleGames[s27.length - 1]?.eventId !== s27[s27.length - 1]?.eventId
  );
}

export function matchPlayType(rowType: string, key: string): boolean {
  const a = String(rowType || '').toLowerCase();
  const b = String(key || '').toLowerCase();
  if (a === b) return true;
  if (
    (a === 'offrebound' || a === 'putback' || a === 'putbacks') &&
    (b === 'offrebound' || b === 'putback' || b === 'putbacks')
  ) {
    return true;
  }
  return false;
}

export function playtypeCard(
  key: string,
  label: string,
  shortLabel: string,
  playTypeKey: string,
  grouping: 'offensive' | 'defensive'
): InspectorNbaKpiDef {
  return {
    key,
    layer: 'playtypes',
    label,
    shortLabel,
    helpKey: 'ppp',
    scope: 'both',
    keywords: `${playTypeKey} synergy playtype ppp`,
    getDisplay: (ctx) => {
      const list = grouping === 'offensive' ? getPlaytypesOff(ctx) : getPlaytypesDef(ctx);
      const row = list.find((r) => matchPlayType(r.playType, playTypeKey));
      if (!row) return { text: '—' };
      const possVal =
        ctx.statScale === 'totals'
          ? `${Math.round(row.poss)} pos · ${Math.round(row.pts)} pts`
          : `${row.possPct.toFixed(1)}% pos · P${Math.round(row.percentile)}`;
      const good =
        grouping === 'offensive' ? row.percentile >= 70 : row.percentile >= 70;
      const bad =
        grouping === 'offensive' ? row.percentile <= 25 : row.percentile <= 25;
      return {
        text: `${row.ppp.toFixed(2)} PPP`,
        subtext: possVal,
        tone: good ? 'positive' : bad ? 'negative' : 'accent',
      };
    },
  };
}

export function violationCard(
  key: string,
  field: keyof NbaViolationsEntry,
  label: string,
  shortLabel: string,
  keywords = '',
  isDefault = false
): InspectorNbaKpiDef {
  return {
    key,
    layer: 'violations',
    label,
    shortLabel,
    helpKey: 'violationsTotal',
    scope: 'both',
    keywords: `infraccion violacion ${keywords}`,
    isDefaultPlayer: isDefault,
    isDefaultTeam: isDefault,
    getDisplay: (ctx) => {
      const v = getViolations(ctx);
      if (!v) return { text: '—' };
      const raw = Number(v[field]);
      if (!Number.isFinite(raw)) return { text: '—' };
      return {
        text: fmtTotOrPerFromTotals(raw, ctx, 2),
        subtext:
          ctx.statScale === 'per_game'
            ? `Total temp.: ${Math.round(raw)}`
            : `${(raw / getGp(ctx)).toFixed(2)} / PJ`,
      };
    },
  };
}

export function shotZoneCards(
  prefix: string,
  zoneKey:
    | 'restrictedArea'
    | 'paintNonRa'
    | 'midRange'
    | 'leftCorner3'
    | 'rightCorner3'
    | 'corner3'
    | 'aboveBreak3'
    | 'backcourt',
  zoneLabel: string,
  helpKey: string,
  defaults?: { pct?: boolean; fga?: boolean }
): InspectorNbaKpiDef[] {
  return [
    {
      key: `${prefix}FgPct`,
      layer: 'zones',
      label: `${zoneLabel} % (FG%)`,
      shortLabel: `${zoneLabel} %`,
      helpKey,
      scope: 'both',
      keywords: `zona tiro ${zoneLabel}`,
      isDefaultPlayer: defaults?.pct,
      isDefaultTeam: defaults?.pct,
      getDisplay: (ctx) => {
        const z = getZones(ctx)?.[zoneKey];
        if (!z) return { text: '—' };
        const vol =
          ctx.statScale === 'totals'
            ? `${z.fgmTotal ?? Math.round(z.fgm * getGp(ctx))}/${z.fgaTotal ?? Math.round(z.fga * getGp(ctx))} tot.`
            : `${z.fgm.toFixed(1)}/${z.fga.toFixed(1)} PJ`;
        return { text: `${z.fgPct.toFixed(1)}%`, subtext: vol, tone: 'accent' };
      },
    },
    {
      key: `${prefix}Fga`,
      layer: 'zones',
      label: `${zoneLabel} Intentados (FGA)`,
      shortLabel: `${zoneLabel} FGA`,
      helpKey,
      scope: 'both',
      keywords: `zona tiro fga ${zoneLabel}`,
      isDefaultPlayer: defaults?.fga,
      isDefaultTeam: defaults?.fga,
      getDisplay: (ctx) => {
        const z = getZones(ctx)?.[zoneKey];
        if (!z) return { text: '—' };
        const gp = getGp(ctx);
        const text =
          ctx.statScale === 'totals'
            ? `${z.fgaTotal ?? Math.round(z.fga * gp)}`
            : z.fga.toFixed(1);
        const sub =
          ctx.statScale === 'totals'
            ? `${z.fga.toFixed(1)} / PJ · ${z.fgPct.toFixed(1)}%`
            : `Total: ${z.fgaTotal ?? Math.round(z.fga * gp)} · ${z.fgPct.toFixed(1)}%`;
        return { text, subtext: sub };
      },
    },
    {
      key: `${prefix}Fgm`,
      layer: 'zones',
      label: `${zoneLabel} Anotados (FGM)`,
      shortLabel: `${zoneLabel} FGM`,
      helpKey,
      scope: 'both',
      keywords: `zona tiro fgm ${zoneLabel}`,
      getDisplay: (ctx) => {
        const z = getZones(ctx)?.[zoneKey];
        if (!z) return { text: '—' };
        const gp = getGp(ctx);
        const text =
          ctx.statScale === 'totals'
            ? `${z.fgmTotal ?? Math.round(z.fgm * gp)}`
            : z.fgm.toFixed(1);
        const sub =
          ctx.statScale === 'totals'
            ? `${z.fgm.toFixed(1)} / PJ`
            : `Total: ${z.fgmTotal ?? Math.round(z.fgm * gp)}`;
        return { text, subtext: sub };
      },
    },
  ];
}

