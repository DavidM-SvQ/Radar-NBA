export interface CountryMeta {
  code: string;
  flag: string;
  labelEs: string;
  isInternational: boolean;
}

interface CountryEntry {
  code: string;
  flag: string;
  labelEs: string;
  aliases: string[];
}

const COUNTRY_CATALOG: CountryEntry[] = [
  { code: 'US', flag: '🇺🇸', labelEs: 'Estados Unidos', aliases: ['usa', 'us', 'united states', 'united states of america', 'estados unidos', 'eeuu', 'ee.uu.'] },
  { code: 'CA', flag: '🇨🇦', labelEs: 'Canadá', aliases: ['canada', 'canadá', 'can'] },
  { code: 'FR', flag: '🇫🇷', labelEs: 'Francia', aliases: ['france', 'francia', 'fra'] },
  { code: 'ES', flag: '🇪🇸', labelEs: 'España', aliases: ['spain', 'españa', 'espana', 'esp'] },
  { code: 'RS', flag: '🇷🇸', labelEs: 'Serbia', aliases: ['serbia', 'srb'] },
  { code: 'SI', flag: '🇸🇮', labelEs: 'Eslovenia', aliases: ['slovenia', 'eslovenia', 'slo', 'svn'] },
  { code: 'GR', flag: '🇬🇷', labelEs: 'Grecia', aliases: ['greece', 'grecia', 'gre'] },
  { code: 'DE', flag: '🇩🇪', labelEs: 'Alemania', aliases: ['germany', 'alemania', 'ger', 'deu'] },
  { code: 'AU', flag: '🇦🇺', labelEs: 'Australia', aliases: ['australia', 'aus'] },
  { code: 'CM', flag: '🇨🇲', labelEs: 'Camerún', aliases: ['cameroon', 'camerún', 'camerun', 'cmr'] },
  { code: 'LT', flag: '🇱🇹', labelEs: 'Lituania', aliases: ['lithuania', 'lituania', 'ltu'] },
  { code: 'LV', flag: '🇱🇻', labelEs: 'Letonia', aliases: ['latvia', 'letonia', 'lat', 'lva'] },
  { code: 'DO', flag: '🇩🇴', labelEs: 'República Dominicana', aliases: ['dominican republic', 'republica dominicana', 'república dominicana', 'dom'] },
  { code: 'BS', flag: '🇧🇸', labelEs: 'Bahamas', aliases: ['bahamas', 'the bahamas', 'bhs'] },
  { code: 'NG', flag: '🇳🇬', labelEs: 'Nigeria', aliases: ['nigeria', 'nga'] },
  { code: 'TR', flag: '🇹🇷', labelEs: 'Turquía', aliases: ['turkey', 'türkiye', 'turkiye', 'turquía', 'turquia', 'tur'] },
  { code: 'HR', flag: '🇭🇷', labelEs: 'Croacia', aliases: ['croatia', 'croacia', 'cro', 'hrv'] },
  { code: 'ME', flag: '🇲🇪', labelEs: 'Montenegro', aliases: ['montenegro', 'mne'] },
  { code: 'FI', flag: '🇫🇮', labelEs: 'Finlandia', aliases: ['finland', 'finlandia', 'fin'] },
  { code: 'JP', flag: '🇯🇵', labelEs: 'Japón', aliases: ['japan', 'japón', 'japon', 'jpn'] },
  { code: 'AR', flag: '🇦🇷', labelEs: 'Argentina', aliases: ['argentina', 'arg'] },
  { code: 'BR', flag: '🇧🇷', labelEs: 'Brasil', aliases: ['brazil', 'brasil', 'bra'] },
  { code: 'IT', flag: '🇮🇹', labelEs: 'Italia', aliases: ['italy', 'italia', 'ita'] },
  { code: 'GB', flag: '🇬🇧', labelEs: 'Reino Unido', aliases: ['united kingdom', 'uk', 'great britain', 'england', 'scotland', 'wales', 'reino unido', 'gbr'] },
  { code: 'NZ', flag: '🇳🇿', labelEs: 'Nueva Zelanda', aliases: ['new zealand', 'nueva zelanda', 'nzl'] },
  { code: 'CH', flag: '🇨🇭', labelEs: 'Suiza', aliases: ['switzerland', 'suiza', 'sui', 'che'] },
  { code: 'BA', flag: '🇧🇦', labelEs: 'Bosnia y Herzegovina', aliases: ['bosnia and herzegovina', 'bosnia', 'bosnia & herzegovina', 'bosnia y herzegovina', 'bih'] },
  { code: 'GE', flag: '🇬🇪', labelEs: 'Georgia', aliases: ['georgia', 'geo'] },
  { code: 'PL', flag: '🇵🇱', labelEs: 'Polonia', aliases: ['poland', 'polonia', 'pol'] },
  { code: 'CZ', flag: '🇨🇿', labelEs: 'República Checa', aliases: ['czech republic', 'czechia', 'república checa', 'republica checa', 'cze'] },
  { code: 'IL', flag: '🇮🇱', labelEs: 'Israel', aliases: ['israel', 'isr'] },
  { code: 'SS', flag: '🇸🇸', labelEs: 'Sudán del Sur', aliases: ['south sudan', 'sudán del sur', 'sudan del sur', 'ssd'] },
  { code: 'SD', flag: '🇸🇩', labelEs: 'Sudán', aliases: ['sudan', 'sudán', 'sdn'] },
  { code: 'CD', flag: '🇨🇩', labelEs: 'RD del Congo', aliases: ['democratic republic of the congo', 'dr congo', 'drc', 'congo-kinshasa', 'rd del congo', 'cod'] },
  { code: 'CG', flag: '🇨🇬', labelEs: 'Congo', aliases: ['congo', 'republic of the congo', 'republic of congo', 'cog'] },
  { code: 'SN', flag: '🇸🇳', labelEs: 'Senegal', aliases: ['senegal', 'sen'] },
  { code: 'ML', flag: '🇲🇱', labelEs: 'Malí', aliases: ['mali', 'malí', 'mli'] },
  { code: 'AO', flag: '🇦🇴', labelEs: 'Angola', aliases: ['angola', 'ago'] },
  { code: 'JM', flag: '🇯🇲', labelEs: 'Jamaica', aliases: ['jamaica', 'jam'] },
  { code: 'PR', flag: '🇵🇷', labelEs: 'Puerto Rico', aliases: ['puerto rico', 'pri'] },
  { code: 'PT', flag: '🇵🇹', labelEs: 'Portugal', aliases: ['portugal', 'por', 'prt'] },
  { code: 'BE', flag: '🇧🇪', labelEs: 'Bélgica', aliases: ['belgium', 'bélgica', 'belgica', 'bel'] },
  { code: 'NL', flag: '🇳🇱', labelEs: 'Países Bajos', aliases: ['netherlands', 'the netherlands', 'holland', 'países bajos', 'paises bajos', 'holanda', 'nld'] },
  { code: 'SE', flag: '🇸🇪', labelEs: 'Suecia', aliases: ['sweden', 'suecia', 'swe'] },
  { code: 'UA', flag: '🇺🇦', labelEs: 'Ucrania', aliases: ['ukraine', 'ucrania', 'ukr'] },
  { code: 'AT', flag: '🇦🇹', labelEs: 'Austria', aliases: ['austria', 'aut'] },
  { code: 'HT', flag: '🇭🇹', labelEs: 'Haití', aliases: ['haiti', 'haití', 'hti'] },
  { code: 'LC', flag: '🇱🇨', labelEs: 'Santa Lucía', aliases: ['saint lucia', 'st. lucia', 'santa lucía', 'santa lucia', 'lca'] },
  { code: 'GN', flag: '🇬🇳', labelEs: 'Guinea', aliases: ['guinea', 'gin'] },
  { code: 'MX', flag: '🇲🇽', labelEs: 'México', aliases: ['mexico', 'méxico', 'mex'] },
  { code: 'VE', flag: '🇻🇪', labelEs: 'Venezuela', aliases: ['venezuela', 'ven'] },
  { code: 'CO', flag: '🇨🇴', labelEs: 'Colombia', aliases: ['colombia', 'col'] },
  { code: 'CN', flag: '🇨🇳', labelEs: 'China', aliases: ['china', 'chn'] },
  { code: 'KR', flag: '🇰🇷', labelEs: 'Corea del Sur', aliases: ['south korea', 'korea', 'corea del sur', 'kor'] },
  { code: 'PH', flag: '🇵🇭', labelEs: 'Filipinas', aliases: ['philippines', 'filipinas', 'phl'] },
  { code: 'GH', flag: '🇬🇭', labelEs: 'Ghana', aliases: ['ghana', 'gha'] },
  { code: 'DK', flag: '🇩🇰', labelEs: 'Dinamarca', aliases: ['denmark', 'dinamarca', 'dnk'] },
  { code: 'NO', flag: '🇳🇴', labelEs: 'Noruega', aliases: ['norway', 'noruega', 'nor'] },
  { code: 'IE', flag: '🇮🇪', labelEs: 'Irlanda', aliases: ['ireland', 'irlanda', 'irl'] },
  { code: 'RU', flag: '🇷🇺', labelEs: 'Rusia', aliases: ['russia', 'rusia', 'rus'] },
  { code: 'EG', flag: '🇪🇬', labelEs: 'Egipto', aliases: ['egypt', 'egipto', 'egy'] },
  { code: 'ZA', flag: '🇿🇦', labelEs: 'Sudáfrica', aliases: ['south africa', 'sudáfrica', 'sudafrica', 'zaf'] },
  { code: 'CV', flag: '🇨🇻', labelEs: 'Cabo Verde', aliases: ['cape verde', 'cabo verde', 'cpv'] },
  { code: 'CI', flag: '🇨🇮', labelEs: 'Costa de Marfil', aliases: ['ivory coast', 'cote d\'ivoire', 'côte d\'ivoire', 'costa de marfil', 'civ'] },
  { code: 'TT', flag: '🇹🇹', labelEs: 'Trinidad y Tobago', aliases: ['trinidad and tobago', 'trinidad & tobago', 'trinidad y tobago', 'tto'] },
  { code: 'VI', flag: '🇻🇮', labelEs: 'Islas Vírgenes EE.UU.', aliases: ['u.s. virgin islands', 'us virgin islands', 'virgin islands', 'islas vírgenes', 'vir'] },
  { code: 'HU', flag: '🇭🇺', labelEs: 'Hungría', aliases: ['hungary', 'hungría', 'hungria', 'hun'] },
  { code: 'RO', flag: '🇷🇴', labelEs: 'Rumanía', aliases: ['romania', 'rumanía', 'rumania', 'rou'] },
  { code: 'BG', flag: '🇧🇬', labelEs: 'Bulgaria', aliases: ['bulgaria', 'bgr'] },
  { code: 'MK', flag: '🇲🇰', labelEs: 'Macedonia del Norte', aliases: ['north macedonia', 'macedonia', 'macedonia del norte', 'mkd'] },
  { code: 'SK', flag: '🇸🇰', labelEs: 'Eslovaquia', aliases: ['slovakia', 'eslovaquia', 'svk'] },
  { code: 'EE', flag: '🇪🇪', labelEs: 'Estonia', aliases: ['estonia', 'est'] },
  { code: 'TW', flag: '🇹🇼', labelEs: 'Taiwán', aliases: ['taiwan', 'taiwán', 'twn'] },
  { code: 'CU', flag: '🇨🇺', labelEs: 'Cuba', aliases: ['cuba', 'cub'] },
  { code: 'UY', flag: '🇺🇾', labelEs: 'Uruguay', aliases: ['uruguay', 'ury'] },
  { code: 'PA', flag: '🇵🇦', labelEs: 'Panamá', aliases: ['panama', 'panamá', 'pan'] },
];

