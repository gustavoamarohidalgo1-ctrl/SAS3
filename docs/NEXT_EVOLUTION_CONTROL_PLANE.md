# Control plane de próxima evolución

La migración `202608030008_next_evolution_control_plane.sql` implementa la
siguiente capa de mejoras sobre las autoridades financieras, operativas,
empresariales y estratégicas existentes. Su interfaz está dividida en un chunk
independiente dentro de Configuración → General.

## Capacidades

- Activación de voz, correo, calendario, pagos, ERP e identidad con checklist,
  referencias Vault, entorno, evidencia y aprobación dual.
- Bandeja común para estrategias financieras, privacidad, activaciones,
  políticas, modelos, marketplace, perfiles país y forecasts.
- Timeline de casos e incidentes, alertas deduplicadas y recomendaciones de
  siguiente acción con evidencia y aceptación humana explícita.
- Diseñador de políticas versionado, definición visual y compilada, simulación
  histórica y publicación separada.
- Calidad de datos sin autofusión; parser de lenguaje natural con intenciones
  cerradas, filtros visibles y `dynamicSql: false`.
- Forecast probabilístico por escenarios, bandas baja/esperada/alta y
  rentabilidad calculada a partir de costes con evidencia.
- Sincronización móvil mediante referencias de objeto y SHA-256; conflictos y
  aplicación son confirmados por un servicio.
- Gobierno de modelos, marketplace con mínimo privilegio, configuración país
  versionada y auditorías WCAG con tecnología asistiva real.

## Automatización honesta

`run_next_evolution_automation` usa `SKIP LOCKED` para forecasts, genera alertas
de SLA, promesa, privacidad, conectores e incidentes, propone acciones sólo
cuando contacto y disputas lo permiten, y abre problemas de calidad sin
modificar clientes. Una auditoría accesible encolada termina como
`insufficient_evidence` hasta que un runner real aporte evidencia.

El forecast usa porcentajes configurados como escenarios sobre saldo abierto;
publica `causal: false`, confianza inicial 0.5 y permanece en revisión hasta la
aprobación de otro actor.

## Verificación

```bash
DATABASE_URL=postgres://... npm run test:next-evolution-control-plane
npm run test:tenant-isolation-tables
npm run build:edge
npm run build:pilot
```

Los flags `provider_activation_center_v1`, `unified_approvals_v1`,
`next_best_action_v1`, `advanced_treasury_forecast_v1`,
`model_governance_v1` y `continuous_accessibility_audits_v1` nacen apagados.
