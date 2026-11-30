# Clasificación de reseñas y contratos de operación

Documento de referencia de Market Pulse. Describe el código de la copia del proyecto facilitada el 30/11/2026; no acredita el estado de activación en producción. Para arquitectura general, seguridad y despliegue, consultar [README](../README.md).

## 1. Dimensiones independientes

Una reseña tiene tres dimensiones que no deben confundirse: clasificación funcional EDC (qué operación menciona), audiencia y relevancia BEI (qué evidencia aporta sobre el uso empresarial o transversal), y atribución geográfica (a qué mercado puede asignarse). Las estrellas constituyen una cuarta dimensión, independiente de las anteriores.

La decisión utiliza el título y texto originales (`marketsReviewOriginalText_`), no la traducción de presentación. No se debe inferir la audiencia por el nombre de la aplicación o el país. Una reseña puede tener varias asignaciones funcionales; los totales por bloque no son necesariamente aditivos. La ausencia de asignaciones funcionales se representa como Generalista.

## 2. Motor funcional EDC

`src/appsscript.json` declara la biblioteca `EDCCatalogClassifier`, versión **5**, con `developmentMode: false`. Declarar la dependencia no activa por sí mismo el motor. `marketsFunctionalEngine_` obtiene el motor publicado; `marketsReviewClassification_` conserva la ruta local basada en `FUNCTIONAL_CATALOG`, aliases y traducciones cuando no hay un motor EDC activo.

Con EDC activo, `classifyMarketsFunctionalBatch_` (`55_ReviewIndex.gs`) envía registros `{id, text}` a `classifyBatch`, con `caller: MarketPulse`, identificador de lote determinista, `requirePinnedRevisions: true` y `failOnRecordError: true`. Valida las cuatro revisiones fijadas (`revision`, `algorithmVersion`, `rulesRevision`, `translationsRevision`), cardinalidad, correspondencia de IDs, ausencia de errores y formato de asignaciones `NN.NN` o `NN.xx`. Elimina asignaciones duplicadas. Un error no equivale a una clasificación Generalista válida.

Las etiquetas devueltas se conservan en `FUNCTIONAL_LABELS_BY_REVISION` con columnas `revision_key`, `id`, `block_id`, `block_name`, `suboperation_name`. Las etiquetas de una revisión no se deben mezclar con las de otra. El esquema local del clasificador es 13. Los algoritmos internos y umbrales de la biblioteca no se especifican aquí: requieren revisar su propio código versionado.

## 3. Audiencia y relevancia BEI

`57_ReviewAudience.gs` implementa un clasificador independiente del motor funcional (versión 2). El filtro `BEI` incluye relevancia `BUSINESS` o `TRANSVERSAL`; `BEI_ONLY` y `BEI_EXTENDED` se aceptan como aliases de compatibilidad con idéntico criterio. `ALL` no restringe por relevancia.

| Campo | Valores | Interpretación |
| --- | --- | --- |
| `audience` | `BEI_CONFIRMED`, `RETAIL`, `MIXED`, `UNDETERMINED` | Evidencia sobre el tipo de uso del autor |
| `relevance` | `BUSINESS`, `TRANSVERSAL`, `NONE`, `UNCERTAIN` | Determina inclusión en BEI |
| `sharedOperation` | booleano | Evidencia de operativa transversal |
| `reason`, `evidence` | motivo y señales | Trazabilidad de la decisión |

La evidencia empresarial explícita tiene precedencia en relevancia, incluso si coexiste con evidencia retail (`MIXED` con `BUSINESS`). Una mezcla de cuentas sin evidencia empresarial suficiente no se incluye automáticamente. La evidencia retail sin evidencia empresarial produce `NONE`. Una incidencia operativa concreta, de acceso o rendimiento puede producir `TRANSVERSAL`; una mera mención bancaria sin contexto puede quedar `UNCERTAIN`. Las reglas consideran cláusulas, negaciones, cobro de salario frente a pago de nóminas, personal del banco y expresiones multilingües, incluidas las turcas. No constituyen una adjudicación humana ni garantizan precisión o recall.

### Configuración de relevancia

