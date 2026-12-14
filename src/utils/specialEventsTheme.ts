import type {
  SpecialEventDynamicAnchors,
  SpecialEventId,
  SpecialEventOverrideConfig,
  SpecialEventOverridesMap,
  SpecialEventResolvedWindow,
  SpecialEventThemeMode,
} from '../types/nba';
import { addDaysIso, getEasternTodayIso } from './staticSchedule';

export type SpecialEventCategory =
  | 'Temporada Regular'
  | 'Copa NBA'
  | 'All-Star y Mercado'
  | 'Postemporada'
  | 'Draft';

export interface SpecialEventThemeMeta {
  id: SpecialEventId;
  shortLabel: string;
  title: string;
  subtitle: string;
  category: SpecialEventCategory;
  calendarWindowLabel: string;
  autoRuleDescription: string;
  visualChangesSummary: string;
  /** Higher value wins when two active events overlap on the same ET date */
  priority: number;
  /** Subtle 2px top accent hairline gradient */
  hairlineClass: string;
  /** Dark mode banner surface & accent styling */
  darkBannerClass: string;
  darkTitleClass: string;
  darkSubtitleClass: string;
  darkMetaClass: string;
  darkIconFrameClass: string;
  /** Light (Editorial Paper) banner surface & accent styling */
  lightBannerClass: string;
  lightTitleClass: string;
  lightSubtitleClass: string;
  lightMetaClass: string;
  lightIconFrameClass: string;
}

export const SPECIAL_EVENT_IDS: readonly SpecialEventId[] = [
  'opening_night',
  'global_games',
  'nba_cup',
  'christmas_day',
  'mlk_day',
  'rivals_week',
  'pioneers_classic',
  'trade_deadline',
  'presidents_day',
  'all_star',
  'play_in',
  'playoffs',
  'draft_lottery',
  'conf_finals',
  'nba_finals',
  'nba_draft',
] as const;

const SPECIAL_EVENT_ID_SET = new Set<string>(SPECIAL_EVENT_IDS);

export const ISO_DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Official 2026-27 NBA calendar fallback anchors (Eastern Time).
 * Live NBA schedule/snapshot anchors override these dynamically whenever available,
 * and Admin per-event overrides have the highest precedence.
 */
export const DEFAULT_2026_27_ANCHORS: {
  seasonLabel: string;
  openingNightDate: string;
  regularSeasonEndDate: string;
  nbaCupFinalDate: string;
  globalGamesDates: string[];
  playInStartDate: string;
  playInEndDate: string;
  confSemisEndDate: string;
  confFinalsEndDate: string;
  nbaFinalsEndDate: string;
  allStarStartDate: string;
  allStarEndDate: string;
} = {
  seasonLabel: '2026-27',
  openingNightDate: '2026-10-20',
  regularSeasonEndDate: '2027-04-11',
  nbaCupFinalDate: '2026-12-11',
  globalGamesDates: ['2026-11-07', '2027-01-14', '2027-01-17'],
  playInStartDate: '2027-04-13',
  playInEndDate: '2027-04-16',
  confSemisEndDate: '2027-05-17',
  confFinalsEndDate: '2027-05-31',
  nbaFinalsEndDate: '2027-06-20',
  allStarStartDate: '2027-02-19',
  allStarEndDate: '2027-02-21',
};

