import { useEffect, useMemo, useState, type FocusEvent, type MouseEvent } from 'react';
import { Check, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import { useHoverPreview } from '../../context/HoverPreviewContext';
import {
  computeBestOf7SeriesOdds,
  computePlayInOdds,
  type StandingsReport,
  type TeamStandingRow,
} from '../../utils/standingsPlayoffsEngine';
import type { SocialCardExportConfig, SocialExportFormat } from '../../utils/exportSocialCard';
import type { TradePlayoffsScenario } from '../../utils/tradePlayoffsBridgeEngine';
import { TeamLogo, getTeamBrandColors } from '../NbaVisuals';
import { SocialExportToolbar } from './SocialExportToolbar';
import { TradePlayoffsImpactBanner } from './TradePlayoffsImpactBanner';

interface PlayoffsBracketSimulatorTabProps {
  report: StandingsReport;
  onInspectTeam: (teamId: string) => void;
  tradeScenario?: TradePlayoffsScenario | null;
  onReturnToTradeMachine?: () => void;
  onClearTradeScenario?: () => void;
}

type SeriesScore = '4-0' | '4-1' | '4-2' | '4-3';

interface BracketState {
  // Play-In picks: key -> winning team abbr
  playIn: Record<string, string>;
  // Playoff series picks: key -> { winner: abbr, score: SeriesScore }
  series: Record<string, { winner: string; score: SeriesScore }>;
}

const STORAGE_KEY = 'radarnba_playoff_bracket_v1';

function loadBracketState(): BracketState {
  if (typeof window === 'undefined') return { playIn: {}, series: {} };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { playIn: {}, series: {} };
    const parsed = JSON.parse(raw) as Partial<BracketState>;
    return {
      playIn: parsed.playIn && typeof parsed.playIn === 'object' ? parsed.playIn : {},
      series: parsed.series && typeof parsed.series === 'object' ? parsed.series : {},
    };
  } catch {
    return { playIn: {}, series: {} };
  }
}

function saveBracketState(state: BracketState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / private browsing
  }
}

function resolvePairWinner(
  teamA: TeamStandingRow | null,
  teamB: TeamStandingRow | null,
  pickedAbbr?: string
): TeamStandingRow | null {
  if (!teamA || !teamB || !pickedAbbr) return null;
  if (pickedAbbr === teamA.abbr) return teamA;
  if (pickedAbbr === teamB.abbr) return teamB;
  return null;
}

