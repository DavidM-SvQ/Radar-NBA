import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Calculator,
  Crown,
  Database,
  Flame,
  FlaskConical,
  Gauge,
  HeartPulse,
  Lightbulb,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { ActiveSection } from '../types/nba';
import { normalizeSearchText } from '../utils/analytics';
import {
  DEFAULT_FORM_INDEX_CONFIG,
  normalizeFormIndexConfig,
  type FormIndexConfig,
} from '../utils/formIndexConfig';
import {
  CAREER_PACE_GAME_METRICS,
  DEFAULT_CAREER_HIGH_PACE_CONFIG,
  formatCareerPaceValue,
  normalizeCareerHighPaceConfig,
  type CareerHighPaceConfig,
} from '../utils/careerHighPaceConfig';
import { MetricInfoTooltip, SortableTh } from './MetricUiHelpers';
import {
  STICKY_THEAD_CLASS,
  sortRows,
  useTableSort,
} from '../utils/tableSort';

interface GlossaryViewProps {
  onNavigateSection: (section: ActiveSection) => void;
  formIndexConfig?: FormIndexConfig;
  careerPaceConfig?: CareerHighPaceConfig;
}

type GlossaryFilter =
  | 'all'
  | 'sections'
  | 'sources'
  | 'metrics'
  | 'interpretation'
  | 'tags';

type MetricCategoryFilter =
  | 'Todas'
  | 'Básica y Tiro'
  | 'Rebote y Creación'
  | 'Avanzada y 4 Factores'
  | 'Zona y Hustle (Intangibles)'
  | 'Tracking, Zonas y Playtypes'
  | 'Clutch, Defensa e Infracciones'
  | 'Motor de Anomalías'
  | 'Equipo y Contexto';

interface AppSectionDoc {
  id: ActiveSection;
  title: string;
  purpose: string;
  measuredStats: string;
  whenToUse: string;
}

interface DataSourceDoc {
  channel: string;
  endpointScope: string;
  providedMetrics: string;
  refreshRule: string;
}

interface MetricDefinition {
  code: string;
  name: string;
  category: Exclude<MetricCategoryFilter, 'Todas'>;
  description: string;
  formula: string;
  benchmark: string;
}

interface PracticalRule {
  title: string;
  signalExample: string;
  interpretation: string;
}

const APP_SECTIONS_DOCS: AppSectionDoc[] = [
  {
    id: 'home',
    title: 'Resumen del Día (Portada Guiada)',
    purpose:
      'Punto de partida pensado para entender de un vistazo qué está ocurriendo hoy en la NBA en lenguaje cotidiano, abriendo por defecto con el ranking de Estado de Forma (0–100) y comparación visual frente a la media de la liga.',
    measuredStats:
      'Índice de Estado de Forma (0–100), desviaciones vs Media Habitual y Media NBA en la ventana seleccionada (3, 5, 7, 10, 15, 20 o 1–82 PJ), equipos dominantes, rachas activas y parte médico.',
    whenToUse:
      'Nada más entrar en la aplicación si quieres saber quién está más en forma y las historias más importantes de la jornada sin tecnicismos.',
  },
  {
    id: 'gameday',
    title: 'Analizador de Jornadas NBA (Crónica + Informes de Scouting)',
    purpose:
      'Sintetiza todo lo ocurrido en los 10–12 partidos de cualquier fecha del calendario con una Crónica Global matinal plegable (capítulos dinámicos + Pizarras, Hitos, Españoles y Claves) y permite abrir en cada encuentro su Informe Periodístico y de Scouting completo.',
    measuredStats:
      'Crónica global en rejilla editorial, Quinteto Ideal y MVP (Game Score), marcador por cuartos y punto de quiebre, Podio visual en 3 columnas (⭐⭐⭐/⭐⭐/⭐), batallas NBA.com (Pintura, Contraataque, Tras Pérdida, 2ª Oportunidad, Banquillo), líderes #Dorsal I. Apellido, Acta Oficial (Titulares/Suplentes/Bajas), explosiones Z, cambios de rol y rachas.',
    whenToUse:
      'Cada mañana para leer el pulso global de la liga y profundizar con un clic en la crónica táctica y el acta completa de cualquier partido sin salir de la pantalla.',
  },
  {
    id: 'anomalies',
    title: 'Radar de Anomalías',
    purpose:
      'Detecta automáticamente qué jugadores están más en forma (Estado de Forma 0–100) y qué jugadores o equipos se desvían de forma extraordinaria respecto a su media habitual o la Media NBA en la Ventana seleccionada (3, 5, 7, 10, 15, 20 o 1–82 PJ).',
    measuredStats:
      'Índice de Forma (Nivel NBA + Salto + Regularidad), Z-Score (σ), % Delta, Puntos, Rebotes, Asistencias, PRA, Minutos, Uso Ofensivo (USG%), True Shooting (TS%), Impacto Game Score (GmSc), NetRtg, OffRtg, DefRtg y Pace.',
    whenToUse:
      'Para localizar al jugador más en forma en cualquier ventana de partidos, detectar brotes sostenibles por subida de USG%/MIN, alertas de regresión por TS%/3P% inflado y cambios bruscos en equipos.',
  },
  {
    id: 'streaks',
    title: 'Rachas y Consistencia',
    purpose:
      'Rastrea series activas de partidos consecutivos superando marcas concretas y clasifica a los jugadores según su regularidad o volatilidad.',
    measuredStats:
      'Rachas activas (20+/25+/30+ PTS, 10+ REB, 8+ AST, 3+ triples, victorias/derrotas), Índice de Consistencia (0–100), Desviación Estándar (±σ) y Banda Suelo–Techo.',
    whenToUse:
      'Cuando buscas tendencias calientes ininterrumpidas o necesitas diferenciar un jugador "reloj suizo" de uno muy irregular de todo o nada.',
  },
  {
    id: 'duel',
    title: 'Duelo Directo 1v1 (Batalla de Cartas y Radar)',
    purpose:
      'Enfrenta cara a cara a dos jugadores cualesquiera de la NBA con un gráfico radar superpuesto de 6 ejes y un marcador de categorías ganadas estilo videojuego deportivo.',
    measuredStats:
      '6 ejes normalizados frente a la Media NBA (Anotación, Eficiencia, Creación, Rebote, Defensa e Impacto) y hasta 16 categorías directas (PTS, REB, OR, AST, PRA, 3PM, Stocks, Pérdidas, TS%, eFG%, USG%, AST/PER, GmSc, +/-, Pintura y Hustle).',
    whenToUse:
      'Cuando quieres zanjar un debate entre dos estrellas, comparar estilos opuestos en temporada completa o ver quién domina en los últimos partidos.',
  },
  {
    id: 'comparator',
    title: 'Comparador de Tramos (Básico + Avanzado)',
    purpose:
      'Enfrenta dos ventanas cualesquiera de un mismo jugador o equipo para auditar con precisión qué ha cambiado tanto en volumen básico como en eficiencia avanzada.',
    measuredStats:
      '19 métricas en jugadores (PTS, REB, OR, DR, AST, Stocks, +/-, USG%, TS%, eFG%, GmSc, tiros) y 15 métricas en equipos (PTS, DIF, OffRtg, DefRtg, NetRtg, Pace y los 4 Factores).',
    whenToUse:
      'Para evaluar el impacto real de un traspaso, lesiones de compañeros, rendimiento Local vs. Visitante, fatiga Back-to-Back o evolución entre dos meses de calendario.',
  },
  {
    id: 'milestones',
    title: 'Hitos de la Temporada (Top 10 · 26-27 vs 25-26 · En Ritmo de Récord · Histórico)',
    purpose:
      'Central de líderes Top 10 por tramo, comparativa macro 2026-27 vs 2025-26, Radar de Career High en progreso ("En Ritmo de Récord") y buscador histórico de acumulados y topes de carrera.',
    measuredStats:
      'Top 10 en 34 categorías, 19 indicadores globales NBA, Radar de Career High (13 promedios de temporada y 8 topes de 1 partido en 2026-27 diferenciando Superando vs A las puertas y exclusión de rookies) y archivo histórico de carrera.',
    whenToUse:
      'Para ver quién lidera cada categoría en el último tramo, detectar qué veteranos van en ritmo de récord personal o rozan un Career High y consultar récords acumulados de la liga.',
  },
  {
    id: 'heroic',
    title: 'Buzzer Beaters y Game Winners (Play-by-Play Oficial)',
    purpose:
      'Archivo histórico interactivo de canastas ganadoras sobre la bocina (0.0s), Game Winners en los últimos ≤10 segundos y empates sobre la bocina para prórroga.',
    measuredStats:
      'Reloj exacto (0.0s–10.0s), distancia de tiro medida en pies (ft) con diagrama de pista, ranking de jugadores cerradores, balance neto (anotados vs encajados) de las 30 franquicias y benchmarks históricos NBA.',
    whenToUse:
      'Para descubrir quién resuelve los finales apretados de la NBA, consultar jugadas históricas y enlazar directamente con la jornada de cada partido.',
  },
  {
    id: 'teams',
    title: 'Equipos NBA (10 Capas + Por Partido / Totales)',
    purpose:
      'Explorador integral de las 30 franquicias con 10 capas estadísticas oficiales de NBA.com, conmutador Por Partido (priorizado por defecto) | Totales y selector para añadir/quitar cualquier columna.',
    measuredStats:
      '1) Básica y Ritmo · 2) Avanzada y 4 Factores · 3) Scoring Splits · 4) Tiro por Zonas · 5) Tracking Óptico (7 categorías) · 6) Hustle y Pintura · 7) Defensa, Opp 4F y Rival · 8) Clutch · 9) Playtypes Synergy · 10) Infracciones (Violations) y Faltas (escalables entre Por Partido y Totales de temporada).',
    whenToUse:
      'Para radiografiar el estilo táctico, acierto por zonas, puntos permitidos y nivel estructural real de cada franquicia tanto en ritmo por partido como en volumen acumulado.',
  },
  {
    id: 'players',
    title: 'Jugadores NBA (~580 Activos · Por Partido / Totales)',
    purpose:
      'Tabla completa de toda la liga con las 10 capas estadísticas oficiales de NBA.com, filtro rápido de Radar Career High (En récord / A las puertas), conmutador Por Partido | Totales y personalización de columnas.',
    measuredStats:
      '1) Básica y Tiro (con PF, PFD, BLKA, NBA FPTS) · 2) Avanzada y Ratios · 3) Scoring Splits · 4) Zonas de Tiro · 5) Tracking Óptico · 6) Hustle y Pintura · 7) Defensa · 8) Clutch · 9) Playtypes Synergy · 10) Violations, Estado de Forma y señales de Career High en progreso.',
    whenToUse:
      'Para ordenar líderes de toda la NBA en cualquier faceta, filtrar directamente a quienes van en ritmo de récord personal y abrir la Ficha Inspectora completa de cualquier jugador.',
  },
  {
    id: 'lineups',
    title: 'Alineaciones (Reales 5/3/2 · Quintetos Ideales · Laboratorio On/Off)',
    purpose:
      'Hub unificado con 3 pestañas internas: 1) Alineaciones reales de 5, 3 y 2 hombres NBA.com con 10 capas estadísticas; 2) Quintetos Ideales por Tramo (7d, 15d, 30d y temporada); y 3) Laboratorio de Quintetos y Sinergias On/Off para combinar de 2 a 5 jugadores de una franquicia, usar presets rápidos, enfrentar dos unidades A vs B y explorar la Matriz de Sinergia de Parejas N×N (también accesible en 1 clic desde cualquier Ficha de Equipo).',
    measuredStats:
      'Minutos juntos, Posesiones, OffRtg, DefRtg, NetRtg, Pace, Cuatro Factores (eFG%, TS%, OREB%, TOV%), splits individuales On vs Off (Δ On-Off), Sinergia de Parejas (Δ), semáforo de fiabilidad de muestra, sub-unidades reales (tríos/dúos) y quintetos vecinos (4/5), más exportación PNG con veredicto táctico.',
    whenToUse:
      'Para auditar qué quintetos cerradores dominan el marcador, experimentar combinaciones con o sin jugadores lesionados, detectar qué dúos se potencian entre sí y comparar dos alineaciones A vs B sobre posesiones reales.',
  },
  {
    id: 'fantasy_espn',
    title: 'Zona Privada Admin y Asistente Fantasy NBA',
    purpose:
      'Panel privado protegido para gestionar tu liga Fantasy, configurar los baremos de Estado de Forma, el Radar de Career High ("A las puertas"), alertas de jornada, rachas automáticas y fuentes de datos.',
    measuredStats:
      'FPTS oficiales y proyecciones semanales, configuración de márgenes del Radar Career High con previsualización en vivo, pesos del Índice de Forma, umbrales de alertas y estilo de crónicas.',
    whenToUse:
      'Para ajustar los criterios analíticos de toda la aplicación a tu gusto con previsualización sobre datos reales y optimizar tu equipo Fantasy.',
  },
];

const DATA_SOURCES_DOCS: DataSourceDoc[] = [
  {
    channel: 'Motor Masivo Partido a Partido — NBA.com Official Stats',
    endpointScope: 'stats.nba.com/stats/leaguegamelog (Player & Team · 2026-27 y 2025-26)',
    providedMetrics:
      'Descarga simultánea de todas las hojas de partido oficiales de los ~580 jugadores y 30 equipos: PTS, OR, DR, REB, AST, ROB, TAP, PER, +/-, TC/3P/TL y emparejamiento por GAME_ID para calcular posesiones exactas, OffRtg, DefRtg, NetRtg, Pace, USG% y Game Score noche a noche.',
    refreshRule: 'Caché en servidor de 15 minutos (forzable al pulsar "Actualizar datos").',
  },
  {
    channel: 'Dashboards Completos NBA.com (Base, Advanced, Misc, Scoring, 4F, Defense, Opponent)',
    endpointScope: 'stats.nba.com · leaguedashplayerstats & leaguedashteamstats',
    providedMetrics:
      'Extracción oficial de los 7 modos clave de NBA.com: Base (PF, PFD, BLKA, DD2, TD3, NBA Fantasy PTS), Advanced (OffRtg, DefRtg, NetRtg, USG%, TS%, eFG%, PIE, AST Ratio), Scoring (%FGA 2P/3P, %PTS MR/Paint/FB/FT/OffTOV, %AST/%UAST), Four Factors (Propios y Rival), Defense (DefWS) y Opponent (puntos y % permitidos al rival).',
    refreshRule: 'Caché sincronizada de 15 minutos con cruce directo por ID oficial NBA.',
  },
  {
    channel: 'Tracking Óptico Second Spectrum (7 Categorías) — NBA.com',
    endpointScope: 'stats.nba.com · leaguedashptstats (Drives, CatchShoot, PullUp, Passing, Speed, Possessions, Rebounding)',
    providedMetrics:
      'Tracking óptico completo de cancha: Drives (FG%, pases, pérdidas), Catch & Shoot, Pull-Up Shooting, Asistencias Potenciales/Secundarias, Toques totales/pintura/poste/codo, Tiempo con balón, Distancia en millas, Velocidad mph (Of/Def) y Oportunidades de Rebote (Reb Chances y Contested Reb%).',
    refreshRule: 'Caché de 15 minutos bajo demanda por temporada para Jugadores, Equipos e Inspector.',
  },
  {
    channel: 'Zonas de Tiro, Clutch, Defensa DFG%, Synergy Playtypes y Violations',
    endpointScope: 'stats.nba.com · shotlocations · leaguedashptdefend · clutch · synergyplaytypes · violations · onoff · lineups',
    providedMetrics:
      'Tiro exacto por zonas (Restricted Area, Pintura, Media Distancia, Corner 3, Above Break 3), rendimiento Clutch (últ. 5 min ±5 pts), Acierto Defendido DFG% y Diff%, Playtypes Synergy ofensivos y defensivos (PPP y Percentil), las 19 Infracciones reglamentarias (Violations), impacto On/Off y Quintetos (Lineups).',
    refreshRule: 'Caché de 15 minutos en servidor; carga instantánea en las 10 capas e Inspector.',
  },
  {
    channel: 'Intangibles y Tracking de Esfuerzo — NBA.com Hustle Stats',
    endpointScope: 'stats.nba.com · leaguehustlestatsplayer & leaguehustlestatsteam',
    providedMetrics:
      'Estadísticas de esfuerzo que no aparecen en el boxscore clásico: Tiros Punteados (2P/3P), Desvíos de balón (Deflections), Asistencias de Pantalla y PTS generados, Balones Sueltos Recuperados (Of/Def), Cargas Provocadas y Box-Outs (Of/Def).',
    refreshRule: 'Caché de 15 minutos integrada en Jugadores, Equipos, Inspector e Hitos.',
  },
  {
    channel: 'Actas Oficiales de Partido (Game Book) y Crónicas de Scouting',
    endpointScope: 'cdn.nba.com/static/json/liveData/boxscore + Gemini Scouting con Google Search',
    providedMetrics:
      'Parciales cuarto a cuarto (1Q–4Q y prórrogas), pabellón, asistencia oficial, cambios de líder, empates, puntos de banquillo, pintura, contraataque, tras pérdida, 2ª oportunidad, titulares/suplentes/inactivos y redacción periodística contrastada con actualidad NBA.',
    refreshRule: 'Actas oficiales al instante (<150 ms) y crónicas cacheadas en memoria con opción de regeneración.',
  },
  {
    channel: 'Directorio Oficial, Marcadores en Vivo y Respaldo — NBA.com + ESPN',
    endpointScope: 'stats.nba.com/stats/playerindex + site.api.espn.com (standings / scoreboard)',
    providedMetrics:
      'Censo completo de jugadores activos con dorsal, altura, país y franquicia desde NBA.com combinado con marcadores en directo, cabezas de serie de conferencia y sistema automático de respaldo (failover) mediante ESPN API.',
    refreshRule: 'Marcadores cada 2 minutos; directorio oficial cacheado 60 minutos.',
  },
];

