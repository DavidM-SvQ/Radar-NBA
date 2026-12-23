import { describe, expect, it } from 'vitest';
import {
  buildSearchFromRoute,
  parseRouteFromSearch,
  resolveFantasyNavigationState,
} from '../src/utils/urlRouting';

describe('Fantasy 4-block navigation & URL compatibility', () => {
  it('maps all primary and sub-tab slugs to the 4 unified blocks', () => {
    expect(resolveFantasyNavigationState('lineup')).toEqual({
      primary: 'lineup',
      leagueSubTab: 'teams',
      marketSubTab: 'waivers',
      canonicalTab: 'lineup',
    });

    expect(resolveFantasyNavigationState('teams')).toMatchObject({
      primary: 'league',
      leagueSubTab: 'teams',
      canonicalTab: 'teams',
    });

    expect(resolveFantasyNavigationState('matchup')).toMatchObject({
      primary: 'league',
      leagueSubTab: 'matchup',
      canonicalTab: 'matchup',
    });

    expect(resolveFantasyNavigationState('waivers')).toMatchObject({
      primary: 'market',
      marketSubTab: 'waivers',
      canonicalTab: 'waivers',
    });

    expect(resolveFantasyNavigationState('radar')).toMatchObject({
      primary: 'market',
      marketSubTab: 'radar',
      canonicalTab: 'radar',
    });

    expect(resolveFantasyNavigationState('trades')).toMatchObject({
      primary: 'market',
      marketSubTab: 'trades',
      canonicalTab: 'trades',
    });

    expect(resolveFantasyNavigationState('rules')).toMatchObject({
      primary: 'rules',
      canonicalTab: 'rules',
    });
  });

  it('keeps backward compatibility for legacy fTab=injuries_rules and section aliases', () => {
    expect(resolveFantasyNavigationState('injuries_rules')).toMatchObject({
      primary: 'market',
      marketSubTab: 'radar',
      canonicalTab: 'radar',
    });

    expect(resolveFantasyNavigationState('league')).toMatchObject({
      primary: 'league',
      leagueSubTab: 'teams',
      canonicalTab: 'teams',
    });

    expect(resolveFantasyNavigationState('market')).toMatchObject({
      primary: 'market',
      marketSubTab: 'waivers',
      canonicalTab: 'waivers',
    });

    const parsedLegacy = parseRouteFromSearch('?view=admin&fTab=injuries_rules', '/');
    expect(parsedLegacy.section).toBe('fantasy_espn');
    expect(parsedLegacy.fantasyTab).toBe('radar');

    const rebuilt = buildSearchFromRoute(parsedLegacy, true);
    expect(rebuilt).toBe('?fTab=radar');
  });
});
