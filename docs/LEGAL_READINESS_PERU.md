# Preparación legal del piloto en Perú

Este documento es una puerta operativa, no una opinión legal. El repositorio
implementa controles técnicos, pero solo asesoría peruana autorizada puede
aprobar el tratamiento real, los textos contractuales y las prácticas de
cobranza del piloto. La decisión se registra en
`config/pilot-legal-readiness.json`; mientras figure `pending`,
`npm run check:legal-readiness` falla deliberadamente.

## Fuentes oficiales verificadas

- La Ley N.° 29733 y su nuevo Reglamento, aprobado por el Decreto Supremo
  N.° 016-2024-JUS, regulan el tratamiento de datos personales. El reglamento
  está vigente desde el 31 de marzo de 2025:
  https://www.gob.pe/institucion/anpd/normas-legales/6554453-16-2024-jus
- La ANPD indica que el titular debe inscribir sus bancos de datos personales;
  el trámite vigente es gratuito, automático y sujeto a fiscalización:
  https://www.gob.pe/8060-inscribir-informacion-en-el-registro-nacional-de-proteccion-de-datos-personales
- La ANPD publica un trámite separado para comunicar flujos transfronterizos:
  https://www.gob.pe/9253-inscribir-flujo-transfronterizo-de-datos-personales
- Indecopi recuerda que los artículos 61 y 62 del Código de Protección y
  Defensa del Consumidor prohíben métodos de cobranza que afecten reputación,
  privacidad, actividad laboral o imagen frente a terceros:
  https://www.gob.pe/institucion/indecopi/noticias/630341-inician-procedimiento-sancionador-contra-scotiabank-y-cobperu-por-humillar-a-usuario-durante-llamada-de-cobranza

## Matriz de aprobación

| Control | Evidencia que debe revisar asesoría | Condición técnica |
| --- | --- | --- |
| `dataProtection` | Roles de titular/encargado, inventario, finalidad y base jurídica, deber de informar, contratos, inscripción de bancos, procedimiento ARCO, retención, incidentes y subencargados | Siempre obligatorio |
| `consumerCollections` | Guiones, horarios, frecuencia, canales, trato digno, disputas, contacto a terceros y supervisión humana | Siempre obligatorio para el piloto de cobranza |
| `whatsappConsent` | Texto y prueba de opt-in/opt-out, plantillas, finalidad y trazabilidad del consentimiento | Obligatorio si el alcance contiene `messages` |
| `crossBorderTransfer` | Ubicación real de Supabase, Meta y demás proveedores, salvaguardas y comunicación/registro aplicable | Obligatorio si `PILOT_CROSS_BORDER_DATA=true` |

## Procedimiento de firma

1. El responsable legal revisa la configuración real, no solo este repositorio.
2. La evidencia aprobada se guarda en el sistema documental autorizado.
3. Se actualiza cada control con `status: "approved"`, responsable, fecha,
   expiración y una URI `https://` o `evidence://`; no se almacenan informes
   confidenciales en Git.
4. Se ejecuta `npm run check:legal-readiness` con el mismo
   `VITE_PILOT_CAPABILITIES` del release y, cuando corresponda,
   `PILOT_CROSS_BORDER_DATA=true`.
5. Un cambio de proveedor, país, finalidad, canal, plantilla o práctica de
   cobranza invalida la aprobación y obliga a volver el control a `pending`.

## Límites deliberados

El alcance recomendado no activa `messages` ni `automation`. El sistema ya
respeta consentimiento auditable, `do_not_contact`, disputas y horas
silenciosas configurables, pero no contiene por sí solo un calendario legal
peruano de feriados ni decide si una regla concreta aplica a cada relación
B2B/B2C. Esas capacidades no se habilitan para datos reales hasta que asesoría
defina la política y su evidencia.