const METRICS_DICTIONARY: MetricDefinition[] = [
  // Avanzada y 4 Factores
  {
    code: 'OffRtg / DefRtg / NetRtg',
    name: 'Eficiencia Ofensiva, Defensiva y Neta por 100 Posesiones',
    category: 'Avanzada y 4 Factores',
    description:
      'Puntos anotados (OffRtg), encajados (DefRtg) y diferencia neta (NetRtg = OffRtg − DefRtg) estandarizados por cada 100 posesiones. Elimina la distorsión de jugar a ritmo rápido o lento.',
    formula: 'OffRtg = 100 × (PTS / Posesiones) · DefRtg = 100 × (PTS Rival / Posesiones)',
    benchmark: 'OffRtg 118+ ataque élite · DefRtg <110 defensa élite (menor es mejor) · NetRtg +6.0 candidato al anillo',
  },
  {
    code: 'Pace (Ritmo)',
    name: 'Posesiones Estimadas por cada 48 Minutos',
    category: 'Avanzada y 4 Factores',
    description:
      'Mide la velocidad real a la que juega un equipo o jugador. Un equipo puede anotar muchos puntos simplemente por jugar a un Pace muy alto aunque su eficiencia no sea élite.',
    formula: '48 × ((Posesiones Equipo + Posesiones Rival) / (2 × (Minutos Equipo / 5)))',
    benchmark: '101.5+ ritmo vertiginoso · ~99.0 media NBA · <96.5 baloncesto lento de media pista',
  },
  {
    code: 'USG% (Usage)',
    name: 'Porcentaje de Uso Ofensivo',
    category: 'Avanzada y 4 Factores',
    description:
      'Porcentaje de jugadas ofensivas de su equipo que un jugador finaliza mientras está en cancha mediante tiro de campo, visita al tiro libre o pérdida de balón.',
    formula: '100 × ((FGA + 0.44×FTA + TOV) × (Min Equipo / 5)) / (MIN × (FGA_eq + 0.44×FTA_eq + TOV_eq))',
    benchmark: '30%+ primera espada / superestrella · 22–28% segunda opción · <16% especialista de rol',
  },
  {
    code: 'TS% (True Shooting)',
    name: 'Porcentaje de Tiro Verdadero',
    category: 'Avanzada y 4 Factores',
    description:
      'La métrica reina de eficiencia anotadora: integra en un único porcentaje el valor real de los tiros de 2 puntos, el punto extra de los triples y los tiros libres.',
    formula: 'PTS / (2 × (FGA + 0.44 × FTA)) × 100',
    benchmark: '58% media NBA actual · 62%+ eficiencia élite · <53% volumen ineficiente',
  },
  {
    code: 'eFG% (Tiro Efectivo)',
    name: 'Porcentaje de Tiro de Campo Efectivo (1º de los 4 Factores)',
    category: 'Avanzada y 4 Factores',
    description:
      'Corrige el FG% tradicional otorgando un 50% más de valor a cada triple anotado (pues vale 3 puntos frente a 2). Es el factor con mayor peso de los Cuatro Factores de Dean Oliver.',
    formula: '((FGM + 0.5 × 3PM) / FGA) × 100',
    benchmark: '54.5% media NBA · 58%+ puntería élite en juego dinámico',
  },
  {
    code: 'PIE',
    name: 'Player Impact Estimate (Estimación Oficial NBA.com)',
    category: 'Avanzada y 4 Factores',
    description:
      'Métrica integral todo-en-uno de NBA.com que mide qué porcentaje total de los sucesos estadísticos positivos y negativos del partido ha generado un jugador.',
    formula: ' Ratio oficial NBA.com de aportación neta individual sobre el total acumulado de ambos equipos en el encuentro',
    benchmark: '10.0% media de rotación · 15.0%+ nivel All-Star · 18.5%+ impacto de candidato a MVP',
  },
  {
    code: 'GmSc (Game Score)',
    name: 'Valoración Integral por Partido de John Hollinger',
    category: 'Avanzada y 4 Factores',
    description:
      'Resume toda la hoja estadística de una noche en una única cifra en escala similar a los puntos anotados, premiando eficiencia, rebote ofensivo, creación y defensa y penalizando fallos y pérdidas.',
    formula: 'PTS + 0.4×FGM − 0.7×FGA − 0.4×(FTA−FTM) + 0.7×OR + 0.3×DR + ROB + 0.7×AST + 0.7×TAP − 0.4×PF − TOV',
    benchmark: '10.0 partido medio · 20.0+ gran actuación · 30.0+ exhibición dominante · 40.0+ noche histórica',
  },
  {
    code: 'OREB% / DREB%',
    name: 'Porcentaje de Rebote Ofensivo y Defensivo (2º de los 4 Factores)',
    category: 'Avanzada y 4 Factores',
    description:
      'Porcentaje de rebotes disponibles que un jugador o equipo captura mientras está en pista, independientemente de si ha habido muchos o pocos fallos totales en el partido.',
    formula: 'OREB / (OREB + DREB Rival) × 100',
    benchmark: 'Equipo OREB%: 29%+ élite cargando el aro · Jugador OREB%: 11%+ pívot dominante en cristal rival',
  },
  {
    code: 'TOV%',
    name: 'Porcentaje de Pérdidas por 100 Jugadas (3º de los 4 Factores)',
    category: 'Avanzada y 4 Factores',
    description:
      'Estimación de balones perdidos por cada 100 posesiones jugadas. En esta métrica, un valor menor significa mayor seguridad con el balón.',
    formula: '100 × TOV / (FGA + 0.44 × FTA + TOV)',
    benchmark: '<12.5% excelente cuidado del balón · ~14.0% media NBA · >16.0% sangría de pérdidas',
  },
  {
    code: 'AST% y AST/TO',
    name: 'Porcentaje de Asistencias y Ratio Asistencias / Pérdida',
    category: 'Avanzada y 4 Factores',
    description:
      'AST% mide qué porcentaje de las canastas de sus compañeros asiste un jugador mientras está en cancha; AST/TO evalúa la limpieza de esa creación.',
    formula: 'AST% = % canastas de compañeros asistidas en pista · AST/TO = AST ÷ TOV',
    benchmark: 'AST% 32%+ director de juego élite · AST/TO ≥ 3.0 control sobresaliente',
  },

  // Zona y Hustle (Intangibles)
  {
    code: 'PTS Pintura (PINT)',
    name: 'Puntos Anotados en la Zona Restringida / Pintura',
    category: 'Zona y Hustle (Intangibles)',
    description:
      'Puntos conseguidos pisando la pintura. Refleja capacidad de presión al aro, cortes sin balón y dominio físico interior.',
    formula: 'Suma oficial NBA.com (Misc) de puntos anotados dentro de la pintura por partido',
    benchmark: 'Equipo: 52+ PTS/PJ dominio interior · Jugador: 12+ PTS/PJ finalizador élite cerca del aro',
  },
  {
    code: '2ª Oportunidad (2ªOP)',
    name: 'Puntos de Segunda Oportunidad tras Rebote Ofensivo',
    category: 'Zona y Hustle (Intangibles)',
    description:
      'Puntos logrados inmediatamente en posesiones extendidas gracias a capturar un rebote ofensivo previo.',
    formula: 'Puntos anotados tras OR en la misma posesión (NBA.com Misc)',
    benchmark: 'Equipo: 16+ PTS/PJ castigo severo en el cristal · Jugador: 3.5+ PTS/PJ especialista interior',
  },
  {
    code: 'Contraataque y Tras Pérdida',
    name: 'Puntos en Transición (FB) y Puntos tras Pérdida Rival (PTSxPér)',
    category: 'Zona y Hustle (Intangibles)',
    description:
      'Miden la capacidad de convertir robos, desvíos y rebotes largos en canastas rápidas antes de que se coloque la defensa estática rival.',
    formula: 'Conteo oficial NBA.com Misc de Fastbreak Points y Points Off Turnovers por PJ',
    benchmark: 'Equipo: 17+ PTS en contraataque y 19+ tras pérdida indican defensa agresiva y vértigo',
  },
  {
    code: 'Deflections (DESV)',
    name: 'Desvíos Defensivos de Balón (Hustle)',
    category: 'Zona y Hustle (Intangibles)',
    description:
      'Toques defensivos que desvían un pase o bote del rival cortando el ritmo de la jugada aunque no acaben en robo directo.',
    formula: 'Tracking óptico oficial NBA.com Hustle de desvíos por partido',
    benchmark: 'Jugador: 3.0+ DESV/PJ defensor exterior disruptivo · Equipo: 16.5+ DESV/PJ manos muy activas',
  },
  {
    code: 'Contested Shots (PUNT)',
    name: 'Tiros Punteados en Defensa (2P + 3P)',
    category: 'Zona y Hustle (Intangibles)',
    description:
      'Lanzamientos rivales en los que el defensor cierra el espacio y levanta la mano para dificultar la visión y parábola de tiro.',
    formula: 'Contested 2PT Shots + Contested 3PT Shots por partido (NBA.com Hustle)',
    benchmark: 'Jugador: 9.5+ tiros punteados/PJ ancla defensiva interior · Equipo: 52+ esfuerzo colectivo alto',
  },
  {
    code: 'Screen Assists (PANT)',
    name: 'Asistencias de Pantalla y Puntos por Bloqueo',
    category: 'Zona y Hustle (Intangibles)',
    description:
      'Bloqueos directos o indirectos puestos por un jugador que liberan directamente a un compañero para anotar canasta.',
    formula: 'Conteo NBA.com Hustle de pantallas que derivan directamente en canasta (y puntos generados)',
    benchmark: '3.5+ PANT/PJ (8+ puntos generados) pívot generador invisible en pick-and-roll',
  },
  {
    code: 'Box-Outs y Loose Balls',
    name: 'Cierre de Rebote (Box-Out) y Balones Divididos Recuperados',
    category: 'Zona y Hustle (Intangibles)',
    description:
      'Contacto físico para sellar al rival antes del rebote (Box-Outs) y balones sueltos recuperados lanzándose al suelo o en disputa 50/50.',
    formula: 'Tracking NBA.com Hustle de Box-Outs totales y Loose Balls Recovered por PJ',
    benchmark: 'Termómetro puro de sacrificio físico que explica por qué ciertos quintetos rebotean mejor',
  },

  // Básica, Rebote y Creación
  {
    code: 'OR / DR / REB',
    name: 'Rebotes Ofensivos, Defensivos y Totales',
    category: 'Rebote y Creación',
    description:
      'Desglose exacto noche a noche de capturas en aro rival (OR), en aro propio (DR) y suma total (REB = OR + DR).',
    formula: 'REB = OR + DR',
    benchmark: 'Jugador: 3.0+ OR/PJ o 10.5+ REB/PJ · Equipo: 12.0+ OR/PJ',
  },
  {
    code: 'PRA',
    name: 'Producción Combinada Total',
    category: 'Rebote y Creación',
    description:
      'Suma directa de Puntos, Rebotes y Asistencias en un partido. Resume el volumen ofensivo integral de un jugador.',
    formula: 'PRA = PTS + REB + AST',
    benchmark: '30+ PRA nivel estrella · 42+ PRA nivel candidato a MVP',
  },
  {
    code: 'Stocks (ROB + TAP)',
    name: 'Eventos Defensivos de Caja (Steals + Blocks)',
    category: 'Rebote y Creación',
    description:
      'Suma combinada de robos de balón y tapones logrados en un partido o promedio de temporada.',
    formula: 'Stocks = ROB + TAP',
    benchmark: '2.5+ Stocks/PJ especialista defensivo de élite · 3.5+ candidato a Defensor del Año',
  },
  {
    code: '+/- (Plus-Minus)',
    name: 'Más/Menos con el Jugador en Cancha',
    category: 'Equipo y Contexto',
    description:
      'Diferencial neto en el marcador mientras el jugador ha estado exactamente en pista.',
    formula: 'Puntos de su equipo en pista − Puntos del rival con él en pista',
    benchmark: 'En un partido suelto tiene ruido de quintetos; en muestras de 15+ PJ revela impacto real',
  },
  {
    code: 'DD2 / TD3',
    name: 'Doble-Doble y Triple-Doble',
    category: 'Rebote y Creación',
    description:
      'Partidos alcanzando 10 o más unidades en dos (DD2) o tres (TD3) apartados estadísticos principales.',
    formula: 'Conteo de encuentros con ≥10 en 2 categorías (DD2) o ≥10 en 3 categorías (TD3)',
    benchmark: 'Referencia de polivalencia total en interiores creadores y bases altos',
  },
  {
    code: 'TC% / 3P% / TL%',
    name: 'Porcentajes Clásicos de Tiro (Campo, Triple y Libres)',
    category: 'Básica y Tiro',
    description:
      'Porcentajes de acierto desglosados en tiros en juego totales (TC%), desde el perímetro (3P%) y desde la línea de personal (TL%).',
    formula: '(Anotados / Intentados) × 100 en cada distancia',
    benchmark: 'Club 50-40-90 representa la excelencia histórica de puntería en las tres zonas',
  },
  {
    code: 'Scoring Splits (%FGA / %PTS / %AST)',
    name: 'Distribución Anotadora y Origen de Canastas (NBA.com Scoring)',
    category: 'Básica y Tiro',
    description:
      'Desglosa qué % de tiros son de 2P vs 3P, qué % de los puntos proceden de Media Distancia (MR), Pintura, Contraataque (FB), Tiros Libres (FT) o Tras Pérdida, y qué % de canastas fueron Asistidas (%AST) frente a Autogeneradas (%UAST).',
    formula: 'Porcentajes oficiales NBA.com MeasureType=Scoring sobre FGA, PTS y FGM totales',
    benchmark: 'Tiradores abiertos >75% asistidos · Creadores primarios >45% canastas sin asistencia',
  },
  {
    code: 'NBA FPTS',
    name: 'Puntos Fantasy Oficiales NBA.com',
    category: 'Básica y Tiro',
    description:
      'Fórmula de valoración oficial NBA Fantasy que resume producción en puntos, rebotes, asistencias, robos, tapones y pérdidas.',
    formula: 'PTS + 1.2×REB + 1.5×AST + 3×STL + 3×BLK − TOV',
    benchmark: '40+ FPTS/PJ = nivel All-Star · 50+ FPTS/PJ = producción calibre MVP',
  },

  // Tracking, Zonas y Playtypes
  {
    code: 'Zonas de Tiro (RA / Paint / MR / C3 / ATB3)',
    name: 'Mapa de Tiro por Zonas Oficial NBA.com (Shot Locations)',
    category: 'Tracking, Zonas y Playtypes',
    description:
      'Volumen y porcentaje de acierto exactos por área geométrica de la cancha: Zona Restringida bajo el aro (RA), Pintura no restringida, Media Distancia (Mid-Range), Triples de Esquina (Corner 3) y Triple Frontal (Above the Break 3).',
    formula: 'FGM, FGA y FG% desglosados por zona oficial de lanzamiento',
    benchmark: 'Zona Restringida élite ≥68% · Triple de Esquina élite ≥40% · Triple Frontal élite ≥37%',
  },
  {
    code: 'Drives (Penetraciones)',
    name: 'Penetraciones a Canasta desde el Perímetro (Tracking)',
    category: 'Tracking, Zonas y Playtypes',
    description:
      'Ataques botando desde más de 6 metros en dirección al aro. Incluye frecuencia por partido, PTS, FG%, % de pases generados desde el drive y % de pérdidas.',
    formula: 'Tracking óptico NBA.com (MeasureType=Drives)',
    benchmark: '12+ Drives/PJ identifica motores primarios que rompen la primera línea defensiva',
  },
  {
    code: 'Catch & Shoot vs Pull-Up',
    name: 'Tiro en Recepción vs Tiro tras Bote (Tracking Shooting)',
    category: 'Tracking, Zonas y Playtypes',
    description:
      'Catch & Shoot mide lanzamientos rápidos (<2s tras pase y ≤1 bote). Pull-Up mide tiros generados por el propio jugador tras botar frente a su defensor.',
    formula: 'Puntos, FGA, FG%, 3P% y eFG% oficiales en ambos contextos (NBA.com Tracking)',
    benchmark: 'C&S 3P% >39% abre el campo · Pull-Up eFG% >52% distingue a anotadores 1v1 élite',
  },
  {
    code: 'Potential AST & AST Pts Created',
    name: 'Asistencias Potenciales, Secundarias y Puntos Creados',
    category: 'Tracking, Zonas y Playtypes',
    description:
      'Pases directos que terminan en tiro (entre o no), pases previos a la asistencia (Secondary/Hockey AST) y puntos totales producidos por las asistencias del jugador.',
    formula: 'Tracking óptico NBA.com Passing (Passes Made, Potential AST, Secondary AST, AST Pts Created)',
    benchmark: '12+ Potential AST/PJ refleja creación pura sin depender del acierto puntual del compañero',
  },
  {
    code: 'Touches & Time of Poss',
    name: 'Toques de Balón, Zonas de Toque y Tiempo de Posesión',
    category: 'Tracking, Zonas y Playtypes',
    description:
      'Total de contactos con el balón por partido, minutos reales sosteniendo/botando el balón (Time of Poss), y toques específicos en Campo Delantero, Pintura, Poste Bajo y Codo (Elbow).',
    formula: 'Tracking óptico NBA.com Possessions',
    benchmark: '75+ toques y 6.0+ min de posesión = director principal · 8+ toques en Pintura = pívot ancla',
  },
  {
    code: 'Speed & Distance / Reb Chances',
    name: 'Distancia (Millas), Velocidad (MPH) y Oportunidades de Rebote',
    category: 'Tracking, Zonas y Playtypes',
    description:
      'Distancia recorrida en millas y velocidad media (ofensiva/defensiva) en mph, junto a las oportunidades reales de rebote cercanas al balón (Reb Chances) y % de rebotes contestados cuerpo a cuerpo.',
    formula: 'Tracking óptico NBA.com SpeedDistance & Rebounding',
    benchmark: '2.5+ millas/PJ (~4 km) gran desgaste · ≥58% conversión de Reb Chances = élite posicional',
  },
  {
    code: 'PPP y Percentil (Synergy Playtypes)',
    name: 'Eficiencia Táctica por Tipo de Jugada (Ofensiva y Defensiva)',
    category: 'Tracking, Zonas y Playtypes',
    description:
      'Evalúa cuánta frecuencia (%Pos) y qué rentabilidad en Puntos por Posesión (PPP) logra o concede en 11 jugadas tácticas: Aislamiento, Pick&Roll Manejador/Bloqueador, Spot-Up, Corte, Poste Bajo, Mano a Mano, Transición, Off-Screen y Putbacks.',
    formula: 'PPP = Puntos Totales en la acción / Posesiones Finalizadas · Percentil = Rango NBA 0–100',
    benchmark: 'Ataque: ≥1.05 PPP (Percentil ≥75) es élite · Defensa: ≤0.88 PPP permitido es cerrojo élite',
  },
  {
    code: 'On / Off Net Swing & Lineups',
    name: 'Diferencial On/Off Court y Net Rating de Alineaciones',
    category: 'Tracking, Zonas y Playtypes',
    description:
      'On/Off Swing compara el Net Rating del equipo con el jugador en pista (ON) frente a cuando descansa (OFF). Lineups audita el rendimiento real de quintetos de 5 y dúos de 2 jugadores.',
    formula: 'Net Swing = NetRtg(ON) − NetRtg(OFF) · Lineup NetRtg = OffRtg − DefRtg del quinteto',
    benchmark: '+6.0 Net Swing confirma impacto transformador en la marcha colectiva de la franquicia',
  },

  // Clutch, Defensa e Infracciones
  {
    code: 'Clutch (Últ. 5 min · ±5 PTS)',
    name: 'Rendimiento en Finales Apretados Oficiales NBA.com',
    category: 'Clutch, Defensa e Infracciones',
    description:
      'Métricas aisladas exclusivamente cuando restan ≤5:00 minutos del 4º cuarto o prórroga y el margen en el marcador es de 5 puntos o menos.',
    formula: 'Filtrado oficial NBA.com (Ahead or Behind 5 Pts · Last 5 Minutes)',
    benchmark: 'Balance positivo en finales cerrados, NetRtg > +5.0 y USG% alto definen a los cerradores élite',
  },
  {
    code: 'DFG% / Diff% / DEF WS',
    name: 'Acierto Defendido (DFG%), Diferencial y Defensive Win Shares',
    category: 'Clutch, Defensa e Infracciones',
    description:
      'DFG% mide el % de acierto real de los atacantes cuando este defensor es el más cercano. Diff% compara ese acierto frente al promedio normal del atacante. DEF WS mide victorias defensivas aportadas.',
    formula: 'Diff% = DFG% permitido − Normal FG% del tirador defendido (negativo = mejor defensa)',
    benchmark: 'Diff% de −3.5% o inferior = defensor disruptivo · −6.0% cerca del aro = protector élite',
  },
  {
    code: 'Opp 4 Factors & Opp Stats',
    name: 'Cuatro Factores y Estadísticas Permitidas al Rival (Opponent)',
    category: 'Clutch, Defensa e Infracciones',
    description:
      'Audita los 4 Factores Defensivos concedidos al oponente (Opp eFG%, Opp TOV% forzado, Opp OREB% concedido y Opp FTA Rate) además de puntos, porcentajes, pintura y contraataques encajados.',
    formula: 'NBA.com Four Factors & MeasureType=Opponent',
    benchmark: 'Opp eFG% <52.0% y Opp TOV% forzado >14.5% sostienen las mejores defensas de la NBA',
  },
  {
    code: 'PF / PFD / BLKA',
    name: 'Faltas Cometidas (PF), Faltas Recibidas (PFD) y Tapones Recibidos (BLKA)',
    category: 'Clutch, Defensa e Infracciones',
    description:
      'PF mide faltas personales cometidas; PFD (Personal Fouls Drawn) mide cuántas faltas obliga a cometer al rival; BLKA (Blocked Field Goal Attempts) cuenta cuántas veces le taponan sus lanzamientos.',
    formula: 'Registros oficiales NBA.com Base por partido',
    benchmark: '6.0+ PFD/PJ distingue a atacantes imparables · <0.6 BLKA/PJ refleja gran lectura en el aro',
  },
  {
    code: 'Violations (Infracciones NBA.com)',
    name: 'Catálogo Oficial de 19 Violaciones Reglamentarias',
    category: 'Clutch, Defensa e Infracciones',
    description:
      'Desglose completo oficial NBA.com: Pasos (Travels), Dobles, Acompañar Balón, 3 Segundos Ofensivos y Defensivos, 5s, 8s, Reloj de 24s, Campo Atrás, Pie (Kick Ball), Falta Ataque/Carga, Interferencias (Goaltending) e Invasiones.',
    formula: 'Conteo acumulado oficial NBA.com Violations en la temporada seleccionada',
    benchmark: 'Distingue pérdidas técnicas evitables (pasos/3s/24s) de pérdidas forzadas por robo rival',
  },

  // ==========================================
  // CAPAS AVANZADAS INDIVIDUALES Y COLECTIVAS
  // ==========================================

  // Zonas de Tiro Oficiales
  {
    code: 'raFgPct',
    name: 'Acierto en Zona Restringida (Aro · RA FG%)',
    category: 'Tracking, Zonas y Playtypes',
    description: 'Eficacia en tiros de campo dentro del semicírculo de carga (Restricted Area, distancia 0–4 pies del aro). Mide la capacidad finalizadora bajo el aro.',
    formula: 'raFgm / raFga × 100',
    benchmark: 'Media NBA ~65.1% · Jugadores de élite en el aro > 70.0% · Pívots dominantes > 74.0%',
  },
  {
    code: 'paintNonRaFgPct',
    name: 'Pintura Fuera de Zona Restringida (Floater Zone · Paint Non-RA)',
    category: 'Tracking, Zonas y Playtypes',
    description: 'Acierto en la zona pintada pero alejado del semicírculo del aro (4–14 pies). Zona típica de tiros flotantes (floaters), ganchos cortos y suspensiones cortas.',
    formula: 'paintNonRaFgm / paintNonRaFga × 100',
    benchmark: 'Media NBA ~41.8% · Especialistas en floaters > 47.0%',
  },
  {
    code: 'midFgPct',
    name: 'Media Distancia (Mid-Range FG%)',
    category: 'Tracking, Zonas y Playtypes',
    description: 'Tiros de 2 puntos lanzados desde fuera de la pintura hasta la línea de 3 puntos (14–23 pies). Esencial para desatascar defensas cerradas en playoffs.',
    formula: 'midFgm / midFga × 100',
    benchmark: 'Media NBA ~37.1% · Maestros de media distancia (DeRozan, Durant, Paul) > 46.0%',
  },
  {
    code: 'corner3FgPct',
    name: 'Triple desde las Esquinas (Corner 3 FG%)',
    category: 'Tracking, Zonas y Playtypes',
    description: 'Acierto desde las esquinas izquierda y derecha (22 pies, el tiro de 3 más corto de la pista). Clave en esquemas de espaciado y generadores que atraen ayudas.',
    formula: '(lc3Fgm + rc3Fgm) / (lc3Fga + rc3Fga) × 100',
    benchmark: 'Media NBA ~38.0% · Especialistas 3&D de esquina > 42.0%',
  },
  {
    code: 'ab3FgPct',
    name: 'Triple Frontal y Alas (Above the Break 3 FG%)',
    category: 'Tracking, Zonas y Playtypes',
    description: 'Acierto en triples lanzados desde la cabecera o las alas a 23.75 pies. Requiere mayor rango de tiro y suele ser generado tras bote o pick & roll.',
    formula: 'ab3Fgm / ab3Fga × 100',
    benchmark: 'Media NBA ~33.1% · Tiradores de alto volumen > 37.5%',
  },

  // Clutch (< 5 min, ±5 pts)
  {
    code: 'clNetRtg',
    name: 'Net Rating en Situaciones Clutch (Últ. 5 min · ±5 pts)',
    category: 'Clutch, Defensa e Infracciones',
    description: 'Diferencial neto de puntos por 100 posesiones en los últimos 5 minutos de partidos apretados con margen de 5 puntos o menos. El mejor indicador de solvencia competitiva en finales.',
    formula: 'clOffRtg − clDefRtg en minutos clutch',
    benchmark: 'Media NBA ~+0.3 · Equipos y jugadores decisivos en finales > +10.0',
  },
  {
    code: 'clTsPct',
    name: 'True Shooting % en Situaciones Clutch',
    category: 'Clutch, Defensa e Infracciones',
    description: 'Eficacia anotadora real bajo máxima presión defensiva en finales igualados, ponderando triples y tiros libres.',
    formula: 'clPts / (2 × (clFga + 0.44 × clFta)) × 100',
    benchmark: 'Media NBA ~53.0% · Finalizadores letales en clutch > 60.0%',
  },
  {
    code: 'clUsgPct',
    name: 'Porcentaje de Uso en Situaciones Clutch (USG% Clutch)',
    category: 'Clutch, Defensa e Infracciones',
    description: 'Proporción de jugadas que asume directamente el jugador (tiros, tiros libres o pérdidas) mientras está en pista en los últimos 5 minutos cerrados.',
    formula: 'Posesiones finalizadas por el jugador / posesiones totales del equipo en pista',
    benchmark: 'Media NBA ~19.0% · Primeras espadas de la liga en el clutch > 33.0%',
  },
  {
    code: 'buzzerBeater',
    name: 'Buzzer Beaters (Canastas Ganadoras sobre la Bocina)',
    category: 'Clutch, Defensa e Infracciones',
    description: 'Lanzamiento encestado que entra cuando el reloj del partido expira exactamente a 0.0 segundos, dando la victoria directa al equipo sin opción de respuesta rival.',
    formula: 'Tiro ganador encestado con reloj de partido en 0.0s en el 4Q o Prórroga',
    benchmark: 'Acontecimiento extraordinario en la NBA: apenas suceden entre 10 y 18 buzzer beaters en toda la temporada regular.',
  },
  {
    code: 'gameWinner',
    name: 'Game Winners (Tiros Decisivos en los Segundos Finales)',
    category: 'Clutch, Defensa e Infracciones',
    description: 'Canasta decisiva anotada en los últimos segundos de partido (≤ 10.0s) que coloca a su equipo por delante en el marcador para sellar el triunfo definitivo.',
    formula: 'Tiro encestado en ≤10.0s finales para remontar o romper empate y ganar el encuentro',
    benchmark: 'Distingue a los cerradores más fiables y fríos de la competición (Kobe, Jordan, Lillard, Doncic).',
  },

  // Hustle & Defensa Avanzada
  {
    code: 'contestedShots',
    name: 'Tiros Punteados (Contested Shots)',
    category: 'Zona y Hustle (Intangibles)',
    description: 'Veces por partido que un defensor levanta los brazos y se interpone activamente para dificultar el lanzamiento del rival (desglosado en tiros de 2PT y 3PT).',
    formula: 'contestedShots2pt + contestedShots3pt (Tracking oficial Hustle)',
    benchmark: 'Media NBA ~3.6 tiros punteados por jugador · Pívots protectores de élite > 9.0',
  },
  {
    code: 'deflections',
    name: 'Desvíos de Balón Defensivos (Deflections)',
    category: 'Zona y Hustle (Intangibles)',
    description: 'Acciones defensivas donde el jugador toca o desvía un pase o balón controlado por el rival sin que termine necesariamente en robo oficial. El mejor termómetro de actividad de manos.',
    formula: 'Registro oficial NBA.com Hustle Stats',
    benchmark: 'Media NBA ~1.7 por partido · Defensores exteriores más agresivos de la liga > 3.5',
  },
  {
    code: 'chargesDrawn',
    name: 'Faltas en Ataque Forzadas (Charges Drawn)',
    category: 'Zona y Hustle (Intangibles)',
    description: 'Faltas en ataque recibidas por plantarse correctamente en la trayectoria del atacante rival. Máximo sacrificio del cuerpo en ayuda defensiva.',
    formula: 'Total de cargas forzadas en la temporada / partidos jugados',
    benchmark: 'Líderes de la liga > 0.3 cargas/partido (aprox. 20–25 en una temporada)',
  },
  {
    code: 'screenAssists',
    name: 'Bloqueos con Asistencia (Screen Assists)',
    category: 'Zona y Hustle (Intangibles)',
    description: 'Bloqueos directos o indirectos colocados por el jugador que desembocan directamente en una canasta de su compañero de equipo.',
    formula: 'Screen assists por partido · screenAstPts = puntos generados de esas pantallas',
    benchmark: 'Media NBA ~0.7 por partido · Pívots bloqueadores de referencia (Gobert, Sabonis, Jokic) > 4.5',
  },
  {
    code: 'boxOuts',
    name: 'Cierres de Rebote (Box Outs)',
    category: 'Zona y Hustle (Intangibles)',
    description: 'Acciones de interposición física con la espalda para impedir que los rivales luchen por el balón en el aire, facilitando que el propio equipo asegure la posesión.',
    formula: 'offBoxOuts + defBoxOuts por partido',
    benchmark: 'Media NBA ~0.6 por jugador · Interiores de trabajo sucio > 3.0 por partido',
  },
  {
    code: 'dFgPct',
    name: 'Porcentaje de Tiro Permitido al Rival (Defended FG%)',
    category: 'Clutch, Defensa e Infracciones',
    description: 'Porcentaje de acierto en tiros de campo que consiguen los rivales cuando este defensor es el más cercano al tiro en el momento del lanzamiento.',
    formula: 'dFgm / dFga de los atacantes defendidos',
    benchmark: 'Media NBA ~46.1% · Diferencial de acierto (pctPlusMinus): −4.0 pp o menos indica defensor de impacto élite',
  },

  // Tracking Óptico (Second Spectrum)
  {
    code: 'drives',
    name: 'Penetraciones a Canasta (Drives por partido)',
    category: 'Tracking, Zonas y Playtypes',
    description: 'Acciones en las que el jugador parte a más de 20 pies del aro con el balón controlado y penetra botando hasta una distancia de 10 pies o menos de la canasta.',
    formula: 'Penetraciones totales / partidos jugados (NBA Tracking)',
    benchmark: 'Media NBA ~5.9 penetraciones/PJ · Generadores penetradores top (SGA, Morant, Brunson) > 16.0',
  },
  {
    code: 'catchShootPts',
    name: 'Puntos en Recepción y Tiro (Catch & Shoot)',
    category: 'Tracking, Zonas y Playtypes',
    description: 'Puntos anotados en lanzamientos ejecutados de forma inmediata tras recibir el pase sin dar botes previos (mínimo tiempo de contacto).',
    formula: 'Puntos totales en tiros C&S por partido',
    benchmark: 'Media NBA ~2.8 pts · Especialistas y aleros tiradores > 7.0 pts con > 40.0% 3P',
  },
  {
    code: 'pullUpPts',
    name: 'Puntos en Tiro Tras Bote (Pull-Up Shots)',
    category: 'Tracking, Zonas y Playtypes',
    description: 'Puntos anotados en tiros de campo en suspensión ejecutados tras uno o varios botes previos. Marca la diferencia en creadores de 1 contra 1.',
    formula: 'Puntos totales en tiros pull-up por partido',
    benchmark: 'Media NBA ~1.8 pts · Superestrellas anotadoras sobre bote (Curry, Doncic, Mitchell) > 9.0 pts',
  },
  {
    code: 'potentialAst',
    name: 'Asistencias Potenciales (Potential Assists)',
    category: 'Tracking, Zonas y Playtypes',
    description: 'Pases dados por el jugador que desembocan en un intento directo de tiro de un compañero, sin importar si el compañero encesta o falla el lanzamiento.',
    formula: 'Pases con opción directa de tiro recibidos por compañeros',
    benchmark: 'Media NBA ~4.5 asistencias potenciales/PJ · Mejores pasadores de la liga > 15.0',
  },
  {
    code: 'touches',
    name: 'Toques de Balón y Tiempo de Posesión (Touches & Poss)',
    category: 'Tracking, Zonas y Playtypes',
    description: 'Total de veces que el jugador contacta con el balón por partido, junto a los minutos totales en los que tiene el balón bajo su control.',
    formula: 'Contactos con balón por partido · timeOfPoss (minutos/PJ)',
    benchmark: 'Media NBA ~35.2 toques/PJ · Bases directores con alto balón > 80.0 toques y > 7.0 min de posesión',
  },

  // Synergy Playtypes
  {
    code: 'ptPrbhPpp',
    name: 'Pick & Roll Manejador (PR Ball Handler PPP)',
    category: 'Tracking, Zonas y Playtypes',
    description: 'Eficiencia en puntos por posesión (PPP) lograda por el jugador con balón cuando juega un bloqueo directo (anotando, recibiendo falta o perdiendo el balón).',
    formula: 'Puntos obtenidos en P&R Manejador / Posesiones de P&R Manejador',
    benchmark: 'Media NBA ~0.84 PPP · Bases de élite > 0.98 PPP con alto volumen',
  },
  {
    code: 'ptPrrPpp',
    name: 'Pick & Roll Continuador (PR Roll Man PPP)',
    category: 'Tracking, Zonas y Playtypes',
    description: 'Eficacia en puntos por posesión cuando el jugador es el bloqueador y continúa hacia el aro (roll), se abre al triple (pop) o se frena a media distancia (short roll).',
    formula: 'Puntos obtenidos en P&R Continuador / Posesiones finalizadas',
    benchmark: 'Media NBA ~1.14 PPP · Pívots finalizadores de élite > 1.30 PPP',
  },
  {
    code: 'ptIsoPpp',
    name: 'Aislamiento (Isolation 1 vs 1 PPP)',
    category: 'Tracking, Zonas y Playtypes',
    description: 'Rendimiento en aclarados individuales de 1 contra 1 sin bloqueos directos previos. Mide la capacidad pura de desequilibrio individual.',
    formula: 'Puntos en Aislamiento / Posesiones de Aislamiento',
    benchmark: 'Media NBA ~0.92 PPP · Especialistas anotadores de aclarado > 1.05 PPP',
  },
  {
    code: 'ptSpotupPpp',
    name: 'Tiro Tras Pase / Espaciado (Spot-Up PPP)',
    category: 'Tracking, Zonas y Playtypes',
    description: 'Eficacia en posesiones donde el jugador recibe abierto en el perímetro y decide tirar inmediatamente o atacar la recuperación del defensor (closeout).',
    formula: 'Puntos en Spot-Up / Posesiones de Spot-Up',
    benchmark: 'Media NBA ~1.03 PPP · Triplistas de espaciado élite > 1.18 PPP',
  },
  {
    code: 'ptTransPpp',
    name: 'Transición Rápida (Transition PPP)',
    category: 'Tracking, Zonas y Playtypes',
    description: 'Eficacia en contragolpes y transiciones ofensivas antes de que la defensa rival consiga estructurarse a media cancha.',
    formula: 'Puntos en Transición / Posesiones de Transición',
    benchmark: 'Media NBA ~1.12 PPP · Equipos veloces y finalizadores en carrera > 1.25 PPP',
  },

  // Scoring Splits
  {
    code: 'pctPtsPaint',
    name: 'Porcentaje de Puntos en la Pintura (% PTS Paint)',
    category: 'Básica y Tiro',
    description: 'Proporción de los puntos totales anotados por el jugador o equipo que provienen de la zona pintada.',
    formula: 'ptsPaint / PTS Totales × 100',
    benchmark: 'Media NBA ~41.8% · Pívots e interiores dominantes > 65.0% · Equipos atacantes de aro > 48.0%',
  },
  {
    code: 'pctPtsFb',
    name: 'Porcentaje de Puntos en Contraataque (% PTS Fast Break)',
    category: 'Básica y Tiro',
    description: 'Proporción de puntos anotados en carrera al contragolpe en los primeros segundos de posesión.',
    formula: 'ptsFastBreak / PTS Totales × 100',
    benchmark: 'Media NBA ~13.3% · Franquicias de ritmo veloz > 17.5%',
  },
  {
    code: 'pctPts2ndChance',
    name: 'Porcentaje de Puntos de 2ª Oportunidad (% PTS 2nd Chance)',
    category: 'Básica y Tiro',
    description: 'Proporción de puntos anotados tras conseguir un rebote ofensivo en la misma jugada.',
    formula: 'pts2ndChance / PTS Totales × 100',
    benchmark: 'Media NBA ~14.0% · Equipos dominantes en el rebote ofensivo > 18.0%',
  },
  {
    code: 'pctPtsOffTov',
    name: 'Puntos Tras Pérdida del Rival (% PTS Off TOV)',
    category: 'Básica y Tiro',
    description: 'Puntos obtenidos directamente en las posesiones posteriores a forzar un robo o pérdida al rival.',
    formula: 'ptsOffTov / PTS Totales × 100',
    benchmark: 'Media NBA ~16.8% · Defensas presionante con altos desvíos > 20.0%',
  },
  {
    code: 'pctAstFgm',
    name: 'Porcentaje de Canastas Asistidas (% AST FGM)',
    category: 'Rebote y Creación',
    description: 'Proporción de tiros de campo encestados que proceden de una asistencia previa de un compañero. Refleja la naturaleza colectiva vs. individual de la anotación.',
    formula: 'Tiros de campo asistidos / FGM Totales × 100',
    benchmark: 'Media NBA ~69.8% · Tiradores de rol > 85.0% · Generadores sobre bote auto-asistidos < 35.0%',
  },

  // Infracciones Específicas
  {
    code: 'travel',
    name: 'Pasos (Travels por partido)',
    category: 'Clutch, Defensa e Infracciones',
    description: 'Infracción por mover el pie de pivote o dar más pasos de los permitidos reglamentariamente antes o después de botar el balón.',
    formula: 'Violaciones de pasos en la temporada / partidos jugados',
    benchmark: 'Media NBA ~0.058 pasos/PJ · Jugadores con arranques explosivos en penetración suelen acumular más',
  },
  {
    code: 'defThreeSec',
    name: 'Tres Segundos Defensivos (Defensive 3-Seconds)',
    category: 'Clutch, Defensa e Infracciones',
    description: 'Infracción pitada al defensor que permanece en la pintura más de 3 segundos sin estar defendiendo activamente a un atacante a distancia de un brazo. Concede 1 tiro libre y posesión.',
    formula: 'Infracciones de 3s defensivos en la temporada / partidos jugados',
    benchmark: 'Media NBA ~0.013 por partido · Pívots intimidadores que custodian el aro acumulan la mayoría',
  },
  {
    code: 'offFoul',
    name: 'Faltas en Ataque Cometidas (Offensive Fouls)',
    category: 'Clutch, Defensa e Infracciones',
    description: 'Faltas personales cometidas por el jugador cuando su equipo tiene la posesión (cargas con el hombro, pantallas ilegales o manotazos para ganar espacio).',
    formula: 'Faltas en ataque totales / partidos jugados',
    benchmark: 'Media NBA ~0.19 por partido · Bloqueadores intensos y penetradores físicos promedian más de 0.40',
  },

  // On / Off Court e Impacto
  {
    code: 'netDiff',
    name: 'Diferencial Neto On/Off (Net Differential)',
    category: 'Avanzada y 4 Factores',
    description: 'Diferencia en el Net Rating del equipo cuando el jugador está en la pista frente a cuando está en el banquillo. Aísla el valor real del reemplazo posicional.',
    formula: 'NetRtg (ON) − NetRtg (OFF)',
    benchmark: 'Media NBA ~0.0 · Jugadores verdaderamente transformadores en la rotación > +8.0 pp',
  },
  {
    code: 'lineupNetRtg',
    name: 'Net Rating de Alineaciones (Quintetos y Parejas)',
    category: 'Avanzada y 4 Factores',
    description: 'Eficiencia neta combinada de un quinteto de 5 jugadores o una pareja de 2 jugadores cuando coinciden juntos sobre el parqué.',
    formula: 'OffRtg de la alineación − DefRtg de la alineación',
    benchmark: 'Quintetos de élite con alto volumen de minutos > +12.0 NetRtg',
  },

  // Motor de Anomalías y Contexto
  {
    code: 'Estado de Forma (0–100)',
    name: 'Índice Compuesto de Estado de Forma Reciente',
    category: 'Motor de Anomalías',
    description:
      'Responde quién es el jugador más en forma en la Ventana seleccionada (3, 5, 7, 10, 15, 20 o 1–82 PJ). Combina rendimiento absoluto frente a la NBA, mejora respecto a su propia media y regularidad partido a partido, excluyendo automáticamente lesionados o inactivos.',
    formula:
      'Forma = (Peso₁ × Nivel NBA) + (Peso₂ × Salto vs Media) + (Peso₃ × Regularidad) · por defecto 45% + 35% + 20% (configurable en Admin)',
    benchmark:
      '80+ En llamas · 67–79 Muy en forma · 56–66 Al alza · 43–55 Estable · <43 En bache (baremos configurables en Zona Admin)',
  },
  {
    code: 'Nivel NBA (Forma)',
    name: 'Pilar 1 del Estado de Forma · Producción Real frente a la Liga',
    category: 'Motor de Anomalías',
    description:
      'Evalúa la producción bruta y eficiencia real del jugador en la ventana frente al estándar de rotación NBA (50 = media de rotación), evitando que un suplente de pocos minutos lidere el ranking por duplicar un promedio muy bajo.',
    formula:
      'Z-scores vs NBA en Game Score, PTS, AST, REB, TS%, Stocks y Triples escalados a 0–100',
    benchmark: '70+ rendimiento de estrella NBA en el tramo · 50 jugador medio de rotación',
  },
  {
    code: 'Salto vs Media (Forma)',
    name: 'Pilar 2 del Estado de Forma · Impulso frente a su Línea Base',
    category: 'Motor de Anomalías',
    description:
      'Mide cuánto ha mejorado o caído el jugador durante la ventana activa respecto a su propio promedio de temporada (50 = exactamente en su media anual).',
    formula:
      'Variación suavizada por muestra de Game Score, PTS, PRA y TS% frente a su promedio anual',
    benchmark: '65+ irrupción clara sobre su estándar · <40 bajón notable respecto a su temporada',
  },
  {
    code: 'Regularidad (Forma)',
    name: 'Pilar 3 del Estado de Forma · Consistencia en la Ventana',
    category: 'Motor de Anomalías',
    description:
      'Comprueba si el buen momento se sostiene noche tras noche dentro de la ventana o si está inflado por una sola noche aislada.',
    formula:
      'Tasa de partidos cumpliendo su estándar + baja dispersión (CV) + suelo mínimo de rendimiento en la ventana',
    benchmark: '75+ fiabilidad alta partido a partido · <45 rendimiento muy irregular',
  },
  {
    code: 'Z-Score (σ)',
    name: 'Puntuación de Desviación Típica Propia',
    category: 'Motor de Anomalías',
    description:
      'Mide cuántas desviaciones estándar se aleja el promedio reciente de un jugador o equipo respecto a su propia media y volatilidad habitual.',
    formula: 'Z = (Media Ventana − Media Base) / Desviación Estándar Base (σ)',
    benchmark: '|Z| ≥ 1.2σ tendencia clara · |Z| ≥ 1.8σ anomalía fuerte · |Z| ≥ 2.2σ suceso extremo',
  },
  {
    code: '% Delta',
    name: 'Variación Porcentual Reciente',
    category: 'Motor de Anomalías',
    description:
      'Porcentaje relativo de subida o caída entre la ventana activa (3, 5, 7, 10, 15, 20 o 1–82 PJ) y la media base de referencia.',
    formula: '((Media Ventana − Media Base) / Media Base) × 100',
    benchmark: '±15% variación moderada · ±25% o superior cambio drástico de producción',
  },
  {
    code: 'Consistencia (0–100)',
    name: 'Índice de Regularidad Estadística y Banda 1σ',
    category: 'Motor de Anomalías',
    description:
      'Puntuación inversa al coeficiente de variación (σ / media) sobre PRA, acompañada de su banda habitual Suelo–Techo (Media ± 1σ, ~68% de noches).',
    formula: 'Escala 0–100 inversa a CV = σ(PRA) / Media(PRA)',
    benchmark: '78–98 "Reloj suizo" · 62–77 "Estable" · 46–61 "Variable" · <46 "Todo o nada"',
  },
  {
    code: 'B2B (Back-to-Back)',
    name: 'Partido sin Días de Descanso',
    category: 'Equipo y Contexto',
    description:
      'Encuentro disputado en días naturales consecutivos (0 días libres respecto al partido anterior).',
    formula: 'Fecha Partido Actual − Fecha Partido Previo = 1 día natural (0 días descanso)',
    benchmark: 'Clave para explicar rotaciones cortas de minutos, caídas de piernas en 3P% y DefRtg',
  },
  {
    code: 'Media NBA (Barra Central)',
    name: 'Referencia Visual frente al Promedio Real de la Liga',
    category: 'Motor de Anomalías',
    description:
      'En Modo Sencillo y en el Inspector lateral, cada barra horizontal sitúa exactamente en su marca blanca central (50%) el promedio real de los jugadores de rotación o de las 30 franquicias NBA.',
    formula: 'Posición relativa (Z-Score frente a la liga) sobre la muestra activa cargada',
    benchmark: 'Élite NBA (~top 10%) · Destacado · En media NBA · Bajo media',
  },

  // Etiquetas del Analizador de Jornadas (03A y 03B)
  {
    code: 'Explosión: Puntería (TS%)',
    name: 'Noche de Acierto Extraordinario en el Lanzamiento',
    category: 'Motor de Anomalías',
    description:
      'El jugador firma una noche de efectividad quirúrgica superando en +10 puntos porcentuales o más su True Shooting % habitual con un minutaje similar en pista (diferencia <4 MIN).',
    formula: 'tsDiff = TS%(Noche) − TS%(Media 2026-27) ≥ +10.0 pp · minDiff < 4.0 MIN',
    benchmark: 'Producción impulsada por puntería pura (TC, triples y TL) sin necesidad de recibir más minutos.',
  },
  {
    code: 'Explosión: Triples (3PM)',
    name: 'Exhibición Triplista desde el Perímetro',
    category: 'Motor de Anomalías',
    description:
      'Anota 4 o más triples en la noche, superando con holgura (al menos +3 triples extra) su promedio habitual en la temporada regular 2026-27.',
    formula: 'fg3m ≥ 4 · (fg3m − fg3mAvg) ≥ +3.0 · Z-Score Triples ≥ +1.8σ',
    benchmark: 'Muñeca ardiendo desde el perímetro que desequilibra las defensas rivales.',
  },
  {
    code: 'Explosión: Dominio en el Rebote',
    name: 'Salto Atípico en Capturas Totales',
    category: 'Motor de Anomalías',
    description:
      'Control abrumador de los tableros con al menos 10 rebotes y una desviación destacada (+4 o más) sobre su media habitual de la temporada 2026-27.',
    formula: 'rebounds ≥ 10 · (rebounds − rebAvg) ≥ +4.0 · Z-Score Rebotes ≥ +1.9σ',
    benchmark: 'Imposición física o emparejamientos tácticos muy favorables en la pintura.',
  },
  {
    code: 'Explosión: Recital en la Dirección',
    name: 'Distribución y Generación de Élite',
    category: 'Motor de Anomalías',
    description:
      'Reparte 8 o más asistencias superando en al menos 4 pases de canasta su promedio de la temporada 2026-27 con Z-Score ≥ 1.9σ.',
    formula: 'assists ≥ 8 · (assists − astAvg) ≥ +4.0 · Z-Score Asistencias ≥ +1.9σ',
    benchmark: 'Asume la batuta del equipo con visión de pase muy por encima de su estándar habitual.',
  },
  {
    code: 'Explosión: Expansión de Minutos y Rol',
    name: 'Salto Estadístico por Mayor Rotación',
    category: 'Motor de Anomalías',
    description:
      'La explosión numérica en puntos y valoración viene respaldada directamente por un incremento de +5 o más minutos respecto a su media.',
    formula: 'minDelta = MIN(Noche) − MIN(Media 2026-27) ≥ +5.0 MIN con Z-Score global ≥ +1.8σ',
    benchmark: 'Señal de consolidación estructural: suele sostenerse mejor en el tiempo si el entrenador mantiene los minutos.',
  },
  {
    code: 'Explosión: Reaparición / Debut',
    name: 'Debut en Temporada o Regreso tras Lesión',
    category: 'Motor de Anomalías',
    description:
      'Disputa su primer partido oficial en la temporada regular 2026-27 o regresa de baja médica prolongada con impacto numérico instantáneo.',
    formula: 'priorGames.length === 0 en la temporada 2026-27 con alta producción anotadora y valoración',
    benchmark: 'Estreno directo con protagonismo destacado en la rotación.',
  },
  {
    code: 'Explosión: Despliegue Sobresaliente',
    name: 'Exhibición Anotadora o Valoración Integral Disparada',
    category: 'Motor de Anomalías',
    description:
      'Salto anotador masivo (+8 o más puntos sobre su promedio de temporada) o impacto Game Score global extraordinario.',
    formula: 'ptsDelta ≥ +8.0 con Z(PTS) ≥ +1.8σ o Z(GameScore) ≥ +1.8σ',
    benchmark: 'Noche de plenitud ofensiva o impacto global en todas las facetas del juego.',
  },
  {
    code: 'Explosión: Muralla Defensiva en Stocks',
    name: 'Festival Defensivo en Robos y Tapones',
    category: 'Motor de Anomalías',
    description:
      'Exhibición defensiva de élite sumando 5 o más stocks (robos + tapones) o superando en +2.5 stocks su promedio habitual de temporada con Z-Score defensivo destacado.',
    formula: 'stocks ≥ 5 o ((stocks − stocksAvg) ≥ +2.5 con Z(stocks) ≥ +1.6σ)',
    benchmark: 'Impacto defensivo mayúsculo: alteró tiros del rival, cortó líneas de pase y protegió la pintura.',
  },
  {
    code: 'Batacazo: Lastrado por Faltas',
    name: 'Problemas de Faltas y Corte de Minutaje',
    category: 'Motor de Anomalías',
    description:
      'Titular habitual que comete 5 o más faltas (o 4 faltas tempranas que fuerzan al entrenador a sentarlo perdiendo ≥6 minutos sobre su media), impidiéndole desarrollar su juego ofensivo.',
    formula: 'minAvg ≥ 25 · ptsAvg ≥ 15 · (fouls ≥ 5 o (fouls ≥ 4 · minDelta ≤ −6.0))',
    benchmark: 'Causa táctica externa; su rol permanece intacto para la siguiente cita sin riesgo de pérdida de estatus.',
  },
  {
    code: 'Batacazo: Sangría de Pérdidas',
    name: 'Colapso en el Manejo de Posesiones',
    category: 'Motor de Anomalías',
    description:
      'Generador o referente ofensivo que pierde 5 o más balones sumando al menos +2.5 pérdidas por encima de su promedio habitual, lastrando el ritmo de su equipo.',
    formula: 'minAvg ≥ 25 · ptsAvg ≥ 15 · tov ≥ 5 · (tov − tovAvg) ≥ +2.5',
    benchmark: 'Refleja asfixia ante trampas defensivas (traps/2v1) o desconexión en la toma de decisiones con el balón.',
  },
  {
    code: 'Batacazo: Pólvora Mojada (3PM)',
    name: 'Apagón Exterior en Triplistas Habituales',
    category: 'Motor de Anomalías',
    description:
      'Especialista exterior (media ≥2.0 triples por noche) que lanza 5 o más intentos pero mete como máximo 1 triple, perdiendo ≥2.0 triples respecto a su media.',
    formula: 'minAvg ≥ 25 · ptsAvg ≥ 15 · fg3mAvg ≥ 2.0 · fg3a ≥ 5 · fg3m ≤ 1 · (fg3m − fg3mAvg) ≤ −2.0',
    benchmark: 'Varianza pura del tiro exterior. Si los tiros son librados, el volumen de lanzamiento anticipa un rebote anotador inmediato.',
  },
  {
    code: 'Batacazo: Atasco en el Tiro',
    name: 'Desplome de Puntería en Titulares Habituales',
    category: 'Motor de Anomalías',
    description:
      'Titular consolidado (media ≥25 MIN y ≥15 PTS) que juega al menos 16 MIN y sufre un cortocircuito grave de acierto (TS% < 42% o caída ≥12 pp), quedándose al menos 5 puntos por debajo de su media.',
    formula: 'minAvg ≥ 25 · ptsAvg ≥ 15 · ptsDelta ≤ −5.0 · (tsPct < 42.0% o tsDiff ≤ −12.0 pp)',
    benchmark: 'Mantuvo sus tiros y presencia pero no embocó. Suele ser transitorio y rebotar al alza en el siguiente partido.',
  },
  {
    code: 'Batacazo: Apagón en la Dirección (AST)',
    name: 'Bloqueo Creativo en Bases y Facilitadores Élite',
    category: 'Motor de Anomalías',
    description:
      'Generador primario consolidado (media ≥6.0 AST) que reparte 3 o menos asistencias sufriendo una caída de al menos 3.5 pases de canasta respecto a su media.',
    formula: 'minAvg ≥ 25 · astAvg ≥ 6.0 · assists ≤ 3 · (assists − astAvg) ≤ −3.5',
    benchmark: 'Indica ayudas del rival para cortar líneas de pase o desacierto de sus receptores en tiros liberados.',
  },
  {
    code: 'Batacazo: Superado en el Cristal (REB)',
    name: 'Déficit Reboteador en Pívots y Titulares Interiores',
    category: 'Motor de Anomalías',
    description:
      'Interior de referencia (media ≥8.5 REB) capturado en solo 4 o menos rebotes con un déficit de 4.5 o más capturas bajo los aros.',
    formula: 'minAvg ≥ 25 · rebAvg ≥ 8.5 · rebounds ≤ 4 · (rebounds − rebAvg) ≤ −4.5',
    benchmark: 'Provocado por emparejamientos que lo sacan de la zona (pívots tiradores rivales) o desajustes físicos en el rebote defensivo.',
  },
  {
    code: 'Batacazo: Minutos Recortados',
    name: 'Reducción Inusual de Minutaje en Rotación',
    category: 'Motor de Anomalías',
    description:
      'Titular que pierde 8 o más minutos respecto a su estándar habitual de temporada debido a decisiones técnicas del entrenador, emparejamientos pequeños o paliza en el marcador (garbage time).',
    formula: 'minAvg ≥ 25 · ptsAvg ≥ 15 · (minutos − minAvg) ≤ −8.0 MIN',
    benchmark: 'Alerta técnica: conviene verificar si se debió a molestias leves, descarte por quinteto bajo o descanso en tramos finales.',
  },
  {
    code: 'Batacazo: Frenado por la Defensa',
    name: 'Colapso de Producción por Ajuste Defensivo Rival',
    category: 'Motor de Anomalías',
    description:
      'Titular habitual cuya anotación cae al menos 7.5 puntos por debajo de su media debido a menor volumen de tiros, ayudas intensas o defensa en 2v1, sin deberse en exclusiva a faltas o porcentajes.',
    formula: 'minAvg ≥ 25 · ptsAvg ≥ 15 · ptsDelta ≤ −7.5 PTS',
    benchmark: 'El planteamiento defensivo rival logró aislarle del balón, negarle recepciones o forzarle a ceder la responsabilidad.',
  },
  {
    code: 'CH 26-27 (En Ritmo de Récord)',
    name: 'Radar de Career High en Progreso (Promedios de Temporada)',
    category: 'Motor de Anomalías',
    description:
      'Identifica qué veteranos están firmando en 2026-27 su mejor promedio histórico en 13 estadísticas (PTS, REB, AST, 3PM, ROB, TAP, TS%, MIN, PRA, GmSc, TC%, 3P%, TL%) respecto a su mejor temporada anterior cualificada.',
    formula:
      'Promedio 2026-27 vs Máximo histórico previo (con mínimo de PJ actual/previo y suelos mínimos de volumen para evitar falsos positivos)',
    benchmark:
      'Los rookies se excluyen por defecto (con filtro opcional) porque su primer año sería siempre récord; se muestra en verde al superar/igualar y en ámbar al estar "A las puertas".',
  },
  {
    code: 'A las puertas (CH)',
    name: 'Zona Previa al Récord Personal (Configurable en Admin)',
    category: 'Motor de Anomalías',
    description:
      'Clasifica a los jugadores que aún no baten su récord previo pero están dentro de un margen configurable: porcentaje relativo en volumen (PTS, REB, AST...), puntos porcentuales en tiro (TS%, TC%, 3P%, TL%) o unidades en topes de 1 partido.',
    formula:
      'Volumen: (Previo − Actual) / Previo ≤ margen % · Eficiencia: (Previo − Actual) ≤ pts % · Topes 1P: (CH previo − Mejor 26-27) ≤ margen unidades',
    benchmark:
      'Zona segura recomendada en Admin: 3%–7% en volumen, 1.0–2.0 pts en porcentajes y 1–4 unidades según estadística en 1 partido.',
  },
  {
    code: 'Tope 1P 26-27 (CH 1P)',
    name: 'Récords y Casi-Récords de 1 Partido en la Temporada Actual',
    category: 'Motor de Anomalías',
    description:
      'Compara la mejor actuación individual de cada jugador en 2026-27 frente a su Career High previo a esta campaña en PTS, REB, AST, 3PM, ROB, TAP, PRA y Game Score, marcando si lo batió, igualó o rozó.',
    formula:
      'Mejor partido 2026-27 vs Career High de temporadas anteriores (con rival, fecha y margen exacto)',
    benchmark:
      'Permite localizar de un vistazo las explosiones históricas de la temporada y quién se quedó a 1–3 unidades de su techo personal.',
  },
  {
    code: 'Vs Peak (GmSc)',
    name: 'Comparativa del Curso Actual frente a la Temporada Peak',
    category: 'Equipo y Contexto',
    description:
      'Compara el Game Score medio de 2026-27 frente a la mejor temporada global (Peak) de la carrera del jugador para distinguir si está haciendo el mejor año completo de su trayectoria o solo un récord aislado en una categoría.',
    formula: 'GmSc medio 2026-27 vs GmSc medio de la temporada Peak previa (mín. partidos cualificados)',
    benchmark:
      'Etiqueta "Año Peak" cuando el Game Score actual iguala o supera su mejor curso completo histórico.',
  },
  {
    code: 'Δ On-Off (Net Swing)',
    name: 'Diferencial On/Off Court por 100 Posesiones',
    category: 'Avanzada y 4 Factores',
    description:
      'Mide cuántos puntos por cada 100 posesiones mejora o empeora el equipo cuando un jugador está en pista (ON) en comparación con los minutos en que descansa en el banquillo (OFF).',
    formula: 'Δ On-Off = NetRtg (Con el jugador ON) − NetRtg (Sin el jugador OFF)',
    benchmark:
      '≥ +6.0 impacto diferencial de estrella; entre −2.0 y +2.0 impacto neutro; conviene cruzarlo con la calidad del banquillo suplente.',
  },
  {
    code: 'Sinergia de Parejas (Δ)',
    name: 'Elevación de Sinergia en Dúos y Quintetos (Laboratorio On/Off)',
    category: 'Equipo y Contexto',
    description:
      'Responde a "¿quién potencia a quién?" comparando el NetRtg real cuando dos jugadores coinciden juntos (A+B) frente al promedio de sus NetRtg individuales en pista (ON). Un valor positivo indica química complementaria superior a la suma individual.',
    formula: 'Sinergia Δ = NetRtg(A + B juntos) − ((NetRtg On(A) + NetRtg On(B)) / 2)',
    benchmark:
      '≥ +3.0 química excelente (se potencian mutuamente); ≤ −3.0 indica solapamiento de espacios, redundancia defensiva o fricción táctica.',
  },
  {
    code: 'Fiabilidad de Muestra (MIN / Poss)',
    name: 'Semáforo de Volumen Real en el Laboratorio de Quintetos',
    category: 'Equipo y Contexto',
    description:
      'Clasifica la solidez estadística de una combinación según sus minutos y posesiones reales juntas. Cuando una combinación tiene 0 min o <10 min, el Laboratorio nunca fabrica ratings sintéticos: muestra un aviso explícito y desglosa los tríos reales, dúos reales, quintetos vecinos (4/5) y splits On/Off.',
    formula: 'Sólida: ≥25 min o ≥50 poss · Moderada: 10–24 min · Baja: <10 min · Sin muestra: 0 min exactos',
    benchmark:
      'En quintetos de 5 jugadores, las conclusiones estables empiezan a partir de 25–40 minutos (≥50–80 posesiones) compartidos.',
  },
  {
    code: 'Matriz de Sinergia (N×N)',
    name: 'Mapa Interactivo de Compatibilidad de Parejas (2-Man)',
    category: 'Equipo y Contexto',
    description:
      'Cuadrícula simétrica de los 10 jugadores principales de una franquicia que cruza todas sus parejas reales (2-Man) con filtro de minutos mínimos compartidos y cambio rápido entre Sinergia Δ, NetRtg juntos y Δ frente a la media del equipo.',
    formula: 'Cruce 2-Man de todos los pares (i, j) del núcleo de rotación ordenado por minutos ON',
    benchmark:
      'Útil para detectar el mejor socio de cada estrella, identificar parejas con fricción y cargar cualquier dúo en 1 clic al Constructor o Comparador A vs B.',
  },
];

