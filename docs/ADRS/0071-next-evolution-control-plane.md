# ADR 0071: control plane de próxima evolución

## Estado

Aceptado.

## Decisión

La activación de proveedores, aprobaciones, recomendaciones, alertas,
políticas, calidad, forecasts, operación móvil, incidentes, modelos,
integraciones, país, rentabilidad y accesibilidad se presentan mediante una
sola proyección, pero conservan autoridades separadas por dominio.

Toda mutación usa RPC idempotente. Activaciones, políticas, modelos,
marketplace, configuración nacional y forecasts requieren un aprobador
distinto. Los proveedores, costes, auditorías asistivas y certificaciones sólo
avanzan con evidencia aportada por el rol de servicio.

Las consultas naturales usan un parser de intenciones cerrado y nunca generan
SQL dinámico. Las recomendaciones conservan evidencia, política, versión,
confianza y revisión humana. Forecasts y simulaciones se identifican como no
causales y exponen sus supuestos y bandas.

## Consecuencias

- La bandeja unificada no centraliza permisos: delega la decisión al RPC dueño.
- Las alertas son deduplicadas y sólo se reconocen o resuelven con actor y fecha.
- La sincronización móvil almacena referencias y hashes, no payloads sensibles.
- El marketplace no instala código al aprobar; la instalación externa sigue
  requiriendo un runtime certificado.
- Los seis feature flags empiezan apagados y se activan por organización.
