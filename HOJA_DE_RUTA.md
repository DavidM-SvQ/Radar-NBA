# Hoja de Ruta & Evolución de RadarNBA (Fusionada con Auditoría Integral)

Plan maestro permanente de arquitectura, analítica avanzada, rendimiento, diseño editorial y nuevas funcionalidades para la plataforma de seguimiento, juego y aprendizaje analítico de la NBA.

---

## Índice Rápido por Estado

- **A) En desarrollo**: *(Sin tareas en curso — listo para iniciar la siguiente fase prioritaria)*
- **B) Pendiente prioritario**: **Fase 22 — Previas Tácticas de Partidos Programados + "Termómetro de Favorito"**
- **C) Pendiente**:
  - **Nuevas funcionalidades y módulos**: Fases **23** (Central de Top 10 de Estadísticas y Quintetos por Tramo), **28** (Visibilidad y Radar de *Career High* en Progreso), **11** (Mi NBA Personalizada, Clasificación en Vivo, Cuadro Play-In/Playoffs y Exportación Avanzada), **24** (Laboratorio de Quintetos y Sinergias On/Off) y **25** (Minijuego Diario / Reto de Scouting NBA).
  - **Rendimiento, Arquitectura Técnica, Diseño Visual/UX y Flujos de Interacción**: Fases **10** (Virtualización 60 FPS, Web Workers, Compresión HTTP y Limpieza de Monolitos), **26** (Modularización de Mega-Componentes, Cliente SWR Unificado y Limpieza de Dependencias), **18** (Selector de Densidad, *Hover Preview Cards*, Columnas Fijas *Sticky* y Transiciones Suaves), **7** (Modo Claro / Tema Dual Completo), **27** (Atajos Globales de Teclado, Acciones Rápidas hacia Duelo 1v1 / Trade Machine e Historial Reciente en `Cmd+K`) y **19** (Modo Sin Spoilers Integral + Índice de Emoción del Partido — *al final de la lista*).
- **D) Ya finalizado**: Fases 1, 2, 3, 4, 5, 6, 8, 9, 12, 13, 14, 15, 16, **17 (17A + 17B + 17C)**, **Crónicas Tácticas Híbridas v2 (Partidos + Jornada + NBA Blueprint & Matchups 2026+)**, **Fase 20 (Mejores Jugadores de la Temporada en Equipos)** y **Fase 21 (Integración de Contrato y Draft en Fichas de Jugadores)**

---

## A) En desarrollo 🎨

*(Sin elementos activos en este momento — siguiente fase lista en el bloque prioritario.)*

---

## B) Pendiente prioritario 🚀

- **Fase 22: Previas Tácticas de Partidos Programados + "Termómetro de Favorito" (⏳)**:
  - Módulo dedicado para encuentros programados antes del salto inicial: cara a cara de *Four Factors*, estado de forma reciente (`L10`), rachas activas que se ponen en juego esa noche, enfrentamientos previos de la temporada (`H2H`), parte de bajas confirmadas con los jugadores que absorberán el *Usage %* vacante, duelos individuales clave y proyección estadística del cruce basada en ritmo (`Pace`) y `NetRtg` reciente.

---

## C) Pendiente ⏳

### 1. Nuevas Funcionalidades, Módulos Analíticos y Gamificación
- **Fase 23: Central de Top 10 en Estadísticas & Quintetos Ideales por Tramo (⏳)**:
  - Tablas rápidas, escaneables y exportables a PNG con el **Top 10 de la NBA** en +25 categorías estadísticas tradicionales, avanzadas, *Clutch*, *Hustle* y *Playtypes* (`PTS`, `REB`, `AST`, `STL`, `BLK`, `3PM`, `FG%`, `3P%`, `TS%`, `eFG%`, `GmSc`, `NetRtg`, `Deflections`, etc.), con filtros por conferencia, posición, mínimo de partidos y tramo temporal (*Temporada completa*, *Últimos 15 días*, *Últimos 7 días*), más generador automático de **Quintetos de la Semana / del Mes**.
- **Fase 28: Visibilidad y Radar de *Career High* en Progreso ("En Ritmo de Récord Personal") (⏳)**:
  - Panel dedicado en *Hitos & Récords* y señales integradas en *Jugadores* y la *Ficha Inspectora* para identificar de un vistazo qué jugadores están firmando su mejor temporada histórica en promedios (`PTS`, `REB`, `AST`, `3PM`, `STL`, `BLK`, `TS%`, `MIN`) o rondando sus topes individuales de un partido (*Career High* a 1–3 unidades o superado recientemente en `2026-27`), mostrando margen respecto a su récord previo y evolución vs temporada *Peak*.
