# ADR 0001: monolito modular como arquitectura predeterminada

- Estado: aceptado
- Fecha: 2026-07-27

## Contexto

El producto requiere consistencia en pagos, saldos y crédito, pero todavía no
tiene evidencia de carga que justifique servicios distribuidos. Separarlo
prematuramente añadiría fallos de red, consistencia eventual y operación extra.

## Decisión

Mantener un despliegue principal con módulos de negocio explícitos, una base
PostgreSQL y comunicación asíncrona mediante Outbox. Los módulos exponen casos
de uso, contratos y eventos; la UI depende de esas fronteras.

## Consecuencias

Las transacciones financieras permanecen simples y el despliegue es económico.
Se necesitan fitness functions para evitar que el monolito pierda sus fronteras.
Una capacidad solo se extraerá usando los umbrales de
`ARCHITECTURE_2031.md`.
