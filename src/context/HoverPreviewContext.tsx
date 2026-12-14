import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, ArrowUpRight, HeartPulse } from 'lucide-react';
import type {
  InjuriesRotationPayload,
  PlayerSummary,
  TeamSummary,
} from '../types/nba';
import {
  PlayerAvatar,
  TeamLogo,
  getTeamBrandColors,
} from '../components/NbaVisuals';
import {
  buildInjuriesLookupIndex,
  findPlayerInjury,
  getInjuryStatusVisualMeta,
  type InjuriesLookupIndex,
} from '../utils/injuriesClient';
import {
  PlayerQuickActions,
  type PlayerQuickTradePayload,
} from '../components/PlayerQuickActions';

export interface HoverPreviewEntity {
  type: 'player' | 'team' | 'auto';
  id?: string;
  name: string;
  abbr?: string;
}

export type ResolvedHoverEntity =
  | { type: 'player'; player: PlayerSummary }
  | { type: 'team'; team: TeamSummary }
  | null;

interface HoverPreviewContextValue {
  showPreview: (entity: HoverPreviewEntity, targetElement: HTMLElement) => void;
  hidePreview: () => void;
  dismissPreviewNow: () => void;
  resolveEntity: (entity: HoverPreviewEntity) => ResolvedHoverEntity;
  inspectEntity: (type: 'player' | 'team', id: string) => void;
}

const HoverPreviewContext = createContext<HoverPreviewContextValue>({
  showPreview: () => {},
  hidePreview: () => {},
  dismissPreviewNow: () => {},
  resolveEntity: () => null,
  inspectEntity: () => {},
});

const TEAM_NICKNAME_TO_ABBR: Record<string, string> = {
  hawks: 'ATL',
  'atlanta hawks': 'ATL',
  celtics: 'BOS',
  'boston celtics': 'BOS',
  nets: 'BKN',
  'brooklyn nets': 'BKN',
  hornets: 'CHA',
  'charlotte hornets': 'CHA',
  bulls: 'CHI',
  'chicago bulls': 'CHI',
  cavs: 'CLE',
  cavaliers: 'CLE',
  'cleveland cavaliers': 'CLE',
  mavs: 'DAL',
  mavericks: 'DAL',
  'dallas mavericks': 'DAL',
  nuggets: 'DEN',
  'denver nuggets': 'DEN',
  pistons: 'DET',
  'detroit pistons': 'DET',
  warriors: 'GSW',
  'golden state warriors': 'GSW',
  rockets: 'HOU',
  'houston rockets': 'HOU',
  pacers: 'IND',
  'indiana pacers': 'IND',
  clippers: 'LAC',
  'la clippers': 'LAC',
  'los angeles clippers': 'LAC',
  lakers: 'LAL',
  'los angeles lakers': 'LAL',
  grizzlies: 'MEM',
  'memphis grizzlies': 'MEM',
  heat: 'MIA',
  'miami heat': 'MIA',
  bucks: 'MIL',
  'milwaukee bucks': 'MIL',
  wolves: 'MIN',
  timberwolves: 'MIN',
  'minnesota timberwolves': 'MIN',
  pelicans: 'NOP',
  'new orleans pelicans': 'NOP',
  knicks: 'NYK',
  'new york knicks': 'NYK',
  thunder: 'OKC',
  'oklahoma city thunder': 'OKC',
  magic: 'ORL',
  'orlando magic': 'ORL',
  sixers: 'PHI',
  '76ers': 'PHI',
  'philadelphia 76ers': 'PHI',
  suns: 'PHX',
  'phoenix suns': 'PHX',
  blazers: 'POR',
  'trail blazers': 'POR',
  'portland trail blazers': 'POR',
  kings: 'SAC',
  'sacramento kings': 'SAC',
  spurs: 'SAS',
  'san antonio spurs': 'SAS',
  raptors: 'TOR',
  'toronto raptors': 'TOR',
  jazz: 'UTA',
  'utah jazz': 'UTA',
  wizards: 'WAS',
  'washington wizards': 'WAS',
};

