import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Award,
  BookOpen,
  CalendarDays,
  Clock,
  Compass,
  CornerDownLeft,
  Crown,
  Flame,
  FlaskConical,
  Gamepad2,
  HeartPulse,
  Keyboard,
  ListOrdered,
  Loader2,
  Lock,
  Moon,
  Newspaper,
  Scale,
  Search,
  Shield,
  Sliders,
  Sparkles,
  Star,
  Sun,
  Swords,
  Trash2,
  TrendingUp,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useColorMode } from '../context/ColorModeContext';
import { useSidebarMenuConfig } from '../context/SidebarMenuConfigContext';
import type {
  ActiveSection,
  AwardCategoryId,
  ExperienceMode,
  PlayerSummary,
  SearchPlayerResult,
  TeamSummary,
} from '../types/nba';
import { mean, normalizeSearchText, round1 } from '../utils/analytics';
import type { RecentHistoryEntry } from '../utils/recentHistory';
import {
  ALL_PUBLIC_SIDEBAR_SECTION_IDS,
  getSectionDisplayLabel,
  isSectionHiddenInMenu,
  type PublicSidebarSectionId,
} from '../utils/sidebarMenuConfig';
import type { PlayerQuickTradePayload } from './PlayerQuickActions';
import { PlayerAvatar, TeamLogo } from './NbaVisuals';

const PUBLIC_SECTION_SET = new Set<string>(ALL_PUBLIC_SIDEBAR_SECTION_IDS);

const SUBVIEW_PARENT_SECTION: Record<
  | 'top10'
  | 'career_pace'
  | 'ideal_lineups'
  | 'lineup_lab'
  | 'whatif_lineups'
  | 'trade_exceptions'
  | 'sos_fatigue'
  | 'lineal_titles'
  | 'myths_reality',
  PublicSidebarSectionId
> = {
  trade_exceptions: 'contracts',
  top10: 'milestones',
  career_pace: 'milestones',
  ideal_lineups: 'lineups',
  lineup_lab: 'lineups',
  whatif_lineups: 'lineups',
  sos_fatigue: 'standings',
  lineal_titles: 'standings',
  myths_reality: 'scatter',
};

interface GlobalCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  players: PlayerSummary[];
  teams: TeamSummary[];
  watchlistIds: Set<string>;
  recentHistory?: RecentHistoryEntry[];
  onClearRecentHistory?: () => void;
  onOpenRecentGame?: (eventId: string, date: string) => void;
  onOpenTradeMachine?: (payload: PlayerQuickTradePayload) => void;
  onOpenShortcutsHelp?: () => void;
  activeSection: ActiveSection;
  experienceMode: ExperienceMode;
  onNavigateSection: (section: ActiveSection) => void;
  onNavigateAward: (category: AwardCategoryId) => void;
  onNavigateTop10?: () => void;
  onNavigateCareerPace?: () => void;
  onNavigateIdealLineups?: () => void;
  onNavigateLineupLab?: (teamId?: string) => void;
  onNavigateWhatIfLineups?: () => void;
  onNavigateTradeExceptions?: () => void;
  onNavigateSosFatigue?: () => void;
  onNavigateLinealTitles?: () => void;
  onNavigateMyths?: () => void;
  onToggleExperienceMode: () => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onOpenInComparator: (entityType: 'player' | 'team', entityId: string) => void;
  onOpenInDuel: (playerAId: string, playerBId?: string) => void;
  onImportExternalPlayer: (
    item: SearchPlayerResult
  ) => Promise<PlayerSummary | null>;
}

interface CandidatePlayerRef {
  id: string;
  name: string;
  teamAbbr: string;
  position: string;
  ptsAvg: number | null;
  rebAvg: number | null;
  astAvg: number | null;
  isExternal: boolean;
  rawExternal?: SearchPlayerResult;
}

type PaletteEntry =
  | {
      key: string;
      kind: 'vs_duel';
      playerA: CandidatePlayerRef;
      playerB: CandidatePlayerRef;
    }
  | {
      key: string;
      kind: 'section';
      sectionId: ActiveSection;
      label: string;
      subtitle: string;
      keywords: string;
      icon: typeof Compass;
    }
  | {
      key: string;
      kind: 'award';
      awardId: AwardCategoryId;
      label: string;
      subtitle: string;
      keywords: string;
    }
  | {
      key: string;
      kind: 'subview';
      subviewId:
        | 'top10'
        | 'career_pace'
        | 'ideal_lineups'
        | 'lineup_lab'
        | 'whatif_lineups'
        | 'trade_exceptions'
        | 'sos_fatigue'
        | 'lineal_titles'
        | 'myths_reality';
      label: string;
      subtitle: string;
      badgeLabel: string;
      keywords: string;
      icon: typeof Compass;
    }
  | {
      key: string;
      kind: 'action_mode';
      label: string;
      subtitle: string;
      keywords: string;
    }
  | {
      key: string;
      kind: 'action_color_mode';
      label: string;
      subtitle: string;
      keywords: string;
    }
  | {
      key: string;
      kind: 'action_shortcuts';
      label: string;
      subtitle: string;
      keywords: string;
    }
  | {
      key: string;
      kind: 'recent';
      item: RecentHistoryEntry;
    }
  | {
      key: string;
      kind: 'team';
      team: TeamSummary;
      watched: boolean;
    }
  | {
      key: string;
      kind: 'player';
      player: CandidatePlayerRef;
      watched: boolean;
    };