export const SPECIAL_EVENTS_CATALOG: Record<SpecialEventId, SpecialEventThemeMeta> = {
  opening_night: {
    id: 'opening_night',
    shortLabel: 'Opening Night',
    title: 'NBA Opening Night · Inicio de Temporada',
    subtitle: 'Arranca la temporada 2026-27 · Entrega de anillos y salto inicial oficial',
    category: 'Temporada Regular',
    calendarWindowLabel: '20 oct 2026 (ET)',
    autoRuleDescription: 'Solo el día de inauguración (detectado desde el calendario NBA)',
    visualChangesSummary:
      'Banner inaugural naranja/oro + línea superior 2 px + balón de salto inicial en Pixel Art junto al logo',
    priority: 86,
    hairlineClass: 'bg-gradient-to-r from-orange-500 via-amber-300 to-orange-500',
    darkBannerClass:
      'bg-[#161A29] border-orange-400/45 shadow-[0_4px_20px_-8px_rgba(249,115,22,0.35)]',
    darkTitleClass: 'text-orange-300',
    darkSubtitleClass: 'text-slate-200',
    darkMetaClass: 'text-orange-200/80',
    darkIconFrameClass: 'bg-orange-500/12 border-orange-400/35',
    lightBannerClass: 'bg-[#FFF9F2] border-orange-500/45 shadow-sm',
    lightTitleClass: 'text-orange-950',
    lightSubtitleClass: 'text-slate-800',
    lightMetaClass: 'text-orange-800',
    lightIconFrameClass: 'bg-orange-100 border-orange-400/60',
  },
  global_games: {
    id: 'global_games',
    shortLabel: 'NBA Global Games',
    title: 'NBA Global Games · Europa y México',
    subtitle: 'Jornada internacional oficial de temporada regular en CDMX, París y Mánchester',
    category: 'Temporada Regular',
    calendarWindowLabel: '7 nov · 14 ene · 17 ene (ET)',
    autoRuleDescription: 'Solo los días exactos de partidos internacionales (CDMX, París y Mánchester)',
    visualChangesSummary:
      'Banner azul océano/esmeralda + línea superior 2 px + globo terráqueo NBA en Pixel Art junto al logo',
    priority: 81,
    hairlineClass: 'bg-gradient-to-r from-sky-500 via-emerald-400 to-cyan-500',
    darkBannerClass:
      'bg-[#101C2B] border-cyan-400/40 shadow-[0_4px_20px_-8px_rgba(6,182,212,0.32)]',
    darkTitleClass: 'text-cyan-300',
    darkSubtitleClass: 'text-slate-200',
    darkMetaClass: 'text-cyan-200/80',
    darkIconFrameClass: 'bg-cyan-500/12 border-cyan-400/35',
    lightBannerClass: 'bg-[#F3FAFC] border-cyan-600/40 shadow-sm',
    lightTitleClass: 'text-cyan-950',
    lightSubtitleClass: 'text-slate-800',
    lightMetaClass: 'text-cyan-800',
    lightIconFrameClass: 'bg-cyan-100 border-cyan-500/55',
  },
  nba_cup: {
    id: 'nba_cup',
    shortLabel: 'Final NBA Cup',
    title: 'Final de la NBA Cup',
    subtitle: 'Partido por el título de Copa · Encuentro especial fuera de la clasificación regular',
    category: 'Copa NBA',
    calendarWindowLabel: 'D-1 a D+1 del partido (ET)',
    autoRuleDescription:
      'Desde el día anterior (previa) hasta el día siguiente a la Final NBA Cup (detectado por partido 006)',
    visualChangesSummary:
      'Banner dorado campeonato + línea superior 2 px oro + trofeo NBA Cup en Pixel Art junto al logo',
    priority: 90,
    hairlineClass: 'bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-500',
    darkBannerClass:
      'bg-[#131A2B] border-amber-400/40 shadow-[0_4px_20px_-8px_rgba(245,158,11,0.35)]',
    darkTitleClass: 'text-amber-300',
    darkSubtitleClass: 'text-slate-200',
    darkMetaClass: 'text-amber-200/80',
    darkIconFrameClass: 'bg-amber-500/12 border-amber-400/35',
    lightBannerClass: 'bg-[#FFFDF5] border-amber-500/45 shadow-sm',
    lightTitleClass: 'text-amber-900',
    lightSubtitleClass: 'text-slate-800',
    lightMetaClass: 'text-amber-800',
    lightIconFrameClass: 'bg-amber-100 border-amber-400/60',
  },
  christmas_day: {
    id: 'christmas_day',
    shortLabel: 'NBA on Christmas Day',
    title: 'NBA on Christmas Day',
    subtitle: 'Maratón tradicional del 25 de diciembre con los duelos estrella de la liga',
    category: 'Temporada Regular',
    calendarWindowLabel: '25 dic (ET)',
    autoRuleDescription: 'Solo durante el 25 de diciembre (ET)',
    visualChangesSummary:
      'Banner festivo rojo carmesí/abeto + línea superior 2 px navideña + árbol con balón NBA en Pixel Art',
    priority: 88,
    hairlineClass: 'bg-gradient-to-r from-rose-600 via-emerald-400 to-rose-600',
    darkBannerClass:
      'bg-[#181523] border-rose-400/45 shadow-[0_4px_20px_-8px_rgba(225,29,72,0.35)]',
    darkTitleClass: 'text-rose-300',
    darkSubtitleClass: 'text-slate-200',
    darkMetaClass: 'text-emerald-300/85',
    darkIconFrameClass: 'bg-emerald-500/12 border-rose-400/35',
    lightBannerClass: 'bg-[#FFF7F8] border-rose-500/45 shadow-sm',
    lightTitleClass: 'text-rose-950',
    lightSubtitleClass: 'text-slate-800',
    lightMetaClass: 'text-emerald-800',
    lightIconFrameClass: 'bg-emerald-100 border-rose-400/60',
  },
  mlk_day: {
    id: 'mlk_day',
    shortLabel: 'MLK Day',
    title: 'NBA Martin Luther King Jr. Day',
    subtitle: 'Jornada conmemorativa de legado, igualdad y baloncesto desde mediodía (ET)',
    category: 'Temporada Regular',
    calendarWindowLabel: '18 ene 2027 (ET)',
    autoRuleDescription: 'Solo durante el día oficial de Martin Luther King Jr. (tercer lunes de enero)',
    visualChangesSummary:
      'Banner conmemorativo oro cálido/obsidiana + línea superior 2 px + antorcha de legado en Pixel Art',
    priority: 84,
    hairlineClass: 'bg-gradient-to-r from-amber-600 via-yellow-200 to-stone-400',
    darkBannerClass:
      'bg-[#17161F] border-amber-300/40 shadow-[0_4px_20px_-8px_rgba(217,119,6,0.3)]',
    darkTitleClass: 'text-amber-200',
    darkSubtitleClass: 'text-slate-200',
    darkMetaClass: 'text-amber-300/80',
    darkIconFrameClass: 'bg-amber-400/12 border-amber-300/35',
    lightBannerClass: 'bg-[#FCFBF7] border-amber-600/40 shadow-sm',
    lightTitleClass: 'text-stone-900',
    lightSubtitleClass: 'text-stone-700',
    lightMetaClass: 'text-amber-800',
    lightIconFrameClass: 'bg-amber-100 border-amber-500/55',
  },
  rivals_week: {
    id: 'rivals_week',
    shortLabel: 'NBA Rivals Week',
    title: 'NBA Rivals Week',
    subtitle: 'Semana de rivalidades históricas y duelos directos de alta tensión en toda la liga',
    category: 'Temporada Regular',
    calendarWindowLabel: '26 – 30 ene 2027 (ET)',
    autoRuleDescription: 'Ventana oficial de la semana de rivalidades NBA (26 a 30 de enero 2027)',
    visualChangesSummary:
      'Banner de choque carmesí/cobalto + línea superior 2 px eléctrica + rayo de rivalidad en Pixel Art',
    priority: 78,
    hairlineClass: 'bg-gradient-to-r from-rose-500 via-amber-300 to-blue-500',
    darkBannerClass:
      'bg-[#17162A] border-rose-400/40 shadow-[0_4px_20px_-8px_rgba(244,63,94,0.32)]',
    darkTitleClass: 'text-rose-300',
    darkSubtitleClass: 'text-slate-200',
    darkMetaClass: 'text-sky-300/85',
    darkIconFrameClass: 'bg-rose-500/12 border-sky-400/35',
    lightBannerClass: 'bg-[#FDF7FA] border-rose-500/40 shadow-sm',
    lightTitleClass: 'text-rose-950',
    lightSubtitleClass: 'text-slate-800',
    lightMetaClass: 'text-blue-800',
    lightIconFrameClass: 'bg-rose-100 border-blue-400/55',
  },
  pioneers_classic: {
    id: 'pioneers_classic',
    shortLabel: 'NBA Pioneers Classic',
    title: 'NBA Pioneers Classic',
    subtitle: 'Homenaje anual a los pioneros afroamericanos de la NBA en el arranque de febrero',
    category: 'Temporada Regular',
    calendarWindowLabel: '3 feb 2027 (ET)',
    autoRuleDescription: 'Solo durante el día del NBA Pioneers Classic (3 de febrero 2027)',
    visualChangesSummary:
      'Banner vintage bronce/crema + línea superior 2 px clásica + balón retro de cuero y laurel en Pixel Art',
    priority: 83,
    hairlineClass: 'bg-gradient-to-r from-amber-700 via-orange-300 to-amber-700',
    darkBannerClass:
      'bg-[#1A161D] border-amber-500/45 shadow-[0_4px_20px_-8px_rgba(180,83,9,0.32)]',
    darkTitleClass: 'text-amber-300',
    darkSubtitleClass: 'text-stone-200',
    darkMetaClass: 'text-amber-200/80',
    darkIconFrameClass: 'bg-amber-600/15 border-amber-400/40',
    lightBannerClass: 'bg-[#FBF8F3] border-amber-700/40 shadow-sm',
    lightTitleClass: 'text-amber-950',
    lightSubtitleClass: 'text-stone-800',
    lightMetaClass: 'text-amber-900',
    lightIconFrameClass: 'bg-amber-100 border-amber-600/50',
  },
  trade_deadline: {
    id: 'trade_deadline',
    shortLabel: 'NBA Trade Deadline',
    title: 'NBA Trade Deadline · Cierre de Mercado',
    subtitle: 'Última jornada oficial de traspasos de la temporada 2026-27 (cierre 15:00 ET)',
    category: 'All-Star y Mercado',
    calendarWindowLabel: '11 feb 2027 (ET)',
    autoRuleDescription: 'Solo durante el día oficial del cierre de mercado NBA (11 de febrero 2027)',
    visualChangesSummary:
      'Banner de alerta ámbar/acero + línea superior 2 px + reloj de arena y flechas de traspaso en Pixel Art',
    priority: 85,
    hairlineClass: 'bg-gradient-to-r from-amber-500 via-orange-400 to-slate-400',
    darkBannerClass:
      'bg-[#171B26] border-amber-400/45 shadow-[0_4px_20px_-8px_rgba(245,158,11,0.32)]',
    darkTitleClass: 'text-amber-300',
    darkSubtitleClass: 'text-slate-200',
    darkMetaClass: 'text-amber-200/85',
    darkIconFrameClass: 'bg-amber-500/14 border-amber-400/40',
    lightBannerClass: 'bg-[#FFFBF2] border-amber-600/45 shadow-sm',
    lightTitleClass: 'text-amber-950',
    lightSubtitleClass: 'text-slate-800',
    lightMetaClass: 'text-amber-900',
    lightIconFrameClass: 'bg-amber-100 border-amber-500/60',
  },
  presidents_day: {
    id: 'presidents_day',
    shortLabel: "NBA on Presidents' Day",
    title: "NBA on Presidents' Day",
    subtitle: 'Cartelera festiva del tercer lunes de febrero rumbo al tramo decisivo del curso',
    category: 'Temporada Regular',
    calendarWindowLabel: '15 feb 2027 (ET)',
    autoRuleDescription: "Solo durante el Presidents' Day (tercer lunes de febrero)",
    visualChangesSummary:
      'Banner institucional azul marino/rojo/estrella + línea superior 2 px + insignia estrellada en Pixel Art',
    priority: 82,
    hairlineClass: 'bg-gradient-to-r from-blue-600 via-slate-100 to-rose-600',
    darkBannerClass:
      'bg-[#11192C] border-blue-400/45 shadow-[0_4px_20px_-8px_rgba(37,99,235,0.32)]',
    darkTitleClass: 'text-blue-200',
    darkSubtitleClass: 'text-slate-200',
    darkMetaClass: 'text-rose-300/85',
    darkIconFrameClass: 'bg-blue-500/15 border-blue-400/40',
    lightBannerClass: 'bg-[#F5F8FF] border-blue-600/40 shadow-sm',
    lightTitleClass: 'text-blue-950',
    lightSubtitleClass: 'text-slate-800',
    lightMetaClass: 'text-rose-800',
    lightIconFrameClass: 'bg-blue-100 border-blue-500/55',
  },
  all_star: {
    id: 'all_star',
    shortLabel: 'NBA All-Star 2027',
    title: 'NBA All-Star 2027 · Phoenix',
    subtitle: 'Fin de semana de las estrellas en Arizona · Rising Stars, Concursos y All-Star Game',
    category: 'All-Star y Mercado',
    calendarWindowLabel: '19 – 21 feb 2027 (ET)',
    autoRuleDescription:
      'Fin de semana oficial All-Star 2027 (19 a 21 de febrero, sincronizable con partido 003)',
    visualChangesSummary:
      'Banner desierto turquesa/atardecer + línea superior 2 px Arizona + estrella All-Star en Pixel Art',
    priority: 80,
    hairlineClass: 'bg-gradient-to-r from-teal-400 via-orange-400 to-amber-300',
    darkBannerClass:
      'bg-[#111D29] border-teal-400/45 shadow-[0_4px_20px_-8px_rgba(20,184,166,0.34)]',
    darkTitleClass: 'text-teal-300',
    darkSubtitleClass: 'text-slate-100',
    darkMetaClass: 'text-amber-300/85',
    darkIconFrameClass: 'bg-teal-500/14 border-orange-400/40',
    lightBannerClass: 'bg-[#F3FCFA] border-teal-600/45 shadow-sm',
    lightTitleClass: 'text-teal-950',
    lightSubtitleClass: 'text-slate-800',
    lightMetaClass: 'text-orange-800',
    lightIconFrameClass: 'bg-teal-100 border-teal-500/55',
  },
  play_in: {
    id: 'play_in',
    shortLabel: 'NBA Play-In',
    title: 'NBA Play-In Tournament',
    subtitle: 'Eliminatorias a vida o muerte por los últimos billetes de Playoffs en Este y Oeste',
    category: 'Postemporada',
    calendarWindowLabel: '13 – 16 abr 2027 (ET)',
    autoRuleDescription:
      'Días oficiales del Torneo Play-In (detectados desde partidos 005; prioridad sobre Playoffs mientras dure)',
    visualChangesSummary:
      'Banner violeta/naranja de eliminatoria + línea superior 2 px + cuadro Play-In en Pixel Art',
    priority: 75,
    hairlineClass: 'bg-gradient-to-r from-violet-500 via-fuchsia-400 to-orange-500',
    darkBannerClass:
      'bg-[#17152B] border-violet-400/45 shadow-[0_4px_20px_-8px_rgba(139,92,246,0.34)]',
    darkTitleClass: 'text-violet-300',
    darkSubtitleClass: 'text-slate-200',
    darkMetaClass: 'text-orange-300/85',
    darkIconFrameClass: 'bg-violet-500/14 border-violet-400/40',
    lightBannerClass: 'bg-[#F9F6FF] border-violet-600/40 shadow-sm',
    lightTitleClass: 'text-violet-950',
    lightSubtitleClass: 'text-slate-800',
    lightMetaClass: 'text-violet-800',
    lightIconFrameClass: 'bg-violet-100 border-violet-500/55',
  },
  playoffs: {
    id: 'playoffs',
    shortLabel: 'Playoffs NBA',
    title: 'Playoffs NBA · Postemporada',
    subtitle: 'Series al mejor de 7 partidos · Desde el cierre de Regular Season hasta Semifinales',
    category: 'Postemporada',
    calendarWindowLabel: 'Fin RS → Semis +1d (ET)',
    autoRuleDescription:
      'Desde el día siguiente al fin de Temporada Regular hasta el día siguiente al cierre de Semifinales de Conferencia',
    visualChangesSummary:
      'Banner naranja fuego/acero + línea superior 2 px postemporada + balón y red en Pixel Art junto al logo',
    priority: 50,
    hairlineClass: 'bg-gradient-to-r from-orange-500 via-amber-400 to-rose-500',
    darkBannerClass:
      'bg-[#13192B] border-orange-400/40 shadow-[0_4px_20px_-8px_rgba(249,115,22,0.32)]',
    darkTitleClass: 'text-orange-300',
    darkSubtitleClass: 'text-slate-200',
    darkMetaClass: 'text-orange-200/80',
    darkIconFrameClass: 'bg-orange-500/12 border-orange-400/35',
    lightBannerClass: 'bg-[#FFF9F5] border-orange-500/40 shadow-sm',
    lightTitleClass: 'text-orange-900',
    lightSubtitleClass: 'text-slate-800',
    lightMetaClass: 'text-orange-800',
    lightIconFrameClass: 'bg-orange-100 border-orange-400/60',
  },
  draft_lottery: {
    id: 'draft_lottery',
    shortLabel: 'NBA Draft Lottery',
    title: 'NBA Draft Lottery 2027',
    subtitle: 'Sorteo oficial del orden del Draft · Quién se lleva el pick #1 de 2027',
    category: 'Draft',
    calendarWindowLabel: '16 may 2027 (ET)',
    autoRuleDescription: 'Solo durante el día oficial del sorteo de la Lotería del Draft (editable en Admin)',
    visualChangesSummary:
      'Banner esmeralda/oro de sorteo + línea superior 2 px + bolas de lotería en Pixel Art junto al logo',
    priority: 92,
    hairlineClass: 'bg-gradient-to-r from-emerald-500 via-yellow-300 to-emerald-500',
    darkBannerClass:
      'bg-[#101E24] border-emerald-400/45 shadow-[0_4px_20px_-8px_rgba(16,185,129,0.34)]',
    darkTitleClass: 'text-emerald-300',
    darkSubtitleClass: 'text-slate-200',
    darkMetaClass: 'text-amber-300/85',
    darkIconFrameClass: 'bg-emerald-500/14 border-emerald-400/40',
    lightBannerClass: 'bg-[#F2FBF6] border-emerald-600/40 shadow-sm',
    lightTitleClass: 'text-emerald-950',
    lightSubtitleClass: 'text-slate-800',
    lightMetaClass: 'text-emerald-800',
    lightIconFrameClass: 'bg-emerald-100 border-emerald-500/55',
  },
  conf_finals: {
    id: 'conf_finals',
    shortLabel: 'Finales de Conferencia',
    title: 'Finales de Conferencia NBA',
    subtitle: 'Este vs Oeste · Dos billetes hacia las Finales NBA',
    category: 'Postemporada',
    calendarWindowLabel: 'Semis +1d → Fin Conf +1d (ET)',
    autoRuleDescription:
      'Desde el día siguiente al fin de Semifinales hasta el día siguiente al cierre de las Finales de Conferencia',
    visualChangesSummary:
      'Banner heráldico cobalto/carmesí + línea superior 2 px Este/Oeste + escudo dividido en Pixel Art',
    priority: 65,
    hairlineClass: 'bg-gradient-to-r from-sky-500 via-amber-300 to-rose-500',
    darkBannerClass:
      'bg-[#121A2D] border-sky-400/40 shadow-[0_4px_20px_-8px_rgba(56,189,248,0.28)]',
    darkTitleClass: 'text-sky-300',
    darkSubtitleClass: 'text-slate-200',
    darkMetaClass: 'text-slate-300',
    darkIconFrameClass: 'bg-sky-500/12 border-sky-400/35',
    lightBannerClass: 'bg-[#F5FAFF] border-sky-500/40 shadow-sm',
    lightTitleClass: 'text-sky-900',
    lightSubtitleClass: 'text-slate-800',
    lightMetaClass: 'text-sky-800',
    lightIconFrameClass: 'bg-sky-100 border-sky-400/60',
  },
  nba_finals: {
    id: 'nba_finals',
    shortLabel: 'Finales NBA',
    title: 'Finales NBA · Trofeo Larry O’Brien',
    subtitle: 'La serie definitiva por el anillo y celebración del campeón durante 7 días',
    category: 'Postemporada',
    calendarWindowLabel: 'Fin Conf +1d → Fin Temp +7d (ET)',
    autoRuleDescription:
      'Desde el día siguiente al cierre de Finales de Conferencia hasta 7 días después de terminar la temporada',
    visualChangesSummary:
      'Banner oro campeonato + línea superior 2 px dorada + trofeo Larry O’Brien en Pixel Art junto al logo',
    priority: 70,
    hairlineClass: 'bg-gradient-to-r from-yellow-400 via-amber-200 to-yellow-500',
    darkBannerClass:
      'bg-[#161926] border-yellow-400/45 shadow-[0_4px_22px_-8px_rgba(250,204,21,0.38)]',
    darkTitleClass: 'text-yellow-300',
    darkSubtitleClass: 'text-slate-100',
    darkMetaClass: 'text-yellow-200/85',
    darkIconFrameClass: 'bg-yellow-400/12 border-yellow-400/40',
    lightBannerClass: 'bg-[#FFFDF2] border-yellow-600/45 shadow-sm',
    lightTitleClass: 'text-yellow-950',
    lightSubtitleClass: 'text-slate-800',
    lightMetaClass: 'text-yellow-900',
    lightIconFrameClass: 'bg-yellow-100 border-yellow-500/60',
  },
  nba_draft: {
    id: 'nba_draft',
    shortLabel: 'NBA Draft 2027',
    title: 'NBA Draft 2027 · Noche del Futuro',
    subtitle: 'Elección oficial de la nueva generación de promesas que aterrizan en la NBA',
    category: 'Draft',
    calendarWindowLabel: '24 jun 2027 (ET)',
    autoRuleDescription: 'Solo durante el día oficial del NBA Draft 2027 (prioridad puntual durante ese día)',
    visualChangesSummary:
      'Banner azul noche/plata-oro + línea superior 2 px gala + gorra oficial del Draft en Pixel Art',
    priority: 95,
    hairlineClass: 'bg-gradient-to-r from-indigo-500 via-amber-300 to-sky-400',
    darkBannerClass:
      'bg-[#11172B] border-indigo-400/45 shadow-[0_4px_20px_-8px_rgba(99,102,241,0.35)]',
    darkTitleClass: 'text-indigo-200',
    darkSubtitleClass: 'text-slate-200',
    darkMetaClass: 'text-amber-300/85',
    darkIconFrameClass: 'bg-indigo-500/15 border-indigo-400/40',
    lightBannerClass: 'bg-[#F5F7FF] border-indigo-600/40 shadow-sm',
    lightTitleClass: 'text-indigo-950',
    lightSubtitleClass: 'text-slate-800',
    lightMetaClass: 'text-indigo-800',
    lightIconFrameClass: 'bg-indigo-100 border-indigo-500/55',
  },
};