- **Fase 11: Mi NBA Personalizada, Clasificación en Vivo, Cuadro Play-In/Playoffs y Exportación Avanzada (💡)**:
  - Portada personalizada de favoritos (`Watchlist Hub`), tabla de **Clasificación Este/Oeste en vivo** (con rachas `L10`, balance casa/fuera, contra rivales `>.500`, distancia en partidos `GB`), emparejamientos actuales de **Play-In (7º vs 8º, 9º vs 10º)**, cuadro interactivo y simulador de **Playoffs** al mejor de 7 con comparativa estadística de cada serie, y generador de tarjetas exportables en formato vertical móvil (9:16) y panorámico (16:9).
- **Fase 24: Laboratorio de Quintetos y Sinergias On/Off (*Lineup Builder & Synergy*) (💡)**:
  - Herramienta interactiva para seleccionar una franquicia y combinar 5 jugadores cualesquiera de su plantilla (o parejas/tríos de estrellas) para analizar cómo rinden juntos en pista (*Net Rating*, ritmo, eficacia exterior, rebote) frente a los minutos en que descansan o juegan por separado.
- **Fase 25: Minijuego Diario / Reto de Scouting NBA ("¿Quién es el Jugador?" & Quiniela de la Jornada) (💡)**:
  - Aprovechando toda la base de datos *offline* (contratos, trayectoria, draft, *career highs* y mapa de tiro), un reto diario de 6 intentos para adivinar un jugador NBA oculto a partir de su silueta de zonas de tiro, pista salarial, año/ronda de draft, conferencia y evolución estadística, además de un modo de predicción de ganadores de la cartelera con racha de aciertos en el perfil local.

### 2. Mejoras de Rendimiento (Velocidad, Memoria y Fluidez 60 FPS)
- **Fase 10: Virtualización de Tablas, Web Workers, Compresión HTTP y Optimización de Snapshots (⏳)**:
  - **Virtualización de tablas masivas (`PlayersExplorerView`, `AnomalyRadarView`, `StreaksConsistencyView`, `DraftHubView`)**: Implementar *windowing* ligero para renderizar en el DOM únicamente las ~25 filas visibles en pantalla + *buffer* superior/inferior (reduciendo >15.000 nodos DOM a <800), manteniendo búsqueda instantánea, ordenación y exportación PNG sobre el listado completo (+550 jugadores a 60 fps).
  - **Web Worker dedicado para analítica pesada en cliente (`analytics.ts` + `scatterMetricsCatalog.ts`)**: Trasladar `detectActiveStreaks`, `computeConsistencyTable`, `detectAnomalies` y la matriz de correlación multicapa 16×16 a un hilo en segundo plano (*Web Worker*) para que el hilo principal de interfaz nunca sufra bloqueos al cambiar de temporada o combinar cursos (`2024+2025+2026+2027`).
  - **Compresión HTTP (`gzip`/`brotli`) y caché pre-serializada en `server.ts`**: Añadir compresión en las respuestas de `/api/*` y cachear en memoria el buffer comprimido por `etag`/versión para reducir entre un 75 % y un 85 % el peso de transferencia de red.
  - **Carga estricta bajo demanda de monolitos (`nba-advanced-snapshot.json.gz` y `nba-snapshot.json.gz`)**: Garantizar que solo el endpoint de combinaciones de quintetos (`Lineups`) abra la matriz pesada de alineaciones (39 MB crudos), utilizando exclusivamente `nba-advanced-core.json.gz` y los snapshots particionados por temporada en el resto de flujos para liberar RAM en el servidor.