const COUNTRY_BY_ALIAS = new Map<string, CountryEntry>();
for (const entry of COUNTRY_CATALOG) {
  COUNTRY_BY_ALIAS.set(entry.code.toLowerCase(), entry);
  for (const alias of entry.aliases) {
    COUNTRY_BY_ALIAS.set(alias.toLowerCase(), entry);
  }
}

function normalizeLookupKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function resolveCountryMeta(rawCountry?: string | null): CountryMeta {
  const cleaned = typeof rawCountry === 'string' ? rawCountry.trim() : '';
  if (!cleaned || cleaned === '—' || cleaned === '-' || cleaned.toLowerCase() === 'unknown') {
    return {
      code: 'UNKNOWN',
      flag: '🌍',
      labelEs: 'Sin dato',
      isInternational: false,
    };
  }

  const key = normalizeLookupKey(cleaned);
  const direct = COUNTRY_BY_ALIAS.get(key);
  if (direct) {
    return {
      code: direct.code,
      flag: direct.flag,
      labelEs: direct.labelEs,
      isInternational: direct.code !== 'US',
    };
  }

  // Fallback for accent-stripped match
  const deaccented = key.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const fuzzy = COUNTRY_BY_ALIAS.get(deaccented);
  if (fuzzy) {
    return {
      code: fuzzy.code,
      flag: fuzzy.flag,
      labelEs: fuzzy.labelEs,
      isInternational: fuzzy.code !== 'US',
    };
  }

  return {
    code: cleaned.slice(0, 3).toUpperCase(),
    flag: '🌍',
    labelEs: cleaned,
    isInternational: true,
  };
}

export function formatCountryWithFlag(rawCountry?: string | null): string {
  const meta = resolveCountryMeta(rawCountry);
  return `${meta.flag} ${meta.labelEs}`;
}

export function isInternationalCountry(rawCountry?: string | null): boolean {
  return resolveCountryMeta(rawCountry).isInternational;
}