export function isSpecialEventId(value: unknown): value is SpecialEventId {
  return typeof value === 'string' && SPECIAL_EVENT_ID_SET.has(value);
}

export function isSpecialEventThemeMode(value: unknown): value is SpecialEventThemeMode {
  return value === 'auto' || value === 'off' || isSpecialEventId(value);
}

export function isValidIsoDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE_ONLY_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function sanitizeSpecialEventOverrides(raw: unknown): SpecialEventOverridesMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const input = raw as Record<string, unknown>;
  const clean: SpecialEventOverridesMap = {};

  for (const id of SPECIAL_EVENT_IDS) {
    const entry = input[id];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const normalized: SpecialEventOverrideConfig = {};
    if (typeof obj.enabled === 'boolean') {
      normalized.enabled = obj.enabled;
    }
    const startOk = isValidIsoDateOnly(obj.startDate) ? obj.startDate : null;
    const endOk = isValidIsoDateOnly(obj.endDate) ? obj.endDate : null;
    if (startOk && endOk) {
      normalized.startDate = startOk <= endOk ? startOk : endOk;
      normalized.endDate = startOk <= endOk ? endOk : startOk;
    } else if (startOk) {
      normalized.startDate = startOk;
      normalized.endDate = startOk;
    } else if (endOk) {
      normalized.startDate = endOk;
      normalized.endDate = endOk;
    }
    if (
      normalized.enabled !== undefined ||
      normalized.startDate !== undefined ||
      normalized.endDate !== undefined
    ) {
      clean[id] = normalized;
    }
  }
  return clean;
}