function normalizeLookupText(raw: string): string {
  return String(raw || '')
    .replace(/^#\d{1,2}\s+/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function isFinePointerDesktop(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(pointer: fine)').matches;
}

function formatTsPct(raw?: number | null): string {
  if (raw === undefined || raw === null || !Number.isFinite(raw) || raw <= 0) {
    return '—';
  }
  const pct = raw <= 1 ? raw * 100 : raw;
  return `${pct.toFixed(1)}%`;
}

function computePlayerPreviewMetrics(player: PlayerSummary) {
  const games = player.games || [];
  const count = games.length;
  const avg = (vals: number[]) =>
    vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;

  const pts =
    typeof player.ptsAvg === 'number' && Number.isFinite(player.ptsAvg)
      ? player.ptsAvg
      : avg(games.map((g) => g.points));
  const reb =
    typeof player.rebAvg === 'number' && Number.isFinite(player.rebAvg)
      ? player.rebAvg
      : avg(games.map((g) => g.rebounds));
  const ast =
    typeof player.astAvg === 'number' && Number.isFinite(player.astAvg)
      ? player.astAvg
      : avg(games.map((g) => g.assists));
  const ts =
    typeof player.tsPct === 'number' && Number.isFinite(player.tsPct) && player.tsPct > 0
      ? player.tsPct
      : typeof player.advanced?.tsPct === 'number' && player.advanced.tsPct > 0
      ? player.advanced.tsPct
      : avg(games.map((g) => g.tsPct).filter((v) => Number.isFinite(v) && v > 0));

  // Games are ordered newest-first; take last 5 and reverse for left-to-right micro-bars
  const recentNewestFirst = games.slice(0, 5);
  const recentChrono = [...recentNewestFirst].reverse();
  const l5Pts = avg(recentNewestFirst.map((g) => g.points));
  const l5Delta =
    l5Pts !== null && pts !== null ? l5Pts - pts : null;

  return {
    gp: player.gamesPlayed ?? count,
    pts,
    reb,
    ast,
    ts,
    l5Pts,
    l5Delta,
    recentChrono,
  };
}

function computeTeamPreviewMetrics(team: TeamSummary) {
  const offRtg = team.offRtg ?? team.advanced?.offRtg ?? null;
  const defRtg = team.defRtg ?? team.advanced?.defRtg ?? null;
  const netRtg =
    team.netRtg ??
    team.advanced?.netRtg ??
    (offRtg !== null && defRtg !== null ? offRtg - defRtg : null);
  const pace = team.pace ?? team.advanced?.pace ?? null;
  const recentChrono = [...(team.games || []).slice(0, 5)].reverse();
  return {
    offRtg,
    defRtg,
    netRtg,
    pace,
    recentChrono,
    streak: team.streakCode || team.currentStreak || '',
  };
}

export function HoverPreviewProvider({
  children,
  players = [],
  teams = [],
  injuriesData = null,
  onInspectEntity,
  onOpenInDuel,
  onOpenTradeMachine,
}: {
  children: ReactNode;
  players?: PlayerSummary[];
  teams?: TeamSummary[];
  injuriesData?: InjuriesRotationPayload | null;
  onInspectEntity?: (type: 'player' | 'team', id: string) => void;
  onOpenInDuel?: (playerId: string) => void;
  onOpenTradeMachine?: (payload: PlayerQuickTradePayload) => void;
}) {
  const [activePayload, setActivePayload] = useState<{
    resolved: NonNullable<ResolvedHoverEntity>;
    rect: DOMRect;
  } | null>(null);

  const hideTimerRef = useRef<number | null>(null);
  const showTimerRef = useRef<number | null>(null);

  const injuriesIndex = useMemo(
    () => buildInjuriesLookupIndex(injuriesData),
    [injuriesData]
  );

  // Memoized O(1) lookup tables for instant hover resolution
  const lookup = useMemo(() => {
    const playerById = new Map<string, PlayerSummary>();
    const playerByNormName = new Map<string, PlayerSummary>();
    const playerByLastNameCount = new Map<string, number>();
    const playerByLastName = new Map<string, PlayerSummary>();

    for (const p of players) {
      if (p.id) playerById.set(p.id, p);
      const norm = normalizeLookupText(p.name);
      if (norm) {
        playerByNormName.set(norm, p);
        const parts = norm.split(' ');
        const last = parts[parts.length - 1];
        if (last && last.length >= 4) {
          playerByLastNameCount.set(last, (playerByLastNameCount.get(last) || 0) + 1);
          playerByLastName.set(last, p);
        }
      }
    }

    const teamById = new Map<string, TeamSummary>();
    const teamByAbbr = new Map<string, TeamSummary>();
    const teamByNormName = new Map<string, TeamSummary>();

    for (const t of teams) {
      if (t.id) teamById.set(t.id, t);
      if (t.abbreviation) {
        teamByAbbr.set(t.abbreviation.toUpperCase(), t);
      }
      const normFull = normalizeLookupText(t.name);
      if (normFull) teamByNormName.set(normFull, t);
      const normShort = normalizeLookupText(t.shortName);
      if (normShort) teamByNormName.set(normShort, t);
    }

    return {
      playerById,
      playerByNormName,
      playerByLastNameCount,
      playerByLastName,
      teamById,
      teamByAbbr,
      teamByNormName,
    };
  }, [players, teams]);

  const resolveEntity = useCallback(
    (entity: HoverPreviewEntity): ResolvedHoverEntity => {
      const normName = normalizeLookupText(entity.name);
      const abbrUpper = (entity.abbr || '').trim().toUpperCase();

      const findTeam = (): TeamSummary | null => {
        if (entity.id) {
          const byId = lookup.teamById.get(entity.id) || lookup.teamByAbbr.get(entity.id.toUpperCase());
          if (byId) return byId;
        }
        if (abbrUpper && lookup.teamByAbbr.has(abbrUpper)) {
          return lookup.teamByAbbr.get(abbrUpper) || null;
        }
        if (normName) {
          const mappedAbbr = TEAM_NICKNAME_TO_ABBR[normName];
          if (mappedAbbr && lookup.teamByAbbr.has(mappedAbbr)) {
            return lookup.teamByAbbr.get(mappedAbbr) || null;
          }
          const byNorm = lookup.teamByNormName.get(normName);
          if (byNorm) return byNorm;
          if (normName.length <= 4) {
            const byShortAbbr = lookup.teamByAbbr.get(normName.toUpperCase());
            if (byShortAbbr) return byShortAbbr;
          }
        }
        return null;
      };

      const findPlayer = (): PlayerSummary | null => {
        if (entity.id && lookup.playerById.has(entity.id)) {
          return lookup.playerById.get(entity.id) || null;
        }
        if (normName) {
          const exact = lookup.playerByNormName.get(normName);
          if (exact) return exact;
          if (lookup.playerByLastNameCount.get(normName) === 1) {
            return lookup.playerByLastName.get(normName) || null;
          }
        }
        return null;
      };

      if (entity.type === 'player') {
        const p = findPlayer();
        return p ? { type: 'player', player: p } : null;
      }
      if (entity.type === 'team') {
        const t = findTeam();
        return t ? { type: 'team', team: t } : null;
      }
      // 'auto': check exact team match first for known team names, otherwise player
      const teamMatch = findTeam();
      if (teamMatch) return { type: 'team', team: teamMatch };
      const playerMatch = findPlayer();
      if (playerMatch) return { type: 'player', player: playerMatch };
      return null;
    },
    [lookup]
  );

  const clearTimers = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (showTimerRef.current !== null) {
      window.clearTimeout(showTimerRef.current);
      showTimerRef.current = null;
    }
  }, []);

  const dismissPreviewNow = useCallback(() => {
    clearTimers();
    setActivePayload(null);
  }, [clearTimers]);

  const showPreview = useCallback(
    (entity: HoverPreviewEntity, target: HTMLElement) => {
      if (!isFinePointerDesktop()) return;
      const resolved = resolveEntity(entity);
      if (!resolved) return;

      clearTimers();
      showTimerRef.current = window.setTimeout(() => {
        if (!target.isConnected) return;
        const rect = target.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;
        setActivePayload({ resolved, rect });
      }, 180);
    },
    [clearTimers, resolveEntity]
  );

  const hidePreview = useCallback(() => {
    clearTimers();
    hideTimerRef.current = window.setTimeout(() => {
      setActivePayload(null);
    }, 125);
  }, [clearTimers]);

  const inspectEntity = useCallback(
    (type: 'player' | 'team', id: string) => {
      dismissPreviewNow();
      onInspectEntity?.(type, id);
    },
    [dismissPreviewNow, onInspectEntity]
  );

  const openInDuelFromPreview = useCallback(
    (playerId: string) => {
      dismissPreviewNow();
      onOpenInDuel?.(playerId);
    },
    [dismissPreviewNow, onOpenInDuel]
  );

  const openTradeFromPreview = useCallback(
    (payload: PlayerQuickTradePayload) => {
      dismissPreviewNow();
      onOpenTradeMachine?.(payload);
    },
    [dismissPreviewNow, onOpenTradeMachine]
  );

  // Dismiss cleanly on Escape or scrolling
  useEffect(() => {
    if (!activePayload) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dismissPreviewNow();
      }
    };
    const onScroll = () => {
      dismissPreviewNow();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [activePayload, dismissPreviewNow]);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const contextValue = useMemo<HoverPreviewContextValue>(
    () => ({
      showPreview,
      hidePreview,
      dismissPreviewNow,
      resolveEntity,
      inspectEntity,
    }),
    [showPreview, hidePreview, dismissPreviewNow, resolveEntity, inspectEntity]
  );

  return (
    <HoverPreviewContext.Provider value={contextValue}>
      {children}
      {activePayload && (
        <HoverPreviewPortal
          rect={activePayload.rect}
          resolved={activePayload.resolved}
          injuriesIndex={injuriesIndex}
          onMouseEnter={clearTimers}
          onMouseLeave={hidePreview}
          onSelect={inspectEntity}
          onOpenInDuel={onOpenInDuel ? openInDuelFromPreview : undefined}
          onOpenTradeMachine={onOpenTradeMachine ? openTradeFromPreview : undefined}
        />
      )}
    </HoverPreviewContext.Provider>
  );
}