### 3. Mejoras Técnicas y de Arquitectura de Código
- **Fase 26: Modularización de Mega-Componentes, Cliente SWR Unificado y Limpieza de Dependencias (⏳)**:
  - **División modular de los 5 archivos de >4.000 líneas**:
    - `EntityInspectorDrawer.tsx` (~5.327 líneas) → separar por pestañas con carga diferida (`Resumen`, `Todos los KPIs 80+`, `Mapa de Tiro & Playtypes`, `On/Off & Quintetos`, `Trayectoria & Career Highs`, `Contrato & Draft`).
    - `GameScoutingReportModal.tsx` (~4.887 líneas) → separar `Crónica & Pizarra`, `Box Score & Cuartos`, `NBA Blueprint & Matchups 1v1` y `Play-by-Play / Clutch`.
    - `ScatterAnalyticsView.tsx` (~4.542 líneas) → separar `Dispersión 2D`, `Matriz de Correlación 16×16` y `Campana de Gauss`.
    - `nbaInspectorAllKpis.ts` (~4.512 líneas) y `GameDayAnalyzerView.tsx` (~4.159 líneas) → modularizar catálogos y sub-secciones (`Crónica Global`, `Tabla Unificada de Alertas`, `Tarjetas de Partidos`, `Impacto y Rotación`).
  - **Cliente HTTP unificado con caché SWR (*Stale-While-Revalidate*)**: Unificar los clientes dispersos (`injuriesClient.ts`, `contractsClient.ts`, `draftClient.ts`, `adminAuthClient.ts`) en un gestor ligero que deduplique peticiones simultáneas en vuelo, reintente ante microcortes y revalide en segundo plano sin mostrar esqueletos al volver a pestañas ya visitadas.
  - **Limpieza de dependencias huérfanas en `package.json`**: Eliminar paquetes instalados que no se importan en ningún módulo del proyecto (`motion` / `framer-motion`, `canvas-confetti`, `@types/canvas-confetti`, `react-is`, `@types/react-is`) para aligerar `node_modules` y el pre-bundling de Vite.

### 4. Mejoras Visuales, Diseño Editorial y UX
- **Fase 18: Evolución Visual Continua, Densidad, Previsualizaciones y Tablas *Sticky* (⏳)**:
  - **Selector de Densidad Visual (*Compacta Pro* vs *Editorial/Broadcast*)**: Conmutador rápido para alternar entre una vista de alta densidad (más filas por pantalla y menor padding para *scouting* intensivo en escritorio) y la vista *Broadcast 3.0 / Editorial* actual.
  - **Tarjetas Flotantes de Previsualización (*Hover Preview Cards*)**: Al pasar el ratón sobre cualquier jugador o equipo resaltado en crónicas o tablas de alertas (sin abrir el cajón inspector completo), mostrar una micro-tarjeta instantánea con avatar/escudo, promedios `PTS · REB · AST · TS%`, estado médico actual y racha de los últimos 5 partidos (`L5`).
  - **Cabeceras Persistentes y Primera Columna Fija (*Sticky Column*) en Móvil/Tablet**: Fijar la columna izquierda (avatar + nombre del jugador/equipo) con sombra lateral suave al hacer scroll horizontal en tablas anchas (*Explorador de Jugadores*, *Cap Sheet Plurianual 26–30*, *Todos los KPIs*).
  - **Transiciones Suaves entre Jornadas y Filtros**: Sustituir saltos bruscos de contenido al cambiar de fecha o filtro por transiciones de opacidad sutiles manteniendo visibles los datos previos con una barra de progreso fina superior.
- **Fase 7: Modo Claro / Tema Dual de Alto Contraste (`Editorial Paper / Hardwood Light`) (⏳)**:
  - Migración completa a Tokens Semánticos CSS (`--bg-surface`, `--text-primary`, etc.) y conmutador **Modo Oscuro ↔ Modo Claro** inspirado en prensa deportiva impresa / parqué claro, optimizado para lectura diurna de crónicas largas y exportación de gráficos PNG sobre fondo blanco para informes.

### 5. Mejoras de Funcionamiento y Flujos de Interacción
- **Fase 27: Atajos Globales de Teclado, Acciones Rápidas Cruzadas e Historial en `Cmd+K` (⏳)**:
  - **Navegación Rápida con Teclado**: En el *Analizador de Jornadas* (`←` y `→` para cambiar al día anterior/siguiente, `C` para desplegar/plegar la crónica global, `Esc` para cerrar modales/actas) y teclas rápidas para alternar pestañas dentro de la Ficha Inspectora.
  - **Acciones Rápidas Cruzadas ("Añadir al Duelo 1v1" / "Enviar a Trade Machine")**: Botón de acción directa en las filas de las tablas de jugadores y en la cabecera de la Ficha Inspectora para enviar un jugador directamente al comparador **Duelo 1v1** o abrir la **Trade Machine** con ese jugador y su franquicia ya preseleccionados.
  - **Historial Reciente en el Buscador Global (`Cmd/Ctrl + K`)**: Persistir en `localStorage` los últimos 8 jugadores, equipos o partidos inspeccionados para mostrarlos inmediatamente al abrir la paleta de comandos con acceso en 1 clic.