export interface GamedayTagDoc {
  section: '03A. Explosiones (▲)' | '03B. Batacazos (▼)';
  tag: string;
  metricLabel: string;
  badgeType: 'emerald' | 'rose';
  triggerCondition: string;
  meaning: string;
  nextGameContext: string;
}

export const GAMEDAY_TAGS_DOCS: GamedayTagDoc[] = [
  {
    section: '03A. Explosiones (▲)',
    tag: 'Explosión de puntería',
    metricLabel: 'Puntería (TS%)',
    badgeType: 'emerald',
    triggerCondition: 'tsDiff = TS%(Noche) − TS%(Media 2026-27) ≥ +10.0 pp con minDiff < 4.0 MIN',
    meaning: 'Noche de acierto quirúrgico extraordinario en tiros de campo, triples y tiros libres (como el 78.7% TS de Paul George). La producción se disparó por efectividad, no por jugar más tiempo.',
    nextGameContext: 'Alerta de regresión: ningún jugador sostiene +75% TS continuado; tenderá a normalizarse a su media habitual.',
  },
  {
    section: '03A. Explosiones (▲)',
    tag: 'Explosión desde el triple',
    metricLabel: 'Triples (3PM)',
    badgeType: 'emerald',
    triggerCondition: 'fg3m ≥ 4 · (fg3m − fg3mAvg) ≥ +3.0 · Z-Score Triples ≥ +1.8σ',
    meaning: 'Anotó al menos 4 triples superando en +3 o más su promedio habitual de la temporada con un Z-Score perimetral muy alto.',
    nextGameContext: 'Racha caliente exterior que desequilibra las ayudas defensivas del rival.',
  },
  {
    section: '03A. Explosiones (▲)',
    tag: 'Dominio en el rebote',
    metricLabel: 'Rebotes (REB)',
    badgeType: 'emerald',
    triggerCondition: 'rebounds ≥ 10 · (rebounds − rebAvg) ≥ +4.0 · Z-Score Rebotes ≥ +1.9σ',
    meaning: 'Control absoluto de los tableros con 10 o más capturas y un salto muy notable sobre su estándar de la temporada 2026-27.',
    nextGameContext: 'Indica ventaja física o emparejamientos tácticos muy favorables en la pintura.',
  },
  {
    section: '03A. Explosiones (▲)',
    tag: 'Recital en la dirección',
    metricLabel: 'Asistencias (AST)',
    badgeType: 'emerald',
    triggerCondition: 'assists ≥ 8 · (assists − astAvg) ≥ +4.0 · Z-Score Asistencias ≥ +1.9σ',
    meaning: 'Repartió 8 o más asistencias superando en +4 o más su media de temporada, asumiendo la batuta del equipo con visión de pase élite.',
    nextGameContext: 'Suele reflejar ausencia de otro base titular o ajustes del entrenador para poner el balón en sus manos.',
  },
  {
    section: '03A. Explosiones (▲)',
    tag: 'Expansión de minutos y rol',
    metricLabel: 'Minutos y Uso (MIN/USG)',
    badgeType: 'emerald',
    triggerCondition: 'minDelta = MIN(Noche) − MIN(Media 2026-27) ≥ +5.0 MIN con Z global ≥ +1.8σ',
    meaning: 'La explosión estadística viene precedida directamente de un aumento notable en la rotación (más de 5 minutos extra en pista).',
    nextGameContext: 'Señal de máxima solidez estructural: si el entrenador le mantiene los minutos, el salto numérico se mantendrá.',
  },
  {
    section: '03A. Explosiones (▲)',
    tag: 'Reaparición / Debut de temporada',
    metricLabel: 'Minutos y Puntos en Estreno',
    badgeType: 'emerald',
    triggerCondition: 'priorGames.length === 0 en la temporada 2026-27',
    meaning: 'Disputa su primer partido oficial en el curso 2026-27 o regresa de baja médica prolongada con impacto numérico instantáneo.',
    nextGameContext: 'Entra directamente en el radar de seguimiento al demostrar estar sano y productivo.',
  },
  {
    section: '03A. Explosiones (▲)',
    tag: 'Despliegue estadístico sobresaliente',
    metricLabel: 'Puntos (PTS) y Game Score',
    badgeType: 'emerald',
    triggerCondition: 'ptsDelta ≥ +8.0 con Z(PTS) ≥ +1.8σ o Z(GameScore) ≥ +1.8σ',
    meaning: 'Salto masivo en anotación pura o valoración integral de partido frente a su promedio habitual de la temporada 2026-27.',
    nextGameContext: 'Noche de plenitud ofensiva donde asumió el peso de líder indiscutible en la pista.',
  },
  {
    section: '03A. Explosiones (▲)',
    tag: "Muralla defensiva e impacto en 'stocks'",
    metricLabel: 'Robos + Tapones (Stocks)',
    badgeType: 'emerald',
    triggerCondition: 'stocks ≥ 5 o (stocks − stocksAvg) ≥ +2.5 con Z(stocks) ≥ +1.6σ',
    meaning: 'Exhibición defensiva sumando 5 o más stocks (robos más tapones) o superando en +2.5 su estándar habitual de temporada con Z-Score élite.',
    nextGameContext: 'Impacto defensivo mayúsculo: intimidación en la pintura y castigo a campo abierto forzando pérdidas al rival.',
  },
  {
    section: '03B. Batacazos (▼)',
    tag: 'Lastrado por faltas',
    metricLabel: 'Faltas / Minutos',
    badgeType: 'rose',
    triggerCondition: 'fouls ≥ 5 o (fouls ≥ 4 con caída de minutaje minDelta ≤ −6.0 MIN)',
    meaning: 'Titular consolidado frenado por acumulación temprana de faltas personales que le forzaron a sentarse en el banquillo, rompiendo su ritmo y minutaje.',
    nextGameContext: 'Impacto transitorio: no hay degradación de rol ni lesión; jugará sus minutos estándar en la siguiente cita con alta probabilidad de normalizar sus cifras.',
  },
  {
    section: '03B. Batacazos (▼)',
    tag: 'Sangría de pérdidas',
    metricLabel: 'Pérdidas de Balón (TOV)',
    badgeType: 'rose',
    triggerCondition: 'turnovers ≥ 5 con (turnovers − tovAvg) ≥ +2.5 TOV sobre su media 2026-27',
    meaning: 'Noche errática con balón provocada por agresividad del rival en líneas de pase o mala toma de decisiones en transición, restando posesiones a su equipo.',
    nextGameContext: 'Señal de cautela: los rivales repetirán el scouting presionándole si el equipo no incorpora un manejador secundario para aliviar la carga.',
  },
  {
    section: '03B. Batacazos (▼)',
    tag: 'Pólvora mojada desde el triple',
    metricLabel: 'Triples (3PM)',
    badgeType: 'rose',
    triggerCondition: 'fg3mAvg ≥ 2.0 · fg3a ≥ 5 · fg3m ≤ 1 con caída de triples (fg3m − fg3mAvg) ≤ −2.0',
    meaning: 'Triplista contrastado que buscó sus tiros habituales (al menos 5 intentos) pero apenas pudo embocar 0 o 1 triple en toda la jornada.',
    nextGameContext: 'Oportunidad de rebote anotador inmediato: el volumen de tiro sigue garantizado y la puntería perimetral tenderá a regresar a su porcentaje de temporada.',
  },
  {
    section: '03B. Batacazos (▼)',
    tag: 'Atasco en el tiro',
    metricLabel: 'Puntería Caída (TS%)',
    badgeType: 'rose',
    triggerCondition: 'ptsDelta ≤ −5.0 · (tsPct < 42.0% o tsDiff = TS% − TS%avg ≤ −12.0 pp)',
    meaning: 'Titular consolidado que juega al menos 16 minutos y sufre un cortocircuito grave de acierto, anotando 5 o más puntos por debajo de su media.',
    nextGameContext: 'Oportunidad de rebote estadístico: mantuvo sus tiros y volumen habitual, por lo que suele recuperarse con normalidad en el siguiente encuentro.',
  },
  {
    section: '03B. Batacazos (▼)',
    tag: 'Apagón en la dirección',
    metricLabel: 'Asistencias (AST)',
    badgeType: 'rose',
    triggerCondition: 'astAvg ≥ 6.0 · assists ≤ 3 con caída de asistencias (assists − astAvg) ≤ −3.5',
    meaning: 'Base o director de juego consolidado desconectado de la circulación ofensiva, repartiendo 3 o menos pases de canasta.',
    nextGameContext: 'Revisar si el rival sobrecargó ayudas cerrando líneas de pase o si sus compañeros tuvieron una noche nefasta de acierto en tiros asistidos.',
  },
  {
    section: '03B. Batacazos (▼)',
    tag: 'Superado en el cristal',
    metricLabel: 'Rebotes (REB)',
    badgeType: 'rose',
    triggerCondition: 'rebAvg ≥ 8.5 · rebounds ≤ 4 con caída de rebotes (rebounds − rebAvg) ≤ −4.5',
    meaning: 'Pívot o interior de referencia superado en el rebote, perdiendo la batalla aérea con apenas 4 o menos capturas.',
    nextGameContext: 'Evaluar si el choque lo alejó de la pintura (pívot rival tirador abierto) o si hubo inferioridad atlética en los tableros.',
  },
  {
    section: '03B. Batacazos (▼)',
    tag: 'Minutos recortados en rotación',
    metricLabel: 'Minutos en Pista (MIN)',
    badgeType: 'rose',
    triggerCondition: 'minDelta = MIN(Noche) − MIN(Media 2026-27) ≤ −8.0 MIN con ptsDelta ≤ −5.0',
    meaning: 'El titular habitual vio recortado drásticamente su tiempo sobre el parqué por decisión técnica, descarte táctico o rotación corta en marcador decidido.',
    nextGameContext: 'Atención a la rueda de prensa del entrenador: discernir entre rotación por emparejamientos puntuales o pérdida estructural de minutos en favor de un suplente.',
  },
  {
    section: '03B. Batacazos (▼)',
    tag: 'Frenado por la defensa',
    metricLabel: 'Puntos Reducidos (PTS)',
    badgeType: 'rose',
    triggerCondition: 'ptsDelta ≤ −7.5 PTS respecto a su media 2026-27 por volumen recortado o defensa en ayudas',
    meaning: 'Titular habitual cuya producción cae 7.5+ puntos respecto a su media debido a menor volumen de tiros, ayudas intensas o defensa en 2v1 rival.',
    nextGameContext: 'El planteamiento defensivo rival logró aislarle del balón o sacarle de sus zonas predilectas de ejecución.',
  },
];

