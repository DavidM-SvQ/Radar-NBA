import 'dotenv/config';
import { backfillOpticalTrackingSnapshot } from '../src/server/nbaAdvancedStatsService.ts';

async function main() {
  const startedAt = Date.now();
  console.log('[RadarNBA Tracking] Consultando capas ópticas de NBA.com (SpeedDistance, Possessions, CatchShoot)...');

  const res = await backfillOpticalTrackingSnapshot('2026-27');
  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  const c = res.coverage;

  console.log(`[RadarNBA Tracking] Resultado tras ${elapsedSec}s:`);
  console.log(`  - SpeedDistance (Millas/36): ${c.playerSpeedDistance}/${c.playersTotal} jugadores · ${c.teamSpeedDistance}/${c.teamsTotal} equipos`);
  console.log(`  - Velocidad media (Vel. mph): ${c.playerAvgSpeed}/${c.playersTotal} jugadores · ${c.teamAvgSpeed}/${c.teamsTotal} equipos`);
  console.log(`  - Possessions (Tiempo posesión): ${c.playerPossessions}/${c.playersTotal} jugadores`);
  console.log(`  - Catch & Shoot eFG%: ${c.playerCatchShoot}/${c.playersTotal} jugadores`);

  if (res.updated) {
    console.log(`[RadarNBA Tracking] Snapshots actualizados con éxito -> ${res.filePath} (+ nba-advanced-core.json.gz)`);
  } else {
    console.warn(
      '[RadarNBA Tracking] NBA.com no devolvió datos ópticos desde esta IP (posible bloqueo Akamai en IP de nube). No se modificaron los snapshots. Ejecuta `npm run sync:tracking` desde una conexión residencial.'
    );
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[RadarNBA Tracking] Error inesperado:', err);
  process.exit(1);
});
