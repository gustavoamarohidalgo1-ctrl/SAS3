# Plataforma de evolución empresarial

La migración `202608030006_enterprise_experience_and_governance.sql` convierte
la siguiente capa de experiencia, finanzas, seguridad y extensibilidad en
estado autoritativo por organización. La interfaz principal está en
Configuración → General → Evolución empresarial.

## Capacidades

- Workspaces por rol, paleta de comandos y búsqueda por cliente, RUC, teléfono,
  correo, factura, referencia de pago y documento.
- Operaciones masivas con vista previa de hasta 5,000 objetivos, digest,
  idempotencia, aprobación separada y ventana de reversión.
- Guardas contra fatiga de contacto, horarios, disputas y vulnerabilidad.
- Feedback del portal asociado a una sesión de un solo uso.
- Pagos no identificados, checklist de cierre, notas de crédito, diferencias de
  cambio y castigos como solicitudes; ningún ajuste se aplica sin aprobación.
- Referencias SAML/OIDC, aprovisionamiento SCIM, acceso condicional y sesiones
  sin persistir tokens o metadatos secretos.
- Clasificación de datos, exportaciones con marca de agua y archivado frío con
  manifiestos verificables.
- Extensiones y webhooks en sandbox, con referencias a Vault/KMS y sin secretos
  en PostgreSQL.
- Catálogo de métricas, costes por tenant, recorridos sintéticos, cohortes,
  causas, mapas, desempeño y análisis de equidad con supresión por privacidad.
- Explicaciones de automatización con evidencia, política, modelo, confianza y
  revisión humana obligatoria.

## Límites de autoridad

Los registros `saml`, `oidc`, `scim`, webhooks y extensiones describen una
configuración pendiente o activa, pero no sustituyen la validación del
proveedor. Las credenciales viven en el broker de secretos. Los estados
externos solo avanzan cuando un worker o webhook aporta evidencia real.

La automatización empresarial únicamente marca como aprobados los recorridos
que puede verificar dentro de PostgreSQL. Los recorridos que dependen de un
proveedor terminan como `insufficient_evidence`, nunca como éxito simulado.

## Verificación

```bash
DATABASE_URL=postgres://... npm run test:enterprise-experience
npm run test:migration-policy
npm run test:tenant-isolation-tables
npm run build:edge
```

Los feature flags `enterprise_experience_v1`,
`governed_bulk_operations_v1`, `enterprise_identity_v1`,
`portfolio_intelligence_v1` y `extension_platform_v1` se crean apagados.

