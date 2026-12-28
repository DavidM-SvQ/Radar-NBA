import type {
  CbaSeasonThresholds,
  TeamCapSheet,
  TeamSummary,
} from '../types/nba';
import {
  formatSalaryCompact,
  formatSalaryShort,
  getCbaTierVisualMeta,
} from './contractsClient';
import {
  buildTableSnapshotBlob,
  type SnapshotCellTone,
  type SnapshotKpiItem,
  type TableSnapshotRow,
} from './exportImageCard';
import type {
  SocialCardExportConfig,
  SocialExportFormat,
} from './exportSocialCard';
import {
  ROSTER_CONTRACT_SEASONS,
  type MergedRosterContractRow,
  type RosterContractSeasonKey,
  type TeamRosterContractMatrixSummary,
} from './teamRosterContractsEngine';

function formatYearCell(
  row: MergedRosterContractRow,
  season: RosterContractSeasonKey
): { text: string; subtext?: string; tone: SnapshotCellTone } {
  const cell = row.yearly[season];
  if (cell.salary === null) {
    return { text: '—', tone: 'muted' };
  }
  const amount = formatSalaryCompact(cell.salary);
  if (cell.option === 'PO') {
    return { text: amount, subtext: 'PO', tone: 'warning' };
  }
  if (cell.option === 'TO') {
    return { text: amount, subtext: 'TO', tone: 'sky' };
  }
  if (cell.option === 'TWO_WAY' || row.isTwoWay) {
    return { text: amount, subtext: '2W', tone: 'muted' };
  }
  return {
    text: amount,
    tone: season === '2026-27' ? 'neutral' : 'neutral',
  };
}

function formatDurationLabel(row: MergedRosterContractRow): {
  text: string;
  subtext?: string;
  tone: SnapshotCellTone;
} {
  if (!row.hasContractData || row.yearsRemaining === null) {
    return { text: 'Sin dato', tone: 'muted' };
  }
  if (row.isTwoWay) {
    return { text: 'Two-Way', tone: 'muted' };
  }
  const yrLabel = row.yearsRemaining === 1 ? '1 año' : `${row.yearsRemaining} años`;
  if (row.isExpiring) {
    return { text: yrLabel, subtext: 'EXP 26-27', tone: 'negative' };
  }
  if (row.optionTags.length > 0) {
    const tagSummary = row.optionTags
      .map((t) => `${t.code} ${t.shortSeason}`)
      .join(' · ');
    return {
      text: yrLabel,
      subtext: tagSummary,
      tone: row.hasPlayerOption ? 'warning' : 'sky',
    };
  }
  return { text: yrLabel, tone: 'neutral' };
}