export function sanitizeSpecialEventDynamicAnchors(
  raw: unknown
): SpecialEventDynamicAnchors | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const optDate = (v: unknown): string | null | undefined =>
    isValidIsoDateOnly(v) ? v : v === null ? null : undefined;
  const globalGamesDates = Array.isArray(obj.globalGamesDates)
    ? Array.from(
        new Set(obj.globalGamesDates.filter((d): d is string => isValidIsoDateOnly(d)))
      ).sort()
    : undefined;

  return {
    seasonLabel:
      typeof obj.seasonLabel === 'string' && obj.seasonLabel.trim()
        ? obj.seasonLabel.trim()
        : DEFAULT_2026_27_ANCHORS.seasonLabel,
    openingNightDate: optDate(obj.openingNightDate),
    regularSeasonEndDate: optDate(obj.regularSeasonEndDate),
    nbaCupFinalDate: optDate(obj.nbaCupFinalDate),
    globalGamesDates:
      globalGamesDates && globalGamesDates.length > 0 ? globalGamesDates : undefined,
    playInStartDate: optDate(obj.playInStartDate),
    playInEndDate: optDate(obj.playInEndDate),
    confSemisEndDate: optDate(obj.confSemisEndDate),
    confFinalsEndDate: optDate(obj.confFinalsEndDate),
    nbaFinalsEndDate: optDate(obj.nbaFinalsEndDate),
    allStarStartDate: optDate(obj.allStarStartDate),
    allStarEndDate: optDate(obj.allStarEndDate),
    detectedAt: typeof obj.detectedAt === 'number' ? obj.detectedAt : undefined,
    liveSource:
      obj.liveSource === 'nba_schedule_live' ||
      obj.liveSource === 'nba_snapshot' ||
      obj.liveSource === 'calendar_default'
        ? obj.liveSource
        : undefined,
  };
}