- **Fase 19: Modo Sin Spoilers Integral + Índice de Emoción del Partido (💡 Al final de la hoja de ruta)**:
  - Conmutador global rápido en cabecera (persistente por usuario/sesión) para ocultar marcadores, ganadores, rachas, alertas de hitos y titulares reveladores de jornadas recientes, permitiendo desvelar partido a partido bajo demanda sin arruinar encuentros pendientes de ver en diferido.
  - **Sello "Índice de Interés / Emoción del Partido (0–100)"**: Cálculo automático sin spoilers basado en cambios de liderato, empates, minutos de *clutch*, prórrogas y picos de valoración individual para recomendar qué partido de la noche merece la pena ver en diferido sin revelar quién ganó.

---

## D) Ya finalizado ✅

### 1. Fase 1: Snapshot Avanzado Diario 100% Offline-Safe — ✅ COMPLETADA
- Almacenamiento local comprimido (`.json.gz`) con las 10 capas estadísticas oficiales de NBA.com (`shotZones`, `clutch`, `defenseHustle`, `tracking`, `playtypes`, `scoring`, `fourFactors`, `violations`, `lineups`, `onOffByTeam`) y benchmarks de liga, garantizando disponibilidad total sin depender de peticiones en vivo.

### 2. Fase 2: Bloque de Filtros Personalizado (Equipos y Jugadores) — ✅ COMPLETADA
- Filtro universal homogéneo sobre +80 métricas para acotar muestras por conferencia, minutos, partidos jugados, equipo, posición y umbrales estadísticos personalizados.

### 3. Fase 3: Integración de Métricas en Alineaciones & Vistas de Entidad — ✅ COMPLETADA
- Módulo completo de Alineaciones (`5-Man`, `3-Man`, `2-Man`) y fichas detalladas de jugadores y franquicias con impacto *On/Off Court* y *Net Rating*.

### 4. Fase 4: Explorador Analítico Avanzado — ✅ COMPLETADA
- Categorías completas en ejes X/Y, 18 *presets* tácticos, matriz de correlación multicapa 16×16, Dispersión 2D con logos/avatares HD y Campanas de Gauss con sonda interactiva de percentiles y desviaciones típicas ($\sigma$).

### 5. Fase 5: Módulo Histórico de *Buzzer Beaters* & *Game Winners* — ✅ COMPLETADA
- Archivo oficial `0.0s` / `≤10s` y empates sobre la bocina (`OT`) persistido a diario en snapshot, cancha reglamentaria NBA en SVG traducida al español, rankings de jugadores/franquicias y menciones contextuales verificadas en las crónicas de jornada y partido.

