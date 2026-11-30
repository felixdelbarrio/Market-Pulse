# Market Pulse

Monitor de experiencia digital de BBVA Banca de Empresas e Instituciones: ratings públicos, opiniones, benchmark competitivo, análisis mensual y anual, alertas privadas y newsletter ejecutiva. Google Apps Script V8 sirve la aplicación web y Google Sheets mantiene los datos operativos.

## Arquitectura

| Capa | Componentes en `src/` |
| --- | --- |
| Configuración y contratos | `00_Config.gs`, `appsscript.json` |
| Captura y materialización de ratings | `10_Main.gs`, `20_Adapters.gs`, `30_Ratings.gs`, `35_Dashboard.gs`, `40_Sheets.gs` |
| Reseñas, clasificación y publicaciones | `51_ReviewOperations.gs`, `52_ReviewInsights.gs`, `53_PlayReviews.gs`, `54_Reviews.gs`, `55_ReviewIndex.gs`, `55_ReviewMaintenance.gs`, `57_ReviewAudience.gs` |
| Alertas, newsletter y operación | `50_Alerts.gs`, `55_AlertPreferences.gs`, `56_Newsletter.gs`, `57_MonitorHealth.gs`, `58_Admin.gs`, `59_UsageAnalytics.gs` |
| API e interfaz | `60_WebApp.gs`, `Index.html`, `App.html`, `Domain.html`, `Components.html`, `Charts.html`, `DesignSystem.html`, `BrandIdentity.html`, `Workbook.html` |
| Inicialización y utilidades | `90_Setup.gs`, `99_Core.gs` |

HtmlService y `google.script.run` conectan cliente y servidor sin exponer credenciales ni publicar el Sheet. Los contratos de datos se definen en código; `dist.txt` no sustituye a `src/` como fuente de verdad.

### Persistencia

- `CONTROL`, `APP_CATALOG`: configuración, universo activo, identificadores, pesos y evidencias.
- `RATINGS`: histórico diario normalizado; `DASHBOARD_COMPETITION`: última foto competitiva; `DASHBOARD_TRENDS`: cierres mensuales con `RATING_EOM` y `RATING_COUNT_EOM`.
- `MARKET_REVIEWS`, `FUNCTIONAL_CATALOG`, `MARKET_REVIEW_INDEX`, `MARKET_REVIEW_GEOGRAPHY`: fuente de opiniones, catálogo funcional y datos derivados.
- `FETCH_LOG`, `RUN_LOG`, `USAGE_LOG`: captura, ejecución y telemetría funcional.
- `ALERT_LOG`, `ALERT_SUBSCRIPTIONS`, `ALERT_FEEDBACK`, `NEWSLETTER_INTERACTIONS`: entregas, preferencias privadas e interacciones.

Los contratos de ratings están en `MARKETS_CONFIG.sheets` y `MARKETS_CONFIG.headers`; los de reseñas y otras hojas auxiliares, en sus módulos propietarios. No alterar cabeceras ni regenerar históricos sin migración explícita, respaldo y conciliación.

## Reglas de negocio

### Ratings y benchmark

- Escala válida 1–5; ausencia de dato no equivale a cero. La captura diaria es idempotente y conserva fecha efectiva, fuente e histórico.
- Android e iOS determinan la cobertura esencial. Huawei es complementario: su ausencia no bloquea la operación ni genera incidencias técnicas, aunque puede reducir la cobertura de pesos.
- Ranking completo solo con cobertura del universo esperado. Las primeras posiciones de BBVA se comparan exclusivamente con bancos, por geografía y plataforma, con al menos dos participantes; se distinguen empates y liderazgos en solitario.
- Consolidados: pesos positivos del catálogo; en su ausencia, volumen disponible; media aritmética solo si tampoco hay volumen. Informar cobertura y evitar duplicar fichas.
- Un `packageName` Android compartido representa una única ficha: contabilizar su volumen una vez y no atribuirlo a un país. Los enlaces de tienda son HTTPS oficiales con geografía explícita.
- Voz nueva del mes: `(N1 × R1 − N0 × R0) / (N1 − N0)`, por ficha y plataforma, entre cierres consecutivos. Solo con incremento de volumen e incertidumbre de redondeo admisible (máximo 0,5 estrellas). No mezclar plataformas ni reconstruir precisión histórica inexistente.

### Opiniones, audiencia y análisis

