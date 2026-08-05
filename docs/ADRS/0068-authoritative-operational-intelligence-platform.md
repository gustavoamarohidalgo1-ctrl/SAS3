# ADR 0068: plataforma operativa autoritativa

Estado: Aceptado — 2026-08-03

## Contexto

El producto tenía experiencias útiles de planificación, notificaciones,
reportes, seguridad y experimentación que persistían únicamente en el
navegador. Ese estado no podía coordinar usuarios, demostrar separación de
funciones ni servir como evidencia productiva.

## Decisión

Adoptar un plano autoritativo multiempresa para la bandeja operativa,
experimentos, preferencias, integradores, retención, portal y continuidad. La
SPA usa un único contrato; PostgreSQL deriva la organización del JWT, aplica
RLS y conserva auditoría. El trabajo eventual usa un worker independiente con
leases, reintentos y credenciales resueltas fuera de la base.

Los resultados históricos se etiquetan como no causales. La publicación de un
modelo o la activación de un integrador requiere aprobación humana y evidencia
externa. Passkeys, push, modelos y entregas almacenan referencias del proveedor,
nunca material criptográfico o credenciales.

## Consecuencias

- Las superficies conectadas dejan de fabricar éxito local.
- La operación simultánea converge mediante versiones, idempotencia y leases.
- La base incorpora más tablas, pero mantiene consistencia financiera y
  aislamiento en el mismo límite transaccional.
- Credenciales, VAPID, WebAuthn, proveedores de pago, bancos, PSE/OSE y ERP
  siguen siendo dependencias externas que fallan cerrado hasta configurarse.
