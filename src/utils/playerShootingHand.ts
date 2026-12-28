import { normalizeSearchText } from './analytics';

export type ShootingHandCode = 'L' | 'R';

export interface ShootingHandMeta {
  code: ShootingHandCode;
  labelEs: string;
  shortEs: string;
  isLeftHanded: boolean;
}

/**
 * Curated Basketball-Reference verified registry of active & recent NBA players
 * whose official shooting / dominant basketball hand is Left ("Shoots: Left").
 * Keys are normalized via normalizeSearchText (lowercase, deaccented, punctuation-stripped).
 */
const LEFT_HANDED_NBA_NAMES_NORM = new Set<string>([
  'ajay mitchell',
  'ariel hukporti',
  'asa newell',
  'baylor scheierman',
  'ben saraf',
  'ben simmons',
  'brandin podziemski',
  'cameron payne',
  'collin murray boyles',
  'dangelo russell',
  'd angelo russell',
  'deaaron fox',
  'de aaron fox',
  'deandre jordan',
  'dillon mitchell',
  'domantas sabonis',
  'dylan harper',
  'gary payton ii',
  'goran dragic',
  'graham ike',
  'isaiah hartenstein',
  'jaesean tate',
  'jae sean tate',
  'jalen brunson',
  'james harden',
  'james wiseman',
  'jarred vanderbilt',
  'jase richardson',
  'joe ingles',
  'johni broome',
  'jordan miller',
  'julius randle',
  'justin edwards',
  'justise winslow',
  'kam jones',
  'kelly olynyk',
  'kelly oubre jr',
  'kelly oubre',
  'killian hayes',
  'kobe bufkin',
  'kris murray',
  'leonard miller',
  'luke kennard',
  'marvin bagley iii',
  'mike conley',
  'mike conley jr',
  'miles bridges',
  'nic claxton',
  'nicolas claxton',
  'rj barrett',
  'r j barrett',
  'sandro mamukelashvili',
  'terrence shannon jr',
  'terrence shannon',
  'thaddeus young',
  'toumani camara',
  'trayce jackson davis',
  'tyler kolek',
  'tyler smith',
  'zion williamson',
]);

function normalizeHandLookupName(name: string): string {
  return normalizeSearchText(name)
    .replace(/['’.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolvePlayerShootingHand(input: {
  name: string;
  shootingHand?: ShootingHandCode | null;
}): ShootingHandMeta {
  if (input.shootingHand === 'L') {
    return {
      code: 'L',
      labelEs: 'Zurdo',
      shortEs: 'Izq.',
      isLeftHanded: true,
    };
  }
  if (input.shootingHand === 'R') {
    return {
      code: 'R',
      labelEs: 'Diestro',
      shortEs: 'Der.',
      isLeftHanded: false,
    };
  }

  const norm = normalizeHandLookupName(input.name || '');
  const compact = norm.replace(/\s+/g, '');
  const isLeft =
    LEFT_HANDED_NBA_NAMES_NORM.has(norm) ||
    LEFT_HANDED_NBA_NAMES_NORM.has(compact);

  if (isLeft) {
    return {
      code: 'L',
      labelEs: 'Zurdo',
      shortEs: 'Izq.',
      isLeftHanded: true,
    };
  }

  return {
    code: 'R',
    labelEs: 'Diestro',
    shortEs: 'Der.',
    isLeftHanded: false,
  };
}
