export type PlaytypeGlossaryCategory =
  | 'Jugada ofensiva (Playtype)'
  | 'Acción táctica'
  | 'Cobertura defensiva';

export interface PlaytypeGlossaryEntry {
  id: string;
  synergyKey?: string;
  title: string;
  category: PlaytypeGlossaryCategory;
  shortExplanation: string;
  howToSpotIt: string;
  nbaBenchmark?: string;
  patterns: string[];
}

export const PLAYTYPE_GLOSSARY_ENTRIES: PlaytypeGlossaryEntry[] = [
  {
    id: 'pr_ball_handler',
    synergyKey: 'PRBallHandler',
    title: 'Pick & Roll · Manejador (PR Ball Handler)',
    category: 'Jugada ofensiva (Playtype)',
    shortExplanation:
      'El jugador con balón aprovecha un bloqueo directo de un compañero para generar su propio tiro, penetrar al aro o forzar falta.',
    howToSpotIt:
      'Un interior sube a poner pantalla al defensor del base o escolta y este decide finalizar la jugada por sí mismo.',
    nbaBenchmark: 'Media NBA ~0.92 PPP · Manejadores de élite > 1.00 PPP',
    patterns: [
      'P&R Manejador',
      'Pick & Roll Manejador',
      'Pick and Roll Manejador',
      'PRBallHandler',
      'PR Ball Handler',
      'P&R Ball Handler',
      'manejador de bloqueo directo',
      'manejador del bloqueo directo',
      'manejador de P&R',
      'manejador en P&R',
    ],
  },
  {
    id: 'pr_roll_man',
    synergyKey: 'PRRollMan',
    title: 'Pick & Roll · Continuador (Roll Man)',
    category: 'Jugada ofensiva (Playtype)',
    shortExplanation:
      'Jugada finalizada por el jugador que puso el bloqueo directo: tras bloquear, cae hacia el aro (roll) o se abre hacia fuera para tirar (pop).',
    howToSpotIt:
      'El pívot o ala-pívot pone la pantalla y recibe el pase en movimiento hacia canasta o abierto en el triple.',
    nbaBenchmark: 'Media NBA ~1.16 PPP · Finalizadores de élite > 1.30 PPP',
    patterns: [
      'P&R Continuador / Roll Man',
      'P&R Continuador',
      'Pick & Roll Continuador',
      'Pick and Roll Continuador',
      'PRRollMan',
      'PR Roll Man',
      'Roll Man',
      'continuador del bloqueo directo',
    ],
  },
  {
    id: 'spotup',
    synergyKey: 'Spotup',
    title: 'Tiro tras pase / Espaciado (Spot-Up)',
    category: 'Jugada ofensiva (Playtype)',
    shortExplanation:
      'Un atacante espera abierto en el perímetro, recibe un pase y lanza de inmediato sin botar (Catch & Shoot) o ataca la recuperación del defensor.',
    howToSpotIt:
      'Jugador estático en esquina o 45 grados que castiga las ayudas defensivas rivales recibiendo y tirando al instante.',
    nbaBenchmark: 'Media NBA ~1.05 PPP · Especialistas élite > 1.18 PPP',
    patterns: [
      'Tiro tras pase (Spot-Up)',
      'Catch & Shoot / Spot-Up',
      'Tiro Tras Pase / Espaciado',
      'Spot-Up',
      'Spot Up',
      'Spotup',
      'Catch & Shoot',
      'Catch and Shoot',
      'tiro tras recepción',
      'tiros tras recepción',
    ],
  },
  {
    id: 'transition',
    synergyKey: 'Transition',
    title: 'Transición Rápida (Transition)',
    category: 'Jugada ofensiva (Playtype)',
    shortExplanation:
      'Ataque lanzado a toda velocidad tras rebote, robo o saque rápido antes de que la defensa rival logre replegarse y ordenarse.',
    howToSpotIt:
      'Posesión resuelta en los primeros segundos con superioridad numérica, bandejas en carrera o triples tempranos en transición.',
    nbaBenchmark: 'Media NBA ~1.14 PPP · Equipos más letales > 1.22 PPP',
    patterns: [
      'Transición Rápida',
      'Transición rápida',
      'transición ofensiva',
      'Transition',
    ],
  },
  {
    id: 'isolation',
    synergyKey: 'Isolation',
    title: 'Aislamiento / Aclarado (Isolation · 1 vs 1)',
    category: 'Jugada ofensiva (Playtype)',
    shortExplanation:
      'Los cuatro compañeros se abren a las esquinas o lado débil para dejar espacio libre y que el anotador resuelva un uno contra uno sin bloqueo previo.',
    howToSpotIt:
      'El manejador bota en estático frente a su par con media pista despejada buscando desequilibrarle por bote o tiro.',
    nbaBenchmark: 'Media NBA ~0.91 PPP · Especialistas élite > 1.05 PPP',
    patterns: [
      'Aislamiento (1 vs 1)',
      'Aislamiento (1v1)',
      'Isolation',
      'Aislamiento',
      'aislamientos',
      'aclarado individual',
      'aclarados individuales',
      'aclarado',
      'aclarados',
    ],
  },
  {
    id: 'cut',
    synergyKey: 'Cut',
    title: 'Corte sin Balón (Cut)',
    category: 'Jugada ofensiva (Playtype)',
    shortExplanation:
      'Movimiento veloz hacia el aro de un jugador sin balón para sorprender a su defensor y recibir un pase en carrera cerca de canasta.',
    howToSpotIt:
      'Un atacante sin balón aprovecha que su defensor mira la pelota y corta decidido hacia la pintura para anotar con ventaja.',
    nbaBenchmark: 'Media NBA ~1.29 PPP · La jugada más eficiente de la NBA',
    patterns: [
      'Corte sin Balón',
      'Corte sin balón',
      'Cortes sin balón',
      'corte al aro',
      'cortes al aro',
      'puerta atrás',
      'backdoor',
    ],
  },
  {
    id: 'handoff',
    synergyKey: 'Handoff',
    title: 'Mano a Mano (DHO · Dribble Hand-Off)',
    category: 'Jugada ofensiva (Playtype)',
    shortExplanation:
      'Un jugador entrega el balón mano a mano a un compañero que llega en carrera y le sirve al mismo tiempo de bloqueo para liberar un tiro o penetración.',
    howToSpotIt:
      'Suele verse en la cabecera o alas: un interior entrega el balón al tirador en carrera y frena al perseguidor con su cuerpo.',
    nbaBenchmark: 'Media NBA ~0.95 PPP · Muy usado para tiradores en movimiento',
    patterns: [
      'Mano a Mano (DHO)',
      'Mano a mano (DHO)',
      'Dribble Hand-Off',
      'Dribble Handoff',
      'Mano a Mano',
      'mano a mano',
      'Hand-Off',
      'Hand Off',
      'Handoff',
      'DHO',
    ],
  },
  {
    id: 'off_rebound',
    synergyKey: 'OffRebound',
    title: 'Rebote Ofensivo / Putback',
    category: 'Jugada ofensiva (Playtype)',
    shortExplanation:
      'Finalización directa (palmeo, mate o tiro inmediato en la zona) nada más capturar un rebote en el aro rival, sumando puntos de segunda oportunidad.',
    howToSpotIt:
      'Tras un fallo propio o de un compañero, un jugador atrapa el rebote en ataque y vuelve a subir el balón al aro sin salir de la pintura.',
    nbaBenchmark: 'Media NBA ~1.13 PPP · Posesiones extra de alto valor',
    patterns: [
      'Rebote Ofensivo / Putback',
      'Rebote ofensivo / Putback',
      'OffRebound',
      'Putbacks',
      'Putback',
    ],
  },
  {
    id: 'off_screen',
    synergyKey: 'OffScreen',
    title: 'Salida de Bloqueo Indirecto (Off-Screen)',
    category: 'Jugada ofensiva (Playtype)',
    shortExplanation:
      'Jugada sin balón en la que un tirador rodea uno o varios bloqueos puestos por compañeros lejos de la pelota para recibir liberado y lanzar.',
    howToSpotIt:
      'El tirador corre rodeando pantallas (pin-down, stagger o flare) mientras el pasador espera el instante exacto de su salida al perímetro.',
    nbaBenchmark: 'Media NBA ~0.97 PPP · Clave para tiradores móviles',
    patterns: [
      'Salida de Bloqueo Indirecto',
      'Salida de bloqueo indirecto',
      'Salida de Bloqueo',
      'Salida de bloqueo',
      'salidas de bloqueo',
      'Off-Screen',
      'Off Screen',
      'OffScreen',
      'bloqueo indirecto',
      'bloqueos indirectos',
      'pin-down',
      'stagger',
    ],
  },
  {
    id: 'postup',
    synergyKey: 'Postup',
    title: 'Poste Bajo (Post-Up)',
    category: 'Jugada ofensiva (Playtype)',
    shortExplanation:
      'Ataque de espaldas a canasta cerca de la pintura donde el jugador gana posición física para girar y anotar, o atraer ayudas y pasar al tirador libre.',
    howToSpotIt:
      'Un interior o alero corpulento sella a su par en el bloque bajo y pide el balón de espaldas al aro.',
    nbaBenchmark: 'Media NBA ~0.92 PPP · Especialistas élite > 1.05 PPP',
    patterns: [
      'Poste Bajo',
      'poste bajo',
      'Post-Up',
      'Post Up',
      'Postup',
      'juego de espaldas',
    ],
  },
  {
    id: 'misc',
    synergyKey: 'Misc',
    title: 'Varios (Misc)',
    category: 'Jugada ofensiva (Playtype)',
    shortExplanation:
      'Posesiones atípicas no encuadradas en el resto de categorías: jugadas rotas, tiros desesperados sobre la bocina o faltas sin balón.',
    howToSpotIt:
      'Finalizaciones improvisadas al límite del reloj de posesión o acciones rotas tras desvíos.',
    nbaBenchmark: 'Media NBA ~0.87 PPP',
    patterns: ['Varios (Misc)'],
  },
  {
    id: 'pick_and_roll_general',
    title: 'Pick & Roll (Bloqueo Directo)',
    category: 'Acción táctica',
    shortExplanation:
      'Acción básica de dos contra dos en la que un compañero bloquea al defensor del jugador con balón para abrirle espacio de tiro, penetración o pase a la continuación.',
    howToSpotIt:
      'El interior acude al encuentro del manejador y frena al defensor en la línea de triple, obligando a la defensa rival a decidir cómo defender.',
    patterns: [
      'pick and roll',
      'pick-and-roll',
      'Pick & Roll',
      'bloqueo directo',
      'bloqueos directos',
    ],
  },
  {
    id: 'pick_and_pop',
    title: 'Pick & Pop',
    category: 'Acción táctica',
    shortExplanation:
      'Variante del bloqueo directo en la que el bloqueador, en lugar de caer hacia el aro, se abre hacia el perímetro (media distancia o triple) para recibir y tirar.',
    howToSpotIt:
      'Tras poner la pantalla, el interior retrocede hacia la línea de tres sacando al pívot rival lejos de la pintura.',
    patterns: ['pick and pop', 'pick-and-pop', 'Pick & Pop'],
  },
  {
    id: 'short_roll',
    title: 'Short Roll',
    category: 'Acción táctica',
    shortExplanation:
      'Continuación corta tras bloqueo directo: el bloqueador se detiene en la zona del tiro libre para recibir un pase rápido contra un 2x1 y repartir en superioridad 4 contra 3.',
    howToSpotIt:
      'Cuando dos defensores saltan sobre el manejador, el interior recibe en el corazón de la zona y decide entre flotadora, lob o pase a esquina.',
    patterns: ['short roll', 'short-roll'],
  },
  {
    id: 'pull_up',
    title: 'Pull-Up (Tiro tras bote)',
    category: 'Acción táctica',
    shortExplanation:
      'Lanzamiento en suspensión ejecutado justo después de botar y frenar en seco, sin recibir pase previo para tirar.',
    howToSpotIt:
      'El manejador bota para separarse de su defensor (en media distancia o triple) y se levanta directamente a lanzar.',
    patterns: ['Pull-Up', 'Pull Up', 'tiro tras bote', 'tiros tras bote'],
  },
  {
    id: 'closeout',
    title: 'Closeout (Recuperación al tirador)',
    category: 'Acción táctica',
    shortExplanation:
      'Carrera rápida de un defensor para puntearle el triple a un tirador abierto, intentando llegar con control para no ser superado fácilmente por bote.',
    howToSpotIt:
      'Tras un pase de lado a lado, el defensor corre a puntear el tiro exterior y el atacante decide si tirar o fintar y penetrar.',
    patterns: ['closeouts', 'closeout'],
  },
  {
    id: 'drive_and_kick',
    title: 'Drive & Kick (Penetrar y doblar)',
    category: 'Acción táctica',
    shortExplanation:
      'Un jugador penetra hacia la pintura para provocar ayudas defensivas y suelta el pase hacia un compañero liberado en el perímetro.',
    howToSpotIt:
      'Ruptura hacia el aro que colapsa a dos defensores y termina en un pase rápido a la esquina o al ala para triple abierto.',
    patterns: ['drive and kick', 'drive-and-kick', 'Drive & Kick'],
  },
  {
    id: 'defense_drop',
    title: 'Cobertura Drop (Defensa hundida)',
    category: 'Cobertura defensiva',
    shortExplanation:
      'En el bloqueo directo, el pívot defensor recula varios pasos hacia la pintura para proteger el aro y negar el pase al continuador, concediendo tiros tras bote.',
    howToSpotIt:
      'El interior defensor espera cerca del tiro libre o la zona restringida mientras su compañero persigue al manejador por encima del bloqueo.',
    patterns: ['defensa drop', 'cobertura drop', 'sistema drop', 'drop defensivo'],
  },
  {
    id: 'defense_switch',
    title: 'Switch (Cambio defensivo)',
    category: 'Cobertura defensiva',
    shortExplanation:
      'Los dos defensores implicados en un bloqueo intercambian sus emparejamientos al instante para no ceder tiros abiertos ni pases a la continuación.',
    howToSpotIt:
      'Tras el bloqueo, el interior se queda defendiendo al base exterior y el pequeño pelea con el pívot rival (mismatch).',
    patterns: [
      'switch defensivo',
      'switch automático',
      'cambios defensivos automáticos',
      'cambios automáticos',
    ],
  },
  {
    id: 'defense_blitz',
    title: 'Blitz / Trap (2x1 al balón)',
    category: 'Cobertura defensiva',
    shortExplanation:
      'Dos defensores saltan agresivamente a encerrar al jugador con balón tras un bloqueo directo para obligarle a soltar la pelota y sacársela de las manos.',
    howToSpotIt:
      'La estrella rival queda atrapada por dos defensores en la cabecera y debe pasar rápido para que sus compañeros ataquen en 4 contra 3.',
    patterns: ['blitz/2x1', 'defensa blitz', 'cobertura blitz', 'blitz', 'trap al balón'],
  },
  {
    id: 'defense_zone_23',
    title: 'Defensa en Zona (2-3 / 3-2)',
    category: 'Cobertura defensiva',
    shortExplanation:
      'Cada defensor protege un área fija de la pista en lugar de perseguir a un atacante concreto, cerrando la pintura y retando al rival a anotar desde fuera.',
    howToSpotIt:
      'Los cinco defensores forman dos líneas (dos arriba y tres cerca del aro en la 2-3) basculando en bloque hacia donde viaja el balón.',
    patterns: ['zona 2-3', 'zona 3-2', 'zona 1-3-1', 'defensa en zona'],
  },
];

