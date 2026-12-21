import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Check,
  Copy,
  ExternalLink,
  RotateCcw,
  Trophy,
  X,
} from 'lucide-react';
import type {
  DraftHistoryPayload,
  LeagueContractsPayload,
  PlayerSummary,
} from '../../types/nba';
import { playGameSound } from '../../utils/gamesAudioFx';
import type { GamesConfig } from '../../utils/gamesConfig';
import {
  buildContractDraftShareText,
  generateContractDraftQuiz,
} from '../../utils/gamesExpansionEngine';
import {
  areConsecutiveIsoDates,
  type ContractDraftDailyRecord,
  type GamesStorageState,
} from '../../utils/gamesStorage';
import { PlayerAvatar, TeamLogo } from '../NbaVisuals';

interface ContractDraftQuizGameProps {
  players: PlayerSummary[];
  contractsData: LeagueContractsPayload | null;
  draftData: DraftHistoryPayload | null;
  gamesConfig: GamesConfig;
  todayIso: string;
  storageState: GamesStorageState;
  onUpdateStorage: (updater: (prev: GamesStorageState) => GamesStorageState) => void;
  onInspectPlayer: (playerId: string) => void;
}

export function ContractDraftQuizGame({
  players,
  contractsData,
  draftData,
  gamesConfig,
  todayIso,
  storageState,
  onUpdateStorage,
  onInspectPlayer,
}: ContractDraftQuizGameProps) {
  const [mode, setMode] = useState<'daily' | 'practice'>('daily');
  const [practiceNonce, setPracticeNonce] = useState(1);
  const [practiceAnswers, setPracticeAnswers] = useState<
    Array<{ questionId: string; selectedIdx: number; correct: boolean }>
  >([]);
  const [copiedShare, setCopiedShare] = useState(false);

  const seedKey =
    mode === 'daily'
      ? `daily:${todayIso}:${contractsData ? 'c1' : 'c0'}:${draftData ? 'd1' : 'd0'}`
      : `practice:${todayIso}:${practiceNonce}`;

  const questions = useMemo(
    () =>
      generateContractDraftQuiz({
        players,
        contractsData,
        draftData,
        seedKey,
        count: 5,
      }),
    [players, contractsData, draftData, seedKey]
  );

  const dailyRecord = storageState.contractDraftDailyByDate[todayIso];
  const isSameDailySeed = Boolean(dailyRecord && dailyRecord.seedKey === seedKey);

  const answers =
    mode === 'daily' ? (isSameDailySeed ? dailyRecord.answers : []) : practiceAnswers;
  const activeIndex = Math.min(answers.length, Math.max(0, questions.length - 1));
  const [revealedIdx, setRevealedIdx] = useState<number | null>(null);

  const currentQuestion = questions[revealedIdx ?? activeIndex] || null;
  const isFinished = questions.length > 0 && answers.length >= questions.length && revealedIdx === null;
  const score = answers.filter((a) => a.correct).length;

  const commitAnswer = (selectedIdx: number) => {
    if (!currentQuestion || revealedIdx !== null || answers.length >= questions.length) return;
    const correct = selectedIdx === currentQuestion.correctIdx;
    playGameSound(correct ? 'hit' : 'miss', storageState.soundEnabled);

    const nextAnswers = [
      ...answers,
      { questionId: currentQuestion.id, selectedIdx, correct },
    ];
    const currentQIndex = answers.length;
    setRevealedIdx(currentQIndex);

    if (mode === 'practice') {
      setPracticeAnswers(nextAnswers);
      return;
    }

    const finishedNow = nextAnswers.length >= questions.length;
    const nextScore = nextAnswers.filter((a) => a.correct).length;

    onUpdateStorage((prev) => {
      const prevRec = prev.contractDraftDailyByDate[todayIso];
      const wasAlreadyFinished =
        prevRec && prevRec.seedKey === seedKey && prevRec.status === 'finished';

      const nextRec: ContractDraftDailyRecord = {
        dateIso: todayIso,
        seedKey,
        answers: nextAnswers,
        status: finishedNow ? 'finished' : 'in_progress',
        score: nextScore,
        total: questions.length,
        updatedAt: Date.now(),
      };

      let nextStats = { ...prev.contractDraftStats };
      if (finishedNow && !wasAlreadyFinished) {
        const passed = nextScore >= 3;
        const consecutive = areConsecutiveIsoDates(nextStats.lastCompletedDate, todayIso);
        const nextStreak = passed ? (consecutive ? nextStats.currentStreak + 1 : 1) : 0;
        nextStats = {
          played: nextStats.played + 1,
          totalCorrect: nextStats.totalCorrect + nextScore,
          totalQuestions: nextStats.totalQuestions + questions.length,
          perfectRuns: nextStats.perfectRuns + (nextScore === questions.length ? 1 : 0),
          currentStreak: nextStreak,
          maxStreak: Math.max(nextStats.maxStreak, nextStreak),
          lastCompletedDate: todayIso,
        };
      }

      return {
        ...prev,
        contractDraftDailyByDate: {
          ...prev.contractDraftDailyByDate,
          [todayIso]: nextRec,
        },
        contractDraftStats: nextStats,
      };
    });
  };

  const handleNextQuestion = () => {
    setRevealedIdx(null);
    if (answers.length >= questions.length && score >= 4) {
      playGameSound('victory', storageState.soundEnabled);
    }
  };

  const handleNewPractice = () => {
    setPracticeNonce((n) => n + 1);
    setPracticeAnswers([]);
    setRevealedIdx(null);
    playGameSound('tap', storageState.soundEnabled);
  };

  const handleCopyShare = async () => {
    const text = buildContractDraftShareText({
      dateIso: mode === 'daily' ? todayIso : null,
      isPractice: mode === 'practice',
      results: answers.map((a) => a.correct),
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (questions.length === 0) {
    return (
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-6 text-sm text-slate-400">
        Cargando snapshots oficiales de salarios 2026-27 y Draft NBA...
      </div>
    );
  }

  const revealedAnswer =
    revealedIdx !== null ? answers[revealedIdx] : null;

  return (
    <div className="space-y-5">
      {/* Header Control Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-100 tracking-tight">
              Adivina el Contrato / Draft
            </h2>
            <span className="text-xs font-mono text-amber-300">
              · {mode === 'daily' ? `Reto Diario (${todayIso})` : 'Modo Práctica'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            5 preguntas rápidas con los salarios oficiales 2026-27 y el archivo histórico del Draft NBA.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-0.5 rounded-lg bg-[#080E1B] border border-[#1E293B]">
            <button
              type="button"
              onClick={() => {
                setMode('daily');
                setRevealedIdx(null);
              }}
              className={`min-h-[36px] px-3 text-xs font-semibold rounded-md transition-colors ${
                mode === 'daily'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Reto Diario
            </button>
            {gamesConfig.practiceModeEnabled && (
              <button
                type="button"
                onClick={() => {
                  setMode('practice');
                  setRevealedIdx(null);
                }}
                className={`min-h-[36px] px-3 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'practice'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Práctica
              </button>
            )}
          </div>
          {mode === 'practice' && (
            <button
              type="button"
              onClick={handleNewPractice}
              className="min-h-[36px] px-3 text-xs font-semibold rounded-lg bg-[#182338] hover:bg-[#1E293B] border border-[#283548] text-slate-100 inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5 text-orange-400" />
              <span>Nuevas 5</span>
            </button>
          )}
        </div>
      </div>

      {/* Progress Strip */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {questions.map((q, idx) => {
            const ans = answers[idx];
            return (
              <div
                key={q.id}
                className={`w-9 h-9 rounded-lg border flex items-center justify-center font-mono tabular-nums text-xs font-bold transition-colors ${
                  ans
                    ? ans.correct
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                      : 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                    : idx === activeIndex && !isFinished
                    ? 'bg-orange-500/20 border-orange-400/60 text-orange-300'
                    : 'bg-[#080E1B] border-[#1E293B] text-slate-500'
                }`}
              >
                {ans ? (ans.correct ? '✓' : '✕') : idx + 1}
              </div>
            );
          })}
        </div>
        <div className="font-mono tabular-nums text-xs text-slate-300">
          Puntuación: <span className="font-bold text-emerald-400">{score}/{questions.length}</span>
        </div>
      </div>

      {/* Active Question or Finished Summary */}
      {!isFinished && currentQuestion ? (
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-mono uppercase tracking-wider text-amber-300 font-semibold inline-flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5" />
              <span>
                Pregunta {(revealedIdx ?? activeIndex) + 1} de {questions.length} ·{' '}
                {currentQuestion.kind === 'draft_origin'
                  ? 'Draft NBA'
                  : currentQuestion.kind === 'higher_salary'
                  ? 'Duelo Salarial 26-27'
                  : 'Salario 2026-27'}
              </span>
            </span>
          </div>

          <h3 className="font-display text-lg sm:text-xl font-bold text-slate-100 leading-snug">
            {currentQuestion.prompt}
          </h3>

          {/* Player Showcase */}
          <div
            className={`grid gap-3 ${
              currentQuestion.playerB ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {[currentQuestion.playerA, currentQuestion.playerB]
              .filter((p): p is NonNullable<typeof p> => Boolean(p))
              .map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#080E1B] border border-[#1E293B]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <PlayerAvatar
                      playerId={p.id}
                      name={p.name}
                      headshotUrl={p.player.headshotUrl}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="text-sm sm:text-base font-bold text-slate-100 truncate">
                        {p.name}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-0.5">
                        <TeamLogo abbr={p.teamAbbr} size="xs" />
                        <span>{p.teamAbbr}</span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          {p.ppg.toFixed(1)} PTS · {p.rpg.toFixed(1)} REB · {p.apg.toFixed(1)} AST
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
          </div>

          {/* Options Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {currentQuestion.options.map((opt, idx) => {
              const isRevealed = revealedAnswer !== null;
              const isSelected = revealedAnswer?.selectedIdx === idx;
              const isCorrectOpt = idx === currentQuestion.correctIdx;

              let btnClass =
                'bg-[#0B1120] border-[#1E293B] hover:border-orange-500/60 hover:bg-[#101A2E] text-slate-100';
              if (isRevealed) {
                if (isCorrectOpt) {
                  btnClass = 'bg-emerald-500/18 border-emerald-400/60 text-emerald-100';
                } else if (isSelected && !isCorrectOpt) {
                  btnClass = 'bg-rose-500/18 border-rose-400/60 text-rose-100';
                } else {
                  btnClass = 'bg-[#080E1B]/70 border-[#1E293B] text-slate-500';
                }
              }

              return (
                <button
                  key={`${currentQuestion.id}-opt-${idx}`}
                  type="button"
                  disabled={isRevealed}
                  onClick={() => commitAnswer(idx)}
                  className={`min-h-[54px] px-4 py-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${btnClass}`}
                >
                  <div className="min-w-0">
                    <div className="font-mono tabular-nums text-sm sm:text-base font-bold truncate">
                      {opt.label}
                    </div>
                    {opt.sublabel && (
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">
                        {opt.sublabel}
                      </div>
                    )}
                  </div>
                  {isRevealed && isCorrectOpt && (
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  {isRevealed && isSelected && !isCorrectOpt && (
                    <X className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Reveal Feedback & Continue */}
          {revealedAnswer && (
            <div className="pt-3 border-t border-[#1E293B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-200 leading-relaxed">
                <span
                  className={`font-bold mr-1.5 ${
                    revealedAnswer.correct ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {revealedAnswer.correct ? '¡Acierto!' : 'Fallo:'}
                </span>
                {currentQuestion.revealDetail}
              </div>
              <button
                type="button"
                onClick={handleNextQuestion}
                className="min-h-[38px] px-4 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <span>
                  {answers.length >= questions.length ? 'Ver resultado final' : 'Siguiente pregunta'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      ) : (
        /* Summary Panel */
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#1E293B]">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center">
                <Trophy className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-slate-100">
                  {score === questions.length
                    ? '¡Pleno de Despacho NBA (5/5)!'
                    : `Completaste ${score}/${questions.length} preguntas`}
                </h3>
                <p className="text-xs text-slate-400">
                  {mode === 'daily'
                    ? 'Reto diario guardado en tu historial local.'
                    : 'Modo práctica — juega otra ronda cuando quieras.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyShare()}
                className="min-h-[38px] px-3.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {copiedShare ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedShare ? 'Copiado' : 'Compartir (Wordle)'}</span>
              </button>
              {gamesConfig.practiceModeEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('practice');
                    handleNewPractice();
                  }}
                  className="min-h-[38px] px-3 rounded-lg bg-[#182338] hover:bg-[#1E293B] border border-[#283548] text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                  <span>Otra ronda</span>
                </button>
              )}
            </div>
          </div>

          {/* Review all 5 answers */}
          <div className="space-y-2">
            {questions.map((q, idx) => {
              const ans = answers[idx];
              return (
                <div
                  key={q.id}
                  className="px-3.5 py-2.5 rounded-lg bg-[#080E1B] border border-[#1E293B] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-200 flex items-center gap-2">
                      <span className={ans?.correct ? 'text-emerald-400' : 'text-rose-400'}>
                        {ans?.correct ? '🟩' : '🟥'}
                      </span>
                      <span className="truncate">{q.revealDetail}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onInspectPlayer(q.playerA.id)}
                    className="p-1.5 rounded-md text-slate-400 hover:text-sky-300 hover:bg-[#131C2E] shrink-0"
                    title={`Abrir ficha de ${q.playerA.name}`}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