function getAutomaticWindowForEvent(
  eventId: SpecialEventId,
  anchors?: SpecialEventDynamicAnchors
): {
  startDate: string;
  endDate: string;
  activeDates?: string[];
  source: 'nba_live' | 'calendar_default';
  sourceDetail: string;
} {
  const a = anchors;
  const isLive = a?.liveSource === 'nba_schedule_live' || a?.liveSource === 'nba_snapshot';

  const pickDate = (liveVal: string | null | undefined, fallback: string) => {
    if (liveVal && isValidIsoDateOnly(liveVal)) {
      return { value: liveVal, fromLive: isLive };
    }
    return { value: fallback, fromLive: false };
  };

  switch (eventId) {
    case 'opening_night': {
      const d = pickDate(a?.openingNightDate, DEFAULT_2026_27_ANCHORS.openingNightDate);
      return {
        startDate: d.value,
        endDate: d.value,
        source: d.fromLive ? 'nba_live' : 'calendar_default',
        sourceDetail: d.fromLive
          ? 'Auto NBA (primer partido de Temporada Regular)'
          : 'Calendario oficial 2026-27',
      };
    }
    case 'global_games': {
      const hasLiveDates = Boolean(a?.globalGamesDates && a.globalGamesDates.length > 0);
      const dates = hasLiveDates
        ? [...(a!.globalGamesDates as string[])].sort()
        : [...DEFAULT_2026_27_ANCHORS.globalGamesDates];
      return {
        startDate: dates[0],
        endDate: dates[dates.length - 1],
        activeDates: dates,
        source: hasLiveDates && isLive ? 'nba_live' : 'calendar_default',
        sourceDetail: 'Sedes oficiales 2026-27 (CDMX, París y Mánchester)',
      };
    }
    case 'nba_cup': {
      const cupGame = pickDate(a?.nbaCupFinalDate, DEFAULT_2026_27_ANCHORS.nbaCupFinalDate);
      return {
        startDate: addDaysIso(cupGame.value, -1),
        endDate: addDaysIso(cupGame.value, 1),
        source: cupGame.fromLive ? 'nba_live' : 'calendar_default',
        sourceDetail: cupGame.fromLive
          ? `Auto NBA (partido 006 del ${cupGame.value}, D-1 a D+1)`
          : `Calendario oficial 2026-27 (final ${cupGame.value}, D-1 a D+1)`,
      };
    }
    case 'christmas_day':
      return {
        startDate: '2026-12-25',
        endDate: '2026-12-25',
        source: 'calendar_default',
        sourceDetail: 'Calendario oficial NBA (25 dic)',
      };
    case 'mlk_day':
      return {
        startDate: '2027-01-18',
        endDate: '2027-01-18',
        source: 'calendar_default',
        sourceDetail: 'Calendario oficial 2026-27 (MLK Day)',
      };
    case 'rivals_week':
      return {
        startDate: '2027-01-26',
        endDate: '2027-01-30',
        source: 'calendar_default',
        sourceDetail: 'Calendario oficial 2026-27 (Rivals Week)',
      };
    case 'pioneers_classic':
      return {
        startDate: '2027-02-03',
        endDate: '2027-02-03',
        source: 'calendar_default',
        sourceDetail: 'Calendario oficial 2026-27 (Pioneers Classic)',
      };
    case 'trade_deadline':
      return {
        startDate: '2027-02-11',
        endDate: '2027-02-11',
        source: 'calendar_default',
        sourceDetail: 'Calendario oficial 2026-27 (Trade Deadline)',
      };
    case 'presidents_day':
      return {
        startDate: '2027-02-15',
        endDate: '2027-02-15',
        source: 'calendar_default',
        sourceDetail: "Calendario oficial 2026-27 (Presidents' Day)",
      };
    case 'all_star': {
      const s = pickDate(a?.allStarStartDate, DEFAULT_2026_27_ANCHORS.allStarStartDate);
      const e = pickDate(a?.allStarEndDate, DEFAULT_2026_27_ANCHORS.allStarEndDate);
      return {
        startDate: s.value,
        endDate: e.value >= s.value ? e.value : s.value,
        source: s.fromLive || e.fromLive ? 'nba_live' : 'calendar_default',
        sourceDetail:
          s.fromLive || e.fromLive
            ? 'Auto NBA (calendario All-Star Phoenix)'
            : 'Calendario oficial 2026-27 (Phoenix)',
      };
    }
    case 'play_in': {
      const s = pickDate(a?.playInStartDate, DEFAULT_2026_27_ANCHORS.playInStartDate);
      const e = pickDate(a?.playInEndDate, DEFAULT_2026_27_ANCHORS.playInEndDate);
      return {
        startDate: s.value,
        endDate: e.value >= s.value ? e.value : s.value,
        source: s.fromLive || e.fromLive ? 'nba_live' : 'calendar_default',
        sourceDetail:
          s.fromLive || e.fromLive
            ? 'Auto NBA (partidos Play-In 005)'
            : 'Calendario oficial 2026-27 (Play-In)',
      };
    }
    case 'playoffs': {
      const rsEnd = pickDate(
        a?.regularSeasonEndDate,
        DEFAULT_2026_27_ANCHORS.regularSeasonEndDate
      );
      const semisEnd = pickDate(
        a?.confSemisEndDate,
        DEFAULT_2026_27_ANCHORS.confSemisEndDate
      );
      // From day after Regular Season ends through day after Conference Semifinals end
      const start = addDaysIso(rsEnd.value, 1);
      const end = addDaysIso(semisEnd.value, 1);
      const fromLive = rsEnd.fromLive || semisEnd.fromLive;
      return {
        startDate: start,
        endDate: end >= start ? end : start,
        source: fromLive ? 'nba_live' : 'calendar_default',
        sourceDetail: fromLive
          ? 'Auto NBA (fin Temporada Regular → Semifinales +1d)'
          : 'Calendario oficial 2026-27 (fin RS → Semis +1d)',
      };
    }
    case 'draft_lottery':
      return {
        startDate: '2027-05-16',
        endDate: '2027-05-16',
        source: 'calendar_default',
        sourceDetail: 'Calendario estimado 2026-27 (ajustable en Admin)',
      };
    case 'conf_finals': {
      const semisEnd = pickDate(
        a?.confSemisEndDate,
        DEFAULT_2026_27_ANCHORS.confSemisEndDate
      );
      const cfEnd = pickDate(
        a?.confFinalsEndDate,
        DEFAULT_2026_27_ANCHORS.confFinalsEndDate
      );
      // Starts the day after Conference Semifinals end, through the day after Conference Finals end
      const start = addDaysIso(semisEnd.value, 1);
      const end = addDaysIso(cfEnd.value, 1);
      const fromLive = semisEnd.fromLive || cfEnd.fromLive;
      return {
        startDate: start,
        endDate: end >= start ? end : start,
        source: fromLive ? 'nba_live' : 'calendar_default',
        sourceDetail: fromLive
          ? 'Auto NBA (Semifinales +1d → Finales Conf. +1d)'
          : 'Calendario oficial 2026-27 (Semis +1d → Conf. +1d)',
      };
    }
    case 'nba_finals': {
      const cfEnd = pickDate(
        a?.confFinalsEndDate,
        DEFAULT_2026_27_ANCHORS.confFinalsEndDate
      );
      const finalsEnd = pickDate(
        a?.nbaFinalsEndDate,
        DEFAULT_2026_27_ANCHORS.nbaFinalsEndDate
      );
      // Starts the day after Conference Finals end, through 7 days after season ends
      const start = addDaysIso(cfEnd.value, 1);
      const end = addDaysIso(finalsEnd.value, 7);
      const fromLive = cfEnd.fromLive || finalsEnd.fromLive;
      return {
        startDate: start,
        endDate: end >= start ? end : start,
        source: fromLive ? 'nba_live' : 'calendar_default',
        sourceDetail: fromLive
          ? 'Auto NBA (Finales Conf. +1d → Fin de temporada +7d)'
          : 'Calendario oficial 2026-27 (Conf. +1d → Finales +7d)',
      };
    }
    case 'nba_draft':
      return {
        startDate: '2027-06-24',
        endDate: '2027-06-24',
        source: 'calendar_default',
        sourceDetail: 'Calendario oficial 2026-27 (NBA Draft)',
      };
  }
}