function HoverPreviewPortal({
  rect,
  resolved,
  injuriesIndex,
  onMouseEnter,
  onMouseLeave,
  onSelect,
  onOpenInDuel,
  onOpenTradeMachine,
}: {
  rect: DOMRect;
  resolved: NonNullable<ResolvedHoverEntity>;
  injuriesIndex: InjuriesLookupIndex;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onSelect: (type: 'player' | 'team', id: string) => void;
  onOpenInDuel?: (playerId: string) => void;
  onOpenTradeMachine?: (payload: PlayerQuickTradePayload) => void;
}) {
  const cardWidth = 316;
  const estimatedHeight = 244;
  const margin = 12;

  const leftPos = Math.min(
    Math.max(margin, rect.left + rect.width / 2 - cardWidth / 2),
    window.innerWidth - cardWidth - margin
  );
  const fitsBelow = rect.bottom + estimatedHeight + margin <= window.innerHeight;
  const topPos = fitsBelow
    ? rect.bottom + 8
    : Math.max(margin, rect.top - estimatedHeight - 8);

  const brandAbbr =
    resolved.type === 'player'
      ? resolved.player.teamAbbr
      : resolved.team.abbreviation;
  const brandColors = getTeamBrandColors(brandAbbr);

  return createPortal(
    <div
      role="dialog"
      aria-label={
        resolved.type === 'player'
          ? `Previsualización de ${resolved.player.name}`
          : `Previsualización de ${resolved.team.name}`
      }
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{
        position: 'fixed',
        left: `${Math.round(leftPos)}px`,
        top: `${Math.round(topPos)}px`,
        width: `${cardWidth}px`,
        zIndex: 9999,
      }}
      className="bg-[#0D1526]/98 border border-slate-400/20 rounded-xl shadow-2xl shadow-black/60 backdrop-blur-md overflow-hidden text-slate-100 text-xs transition-opacity duration-150 motion-reduce:transition-none"
    >
      {/* Franchise Color Accent Strip */}
      <div
        aria-hidden="true"
        className="h-[3px] w-full"
        style={{
          background: `linear-gradient(90deg, ${brandColors.primary}, ${brandColors.secondary})`,
        }}
      />

      <div className="p-3.5 space-y-2.5">
        {resolved.type === 'player' ? (
          <PlayerPreviewContent
            player={resolved.player}
            injuriesIndex={injuriesIndex}
            onInspect={() => onSelect('player', resolved.player.id)}
            onOpenInDuel={onOpenInDuel}
            onOpenTradeMachine={onOpenTradeMachine}
          />
        ) : (
          <TeamPreviewContent
            team={resolved.team}
            injuriesIndex={injuriesIndex}
            onInspect={() => onSelect('team', resolved.team.id)}
            onOpenTradeMachine={onOpenTradeMachine}
          />
        )}
      </div>
    </div>,
    document.body
  );
}