const SECTION_COMMANDS: Array<{
  sectionId: ActiveSection;
  label: string;
  subtitle: string;
  keywords: string;
  icon: typeof Compass;
}> = [
  {
    sectionId: 'home',
    label: 'Resumen del Día',
    subtitle: 'Portada con explosiones positivas, bajones y rupturas de hoy',
    keywords: 'inicio home portada protagonistas resumen hoy',
    icon: Compass,
  },
  {
    sectionId: 'news',
    label: 'Central de Noticias',
    subtitle: 'Actualidad NBA en español, traspasos, rumores, lesiones, hitos y previas',
    keywords: 'noticias news actualidad rumores prensa espn traspasos fichajes lesiones previas',
    icon: Newspaper,
  },
  {
    sectionId: 'games',
    label: 'Juegos NBA',
    subtitle: '¿Quién es el Jugador?, Rejilla NBA 3×3 y Quiniela de la Jornada',
    keywords: 'juegos minijuego reto diario jugador misterioso rejilla 3x3 quiniela scouting wordle grid',
    icon: Gamepad2,
  },
  {
    sectionId: 'lineups',
    label: 'Alineaciones',
    subtitle: 'Alineaciones reales (5/3/2), Quintetos Ideales por tramo y Laboratorio On/Off',
    keywords: 'quintetos alineaciones lineups parejas trios formaciones ideales laboratorio on off sinergia matriz',
    icon: Users,
  },
  {
    sectionId: 'gameday',
    label: 'Analizador de Jornadas',
    subtitle: 'Marcadores NBA, quinteto ideal de la noche e informe de partido',
    keywords: 'partidos jornada calendario resultados marcadores anoche scouting',
    icon: CalendarDays,
  },
  {
    sectionId: 'my_nba',
    label: 'Mi NBA · Favoritos',
    subtitle: 'Tu portada personal: pulso diario, equipos con bajas, jugadores con gráfica L5 y alertas',
    keywords: 'mi nba favoritos estrella watchlist equipos jugadores seguimiento pulso diario',
    icon: Star,
  },
  {
    sectionId: 'standings',
    label: 'Clasificación y Playoffs',
    subtitle: 'Clasificación Este/Oeste, Este vs Oeste, Divisiones 6×6 y Simulador Play-In/Playoffs',
    keywords: 'clasificacion standings playoffs play-in cuadro bracket simulador este oeste divisiones exportar 9:16 16:9',
    icon: ListOrdered,
  },
  {
    sectionId: 'injuries',
    label: 'Parte de Lesiones',
    subtitle: 'Bajas oficiales (Out, Dud, GTD, DTD), minutos vacantes y beneficiarios de rotación',
    keywords: 'lesiones bajas parte medico enfermeria out doubtful questionable rotacion fantasy minutos',
    icon: HeartPulse,
  },
  {
    sectionId: 'anomalies',
    label: 'Radar de Anomalías',
    subtitle: 'Rupturas de tiro exterior, minutos/uso y desviaciones Z-Score',
    keywords: 'anomalias rupturas tendencias zscore explosiones bajones',
    icon: Activity,
  },
  {
    sectionId: 'streaks',
    label: 'Rachas y Consistencia',
    subtitle: 'Buscador a medida en 38 métricas, parlays e historial 2 temporadas',
    keywords: 'rachas seguidas consistencia regularidad parlay grafico historial',
    icon: Flame,
  },
  {
    sectionId: 'duel',
    label: 'Duelo Directo 1v1',
    subtitle: 'Batalla cara a cara entre 2 jugadores con radar superpuesto de 6 ejes',
    keywords: 'duelo 1v1 batalla versus comparar jugadores cara a cara',
    icon: Swords,
  },
  {
    sectionId: 'comparator',
    label: 'Comparador de Tramos',
    subtitle: 'Enfrenta últimos 5/10 PJ, local/visitante, B2B o fechas a medida',
    keywords: 'comparador tramos ventanas fechas casa visitante b2b',
    icon: ArrowLeftRight,
  },
  {
    sectionId: 'awards',
    label: 'Premios de Temporada',
    subtitle: 'Carrera en vivo por el MVP, ROY, DPOY, MIP, 6MOY, Clutch y All-NBA',
    keywords: 'premios mvp roy dpoy mip 6moy clutch hustle quintetos all nba',
    icon: Award,
  },
  {
    sectionId: 'milestones',
    label: 'Hitos de Temporada',
    subtitle: 'Top 10 Temporada (34 métricas), En Ritmo de Récord (Career High) e histórico',
    keywords: 'hitos records lideres top 10 top10 career high ritmo record personal estadisticas triples dobles anotacion topes clutch hustle playtypes',
    icon: Trophy,
  },
  {
    sectionId: 'heroic',
    label: 'Buzzer Beaters y Game Winners',
    subtitle: 'Archivo oficial (0.0s y ≤10s), ranking clutch y contexto histórico NBA',
    keywords: 'buzzer beater game winner bb gw bocina prorroga clutch heroic tiros decisivos',
    icon: Zap,
  },
  {
    sectionId: 'teams',
    label: 'Equipos NBA',
    subtitle: 'Las 30 franquicias con OffRtg, DefRtg, NetRtg, Pace y 4 Factores',
    keywords: 'equipos franquicias clasificacion conferencias ratings',
    icon: Shield,
  },
  {
    sectionId: 'players',
    label: 'Jugadores NBA',
    subtitle: 'Explorador completo con estadísticas básicas, impacto PIE y Hustle',
    keywords: 'jugadores estadisticas puntos rebotes asistencias censo',
    icon: Users,
  },
  {
    sectionId: 'contracts',
    label: 'Contratos, Trade Machine y Centro de Fichajes',
    subtitle: 'Nóminas CBA 2026-27, simulador de traspasos, rondas futuras y cronología de fichajes y renovaciones',
    keywords: 'contratos salarios nominas cap sheet trade machine traspasos fichajes renovaciones mercado agencia libre cba apron rondas draft',
    icon: Scale,
  },
  {
    sectionId: 'glossary',
    label: 'Glosario y Guía',
    subtitle: 'Explicación clara de TS%, eFG%, USG%, NetRtg, PIE y Game Score',
    keywords: 'glosario ayuda guia formulas definiciones diccionario',
    icon: BookOpen,
  },
  {
    sectionId: 'fantasy_espn',
    label: 'Zona Privada · Asistente Fantasy',
    subtitle: 'Alineación semanal, mercado de waivers, analizador de traspasos y seguridad',
    keywords: 'admin fantasy espn traspasos trades waivers plantilla privada',
    icon: Lock,
  },
];

const AWARD_SHORTCUTS: Array<{
  awardId: AwardCategoryId;
  label: string;
  subtitle: string;
  keywords: string;
}> = [
  {
    awardId: 'mvp',
    label: 'Carrera por el MVP',
    subtitle: 'Premios de Temporada · Candidatos al Jugador Más Valioso',
    keywords: 'mvp most valuable player premio',
  },
  {
    awardId: 'roy',
    label: 'Carrera por el Rookie del Año (ROY)',
    subtitle: 'Premios de Temporada · Mejores novatos NBA',
    keywords: 'roy rookie novato año',
  },
  {
    awardId: 'dpoy',
    label: 'Carrera por el Defensor del Año (DPOY)',
    subtitle: 'Premios de Temporada · Impacto defensivo, robos y tapones',
    keywords: 'dpoy defensor año defensa',
  },
  {
    awardId: 'all_nba',
    label: 'Quintetos Ideales All-NBA (1º, 2º y 3º)',
    subtitle: 'Premios de Temporada · Corte proyectado de 65 partidos',
    keywords: 'all nba quintetos ideales equipos',
  },
];