export function resolveSpecialEventSchedule(
  overrides?: SpecialEventOverridesMap,
  dynamicAnchors?: SpecialEventDynamicAnchors
): Record<SpecialEventId, SpecialEventResolvedWindow> {
  const cleanOverrides = sanitizeSpecialEventOverrides(overrides);
  const result = {} as Record<SpecialEventId, SpecialEventResolvedWindow>;

  for (const eventId of SPECIAL_EVENT_IDS) {
    const autoWin = getAutomaticWindowForEvent(eventId, dynamicAnchors);
    const ov = cleanOverrides[eventId];
    const enabled = ov?.enabled !== false;
    const hasCustomDates = Boolean(ov?.startDate && ov?.endDate);
    const startDate = hasCustomDates ? (ov!.startDate as string) : autoWin.startDate;
    const endDate = hasCustomDates ? (ov!.endDate as string) : autoWin.endDate;

    result[eventId] = {
      eventId,
      enabled,
      startDate,
      endDate,
      activeDates: hasCustomDates ? undefined : autoWin.activeDates,
      source: hasCustomDates ? 'admin_override' : autoWin.source,
      sourceDetail: hasCustomDates
        ? 'Personalizado manualmente en Zona Admin'
        : autoWin.sourceDetail,
      isCustomized: hasCustomDates || ov?.enabled === false,
      defaultStartDate: autoWin.startDate,
      defaultEndDate: autoWin.endDate,
      defaultActiveDates: autoWin.activeDates,
    };
  }

  return result;
}