export async function buildTeamRosterContractsPng(params: {
  team: TeamSummary;
  teamCapSheet: TeamCapSheet | null;
  thresholds: CbaSeasonThresholds | null;
  visibleRows: MergedRosterContractRow[];
  summary: TeamRosterContractMatrixSummary;
  filterLabel: string;
}): Promise<{ blob: Blob; filename: string }> {
  const { team, teamCapSheet, thresholds, visibleRows, summary, filterLabel } = params;
  const tierMeta = teamCapSheet ? getCbaTierVisualMeta(teamCapSheet.cbaTier) : null;

  const kpis: SnapshotKpiItem[] = [];
  if (teamCapSheet) {
    kpis.push({
      label: 'Masa salarial 26-27',
      value: formatSalaryCompact(teamCapSheet.activePayroll),
      sublabel: `${teamCapSheet.capPct.toFixed(0)}% del Cap`,
      tone: 'accent',
    });
    kpis.push({
      label: 'Situación CBA',
      value: tierMeta?.shortLabel || '—',
      sublabel:
        teamCapSheet.capSpace > 0
          ? `Cap +${formatSalaryCompact(teamCapSheet.capSpace)}`
          : teamCapSheet.distanceToSecondApron < 0
          ? `+${formatSalaryCompact(Math.abs(teamCapSheet.distanceToSecondApron))} sobre 2ºA`
          : `Margen 2ºA ${formatSalaryCompact(teamCapSheet.distanceToSecondApron)}`,
      tone:
        teamCapSheet.cbaTier === 'second_apron' || teamCapSheet.cbaTier === 'first_apron'
          ? 'negative'
          : teamCapSheet.cbaTier === 'luxury_tax'
          ? 'warning'
          : 'positive',
    });
  }
  kpis.push({
    label: 'Opciones PO / TO',
    value: `${summary.poPlayersCount} PO · ${summary.toPlayersCount} TO`,
    sublabel: `${summary.optionsPlayersCount} contratos con opción`,
    tone: 'warning',
  });
  kpis.push({
    label: 'Expirings / Two-Way',
    value: `${summary.expiringCount} EXP · ${summary.twoWayCount} 2W`,
    sublabel: `${summary.standardCount} estándar`,
    tone: summary.expiringCount >= 4 ? 'negative' : 'neutral',
  });

  const rows: TableSnapshotRow[] = visibleRows.slice(0, 20).map((r, idx) => ({
    rank: idx + 1,
    teamAbbr: team.abbreviation,
    entityName: r.name,
    entitySubtext: [
      r.jersey ? `#${r.jersey}` : null,
      r.position || null,
      r.age ? `${r.age}a` : null,
    ]
      .filter(Boolean)
      .join(' · '),
    cells: {
      nacMano: {
        text: `${r.countryFlagEmoji} ${r.countryShortLabelEs}`,
        subtext: r.shootingHandLabelEs,
        tone: r.shootingHand === 'L' ? 'sky' : 'neutral',
      },
      duracion: formatDurationLabel(r),
      s2627: formatYearCell(r, '2026-27'),
      s2728: formatYearCell(r, '2027-28'),
      s2829: formatYearCell(r, '2028-29'),
      s2930: formatYearCell(r, '2029-30'),
      total: {
        text:
          r.totalRemainingValue !== null
            ? formatSalaryCompact(r.totalRemainingValue)
            : '—',
        tone: 'neutral',
      },
    },
  }));

  // Totals footer row
  rows.push({
    rank: 'Σ',
    entityName: `Total comprometido ${team.abbreviation}`,
    entitySubtext: thresholds
      ? `Cap 26-27: ${formatSalaryCompact(thresholds.salaryCap)} · Tax: ${formatSalaryCompact(thresholds.luxuryTax)}`
      : 'Masa salarial proyectada por temporada',
    cells: {
      nacMano: {
        text: `${summary.internationalCount} int.`,
        subtext: `${summary.leftHandedCount} ${summary.leftHandedCount === 1 ? 'zurdo' : 'zurdos'}`,
        tone: 'muted',
      },
      duracion: { text: `${summary.totalPlayers} jug.`, tone: 'accent' },
      s2627: { text: formatSalaryCompact(summary.totalsBySeason['2026-27']), tone: 'accent' },
      s2728: { text: formatSalaryCompact(summary.totalsBySeason['2027-28']), tone: 'accent' },
      s2829: { text: formatSalaryCompact(summary.totalsBySeason['2028-29']), tone: 'accent' },
      s2930: { text: formatSalaryCompact(summary.totalsBySeason['2029-30']), tone: 'accent' },
      total: {
        text: formatSalaryCompact(
          ROSTER_CONTRACT_SEASONS.reduce((acc, s) => acc + summary.totalsBySeason[s], 0)
        ),
        tone: 'accent',
      },
    },
  });

  const verdict = teamCapSheet
    ? `${team.name} compromete ${formatSalaryCompact(teamCapSheet.activePayroll)} en 2026-27 (${tierMeta?.labelEs}), con ${summary.expiringCount} expirings y ${summary.poPlayersCount} Player Options / ${summary.toPlayersCount} Team Options.`
    : `Plantilla oficial de ${team.name} (${summary.totalPlayers} jugadores).`;

  return buildTableSnapshotBlob({
    filename: `radarnba-plantilla-salarios-${team.abbreviation.toLowerCase()}-2026-30.png`,
    categoryTag: `PLANTILLA Y CONTRATOS CBA · ${team.abbreviation}`,
    title: `${team.name} · Salarios y Opciones 2026–2030`,
    subtitle: `Vista: ${filterLabel} · PO = Player Option · TO = Team Option · EXP = Expiring 26-27 · 2W = Two-Way`,
    entityColumnLabel: 'Jugador',
    entityColumnWeight: 1.65,
    showRank: true,
    kpis,
    columns: [
      { key: 'nacMano', label: 'Nac. / Mano', align: 'left', widthWeight: 1.1 },
      { key: 'duracion', label: 'Duración', align: 'left', widthWeight: 1.1 },
      { key: 's2627', label: '26-27', align: 'right', widthWeight: 0.85 },
      { key: 's2728', label: '27-28', align: 'right', widthWeight: 0.85 },
      { key: 's2829', label: '28-29', align: 'right', widthWeight: 0.85 },
      { key: 's2930', label: '29-30', align: 'right', widthWeight: 0.85 },
      { key: 'total', label: 'Total', align: 'right', widthWeight: 0.9 },
    ],
    rows,
    editorialVerdict: verdict,
    editorialVerdictTone: 'accent',
    footerNote: `RadarNBA · Hoja salarial plurianual ${team.abbreviation} (2026-27 a 2029-30).`,
  });
}

