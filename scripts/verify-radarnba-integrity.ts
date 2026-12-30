import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();

console.log('[RadarNBA Guard] Validando la integridad del proyecto RadarNBA...');

// 1. Verify metadata.json
const metadataPath = path.join(ROOT_DIR, 'metadata.json');
if (!fs.existsSync(metadataPath)) {
  console.error('[CRÍTICO - RadarNBA Guard] metadata.json no existe.');
  process.exit(1);
}

try {
  const meta = JSON.parse(fs.readFileSync(metadataPath, 'utf-8'));
  if (meta.name !== 'RadarNBA') {
    console.error(`[CRÍTICO - RadarNBA Guard] Nombre de la app alterado: "${meta.name}". Se requiere "RadarNBA".`);
    process.exit(1);
  }
} catch (e) {
  console.error('[CRÍTICO - RadarNBA Guard] Error al leer metadata.json:', e);
  process.exit(1);
}

// 2. Verify index.html
const indexPath = path.join(ROOT_DIR, 'index.html');
if (!fs.existsSync(indexPath)) {
  console.error('[CRÍTICO - RadarNBA Guard] index.html no existe.');
  process.exit(1);
}
const indexContent = fs.readFileSync(indexPath, 'utf-8');
if (!indexContent.includes('RadarNBA')) {
  console.error('[CRÍTICO - RadarNBA Guard] index.html ha perdido la referencia a RadarNBA.');
  process.exit(1);
}

// 3. Verify core modules exist
const coreModules = [
  'src/App.tsx',
  'src/components/GuidedHomeView.tsx',
  'src/components/AnomalyRadarView.tsx',
  'src/components/GameDayAnalyzerView.tsx',
  'src/components/HeadToHeadBattleView.tsx',
  'src/components/StreaksConsistencyView.tsx',
  'src/components/FantasyEspnAssistantView.tsx',
  'src/server/nbaDataService.ts',
];

for (const modPath of coreModules) {
  const fullPath = path.join(ROOT_DIR, modPath);
  if (!fs.existsSync(fullPath)) {
    console.error(`[CRÍTICO - RadarNBA Guard] Módulo protegido no encontrado: ${modPath}`);
    process.exit(1);
  }
}

// 4. Verify App.tsx keywords
const appContent = fs.readFileSync(path.join(ROOT_DIR, 'src/App.tsx'), 'utf-8');
const requiredAppKeywords = ['gameday', 'anomalies', 'streaks', 'duel', 'comparator', 'awards', 'milestones'];
for (const kw of requiredAppKeywords) {
  if (!appContent.includes(kw)) {
    console.error(`[CRÍTICO - RadarNBA Guard] src/App.tsx carece de la sección obligatoria "${kw}".`);
    process.exit(1);
  }
}

// 5. Anti-drift guard: modular snapshots must stay aligned between GitHub Actions CI & Vercel bundle
const workflowPath = path.join(ROOT_DIR, '.github/workflows/sync-nba-snapshot.yml');
const vercelEntryPath = path.join(ROOT_DIR, 'api/index.js');
const freshnessScriptPath = path.join(ROOT_DIR, 'scripts/verify-nba-snapshot-freshness.ts');

if (!fs.existsSync(workflowPath)) {
  console.error('[CRÍTICO - RadarNBA Guard] Falta el workflow .github/workflows/sync-nba-snapshot.yml.');
  process.exit(1);
}
if (!fs.existsSync(vercelEntryPath)) {
  console.error('[CRÍTICO - RadarNBA Guard] Falta el punto de entrada api/index.js.');
  process.exit(1);
}
if (!fs.existsSync(freshnessScriptPath)) {
  console.error('[CRÍTICO - RadarNBA Guard] Falta el verificador scripts/verify-nba-snapshot-freshness.ts.');
  process.exit(1);
}

const workflowContent = fs.readFileSync(workflowPath, 'utf-8');
const vercelEntryContent = fs.readFileSync(vercelEntryPath, 'utf-8');

const dailyModularSnapshots = [
  'nba-snapshot-2027.json.gz',
  'nba-bios.json.gz',
  'nba-advanced-core.json.gz',
  'nba-heroic-shots.json.gz',
  'nba-advanced-snapshot.json.gz',
  'nba-contracts-snapshot.json.gz',
  'nba-transactions-archive.json.gz',
];

for (const snapFile of dailyModularSnapshots) {
  if (!workflowContent.includes(snapFile)) {
    console.error(
      `[CRÍTICO - RadarNBA Guard] Desfase detectado: "${snapFile}" no está incluido en .github/workflows/sync-nba-snapshot.yml.`
    );
    process.exit(1);
  }
  if (!vercelEntryContent.includes(snapFile)) {
    console.error(
      `[CRÍTICO - RadarNBA Guard] Desfase detectado: "${snapFile}" no está trazado en api/index.js.`
    );
    process.exit(1);
  }
}

const archivedSeasonSnapshots = [
  'nba-snapshot-2026.json.gz',
  'nba-snapshot-2025.json.gz',
  'nba-snapshot-2024.json.gz',
];
for (const snapFile of archivedSeasonSnapshots) {
  if (!vercelEntryContent.includes(snapFile)) {
    console.error(
      `[CRÍTICO - RadarNBA Guard] Desfase detectado: el archivo histórico "${snapFile}" no está trazado en api/index.js.`
    );
    process.exit(1);
  }
}

if (!workflowContent.includes('verify-nba-snapshot-freshness.ts')) {
  console.error(
    '[CRÍTICO - RadarNBA Guard] .github/workflows/sync-nba-snapshot.yml debe ejecutar scripts/verify-nba-snapshot-freshness.ts tras la sincronización.'
  );
  process.exit(1);
}

// 6. Anti-drift guard: CSP SHA-256 hash of index.html inline theme script must stay aligned with src/server/apiApp.ts
const apiAppPath = path.join(ROOT_DIR, 'src/server/apiApp.ts');
if (!fs.existsSync(apiAppPath)) {
  console.error('[CRÍTICO - RadarNBA Guard] Falta src/server/apiApp.ts.');
  process.exit(1);
}
const apiAppContent = fs.readFileSync(apiAppPath, 'utf-8');
const inlineScriptMatch = indexContent.match(/<script>([\s\S]*?)<\/script>/);
if (!inlineScriptMatch) {
  console.error('[CRÍTICO - RadarNBA Guard] No se encontró el micro-script síncrono de tema en index.html.');
  process.exit(1);
}
const expectedScriptHash = `'sha256-${crypto.createHash('sha256').update(inlineScriptMatch[1], 'utf8').digest('base64')}'`;
if (!apiAppContent.includes(expectedScriptHash)) {
  console.error(
    `[CRÍTICO - RadarNBA Guard] Desfase CSP detectado: el hash SHA-256 del script de tema en index.html (${expectedScriptHash}) no coincide con THEME_BOOT_SCRIPT_CSP_HASH en src/server/apiApp.ts.`
  );
  process.exit(1);
}

console.log('[RadarNBA Guard] ✅ INTEGRIDAD VERIFICADA DE FORMA EXITOSA: RadarNBA está protegido e intacto (incluyendo paridad CI/Vercel de snapshots y hash CSP).');
process.exit(0);