export function isEventActiveOnDate(
  window: SpecialEventResolvedWindow,
  isoDate: string
): boolean {
  if (!window.enabled) return false;
  if (!isValidIsoDateOnly(isoDate)) return false;
  if (window.activeDates && window.activeDates.length > 0) {
    return window.activeDates.includes(isoDate);
  }
  return isoDate >= window.startDate && isoDate <= window.endDate;
}

export function getEventActiveDaysCount(window: SpecialEventResolvedWindow): number {
  if (window.activeDates && window.activeDates.length > 0) {
    return window.activeDates.length;
  }
  if (!isValidIsoDateOnly(window.startDate) || !isValidIsoDateOnly(window.endDate)) {
    return 1;
  }
  const [y1, m1, d1] = window.startDate.split('-').map(Number);
  const [y2, m2, d2] = window.endDate.split('-').map(Number);
  const ms1 = Date.UTC(y1, m1 - 1, d1);
  const ms2 = Date.UTC(y2, m2 - 1, d2);
  return Math.max(1, Math.round((ms2 - ms1) / 86_400_000) + 1);
}

export type SpecialEventTimelineStatus = 'active' | 'upcoming' | 'ended' | 'disabled';

export function getEventTimelineStatus(
  window: SpecialEventResolvedWindow,
  todayEtIso: string = getEasternTodayIso()
): SpecialEventTimelineStatus {
  if (!window.enabled) return 'disabled';
  if (isEventActiveOnDate(window, todayEtIso)) return 'active';
  if (window.activeDates && window.activeDates.length > 0) {
    const hasFuture = window.activeDates.some((d) => d > todayEtIso);
    return hasFuture ? 'upcoming' : 'ended';
  }
  if (todayEtIso < window.startDate) return 'upcoming';
  return 'ended';
}