const BY_SYNERGY_KEY = new Map<string, PlaytypeGlossaryEntry>();
const PATTERN_TO_ENTRY = new Map<string, PlaytypeGlossaryEntry>();
const ALL_PATTERNS: string[] = [];

for (const entry of PLAYTYPE_GLOSSARY_ENTRIES) {
  if (entry.synergyKey) {
    BY_SYNERGY_KEY.set(entry.synergyKey.toLowerCase(), entry);
  }
  for (const pat of entry.patterns) {
    const key = pat.toLowerCase();
    if (!PATTERN_TO_ENTRY.has(key)) {
      PATTERN_TO_ENTRY.set(key, entry);
      ALL_PATTERNS.push(pat);
    }
  }
}

ALL_PATTERNS.sort((a, b) => b.length - a.length);

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const PLAYTYPE_TERMS_REGEX: RegExp | null = (() => {
  if (ALL_PATTERNS.length === 0) return null;
  try {
    const alternation = ALL_PATTERNS.map(escapeRegExp).join('|');
    return new RegExp(`(?<![\\p{L}\\p{N}])(${alternation})(?![\\p{L}\\p{N}])`, 'giu');
  } catch {
    return null;
  }
})();

export function getPlaytypeGlossaryByKey(
  synergyKey: string | null | undefined
): PlaytypeGlossaryEntry | null {
  if (!synergyKey) return null;
  return BY_SYNERGY_KEY.get(String(synergyKey).trim().toLowerCase()) ?? null;
}