const SUBVIEW_SHORTCUTS: Array<{
  subviewId:
    | 'top10'
    | 'career_pace'
    | 'ideal_lineups'
    | 'lineup_lab'
    | 'whatif_lineups'
    | 'trade_exceptions'
    | 'sos_fatigue'
    | 'lineal_titles'
    | 'myths_reality';
  label: string;
  subtitle: string;
  badgeLabel: string;
  keywords: string;
  icon: typeof Compass;
}> = [
  {
    subviewId: 'lineal_titles',
    label: 'Rey de la Pista y Patata Caliente — Evolución, Récords y Club Doble Título',
    subtitle: 'Clasificación · Línea temporal 2026-27, récords de reinado, equipos con ambos títulos e historial',
    badgeLabel: 'Clasificación →',
    keywords: 'rey pista patata caliente lineal titulo club doble historial evolucion racha reinado defensas',
    icon: Crown,
  },
  {
    subviewId: 'myths_reality',
    label: 'Mitos vs Realidad — Verificador Automático de Narrativas NBA',
    subtitle: 'Explorador Analítico · Radar Global y expediente completo por franquicia o jugador',
    badgeLabel: 'Explorador →',
    keywords: 'mitos realidad verificador narrativas triple suerte defensa clutch tiros libres playtypes',
    icon: Scale,
  },
  {
    subviewId: 'sos_fatigue',
    label: 'SOS y Fatiga — Dificultad del Calendario y Matriz 7d/14d/30d',
    subtitle: 'Clasificación · SOS Híbrido (%V + NetRtg + Casa/Fuera), Radar 4 Cuadrantes y alertas B2B / 3-en-4 / giras',
    badgeLabel: 'Clasificación →',
    keywords: 'sos calendario dificultad fatiga descanso b2b back to back 3-en-4 4-en-6 gira road trip radar matriz calor',
    icon: CalendarDays,
  },
  {
    subviewId: 'trade_exceptions',
    label: 'Trade Exceptions (TPE) — Inventario CBA 30 Equipos',
    subtitle: 'Contratos y Cap · Importes, caducidades, origen de traspasos y uso en Trade Machine',
    badgeLabel: 'Contratos →',
    keywords: 'trade exceptions tpe excepciones traspaso caducidad caducan cba hard cap apron contratos',
    icon: ArrowLeftRight,
  },
  {
    subviewId: 'top10',
    label: 'Top 10 Temporada — Líderes NBA (34 métricas)',
    subtitle: 'Hitos de Temporada · Tradicionales, Eficiencia, Avanzadas, Clutch, Hustle y Playtypes',
    badgeLabel: 'Hitos →',
    keywords: 'top 10 top10 lideres estadisticas puntos rebotes asistencias triples clutch hustle playtypes ranking',
    icon: ListOrdered,
  },
  {
    subviewId: 'career_pace',
    label: 'En Ritmo de Récord — Radar Career High 2026-27',
    subtitle: 'Hitos de Temporada · Jugadores superando o a las puertas de su mejor curso y topes de 1 partido',
    badgeLabel: 'Hitos →',
    keywords: 'career high ritmo record personal radar tope 1 partido mejor temporada a las puertas superando',
    icon: TrendingUp,
  },
  {
    subviewId: 'ideal_lineups',
    label: 'Quintetos Ideales por Tramo (Semana / Quincena / Mes / Temp.)',
    subtitle: 'Alineaciones · 1er y 2º Quinteto (2G · 2F · 1C) + MVP, Defensor y 6º Hombre',
    badgeLabel: 'Alineaciones →',
    keywords: 'quintetos ideales semana mes quincena tramo mejor quinteto mvp defensor sexto hombre',
    icon: Crown,
  },
  {
    subviewId: 'lineup_lab',
    label: 'Laboratorio de Quintetos y Sinergias On/Off',
    subtitle: 'Alineaciones · Constructor (2–5 jugadores), Presets, Comparador A vs B y Matriz de Parejas',
    badgeLabel: 'Alineaciones →',
    keywords: 'laboratorio quintetos sinergia sinergias on off on/off matriz parejas comparador a vs b sin lesionados presets',
    icon: FlaskConical,
  },
  {
    subviewId: 'whatif_lineups',
    label: 'Quintetos What-If — Constructor Táctico Inter-Franquicias',
    subtitle: 'Alineaciones · Combina 5 jugadores de toda la NBA, alerta Σ USG%, duelo A vs B y cruce CBA 2026–27',
    badgeLabel: 'Alineaciones →',
    keywords: 'what if whatif quinteto constructor tactico sinergia usg sobrecarga balon salario cap apron presets a vs b',
    icon: Sparkles,
  },
];

function scorePlayerMatch(p: CandidatePlayerRef, normQuery: string): number {
  if (!normQuery) return 0;
  const normName = normalizeSearchText(p.name);
  const normTeam = normalizeSearchText(p.teamAbbr);
  if (normName === normQuery) return 120;
  if (normName.startsWith(normQuery)) return 95;
  const parts = normName.split(/\s+/);
  if (parts.some((part) => part === normQuery)) return 90;
  if (parts.some((part) => part.startsWith(normQuery))) return 80;
  if (normName.includes(normQuery)) return 65;
  if (normTeam === normQuery) return 55;
  return 0;
}