- Deduplicar por plataforma, ficha e identificador de reseña. Escaparate observado, país atribuido y país del autor son conceptos distintos. Ante evidencia insuficiente o contradictoria, conservar `UNKNOWN` / Sin geografía; no repartir reseñas arbitrariamente. El total global incluye las no atribuibles.
- La atribución automática exige evidencia contextual; preservar aprobaciones manuales vinculadas a clave y huella. Una revisión de evidencia puede revocar atribuciones automáticas. No modificar la reseña original.
- Clasificar audiencia sobre título y texto originales; la traducción es de presentación. El filtro BEI distingue relevancia empresarial y transversal de señales personales, ambiguas o insuficientes. No inferir audiencia por nombre de aplicación o país. Aplicar los mismos filtros antes de agregar, paginar y exportar.
- La clasificación funcional usa el catálogo vigente y el motor activo; una reseña puede pertenecer a varios bloques. Sin asignación, Generalista. No inventar categorías ni interpretar la suma de bloques como total de reseñas.
- NPS de reseñas (proxy basado en estrellas, no encuesta NPS): 5 promotoras, 4 neutras, 1–3 detractoras. `100 × (promotoras − detractoras) / opiniones válidas`. Sin muestra: N/D. Variación en puntos frente al mes calendario anterior completo; mes vigente hasta la fecha. Los filtros de sentimiento de brechas y ejemplos no alteran el denominador general.
- Los análisis mensuales y anuales, rankings, exportaciones y correos deben reutilizar reglas y agregados del servidor; no duplicar fórmulas en la interfaz. Diferenciar año cerrado de acumulado anual y respetar `REVIEW_NPS_ENABLED`.
- La distribución de estrellas de reseñas capturadas no equivale a la distribución de todas las valoraciones de una tienda. No inferir esta última desde el rating agregado.

Detalle especializado: [Clasificación de reseñas y contratos de operación](docs/clasificacion-resenas.md).

## Aplicación web y rendimiento

Resumen, Benchmark, Evolución, análisis mensual/anual, Comentarios, Alertas y Administración presentan datos según su alcance. Los filtros y exportaciones deben ser coherentes; los filtros persistidos en `localStorage` se aíslan por cuenta. La exportación de Comentarios incluye el universo filtrado, no solo la página visible.

### Ratings

`getMarketsDashboardBootstrap()` reúne identidad y datos iniciales en una RPC; `getMarketsDashboardTrends(filters)` recupera series filtradas. Renderizar únicamente la vista activa, deduplicar peticiones y descartar respuestas de selecciones obsoletas.

La caché compartida usa L1 (`CacheService`) y L2 (`PropertiesService`, comprimida y fragmentada). El contrato serializado es independiente de la versión visual. Tras materializar ratings, publicar una nueva generación; si L1 expira, reutilizar L2 compatible. Un fallo de caché no invalida datos calculados. Si falla la materialización, no presentar una generación antigua como actual. La identidad privada no debe formar parte del contenido compartido.

### Reseñas y snapshots

`51_ReviewOperations.gs` coordina captura, traducción, índice, inferencia geográfica, publicación y mantenimiento mediante trabajos reanudables. `52_ReviewInsights.gs` construye publicaciones en Drive y fuentes analíticas compactas. `54_Reviews.gs` consulta y pagina reseñas; `55_ReviewIndex.gs` mantiene decisiones derivadas por clave, huella y versión.

- Identidad de caché: operación, filtros completos, fechas, generación y revisiones de las dependencias relevantes. Nunca reutilizar otro scope. NPS global no debe depender de traducciones de etiquetas ni de clasificación funcional cuando no las consume.
- Publicación: escribir y verificar fragmentos antes de cambiar el puntero; preservar publicación anterior ante fallo y respetar referencias de rollback. Los índices incompletos no se activan.
- Stale: solo publicación compatible, identificada como histórica y dentro de la política de edad. En el código de la copia revisada, `MARKETS_REVIEW_STALE_MAX_SECONDS` tiene valor por defecto de 48 horas y techo de 7 días (`52_ReviewInsights.gs`). La expiración L1 no invalida por sí sola el snapshot. No usar stale para exportación de reseñas ni selección de correo.
- En miss, permitir cálculo acotado o solicitar publicación deduplicada al supervisor. Evitar reconstrucciones masivas en RPC interactiva, lecturas completas repetidas y precalentamientos por usuario. Reutilizar fuentes compactas y agregados entre scopes compatibles.
- Ingesta, traducción, metadatos y cambios de reglas invalidan únicamente dependencias afectadas. Una escritura parcial también debe invalidar lo necesario. Mantener checkpoints, locks, backoff y límites de cuotas.
- Diagnóstico: `review-page`, `review-analytics`, `review-heatmap`, `review-query`, `MARKETS_REVIEW_PUBLISH_STATUS`, `reviewOperations.snapshot` y `USAGE_LOG`. Comparar p50/p95 de los mismos filtros y periodos, separando caché fría/caliente, snapshot y cálculo en vivo, filas leídas y tiempo RPC/servidor. No extrapolar pruebas locales a producción.

## Alertas, newsletter y seguridad