function PlayerPreviewContent({
  player,
  injuriesIndex,
  onInspect,
  onOpenInDuel,
  onOpenTradeMachine,
}: {
  player: PlayerSummary;
  injuriesIndex: InjuriesLookupIndex;
  onInspect: () => void;
  onOpenInDuel?: (playerId: string) => void;
  onOpenTradeMachine?: (payload: PlayerQuickTradePayload) => void;
}) {
  const m = computePlayerPreviewMetrics(player);
  const injury = findPlayerInjury(injuriesIndex, player.id, player.name);
  const injuryMeta = injury ? getInjuryStatusVisualMeta(injury.statusCode) : null;
  const maxBarPts = Math.max(
    18,
    m.pts ?? 20,
    ...m.recentChrono.map((g) => g.points)
  );

  return (
    <>
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <PlayerAvatar
            playerId={player.id}
            name={player.name}
            headshotUrl={player.headshotUrl}
            teamAbbr={player.teamAbbr}
            showTeamBadge
            size="md"
          />
          <div className="min-w-0">
            <p className="font-display font-bold text-slate-100 truncate text-[13px] leading-tight">
              {player.name}
            </p>
            <p className="text-[11px] text-slate-400 truncate mt-0.5 font-mono tabular-nums">
              {player.teamAbbr} · {player.position || 'NBA'}
              {m.gp > 0 ? ` · ${m.gp} PJ` : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onInspect}
          className="inline-flex items-center gap-1 px-2.5 py-1 bg-orange-500 hover:bg-orange-400 text-slate-950 font-bold rounded-lg text-[11px] transition-colors whitespace-nowrap shrink-0"
        >
          <span>Ficha</span>
          <ArrowUpRight className="w-3 h-3" />
        </button>
      </div>

      {/* 4 Core Averages */}
      <div className="grid grid-cols-4 gap-1 text-center bg-[#060A13]/85 border border-slate-400/10 rounded-lg py-2 px-1.5 font-mono tabular-nums">
        <div>
          <p className="text-[10px] text-slate-400">PTS</p>
          <p className="font-bold text-slate-100 text-xs">
            {m.pts !== null ? m.pts.toFixed(1) : '—'}
          </p>
        </div>
        <div>
          <p className="text-[10px] text-slate-400">REB</p>
          <p className="font-bold text-slate-100 text-xs">
            {m.reb !== null ? m.reb.toFixed(1) : '—'}
          </p>
        </div>
        <div>
          <p className="text-[10px] text-slate-400">AST</p>
          <p className="font-bold text-slate-100 text-xs">
            {m.ast !== null ? m.ast.toFixed(1) : '—'}
          </p>
        </div>
        <div>
          <p className="text-[10px] text-slate-400">TS%</p>
          <p className="font-bold text-amber-300 text-xs">
            {formatTsPct(m.ts)}
          </p>
        </div>
      </div>

      {/* Recent L5 Form + Micro-bars */}
      {m.recentChrono.length > 0 && (
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-slate-400">
              Últimos {m.recentChrono.length} PJ (L{m.recentChrono.length})
            </p>
            <p className="font-mono tabular-nums text-[11px] text-slate-200 font-semibold">
              {m.l5Pts !== null ? `${m.l5Pts.toFixed(1)} PTS` : '—'}
              {m.l5Delta !== null && (
                <span
                  className={`ml-1.5 ${
                    m.l5Delta >= 1.5
                      ? 'text-emerald-400'
                      : m.l5Delta <= -1.5
                      ? 'text-rose-400'
                      : 'text-slate-400'
                  }`}
                >
                  ({m.l5Delta > 0 ? `+${m.l5Delta.toFixed(1)}` : m.l5Delta.toFixed(1)})
                </span>
              )}
            </p>
          </div>
          <div
            className="flex items-end gap-1 h-7 shrink-0"
            aria-label="Puntos en los últimos 5 partidos"
          >
            {m.recentChrono.map((g, idx) => {
              const pct = Math.max(16, Math.min(100, Math.round((g.points / maxBarPts) * 100)));
              const aboveAvg = m.pts !== null && g.points >= m.pts;
              return (
                <div
                  key={`${g.eventId || idx}`}
                  title={`${g.opponentAbbr}: ${g.points} PTS · ${g.rebounds} REB · ${g.assists} AST`}
                  className="flex flex-col items-center gap-0.5"
                >
                  <div className="w-3.5 h-5 flex items-end bg-slate-800/70 rounded-sm overflow-hidden">
                    <div
                      className={`w-full rounded-t-sm ${
                        aboveAvg ? 'bg-emerald-400' : 'bg-sky-400/80'
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[10.5px] font-mono tabular-nums text-slate-400 leading-none">
                    {g.points}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Injury Status Line (Zero-pill typographic strip) */}
      {injury && injuryMeta && (
        <div className="flex items-center gap-1.5 pt-1.5 border-t border-slate-400/10 text-[11px]">
          <HeartPulse className={`w-3.5 h-3.5 shrink-0 ${injuryMeta.textClass}`} />
          <span className={`font-semibold whitespace-nowrap ${injuryMeta.textClass}`}>
            {injuryMeta.fullLabel}
          </span>
          {injury.detailEs && (
            <span className="text-slate-400 truncate">
              · {injury.detailEs}
            </span>
          )}
        </div>
      )}

      {/* Quick Cross-View Actions (Duelo 1v1 & Trade Machine) */}
      {(onOpenInDuel || onOpenTradeMachine) && (
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-400/15">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 whitespace-nowrap">
            Acciones
          </span>
          <PlayerQuickActions
            variant="compact"
            playerId={player.id}
            playerName={player.name}
            teamAbbr={player.teamAbbr}
            onOpenInDuel={onOpenInDuel}
            onOpenTradeMachine={onOpenTradeMachine}
          />
        </div>
      )}
    </>
  );
}

function TeamPreviewContent({
  team,
  injuriesIndex,
  onInspect,
  onOpenTradeMachine,
}: {
  team: TeamSummary;
  injuriesIndex: InjuriesLookupIndex;
  onInspect: () => void;
  onOpenTradeMachine?: (payload: PlayerQuickTradePayload) => void;
}) {
  const m = computeTeamPreviewMetrics(team);
  const teamInjuryImpact = injuriesIndex.byTeamAbbr.get(
    team.abbreviation.toUpperCase()
  );
  const confLabel =
    team.conference === 'East'
      ? 'Este'
      : team.conference === 'West'
      ? 'Oeste'
      : team.conference;

  return (
    <>
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <TeamLogo
            abbr={team.abbreviation}
            teamId={team.id}
            logoUrl={team.logoUrl}
            size="md"
            framed
          />
          <div className="min-w-0">
            <p className="font-display font-bold text-slate-100 truncate text-[13px] leading-tight">
              {team.name}
            </p>
            <p className="text-[11px] text-slate-400 truncate mt-0.5 font-mono tabular-nums">
              {team.wins}-{team.losses} · {confLabel}
              {team.playoffSeed ? ` #${team.playoffSeed}` : ''}
              {m.streak ? ` · ${m.streak}` : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onInspect}
          className="inline-flex items-center gap-1 px-2.5 py-1 bg-orange-500 hover:bg-orange-400 text-slate-950 font-bold rounded-lg text-[11px] transition-colors whitespace-nowrap shrink-0"
        >
          <span>Equipo</span>
          <ArrowUpRight className="w-3 h-3" />
        </button>
      </div>

      {/* Team Ratings */}
      <div className="grid grid-cols-4 gap-1 text-center bg-[#060A13]/85 border border-slate-400/10 rounded-lg py-2 px-1.5 font-mono tabular-nums">
        <div>
          <p className="text-[10px] text-slate-400">OffRtg</p>
          <p className="font-bold text-slate-100 text-xs">
            {m.offRtg !== null ? m.offRtg.toFixed(1) : '—'}
          </p>
        </div>
        <div>
          <p className="text-[10px] text-slate-400">DefRtg</p>
          <p className="font-bold text-slate-100 text-xs">
            {m.defRtg !== null ? m.defRtg.toFixed(1) : '—'}
          </p>
        </div>
        <div>
          <p className="text-[10px] text-slate-400">NetRtg</p>
          <p
            className={`font-bold text-xs ${
              (m.netRtg ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {m.netRtg !== null
              ? m.netRtg > 0
                ? `+${m.netRtg.toFixed(1)}`
                : m.netRtg.toFixed(1)
              : '—'}
          </p>
        </div>
        <div>
          <p className="text-[10px] text-slate-400">Pace</p>
          <p className="font-bold text-sky-300 text-xs">
            {m.pace !== null ? m.pace.toFixed(1) : '—'}
          </p>
        </div>
      </div>

      {/* Recent L5 W/L Sequence */}
      {m.recentChrono.length > 0 && (
        <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
          <span className="text-slate-400">
            Forma L{m.recentChrono.length}
            {team.lastTenRecord ? ` · L10 ${team.lastTenRecord}` : ''}
          </span>
          <div className="flex items-center gap-1 font-mono font-bold text-[10px]">
            {m.recentChrono.map((g, idx) => {
              const won = g.result === 'W';
              return (
                <span
                  key={`${g.eventId || idx}`}
                  title={`${g.isHome ? 'vs' : '@'} ${g.opponentAbbr} (${g.pointsFor}-${g.pointsAgainst})`}
                  className={`w-5 h-5 rounded inline-flex items-center justify-center ${
                    won
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                      : 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                  }`}
                >
                  {won ? 'G' : 'P'}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Team Injuries Summary */}
      {teamInjuryImpact && teamInjuryImpact.totalInjured > 0 && (
        <div className="flex items-center gap-1.5 pt-1.5 border-t border-slate-400/10 text-[11px]">
          <HeartPulse className="w-3.5 h-3.5 shrink-0 text-rose-400" />
          <span className="font-semibold text-rose-300 whitespace-nowrap">
            {teamInjuryImpact.totalInjured}{' '}
            {teamInjuryImpact.totalInjured === 1 ? 'baja' : 'bajas'}
          </span>
          {teamInjuryImpact.injuries.length > 0 && (
            <span className="text-slate-400 truncate">
              ·{' '}
              {teamInjuryImpact.injuries
                .slice(0, 2)
                .map((p) => p.name)
                .join(', ')}
            </span>
          )}
        </div>
      )}

      {onOpenTradeMachine && (
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-400/15">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 whitespace-nowrap">
            Franquicia
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenTradeMachine({
                teamAbbr: team.abbreviation,
                playerId: '',
                playerName: '',
              });
            }}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md bg-[#EEF3F9] dark:bg-[#0B1120] hover:bg-sky-500/15 border border-[#CBD5E1] dark:border-[#1E293B] hover:border-sky-500/50 text-sky-700 dark:text-sky-300 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeftRight className="w-3 h-3 shrink-0" />
            <span>Trade Machine</span>
          </button>
        </div>
      )}
    </>
  );
}

export function useHoverPreview() {
  return useContext(HoverPreviewContext);
}

/**
 * Convenience helper for table cells & entity triggers.
 * Returns desktop hover/focus handlers with zero overhead on touch devices.
 */
export function useEntityHoverProps(entity: HoverPreviewEntity | null) {
  const { showPreview, hidePreview, dismissPreviewNow } = useHoverPreview();

  const onMouseEnter = useCallback(
    (e: ReactMouseEvent<HTMLElement>) => {
      if (!entity) return;
      showPreview(entity, e.currentTarget);
    },
    [entity, showPreview]
  );

  const onMouseLeave = useCallback(() => {
    hidePreview();
  }, [hidePreview]);

  const onFocus = useCallback(
    (e: ReactFocusEvent<HTMLElement>) => {
      if (!entity) return;
      showPreview(entity, e.currentTarget);
    },
    [entity, showPreview]
  );

  const onBlur = useCallback(() => {
    hidePreview();
  }, [hidePreview]);

  const onClick = useCallback(() => {
    dismissPreviewNow();
  }, [dismissPreviewNow]);

  return { onMouseEnter, onMouseLeave, onFocus, onBlur, onClick };
}