export function GlobalCommandPalette({
  open,
  onClose,
  players,
  teams,
  watchlistIds,
  recentHistory = [],
  onClearRecentHistory,
  onOpenRecentGame,
  onOpenTradeMachine,
  onOpenShortcutsHelp,
  activeSection,
  experienceMode,
  onNavigateSection,
  onNavigateAward,
  onNavigateTop10,
  onNavigateCareerPace,
  onNavigateIdealLineups,
  onNavigateLineupLab,
  onNavigateWhatIfLineups,
  onNavigateTradeExceptions,
  onNavigateSosFatigue,
  onNavigateLinealTitles,
  onNavigateMyths,
  onToggleExperienceMode,
  onInspectEntity,
  onOpenInComparator,
  onOpenInDuel,
  onImportExternalPlayer,
}: GlobalCommandPaletteProps) {
  const { isLight, toggleColorMode } = useColorMode();
  const sidebarMenuConfig = useSidebarMenuConfig();
  const [query, setQuery] = useState('');

  const visibleSectionCommands = useMemo(() => {
    return SECTION_COMMANDS.filter((sec) => {
      if (!PUBLIC_SECTION_SET.has(sec.sectionId)) return true;
      return !isSectionHiddenInMenu(
        sidebarMenuConfig,
        sec.sectionId as PublicSidebarSectionId
      );
    }).map((sec) => {
      if (!PUBLIC_SECTION_SET.has(sec.sectionId)) return sec;
      const customLabel = getSectionDisplayLabel(
        sidebarMenuConfig,
        sec.sectionId as PublicSidebarSectionId,
        sec.label
      );
      if (customLabel === sec.label) return sec;
      return {
        ...sec,
        label: customLabel,
        keywords: `${sec.keywords} ${sec.label}`,
      };
    });
  }, [sidebarMenuConfig]);

  const visibleSubviewShortcuts = useMemo(() => {
    return SUBVIEW_SHORTCUTS.filter((sub) => {
      const parentSection = SUBVIEW_PARENT_SECTION[sub.subviewId];
      return !isSectionHiddenInMenu(sidebarMenuConfig, parentSection);
    });
  }, [sidebarMenuConfig]);

  const visibleAwardShortcuts = useMemo(() => {
    if (isSectionHiddenInMenu(sidebarMenuConfig, 'awards')) return [];
    return AWARD_SHORTCUTS;
  }, [sidebarMenuConfig]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [duelFighterA, setDuelFighterA] = useState<CandidatePlayerRef | null>(
    null
  );
  const [remotePlayers, setRemotePlayers] = useState<SearchPlayerResult[]>([]);
  const [remotePairCandidates, setRemotePairCandidates] = useState<
    SearchPlayerResult[]
  >([]);
  const [searchingRemote, setSearchingRemote] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setDuelFighterA(null);
      setRemotePlayers([]);
      setRemotePairCandidates([]);
      setBusyKey(null);
      const timer = window.setTimeout(() => inputRef.current?.focus(), 15);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  // Parse "Player A vs Player B" syntax
  const vsSplit = useMemo(() => {
    if (duelFighterA) return null;
    const match = query.match(/^(.+?)\s+(?:vs\.?|contra|v)\s+(.+)$/i);
    if (!match) return null;
    const left = match[1].trim();
    const right = match[2].trim();
    if (!left || !right) return null;
    return { left, right };
  }, [query, duelFighterA]);

  // Remote NBA directory search for standard query or "A vs B" query
  useEffect(() => {
    if (!open) return;

    if (vsSplit) {
      if (vsSplit.left.length < 2 && vsSplit.right.length < 2) {
        setRemotePairCandidates([]);
        return;
      }
      const ctrl = new AbortController();
      const timer = window.setTimeout(async () => {
        setSearchingRemote(true);
        try {
          const [resA, resB] = await Promise.all([
            vsSplit.left.length >= 2
              ? fetch(`/api/nba/search?q=${encodeURIComponent(vsSplit.left)}`, {
                  signal: ctrl.signal,
                })
              : Promise.resolve(null),
            vsSplit.right.length >= 2
              ? fetch(`/api/nba/search?q=${encodeURIComponent(vsSplit.right)}`, {
                  signal: ctrl.signal,
                })
              : Promise.resolve(null),
          ]);
          const jsonA = resA && resA.ok ? await resA.json() : { results: [] };
          const jsonB = resB && resB.ok ? await resB.json() : { results: [] };
          const mergedMap = new Map<string, SearchPlayerResult>();
          for (const item of [
            ...(jsonA.results || []),
            ...(jsonB.results || []),
          ]) {
            mergedMap.set(item.id, item);
          }
          setRemotePairCandidates(Array.from(mergedMap.values()));
        } catch {
          // Ignore aborted/transient network errors
        } finally {
          if (!ctrl.signal.aborted) setSearchingRemote(false);
        }
      }, 190);

      return () => {
        ctrl.abort();
        window.clearTimeout(timer);
      };
    }

    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setRemotePlayers([]);
      setSearchingRemote(false);
      return;
    }

    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchingRemote(true);
      try {
        const res = await fetch(
          `/api/nba/search?q=${encodeURIComponent(trimmed)}`,
          { signal: ctrl.signal }
        );
        if (res.ok) {
          const json = await res.json();
          setRemotePlayers(json.results || []);
        }
      } catch {
        // Ignore aborted or transient search errors
      } finally {
        if (!ctrl.signal.aborted) setSearchingRemote(false);
      }
    }, 190);

    return () => {
      ctrl.abort();
      window.clearTimeout(timer);
    };
  }, [open, query, vsSplit]);

  const localCandidates = useMemo<CandidatePlayerRef[]>(() => {
    return players.map((p) => {
      const games = p.games;
      const ptsAvg =
        games.length > 0 ? round1(mean(games.map((g) => g.points))) : null;
      const rebAvg =
        games.length > 0 ? round1(mean(games.map((g) => g.rebounds))) : null;
      const astAvg =
        games.length > 0 ? round1(mean(games.map((g) => g.assists))) : null;
      return {
        id: p.id,
        name: p.name,
        teamAbbr: p.teamAbbr,
        position: p.position || '—',
        ptsAvg,
        rebAvg,
        astAvg,
        isExternal: false,
      };
    });
  }, [players]);

  const allCandidatePool = useMemo<CandidatePlayerRef[]>(() => {
    const seen = new Set(localCandidates.map((p) => p.id));
    const extras: CandidatePlayerRef[] = [];
    for (const r of [...remotePlayers, ...remotePairCandidates]) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      extras.push({
        id: r.id,
        name: r.name,
        teamAbbr: r.teamAbbr,
        position: r.position || '—',
        ptsAvg: null,
        rebAvg: null,
        astAvg: null,
        isExternal: true,
        rawExternal: r,
      });
    }
    return [...localCandidates, ...extras];
  }, [localCandidates, remotePlayers, remotePairCandidates]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const normQ = normalizeSearchText(query.trim());
    const result: PaletteEntry[] = [];

    // 1. Pinned Fighter 1 Mode: user is picking Rival B for a 1v1 Duel!
    if (duelFighterA) {
      const candidates = allCandidatePool
        .filter((c) => c.id !== duelFighterA.id)
        .map((c) => ({
          c,
          watched: watchlistIds.has(`player:${c.id}`),
          score: normQ
            ? scorePlayerMatch(c, normQ)
            : (watchlistIds.has(`player:${c.id}`) ? 50 : 0) + (c.ptsAvg || 0),
        }))
        .filter((x) => !normQ || x.score > 0)
        .sort((a, b) => b.score - a.score || (b.c.ptsAvg || 0) - (a.c.ptsAvg || 0))
        .slice(0, 14);

      for (const item of candidates) {
        result.push({
          key: `vs-pick:${duelFighterA.id}:${item.c.id}`,
          kind: 'vs_duel',
          playerA: duelFighterA,
          playerB: item.c,
        });
      }
      return result;
    }

    // 2. Direct "A vs B" syntax resolution
    if (vsSplit) {
      const normLeft = normalizeSearchText(vsSplit.left);
      const normRight = normalizeSearchText(vsSplit.right);
      const bestLeft = [...allCandidatePool]
        .map((c) => ({ c, s: scorePlayerMatch(c, normLeft) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s || (b.c.ptsAvg || 0) - (a.c.ptsAvg || 0))[0]?.c;

      const bestRight = [...allCandidatePool]
        .filter((c) => c.id !== bestLeft?.id)
        .map((c) => ({ c, s: scorePlayerMatch(c, normRight) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s || (b.c.ptsAvg || 0) - (a.c.ptsAvg || 0))[0]?.c;

      if (bestLeft && bestRight) {
        result.push({
          key: `vs:${bestLeft.id}:${bestRight.id}`,
          kind: 'vs_duel',
          playerA: bestLeft,
          playerB: bestRight,
        });
      }
    }

    // 3. Empty query: show Recent History (up to 8) + Watchlist / Featured Players + Quick Sections
    if (!normQ) {
      const recentPlayerIds = new Set<string>();
      const recentTeamIds = new Set<string>();

      for (const recentItem of recentHistory.slice(0, 8)) {
        if (recentItem.kind === 'player') recentPlayerIds.add(recentItem.id);
        if (recentItem.kind === 'team') recentTeamIds.add(recentItem.id);
        result.push({
          key: `recent:${recentItem.key}`,
          kind: 'recent',
          item: recentItem,
        });
      }

      const watchedPlayers = localCandidates
        .filter(
          (p) =>
            watchlistIds.has(`player:${p.id}`) && !recentPlayerIds.has(p.id)
        )
        .slice(0, 5);
      const topScorers = [...localCandidates]
        .filter(
          (p) =>
            !watchlistIds.has(`player:${p.id}`) && !recentPlayerIds.has(p.id)
        )
        .sort((a, b) => (b.ptsAvg || 0) - (a.ptsAvg || 0))
        .slice(0, Math.max(0, 5 - watchedPlayers.length));

      for (const p of [...watchedPlayers, ...topScorers]) {
        result.push({
          key: `player:${p.id}`,
          kind: 'player',
          player: p,
          watched: watchlistIds.has(`player:${p.id}`),
        });
      }

      const watchedTeams = teams
        .filter(
          (t) => watchlistIds.has(`team:${t.id}`) && !recentTeamIds.has(t.id)
        )
        .slice(0, 3);
      for (const t of watchedTeams) {
        result.push({
          key: `team:${t.id}`,
          kind: 'team',
          team: t,
          watched: true,
        });
      }

      for (const sec of visibleSectionCommands) {
        if (sec.sectionId === activeSection) continue;
        result.push({
          key: `section:${sec.sectionId}`,
          kind: 'section',
          ...sec,
        });
      }

      result.push({
        key: 'action:toggle-mode',
        kind: 'action_mode',
        label:
          experienceMode === 'simple'
            ? 'Cambiar a Nivel de Detalle Avanzado'
            : 'Cambiar a Nivel de Detalle Sencillo',
        subtitle:
          experienceMode === 'simple'
            ? 'Activa Z-Scores, OffRtg/DefRtg, PIE, eFG% y métricas Hustle'
            : 'Activa explicaciones humanas directas y lectura simplificada',
        keywords: 'modo sencillo avanzado nivel detalle',
      });

      result.push({
        key: 'action:toggle-color-mode',
        kind: 'action_color_mode',
        label: isLight
          ? 'Cambiar a Modo Oscuro'
          : 'Cambiar a Modo Claro (Editorial Paper)',
        subtitle: isLight
          ? 'Vuelve al lienzo nocturno de alto contraste'
          : 'Activa fondo blanco puro y pizarra fría para lectura diurna',
        keywords: 'modo claro oscuro tema luz noche sol luna editorial paper blanco',
      });

      if (onOpenShortcutsHelp) {
        result.push({
          key: 'action:shortcuts-help',
          kind: 'action_shortcuts',
          label: 'Guía de Atajos de Teclado (?)',
          subtitle: 'Saltos G + tecla, flechas en Jornadas, pestañas de Ficha y Duelo/Trade',
          keywords: 'atajos teclado shortcuts teclas ayuda guia ?',
        });
      }

      return result;
    }

    // 4. Filtered Query across Players, Teams, Sections & Awards
    const matchingPlayers = allCandidatePool
      .map((p) => ({
        p,
        watched: watchlistIds.has(`player:${p.id}`),
        score: scorePlayerMatch(p, normQ),
      }))
      .filter((x) => x.score > 0)
      .sort(
        (a, b) =>
          b.score - a.score ||
          Number(b.watched) - Number(a.watched) ||
          Number(!b.p.isExternal) - Number(!a.p.isExternal) ||
          (b.p.ptsAvg || 0) - (a.p.ptsAvg || 0)
      )
      .slice(0, 10);

    for (const item of matchingPlayers) {
      result.push({
        key: `player:${item.p.id}`,
        kind: 'player',
        player: item.p,
        watched: item.watched,
      });
    }

    const matchingTeams = teams
      .filter((t) =>
        normalizeSearchText(
          `${t.name} ${t.abbreviation} ${t.conference}`
        ).includes(normQ)
      )
      .slice(0, 5);

    for (const t of matchingTeams) {
      result.push({
        key: `team:${t.id}`,
        kind: 'team',
        team: t,
        watched: watchlistIds.has(`team:${t.id}`),
      });
    }

    for (const sec of visibleSectionCommands) {
      if (
        normalizeSearchText(
          `${sec.label} ${sec.subtitle} ${sec.keywords}`
        ).includes(normQ)
      ) {
        result.push({
          key: `section:${sec.sectionId}`,
          kind: 'section',
          ...sec,
        });
      }
    }

    for (const sub of visibleSubviewShortcuts) {
      if (
        normalizeSearchText(
          `${sub.label} ${sub.subtitle} ${sub.keywords}`
        ).includes(normQ)
      ) {
        result.push({
          key: `subview:${sub.subviewId}`,
          kind: 'subview',
          ...sub,
        });
      }
    }

    for (const aw of visibleAwardShortcuts) {
      if (
        normalizeSearchText(
          `${aw.label} ${aw.subtitle} ${aw.keywords}`
        ).includes(normQ)
      ) {
        result.push({
          key: `award:${aw.awardId}`,
          kind: 'award',
          ...aw,
        });
      }
    }

    if (
      normalizeSearchText(
        'modo sencillo avanzado cambiar nivel detalle metricas'
      ).includes(normQ)
    ) {
      result.push({
        key: 'action:toggle-mode',
        kind: 'action_mode',
        label:
          experienceMode === 'simple'
            ? 'Cambiar a Nivel de Detalle Avanzado'
            : 'Cambiar a Nivel de Detalle Sencillo',
        subtitle: 'Alterna la visualización global de estadísticas',
        keywords: 'modo sencillo avanzado',
      });
    }

    if (
      normalizeSearchText(
        'modo claro oscuro tema luz noche sol luna editorial paper blanco dark light'
      ).includes(normQ)
    ) {
      result.push({
        key: 'action:toggle-color-mode',
        kind: 'action_color_mode',
        label: isLight
          ? 'Cambiar a Modo Oscuro'
          : 'Cambiar a Modo Claro (Editorial Paper)',
        subtitle: isLight
          ? 'Vuelve al tema oscuro original de RadarNBA'
          : 'Activa lectura diurna de alto contraste sobre papel editorial',
        keywords: 'modo claro oscuro tema luz noche sol luna editorial paper',
      });
    }

    if (
      onOpenShortcutsHelp &&
      normalizeSearchText(
        'atajos teclado shortcuts teclas ayuda guia interrogacion'
      ).includes(normQ)
    ) {
      result.push({
        key: 'action:shortcuts-help',
        kind: 'action_shortcuts',
        label: 'Guía de Atajos de Teclado (?)',
        subtitle: 'Consulta todos los atajos globales, saltos G+tecla y controles de ficha',
        keywords: 'atajos teclado shortcuts teclas ayuda guia',
      });
    }

    return result;
  }, [
    query,
    duelFighterA,
    vsSplit,
    allCandidatePool,
    localCandidates,
    teams,
    watchlistIds,
    recentHistory,
    activeSection,
    experienceMode,
    isLight,
    onOpenShortcutsHelp,
    visibleSectionCommands,
    visibleSubviewShortcuts,
    visibleAwardShortcuts,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, duelFighterA]);

  useEffect(() => {
    if (activeIndex >= entries.length && entries.length > 0) {
      setActiveIndex(entries.length - 1);
    }
  }, [activeIndex, entries.length]);

  useEffect(() => {
    if (!listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(
      `[data-palette-idx="${activeIndex}"]`
    );
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const ensurePlayerReady = async (
    p: CandidatePlayerRef
  ): Promise<string | null> => {
    if (!p.isExternal || !p.rawExternal) return p.id;
    const imported = await onImportExternalPlayer(p.rawExternal);
    return imported?.id || p.id;
  };

  const executeEntryPrimary = async (
    entry: PaletteEntry,
    modeOverride?: 'inspect' | 'duel' | 'comparator' | 'trade'
  ) => {
    if (busyKey) return;
    setBusyKey(entry.key);
    try {
      if (entry.kind === 'vs_duel') {
        const [idA, idB] = await Promise.all([
          ensurePlayerReady(entry.playerA),
          ensurePlayerReady(entry.playerB),
        ]);
        if (idA && idB) {
          onOpenInDuel(idA, idB);
          onClose();
        }
        return;
      }

      if (entry.kind === 'recent') {
        const item = entry.item;
        if (item.kind === 'game') {
          if (onOpenRecentGame) {
            onOpenRecentGame(item.eventId, item.date);
          } else {
            onNavigateSection('gameday');
          }
          onClose();
          return;
        }
        if (item.kind === 'team') {
          if (modeOverride === 'comparator') {
            onOpenInComparator('team', item.id);
          } else {
            onInspectEntity('team', item.id);
          }
          onClose();
          return;
        }
        if (modeOverride === 'duel') {
          onOpenInDuel(item.id);
        } else if (modeOverride === 'trade' && onOpenTradeMachine && item.teamAbbr) {
          onOpenTradeMachine({
            teamAbbr: item.teamAbbr,
            playerId: item.id,
            playerName: item.name,
          });
        } else if (modeOverride === 'comparator') {
          onOpenInComparator('player', item.id);
        } else {
          onInspectEntity('player', item.id);
        }
        onClose();
        return;
      }

      if (entry.kind === 'section') {
        onNavigateSection(entry.sectionId);
        onClose();
        return;
      }

      if (entry.kind === 'award') {
        onNavigateAward(entry.awardId);
        onClose();
        return;
      }

      if (entry.kind === 'subview') {
        if (entry.subviewId === 'myths_reality') {
          if (onNavigateMyths) onNavigateMyths();
          else onNavigateSection('scatter');
        } else if (entry.subviewId === 'sos_fatigue') {
          if (onNavigateSosFatigue) onNavigateSosFatigue();
          else onNavigateSection('standings');
        } else if (entry.subviewId === 'lineal_titles') {
          if (onNavigateLinealTitles) onNavigateLinealTitles();
          else onNavigateSection('standings');
        } else if (entry.subviewId === 'trade_exceptions') {
          if (onNavigateTradeExceptions) onNavigateTradeExceptions();
          else onNavigateSection('contracts');
        } else if (entry.subviewId === 'top10') {
          if (onNavigateTop10) onNavigateTop10();
          else onNavigateSection('milestones');
        } else if (entry.subviewId === 'career_pace') {
          if (onNavigateCareerPace) onNavigateCareerPace();
          else onNavigateSection('milestones');
        } else if (entry.subviewId === 'lineup_lab') {
          if (onNavigateLineupLab) onNavigateLineupLab();
          else onNavigateSection('lineups');
        } else if (entry.subviewId === 'whatif_lineups') {
          if (onNavigateWhatIfLineups) onNavigateWhatIfLineups();
          else onNavigateSection('lineups');
        } else {
          if (onNavigateIdealLineups) onNavigateIdealLineups();
          else onNavigateSection('lineups');
        }
        onClose();
        return;
      }

      if (entry.kind === 'action_mode') {
        onToggleExperienceMode();
        onClose();
        return;
      }

      if (entry.kind === 'action_color_mode') {
        toggleColorMode();
        onClose();
        return;
      }

      if (entry.kind === 'action_shortcuts') {
        onClose();
        onOpenShortcutsHelp?.();
        return;
      }

      if (entry.kind === 'team') {
        if (modeOverride === 'comparator') {
          onOpenInComparator('team', entry.team.id);
        } else {
          onInspectEntity('team', entry.team.id);
        }
        onClose();
        return;
      }

      if (entry.kind === 'player') {
        const resolvedId = await ensurePlayerReady(entry.player);
        if (!resolvedId) return;
        if (modeOverride === 'duel') {
          onOpenInDuel(resolvedId);
        } else if (modeOverride === 'trade' && onOpenTradeMachine && entry.player.teamAbbr) {
          onOpenTradeMachine({
            teamAbbr: entry.player.teamAbbr,
            playerId: resolvedId,
            playerName: entry.player.name,
          });
        } else if (modeOverride === 'comparator') {
          onOpenInComparator('player', resolvedId);
        } else {
          onInspectEntity('player', resolvedId);
        }
        onClose();
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (duelFighterA) {
        setDuelFighterA(null);
        setQuery('');
      } else {
        onClose();
      }
      return;
    }

    if (e.key === 'Backspace' && !query && duelFighterA) {
      e.preventDefault();
      setDuelFighterA(null);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (entries.length > 0) {
        setActiveIndex((prev) => (prev + 1) % entries.length);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (entries.length > 0) {
        setActiveIndex((prev) => (prev - 1 + entries.length) % entries.length);
      }
      return;
    }

    if (e.key === 'Enter' && entries[activeIndex]) {
      e.preventDefault();
      const target = entries[activeIndex];
      const isPlayerLike =
        target.kind === 'player' ||
        (target.kind === 'recent' && target.item.kind === 'player');
      const isEntityLike =
        isPlayerLike ||
        target.kind === 'team' ||
        (target.kind === 'recent' && target.item.kind === 'team');
      if (e.shiftKey && isPlayerLike) {
        void executeEntryPrimary(target, 'duel');
      } else if (e.altKey && isEntityLike) {
        void executeEntryPrimary(target, 'comparator');
      } else {
        void executeEntryPrimary(target);
      }
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Buscador global rápido RadarNBA"
      className="fixed inset-0 z-50 flex items-start justify-center pt-[6vh] sm:pt-[11vh] px-3 sm:px-4"
    >
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-2xl bg-[#0F172A] border border-[#283548] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        {/* Search Input Header */}
        <div className="px-3.5 sm:px-4 py-3 bg-[#0B1120] border-b border-[#1E293B] flex items-center gap-2.5">
          {searchingRemote || busyKey ? (
            <Loader2 className="w-4 h-4 text-orange-400 animate-spin shrink-0" />
          ) : duelFighterA ? (
            <Swords className="w-4 h-4 text-orange-400 shrink-0" />
          ) : (
            <Search className="w-4 h-4 text-orange-400 shrink-0" />
          )}

          {duelFighterA && (
            <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-orange-500/15 border border-orange-500/40 text-xs font-semibold text-orange-300 whitespace-nowrap shrink-0">
              <span>{duelFighterA.name}</span>
              <span className="text-orange-400/80 font-mono">vs</span>
              <button
                type="button"
                onClick={() => {
                  setDuelFighterA(null);
                  inputRef.current?.focus();
                }}
                aria-label="Quitar primer jugador del duelo"
                className="text-orange-300 hover:text-white"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          )}

          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              duelFighterA
                ? `Escribe el rival para enfrentar a ${duelFighterA.name}...`
                : 'Jugador, equipo, apartado o duelo directo (ej. Jokic vs Doncic)...'
            }
            className="flex-1 min-w-0 bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75"
          />

          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Limpiar búsqueda"
              className="p-1 text-slate-400 hover:text-white rounded"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 text-[11px] font-mono text-slate-400 hover:text-white bg-[#131C2E] border border-[#1E293B] rounded-md shrink-0"
          >
            Esc
          </button>
        </div>

        {/* Context Helper Strip for Direct 1v1 Duels */}
        {!duelFighterA && !vsSplit && query.trim().length === 0 && (
          <div className="px-4 py-2 bg-[#131C2E]/70 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>
              Consejo: escribe{' '}
              <strong className="font-mono text-orange-300">
                Jokic vs Doncic
              </strong>{' '}
              para abrir un Duelo 1v1 al instante.
            </span>
            <span className="hidden sm:inline font-mono text-slate-500">
              Censo oficial NBA activo
            </span>
          </div>
        )}

        {/* Results List */}
        <div
          ref={listRef}
          className="overflow-y-auto divide-y divide-[#1E293B]/60 max-h-[60vh]"
        >
          {entries.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-1.5">
              <p className="text-sm font-medium text-slate-200">
                {searchingRemote
                  ? 'Consultando directorio oficial NBA.com...'
                  : `Sin coincidencias para "${query}"`}
              </p>
              <p className="text-xs text-slate-400">
                Prueba por apellido, abreviatura de franquicia (BOS, LAL, DEN) o nombre de apartado.
              </p>
            </div>
          ) : (
            entries.map((entry, idx) => {
              const isSelected = idx === activeIndex;
              const isBusy = busyKey === entry.key;

              if (entry.kind === 'vs_duel') {
                return (
                  <div
                    key={entry.key}
                    data-palette-idx={idx}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => void executeEntryPrimary(entry)}
                    className={`px-4 py-3 cursor-pointer transition-colors flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-[#182338] border-l-2 border-l-orange-500'
                        : 'bg-[#131C2E]/50 hover:bg-[#182338]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-orange-500/15 border border-orange-500/40 flex items-center justify-center shrink-0">
                        <Swords className="w-4 h-4 text-orange-400" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-100">
                          <span className="text-orange-300">
                            {entry.playerA.name}
                          </span>
                          <span className="font-mono text-xs text-slate-500">
                            vs
                          </span>
                          <span className="text-sky-300">
                            {entry.playerB.name}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 font-mono truncate">
                          Abrir Duelo Directo 1v1 ({entry.playerA.teamAbbr} vs{' '}
                          {entry.playerB.teamAbbr})
                        </div>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-orange-500 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0">
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CornerDownLeft className="w-3.5 h-3.5" />
                      )}
                      <span>Iniciar Duelo</span>
                    </span>
                  </div>
                );
              }

              if (entry.kind === 'recent') {
                const item = entry.item;
                const isFirstRecent = idx === 0;
                const isLastRecent =
                  entries[idx + 1]?.kind !== 'recent' && idx + 1 < entries.length;
                return (
                  <div key={entry.key}>
                    {isFirstRecent && (
                      <div className="px-4 py-1.5 bg-[#0B1120]/90 border-b border-[#1E293B] flex items-center justify-between gap-2 text-[10.5px]">
                        <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-slate-400">
                          <Clock className="w-3 h-3 text-orange-400" />
                          <span>Historial reciente ({recentHistory.length})</span>
                        </span>
                        {onClearRecentHistory && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onClearRecentHistory();
                            }}
                            className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-400 transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Limpiar</span>
                          </button>
                        )}
                      </div>
                    )}

                    <div
                      data-palette-idx={idx}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => void executeEntryPrimary(entry, 'inspect')}
                      className={`px-3.5 sm:px-4 py-2.5 cursor-pointer transition-colors flex items-center justify-between gap-2.5 ${
                        isSelected ? 'bg-[#182338]' : 'hover:bg-[#131C2E]'
                      }`}
                    >
                      {item.kind === 'player' ? (
                        <>
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlayerAvatar
                              playerId={item.id}
                              name={item.name}
                              teamAbbr={item.teamAbbr}
                              showTeamBadge
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm font-semibold text-slate-100 truncate">
                                  {item.name}
                                </span>
                                {watchlistIds.has(`player:${item.id}`) && (
                                  <Star className="w-3.5 h-3.5 fill-orange-400 text-orange-400 shrink-0" />
                                )}
                              </div>
                              <div className="text-xs text-slate-400 font-mono tabular-nums truncate">
                                Jugador · {item.teamAbbr}
                                {item.subtitle ? ` · ${item.subtitle}` : ''}
                              </div>
                            </div>
                          </div>
                          <div
                            className="flex items-center gap-1.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              title={`Enviar a ${item.name} al Duelo 1v1`}
                              onClick={() =>
                                void executeEntryPrimary(entry, 'duel')
                              }
                              className="px-2 py-1 text-[11px] font-medium rounded-md bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] hover:border-orange-500/50 text-orange-300 transition-colors whitespace-nowrap"
                            >
                              <span className="inline-flex items-center gap-1">
                                <Swords className="w-3 h-3" />
                                <span className="hidden sm:inline">1v1</span>
                              </span>
                            </button>
                            {onOpenTradeMachine && item.teamAbbr && (
                              <button
                                type="button"
                                title={`Abrir a ${item.name} en Trade Machine`}
                                onClick={() =>
                                  void executeEntryPrimary(entry, 'trade')
                                }
                                className="hidden sm:inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] hover:border-sky-500/50 text-sky-300 transition-colors whitespace-nowrap"
                              >
                                <ArrowLeftRight className="w-3 h-3" />
                                <span>Trade</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                void executeEntryPrimary(entry, 'inspect')
                              }
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                                isSelected
                                  ? 'bg-orange-500 text-slate-950'
                                  : 'bg-[#131C2E] border border-[#1E293B] text-slate-200 hover:text-white'
                              }`}
                            >
                              Ficha
                            </button>
                          </div>
                        </>
                      ) : item.kind === 'team' ? (
                        <>
                          <div className="flex items-center gap-2.5 min-w-0">
                            <TeamLogo abbr={item.abbr} size="sm" framed />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm font-semibold text-slate-100 truncate">
                                  {item.name}
                                </span>
                                {watchlistIds.has(`team:${item.id}`) && (
                                  <Star className="w-3.5 h-3.5 fill-orange-400 text-orange-400 shrink-0" />
                                )}
                              </div>
                              <div className="text-xs text-slate-400 font-mono tabular-nums truncate">
                                Equipo · {item.abbr}
                                {item.subtitle ? ` · ${item.subtitle}` : ''}
                              </div>
                            </div>
                          </div>
                          <span className="text-xs font-mono text-slate-400 whitespace-nowrap shrink-0">
                            Ficha →
                          </span>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg bg-[#0B1120] border border-[#1E293B] shrink-0">
                              <TeamLogo abbr={item.awayAbbr} size="xs" />
                              <span className="text-[10px] font-mono text-slate-500">
                                @
                              </span>
                              <TeamLogo abbr={item.homeAbbr} size="xs" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-100 font-mono tabular-nums truncate">
                                {item.label}
                              </div>
                              <div className="text-xs text-slate-400 font-mono tabular-nums truncate">
                                Partido · Acta oficial{item.date ? ` · ${item.date}` : ''}
                              </div>
                            </div>
                          </div>
                          <span className="text-xs font-mono text-orange-400 whitespace-nowrap shrink-0">
                            Acta →
                          </span>
                        </>
                      )}
                    </div>

                    {isLastRecent && (
                      <div className="px-4 py-1.5 bg-[#0B1120]/90 border-t border-[#1E293B] text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                        Destacados y navegación rápida
                      </div>
                    )}
                  </div>
                );
              }

              if (entry.kind === 'player') {
                const p = entry.player;
                return (
                  <div
                    key={entry.key}
                    data-palette-idx={idx}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => void executeEntryPrimary(entry, 'inspect')}
                    className={`px-3.5 sm:px-4 py-2.5 cursor-pointer transition-colors flex items-center justify-between gap-2.5 ${
                      isSelected ? 'bg-[#182338]' : 'hover:bg-[#131C2E]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlayerAvatar
                        playerId={p.id}
                        name={p.name}
                        teamAbbr={p.teamAbbr}
                        showTeamBadge
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold text-slate-100 truncate">
                            {p.name}
                          </span>
                          {entry.watched && (
                            <Star className="w-3.5 h-3.5 fill-orange-400 text-orange-400 shrink-0" />
                          )}
                        </div>
                        <div className="text-xs text-slate-400 font-mono tabular-nums truncate">
                          {p.teamAbbr} · {p.position}
                          {p.ptsAvg !== null
                            ? ` · ${p.ptsAvg.toFixed(1)} PTS · ${(
                                p.rebAvg ?? 0
                              ).toFixed(1)} REB · ${(p.astAvg ?? 0).toFixed(
                                1
                              )} AST`
                            : ' · Directorio oficial NBA.com'}
                        </div>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        title={`Elegir rival para enfrentar a ${p.name} en Duelo 1v1`}
                        onClick={() => {
                          setDuelFighterA(p);
                          setQuery('');
                          inputRef.current?.focus();
                        }}
                        className="px-2 py-1 text-[11px] font-medium rounded-md bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] hover:border-orange-500/50 text-orange-300 transition-colors whitespace-nowrap"
                      >
                        <span className="inline-flex items-center gap-1">
                          <Swords className="w-3 h-3" />
                          <span className="hidden sm:inline">Duelo vs…</span>
                          <span className="sm:hidden">1v1</span>
                        </span>
                      </button>

                      {onOpenTradeMachine && p.teamAbbr && (
                        <button
                          type="button"
                          title={`Enviar a ${p.name} (${p.teamAbbr}) a la Trade Machine`}
                          onClick={() =>
                            void executeEntryPrimary(entry, 'trade')
                          }
                          className="hidden md:inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] hover:border-sky-500/50 text-sky-300 transition-colors whitespace-nowrap"
                        >
                          <ArrowLeftRight className="w-3 h-3" />
                          <span>Trade</span>
                        </button>
                      )}

                      <button
                        type="button"
                        title={`Comparar tramos de ${p.name}`}
                        onClick={() =>
                          void executeEntryPrimary(entry, 'comparator')
                        }
                        className="hidden sm:inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] text-slate-300 hover:text-white transition-colors whitespace-nowrap"
                      >
                        <ArrowLeftRight className="w-3 h-3 text-slate-400" />
                        <span>Tramos</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void executeEntryPrimary(entry, 'inspect')
                        }
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                          isSelected
                            ? 'bg-orange-500 text-slate-950'
                            : 'bg-[#131C2E] border border-[#1E293B] text-slate-200 hover:text-white'
                        }`}
                      >
                        {isBusy ? '...' : 'Ficha'}
                      </button>
                    </div>
                  </div>
                );
              }

              if (entry.kind === 'team') {
                const t = entry.team;
                return (
                  <div
                    key={entry.key}
                    data-palette-idx={idx}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => void executeEntryPrimary(entry, 'inspect')}
                    className={`px-3.5 sm:px-4 py-2.5 cursor-pointer transition-colors flex items-center justify-between gap-2.5 ${
                      isSelected ? 'bg-[#182338]' : 'hover:bg-[#131C2E]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <TeamLogo abbr={t.abbreviation} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold text-slate-100 truncate">
                            {t.name}
                          </span>
                          {entry.watched && (
                            <Star className="w-3.5 h-3.5 fill-orange-400 text-orange-400 shrink-0" />
                          )}
                        </div>
                        <div className="text-xs text-slate-400 font-mono tabular-nums truncate">
                          {t.abbreviation} · Conf. {t.conference} · Balance{' '}
                          {t.wins}-{t.losses}
                        </div>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          void executeEntryPrimary(entry, 'comparator')
                        }
                        className="hidden sm:inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] text-slate-300 hover:text-white transition-colors whitespace-nowrap"
                      >
                        <ArrowLeftRight className="w-3 h-3 text-slate-400" />
                        <span>Tramos</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void executeEntryPrimary(entry, 'inspect')
                        }
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                          isSelected
                            ? 'bg-orange-500 text-slate-950'
                            : 'bg-[#131C2E] border border-[#1E293B] text-slate-200 hover:text-white'
                        }`}
                      >
                        Ficha
                      </button>
                    </div>
                  </div>
                );
              }

              if (entry.kind === 'section') {
                const Icon = entry.icon;
                return (
                  <div
                    key={entry.key}
                    data-palette-idx={idx}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => void executeEntryPrimary(entry)}
                    className={`px-3.5 sm:px-4 py-2.5 cursor-pointer transition-colors flex items-center justify-between gap-3 ${
                      isSelected ? 'bg-[#182338]' : 'hover:bg-[#131C2E]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#0B1120] border border-[#1E293B] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4 text-orange-400" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 truncate">
                          {entry.label}
                        </div>
                        <div className="text-xs text-slate-400 truncate">
                          {entry.subtitle}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-mono text-slate-400 whitespace-nowrap shrink-0">
                      Ir →
                    </span>
                  </div>
                );
              }

              if (entry.kind === 'subview') {
                const Icon = entry.icon;
                return (
                  <div
                    key={entry.key}
                    data-palette-idx={idx}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => void executeEntryPrimary(entry)}
                    className={`px-3.5 sm:px-4 py-2.5 cursor-pointer transition-colors flex items-center justify-between gap-3 ${
                      isSelected ? 'bg-[#182338]' : 'hover:bg-[#131C2E]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#0B1120] border border-[#1E293B] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4 text-orange-400" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 truncate">
                          {entry.label}
                        </div>
                        <div className="text-xs text-slate-400 truncate">
                          {entry.subtitle}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-mono text-orange-400 whitespace-nowrap shrink-0">
                      {entry.badgeLabel}
                    </span>
                  </div>
                );
              }

              if (entry.kind === 'award') {
                return (
                  <div
                    key={entry.key}
                    data-palette-idx={idx}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => void executeEntryPrimary(entry)}
                    className={`px-3.5 sm:px-4 py-2.5 cursor-pointer transition-colors flex items-center justify-between gap-3 ${
                      isSelected ? 'bg-[#182338]' : 'hover:bg-[#131C2E]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#0B1120] border border-[#1E293B] flex items-center justify-center shrink-0">
                        <Award className="w-4 h-4 text-orange-400" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 truncate">
                          {entry.label}
                        </div>
                        <div className="text-xs text-slate-400 truncate">
                          {entry.subtitle}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-mono text-orange-400 whitespace-nowrap shrink-0">
                      Premios →
                    </span>
                  </div>
                );
              }

              return (
                <div
                  key={entry.key}
                  data-palette-idx={idx}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => void executeEntryPrimary(entry)}
                  className={`px-3.5 sm:px-4 py-2.5 cursor-pointer transition-colors flex items-center justify-between gap-3 ${
                    isSelected ? 'bg-[#182338]' : 'hover:bg-[#131C2E]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#0B1120] border border-[#1E293B] flex items-center justify-center shrink-0">
                      {entry.kind === 'action_color_mode' ? (
                        isLight ? (
                          <Moon className="w-4 h-4 text-sky-400" />
                        ) : (
                          <Sun className="w-4 h-4 text-amber-400" />
                        )
                      ) : entry.kind === 'action_shortcuts' ? (
                        <Keyboard className="w-4 h-4 text-orange-400" />
                      ) : (
                        <Sliders className="w-4 h-4 text-orange-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-100 truncate">
                        {entry.label}
                      </div>
                      <div className="text-xs text-slate-400 truncate">
                        {entry.subtitle}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-mono text-slate-400 whitespace-nowrap shrink-0">
                    {entry.kind === 'action_shortcuts' ? '?' : 'Aplicar'}
                  </span>
                </div>
              );
            })
          )}
        </div>

        {/* Keyboard Shortcuts Legend Footer */}
        <div className="px-4 py-2 bg-[#0B1120] border-t border-[#1E293B] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono">
            <span>
              <strong className="text-slate-300">↑↓</strong> navegar
            </span>
            <span>
              <strong className="text-slate-300">↵</strong> abrir
            </span>
            <span className="hidden sm:inline">
              <strong className="text-slate-300">Shift+↵</strong> duelo 1v1
            </span>
            <span className="hidden md:inline">
              <strong className="text-slate-300">Alt+↵</strong> tramos
            </span>
            {onOpenShortcutsHelp && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenShortcutsHelp();
                }}
                className="inline-flex items-center gap-1 text-slate-400 hover:text-orange-400 transition-colors"
              >
                <strong className="text-slate-300">?</strong> atajos
              </button>
            )}
          </div>
          <span className="font-mono text-slate-400">Ctrl+K / ⌘K</span>
        </div>
      </div>
    </div>
  );
}
