import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import {
  ArrowLeftRight,
  Check,
  ClipboardPaste,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import type { FantasyManualLeagueState, PlayerSummary } from '../../types/nba';
import { normalizeSearchText } from '../../utils/analytics';
import { parseCopiedEspnTextToPlayers } from '../../utils/fantasyScoring';
import {
  MY_TEAM_BULK_ID,
  cloneFantasyLeagueState,
  simulateLeagueStateWithOperations,
  type BulkOperation,
  type EnrichedFantasyItem,
  type ManagerModalTab,
} from './fantasyAssistantHelpers';

interface FantasyBulkMovesSubTabProps {
  leagueState: FantasyManualLeagueState;
  commitLeagueState: (
    updater: (prev: FantasyManualLeagueState) => FantasyManualLeagueState
  ) => void;
  effectivePlayers: PlayerSummary[];
  playersById: Map<string, PlayerSummary>;
  enrichedCatalog: EnrichedFantasyItem[];
  enrichedById: Map<string, EnrichedFantasyItem>;
  rivalSlotKeys: string[];
  getRivalDisplayName: (teamKey: string) => string;
  bulkQueue: BulkOperation[];
  setBulkQueue: Dispatch<SetStateAction<BulkOperation[]>>;
  bulkUndoSnapshot: FantasyManualLeagueState | null;
  setBulkUndoSnapshot: Dispatch<SetStateAction<FantasyManualLeagueState | null>>;
  bulkFeedback: string | null;
  setBulkFeedback: (msg: string | null) => void;
  onActionBanner: (msg: string) => void;
  onJumpToTeamEditor: (tab: ManagerModalTab, rivalKey?: string) => void;
}

export function FantasyBulkMovesSubTab({
  leagueState,
  commitLeagueState,
  effectivePlayers,
  playersById,
  enrichedCatalog,
  enrichedById,
  rivalSlotKeys,
  getRivalDisplayName,
  bulkQueue,
  setBulkQueue,
  bulkUndoSnapshot,
  setBulkUndoSnapshot,
  bulkFeedback,
  setBulkFeedback,
  onActionBanner,
  onJumpToTeamEditor,
}: FantasyBulkMovesSubTabProps) {
  const [bulkSubMode, setBulkSubMode] = useState<'waiver' | 'trade'>('waiver');
  const [bulkTeamId, setBulkTeamId] = useState<string>('team_1');
  const [bulkWaiverAction, setBulkWaiverAction] = useState<'swap' | 'add' | 'drop'>('swap');
  const [bulkDropPlayerId, setBulkDropPlayerId] = useState<string>('');
  const [bulkAddPlayerId, setBulkAddPlayerId] = useState<string>('');
  const [bulkSearchQuery, setBulkSearchQuery] = useState<string>('');
  const [bulkIncludeOwnedInSearch, setBulkIncludeOwnedInSearch] = useState<boolean>(false);
  const [bulkTradeTeamA, setBulkTradeTeamA] = useState<string>('team_1');
  const [bulkTradeTeamB, setBulkTradeTeamB] = useState<string>('team_2');
  const [bulkTradeFromAIds, setBulkTradeFromAIds] = useState<string[]>([]);
  const [bulkTradeFromBIds, setBulkTradeFromBIds] = useState<string[]>([]);
  const [bulkTradeExtraDropAIds, setBulkTradeExtraDropAIds] = useState<string[]>([]);
  const [bulkTradeExtraDropBIds, setBulkTradeExtraDropBIds] = useState<string[]>([]);
  const [bulkBatchTextOpen, setBulkBatchTextOpen] = useState<boolean>(false);
  const [bulkBatchText, setBulkBatchText] = useState<string>('');

  const simulatedBulkLeagueState = useMemo(
    () => simulateLeagueStateWithOperations(leagueState, bulkQueue),
    [leagueState, bulkQueue]
  );

  const getBulkTeamLabel = useCallback(
    (teamId: string): string => {
      if (teamId === MY_TEAM_BULK_ID) {
        return leagueState.myTeamName?.trim() || 'Mi Equipo';
      }
      return getRivalDisplayName(teamId);
    },
    [leagueState.myTeamName, getRivalDisplayName]
  );

  const getTeamPlayerIdsInSim = useCallback(
    (state: FantasyManualLeagueState, teamId: string): string[] => {
      if (teamId === MY_TEAM_BULK_ID) {
        return (state.roster || []).map((c) => c.playerId);
      }
      return state.rivalRosters?.[teamId] || [];
    },
    []
  );

  const simOwnerByPlayerId = useMemo(() => {
    const map = new Map<string, { teamId: string; teamName: string }>();
    for (const c of simulatedBulkLeagueState.roster || []) {
      map.set(c.playerId, {
        teamId: MY_TEAM_BULK_ID,
        teamName: getBulkTeamLabel(MY_TEAM_BULK_ID),
      });
    }
    for (const [tKey, pIds] of Object.entries(simulatedBulkLeagueState.rivalRosters || {})) {
      if (!Array.isArray(pIds)) continue;
      const tName = getBulkTeamLabel(tKey);
      for (const pid of pIds) {
        if (pid) map.set(pid, { teamId: tKey, teamName: tName });
      }
    }
    return map;
  }, [simulatedBulkLeagueState, getBulkTeamLabel]);

  const bulkAllTeamOptions = useMemo(() => {
    return [
      {
        id: MY_TEAM_BULK_ID,
        label: getBulkTeamLabel(MY_TEAM_BULK_ID),
        count: (simulatedBulkLeagueState.roster || []).length,
        isMine: true,
      },
      ...rivalSlotKeys.map((tKey) => ({
        id: tKey,
        label: getBulkTeamLabel(tKey),
        count: (simulatedBulkLeagueState.rivalRosters?.[tKey] || []).length,
        isMine: false,
      })),
    ];
  }, [rivalSlotKeys, simulatedBulkLeagueState, getBulkTeamLabel]);

  const bulkSelectedTeamRosterItems = useMemo(() => {
    const ids = getTeamPlayerIdsInSim(simulatedBulkLeagueState, bulkTeamId);
    return ids
      .map((pid) => enrichedById.get(pid))
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.stats.seasonAvgFpts - a.stats.seasonAvgFpts);
  }, [simulatedBulkLeagueState, bulkTeamId, getTeamPlayerIdsInSim, enrichedById]);

  const bulkFilteredAddCandidates = useMemo(() => {
    const q = normalizeSearchText(bulkSearchQuery);
    const takenInSim = new Set(simulatedBulkLeagueState.takenRivalIds || []);
    return enrichedCatalog
      .filter((x) => {
        const owner = simOwnerByPlayerId.get(x.player.id);
        const isGenericTaken = takenInSim.has(x.player.id);
        if (owner?.teamId === bulkTeamId) return false;
        if (!bulkIncludeOwnedInSearch && (owner || isGenericTaken)) return false;
        if (!q) return true;
        return normalizeSearchText(
          `${x.player.name} ${x.player.teamAbbr} ${x.player.position}`
        ).includes(q);
      })
      .sort((a, b) => b.stats.seasonAvgFpts - a.stats.seasonAvgFpts)
      .slice(0, 32);
  }, [
    enrichedCatalog,
    bulkSearchQuery,
    bulkIncludeOwnedInSearch,
    bulkTeamId,
    simOwnerByPlayerId,
    simulatedBulkLeagueState.takenRivalIds,
  ]);

  const bulkTradeTeamAItems = useMemo(() => {
    const ids = getTeamPlayerIdsInSim(simulatedBulkLeagueState, bulkTradeTeamA);
    return ids
      .map((pid) => enrichedById.get(pid))
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.stats.seasonAvgFpts - a.stats.seasonAvgFpts);
  }, [simulatedBulkLeagueState, bulkTradeTeamA, getTeamPlayerIdsInSim, enrichedById]);

  const bulkTradeTeamBItems = useMemo(() => {
    const ids = getTeamPlayerIdsInSim(simulatedBulkLeagueState, bulkTradeTeamB);
    return ids
      .map((pid) => enrichedById.get(pid))
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.stats.seasonAvgFpts - a.stats.seasonAvgFpts);
  }, [simulatedBulkLeagueState, bulkTradeTeamB, getTeamPlayerIdsInSim, enrichedById]);

  const bulkTradeSummary = useMemo(() => {
    const fromAItems = bulkTradeFromAIds
      .map((id) => enrichedById.get(id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    const fromBItems = bulkTradeFromBIds
      .map((id) => enrichedById.get(id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    const sumAvgA = fromAItems.reduce((acc, x) => acc + x.stats.seasonAvgFpts, 0);
    const sumAvgB = fromBItems.reduce((acc, x) => acc + x.stats.seasonAvgFpts, 0);
    const deltaA = sumAvgB - sumAvgA;
    const contractDeltaA =
      fromBItems.length - fromAItems.length - bulkTradeExtraDropAIds.length;
    const contractDeltaB =
      fromAItems.length - fromBItems.length - bulkTradeExtraDropBIds.length;
    return {
      fromAItems,
      fromBItems,
      sumAvgA,
      sumAvgB,
      deltaA,
      contractDeltaA,
      contractDeltaB,
    };
  }, [
    bulkTradeFromAIds,
    bulkTradeFromBIds,
    bulkTradeExtraDropAIds,
    bulkTradeExtraDropBIds,
    enrichedById,
  ]);

  const describeBulkOperation = useCallback(
    (op: BulkOperation): string => {
      if (op.kind === 'waiver_move') {
        const teamLabel = getBulkTeamLabel(op.teamId);
        const addName = op.addPlayerId
          ? playersById.get(op.addPlayerId)?.name || op.addPlayerId
          : '';
        const dropName = op.dropPlayerId
          ? playersById.get(op.dropPlayerId)?.name || op.dropPlayerId
          : '';
        if (op.action === 'swap') {
          return `${teamLabel}: +${addName} / −${dropName}`;
        }
        if (op.action === 'add') {
          return `${teamLabel}: Fichar +${addName}`;
        }
        return `${teamLabel}: Cortar −${dropName}`;
      }
      const labelA = getBulkTeamLabel(op.teamAId);
      const labelB = getBulkTeamLabel(op.teamBId);
      const namesA = op.fromAPlayerIds.map((id) => playersById.get(id)?.name || id).join(', ');
      const namesB = op.fromBPlayerIds.map((id) => playersById.get(id)?.name || id).join(', ');
      const extraDrops = [...op.extraDropAIds, ...op.extraDropBIds]
        .map((id) => playersById.get(id)?.name || id)
        .filter(Boolean);
      return `Trade ${labelA} (${namesA || '—'}) ⇄ ${labelB} (${namesB || '—'})${
        extraDrops.length > 0 ? ` · Cortan: ${extraDrops.join(', ')}` : ''
      }`;
    },
    [getBulkTeamLabel, playersById]
  );

  const buildPendingWaiverOp = (): BulkOperation | null => {
    if (bulkWaiverAction === 'swap') {
      if (!bulkAddPlayerId || !bulkDropPlayerId) {
        setBulkFeedback(
          'Selecciona tanto el jugador que cortas (−) como el agente libre que fichas (+).'
        );
        return null;
      }
    } else if (bulkWaiverAction === 'add') {
      if (!bulkAddPlayerId) {
        setBulkFeedback('Selecciona el jugador libre (+) que quieres añadir.');
        return null;
      }
    } else if (bulkWaiverAction === 'drop') {
      if (!bulkDropPlayerId) {
        setBulkFeedback('Selecciona el jugador (−) que quieres cortar de este equipo.');
        return null;
      }
    }
    return {
      id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      kind: 'waiver_move',
      teamId: bulkTeamId,
      action: bulkWaiverAction,
      addPlayerId: bulkWaiverAction !== 'drop' ? bulkAddPlayerId : undefined,
      dropPlayerId: bulkWaiverAction !== 'add' ? bulkDropPlayerId : undefined,
    };
  };

  const handleEnqueueWaiverMove = () => {
    const op = buildPendingWaiverOp();
    if (!op) return;
    setBulkQueue((prev) => [...prev, op]);
    setBulkFeedback(`Añadido a la cola: ${describeBulkOperation(op)}`);
    setBulkAddPlayerId('');
    setBulkDropPlayerId('');
  };

  const handleApplySingleWaiverNow = () => {
    const op = buildPendingWaiverOp();
    if (!op) return;
    setBulkUndoSnapshot(cloneFantasyLeagueState(leagueState));
    const opsToRun = [...bulkQueue, op];
    commitLeagueState((prev) => simulateLeagueStateWithOperations(prev, opsToRun));
    setBulkQueue([]);
    setBulkAddPlayerId('');
    setBulkDropPlayerId('');
    const summary = describeBulkOperation(op);
    setBulkFeedback(`Guardado permanentemente: ${summary}`);
    onActionBanner(
      opsToRun.length > 1
        ? `Lote de ${opsToRun.length} movimientos guardado en la liga (${summary}).`
        : `Movimiento guardado en la liga: ${summary}.`
    );
  };

  const resolveBulkTeamFromText = (rawTeamName: string): string | null => {
    const norm = normalizeSearchText(rawTeamName);
    if (!norm) return null;
    const myNorm = normalizeSearchText(leagueState.myTeamName || 'mi equipo');
    if (norm === 'mi equipo' || norm === 'mio' || norm === myNorm || myNorm.includes(norm)) {
      return MY_TEAM_BULK_ID;
    }
    const rivalMatch = norm.match(/^(?:rival|equipo|team)\s*(\d{1,2})$/);
    if (rivalMatch) {
      return `team_${Number(rivalMatch[1])}`;
    }
    for (const tKey of rivalSlotKeys) {
      const labelNorm = normalizeSearchText(getRivalDisplayName(tKey));
      if (labelNorm === norm || labelNorm.includes(norm)) {
        return tKey;
      }
    }
    return null;
  };

  const findSinglePlayerByTextFragment = (fragment: string): PlayerSummary | null => {
    const cleaned = fragment.replace(/^[+-]\s*/, '').trim();
    if (!cleaned) return null;
    const parsed = parseCopiedEspnTextToPlayers(cleaned, effectivePlayers, 1);
    if (parsed.length > 0) return parsed[0].player;
    const norm = normalizeSearchText(cleaned);
    const direct = effectivePlayers.find((p) => normalizeSearchText(p.name) === norm);
    if (direct) return direct;
    return effectivePlayers.find((p) => normalizeSearchText(p.name).includes(norm)) || null;
  };

  const handleParseBulkBatchText = () => {
    const lines = bulkBatchText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      setBulkFeedback(
        'Escribe al menos una línea con movimientos (ej: Rival 1: +Jugador / -Jugador).'
      );
      return;
    }
    const createdOps: BulkOperation[] = [];
    const skippedLines: string[] = [];

    for (const line of lines) {
      let targetTeamId = bulkTeamId;
      let expr = line;
      const colonIdx = line.indexOf(':');
      if (colonIdx > 0) {
        const teamPart = line.slice(0, colonIdx).trim();
        const resolvedTeam = resolveBulkTeamFromText(teamPart);
        if (resolvedTeam) {
          targetTeamId = resolvedTeam;
          expr = line.slice(colonIdx + 1).trim();
        }
      }

      const tokens = expr
        .split(/[/,;]+|\s+por\s+|\s+x\s+/i)
        .map((t) => t.trim())
        .filter(Boolean);

      let addId: string | undefined;
      let dropId: string | undefined;
      for (const tok of tokens) {
        if (tok.startsWith('+') || /^alta\s+/i.test(tok) || /^ficha\s+/i.test(tok)) {
          const p = findSinglePlayerByTextFragment(tok.replace(/^(alta|ficha)\s+/i, '+'));
          if (p) addId = p.id;
        } else if (
          tok.startsWith('-') ||
          tok.startsWith('−') ||
          /^corta\s+/i.test(tok) ||
          /^baja\s+/i.test(tok)
        ) {
          const p = findSinglePlayerByTextFragment(tok.replace(/^(corta|baja)\s+/i, '-'));
          if (p) dropId = p.id;
        } else {
          const p = findSinglePlayerByTextFragment(tok);
          if (p) {
            if (!addId) addId = p.id;
            else if (!dropId) dropId = p.id;
          }
        }
      }

      if (addId && dropId && addId !== dropId) {
        createdOps.push({
          id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          kind: 'waiver_move',
          teamId: targetTeamId,
          action: 'swap',
          addPlayerId: addId,
          dropPlayerId: dropId,
        });
      } else if (addId) {
        createdOps.push({
          id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          kind: 'waiver_move',
          teamId: targetTeamId,
          action: 'add',
          addPlayerId: addId,
        });
      } else if (dropId) {
        createdOps.push({
          id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          kind: 'waiver_move',
          teamId: targetTeamId,
          action: 'drop',
          dropPlayerId: dropId,
        });
      } else {
        skippedLines.push(line);
      }
    }

    if (createdOps.length === 0) {
      setBulkFeedback(
        'No se pudo reconocer ningún jugador. Usa el formato "Rival 1: +Nombre Jugador / -Nombre Cortado".'
      );
      return;
    }

    setBulkQueue((prev) => [...prev, ...createdOps]);
    setBulkBatchText('');
    setBulkBatchTextOpen(false);
    setBulkFeedback(
      `Encolados ${createdOps.length} movimientos correctamente.${
        skippedLines.length > 0 ? ` (${skippedLines.length} línea(s) no reconocidas)` : ''
      }`
    );
  };

  const buildPendingTradeOp = (): BulkOperation | null => {
    if (bulkTradeTeamA === bulkTradeTeamB) {
      setBulkFeedback('Elige dos equipos distintos para ejecutar el traspaso.');
      return null;
    }
    if (bulkTradeFromAIds.length === 0 || bulkTradeFromBIds.length === 0) {
      setBulkFeedback('Selecciona al menos un jugador en cada bando del traspaso.');
      return null;
    }
    return {
      id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      kind: 'team_trade',
      teamAId: bulkTradeTeamA,
      teamBId: bulkTradeTeamB,
      fromAPlayerIds: [...bulkTradeFromAIds],
      fromBPlayerIds: [...bulkTradeFromBIds],
      extraDropAIds: [...bulkTradeExtraDropAIds],
      extraDropBIds: [...bulkTradeExtraDropBIds],
    };
  };

  const resetBulkTradeSelections = () => {
    setBulkTradeFromAIds([]);
    setBulkTradeFromBIds([]);
    setBulkTradeExtraDropAIds([]);
    setBulkTradeExtraDropBIds([]);
  };

  const handleEnqueueTeamTrade = () => {
    const op = buildPendingTradeOp();
    if (!op) return;
    setBulkQueue((prev) => [...prev, op]);
    resetBulkTradeSelections();
    setBulkFeedback(`Traspaso añadido a la cola: ${describeBulkOperation(op)}`);
  };

  const handleApplyTeamTradeNow = () => {
    const op = buildPendingTradeOp();
    if (!op) return;
    setBulkUndoSnapshot(cloneFantasyLeagueState(leagueState));
    const opsToRun = [...bulkQueue, op];
    commitLeagueState((prev) => simulateLeagueStateWithOperations(prev, opsToRun));
    setBulkQueue([]);
    resetBulkTradeSelections();
    const summary = describeBulkOperation(op);
    setBulkFeedback(`Traspaso ejecutado y guardado: ${summary}`);
    onActionBanner(
      opsToRun.length > 1
        ? `Lote de ${opsToRun.length} movimientos (incluido trade) guardado en la liga.`
        : `Traspaso ejecutado y guardado permanentemente: ${summary}.`
    );
  };

  const handleApplyBulkQueue = () => {
    if (bulkQueue.length === 0) return;
    const count = bulkQueue.length;
    setBulkUndoSnapshot(cloneFantasyLeagueState(leagueState));
    const snapshotOps = [...bulkQueue];
    commitLeagueState((prev) => simulateLeagueStateWithOperations(prev, snapshotOps));
    setBulkQueue([]);
    setBulkAddPlayerId('');
    setBulkDropPlayerId('');
    resetBulkTradeSelections();
    setBulkFeedback(`Lote completo de ${count} cambios aplicado y guardado en la liga.`);
    onActionBanner(`Lote masivo de ${count} cambios en plantillas guardado permanentemente.`);
  };

  const handleUndoLastBulkBatch = () => {
    if (!bulkUndoSnapshot) return;
    const restored = cloneFantasyLeagueState(bulkUndoSnapshot);
    commitLeagueState(() => restored);
    setBulkUndoSnapshot(null);
    setBulkFeedback('Se ha revertido el último lote de movimientos masivos.');
    onActionBanner('Último lote de cambios masivos deshecho correctamente.');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
          <button
            type="button"
            onClick={() => {
              setBulkSubMode('waiver');
              setBulkFeedback(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              bulkSubMode === 'waiver'
                ? 'bg-orange-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Altas, Cortes y Waivers en Serie</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setBulkSubMode('trade');
              setBulkFeedback(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              bulkSubMode === 'trade'
                ? 'bg-orange-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>Traspaso Directo (Rival ↔ Rival / Mío)</span>
          </button>
        </div>

        {bulkUndoSnapshot && (
          <button
            type="button"
            onClick={handleUndoLastBulkBatch}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-500/15 border border-amber-500/40 hover:bg-amber-500/25 text-amber-200 rounded-lg transition-colors self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Deshacer último lote guardado</span>
          </button>
        )}
      </div>

      {bulkFeedback && (
        <div className="px-3 py-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-xs text-emerald-300 flex items-center justify-between gap-2">
          <span>{bulkFeedback}</span>
          <button
            type="button"
            onClick={() => setBulkFeedback(null)}
            className="text-slate-400 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* MODE A: WAIVERS / ALTAS & CORTES EN SERIE */}
      {bulkSubMode === 'waiver' && (
        <div className="space-y-4">
          <div className="p-3.5 bg-[#0B1120] border border-[#1E293B] rounded-lg space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 font-medium block">
                  Equipo afectado
                </label>
                <select
                  value={bulkTeamId}
                  onChange={(e) => {
                    setBulkTeamId(e.target.value);
                    setBulkDropPlayerId('');
                    setBulkFeedback(null);
                  }}
                  className="w-full px-3 py-2 text-xs bg-[#131C2E] border border-[#1E293B] rounded-lg text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                >
                  {bulkAllTeamOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.isMine ? `★ ${opt.label}` : opt.label} ({opt.count} jug.)
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 font-medium block">
                  Tipo de movimiento
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg">
                  {(
                    [
                      { id: 'swap', label: 'Ficho + Corto' },
                      { id: 'add', label: 'Solo Ficho (+)' },
                      { id: 'drop', label: 'Solo Corto (−)' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBulkWaiverAction(opt.id)}
                      className={`py-1.5 px-2 text-[11px] font-semibold rounded transition-colors ${
                        bulkWaiverAction === opt.id
                          ? 'bg-orange-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div
              className={`grid grid-cols-1 ${
                bulkWaiverAction === 'swap' ? 'lg:grid-cols-2' : ''
              } gap-3`}
            >
              {/* DROP PICKER */}
              {bulkWaiverAction !== 'add' && (
                <div className="p-3 bg-[#131C2E] border border-[#1E293B] rounded-lg space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-rose-300 flex items-center gap-1.5">
                      <UserMinus className="w-3.5 h-3.5" />
                      <span>Jugador a cortar de {getBulkTeamLabel(bulkTeamId)}</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {bulkSelectedTeamRosterItems.length} en plantilla
                    </span>
                  </div>
                  {bulkSelectedTeamRosterItems.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3">
                      Este equipo aún no tiene jugadores cargados. Usa &quot;Solo Ficho (+)&quot; o cárgale jugadores en Equipos Rivales.
                    </p>
                  ) : (
                    <div className="max-h-44 overflow-y-auto divide-y divide-[#1E293B]/60 border border-[#1E293B] rounded bg-[#0B1120]">
                      {bulkSelectedTeamRosterItems.map((item) => {
                        const selected = bulkDropPlayerId === item.player.id;
                        return (
                          <button
                            key={item.player.id}
                            type="button"
                            onClick={() =>
                              setBulkDropPlayerId(selected ? '' : item.player.id)
                            }
                            className={`w-full px-2.5 py-1.5 flex items-center justify-between text-xs text-left transition-colors ${
                              selected
                                ? 'bg-rose-500/20 text-rose-200'
                                : 'hover:bg-[#182338] text-slate-200'
                            }`}
                          >
                            <span className="truncate font-medium">
                              {item.player.name}{' '}
                              <span className="text-slate-400 font-mono text-[11px]">
                                ({item.player.teamAbbr})
                              </span>
                            </span>
                            <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0 ml-2">
                              {item.stats.seasonAvgFpts.toFixed(1)}/PJ ·{' '}
                              {selected ? 'CORTAR ✓' : 'Elegir'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* ADD PICKER */}
              {bulkWaiverAction !== 'drop' && (
                <div className="p-3 bg-[#131C2E] border border-[#1E293B] rounded-lg space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-emerald-300 flex items-center gap-1.5">
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Jugador que ficha {getBulkTeamLabel(bulkTeamId)}</span>
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bulkIncludeOwnedInSearch}
                        onChange={(e) => setBulkIncludeOwnedInSearch(e.target.checked)}
                        className="rounded border-slate-600 bg-[#0B1120] text-orange-500"
                      />
                      <span>Incluir ya fichados</span>
                    </label>
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={bulkSearchQuery}
                      onChange={(e) => setBulkSearchQuery(e.target.value)}
                      placeholder="Buscar agente libre por nombre o equipo..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#0B1120] border border-[#1E293B] rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                    />
                  </div>

                  <div className="max-h-36 overflow-y-auto divide-y divide-[#1E293B]/60 border border-[#1E293B] rounded bg-[#0B1120]">
                    {bulkFilteredAddCandidates.map((item) => {
                      const selected = bulkAddPlayerId === item.player.id;
                      const owner = simOwnerByPlayerId.get(item.player.id);
                      return (
                        <button
                          key={item.player.id}
                          type="button"
                          onClick={() =>
                            setBulkAddPlayerId(selected ? '' : item.player.id)
                          }
                          className={`w-full px-2.5 py-1.5 flex items-center justify-between text-xs text-left transition-colors ${
                            selected
                              ? 'bg-emerald-500/20 text-emerald-200'
                              : 'hover:bg-[#182338] text-slate-200'
                          }`}
                        >
                          <span className="truncate font-medium">
                            {item.player.name}{' '}
                            <span className="text-slate-400 font-mono text-[11px]">
                              ({item.player.teamAbbr})
                            </span>
                            {owner && (
                              <span className="text-amber-300 text-[10px] ml-1.5">
                                [{owner.teamName}]
                              </span>
                            )}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0 ml-2">
                            {item.stats.seasonAvgFpts.toFixed(1)}/PJ ·{' '}
                            {selected ? 'FICHA ✓' : 'Elegir'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Selected Preview & Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E293B]">
              <div className="text-xs text-slate-300">
                {bulkWaiverAction !== 'add' && (
                  <span>
                    Corta:{' '}
                    <strong className="text-rose-300">
                      {bulkDropPlayerId
                        ? playersById.get(bulkDropPlayerId)?.name
                        : 'Pendiente'}
                    </strong>
                  </span>
                )}
                {bulkWaiverAction === 'swap' && (
                  <span className="mx-2 text-slate-500">→</span>
                )}
                {bulkWaiverAction !== 'drop' && (
                  <span>
                    Ficha:{' '}
                    <strong className="text-emerald-300">
                      {bulkAddPlayerId
                        ? playersById.get(bulkAddPlayerId)?.name
                        : 'Pendiente'}
                    </strong>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkBatchTextOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#131C2E] border border-[#1E293B] hover:border-slate-500 text-slate-200 rounded-lg transition-colors"
                >
                  <ClipboardPaste className="w-3.5 h-3.5 text-orange-400" />
                  <span>
                    {bulkBatchTextOpen ? 'Ocultar pegado rápido' : 'Pegar lote por texto'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleEnqueueWaiverMove}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#131C2E] border border-orange-500/50 hover:bg-orange-500/15 text-orange-300 rounded-lg transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Añadir a la cola</span>
                </button>
                <button
                  type="button"
                  onClick={handleApplySingleWaiverNow}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-slate-950 rounded-lg transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Aplicar ahora</span>
                </button>
              </div>
            </div>

            {bulkBatchTextOpen && (
              <div className="p-3 bg-[#131C2E] border border-[#1E293B] rounded-lg space-y-2">
                <p className="text-xs text-slate-400">
                  Escribe un movimiento por línea con el formato{' '}
                  <code className="text-orange-300">Equipo: +Fichaje / -Corte</code> (si omites el equipo, se aplica a{' '}
                  <strong className="text-slate-200">{getBulkTeamLabel(bulkTeamId)}</strong>):
                </p>
                <textarea
                  rows={3}
                  value={bulkBatchText}
                  onChange={(e) => setBulkBatchText(e.target.value)}
                  placeholder={`Rival 1: +Payton Pritchard / -Marcus Smart\nMi Equipo: +Trey Murphy III / -Cole Anthony`}
                  className="w-full p-2.5 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 font-mono focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleParseBulkBatchText}
                    className="px-3.5 py-1.5 text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-slate-950 rounded-lg transition-colors"
                  >
                    Detectar y encolar movimientos
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE B: DIRECT TEAM-TO-TEAM TRADE (RIVAL <-> RIVAL OR MY TEAM <-> RIVAL) */}
      {bulkSubMode === 'trade' && (
        <div className="space-y-4">
          <div className="p-3.5 bg-[#0B1120] border border-[#1E293B] rounded-lg space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 font-medium block">
                  Equipo A (entrega jugadores)
                </label>
                <select
                  value={bulkTradeTeamA}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === bulkTradeTeamB) {
                      const alt = bulkAllTeamOptions.find((o) => o.id !== val);
                      if (alt) setBulkTradeTeamB(alt.id);
                    }
                    setBulkTradeTeamA(val);
                    setBulkTradeFromAIds([]);
                    setBulkTradeExtraDropAIds([]);
                  }}
                  className="w-full px-3 py-2 text-xs bg-[#131C2E] border border-[#1E293B] rounded-lg text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                >
                  {bulkAllTeamOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.isMine ? `★ ${opt.label}` : opt.label} ({opt.count} jug.)
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 font-medium block">
                  Equipo B (entrega jugadores)
                </label>
                <select
                  value={bulkTradeTeamB}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === bulkTradeTeamA) {
                      const alt = bulkAllTeamOptions.find((o) => o.id !== val);
                      if (alt) setBulkTradeTeamA(alt.id);
                    }
                    setBulkTradeTeamB(val);
                    setBulkTradeFromBIds([]);
                    setBulkTradeExtraDropBIds([]);
                  }}
                  className="w-full px-3 py-2 text-xs bg-[#131C2E] border border-[#1E293B] rounded-lg text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                >
                  {bulkAllTeamOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.isMine ? `★ ${opt.label}` : opt.label} ({opt.count} jug.)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {/* Team A Roster Checklist */}
              <div className="p-3 bg-[#131C2E] border border-[#1E293B] rounded-lg space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-orange-300">
                    {getBulkTeamLabel(bulkTradeTeamA)} entrega:
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {bulkTradeFromAIds.length} sel.
                  </span>
                </div>
                {bulkTradeTeamAItems.length === 0 ? (
                  <div className="text-xs text-slate-500 py-3 space-y-1.5">
                    <p>Este equipo no tiene plantilla cargada todavía.</p>
                    <button
                      type="button"
                      onClick={() => {
                        if (bulkTradeTeamA === MY_TEAM_BULK_ID) {
                          onJumpToTeamEditor('my_team');
                        } else {
                          onJumpToTeamEditor('rivals_manager', bulkTradeTeamA);
                        }
                      }}
                      className="text-orange-400 hover:underline font-medium"
                    >
                      Ir a cargar plantilla →
                    </button>
                  </div>
                ) : (
                  <div className="max-h-48 overflow-y-auto divide-y divide-[#1E293B]/60 border border-[#1E293B] rounded bg-[#0B1120]">
                    {bulkTradeTeamAItems.map((item) => {
                      const checked = bulkTradeFromAIds.includes(item.player.id);
                      const extraDropped = bulkTradeExtraDropAIds.includes(item.player.id);
                      return (
                        <div
                          key={item.player.id}
                          className={`px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs ${
                            checked
                              ? 'bg-orange-500/15'
                              : extraDropped
                              ? 'bg-rose-500/15'
                              : 'hover:bg-[#182338]'
                          }`}
                        >
                          <label className="flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setBulkTradeFromAIds((prev) => [...prev, item.player.id]);
                                  setBulkTradeExtraDropAIds((prev) =>
                                    prev.filter((id) => id !== item.player.id)
                                  );
                                } else {
                                  setBulkTradeFromAIds((prev) =>
                                    prev.filter((id) => id !== item.player.id)
                                  );
                                }
                              }}
                              className="rounded border-slate-600 bg-[#0B1120] text-orange-500"
                            />
                            <span className="truncate text-slate-200 font-medium">
                              {item.player.name}{' '}
                              <span className="text-slate-400 font-mono text-[11px]">
                                ({item.player.teamAbbr} · {item.stats.seasonAvgFpts.toFixed(1)})
                              </span>
                            </span>
                          </label>
                          {!checked && (
                            <button
                              type="button"
                              title="Marcar corte sobrante tras el trade"
                              onClick={() =>
                                setBulkTradeExtraDropAIds((prev) =>
                                  prev.includes(item.player.id)
                                    ? prev.filter((id) => id !== item.player.id)
                                    : [...prev, item.player.id]
                                )
                              }
                              className={`text-[10px] px-1.5 py-0.5 rounded border shrink-0 ${
                                extraDropped
                                  ? 'bg-rose-500/30 border-rose-500/50 text-rose-200'
                                  : 'border-[#1E293B] text-slate-400 hover:text-rose-300'
                              }`}
                            >
                              {extraDropped ? 'Corta ✓' : 'Cortar'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Team B Roster Checklist */}
              <div className="p-3 bg-[#131C2E] border border-[#1E293B] rounded-lg space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-cyan-300">
                    {getBulkTeamLabel(bulkTradeTeamB)} entrega:
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {bulkTradeFromBIds.length} sel.
                  </span>
                </div>
                {bulkTradeTeamBItems.length === 0 ? (
                  <div className="text-xs text-slate-500 py-3 space-y-1.5">
                    <p>Este equipo no tiene plantilla cargada todavía.</p>
                    <button
                      type="button"
                      onClick={() => {
                        if (bulkTradeTeamB === MY_TEAM_BULK_ID) {
                          onJumpToTeamEditor('my_team');
                        } else {
                          onJumpToTeamEditor('rivals_manager', bulkTradeTeamB);
                        }
                      }}
                      className="text-orange-400 hover:underline font-medium"
                    >
                      Ir a cargar plantilla →
                    </button>
                  </div>
                ) : (
                  <div className="max-h-48 overflow-y-auto divide-y divide-[#1E293B]/60 border border-[#1E293B] rounded bg-[#0B1120]">
                    {bulkTradeTeamBItems.map((item) => {
                      const checked = bulkTradeFromBIds.includes(item.player.id);
                      const extraDropped = bulkTradeExtraDropBIds.includes(item.player.id);
                      return (
                        <div
                          key={item.player.id}
                          className={`px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs ${
                            checked
                              ? 'bg-cyan-500/15'
                              : extraDropped
                              ? 'bg-rose-500/15'
                              : 'hover:bg-[#182338]'
                          }`}
                        >
                          <label className="flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setBulkTradeFromBIds((prev) => [...prev, item.player.id]);
                                  setBulkTradeExtraDropBIds((prev) =>
                                    prev.filter((id) => id !== item.player.id)
                                  );
                                } else {
                                  setBulkTradeFromBIds((prev) =>
                                    prev.filter((id) => id !== item.player.id)
                                  );
                                }
                              }}
                              className="rounded border-slate-600 bg-[#0B1120] text-orange-500"
                            />
                            <span className="truncate text-slate-200 font-medium">
                              {item.player.name}{' '}
                              <span className="text-slate-400 font-mono text-[11px]">
                                ({item.player.teamAbbr} · {item.stats.seasonAvgFpts.toFixed(1)})
                              </span>
                            </span>
                          </label>
                          {!checked && (
                            <button
                              type="button"
                              title="Marcar corte sobrante tras el trade"
                              onClick={() =>
                                setBulkTradeExtraDropBIds((prev) =>
                                  prev.includes(item.player.id)
                                    ? prev.filter((id) => id !== item.player.id)
                                    : [...prev, item.player.id]
                                )
                              }
                              className={`text-[10px] px-1.5 py-0.5 rounded border shrink-0 ${
                                extraDropped
                                  ? 'bg-rose-500/30 border-rose-500/50 text-rose-200'
                                  : 'border-[#1E293B] text-slate-400 hover:text-rose-300'
                              }`}
                            >
                              {extraDropped ? 'Corta ✓' : 'Cortar'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Balance Preview & Trade Actions */}
            <div className="pt-2.5 border-t border-[#1E293B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-300 space-y-0.5 font-mono tabular-nums">
                <div>
                  <span className="text-orange-300">{getBulkTeamLabel(bulkTradeTeamA)}</span>{' '}
                  entrega <strong>{bulkTradeSummary.sumAvgA.toFixed(1)}</strong> FPTS/PJ (Δ{' '}
                  <span
                    className={
                      bulkTradeSummary.deltaA >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }
                  >
                    {bulkTradeSummary.deltaA >= 0 ? '+' : ''}
                    {bulkTradeSummary.deltaA.toFixed(1)}
                  </span>
                  ) ·{' '}
                  <span className="text-cyan-300">{getBulkTeamLabel(bulkTradeTeamB)}</span>{' '}
                  entrega <strong>{bulkTradeSummary.sumAvgB.toFixed(1)}</strong> FPTS/PJ
                </div>
                <div className="text-[11px] text-slate-400 font-sans">
                  Balance contratos: {getBulkTeamLabel(bulkTradeTeamA)} (
                  {bulkTradeSummary.contractDeltaA >= 0 ? '+' : ''}
                  {bulkTradeSummary.contractDeltaA}) · {getBulkTeamLabel(bulkTradeTeamB)} (
                  {bulkTradeSummary.contractDeltaB >= 0 ? '+' : ''}
                  {bulkTradeSummary.contractDeltaB})
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleEnqueueTeamTrade}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#131C2E] border border-orange-500/50 hover:bg-orange-500/15 text-orange-300 rounded-lg transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Añadir trade a la cola</span>
                </button>
                <button
                  type="button"
                  onClick={handleApplyTeamTradeNow}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-slate-950 rounded-lg transition-colors"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>Ejecutar traspaso ahora</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* QUEUE PREVIEW & ATOMIC COMMIT BAR */}
      <div className="p-3.5 bg-[#0B1120] border border-[#1E293B] rounded-lg space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-200">
            Cola de cambios pendientes ({bulkQueue.length})
          </span>
          <div className="flex items-center gap-2">
            {bulkQueue.length > 0 && (
              <button
                type="button"
                onClick={() => setBulkQueue([])}
                className="text-xs text-rose-400 hover:text-rose-300"
              >
                Vaciar cola
              </button>
            )}
            <button
              type="button"
              disabled={bulkQueue.length === 0}
              onClick={handleApplyBulkQueue}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 rounded-lg transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Aplicar Lote Completo ({bulkQueue.length})</span>
            </button>
          </div>
        </div>

        {bulkQueue.length === 0 ? (
          <p className="text-xs text-slate-500">
            No hay operaciones en cola. Puedes aplicar movimientos uno a uno con &quot;Aplicar ahora&quot; o apilar varios en la cola (waivers + traspasos) para confirmarlos todos de golpe.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {bulkQueue.map((op, idx) => (
              <div
                key={op.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#131C2E] border border-[#1E293B] rounded text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-300 border border-orange-500/30 shrink-0">
                    {op.kind === 'team_trade'
                      ? 'TRADE'
                      : op.action === 'swap'
                      ? 'SWAP'
                      : op.action === 'add'
                      ? 'ALTA'
                      : 'CORTE'}
                  </span>
                  <span className="text-slate-200 truncate">
                    #{idx + 1} · {describeBulkOperation(op)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setBulkQueue((prev) => prev.filter((item) => item.id !== op.id))
                  }
                  title="Quitar de la cola"
                  className="text-slate-400 hover:text-rose-400 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