const PRACTICAL_RULES: PracticalRule[] = [
  {
    title: '01. Cruza siempre la subida de puntos con USG% y Minutos',
    signalExample: 'Jugador sube +24% en PTS acompañado de +4.8 pp en USG% y +5.0 MIN',
    interpretation:
      'Señal estructural de máximo valor. El jugador no solo está metiendo canastas: está absorbiendo muchas más posesiones de su equipo por lesión de un titular o ascenso en la rotación.',
  },
  {
    title: '02. Detecta espejismos de eficiencia con TS% y 3P%',
    signalExample: 'Jugador sube +6.5 PTS con idéntico USG% (19%) pero firmando un 74% TS% y 58% en triples',
    interpretation:
      'Alerta naranja de regresión a la media. Nadie mantiene un 74% de True Shooting con rol secundario: en cuanto su puntería exterior vuelva a niveles normales (36–38%), sus puntos bajarán.',
  },
  {
    title: '03. Compra barato cuando el USG% sube pero el TS% está hundido',
    signalExample: 'Estrella cae en puntos (Z = −1.5σ) tirando un 44% TS%, pero su USG% sube al 33% con 36 MIN',
    interpretation:
      'Oportunidad clara de rebote estadístico. El volumen ofensivo y la confianza del entrenador están en máximos; un simple retorno a su TS% habitual disparará su producción.',
  },
  {
    title: '04. En equipos, el NetRtg y los 4 Factores predicen mejor que el balance V-D',
    signalExample: 'Franquicia con racha 2-3 en 5 PJ pero NetRtg de +6.8 y eFG% de 58.2% tras perder dos finales apretados',
    interpretation:
      'El equipo está jugando a nivel de élite aunque haya tenido mala fortuna en posesiones finales (clutch). El NetRtg por 100 posesiones anticipa rachas ganadoras antes que la clasificación.',
  },
  {
    title: '05. Separa ritmo (Pace) de calidad defensiva real (DefRtg)',
    signalExample: 'Equipo encaja 121 PTS/PJ pero tiene Pace de 104.2 y un notable DefRtg de 110.8',
    interpretation:
      'No es una mala defensa: encaja más puntos brutos únicamente porque sus partidos tienen muchas más posesiones. Al evaluar rivales, mira siempre OffRtg/DefRtg junto al Pace.',
  },
  {
    title: '06. Valora el suelo invisible de las métricas Hustle y Rebote Ofensivo',
    signalExample: 'Interior con 4.2 OR/PJ, 4.5 Screen Assists y 11 Tiros Punteados por noche',
    interpretation:
      'Los especialistas en intangibles (Hustle) mantienen minutos estables aunque tengan una mala noche de tiro porque sostienen la defensa y generan segundas oportunidades constantes.',
  },
  {
    title: '07. Cómo leer el Estado de Forma (0–100) y evitar falsos positivos por lesión',
    signalExample: 'Jugador con 78/100 en Forma tras promediar 34 MIN y jugar los últimos partidos de su franquicia',
    interpretation:
      'El ranking de Estado de Forma descarta automáticamente a jugadores de baja médica (Out/IR/Susp) o que llevan partidos/días sin jugar con su equipo, evitando que un lesionado antiguo aparezca "En forma" por sus últimos partidos jugados semanas atrás.',
  },
  {
    title: '08. Cómo interpretar el Radar de Career High (En Ritmo de Récord) sin caer en ruido',
    signalExample: 'Veterano en su 6ª temporada promediando 22.4 PTS (+2.1 vs ant. 20.3) con estado "Año Peak" en GmSc',
    interpretation:
      'El radar excluye rookies por defecto y exige partidos mínimos tanto en 2026-27 como en las temporadas previas para no comparar frente a muestras de 2–3 encuentros. Cruza siempre el estado Superando / A las puertas con la columna Vs Peak (GmSc) para saber si es una mejora integral de carrera o un pico aislado en una sola estadística.',
  },
  {
    title: '09. Cómo leer el Laboratorio de Quintetos y Sinergias On/Off sin confundir ruido con química real',
    signalExample: 'Quinteto con +14.2 NetRtg en 62 min (128 poss) y Sinergia +4.1 Δ frente a quinteto ficticio con 0 min exactos',
    interpretation:
      'Comprueba siempre el volumen real (MIN y posesiones) antes de dar por definitivo un NetRtg extremo. Si pruebas 5 jugadores que apenas han coincidido (<10 min o 0 min), el Laboratorio activa el Aviso de Muestra y te muestra sus tríos reales, dúos reales, los quintetos más parecidos (4 de 5 en común) y sus splits On/Off individuales. Para saber quién potencia a quién, usa la Matriz de Sinergia (Δ) con un filtro de al menos 15–30 minutos compartidos.',
  },
];

