import { useMemo, useRef, useState, type ChangeEvent, type Dispatch, type SetStateAction } from 'react';
import {
  ClipboardPaste,
  Cloud,
  Download,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  FantasyManualLeagueState,
  FantasyRosterContract,
  FantasyStorageMode,
  PlayerSummary,
  TeamSummary,
} from '../../types/nba';
import { normalizeSearchText } from '../../utils/analytics';
import {
  OFFICIAL_LEAGUE_RULES,
  formatFptsExact,
  parseCopiedEspnTextToPlayers,
} from '../../utils/fantasyScoring';
import { TeamLogo } from '../NbaVisuals';
import { FantasyBulkMovesSubTab } from './FantasyBulkMovesSubTab';
import { FantasyExcludedGamesContent } from './FantasyExcludedGamesModal';
import {
  matchesFantasySearchQuery,
  normalizeRosterSlots,
  parseStoredFantasyState,
  stripPlayerFromAllRivals,
  type BulkOperation,
  type EnrichedFantasyItem,
  type ManagerModalTab,
  type MyRosterEnrichedItem,
} from './fantasyAssistantHelpers';

interface FantasyLeagueManagerModalProps {
  managerTab: ManagerModalTab;
  setManagerTab: (tab: ManagerModalTab) => void;
  onClose: () => void;
  leagueState: FantasyManualLeagueState;
  commitLeagueState: (
    updater: (prev: FantasyManualLeagueState) => FantasyManualLeagueState
  ) => void;
  effectivePlayers: PlayerSummary[];
  playersById: Map<string, PlayerSummary>;
  enrichedCatalog: EnrichedFantasyItem[];
  enrichedById: Map<string, EnrichedFantasyItem>;
  myRosterEnriched: MyRosterEnrichedItem[];
  rivalSlotKeys: string[];
  activeRivalTeamsCount: number;
  totalRivalPlayersCount: number;
  rivalOwnerByPlayerId: Map<string, { teamKey: string; teamName: string }>;
  getRivalDisplayName: (teamKey: string) => string;
  selectedRivalTeamId: string;
  setSelectedRivalTeamId: (teamKey: string) => void;
  setExtraRivalSlotsCount: Dispatch<SetStateAction<number>>;
  bulkQueue: BulkOperation[];
  setBulkQueue: Dispatch<SetStateAction<BulkOperation[]>>;
  bulkUndoSnapshot: FantasyManualLeagueState | null;
  setBulkUndoSnapshot: Dispatch<SetStateAction<FantasyManualLeagueState | null>>;
  storageMode: FantasyStorageMode | null;
  diskSaveStatus: 'saved' | 'saving' | 'error';
  cloudSyncFeedback: string | null;
  setCloudSyncFeedback: (msg: string | null) => void;
  onForcePushToCloud: () => Promise<void>;
  onPullLatestFromServer: (showFeedback?: boolean) => Promise<void>;
  onTogglePlayerSlot: (playerId: string) => void;
  onAddPlayerToMyRoster: (playerId: string) => void;
  onRemovePlayerFromMyRoster: (playerId: string) => void;
  onAssignPlayerToRival: (playerId: string, targetRivalKey: string) => void;
  onRemovePlayerFromRival: (playerId: string, rivalKey: string) => void;
  onInspectPlayerLogs: (playerId: string) => void;
  onActionBanner: (msg: string) => void;
  teams: TeamSummary[];
  activeSeasonLabel: string;
  onToggleExcludeGame: (
    game: {
      eventId: string;
      date: string;
      awayAbbr?: string;
      homeAbbr?: string;
    },
    exclude: boolean,
    reason?: string
  ) => void;
}