export function buildTeamRosterContractsSocialConfig(params: {
  team: TeamSummary;
  teamCapSheet: TeamCapSheet | null;
  visibleRows: MergedRosterContractRow[];
  summary: TeamRosterContractMatrixSummary;
  format: SocialExportFormat;
}): SocialCardExportConfig {
  const { team, teamCapSheet, visibleRows, summary, format } = params;
  const tierMeta = teamCapSheet ? getCbaTierVisualMeta(teamCapSheet.cbaTier) : null;
  const maxRows = format === '9:16' ? 12 : 10;

  return {
    format,
    filename: `radarnba-salarios-${team.abbreviation.toLowerCase()}-${format.replace(':', 'x')}.png`,
    kicker: `NÓMINA Y CONTRATOS · ${team.abbreviation} · 2026–2030`,
    title: `${team.name} · Hoja Salarial`,
    subtitle: `Salarios 2026-27, duración restante y cláusulas Player Option (PO) / Team Option (TO)`,
    highlightLeft: {
      label: 'Masa salarial 2026-27',
      value: teamCapSheet ? formatSalaryCompact(teamCapSheet.activePayroll) : '—',
      sub: tierMeta
        ? `${tierMeta.labelEs} · ${teamCapSheet?.capPct.toFixed(0)}% Cap`
        : `${summary.totalPlayers} jugadores`,
      color: tierMeta?.accentHex || '#FB923C',
    },
    highlightRight: {
      label: 'Opciones y Expirings',
      value: `${summary.poPlayersCount} PO · ${summary.toPlayersCount} TO`,
      sub: `${summary.expiringCount} Expirings 26-27 · ${summary.twoWayCount} Two-Way`,
      color: '#FBBF24',
    },
    rows: visibleRows.slice(0, maxRows).map((r, idx) => {
      const optPart =
        r.optionTags.length > 0
          ? r.optionTags.map((t) => `${t.code} ${t.shortSeason}`).join(', ')
          : r.isExpiring
          ? 'Expiring 26-27'
          : r.isTwoWay
          ? 'Contrato Two-Way'
          : 'Garantizado';
      const yrsPart =
        r.yearsRemaining !== null
          ? r.yearsRemaining === 1
            ? '1 año'
            : `${r.yearsRemaining} años`
          : 'Sin dato';
      return {
        rank: `#${idx + 1}`,
        teamAbbr: team.abbreviation,
        label: r.name,
        sublabel: `${r.countryFlagEmoji} ${r.countryShortLabelEs} · ${r.shootingHandLabelEs} · ${yrsPart} · ${optPart}`,
        primaryValue: r.salary2627 !== null ? formatSalaryShort(r.salary2627) : '—',
        secondaryValue:
          r.totalRemainingValue !== null
            ? `Total ${formatSalaryCompact(r.totalRemainingValue)}`
            : undefined,
        accent: r.hasPlayerOption
          ? 'amber'
          : r.hasTeamOption
          ? 'sky'
          : r.isExpiring
          ? 'rose'
          : 'neutral',
      };
    }),
    editorialVerdict: teamCapSheet
      ? `${team.abbreviation}: ${formatSalaryCompact(teamCapSheet.activePayroll)} en 26-27 (${tierMeta?.shortLabel}) · ${formatSalaryCompact(summary.totalsBySeason['2027-28'])} comprometidos en 27-28.`
      : undefined,
  };
}