- Alertas privadas por usuario: caída diaria (umbrales recomendados 0,10/0,15), ventana 15→15 (0,30/0,50), YTD (0,30/0,50) y cruce competitivo. Ventanas independientes, cierres reales, deduplicación por evento/periodo/severidad y recordatorios según preferencias. Un alta administrativa no debe reenviar caídas YTD ya reconocidas.
- Newsletter independiente: día 1, mes natural anterior, datos reales, deduplicación por destinatario y periodo. Redacción determinista basada en hechos; sin inventar cifras ni conclusiones. No forzar envío si no hay evento elegible.
- `SEND_ALERT_EMAILS` y `SEND_NEWSLETTER_EMAILS` controlan canales independientes. Solo registrar entregas aceptadas por Gmail; los fallos permanecen reintentables y no invalidan ratings materializados.
- Identidad mediante `Session.getActiveUser()` y dominio `@bbva.com`; nunca confiar en email enviado por cliente. Administración requiere autorización server-side mediante `CONTROL.ADMIN_EMAILS`. Preferencias aisladas por cuenta. Telemetría allowlisted y mínima, sin contenido libre de negocio.
- Feedback y accesos mediante tokens firmados, identidad autenticada, caducidad e idempotencia. `MARKETS_ALERT_FEEDBACK_SECRET`: secreto aleatorio de al menos 32 caracteres en Script Properties, nunca en Git. Abrir enlace no registra voto; confirmar acción. Accesos se confirman desde página visible. No inventar identidad histórica no recuperable. Las migraciones aditivas de feedback validan prefijos de cabecera antes de escribir.

### Google Workspace

`voc-commercial.group@bbva.com` es un Google Group, no un buzón Gmail. El propietario autorizado envía individualmente mediante Gmail API con el grupo como alias `From` verificado (`ALERT_SENDER_ALIAS`). No copiar alertas privadas al grupo. Una carpeta Enviados propia requeriría una cuenta Workspace dedicada.

Restringir publicación a miembros y publicación como grupo a propietarios/administradores; mantener historial y recepción por correo. Configurar Gmail > Cuentas > Enviar como y completar verificación. `validateMarketsAlertSender()` debe devolver `available: true` y `verificationStatus: accepted`. No recurrir al remitente personal si falla el alias.

El watchdog usa un canal independiente hacia `MONITOR_ADMIN_EMAIL`. Avisa una vez al día si falta un run útil o el canal de alertas termina degradado. Revisar `RUN_LOG`, `FETCH_LOG` y estado de entrega. Un run parcial con datos útiles no equivale necesariamente a fallo total.

## Operación y mantenimiento

| Operación | Función / procedimiento |
| --- | --- |
| Inicializar y validar contratos | `setupProject()`, `validateProject()` |
| Captura de ratings | `runDailyRatingMonitor()`, `runNow()` |
| Reconstruir materializaciones y cachés | `rebuildAllMetrics()`; `warmMarketsDashboardCache()` solo para precalentar contratos ya compatibles |
| Autorizar correo y automatización | `authorizeAndInstallMarketsAutomation()`, `validateMarketsAlertSender()` |
| Newsletter y vigilancia | `runMarketsMonthlyNewsletter()`, `checkDailyRatingMonitorHealth()` |
| Pruebas controladas de correo | `sendMarketsAlertTestEmail()`, `sendMarketsAdminNewsletterTestEmail()` (Administración), `sendMarketsMonitorHealthTestEmail()` |
| Supervisor | `configureMarketsReviewSupervisor()`, `requestMarketsReviewPipeline()`, `enableMarketsUnifiedSupervisor()` |
| Traducciones | `auditMarketsReviewTranslations`, `repairMarketsReviewTranslations` |

Horarios objetivo en `Europe/Madrid`: ratings 07:05, newsletter día 1 a las 08:15, vigilancia 09:15. Verificar el modo activo antes de reinstalar triggers: el supervisor unificado sustituye las programaciones legacy cuando está habilitado y evita ejecuciones duplicadas. No asumir que todos los triggers independientes deben coexistir.

Recuperación selectiva: consultar cobertura por escaparate y mes; un hueco local no demuestra ausencia en tienda. Recuperar por páginas con cursor independiente, límites y pausas por cuota; cerrar sin borrar reseñas. La reparación de traducciones completa pendientes por lotes; revisar progreso, errores y cuota antes de repetir. No ejecutar reparaciones como prueba en producción.

### Migraciones de clasificación y geografía

Solo propietario autorizado, con preflight, backup verificable y conciliación por clave/huella. La migración funcional supervisada utiliza `startMarketsFunctionalMigration()`, `advanceMarketsFunctionalMigration()` y `rollbackMarketsFunctionalMigration()`. Verificar biblioteca EDC y revisiones fijadas en el manifiesto y código; construir índice sombra, verificarlo y publicar conjuntamente motor/índice y snapshot. No tocar `MARKET_REVIEWS`. El rollback restaura puntero compatible tras verificar respaldo; no borrar sombra ni capturas posteriores.