export function FantasyLeagueManagerModal({
  managerTab,
  setManagerTab,
  onClose,
  leagueState,
  commitLeagueState,
  effectivePlayers,
  playersById,
  enrichedCatalog,
  enrichedById,
  myRosterEnriched,
  rivalSlotKeys,
  activeRivalTeamsCount,
  totalRivalPlayersCount,
  rivalOwnerByPlayerId,
  getRivalDisplayName,
  selectedRivalTeamId,
  setSelectedRivalTeamId,
  setExtraRivalSlotsCount,
  bulkQueue,
  setBulkQueue,
  bulkUndoSnapshot,
  setBulkUndoSnapshot,
  storageMode,
  diskSaveStatus,
  cloudSyncFeedback,
  setCloudSyncFeedback,
  onForcePushToCloud,
  onPullLatestFromServer,
  onTogglePlayerSlot,
  onAddPlayerToMyRoster,
  onRemovePlayerFromMyRoster,
  onAssignPlayerToRival,
  onRemovePlayerFromRival,
  onInspectPlayerLogs,
  onActionBanner,
  teams,
  activeSeasonLabel,
  onToggleExcludeGame,
}: FantasyLeagueManagerModalProps) {
  const excludedGamesCount = Object.keys(leagueState.excludedGames || {}).length;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rosterSearchQuery, setRosterSearchQuery] = useState<string>('');
  const [myTeamPasteOpen, setMyTeamPasteOpen] = useState<boolean>(false);
  const [myTeamPasteBuffer, setMyTeamPasteBuffer] = useState<string>('');
  const [myTeamPasteFeedback, setMyTeamPasteFeedback] = useState<string | null>(null);

  const [rivalSearchQuery, setRivalSearchQuery] = useState<string>('');
  const [rivalPasteBuffer, setRivalPasteBuffer] = useState<string>('');
  const [rivalPasteFeedback, setRivalPasteFeedback] = useState<string | null>(null);

  const [bulkFeedback, setBulkFeedback] = useState<string | null>(null);

  const filteredModalSearchPlayers = useMemo(() => {
    const q = normalizeSearchText(rosterSearchQuery);
    const list = enrichedCatalog.filter((x) => {
      if (!q) return true;
      const hay = normalizeSearchText(
        `${x.player.name} ${x.player.teamAbbr} ${x.player.position}`
      );
      return matchesFantasySearchQuery(hay, q);
    });
    return list
      .sort((a, b) => b.stats.seasonAvgFpts - a.stats.seasonAvgFpts)
      .slice(0, 30);
  }, [enrichedCatalog, rosterSearchQuery]);

  const filteredRivalSearchPlayers = useMemo(() => {
    const q = normalizeSearchText(rivalSearchQuery);
    const list = enrichedCatalog.filter((x) => {
      if (!q) return true;
      const hay = normalizeSearchText(
        `${x.player.name} ${x.player.teamAbbr} ${x.player.position}`
      );
      return matchesFantasySearchQuery(hay, q);
    });
    return list
      .sort((a, b) => b.stats.seasonAvgFpts - a.stats.seasonAvgFpts)
      .slice(0, 24);
  }, [enrichedCatalog, rivalSearchQuery]);

  const handleProcessMyTeamPaste = () => {
    const parsed = parseCopiedEspnTextToPlayers(
      myTeamPasteBuffer,
      effectivePlayers,
      OFFICIAL_LEAGUE_RULES.maxContracts
    );
    if (parsed.length === 0) {
      setMyTeamPasteFeedback(
        'No se detectaron jugadores NBA en el texto. Escribe o pega los nombres (uno por línea o separados por comas).'
      );
      return;
    }

    const contracts: FantasyRosterContract[] = parsed
      .slice(0, OFFICIAL_LEAGUE_RULES.maxContracts)
      .map((item) => ({
        playerId: item.player.id,
        slot: item.detectedSlot,
      }));

    commitLeagueState((prev) => {
      let nextRivals = { ...(prev.rivalRosters || {}) };
      let nextTaken = [...(prev.takenRivalIds || [])];
      for (const c of contracts) {
        const cleaned = stripPlayerFromAllRivals(nextRivals, nextTaken, c.playerId);
        nextRivals = cleaned.nextRivals;
        nextTaken = cleaned.nextTaken;
      }
      return {
        ...prev,
        rivalRosters: nextRivals,
        takenRivalIds: nextTaken,
        roster: normalizeRosterSlots(contracts),
      };
    });

    setMyTeamPasteFeedback(
      `Guardados ${contracts.length} contratos en ${leagueState.myTeamName}: ${parsed
        .slice(0, OFFICIAL_LEAGUE_RULES.maxContracts)
        .map((x) => x.player.name)
        .join(', ')}.`
    );
    setMyTeamPasteBuffer('');
  };

  const handleProcessRivalPaste = (teamKey: string, mode: 'replace' | 'append') => {
    const parsed = parseCopiedEspnTextToPlayers(rivalPasteBuffer, effectivePlayers, 25);
    if (parsed.length === 0) {
      setRivalPasteFeedback(
        'No se detectaron jugadores NBA en el texto pegado. Comprueba los nombres e inténtalo de nuevo.'
      );
      return;
    }

    const myIds = new Set(leagueState.roster.map((c) => c.playerId));
    const incomingIds = parsed.map((x) => x.player.id).filter((id) => !myIds.has(id));

    if (incomingIds.length === 0) {
      setRivalPasteFeedback('Esos jugadores ya figuran en tu propia plantilla.');
      return;
    }

    commitLeagueState((prev) => {
      let nextRivals = { ...(prev.rivalRosters || {}) };
      let nextTaken = [...(prev.takenRivalIds || [])];
      for (const pid of incomingIds) {
        const cleaned = stripPlayerFromAllRivals(nextRivals, nextTaken, pid);
        nextRivals = cleaned.nextRivals;
        nextTaken = cleaned.nextTaken;
      }

      const base = mode === 'append' ? nextRivals[teamKey] || [] : [];
      nextRivals[teamKey] = Array.from(new Set([...base, ...incomingIds]));

      return {
        ...prev,
        rivalRosters: nextRivals,
        takenRivalIds: nextTaken,
      };
    });

    const rName = getRivalDisplayName(teamKey);
    setRivalPasteFeedback(
      `${mode === 'replace' ? 'Guardados' : 'Añadidos'} ${incomingIds.length} jugadores en ${rName} de forma permanente.`
    );
    setRivalPasteBuffer('');
  };

  const handleExportLeagueJson = () => {
    const blob = new Blob([JSON.stringify(leagueState, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `liga-fantasy-nba-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportLeagueJson = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : null;
      const parsed = parseStoredFantasyState(content, Date.now());
      if (parsed) {
        commitLeagueState(() => parsed);
        onActionBanner(
          `Respaldo importado y guardado permanentemente (${parsed.roster.length} contratos en ${parsed.myTeamName}).`
        );
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-4xl bg-[#0F172A] border border-[#1E293B] rounded-xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 border-b border-[#1E293B] flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-100">
              Gestor Manual de Liga Privada (Guardado Permanente)
            </h3>
            <p className="text-xs text-slate-400">
              {myRosterEnriched.length}/{OFFICIAL_LEAGUE_RULES.maxContracts} contratos en{' '}
              {leagueState.myTeamName} · {activeRivalTeamsCount} equipos rivales con plantilla (
              {totalRivalPlayersCount} jugadores ocupados)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Sub-Tabs */}
        <div className="px-5 pt-3 pb-3 border-b border-[#1E293B] flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setManagerTab('my_team')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              managerTab === 'my_team'
                ? 'bg-orange-500 text-slate-950'
                : 'bg-[#0B1120] text-slate-300 hover:text-white'
            }`}
          >
            Mi Equipo ({myRosterEnriched.length}/12)
          </button>
          <button
            type="button"
            onClick={() => setManagerTab('rivals_manager')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              managerTab === 'rivals_manager'
                ? 'bg-orange-500 text-slate-950'
                : 'bg-[#0B1120] text-slate-300 hover:text-white'
            }`}
          >
            Equipos Rivales ({activeRivalTeamsCount})
          </button>
          <button
            type="button"
            onClick={() => {
              setManagerTab('bulk_moves');
              setBulkFeedback(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              managerTab === 'bulk_moves'
                ? 'bg-orange-500 text-slate-950'
                : 'bg-[#0B1120] text-slate-300 hover:text-white'
            }`}
          >
            <span>Movimientos Masivos</span>
            {bulkQueue.length > 0 && (
              <span
                className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded ${
                  managerTab === 'bulk_moves'
                    ? 'bg-slate-950 text-orange-400'
                    : 'bg-orange-500 text-slate-950'
                }`}
              >
                {bulkQueue.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setManagerTab('excluded_games')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              managerTab === 'excluded_games'
                ? 'bg-orange-500 text-slate-950'
                : 'bg-[#0B1120] text-slate-300 hover:text-white'
            }`}
          >
            <span>Partidos Excluidos</span>
            {excludedGamesCount > 0 && (
              <span
                className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded ${
                  managerTab === 'excluded_games'
                    ? 'bg-slate-950 text-rose-300'
                    : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {excludedGamesCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setManagerTab('backup');
              setCloudSyncFeedback(null);
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              managerTab === 'backup'
                ? 'bg-orange-500 text-slate-950'
                : 'bg-[#0B1120] text-slate-300 hover:text-white'
            }`}
          >
            Copia y Nube
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {/* SUB-TAB 1: MY TEAM */}
          {managerTab === 'my_team' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400 font-medium">
                    Nombre de tu equipo
                  </label>
                  <input
                    type="text"
                    value={leagueState.myTeamName}
                    onChange={(e) => {
                      const val = e.target.value;
                      commitLeagueState((prev) => ({
                        ...prev,
                        myTeamName: val,
                      }));
                    }}
                    placeholder="Ej. Mi Equipo Fantasy"
                    className="w-full px-3 py-2 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setMyTeamPasteOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/60 text-slate-200 rounded-lg transition-colors"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-orange-400" />
                    <span>
                      {myTeamPasteOpen
                        ? 'Ocultar pegado de lista'
                        : 'Pegar lista de mis 12 jugadores'}
                    </span>
                  </button>
                </div>
              </div>

              {myTeamPasteOpen && (
                <div className="p-3.5 bg-[#0B1120] border border-[#1E293B] rounded-lg space-y-2.5">
                  <p className="text-xs text-slate-400">
                    Escribe o pega aquí los nombres de tus jugadores (uno por línea, separados por comas o copiando la tabla de tu plantilla):
                  </p>
                  <textarea
                    rows={4}
                    value={myTeamPasteBuffer}
                    onChange={(e) => setMyTeamPasteBuffer(e.target.value)}
                    placeholder="Ej: Shai Gilgeous-Alexander, Jamal Murray, Domantas Sabonis..."
                    className="w-full p-2.5 text-xs bg-[#0F172A] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500 font-mono"
                  />
                  {myTeamPasteFeedback && (
                    <p className="text-xs text-emerald-400">{myTeamPasteFeedback}</p>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleProcessMyTeamPaste}
                      className="px-3.5 py-1.5 text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-slate-950 rounded-lg transition-colors"
                    >
                      Guardar jugadores detectados en mi equipo
                    </button>
                  </div>
                </div>
              )}

              {/* Current 12 Roster Contracts */}
              {myRosterEnriched.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">
                      Plantilla guardada ({myRosterEnriched.length}/
                      {OFFICIAL_LEAGUE_RULES.maxContracts} contratos):
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        commitLeagueState((prev) => ({ ...prev, roster: [] }))
                      }
                      className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Vaciar mi plantilla</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {myRosterEnriched.map((r) => (
                      <div
                        key={r.player.id}
                        className="flex items-center justify-between px-2.5 py-1.5 bg-[#0B1120] border border-[#1E293B] rounded-lg text-xs"
                      >
                        <div className="min-w-0 truncate">
                          <button
                            type="button"
                            onClick={() => onTogglePlayerSlot(r.player.id)}
                            title="Alternar Titular / Banquillo"
                            className={`font-mono font-bold mr-1.5 ${
                              r.slot === 'starter' ? 'text-emerald-400' : 'text-slate-400'
                            }`}
                          >
                            {r.slot === 'starter' ? 'TIT' : 'BAN'}
                          </button>
                          <span className="text-slate-100 font-medium">
                            {r.player.name}
                          </span>{' '}
                          <span className="text-slate-400 font-mono text-[11px]">
                            ({r.player.teamAbbr} · {formatFptsExact(r.stats.seasonTotalFpts)}{' '}
                            tot)
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemovePlayerFromMyRoster(r.player.id)}
                          title="Cortar de mi equipo"
                          className="text-slate-400 hover:text-rose-400 ml-2 shrink-0"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Search to Add to My Team */}
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={rosterSearchQuery}
                    onChange={(e) => setRosterSearchQuery(e.target.value)}
                    placeholder="Buscar jugador NBA para añadir a tu plantilla..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                  />
                </div>

                <div className="max-h-56 overflow-y-auto divide-y divide-[#1E293B]/60 border border-[#1E293B] rounded-lg bg-[#0B1120]">
                  {filteredModalSearchPlayers.map((item) => {
                    const alreadyMine = leagueState.roster.some(
                      (c) => c.playerId === item.player.id
                    );
                    const rivalOwner = rivalOwnerByPlayerId.get(item.player.id);
                    const full =
                      leagueState.roster.length >= OFFICIAL_LEAGUE_RULES.maxContracts;
                    return (
                      <div
                        key={item.player.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-[#182338]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <TeamLogo abbr={item.player.teamAbbr} size="xs" />
                          <span className="font-semibold text-slate-100 truncate">
                            {item.player.name}
                          </span>
                          <span className="font-mono text-slate-400 truncate">
                            {item.player.teamAbbr} · {item.player.position} ·{' '}
                            {formatFptsExact(item.stats.seasonTotalFpts)} tot ·{' '}
                            {item.stats.seasonAvgFpts.toFixed(1)} med
                            {rivalOwner ? ` · En ${rivalOwner.teamName}` : ''}
                          </span>
                        </div>
                        {alreadyMine ? (
                          <span className="text-emerald-400 font-medium shrink-0">
                            En mi equipo
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={full}
                            onClick={() => onAddPlayerToMyRoster(item.player.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-slate-950 font-semibold shrink-0"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>Añadir</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* SUB-TAB 2: RIVAL TEAMS MANAGER */}
          {managerTab === 'rivals_manager' &&
            (() => {
              const currentRivalIds = leagueState.rivalRosters?.[selectedRivalTeamId] || [];
              const currentDisplayName = getRivalDisplayName(selectedRivalTeamId);
              const rawCustomName = leagueState.rivalTeamNames?.[selectedRivalTeamId] ?? '';
              const slotNum = selectedRivalTeamId.replace('team_', '');

              return (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-400">
                      Pon el nombre real de cada equipo rival y asigna sus jugadores pegando la plantilla o con el buscador. Cualquier jugador en un rival desaparece automáticamente de Agentes Libres.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const nextNum = rivalSlotKeys.length + 1;
                        setExtraRivalSlotsCount(nextNum);
                        setSelectedRivalTeamId(`team_${nextNum}`);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#0B1120] border border-[#1E293B] hover:border-slate-500 text-slate-300 rounded-lg whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 text-orange-400" />
                      <span>Añadir otro equipo rival</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400 font-medium">
                        Seleccionar equipo rival
                      </label>
                      <select
                        value={selectedRivalTeamId}
                        onChange={(e) => {
                          setSelectedRivalTeamId(e.target.value);
                          setRivalPasteFeedback(null);
                        }}
                        className="w-full px-3 py-2 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                      >
                        {rivalSlotKeys.map((tKey) => {
                          const name = getRivalDisplayName(tKey);
                          const count = leagueState.rivalRosters?.[tKey]?.length || 0;
                          return (
                            <option key={tKey} value={tKey}>
                              {name} {count > 0 ? `(${count} jug.)` : '(Vacío)'}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400 font-medium">
                        Nombre del equipo rival (se guarda al instante)
                      </label>
                      <input
                        type="text"
                        value={rawCustomName}
                        onChange={(e) => {
                          const val = e.target.value;
                          commitLeagueState((prev) => ({
                            ...prev,
                            rivalTeamNames: {
                              ...(prev.rivalTeamNames || {}),
                              [selectedRivalTeamId]: val,
                            },
                          }));
                        }}
                        placeholder={`Ej. Rival ${slotNum} — Los Lakers de Juan`}
                        className="w-full px-3 py-2 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                      />
                    </div>
                  </div>

                  {/* Assigned Players in Selected Rival Team */}
                  <div className="p-3.5 bg-[#0B1120] border border-[#1E293B] rounded-lg space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-200">
                        Plantilla de{' '}
                        <span className="text-orange-400">{currentDisplayName}</span> (
                        {currentRivalIds.length} jugadores):
                      </span>
                      {currentRivalIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            commitLeagueState((prev) => {
                              const nextRivals = { ...(prev.rivalRosters || {}) };
                              delete nextRivals[selectedRivalTeamId];
                              return { ...prev, rivalRosters: nextRivals };
                            });
                            setRivalPasteFeedback(
                              `Plantilla de ${currentDisplayName} vaciada.`
                            );
                          }}
                          className="text-rose-400 hover:text-rose-300"
                        >
                          Vaciar este equipo
                        </button>
                      )}
                    </div>

                    {currentRivalIds.length === 0 ? (
                      <p className="text-xs text-slate-500 py-2">
                        Todavía no hay jugadores cargados en {currentDisplayName}. Pégalos abajo en bloque o añádelos uno a uno con el buscador.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto">
                        {currentRivalIds.map((pid) => {
                          const enriched = enrichedById.get(pid);
                          if (!enriched) return null;
                          return (
                            <div
                              key={pid}
                              className="flex items-center justify-between px-2.5 py-1.5 bg-[#131C2E] border border-[#1E293B] rounded text-xs"
                            >
                              <span className="truncate text-slate-200">
                                {enriched.player.name}{' '}
                                <span className="font-mono text-[11px] text-slate-400">
                                  ({enriched.player.teamAbbr} ·{' '}
                                  {enriched.stats.seasonAvgFpts.toFixed(1)})
                                </span>
                              </span>
                              <div className="flex items-center gap-2 ml-2 shrink-0">
                                <button
                                  type="button"
                                  title="Ver partidos y rectificar puntos Fantasy (±)"
                                  onClick={() => onInspectPlayerLogs(pid)}
                                  className="text-amber-400 hover:text-amber-300 text-[11px] inline-flex items-center gap-0.5 font-medium"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>Pts</span>
                                </button>
                                {leagueState.roster.length <
                                  OFFICIAL_LEAGUE_RULES.maxContracts && (
                                  <button
                                    type="button"
                                    title="Pasar a mi equipo"
                                    onClick={() => onAddPlayerToMyRoster(pid)}
                                    className="text-orange-400 hover:text-orange-300 text-[11px] font-medium"
                                  >
                                    Mío
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    onRemovePlayerFromRival(pid, selectedRivalTeamId)
                                  }
                                  className="text-slate-400 hover:text-emerald-400 text-[11px]"
                                >
                                  Liberar
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Quick Individual Search */}
                  <div className="space-y-2">
                    <label className="text-[11px] text-slate-400 font-medium block">
                      Añadir o traspasar jugador suelto a {currentDisplayName}
                    </label>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={rivalSearchQuery}
                        onChange={(e) => setRivalSearchQuery(e.target.value)}
                        placeholder={`Buscar jugador NBA para asignar a ${currentDisplayName}...`}
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                      />
                    </div>
                    {rivalSearchQuery.trim().length > 0 && (
                      <div className="max-h-40 overflow-y-auto divide-y divide-[#1E293B]/60 border border-[#1E293B] rounded-lg bg-[#0B1120]">
                        {filteredRivalSearchPlayers.map((item) => {
                          const inThisRival = currentRivalIds.includes(item.player.id);
                          const otherOwner = rivalOwnerByPlayerId.get(item.player.id);
                          const isMine = leagueState.roster.some(
                            (c) => c.playerId === item.player.id
                          );
                          return (
                            <div
                              key={item.player.id}
                              className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs hover:bg-[#182338]"
                            >
                              <span className="truncate text-slate-200">
                                <strong>{item.player.name}</strong> ({item.player.teamAbbr}) ·{' '}
                                <span className="font-mono text-slate-400">
                                  {item.stats.seasonAvgFpts.toFixed(1)} FPTS/PJ
                                </span>
                                {isMine && (
                                  <span className="text-orange-400 ml-1">· En tu equipo</span>
                                )}
                                {otherOwner && !inThisRival && (
                                  <span className="text-slate-400 ml-1">
                                    · En {otherOwner.teamName}
                                  </span>
                                )}
                              </span>
                              {inThisRival ? (
                                <span className="text-emerald-400 font-medium shrink-0">
                                  Asignado
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onAssignPlayerToRival(
                                      item.player.id,
                                      selectedRivalTeamId
                                    );
                                    setRivalSearchQuery('');
                                  }}
                                  className="px-2.5 py-1 rounded bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold shrink-0"
                                >
                                  {otherOwner || isMine ? 'Mover aquí' : 'Asignar'}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Bulk Text Paste for Selected Rival */}
                  <div className="space-y-2">
                    <label className="text-[11px] text-slate-400 font-medium block">
                      Pegar plantilla completa o parcial de {currentDisplayName}
                    </label>
                    <textarea
                      rows={4}
                      value={rivalPasteBuffer}
                      onChange={(e) => setRivalPasteBuffer(e.target.value)}
                      placeholder={`Pega aquí los nombres o la tabla de jugadores de ${currentDisplayName}...`}
                      className="w-full p-3 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 font-mono focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                    />
                    {rivalPasteFeedback && (
                      <p className="text-xs text-emerald-400">{rivalPasteFeedback}</p>
                    )}
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {currentRivalIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            handleProcessRivalPaste(selectedRivalTeamId, 'append')
                          }
                          className="px-3 py-1.5 text-xs font-medium bg-[#0B1120] border border-[#1E293B] hover:border-slate-500 text-slate-200 rounded-lg transition-colors"
                        >
                          Añadir a los existentes
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          handleProcessRivalPaste(selectedRivalTeamId, 'replace')
                        }
                        className="px-4 py-1.5 text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-slate-950 rounded-lg transition-colors"
                      >
                        Guardar plantilla de {currentDisplayName}
                      </button>
                    </div>
                  </div>

                  {/* Summary Grid of All Rival Teams */}
                  <div className="pt-3 border-t border-[#1E293B] space-y-2">
                    <p className="text-xs font-semibold text-slate-200">
                      Resumen permanente de equipos rivales (pulsa para editar):
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 max-h-40 overflow-y-auto">
                      {rivalSlotKeys.map((tKey) => {
                        const name = getRivalDisplayName(tKey);
                        const count = leagueState.rivalRosters?.[tKey]?.length || 0;
                        return (
                          <button
                            key={tKey}
                            type="button"
                            onClick={() => {
                              setSelectedRivalTeamId(tKey);
                              setRivalPasteFeedback(null);
                            }}
                            className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between text-left transition-colors ${
                              selectedRivalTeamId === tKey
                                ? 'bg-[#182338] border-orange-500/60'
                                : 'bg-[#0B1120] border-[#1E293B] hover:border-slate-600'
                            }`}
                          >
                            <span className="text-slate-200 font-semibold truncate pr-2">
                              {name}
                            </span>
                            <span
                              className={`font-mono tabular-nums font-bold shrink-0 ${
                                count > 0 ? 'text-emerald-400' : 'text-slate-500'
                              }`}
                            >
                              {count} jug.
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })()}

          {/* SUB-TAB 3: BULK ROSTER CHANGES & MULTI-TEAM TRADES */}
          {managerTab === 'bulk_moves' && (
            <FantasyBulkMovesSubTab
              leagueState={leagueState}
              commitLeagueState={commitLeagueState}
              effectivePlayers={effectivePlayers}
              playersById={playersById}
              enrichedCatalog={enrichedCatalog}
              enrichedById={enrichedById}
              rivalSlotKeys={rivalSlotKeys}
              getRivalDisplayName={getRivalDisplayName}
              bulkQueue={bulkQueue}
              setBulkQueue={setBulkQueue}
              bulkUndoSnapshot={bulkUndoSnapshot}
              setBulkUndoSnapshot={setBulkUndoSnapshot}
              bulkFeedback={bulkFeedback}
              setBulkFeedback={setBulkFeedback}
              onActionBanner={onActionBanner}
              onJumpToTeamEditor={(tab, rivalKey) => {
                if (rivalKey) setSelectedRivalTeamId(rivalKey);
                setManagerTab(tab);
              }}
            />
          )}

          {/* SUB-TAB 4: CLOUD SYNC, BACKUP EXPORT/IMPORT & STANDALONE OCCUPIED PLAYERS */}
          {managerTab === 'backup' && (
            <div className="space-y-5">
              <div className="p-4 bg-[#0B1120] border border-[#1E293B] rounded-lg space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Cloud
                      className={`w-4 h-4 ${
                        storageMode === 'upstash-redis' ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    />
                    <h4 className="text-sm font-semibold text-slate-100">
                      Sincronización Multidispositivo en la Nube (Upstash Redis)
                    </h4>
                  </div>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                      storageMode === 'upstash-redis'
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                        : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                    }`}
                  >
                    {storageMode === 'upstash-redis'
                      ? 'Conectado a Upstash Redis'
                      : storageMode === 'tmp-ephemeral'
                      ? 'Pendiente conectar Redis en Vercel'
                      : 'Modo disco local'}
                  </span>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">
                  {storageMode === 'upstash-redis'
                    ? 'Todos los cambios en tu plantilla y equipos rivales se sincronizan automáticamente con tu base de datos Upstash Redis. Cualquier navegador, móvil o PC en el que abras sesión verá exactamente los mismos equipos.'
                    : 'Actualmente los cambios se mantienen en este navegador. Al conectar Upstash Redis en la pestaña Storage de Vercel, este navegador subirá automáticamente tu liga a la nube para compartirla con tu móvil, tablet u otros ordenadores.'}
                </p>

                {leagueState.updatedAt > 0 && (
                  <p className="text-[11px] font-mono text-slate-500">
                    Última marca de actualización:{' '}
                    {new Date(leagueState.updatedAt).toLocaleString('es-ES')}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={diskSaveStatus === 'saving'}
                    onClick={() => void onForcePushToCloud()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg transition-colors disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Subir este navegador a la nube</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCloudSyncFeedback(null);
                      void onPullLatestFromServer(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#131C2E] border border-[#1E293B] hover:border-slate-500 text-slate-200 rounded-lg transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Descargar desde la nube ahora</span>
                  </button>
                </div>

                {cloudSyncFeedback && (
                  <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg space-y-1">
                    <p className="text-xs text-emerald-300 font-medium">{cloudSyncFeedback}</p>
                    {leagueState.updatedAt > 0 && (
                      <p className="text-[11px] font-mono text-emerald-400/80">
                        Última actualización de plantillas:{' '}
                        {new Date(leagueState.updatedAt).toLocaleString('es-ES', {
                          dateStyle: 'medium',
                          timeStyle: 'medium',
                        })}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="p-4 bg-[#0B1120] border border-[#1E293B] rounded-lg space-y-3">
                <div className="space-y-1">
                  <h4 className="text-sm font-semibold text-slate-100">
                    Copia Manual en Archivo (.json)
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    También puedes descargar o restaurar una copia completa de tus equipos y plantillas rivales en un archivo local cuando quieras:
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleExportLeagueJson}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-slate-950 rounded-lg transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar copia de seguridad (.json)</span>
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleImportLeagueJson}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#131C2E] border border-[#1E293B] hover:border-slate-500 text-slate-200 rounded-lg transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 text-orange-400" />
                    <span>Importar copia (.json)</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">
                    Jugadores marcados como ocupados sin equipo específico (
                    {leagueState.takenRivalIds.length}):
                  </span>
                  {leagueState.takenRivalIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        commitLeagueState((prev) => ({
                          ...prev,
                          takenRivalIds: [],
                        }))
                      }
                      className="text-rose-400 hover:text-rose-300"
                    >
                      Liberar todos
                    </button>
                  )}
                </div>

                {leagueState.takenRivalIds.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    No hay jugadores sueltos fuera de los equipos rivales con nombre.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto">
                    {leagueState.takenRivalIds.map((rid) => {
                      const p = playersById.get(rid);
                      if (!p) return null;
                      return (
                        <div
                          key={rid}
                          className="flex items-center justify-between px-2.5 py-1.5 bg-[#0B1120] border border-[#1E293B] rounded text-xs"
                        >
                          <span className="truncate text-slate-200">
                            {p.name} ({p.teamAbbr})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              commitLeagueState((prev) => ({
                                ...prev,
                                takenRivalIds: prev.takenRivalIds.filter((id) => id !== rid),
                              }))
                            }
                            className="text-slate-400 hover:text-emerald-400 ml-2"
                          >
                            Liberar
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
          {/* SUB-TAB 4: EXCLUDED FANTASY GAMES */}
          {managerTab === 'excluded_games' && (
            <FantasyExcludedGamesContent
              activeSeasonLabel={activeSeasonLabel}
              teams={teams}
              leagueState={leagueState}
              onToggleExcludeGame={onToggleExcludeGame}
            />
          )}
          {/* SUB-TAB 4: EXCLUDED FANTASY GAMES */}
          {managerTab === 'excluded_games' && (
            <FantasyExcludedGamesContent
              activeSeasonLabel={activeSeasonLabel}
              teams={teams}
              leagueState={leagueState}
              onToggleExcludeGame={onToggleExcludeGame}
            />
          )}
        </div>
      </div>
    </div>
  );
}