export function PlayoffsBracketSimulatorTab({
  report: baseReport,
  onInspectTeam,
  tradeScenario = null,
  onReturnToTradeMachine,
  onClearTradeScenario,
}: PlayoffsBracketSimulatorTabProps) {
  const [savedBracket, setSavedBracket] = useState<BracketState>(() => loadBracketState());
  const [tradeBracket, setTradeBracket] = useState<BracketState>({ playIn: {}, series: {} });
  const [scenarioViewMode, setScenarioViewMode] = useState<'trade' | 'actual'>('trade');

  useEffect(() => {
    if (tradeScenario?.id) {
      setScenarioViewMode('trade');
      setTradeBracket({ playIn: {}, series: {} });
    }
  }, [tradeScenario?.id]);

  const isViewingTradeScenario = Boolean(tradeScenario && scenarioViewMode === 'trade');
  const report =
    isViewingTradeScenario && tradeScenario ? tradeScenario.adjustedReport : baseReport;
  const bracket = isViewingTradeScenario ? tradeBracket : savedBracket;
  const setBracket = isViewingTradeScenario ? setTradeBracket : setSavedBracket;

  const { showPreview, hidePreview } = useHoverPreview();
  const getTeamHoverProps = (teamId: string) => ({
    onMouseEnter: (e: MouseEvent<HTMLElement>) =>
      showPreview({ type: 'team', id: teamId, name: teamId }, e.currentTarget),
    onMouseLeave: () => hidePreview(),
    onFocus: (e: FocusEvent<HTMLElement>) =>
      showPreview({ type: 'team', id: teamId, name: teamId }, e.currentTarget),
    onBlur: () => hidePreview(),
  });

  useEffect(() => {
    saveBracketState(savedBracket);
  }, [savedBracket]);

  const setPlayInWinner = (key: string, abbr: string) => {
    setBracket((prev) => ({
      ...prev,
      playIn: { ...prev.playIn, [key]: abbr },
    }));
  };

  const setSeriesWinner = (key: string, abbr: string, score: SeriesScore) => {
    setBracket((prev) => ({
      ...prev,
      series: {
        ...prev.series,
        [key]: { winner: abbr, score },
      },
    }));
  };

  const computeConferenceBracket = (confKey: 'E' | 'W', list: TeamStandingRow[]) => {
    const s = (n: number) => list[n - 1] || null;
    const s1 = s(1);
    const s2 = s(2);
    const s3 = s(3);
    const s4 = s(4);
    const s5 = s(5);
    const s6 = s(6);
    const s7 = s(7);
    const s8 = s(8);
    const s9 = s(9);
    const s10 = s(10);

    // Play-In 7v8
    const pi78Odds = s7 && s8 ? computePlayInOdds(s7, s8, report.h2hMap) : null;
    const pi78Winner =
      resolvePairWinner(s7, s8, bracket.playIn[`${confKey}_PI78`]) ||
      (pi78Odds ? report.byAbbr[pi78Odds.projectedWinnerAbbr] || s7 : s7);
    const pi78Loser = s7 && s8 ? (pi78Winner?.abbr === s7.abbr ? s8 : s7) : null;

    // Play-In 9v10
    const pi910Odds = s9 && s10 ? computePlayInOdds(s9, s10, report.h2hMap) : null;
    const pi910Winner =
      resolvePairWinner(s9, s10, bracket.playIn[`${confKey}_PI910`]) ||
      (pi910Odds ? report.byAbbr[pi910Odds.projectedWinnerAbbr] || s9 : s9);

    // Play-In #8 decider: loser of 7v8 hosts winner of 9v10
    const pi8Odds =
      pi78Loser && pi910Winner
        ? computePlayInOdds(pi78Loser, pi910Winner, report.h2hMap)
        : null;
    const seed8Team =
      resolvePairWinner(pi78Loser, pi910Winner, bracket.playIn[`${confKey}_PI8`]) ||
      (pi8Odds ? report.byAbbr[pi8Odds.projectedWinnerAbbr] || pi78Loser : pi78Loser);

    const seed7Team = pi78Winner;

    // Round 1: 1v8, 4v5, 3v6, 2v7
    const r1Pairs: Array<{ id: string; label: string; high: TeamStandingRow | null; low: TeamStandingRow | null }> = [
      { id: `${confKey}_R1_1`, label: '1º vs 8º', high: s1, low: seed8Team },
      { id: `${confKey}_R1_2`, label: '4º vs 5º', high: s4, low: s5 },
      { id: `${confKey}_R1_3`, label: '3º vs 6º', high: s3, low: s6 },
      { id: `${confKey}_R1_4`, label: '2º vs 7º', high: s2, low: seed7Team },
    ];

    const r1Winners = r1Pairs.map((m) =>
      resolvePairWinner(m.high, m.low, bracket.series[m.id]?.winner)
    );

    // Conference Semifinals (higher original seed hosts)
    const orderBySeed = (a: TeamStandingRow | null, b: TeamStandingRow | null) => {
      if (!a || !b) return { high: a, low: b };
      return a.confRank <= b.confRank ? { high: a, low: b } : { high: b, low: a };
    };

    const sf1Ordered = orderBySeed(r1Winners[0], r1Winners[1]);
    const sf2Ordered = orderBySeed(r1Winners[2], r1Winners[3]);
    const sfPairs = [
      { id: `${confKey}_SF_1`, label: 'Semifinal A', ...sf1Ordered },
      { id: `${confKey}_SF_2`, label: 'Semifinal B', ...sf2Ordered },
    ];

    const sfWinners = sfPairs.map((m) =>
      resolvePairWinner(m.high, m.low, bracket.series[m.id]?.winner)
    );

    // Conference Finals
    const cfOrdered = orderBySeed(sfWinners[0], sfWinners[1]);
    const cfPair = { id: `${confKey}_CF`, label: 'Final de Conferencia', ...cfOrdered };
    const confChamp = resolvePairWinner(
      cfPair.high,
      cfPair.low,
      bracket.series[cfPair.id]?.winner
    );

    return {
      s7,
      s8,
      s9,
      s10,
      pi78Odds,
      pi78Winner,
      pi78Loser,
      pi910Odds,
      pi910Winner,
      pi8Odds,
      seed7Team,
      seed8Team,
      r1Pairs,
      sfPairs,
      cfPair,
      confChamp,
    };
  };

  const eastBracket = useMemo(
    () => computeConferenceBracket('E', report.east),
    [report, bracket]
  );
  const westBracket = useMemo(
    () => computeConferenceBracket('W', report.west),
    [report, bracket]
  );

  // NBA Finals (team with better overall record has home court)
  const finalsOrdered = useMemo(() => {
    const e = eastBracket.confChamp;
    const w = westBracket.confChamp;
    if (!e || !w) return { high: e, low: w };
    return e.winPct >= w.winPct ? { high: e, low: w } : { high: w, low: e };
  }, [eastBracket.confChamp, westBracket.confChamp]);

  const finalsChamp = resolvePairWinner(
    finalsOrdered.high,
    finalsOrdered.low,
    bracket.series.NBA_FINALS?.winner
  );

  // Full deterministic analytical auto-simulation
  const handleAutoSimulateAll = () => {
    const nextPlayIn: Record<string, string> = {};
    const nextSeries: Record<string, { winner: string; score: SeriesScore }> = {};

    const simConf = (confKey: 'E' | 'W', list: TeamStandingRow[]): TeamStandingRow | null => {
      const s = (n: number) => list[n - 1] || null;
      const s1 = s(1);
      const s2 = s(2);
      const s3 = s(3);
      const s4 = s(4);
      const s5 = s(5);
      const s6 = s(6);
      const s7 = s(7);
      const s8 = s(8);
      const s9 = s(9);
      const s10 = s(10);

      let seed7 = s7;
      let loser78 = s8;
      if (s7 && s8) {
        const o78 = computePlayInOdds(s7, s8, report.h2hMap);
        nextPlayIn[`${confKey}_PI78`] = o78.projectedWinnerAbbr;
        seed7 = report.byAbbr[o78.projectedWinnerAbbr] || s7;
        loser78 = seed7.abbr === s7.abbr ? s8 : s7;
      }

      let win910 = s9;
      if (s9 && s10) {
        const o910 = computePlayInOdds(s9, s10, report.h2hMap);
        nextPlayIn[`${confKey}_PI910`] = o910.projectedWinnerAbbr;
        win910 = report.byAbbr[o910.projectedWinnerAbbr] || s9;
      }

      let seed8 = loser78;
      if (loser78 && win910) {
        const o8 = computePlayInOdds(loser78, win910, report.h2hMap);
        nextPlayIn[`${confKey}_PI8`] = o8.projectedWinnerAbbr;
        seed8 = report.byAbbr[o8.projectedWinnerAbbr] || loser78;
      }

      const simSeries = (id: string, a: TeamStandingRow | null, b: TeamStandingRow | null) => {
        if (!a || !b) return null;
        const high = a.confRank <= b.confRank ? a : b;
        const low = high.abbr === a.abbr ? b : a;
        const odds = computeBestOf7SeriesOdds(high, low, report.h2hMap);
        nextSeries[id] = {
          winner: odds.projectedWinnerAbbr,
          score: odds.projectedSeriesScore,
        };
        return report.byAbbr[odds.projectedWinnerAbbr] || high;
      };

      const w1 = simSeries(`${confKey}_R1_1`, s1, seed8);
      const w2 = simSeries(`${confKey}_R1_2`, s4, s5);
      const w3 = simSeries(`${confKey}_R1_3`, s3, s6);
      const w4 = simSeries(`${confKey}_R1_4`, s2, seed7);
      const sf1 = simSeries(`${confKey}_SF_1`, w1, w2);
      const sf2 = simSeries(`${confKey}_SF_2`, w3, w4);
      return simSeries(`${confKey}_CF`, sf1, sf2);
    };

    const eChamp = simConf('E', report.east);
    const wChamp = simConf('W', report.west);
    if (eChamp && wChamp) {
      const high = eChamp.winPct >= wChamp.winPct ? eChamp : wChamp;
      const low = high.abbr === eChamp.abbr ? wChamp : eChamp;
      const fOdds = computeBestOf7SeriesOdds(high, low, report.h2hMap);
      nextSeries.NBA_FINALS = {
        winner: fOdds.projectedWinnerAbbr,
        score: fOdds.projectedSeriesScore,
      };
    }

    setBracket({ playIn: nextPlayIn, series: nextSeries });
  };

  const handleReset = () => {
    setBracket({ playIn: {}, series: {} });
  };

  const buildSocialConfig = (format: SocialExportFormat): SocialCardExportConfig => {
    const finalsPick = bracket.series.NBA_FINALS;
    const rows: SocialCardExportConfig['rows'] = [];

    const addSeriesRow = (
      tag: string,
      high: TeamStandingRow | null,
      low: TeamStandingRow | null,
      id: string
    ) => {
      if (!high || !low) return;
      const pick = bracket.series[id];
      const odds = computeBestOf7SeriesOdds(high, low, report.h2hMap);
      const winAbbr = pick?.winner || odds.projectedWinnerAbbr;
      const score = pick?.score || odds.projectedSeriesScore;
      rows.push({
        rank: tag,
        teamAbbr: winAbbr,
        label: `#${high.confRank} ${high.abbr} vs #${low.confRank} ${low.abbr}`,
        sublabel: `${odds.h2hLabel} · Prob. ${high.abbr} ${odds.highWinProb}% - ${odds.lowWinProb}% ${low.abbr}`,
        primaryValue: `${winAbbr} ${score}`,
        secondaryValue: pick ? 'Tu pronóstico' : 'Proyección',
        accent: pick ? 'amber' : 'sky',
      });
    };

    eastBracket.r1Pairs.forEach((p, idx) => addSeriesRow(`E${idx + 1}`, p.high, p.low, p.id));
    westBracket.r1Pairs.forEach((p, idx) => addSeriesRow(`O${idx + 1}`, p.high, p.low, p.id));

    return {
      format,
      filename: `radarnba-playoffs-cuadro-${format.replace(':', 'x')}.png`,
      kicker: `PLAY-IN Y SIMULADOR PLAYOFFS · ${report.seasonLabel}`,
      title: finalsChamp
        ? `Campeón NBA Simulado: ${finalsChamp.name}`
        : 'Cuadro de Playoffs NBA al Mejor de 7',
      subtitle: 'Probabilidades exactas 2-2-1-1-1 basadas en NetRtg, forma L10 y H2H del curso',
      highlightLeft: eastBracket.confChamp
        ? {
            label: 'Campeón Conferencia Este',
            value: eastBracket.confChamp.abbr,
            sub: `${eastBracket.confChamp.name} (${eastBracket.confChamp.wins}-${eastBracket.confChamp.losses})`,
            color: '#38BDF8',
          }
        : {
            label: 'Semilla #1 Este',
            value: report.east[0]?.abbr || '—',
            sub: report.east[0] ? `${report.east[0].wins}-${report.east[0].losses}` : '',
            color: '#38BDF8',
          },
      highlightRight: westBracket.confChamp
        ? {
            label: 'Campeón Conferencia Oeste',
            value: westBracket.confChamp.abbr,
            sub: `${westBracket.confChamp.name} (${westBracket.confChamp.wins}-${westBracket.confChamp.losses})`,
            color: '#FB923C',
          }
        : {
            label: 'Semilla #1 Oeste',
            value: report.west[0]?.abbr || '—',
            sub: report.west[0] ? `${report.west[0].wins}-${report.west[0].losses}` : '',
            color: '#FB923C',
          },
      rows,
      editorialVerdict: finalsChamp
        ? `${finalsChamp.name} levanta el título${finalsPick ? ` (${finalsPick.score} en las Finales)` : ''} en tu cuadro simulado de Playoffs ${report.seasonLabel}.`
        : `Simulación interactiva de Playoffs ${report.seasonLabel} con emparejamientos en vivo.`,
    };
  };

  const renderSeriesCard = (
    id: string,
    label: string,
    high: TeamStandingRow | null,
    low: TeamStandingRow | null,
    isFinals = false
  ) => {
    const pick = bracket.series[id];
    const odds = high && low ? computeBestOf7SeriesOdds(high, low, report.h2hMap) : null;
    const highBrand = high ? getTeamBrandColors(high.abbr, high.teamId) : null;
    const lowBrand = low ? getTeamBrandColors(low.abbr, low.teamId) : null;

    return (
      <div
        key={id}
        className={`rounded-xl border p-3 space-y-2.5 ${
          isFinals
            ? 'bg-gradient-to-br from-[#19233A] via-[#131C2E] to-[#1D1B28] border-amber-500/45'
            : 'bg-[#131C2E] border-[#1E293B]'
        }`}
      >
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className={isFinals ? 'font-bold text-amber-300' : 'font-semibold text-slate-400'}>
            {label}
          </span>
          {odds && (
            <span className="font-mono tabular-nums text-[10px] text-slate-400">
              {odds.h2hLabel}
            </span>
          )}
        </div>

        <div className="space-y-1.5">
          {[high, low].map((team, slotIdx) => {
            if (!team) {
              return (
                <div
                  key={slotIdx}
                  className="min-h-[40px] px-2.5 py-2 rounded-lg bg-[#080E1B]/70 border border-dashed border-[#1E293B] text-[11px] text-slate-500 flex items-center"
                >
                  Pendiente de ronda anterior
                </div>
              );
            }
            const isSelected = pick?.winner === team.abbr;
            const winProb =
              odds && slotIdx === 0
                ? odds.highWinProb
                : odds && slotIdx === 1
                ? odds.lowWinProb
                : null;

            return (
              <button
                key={team.abbr}
                type="button"
                disabled={!high || !low}
                onClick={() =>
                  setSeriesWinner(
                    id,
                    team.abbr,
                    pick?.winner === team.abbr
                      ? pick.score
                      : odds?.projectedSeriesScore || '4-2'
                  )
                }
                {...getTeamHoverProps(team.teamId)}
                className={`w-full min-h-[42px] px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors ${
                  isSelected
                    ? 'bg-orange-500/18 border-orange-400 text-slate-100'
                    : 'bg-[#080E1B] border-[#1E293B] hover:border-slate-600 text-slate-300'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono tabular-nums text-[10px] font-bold text-slate-400 w-4">
                    #{team.confRank}
                  </span>
                  <TeamLogo abbr={team.abbr} size="xs" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-100 truncate">
                      {team.abbr}
                      <span className="ml-1.5 font-mono font-normal text-[10px] text-slate-400">
                        {team.wins}-{team.losses}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {winProb !== null && (
                    <span className="font-mono tabular-nums text-[11px] text-slate-400">
                      {winProb}%
                    </span>
                  )}
                  {isSelected && (
                    <span className="w-4 h-4 rounded-full bg-orange-500 text-slate-950 inline-flex items-center justify-center">
                      <Check className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Stacked Win Probability Bar */}
        {odds && high && low && highBrand && lowBrand && (
          <div className="space-y-1.5">
            <svg
              viewBox="0 0 100 5"
              preserveAspectRatio="none"
              className="w-full h-2 rounded-full overflow-hidden bg-[#080E1B] border border-[#1E293B] block"
              role="img"
              aria-label={`Probabilidad serie: ${high.abbr} ${odds.highWinProb}% vs ${low.abbr} ${odds.lowWinProb}%`}
            >
              <rect
                x="0"
                y="0"
                width={Math.max(2, odds.highWinProb - 0.5)}
                height="5"
                fill={highBrand.primary}
                fillOpacity={odds.highWinProb >= 50 ? 0.95 : 0.45}
              />
              <rect
                x={Math.min(98, odds.highWinProb + 0.5)}
                y="0"
                width={Math.max(2, odds.lowWinProb - 0.5)}
                height="5"
                fill={lowBrand.primary}
                fillOpacity={odds.lowWinProb > 50 ? 0.95 : 0.45}
              />
              <line x1="50" y1="0" x2="50" y2="5" stroke="#E2E8F0" strokeOpacity="0.45" strokeWidth="0.6" />
            </svg>

            {/* Series Score Selector when a winner is picked */}
            {pick && (
              <div className="flex items-center justify-between gap-1 pt-0.5">
                <span className="text-[10px] text-slate-400">Resultado:</span>
                <div className="inline-flex items-center gap-1">
                  {(['4-0', '4-1', '4-2', '4-3'] as const).map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => setSeriesWinner(id, pick.winner, sc)}
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold transition-colors ${
                        pick.score === sc
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-[#080E1B] text-slate-400 hover:text-white border border-[#1E293B]'
                      }`}
                    >
                      {sc}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderPlayInSection = (
    title: string,
    accentClass: string,
    confKey: 'E' | 'W',
    b: ReturnType<typeof computeConferenceBracket>
  ) => {
    const games = [
      {
        key: `${confKey}_PI78`,
        title: 'Partido por el #7 (7º vs 8º)',
        home: b.s7,
        away: b.s8,
        odds: b.pi78Odds,
        selected: b.pi78Winner?.abbr,
      },
      {
        key: `${confKey}_PI910`,
        title: 'Eliminatoria 9º vs 10º',
        home: b.s9,
        away: b.s10,
        odds: b.pi910Odds,
        selected: b.pi910Winner?.abbr,
      },
      {
        key: `${confKey}_PI8`,
        title: 'Decisivo por el #8',
        home: b.pi78Loser,
        away: b.pi910Winner,
        odds: b.pi8Odds,
        selected: b.seed8Team?.abbr,
      },
    ];

    return (
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
          <h4 className={`font-display text-sm font-bold ${accentClass}`}>{title}</h4>
          <span className="font-mono text-[11px] text-slate-400">
            Entran: <strong className="text-slate-100">#7 {b.seed7Team?.abbr || '—'}</strong> ·{' '}
            <strong className="text-slate-100">#8 {b.seed8Team?.abbr || '—'}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {games.map((g) => (
            <div
              key={g.key}
              className="p-2.5 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-2"
            >
              <div className="text-[11px] font-semibold text-slate-400">{g.title}</div>
              <div className="space-y-1.5">
                {[
                  { team: g.home, prob: g.odds?.homeWinProb },
                  { team: g.away, prob: g.odds?.awayWinProb },
                ].map(({ team, prob }, idx) => {
                  if (!team) return null;
                  const active = g.selected === team.abbr;
                  return (
                    <button
                      key={`${g.key}-${team.abbr}-${idx}`}
                      type="button"
                      onClick={() => setPlayInWinner(g.key, team.abbr)}
                      className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-xs transition-colors ${
                        active
                          ? 'bg-amber-500/18 border-amber-400 text-slate-100 font-semibold'
                          : 'bg-[#080E1B] border-[#1E293B] hover:border-slate-600 text-slate-300'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <span className="font-mono text-[10px] text-slate-500">
                          #{team.confRank}
                        </span>
                        <TeamLogo abbr={team.abbr} size="xs" />
                        <span className="font-bold">{team.abbr}</span>
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-400">
                        {prob !== undefined ? `${prob}%` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Active Trade Machine -> Playoffs Comparative Banner */}
      {tradeScenario && (
        <TradePlayoffsImpactBanner
          scenario={tradeScenario}
          viewMode={scenarioViewMode}
          onChangeViewMode={setScenarioViewMode}
          onReturnToTradeMachine={onReturnToTradeMachine}
          onClearScenario={onClearTradeScenario}
          onInspectTeam={onInspectTeam}
        />
      )}

      {/* Control Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="font-display text-base sm:text-lg font-bold text-slate-100">
            Torneo Play-In y Simulador de Playoffs al Mejor de 7
          </h3>
          <p className="text-xs text-slate-400">
            Pulsa sobre cualquier equipo para avanzarlo en el cuadro (y ajusta el resultado 4-0 a 4-3) o simula todo automáticamente con el modelo analítico.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAutoSimulateAll}
            className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Simular cuadro analítico</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] text-slate-300 hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reiniciar</span>
          </button>
          <SocialExportToolbar onBuildConfig={buildSocialConfig} />
        </div>
      </div>

      {/* Champion Banner (when NBA Finals is decided) */}
      {finalsChamp && (
        <div className="bg-gradient-to-r from-[#1A2236] via-[#211E24] to-[#1A2236] border border-amber-400/50 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shrink-0">
              <Trophy className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                Campeón NBA en tu Simulación {report.seasonLabel}
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <TeamLogo abbr={finalsChamp.abbr} size="sm" />
                <button
                  type="button"
                  onClick={() => onInspectTeam(finalsChamp.teamId)}
                  className="font-display text-lg sm:text-xl font-bold text-slate-100 hover:text-amber-300 transition-colors"
                >
                  {finalsChamp.name}
                </button>
                {bracket.series.NBA_FINALS && (
                  <span className="font-mono tabular-nums text-sm font-bold text-amber-300">
                    ({bracket.series.NBA_FINALS.score})
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="font-mono tabular-nums text-xs text-slate-300">
            Temp. regular: {finalsChamp.wins}-{finalsChamp.losses} · NetRtg{' '}
            {finalsChamp.netRtg > 0 ? '+' : ''}
            {finalsChamp.netRtg.toFixed(1)}
          </div>
        </div>
      )}

      {/* Play-In Tournaments */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {renderPlayInSection('Play-In Conferencia Este (7º–10º)', 'text-sky-300', 'E', eastBracket)}
        {renderPlayInSection('Play-In Conferencia Oeste (7º–10º)', 'text-orange-300', 'W', westBracket)}
      </div>

      {/* Main Playoffs Bracket — East & West + NBA Finals */}
      <div className="space-y-6">
        {/* Eastern Conference Bracket */}
        <section className="space-y-3">
          <h4 className="font-display text-sm font-bold text-sky-300">
            Cuadro Conferencia Este (al mejor de 7)
          </h4>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
            <div className="space-y-3">
              <div className="text-[11px] font-semibold text-slate-400">Primera Ronda</div>
              {eastBracket.r1Pairs.map((m) => renderSeriesCard(m.id, m.label, m.high, m.low))}
            </div>
            <div className="space-y-3">
              <div className="text-[11px] font-semibold text-slate-400">Semifinales del Este</div>
              {eastBracket.sfPairs.map((m) => renderSeriesCard(m.id, m.label, m.high, m.low))}
            </div>
            <div className="space-y-3">
              <div className="text-[11px] font-semibold text-slate-400">Final del Este</div>
              {renderSeriesCard(
                eastBracket.cfPair.id,
                eastBracket.cfPair.label,
                eastBracket.cfPair.high,
                eastBracket.cfPair.low
              )}
            </div>
          </div>
        </section>

        {/* NBA Finals Spotlight */}
        <section className="max-w-xl mx-auto space-y-2">
          <div className="text-center text-xs font-bold text-amber-300">
            Finales de la NBA · Campeón Este vs Campeón Oeste
          </div>
          {renderSeriesCard(
            'NBA_FINALS',
            'Finales NBA (Mejor de 7)',
            finalsOrdered.high,
            finalsOrdered.low,
            true
          )}
        </section>

        {/* Western Conference Bracket */}
        <section className="space-y-3">
          <h4 className="font-display text-sm font-bold text-orange-300">
            Cuadro Conferencia Oeste (al mejor de 7)
          </h4>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
            <div className="space-y-3">
              <div className="text-[11px] font-semibold text-slate-400">Primera Ronda</div>
              {westBracket.r1Pairs.map((m) => renderSeriesCard(m.id, m.label, m.high, m.low))}
            </div>
            <div className="space-y-3">
              <div className="text-[11px] font-semibold text-slate-400">Semifinales del Oeste</div>
              {westBracket.sfPairs.map((m) => renderSeriesCard(m.id, m.label, m.high, m.low))}
            </div>
            <div className="space-y-3">
              <div className="text-[11px] font-semibold text-slate-400">Final del Oeste</div>
              {renderSeriesCard(
                westBracket.cfPair.id,
                westBracket.cfPair.label,
                westBracket.cfPair.high,
                westBracket.cfPair.low
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