Las activaciones geográficas históricas usan `enableMarketsIteration23Geography()` y, para confirmaciones españolas explícitas, `applyMarketsSpainReviewApprovals()` con `MARKETS_GEO_SPAIN_CONFIRMATIONS`. Validar claves, huellas, elegibilidad, conflictos y backup antes de escribir. No repetir migraciones históricas automáticamente ni reutilizar claves de auditorías antiguas sin comprobar datos vigentes.

## Despliegue

- [Repositorio](https://github.com/felixdelbarrio/Market-Pulse), rama de referencia `develop`.
- [Editor Apps Script de producción](https://script.google.com/u/0/home/projects/1pkSWrpEBiyOBaRL7UMfkCZVB3sZM-jX5R2ak44Ej2OTIh5pQK5MkiJXc/edit).
- [Google Sheet de producción](https://docs.google.com/spreadsheets/d/1IkJgvM2imxm3r1x092q5dqpThrlnDoZ-5QvH8n2h2oQ/edit).

1. Verificar acceso corporativo y permisos de edición/publicación; comparar código remoto, manifiesto, contratos y SHA aprobado. Sin acceso o autorización, detener la promoción.
2. Sincronizar exclusivamente archivos aprobados mediante el editor oficial de Apps Script. No usar `clasp` para promocionar a producción. No sobrescribir cambios remotos ajenos.
3. En **Gestionar implementaciones > Editar > Nueva versión**, conservar el deployment de tipo **Aplicación web**, `USER_DEPLOYING` y `DOMAIN`. Guardar código no equivale a publicar.
4. Para instalación nueva, inicializar y validar contratos con envíos deshabilitados. Si cambian scopes, autorizar manualmente desde el editor (`gmail.send`, `gmail.settings.basic`, `userinfo.email` y los demás del manifiesto); un trigger no puede mostrar consentimiento. Verificar automatización y evitar duplicados.
5. Ejecutar reconstrucciones o migraciones solo si el cambio lo requiere y previa autorización. Validar contratos y materializaciones antes de precalentar. No regenerar históricos por comodidad.
6. Verificar `/exec`, identidad corporativa, versión, filtros, datos, cachés, administración y logs. Las pruebas de correo real y activación de envíos requieren autorización explícita. Registrar SHA, versión, operaciones y resultado.

Compartir únicamente la URL canónica completa `/exec` de `validateProject().webAppUrl`, Administración > Salud o menú Market Pulse del Sheet. No usar `/dev`, URLs de biblioteca ni enlaces recortados. En iOS, abrir con perfil corporativo; una pantalla genérica de Drive puede indicar que la solicitud no llegó a `doGet()`.

Rollback: restaurar versión anterior del mismo deployment; si hubo migración persistente, recuperar contratos/punteros/datos afectados desde respaldo verificado, preservando capturas posteriores. Confirmar compatibilidad y publicar las vistas necesarias.

## Desarrollo y calidad

- `develop` es la fuente de verdad. Precedencia: código y tests > configuración > documentación > comentarios. Verificar rama y árbol de trabajo; crear rama corta desde `develop`, sin sobrescribir cambios ajenos ni forzar pushes.
- Reconstruir flujo y consumidores antes de modificar contratos. Priorizar corrección, simplicidad, mantenibilidad y rendimiento; diff mínimo, lógica centralizada, sin código muerto ni dependencias innecesarias. Reutilizar componentes y tokens BBVA, con accesibilidad y diseño responsive.
- Preservar idempotencia, seguridad server-side, aislamiento de fallos, cuotas y datos históricos. Lecturas/escrituras por lotes, filtrado temprano, caché y renderizado diferido.
- Añadir tests de comportamiento, errores, contratos y regresiones. Ejecutar `npm test` (`node --test`) y `git diff --check`; consultar `.github/workflows/` para checks vigentes. No inventar validaciones ni afirmar cobertura productiva desde simulaciones.
- Verificar filtros geográficos, plataforma, audiencia, bloque, mes vigente/anterior, año, NPS, paginación, exportación, snapshots, reintentos y permisos. Para cambios de UI/correo, comprobar escritorio/móvil y clientes de correo en claro/oscuro cuando corresponda.
- PR hacia `develop` con impacto, pruebas, riesgos y notas de migración/despliegue. Resolver checks y comentarios bloqueantes; no hacer merge automático. Excluir credenciales, `.clasp.json`, datos personales, exportaciones productivas y temporales de Git.
- Publicar, escribir en producción, ejecutar trabajos o enviar correos requiere autorización explícita. Distinguir implementado, probado, PR abierto, publicado y validado en producción.

```bash
npm test
git diff --check
```