`RELEVANCE_RULES` permite gestionar reglas de audiencia sin modificar la taxonomía EDC. Cabeceras exactas: `RULE_ID`, `GROUP_KEY`, `PHRASE`, `ENABLED`. Máximo 64 filas de reglas. Si no existe la hoja, se usan las semillas del código. Las reglas base deben permanecer presentes y solo admiten cambio de estado; las adicionales son frases literales normalizadas, no expresiones regulares arbitrarias. Se validan identificadores, grupos, duplicados, formato y longitud (hasta 96 caracteres). La escritura comprueba el valor esperado para detectar cambios concurrentes. La revisión efectiva se incorpora a la versión de audiencia del índice; no debe confundirse con una revisión del motor EDC.

## 4. Persistencia e índice

`MARKET_REVIEWS` es la fuente; el índice es un derivado reconstruible. El contrato de `MARKET_REVIEW_INDEX` conserva las siete primeras columnas históricas y añade relevancia y evidencia:

```text
review_key, text_digest, classifier_version, topic_ids, audience, shared, reason, relevance, evidence
```

La clave y la huella del original permiten detectar cambios; la versión identifica las reglas aplicables. `marketsReviewClassification_`, `queryMarketsReviews_` y el trabajador de `55_ReviewIndex.gs` deben mantener coherencia. Una fila incompatible no debe reutilizarse como decisión vigente. La ruta interactiva limita la clasificación y evita reconstrucciones masivas: existen límites de 250 candidatos o fallos de índice según la ruta; las consultas grandes requieren publicación compatible. La paginación no debe alterar el universo filtrado.

## 5. Migración funcional y reversión

Operaciones reservadas al propietario; no ejecutarlas como prueba sobre producción.

1. `startMarketsFunctionalMigration()` comprueba preflight, revisiones y respaldo verificable; prepara índice sombra sin alterar las reseñas originales.
2. El trabajador `index` ejecuta `advanceMarketsFunctionalMigration_()` por lotes; `advanceMarketsFunctionalMigration()` es la entrada manual autorizada. Mantiene checkpoints, valida resultados y contempla cambios de fuente. Una segunda pasada verifica claves, huellas, versiones y cardinalidad.
3. El estado `ready` solicita publicación (`MARKETS_REVIEW_MANUAL:publish`); todavía no acredita activación. El publicador construye los snapshots con la sombra y publica conjuntamente el puntero y el motor/índice correspondiente.
4. Confirmar finalización, motor, versión, índice y snapshots antes de dar por concluida la migración.
5. `rollbackMarketsFunctionalMigration()` verifica el digest del respaldo y restaura el puntero anterior, reinicia el cursor y solicita publicación. No elimina las reseñas originales. Solo es posible mientras exista una migración activa reversible y no se hayan retirado las referencias anteriores.

`rotateMarketsFunctionalV5Snapshot()` exige v5 activa y migración completa. `retireMarketsFunctionalV1References()` exige ambos punteros (actual y anterior) en v5 y un índice activo verificable; retira referencias de reversión anteriores. No equivale a borrar físicamente las hojas. Es una operación que reduce las opciones de rollback: requiere autorización específica y comprobación previa del respaldo.

## 6. Geografía

Distinguir escaparate observado, país atribuido y alcance de catálogo. La deduplicación se realiza por identidad de reseña y ficha/plataforma; no se debe contar una ficha compartida varias veces. Las reseñas no atribuibles conservan `UNKNOWN`. El total global no debe perderlas por ausencia de país.

`55_ReviewIndex.gs` mantiene `MARKET_REVIEW_GEOGRAPHY` con `review_key`, `package_id`, `text_digest`, `country`, `rule_version`, `reviewed_at`, `reviewed_by`, `reason`. La atribución de Android compartido exige evidencia compatible con los mercados elegibles. Los conflictos, negaciones y menciones de terceros requieren tratamiento conservador. La evidencia automática y la aprobación manual no son equivalentes. Las huellas protegen frente a cambios del texto; las revocaciones neutralizan atribuciones sin borrar la fuente.