### 6. Fase 6: Histórico Integral NBA, *Career Highs* y Trayectorias — ✅ COMPLETADA
- **Micro-Snapshot Histórico Comprimido (`data/nba-career-history.json.gz`, ~554 KB)**: Carrera completa (`2003-04`–`2026-27`) de los **592 jugadores NBA en activo** (Temporada Regular y Playoffs, totales, promedios, temporada *Peak* y *Career Highs* exactos con fecha, rival y resultado) junto al historial completo año a año (`1946`–`2027`) de las **30 franquicias** con anillos y balances de Playoffs, fusionado en vivo con la temporada `2026-27` en curso.
- **Ficha Inspectora (`Trayectoria & Highs` / `Historia Franquicia`)**: Conmutador `Temporada Regular | Playoffs`, rejilla de *Career Highs* (con distintivo de récord batido en `26-27`), curva evolutiva SVG interactiva exportable a PNG y tabla ordenable año a año con totales/medias y Veredicto Editorial.
- **Duelo 1v1 Histórico (`Carrera` y `Peak — Mejor Año`)**: Nuevos modos de muestra en el comparador cara a cara con sub-selector `Temporada Regular | Playoffs`, barra contextual de trayectoria y filas de Puntos Acumulados y *Career High PTS*.
- **Comparador de Temporadas Históricas**: Nuevo modo `Temporadas Históricas` en el *Comparador de Tramos* para enfrentar cualquier curso de un jugador o franquicia frente a otro año concreto, su *Peak* o su Media de Carrera (Regular o Playoffs) con exportación PNG.
- **Buscador Global de Líderes y Récords Acumulados**: Integrado en *Hitos & Récords* con buscador en vivo, conmutador `Temporada Regular | Playoffs`, 3 modos (`Totales Acumulados`, `Promedios de Carrera`, `Career Highs 1P`), 13 métricas, banda de **Hitos Inminentes de Carrera** y exportación Top 20 PNG.
- **Notificaciones (#31 Nuevo Career High) y Crónicas Automáticas**: Nuevo disparador configurable en *Zona Privada Admin* (con umbrales por categoría y partidos mínimos) y menciones verificadas de récords personales batidos en las crónicas de partido y de jornada.

### 7. Fase 8: Notificaciones Inteligentes de Hitos Alcanzados — ✅ COMPLETADA
- **Centro de Notificaciones en cabecera**: campana con contador de no leídas, filtros *Toda la liga / Favoritos*, categorías (*Jornada / Clutch-BB / Barreras / Rachas*), persistencia de leídas y salto directo al partido o ficha del protagonista.
- **Panel completo en Zona Privada Admin → Notificaciones de Hitos**:
  - Interruptor maestro para activar/desactivar el sistema entero, ventana de jornadas, máximo de alertas, perfiles rápidos y ayuda contextual `(i)` en cada menú, disparador y parámetro numérico.
  - **31 disparadores independientes y configurables en todos sus baremos**:
    - *Actuaciones (12)*: Explosión anotadora, Tope de temporada, **Nuevo Career High (Récord de Carrera)**, Lluvia de triples, Festival de asistencias, Dominio en rebote total, Rey del rebote ofensivo, Triples-dobles, Exhibiciones combinadas `20-20 / 20-15`, Dobles-dobles filtrados, Francotirador letal (`PTS + %TC`) y Dirección impecable (`AST + PTS con 0 PER`).
    - *Defensa e Impacto (4)*: Muros defensivos (tapones, robos y combo simultáneo configurables), Valoración MVP (*Game Score*), Impacto `+/-` y Paliza/festival colectivo de equipo.
    - *Clutch & Buzzer Beaters (4)*: Buzzer Beaters ganadores (`0.0s`), Empates sobre la bocina (`OT`), Game Winners (ventana de segundos configurable) y Canasta heroica lejana (distancia mínima configurable).
    - *Barreras Acumuladas (8)*: Puntos (`PTS`), Triples (`3PM`), Rebotes (`REB`), Rebotes Ofensivos (`OREB`), Asistencias (`AST`), Robos (`STL`), Tapones (`BLK`) y Victorias acumuladas de equipo (`10, 20, 30...`).
    - *Inminentes y Rachas (3)*: Hitos inminentes "a las puertas", Rachas activas de jugadores y Racha de victorias consecutivas de equipo (separada de victorias acumuladas).

### 8. Fase 9: Mejora Visual Completa (Paso 9A + Paso 9B) — ✅ COMPLETADA
- Unificación de barras, radios y alturas (`h-9`, `rounded-lg`/`rounded-md`), mini *sparklines* en *Equipos*, *Jugadores*, *Duelo*, *Comparador*, *Explorador Analítico* y *Resumen del Día*, cancha SVG reglamentaria en Mapa de Tiro, filas compactas de 3 líneas en *Protagonistas*, condensación de *03A Explosiones* / *03B Batacazos* y exportación de imágenes con logos embebidos.

### 9. Fase 13: Rediseño Integral Editorial Deportivo Ilustrado (Versión 2.0 + Selector Dual) — ✅ COMPLETADA
- **Sistema Dual sin pérdidas**: Conmutador rápido en cabecera (`v2 Pro` ↔ `Clásico`) y selector visual detallado en **Zona Privada Admin → `00. Configuración de la Web`**, manteniendo intacto al 100 % el diseño Clásico v1.
- **Atmósfera Editorial Deportiva homogénea en las 14 zonas**: Lienzo azul medianoche (`#070B14`) con iluminación sutil de pabellón, tarjetas satinadas (`#0F182B`) con relieve superior limpio y hover luminoso, tipografía deportiva **`Outfit`** en titulares y marcadores, inputs/tablas unificadas y botones activos con gradiente vivo.
- **Identidad cromática de las 30 franquicias NBA**: Paleta oficial integrada en avatares, escudos, tarjetas de partido (barra superior bicolor visitante/local), cromos del **Quinteto Ideal**, podio de **Premios de Temporada**, tarjetas de **Duelo 1v1** y cabecera de la **Ficha Inspectora**.

### 10. Fase 14: Separación Modular de Snapshots por Temporada y Micro-Snapshots — ✅ COMPLETADA
- **Micro-Snapshot Independiente para *Buzzer Beaters & Game Winners* (`data/nba-heroic-shots.json.gz`)**: Extracción de `heroicShots` (~8 KB comprimido / ~45 KB crudo) fuera del snapshot avanzado de 42,7 MB, logrando lecturas en **< 100 ms** en frío en Vercel tanto en la sección de *Buzzer Beaters* como en el centro de *Notificaciones de Hitos*.
- **Snapshot Avanzado Core Ligero (`data/nba-advanced-core.json.gz`)**: Separación de las 8 capas estadísticas avanzadas + *On/Off Splits* + *Benchmarks* (~3,4 MB crudo) respecto a la matriz masiva de alineaciones (`lineups`, 39,2 MB), acelerando todas las consultas analíticas y fichas inspectoras que no requieren combinaciones de quintetos.
- **Particionamiento por Temporada y Carga bajo Demanda (`Lazy Season Loading`)**: División de `nba-snapshot.json.gz` (49,1 MB crudo) en `data/nba-bios.json.gz` (~0,13 MB) y archivos modulares por curso (`nba-snapshot-2027.json.gz` de ~3,4 MB, `2026`, `2025` y `2024`), cargando en RAM únicamente la temporada activa `2026-27` en el arranque (~14× menos memoria y CPU) y manteniendo fallback retrocompatible y sincronización diaria ligera.

### 11. Fase 15: Incrustar el "Veredicto / Insight" en la Exportación de Imagen — ✅ COMPLETADA
- **Pie Editorial Integrado Opcional en Gráficos y Tablas Exportadas (`ExportImageButton` + `exportImageCard.ts`)**: Conmutador persistente **`Veredicto`** junto a cada botón de exportación PNG/Portapapeles que permite incluir u ocultar en 1 clic la tarjeta editorial inferior con acento cromático lateral y la firma discreta **`radar-nba.vercel.app`** (tanto en cabecera y pie del PNG como incrustada en la capa vectorial SVG).
- **Veredicto Analítico de 1 Línea en Campana de Gauss, Dispersión 2D, Radar 1v1, Duelos y Tablas**: Síntesis automática e inyección del titular de 1 línea con correlación de Pearson ($r$ y lectura táctica) en **Dispersión 2D**, líder #1 con Z-Score/percentil y conteo de zona élite ($\ge +1\sigma$) en **Campana de Gauss**, exportación directa del gráfico **Radar 1v1 (6 ejes)** y **Duelo 1v1** con el veredicto de scouting, **Comparador de Tramos** y síntesis determinista para todas las tablas destacadas.

### 12. Fase 12: Lesiones y Bajas con Impacto en Rotaciones — ✅ COMPLETADA
- **Motor Oficial de Parte Médico y Reajuste de Rotación (`GET /api/nba/injuries` + caché *offline-safe*)**: Descarga en vivo del parte diario NBA con traducción al español del diagnóstico médico, fecha estimada de retorno y estados oficiales (*Out*, *IR*, *Suspendido*, *Doubtful*, *Questionable*, *Day-to-Day*, *Probable*), con respaldo en disco ante caídas de red.
- **Cálculo Automático de Carga Vacante y Beneficiarios (`+MIN`, `+USG%`, `+PTS`)**: Ponderación probabilística por estado médico de los minutos, puntos, rebotes, asistencias y *Usage %* vacantes en cada franquicia, combinando **splits empíricos reales sin el lesionado en 2026-27** con redistribución por afinidad posicional y margen de rotación.
- **Nueva Sección *Parte de Lesiones* (3 vistas)**: *Impacto por Equipo*, *Oportunidades en Rotación* y *Parte Médico Completo*, con filtros por estado, conferencia, equipo, búsqueda instantánea, conmutador *Toda la plantilla / Solo piezas de rotación (≥14 MIN)* y exportación PNG con veredicto.
- **Integración Homogénea en toda la plataforma**: Resumen del Día, Analizador de Jornadas, Equipos NBA, Jugadores NBA, Ficha Inspectora, Alineaciones y Zona Privada (Fantasy · Waivers).

### 13. Fase 16: Contratos, Límites Salariales / *Aprons* Didácticos y *Trade Machine* — ✅ COMPLETADA
- **Nóminas Oficiales 2026–27 y Cap Sheets Plurianuales (`Fanspo NBA Payroll` + respaldo `ESPN` + snapshot `.json.gz`)**: Cobertura de los 30 equipos (+500 contratos oficiales verificados con renovaciones 2026, opciones `PO`/`TO`/`GTD`/`Two-Way`, *Trade Kickers*, restricciones de traspaso y horizonte plurianual `2026-27`–`2029-30`), termómetro salarial con marcadores proporcionales de *Suelo / Cap / Tax / 1er Apron / 2º Apron*, estimación de *Luxury Tax* y vista conmutable *26–27 y Eficiencia* ↔ *Plurianual (26–30)*.
- **Guía Visual Didáctica del CBA 2023**: Explicación clara de los 6 escalones salariales, **Mapa Interactivo de las 30 Franquicias por Escalón CBA** (con salto directo al Cap Sheet de cada equipo), **Matriz Comparativa de Reglas** (*emparejamiento, agregación, MLE/BAE, Sign-and-Trade y penalizaciones de Draft*) y **Diccionario de Cláusulas Salariales** (`PO`, `TO`, `GTD`, `Two-Way`, `Trade Kicker`, `Hard Cap`, `TPE`, `Bird Rights`, `Agregación`).
- ***Trade Machine* Interactiva (2 a 4 Equipos) con Motor Real CBA (`tradeMachineEngine.ts`)**: Validación en tiempo real de absorción por *Cap Space*, tramos estándar CBA (`200%+$250K`, `+$8.5M`, `125%+$250K`), exención de mínimos, muro del **1er Apron (100% estricto)**, **2º Apron (100% + prohibición de agregación)**, *Trade Kickers*, avisos de plantilla (14–15 plazas) y *Two-Way*; selector explícito de destino por jugador en traspasos a 3 y 4 bandas, transición de escalón CBA (`Pre → Post`), ahorro/recargo estimado de *Luxury Tax*, balance deportivo completo (`PTS`, `REB`, `AST`, `Impacto`), escenarios didácticos en 1 clic y **exportación de tarjeta PNG dedicada del traspaso con veredicto editorial**.
- **Mejoras transversales de plataforma completadas en paralelo**: Motor dinámico de **Rachas Automáticas** con tabla unificada y autocalibrado por Media NBA 26–27 en Admin, **Modo Sencillo / Avanzado** global configurable en Admin y nueva pestaña **Fuentes de Datos** documentada en Zona Privada Admin.

### 14. Fase 17: Módulo de *Draft* NBA (17A + 17B + 17C) — ✅ COMPLETADA
- **17A — Archivo Histórico Oficial (2001–2026)**: Snapshot *offline-safe* (`data/nba-draft-history.json.gz`) con 26 ediciones oficiales (+1.540 elecciones), cruce en vivo con carrera histórica y temporada 2026–27, columna compacta `#Pick / Ronda`, foco al `#1`, buscador global transversal (por jugador, universidad, franquicia y rango), salto a la Ficha Inspectora y exportación PNG.
- **17B — Evaluador de Camadas (*Re-Draft*, Robos y Ojo Clínico)**: Motor determinista con 3 criterios (*Integral*, *Techo/Estrellas*, *Volumen*), guía interactiva de notas `S`–`C`, *Re-Draft* con aclaración explícita `Draft / Hoy` + nota de traspaso en noche de Draft, podio histórico de **Robos y Decepciones**, **Comparador Cara a Cara de Camadas**, **Ranking de Camadas** y **Ojo Clínico de las 30 Franquicias**.
- **17C — Inventario de Rondas Futuras (2027–2033) + Integración en *Trade Machine***: Ingesta real en vivo desde *Fanspo NBA Future Draft Picks* con snapshot *offline-safe* (`data/nba-future-picks.json.gz`), matriz interactiva de las 30 franquicias (2027–2033) ordenada por Capital de Draft, cartera año a año con cláusulas desplegables, protecciones, *swaps*, cálculo automático de bloqueos **Regla Ted Stepien**, guía didáctica CBA, exportación PNG y salto en 1 clic a la **Trade Machine** (que permite incluir 1ª y 2ª rondas en traspasos de 2 a 4 equipos validando en vivo la Regla Stepien y el congelado del 2º Apron).

### 15. Crónicas Tácticas Híbridas v2 (Partidos + Jornada + NBA Blueprint & Matchups Oficiales 2026+) — ✅ COMPLETADA
- **Crónica de Partidos v2 (`v2_tactical`, por defecto y conmutable frente a `v1_classic` en Admin)**: Incorpora Four Factors, perfil de tiro, quintetos de cierre, crónicas completas de AP/ESPN, búsqueda web en vivo para ajustes de entrenadores y declaraciones post-partido verificadas (*Voces del Vestuario*), e integración exclusiva para la **temporada 2026-27 en adelante** de **NBA Blueprint** (foco defensivo, gravedad ofensiva, impacto neto *Leverage* y momentos definitorios) y **NBA Stats Matchups v3** (emparejamientos 1v1 filtrables por equipo defensor), sin inferir nunca duelos desde el Play-by-Play.
- **Crónica de Jornada v2 (`v2_tactical`, por defecto y conmutable independientemente en Admin)**: Combina Radar Táctico de la Noche (Four Factors y anomalías de la jornada), cobertura paralela de crónicas AP/ESPN de toda la cartelera, *Voces de la Noche* verificadas y *Panorama de la Cartelera* con párrafos independientes de 4–5 líneas por partido.

### 16. Fase 20: Mejores Jugadores de la Temporada en Equipos — ✅ COMPLETADA
- **Motor Determinista de Líderes de Franquicia (`teamSeasonLeaders.ts` + preservación de `isStarter` en el codec wire de arranque)**: Calcula automáticamente para las 30 franquicias los 7 líderes del curso actual con mínimos adaptativos de rotación y reconstrucción exacta de titularidades/suplencias: **Máximo anotador (`PTS`)**, **Máximo reboteador (`REB`)**, **Máximo asistente (`AST`)**, **Líder en valoración (`GmSc`)**, **Mayor eficiencia (`TS%`)**, **NetRtg On-Court** (enriquecido con *On/Off Splits* oficiales en el Inspector) y **Mejor sexto hombre** (regla NBA: estrictamente más partidos desde el banquillo que como titular).
- **Sección de Equipos (`Líderes de Plantilla`)**: Nuevo conmutador superior `Clasificación y Métricas | Líderes de Plantilla` disponible tanto en Modo Sencillo como en Modo Avanzado, con matriz ordenable por cualquiera de las 7 categorías, tarjetas adaptadas a móvil, integración completa con búsqueda, favoritos, bajas clave y filtros unificados, apertura directa de la ficha inspectora de cada jugador o franquicia y exportación de imagen PNG dedicada.
- **Ficha Inspectora de Franquicia (`TeamSeasonLeadersPanel`)**: Bloque destacado en la pestaña *Resumen* de cada equipo con las 7 categorías, avatar, métrica clave, contexto de muestra (`TS%`, `AST/PER`, `On/Off`, partidos de suplente) y salto en 1 clic a la ficha del jugador líder.

### 17. Fase 21: Integración de Contrato y Draft en Fichas de Jugadores — ✅ COMPLETADA
- **Motor de Resolución y Cruce (`playerContractDraftResolver.ts`)**: Cruza en tiempo real los snapshots locales de Contratos (`2026–2030`) y Draft (`2001–2026`) con resolución robusta por ID/ESPN ID/nombre normalizado, desglose de cláusulas CBA (`PO`, `TO`, `ETO`, `QO`, `NGTD`, `Two-Way`, `Trade Kicker`, restricciones de traspaso, `Poison Pill`, `BYC`, mínimo NBA), evaluación completa de camada Re-Draft (`valor real vs esperado`, percentil en promoción y Top 5) y benchmark dedicado para jugadores *Undrafted*.
- **Banda Resumen + Pestaña Dedicada `Contrato y Draft` en Ficha Inspectora (`PlayerContractDraftPanel.tsx`)**: Muestra en *Resumen & KPIs* una banda de 4 métricas clave (Salario `2026–27` y `% Cap`, horizonte plurianual, eficiencia salarial y origen Draft/Re-Draft) con salto a la pestaña completa `Contrato y Draft`, donde se incluye el calendario salarial `2026–2030`, cláusulas CBA, evaluación Re-Draft, tabla interactiva **Top 5 de su Camada** (clic para inspeccionar a cualquier compañero) y carga perezosa con caché compartida.
- **Accesos Directos Cruzados con Contexto Preseleccionado**: Botones integrados para **Abrir en Trade Machine** (preseleccionando la franquicia y marcando al jugador en el traspaso), **Ver Cap Sheet del equipo** y **Ver camada Draft YYYY** sin perder contexto.