/**
 * Automatic official NBA calendar detection using Eastern Time (ET) date (`YYYY-MM-DD`).
 * Evaluates all enabled events against their resolved windows (Admin Override > NBA Live > Calendar Default)
 * and picks the highest-priority active event when windows overlap.
 */
export function detectAutoSpecialEvent(
  todayEtIso?: string,
  overrides?: SpecialEventOverridesMap,
  dynamicAnchors?: SpecialEventDynamicAnchors
): SpecialEventId | null {
  const iso = isValidIsoDateOnly(todayEtIso) ? todayEtIso : getEasternTodayIso();
  const schedule = resolveSpecialEventSchedule(overrides, dynamicAnchors);

  let winner: SpecialEventId | null = null;
  let bestPriority = -1;

  for (const eventId of SPECIAL_EVENT_IDS) {
    const win = schedule[eventId];
    if (!isEventActiveOnDate(win, iso)) continue;
    const prio = SPECIAL_EVENTS_CATALOG[eventId].priority;
    if (prio > bestPriority) {
      bestPriority = prio;
      winner = eventId;
    }
  }

  return winner;
}

export function resolveActiveSpecialEvent(
  mode: SpecialEventThemeMode,
  todayEtIso?: string,
  overrides?: SpecialEventOverridesMap,
  dynamicAnchors?: SpecialEventDynamicAnchors
): SpecialEventId | null {
  if (mode === 'off') return null;
  if (mode === 'auto') {
    return detectAutoSpecialEvent(todayEtIso, overrides, dynamicAnchors);
  }
  return isSpecialEventId(mode) ? mode : null;
}

export function getSpecialEventModeLabel(mode: SpecialEventThemeMode): string {
  if (mode === 'auto') return 'Automático (calendario NBA)';
  if (mode === 'off') return 'Desactivado';
  return SPECIAL_EVENTS_CATALOG[mode].shortLabel;
}

const MONTHS_SHORT_ES = [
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

export function formatIsoDateShortEs(isoDate: string): string {
  if (!isValidIsoDateOnly(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${d} ${MONTHS_SHORT_ES[m - 1] || m} ${y}`;
}

export function formatResolvedWindowLabelEs(win: SpecialEventResolvedWindow): string {
  if (win.activeDates && win.activeDates.length > 1) {
    return win.activeDates
      .map((d) => {
        const [, m, day] = d.split('-').map(Number);
        return `${day} ${MONTHS_SHORT_ES[m - 1] || m}`;
      })
      .join(' · ');
  }
  if (win.startDate === win.endDate) {
    return formatIsoDateShortEs(win.startDate);
  }
  return `${formatIsoDateShortEs(win.startDate)} – ${formatIsoDateShortEs(win.endDate)}`;
}