Las operaciones `enableMarketsIteration23Geography()` y `applyMarketsSpainReviewApprovals()` son entradas específicas de mantenimiento histórico, no pasos obligatorios de cada despliegue. Antes de utilizarlas, verificar condiciones del código, backup, claves y huellas reales. La propiedad `MARKETS_GEO_SPAIN_CONFIRMATIONS` contiene las confirmaciones explícitas para la segunda operación. La atribución nunca debe modificar el escaparate original.

## 7. Consultas, publicación y rendimiento

`52_ReviewInsights.gs` concentra las consultas y agregaciones de reseñas (`getMarketsReviewAnalytics`, `getMarketsReviewNps`, `getMarketsReviewExport`); `54_Reviews.gs` implementa la consulta compartida. Los endpoints privados deben autenticar al usuario y validar filtros. Los filtros de alcance, audiencia, bloque y periodo deben conservar la misma semántica entre página, analítica y exportación.

La publicación de reseñas usa snapshots Drive, esquema **15**, y fuentes analíticas compactas, esquema **1**. La compatibilidad depende de versiones, capacidades, cobertura temporal y scope exacto; no se debe sustituir un scope por otro. La caché rápida no es la fuente de verdad. Una publicación anterior compatible puede servirse como histórica (`stale`), identificando fecha y edad, mientras se solicita actualización. `MARKETS_REVIEW_STALE_MAX_SECONDS` tiene valor por defecto **172800 s (48 h)** y máximo **604800 s (7 días)**. Un cambio incompatible de contrato o revisión no se admite como stale. Las rutas con `strictFreshness` lo rechazan. La exportación debe mantener su requisito de frescura.

El supervisor (`51_ReviewOperations.gs`) coordina indexación, traducción, geografía y publicación; conservar checkpoints, backoff, escrituras parciales válidas y límites de ejecución. Las nuevas vistas históricas deben reutilizar fuentes compactas y agregaciones compartidas; no añadir un recorrido completo de Sheets ni una llamada a la biblioteca por cada mes, bloque o usuario.

## 8. NPS de reseñas

Es un **proxy de NPS basado en estrellas**, no un NPS de encuesta. Promotoras: 5; neutras: 4; detractoras: 1–3. Fórmula: `100 × (promotoras − detractoras) / total de reseñas válidas`. Sin muestra válida, N/D; las diferencias se expresan en puntos. Los filtros de sentimiento de ejemplos o brechas no deben redefinir el denominador del NPS general.

`CONTROL.REVIEW_NPS_ENABLED` gobierna cálculo, publicación y visualización; por defecto está habilitado. Cuando se desactiva, la analítica mensual dispone de capacidades de recuento por bloque en lugar de exigir capacidades NPS. La compatibilidad de snapshots comprueba el modo. Los conteos NPS tienen versiones propias y no deben depender innecesariamente de las traducciones de etiquetas funcionales; la revisión de audiencia sí importa cuando se aplica BEI. Las series por entidad y mes se agregan en `summarizeMarketsReviewNps_`. No confundir recuentos de reseñas textuales con volumen acumulado de valoraciones de tienda.

## 9. Verificación y mantenimiento

Antes de modificar reglas, contratos o biblioteca, comprobar:

- Paridad entre índice, cálculo en vivo, filtros, agregaciones y exportación; casos retail, mixtos, transversales, negaciones y expresiones turcas.
- Claves únicas, huellas, versiones, etiquetas y distribución de bloques; Generalista solo cuando corresponde.
- Atribución geográfica conservadora, conservación del universo global y de aprobaciones manuales.
- Migración interrumpida, reanudación, publicación fallida, rollback y ausencia de escrituras sobre la fuente.
- NPS habilitado/deshabilitado, meses cerrados y en curso, ausencia de muestra, filtros y denominadores.
- Rendimiento frío/caliente, p50/p95, filas leídas, llamadas externas, duración de publicación y precalentamiento, con los mismos filtros y datos representativos.

Ejecutar `npm test` en el repositorio completo y revisar especialmente las pruebas de audiencia, reseñas, publicación, NPS, disponibilidad y webapp. Los resultados históricos de auditorías no acreditan el estado actual. Confirmar en producción, con autorización, versión desplegada, motor publicado, revisiones, estado del índice y snapshots antes de declarar una migración completada.