export function resolvePlaytypeGlossaryTerm(
  matchedText: string | null | undefined
): PlaytypeGlossaryEntry | null {
  if (!matchedText) return null;
  return PATTERN_TO_ENTRY.get(String(matchedText).trim().toLowerCase()) ?? null;
}

export interface PlaytypeTextSegment {
  text: string;
  entry: PlaytypeGlossaryEntry | null;
}

export function splitTextWithPlaytypeTerms(text: string): PlaytypeTextSegment[] {
  if (!text) return [];
  if (!PLAYTYPE_TERMS_REGEX) {
    return [{ text, entry: null }];
  }

  const result: PlaytypeTextSegment[] = [];
  let lastIndex = 0;
  PLAYTYPE_TERMS_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = PLAYTYPE_TERMS_REGEX.exec(text)) !== null) {
    const matchedStr = match[0];
    const start = match.index;
    if (start > lastIndex) {
      result.push({ text: text.slice(lastIndex, start), entry: null });
    }
    const entry = resolvePlaytypeGlossaryTerm(matchedStr);
    result.push({ text: matchedStr, entry });
    lastIndex = start + matchedStr.length;
  }

  if (lastIndex < text.length) {
    result.push({ text: text.slice(lastIndex), entry: null });
  }

  return result.length > 0 ? result : [{ text, entry: null }];
}
