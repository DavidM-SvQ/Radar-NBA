import { useMemo, useState } from 'react';
import { Award, Check, Copy, Lock } from 'lucide-react';
import {
  buildDailyHubWordleShareText,
  evaluateLocalGameBadges,
  type GamesStorageState,
} from '../../utils/gamesStorage';

interface LocalBadgesShelfProps {
  storageState: GamesStorageState;
  todayIso: string;
}

const TIER_STYLES = {
  gold: 'border-amber-400/45 bg-amber-500/10 text-amber-200',
  emerald: 'border-emerald-400/45 bg-emerald-500/10 text-emerald-200',
  silver: 'border-sky-400/40 bg-sky-500/10 text-sky-200',
  bronze: 'border-orange-400/40 bg-orange-500/10 text-orange-200',
} as const;

export function LocalBadgesShelf({ storageState, todayIso }: LocalBadgesShelfProps) {
  const [copiedSummary, setCopiedSummary] = useState(false);
  const badges = useMemo(() => evaluateLocalGameBadges(storageState), [storageState]);
  const unlockedCount = badges.filter((b) => b.unlocked).length;

  const handleCopyDailySummary = async () => {
    const text = buildDailyHubWordleShareText(storageState, todayIso);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#1E293B]">
        <div>
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-400" />
            <span>Vitrina Local de Insignias y Logros</span>
            <span className="font-mono tabular-nums text-xs text-amber-300">
              ({unlockedCount}/{badges.length})
            </span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Progreso guardado localmente en este navegador sin necesidad de cuenta.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleCopyDailySummary()}
          className="min-h-[36px] px-3.5 rounded-lg bg-[#0B1120] hover:bg-[#182338] border border-[#283548] text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          {copiedSummary ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <Copy className="w-3.5 h-3.5 text-orange-400" />
          )}
          <span>{copiedSummary ? 'Resumen copiado' : 'Compartir resumen diario (Wordle)'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {badges.map((badge) => (
          <div
            key={badge.id}
            title={badge.description}
            className={`p-3 rounded-xl border transition-colors flex flex-col justify-between gap-2 ${
              badge.unlocked
                ? TIER_STYLES[badge.tier]
                : 'bg-[#080E1B]/75 border-[#1E293B] text-slate-500'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <span
                className={`text-lg leading-none ${badge.unlocked ? '' : 'grayscale opacity-45'}`}
                aria-hidden="true"
              >
                {badge.icon}
              </span>
              {badge.unlocked ? (
                <span className="font-mono text-[10px] font-bold text-emerald-300">✓ Logrado</span>
              ) : (
                <Lock className="w-3 h-3 text-slate-600 shrink-0" />
              )}
            </div>
            <div>
              <div
                className={`text-xs font-bold leading-tight ${
                  badge.unlocked ? 'text-slate-100' : 'text-slate-400'
                }`}
              >
                {badge.title}
              </div>
              <p className="text-[10px] text-slate-400 mt-0.5 leading-snug line-clamp-2">
                {badge.description}
              </p>
            </div>
            <div className="font-mono tabular-nums text-[10px] text-slate-400 pt-1 border-t border-white/5">
              {badge.progressText}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
