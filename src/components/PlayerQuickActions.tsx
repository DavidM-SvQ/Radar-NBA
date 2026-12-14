import { memo } from 'react';
import { ArrowLeftRight, Swords } from 'lucide-react';

export interface PlayerQuickTradePayload {
  teamAbbr: string;
  playerId: string;
  playerName: string;
  contractRecordId?: string | null;
}

interface PlayerQuickActionsProps {
  playerId: string;
  playerName: string;
  teamAbbr: string;
  onOpenInDuel?: (playerId: string) => void;
  onOpenTradeMachine?: (payload: PlayerQuickTradePayload) => void;
  variant?: 'table' | 'compact' | 'mobile';
  className?: string;
}

/**
 * Compact cross-view launchers for sending a player straight to the 1v1 Duel
 * comparator or the CBA Trade Machine with player + franchise preselected.
 */
export const PlayerQuickActions = memo(function PlayerQuickActions({
  playerId,
  playerName,
  teamAbbr,
  onOpenInDuel,
  onOpenTradeMachine,
  variant = 'table',
  className = '',
}: PlayerQuickActionsProps) {
  if (!onOpenInDuel && !onOpenTradeMachine) return null;

  if (variant === 'table') {
    return (
      <span
        className={`hidden sm:inline-flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-within:opacity-100 transition-opacity ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        {onOpenInDuel && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenInDuel(playerId);
            }}
            title={`Enviar a ${playerName} al Duelo 1v1`}
            aria-label={`Enviar a ${playerName} al Duelo 1v1`}
            className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-transparent hover:border-orange-500/45 bg-transparent hover:bg-orange-500/15 text-slate-500 dark:text-slate-400 hover:text-orange-700 dark:hover:text-orange-300 transition-colors"
          >
            <Swords className="w-3.5 h-3.5" />
          </button>
        )}
        {onOpenTradeMachine && teamAbbr && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenTradeMachine({
                teamAbbr,
                playerId,
                playerName,
              });
            }}
            title={`Abrir a ${playerName} (${teamAbbr}) en la Trade Machine`}
            aria-label={`Abrir a ${playerName} en la Trade Machine`}
            className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-transparent hover:border-sky-500/45 bg-transparent hover:bg-sky-500/15 text-slate-500 dark:text-slate-400 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
          </button>
        )}
      </span>
    );
  }

  if (variant === 'mobile') {
    return (
      <div
        className={`flex items-center gap-1.5 pt-1 ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        {onOpenInDuel && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenInDuel(playerId);
            }}
            aria-label={`Abrir a ${playerName} en Duelo 1v1`}
            className="flex-1 min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#EEF3F9] dark:bg-[#0B1120] active:bg-orange-500/15 border border-[#CBD8E8] dark:border-[#1E293B] text-orange-700 dark:text-orange-300 transition-colors whitespace-nowrap touch-manipulation"
          >
            <Swords className="w-3.5 h-3.5 shrink-0" />
            <span>Duelo 1v1</span>
          </button>
        )}
        {onOpenTradeMachine && teamAbbr && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenTradeMachine({
                teamAbbr,
                playerId,
                playerName,
              });
            }}
            aria-label={`Abrir a ${playerName} en la Trade Machine`}
            className="flex-1 min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#EEF3F9] dark:bg-[#0B1120] active:bg-sky-500/15 border border-[#CBD8E8] dark:border-[#1E293B] text-sky-700 dark:text-sky-300 transition-colors whitespace-nowrap touch-manipulation"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
            <span>Trade Machine</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center gap-1.5 ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {onOpenInDuel && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenInDuel(playerId);
          }}
          title={`Abrir a ${playerName} en Duelo Directo 1v1`}
          aria-label={`Abrir a ${playerName} en Duelo Directo 1v1`}
          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md bg-[#EEF3F9] dark:bg-[#0B1120] hover:bg-orange-500/15 border border-[#CBD5E1] dark:border-[#1E293B] hover:border-orange-500/50 text-orange-700 dark:text-orange-300 transition-colors whitespace-nowrap shrink-0"
        >
          <Swords className="w-3 h-3 shrink-0" />
          <span>Duelo 1v1</span>
        </button>
      )}
      {onOpenTradeMachine && teamAbbr && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenTradeMachine({
              teamAbbr,
              playerId,
              playerName,
            });
          }}
          title={`Enviar a ${playerName} (${teamAbbr}) a la Trade Machine`}
          aria-label={`Enviar a ${playerName} a la Trade Machine`}
          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md bg-[#EEF3F9] dark:bg-[#0B1120] hover:bg-sky-500/15 border border-[#CBD5E1] dark:border-[#1E293B] hover:border-sky-500/50 text-sky-700 dark:text-sky-300 transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeftRight className="w-3 h-3 shrink-0" />
          <span>Trade Machine</span>
        </button>
      )}
    </div>
  );
});