const METRIC_CATEGORIES: MetricCategoryFilter[] = [
  'Todas',
  'Avanzada y 4 Factores',
  'Tracking, Zonas y Playtypes',
  'Clutch, Defensa e Infracciones',
  'Zona y Hustle (Intangibles)',
  'Básica y Tiro',
  'Rebote y Creación',
  'Motor de Anomalías',
  'Equipo y Contexto',
];

export function GlossaryView({
  onNavigateSection,
  formIndexConfig = DEFAULT_FORM_INDEX_CONFIG,
  careerPaceConfig = DEFAULT_CAREER_HIGH_PACE_CONFIG,
}: GlossaryViewProps) {
  const formConfig = useMemo(
    () => normalizeFormIndexConfig(formIndexConfig),
    [formIndexConfig]
  );
  const paceConfig = useMemo(
    () => normalizeCareerHighPaceConfig(careerPaceConfig),
    [careerPaceConfig]
  );
  const [filter, setFilter] = useState<GlossaryFilter>('all');
  const [metricCategory, setMetricCategory] = useState<MetricCategoryFilter>('Todas');
  const [query, setQuery] = useState('');

  const q = normalizeSearchText(query);

  const {
    sortKey: secSortKey,
    sortAsc: secSortAsc,
    toggleSort: toggleSecSort,
  } = useTableSort<'title' | 'purpose' | 'measuredStats' | 'whenToUse' | 'id'>(
    null,
    true,
    ['title', 'purpose', 'measuredStats', 'whenToUse', 'id']
  );

  const {
    sortKey: srcSortKey,
    sortAsc: srcSortAsc,
    toggleSort: toggleSrcSort,
  } = useTableSort<
    'channel' | 'endpointScope' | 'providedMetrics' | 'refreshRule'
  >(null, true, ['channel', 'endpointScope', 'providedMetrics', 'refreshRule']);

  const {
    sortKey: metSortKey,
    sortAsc: metSortAsc,
    toggleSort: toggleMetSort,
  } = useTableSort<'code' | 'name' | 'formula' | 'benchmark'>(null, true, [
    'code',
    'name',
    'formula',
    'benchmark',
  ]);

  const filteredSections = useMemo(() => {
    const base = !q
      ? APP_SECTIONS_DOCS
      : APP_SECTIONS_DOCS.filter((s) =>
          normalizeSearchText(
            `${s.title} ${s.purpose} ${s.measuredStats} ${s.whenToUse}`
          ).includes(q)
        );
    if (!secSortKey) return base;
    return sortRows(base, (s) => s[secSortKey], secSortAsc);
  }, [q, secSortKey, secSortAsc]);

  const filteredSources = useMemo(() => {
    const base = !q
      ? DATA_SOURCES_DOCS
      : DATA_SOURCES_DOCS.filter((d) =>
          normalizeSearchText(
            `${d.channel} ${d.endpointScope} ${d.providedMetrics} ${d.refreshRule}`
          ).includes(q)
        );
    if (!srcSortKey) return base;
    return sortRows(base, (d) => d[srcSortKey], srcSortAsc);
  }, [q, srcSortKey, srcSortAsc]);

  const filteredMetrics = useMemo(() => {
    const base = METRICS_DICTIONARY.filter((m) => {
      if (metricCategory !== 'Todas' && m.category !== metricCategory) return false;
      if (!q) return true;
      return normalizeSearchText(
        `${m.code} ${m.name} ${m.category} ${m.description} ${m.formula} ${m.benchmark}`
      ).includes(q);
    });
    if (!metSortKey) return base;
    return sortRows(base, (m) => m[metSortKey], metSortAsc);
  }, [q, metricCategory, metSortKey, metSortAsc]);

  const filteredRules = useMemo(() => {
    if (!q) return PRACTICAL_RULES;
    return PRACTICAL_RULES.filter((r) =>
      normalizeSearchText(`${r.title} ${r.signalExample} ${r.interpretation}`).includes(
        q
      )
    );
  }, [q]);

  const filteredTags = useMemo(() => {
    if (!q) return GAMEDAY_TAGS_DOCS;
    return GAMEDAY_TAGS_DOCS.filter((t) =>
      normalizeSearchText(
        `${t.section} ${t.tag} ${t.metricLabel} ${t.triggerCondition} ${t.meaning} ${t.nextGameContext}`
      ).includes(q)
    );
  }, [q]);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Row 1: Homogeneous 4-Column Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-hidden [&>*:nth-child(odd)]:border-r [&>*:nth-child(odd)]:border-[#1E293B] [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-[#1E293B] lg:[&>*]:border-b-0 lg:[&>*]:border-r lg:[&>*:last-child]:border-r-0">
        <div className="p-3.5 sm:p-4">
          <p className="text-xs text-slate-400 truncate">Apartados de la app</p>
          <p className="mt-1 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {APP_SECTIONS_DOCS.length}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-400 truncate">
            Diseño 100% homogéneo
          </p>
        </div>
        <div className="p-3.5 sm:p-4">
          <p className="text-xs text-slate-400 truncate">Motor híbrido</p>
          <p className="mt-1 text-base sm:text-lg font-semibold text-orange-400 truncate">
            NBA.com + ESPN
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-400 truncate">
            ~580 jugadores y 30 equipos
          </p>
        </div>
        <div className="p-3.5 sm:p-4">
          <p className="text-xs text-slate-400 truncate">Métricas y fórmulas</p>
          <p className="mt-1 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {METRICS_DICTIONARY.length}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-400 truncate">
            Básicas, Avanzadas y Hustle
          </p>
        </div>
        <div className="p-3.5 sm:p-4">
          <p className="text-xs text-slate-400 truncate">Criterio analítico</p>
          <p className="mt-1 text-base sm:text-lg font-semibold text-emerald-400 truncate">
            Posesiones + Z-Score
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-400 truncate">
            Fórmulas verificables
          </p>
        </div>
      </div>

      {/* Row 2: Homogeneous Filter & Search Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
          {(
            [
              { id: 'all', label: 'Todo a la vez' },
              { id: 'sections', label: 'Apartados' },
              { id: 'sources', label: 'Fuentes de datos' },
              { id: 'metrics', label: 'Diccionario y fórmulas' },
              { id: 'tags', label: 'Etiquetas Jornada (03A/03B)' },
              { id: 'interpretation', label: 'Cómo leer alertas' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-orange-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full xl:w-80 shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar sigla o métrica (ej. USG%, NetRtg, PIE)..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#131C2E] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500 transition-colors"
          />
        </div>
      </div>

      {/* BLOCK 1: Guía por Apartados de la Web */}
      {(filter === 'all' || filter === 'sections') && filteredSections.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-orange-400 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-100">
              01. Explicación de cada apartado de la web
            </h2>
          </div>

          <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
            {/* Mobile App Sections Cards (< md) */}
            <div className="md:hidden divide-y divide-[#1E293B]">
              {filteredSections.map((sec) => (
                <div key={sec.id} className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-sm text-slate-100">
                      {sec.title}
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigateSection(sec.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#0B1120] hover:bg-orange-500 hover:text-slate-950 border border-[#283548] rounded-md text-orange-400 transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Abrir</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    {sec.purpose}
                  </p>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    <span className="font-semibold text-slate-300">Qué mide:</span>{' '}
                    {sec.measuredStats}
                  </p>
                </div>
              ))}
            </div>

            {/* Desktop App Sections Table (md+) */}
            <div className="hidden md:block overflow-auto max-h-[60vh]">
              <table className="w-full text-left border-collapse">
                <thead className={STICKY_THEAD_CLASS}>
                  <tr className="text-xs text-slate-400">
                    <SortableTh
                      label="Apartado"
                      active={secSortKey === 'title'}
                      asc={secSortAsc}
                      onSort={() => toggleSecSort('title')}
                      align="left"
                      className="py-3 pl-4 pr-3 w-56"
                    />
                    <SortableTh
                      label="Finalidad principal"
                      active={secSortKey === 'purpose'}
                      asc={secSortAsc}
                      onSort={() => toggleSecSort('purpose')}
                      align="left"
                      className="py-3 px-3"
                    />
                    <SortableTh
                      label="Qué estadísticas mide"
                      active={secSortKey === 'measuredStats'}
                      asc={secSortAsc}
                      onSort={() => toggleSecSort('measuredStats')}
                      align="left"
                      className="py-3 px-3"
                    />
                    <SortableTh
                      label="Cuándo consultarlo"
                      active={secSortKey === 'whenToUse'}
                      asc={secSortAsc}
                      onSort={() => toggleSecSort('whenToUse')}
                      align="left"
                      className="py-3 px-3"
                    />
                    <SortableTh
                      label="Acceso"
                      active={secSortKey === 'id'}
                      asc={secSortAsc}
                      onSort={() => toggleSecSort('id')}
                      align="right"
                      className="py-3 pl-3 pr-4"
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B] text-xs">
                  {filteredSections.map((sec) => (
                    <tr key={sec.id} className="hover:bg-[#182338] transition-colors">
                      <td className="py-3 pl-4 pr-3 font-semibold text-sm text-slate-100 whitespace-nowrap align-top">
                        {sec.title}
                      </td>
                      <td className="py-3 px-3 text-slate-200 leading-relaxed align-top">
                        {sec.purpose}
                      </td>
                      <td className="py-3 px-3 text-slate-300 leading-relaxed align-top">
                        {sec.measuredStats}
                      </td>
                      <td className="py-3 px-3 text-slate-400 leading-relaxed align-top">
                        {sec.whenToUse}
                      </td>
                      <td className="py-3 pl-3 pr-4 text-right align-top">
                        <button
                          type="button"
                          onClick={() => onNavigateSection(sec.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#0B1120] hover:bg-orange-500 hover:text-slate-950 border border-[#283548] rounded-md text-orange-400 transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>Abrir</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* BLOCK 2: Fuentes de Datos y Arquitectura Híbrida */}
      {(filter === 'all' || filter === 'sources') && filteredSources.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-orange-400 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-100">
              02. De dónde beben las estadísticas: Motor Híbrido NBA.com Official Stats + ESPN
            </h2>
          </div>

          <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
            {/* Mobile Data Sources Cards (< md) */}
            <div className="md:hidden divide-y divide-[#1E293B]">
              {filteredSources.map((src, i) => (
                <div key={i} className="p-3.5 space-y-1.5 text-xs">
                  <div className="font-semibold text-sm text-slate-100">
                    {src.channel}
                  </div>
                  <div className="font-mono text-[11px] text-orange-300 break-all">
                    {src.endpointScope}
                  </div>
                  <p className="text-slate-200 leading-relaxed">
                    {src.providedMetrics}
                  </p>
                  <p className="text-[11px] text-slate-400">{src.refreshRule}</p>
                </div>
              ))}
            </div>

            {/* Desktop Data Sources Table (md+) */}
            <div className="hidden md:block overflow-auto max-h-[60vh]">
              <table className="w-full text-left border-collapse">
                <thead className={STICKY_THEAD_CLASS}>
                  <tr className="text-xs text-slate-400">
                    <SortableTh
                      label="Canal de Datos Oficial"
                      active={srcSortKey === 'channel'}
                      asc={srcSortAsc}
                      onSort={() => toggleSrcSort('channel')}
                      align="left"
                      className="py-3 pl-4 pr-3"
                    />
                    <SortableTh
                      label="Servicio Consultado"
                      active={srcSortKey === 'endpointScope'}
                      asc={srcSortAsc}
                      onSort={() => toggleSrcSort('endpointScope')}
                      align="left"
                      className="py-3 px-3"
                    />
                    <SortableTh
                      label="Datos Extraídos y Derivados"
                      active={srcSortKey === 'providedMetrics'}
                      asc={srcSortAsc}
                      onSort={() => toggleSrcSort('providedMetrics')}
                      align="left"
                      className="py-3 px-3"
                    />
                    <SortableTh
                      label="Frecuencia y Caché"
                      active={srcSortKey === 'refreshRule'}
                      asc={srcSortAsc}
                      onSort={() => toggleSrcSort('refreshRule')}
                      align="left"
                      className="py-3 pl-3 pr-4"
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B] text-xs">
                  {filteredSources.map((src, i) => (
                    <tr key={i} className="hover:bg-[#182338] transition-colors">
                      <td className="py-3 pl-4 pr-3 font-semibold text-slate-100 align-top">
                        {src.channel}
                      </td>
                      <td className="py-3 px-3 font-mono text-orange-300 align-top whitespace-nowrap">
                        {src.endpointScope}
                      </td>
                      <td className="py-3 px-3 text-slate-200 leading-relaxed align-top">
                        {src.providedMetrics}
                      </td>
                      <td className="py-3 pl-3 pr-4 text-slate-400 leading-relaxed align-top">
                        {src.refreshRule}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3 border-t border-[#1E293B] bg-[#0F172A]/40 text-xs text-slate-300 leading-relaxed">
              <span className="font-semibold text-orange-400">Nota sobre los 3 modos de Muestra Temporal (barra superior):</span>{' '}
              <strong>Continuo (26-27 + 25-26)</strong> enlaza los partidos recién jugados del curso actual sobre la base completa de 2025-26 para disponer de muestra robusta desde el primer día;{' '}
              <strong>2026-27 En curso</strong> aísla exclusivamente los partidos y métricas avanzadas de la campaña actual; y{' '}
              <strong>2025-26 Completa</strong> audita los 82 partidos cerrados de la temporada anterior.
            </div>
          </div>
        </section>
      )}

      {/* BLOCK 3: Diccionario Completo de Estadísticas Básicas, Avanzadas, Zona y Hustle */}
      {(filter === 'all' || filter === 'metrics') && (
        <section className="space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-orange-400 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-100">
                03. Diccionario completo de estadísticas básicas, avanzadas, 4 factores y Hustle
              </h2>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
              {METRIC_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setMetricCategory(cat)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    metricCategory === cat
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {filteredMetrics.length > 0 ? (
            <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
              {/* Mobile Metrics Dictionary Cards (< md) */}
              <div className="md:hidden divide-y divide-[#1E293B]">
                {filteredMetrics.map((m) => (
                  <div key={m.code} className="p-3.5 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 font-mono font-bold text-sm text-orange-400">
                        <span>{m.code}</span>
                        <MetricInfoTooltip
                          customHelp={{
                            title: `${m.code} — ${m.name}`,
                            simpleDesc: m.description,
                            calculation: m.formula,
                            benchmarkText: m.benchmark,
                          }}
                          align="left"
                        />
                      </div>
                      <span className="text-[11px] text-slate-400 text-right">
                        {m.category}
                      </span>
                    </div>
                    <div className="font-semibold text-slate-100">{m.name}</div>
                    <p className="text-slate-300 leading-relaxed">
                      {m.description}
                    </p>
                    <div className="bg-[#0B1120] border border-[#1E293B]/80 rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-slate-200 break-words">
                      <span className="text-slate-400 font-sans">Fórmula: </span>
                      {m.formula}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      <span className="text-emerald-400 font-medium">
                        Referencia NBA:
                      </span>{' '}
                      {m.benchmark}
                    </p>
                  </div>
                ))}
              </div>

              {/* Desktop Metrics Dictionary Table (md+) */}
              <div className="hidden md:block overflow-auto max-h-[68vh]">
                <table className="w-full text-left border-collapse">
                  <thead className={STICKY_THEAD_CLASS}>
                    <tr className="text-xs text-slate-400">
                      <SortableTh
                        label="Sigla / Métrica"
                        active={metSortKey === 'code'}
                        asc={metSortAsc}
                        onSort={() => toggleMetSort('code')}
                        align="left"
                        className="py-3 pl-4 pr-3"
                      />
                      <SortableTh
                        label="Significado y Qué Mide"
                        active={metSortKey === 'name'}
                        asc={metSortAsc}
                        onSort={() => toggleMetSort('name')}
                        align="left"
                        className="py-3 px-3"
                      />
                      <SortableTh
                        label="Fórmula / Obtención"
                        active={metSortKey === 'formula'}
                        asc={metSortAsc}
                        onSort={() => toggleMetSort('formula')}
                        align="left"
                        className="py-3 px-3"
                      />
                      <SortableTh
                        label="Referencia NBA"
                        active={metSortKey === 'benchmark'}
                        asc={metSortAsc}
                        onSort={() => toggleMetSort('benchmark')}
                        align="left"
                        className="py-3 pl-3 pr-4"
                      />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B] text-xs">
                    {filteredMetrics.map((m) => (
                      <tr key={m.code} className="hover:bg-[#182338] transition-colors">
                        <td className="py-3 pl-4 pr-3 align-top whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 font-mono font-bold text-sm text-orange-400">
                            <span>{m.code}</span>
                            <MetricInfoTooltip
                              customHelp={{
                                title: `${m.code} — ${m.name}`,
                                simpleDesc: m.description,
                                calculation: m.formula,
                                benchmarkText: m.benchmark,
                              }}
                            />
                          </div>
                          <div className="text-slate-400 mt-0.5">{m.category}</div>
                        </td>
                        <td className="py-3 px-3 align-top">
                          <div className="font-semibold text-slate-100 mb-0.5">
                            {m.name}
                          </div>
                          <p className="text-slate-300 leading-relaxed">{m.description}</p>
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-200 align-top">
                          {m.formula}
                        </td>
                        <td className="py-3 pl-3 pr-4 text-slate-400 leading-relaxed align-top">
                          {m.benchmark}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg py-8 px-4 text-center text-xs text-slate-400">
              No hay métricas en la categoría "{metricCategory}" que coincidan con "{query}".
            </div>
          )}
        </section>
      )}

      {/* BLOCK 4: Guía Práctica de Interpretación de Alertas */}
      {(filter === 'all' || filter === 'interpretation') && filteredRules.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-orange-400 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-100">
              04. Guía práctica: cómo combinar volumen básico y métricas avanzadas sin caer en trampas
            </h2>
          </div>

          <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg divide-y divide-[#1E293B]">
            {filteredRules.map((rule, idx) => (
              <div key={idx} className="p-4 space-y-1.5">
                <div className="flex flex-col lg:flex-row lg:items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100">
                    {rule.title}
                  </h3>
                  <span className="font-mono text-xs text-orange-300">
                    Ejemplo: {rule.signalExample}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {rule.interpretation}
                </p>
              </div>
            ))}
          </div>

          {/* Guía dedicada del Índice de Estado de Forma (0–100) */}
          <div className="bg-[#131C2E] border border-orange-500/30 rounded-lg p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#1E293B]">
              <div className="flex items-center gap-2">
                <Gauge className="w-4 h-4 text-orange-400 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-100">
                  Cómo se calcula el Índice de Estado de Forma (0–100) y sus Estados
                </h3>
              </div>
              <span className="text-[11px] font-mono text-orange-300">
                Configuración activa · {formConfig.levelWeightPct}% / {formConfig.surgeWeightPct}% / {formConfig.consistencyWeightPct}%
              </span>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Disponible en <strong>Resumen del Día</strong>, <strong>Radar de Anomalías</strong> y <strong>Jugadores NBA</strong> sobre la <strong>Ventana</strong> global activa (3, 5, 7, 10, 15, 20 o cualquier tramo de 1–82 PJ). Cruza tres pilares ponderados para distinguir a quien realmente domina hoy frente a rachas puntuales de banquillo:
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-1">
                <div className="flex items-center justify-between text-xs font-semibold text-orange-400">
                  <span>1. Nivel NBA reciente</span>
                  <span className="font-mono tabular-nums">{formConfig.levelWeightPct}%</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Z-scores frente a la liga en GmSc, PTS, AST, REB, TS%, Stocks y Triples en la ventana (50 = rotación media NBA).
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-1">
                <div className="flex items-center justify-between text-xs font-semibold text-emerald-400">
                  <span>2. Salto vs su media</span>
                  <span className="font-mono tabular-nums">{formConfig.surgeWeightPct}%</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Mejora o caída de GmSc, PTS, PRA y TS% en la ventana respecto a su promedio anual, suavizado por número de partidos.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-1">
                <div className="flex items-center justify-between text-xs font-semibold text-sky-400">
                  <span>3. Regularidad en el tramo</span>
                  <span className="font-mono tabular-nums">{formConfig.consistencyWeightPct}%</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Mide cuántas noches cumple su estándar dentro de la ventana, estabilidad (baja dispersión) y suelo mínimo.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-200">
                Baremos y etiquetas activas (configurables en Zona Privada Admin):
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                <div className="p-2.5 rounded-lg bg-orange-500/10 border border-orange-500/30 text-center">
                  <div className="text-xs font-semibold text-orange-300">{formConfig.hotLabel}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-orange-400 tabular-nums">≥ {formConfig.hotMin}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-center">
                  <div className="text-xs font-semibold text-emerald-300">{formConfig.strongLabel}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-emerald-400 tabular-nums">{formConfig.strongMin}–{formConfig.hotMin - 1}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-center">
                  <div className="text-xs font-semibold text-sky-300">{formConfig.risingLabel}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-sky-400 tabular-nums">{formConfig.risingMin}–{formConfig.strongMin - 1}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#0B1120] border border-[#1E293B] text-center">
                  <div className="text-xs font-semibold text-slate-200">{formConfig.steadyLabel}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">{formConfig.steadyMin}–{formConfig.risingMin - 1}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-center">
                  <div className="text-xs font-semibold text-rose-300">{formConfig.slumpLabel}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-rose-400 tabular-nums">&lt; {formConfig.steadyMin}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-800/40 border border-slate-700/60 text-center">
                  <div className="text-xs font-semibold text-slate-300">{formConfig.unavailableLabel}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-400">Excluido Top</div>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#0B1120] border border-rose-500/20 flex items-start gap-2.5 text-xs text-slate-300 leading-relaxed">
              <HeartPulse className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-slate-100">Protección contra bajas y lesiones:</span>{' '}
                Se excluyen del ranking activo los jugadores con estado médico <strong>Out / IR / Suspensión</strong> en el parte oficial, quienes hayan faltado a{' '}
                <strong className="font-mono text-rose-300">{formConfig.maxMissedTeamGames}+</strong> partidos recientes de su equipo, lleven{' '}
                <strong className="font-mono text-rose-300">{formConfig.maxDaysInactive}+ días</strong> sin disputar un encuentro o promedien menos del suelo de{' '}
                <strong className="font-mono text-slate-100">{formConfig.minMinutesFloor} MIN</strong>.
              </div>
            </div>
          </div>

          {/* Guía dedicada del Radar de Career High en Progreso (Fase 28) */}
          <div className="bg-[#131C2E] border border-emerald-500/30 rounded-lg p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#1E293B]">
              <div className="flex items-center gap-2">
                <Crown className="w-4 h-4 text-emerald-400 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-100">
                  Cómo funciona el Radar de Career High en Progreso (&ldquo;En Ritmo de Récord Personal&rdquo;)
                </h3>
              </div>
              <span className="text-[11px] font-mono text-emerald-300">
                Configuración activa · ≥ {paceConfig.minSeasonsPlayed} temp. · ≤ {paceConfig.nearAvgVolumePct.toFixed(1)}% vol · ≤ {paceConfig.nearAvgPctPoints.toFixed(1)} pts % · ≥ {paceConfig.minCurrentSeasonGp} PJ
              </span>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Integrado en <strong>Hitos → En Ritmo de Récord</strong>, el filtro rápido de <strong>Jugadores NBA</strong> y la <strong>Ficha Inspectora</strong> (cabecera, banda en <em>Resumen</em> y <em>Todos los KPIs</em>). Detecta de forma automática qué jugadores están superando o rozando su techo personal histórico en 2026-27:
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-1">
                <div className="flex items-center justify-between text-xs font-semibold text-emerald-400">
                  <span>1. Promedios de Temporada</span>
                  <span className="font-mono tabular-nums">13 métricas</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Evalúa <strong>PTS, REB, AST, 3PM, ROB, TAP, TS%, MIN, PRA, GmSc, TC%, 3P% y TL%</strong> frente al mejor curso anterior cualificado. &ldquo;A las puertas&rdquo; se activa a{' '}
                  <strong className="font-mono text-amber-300">≤ {paceConfig.nearAvgVolumePct.toFixed(1)}%</strong> en volumen y{' '}
                  <strong className="font-mono text-amber-300">≤ {paceConfig.nearAvgPctPoints.toFixed(1)} pts</strong> en porcentajes.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-1">
                <div className="flex items-center justify-between text-xs font-semibold text-amber-400">
                  <span>2. Topes de 1 Partido (2026-27)</span>
                  <span className="font-mono tabular-nums">8 categorías</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Compara la mejor noche del curso frente al Career High previo en{' '}
                  {CAREER_PACE_GAME_METRICS.map((m) => (
                    <span key={m.key} className="inline-block mr-1.5 font-mono text-slate-200">
                      {m.shortLabel} ≤{formatCareerPaceValue(paceConfig.nearSingleGameMargins[m.key], m.decimals)}
                    </span>
                  ))}
                  para distinguir nuevos récords, empates o partidos que se quedaron a las puertas.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-1">
                <div className="flex items-center justify-between text-xs font-semibold text-sky-400">
                  <span>3. Temporadas, Muestra y Rookies</span>
                  <span className="font-mono tabular-nums">≥{paceConfig.minSeasonsPlayed}T · {paceConfig.minCurrentSeasonGp}/{paceConfig.minPriorSeasonGp} PJ</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Excluye <strong>rookies por defecto</strong> y exige al menos{' '}
                  <strong className="font-mono text-slate-200">{paceConfig.minSeasonsPlayed} temporadas NBA</strong> (incluyendo 2026-27), mínimo{' '}
                  <strong className="font-mono text-slate-200">{paceConfig.minCurrentSeasonGp} PJ</strong> este curso y{' '}
                  <strong className="font-mono text-slate-200">{paceConfig.minPriorSeasonGp} PJ</strong> en cursos previos.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-slate-200">
                <span className="font-semibold text-emerald-300">Superando / Igualando récord:</span>{' '}
                el promedio actual o mejor partido 2026-27 mejora el techo previo
                {paceConfig.treatTieAsBeating
                  ? ' (los empates exactos cuentan en este grupo).'
                  : ' de forma estricta (los empates exactos pasan a "A las puertas").'}
              </div>
              <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/25 text-slate-200">
                <span className="font-semibold text-amber-300">A las puertas:</span>{' '}
                aún por debajo del récord personal previo, pero dentro del rango configurado en <strong>Zona Privada Admin → Radar Career High</strong>.
              </div>
            </div>
          </div>

          {/* Guía dedicada del Laboratorio de Quintetos y Sinergias On/Off (Fase 24) */}
          <div className="bg-[#131C2E] border border-orange-500/30 rounded-lg p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#1E293B]">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-orange-400 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-100">
                  Cómo funciona el Laboratorio de Quintetos y Sinergias On/Off
                </h3>
              </div>
              <span className="text-[11px] font-mono text-orange-300">
                Alineaciones → Laboratorio On/Off · Ficha de Equipo · Cmd+K
              </span>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Integrado como <strong>3.ª pestaña dentro de Alineaciones</strong> y accesible en 1 clic desde cualquier <strong>Ficha de Equipo</strong> (cabecera y bloque On/Off). Permite experimentar con la plantilla real de las 30 franquicias sobre posesiones oficiales NBA.com:
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-1">
                <div className="text-xs font-semibold text-orange-300">
                  1. Constructor (2–5) y Presets
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Combina de 2 a 5 jugadores o carga al instante <strong className="text-slate-200">Titulares habituales</strong>, <strong className="text-slate-200">Mejor NetRtg</strong>, <strong className="text-slate-200">Sin lesionados</strong> (filtra bajas OUT/IR/Doubtful del parte médico) y <strong className="text-slate-200">Cierre / Clutch</strong>.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-1">
                <div className="text-xs font-semibold text-amber-300">
                  2. Honestidad de Muestra
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Sólida (<span className="font-mono text-slate-200">≥25m</span>), Moderada (<span className="font-mono text-slate-200">10–24m</span>), Baja (<span className="font-mono text-slate-200">&lt;10m</span>) y <span className="font-mono text-slate-200">0m</span>. Si no han coincidido juntos, nunca se inventan ratings: se muestran los <strong className="text-slate-200">tríos/dúos reales</strong>, <strong className="text-slate-200">quintetos vecinos (4/5)</strong> y <strong className="text-slate-200">splits On/Off</strong>.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-1">
                <div className="text-xs font-semibold text-sky-300">
                  3. Comparador A vs B y PNG
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Enfrenta dos combinaciones de la franquicia (p. ej. Titulares vs Mejor NetRtg) en 12 métricas con barras divergentes, marcador de categorías ganadas y <strong className="text-slate-200">exportación PNG con veredicto táctico</strong>.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-1">
                <div className="text-xs font-semibold text-emerald-300">
                  4. Matriz de Sinergia (N×N)
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Cruza el núcleo de rotación para ver <span className="font-mono text-slate-200">Sinergia Δ = NetRtg(A+B) − media NetRtg On</span>, destaca el Top 3 de mayor química y mayor fricción, y permite cargar cualquier pareja con un clic.
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* BLOCK 5: Catálogo de Etiquetas del Analizador de Jornadas (03A y 03B) */}
      {(filter === 'all' || filter === 'interpretation' || filter === 'tags') && filteredTags.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-100 truncate">
                05. Catálogo Oficial de Etiquetas: Noches de Explosión (03A) y Batacazos de Titulares (03B)
              </h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
              {filteredTags.length} etiquetas documentadas
            </span>
          </div>

          {/* Desktop Table (md+) */}
          <div className="hidden md:block bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-auto max-h-[70vh]">
            <table className="w-full text-left border-collapse">
              <thead className={STICKY_THEAD_CLASS}>
                <tr className="text-xs text-slate-400">
                  <th className="py-3 pl-4 pr-3 text-left font-semibold">Apartado y Etiqueta</th>
                  <th className="py-3 px-3 text-left font-semibold">Métrica Detonante</th>
                  <th className="py-3 px-3 text-left font-semibold">Criterio de Activación (vs Media Previa 25 PJ)</th>
                  <th className="py-3 px-3 text-left font-semibold">Significado Baloncestístico</th>
                  <th className="py-3 pl-3 pr-4 text-left font-semibold">Lectura para el Siguiente Partido</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B] text-xs">
                {filteredTags.map((t, idx) => (
                  <tr key={idx} className="hover:bg-[#182338] transition-colors">
                    <td className="py-3.5 pl-4 pr-3 align-top whitespace-nowrap">
                      <div className="text-[11px] font-mono text-slate-400 mb-1">{t.section}</div>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${
                          t.badgeType === 'emerald'
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        }`}
                      >
                        {t.tag}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 align-top font-semibold text-slate-100 whitespace-nowrap">
                      {t.metricLabel}
                    </td>
                    <td className="py-3.5 px-3 align-top font-mono text-slate-300">
                      {t.triggerCondition}
                    </td>
                    <td className="py-3.5 px-3 align-top text-slate-300 leading-relaxed max-w-xs">
                      {t.meaning}
                    </td>
                    <td className="py-3.5 pl-3 pr-4 align-top text-slate-400 leading-relaxed max-w-xs">
                      {t.nextGameContext}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards (<md) */}
          <div className="md:hidden bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden divide-y divide-[#1E293B]">
            {filteredTags.map((t, idx) => (
              <div key={idx} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${
                      t.badgeType === 'emerald'
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                        : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                    }`}
                  >
                    {t.tag}
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono">{t.section}</span>
                </div>
                <div className="text-xs text-slate-200">
                  <span className="text-slate-400">Detonante: </span>
                  <span className="font-semibold text-slate-100">{t.metricLabel}</span>
                </div>
                <div className="text-[11px] font-mono text-slate-300 bg-slate-900/60 p-2 rounded border border-slate-800">
                  {t.triggerCondition}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{t.meaning}</p>
                <p className="text-[11px] text-slate-400 leading-relaxed italic">{t.nextGameContext}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {filteredSections.length === 0 &&
        filteredSources.length === 0 &&
        filteredMetrics.length === 0 &&
        filteredRules.length === 0 &&
        filteredTags.length === 0 && (
          <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg py-12 px-6 text-center">
            <p className="text-sm font-medium text-slate-200">
              No se encontraron términos en el glosario para "{query}".
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setFilter('all');
                setMetricCategory('Todas');
              }}
              className="mt-3 px-3.5 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors"
            >
              Mostrar todo el glosario
            </button>
          </div>
        )}
    </div>
  );
}
