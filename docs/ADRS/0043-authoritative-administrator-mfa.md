# ADR 0043 — MFA autoritativo para administradores

## Estado

Aceptado — 2026-07-27.

## Contexto

La arquitectura exigía autenticación multifactor para administradores, pero la
sesión solo conservaba identidad y los RPC aceptaban un JWT de un solo factor.
Una restricción implementada únicamente en React podía omitirse invocando
PostgreSQL directamente.

## Decisión

- Supabase Auth administra factores TOTP y eleva la sesión de `aal1` a `aal2`.
- El módulo de identidad valida nombre y código sin depender de React o
  Supabase.
- La interfaz nunca persiste el secreto TOTP; solo lo mantiene durante el
  enrolamiento y lo elimina después de verificar.
- Un trigger común rechaza inserciones y actualizaciones financieras o
  administrativas de miembros `owner/admin` si el JWT no acredita `aal2`.
- Workers y procesos de servicio, sin identidad de usuario, conservan sus
  controles propios y no simulan un nivel de autenticación humano.
- Los roles operativos `collector/sales` no adquieren MFA implícitamente; sus
  permisos continúan limitados por RLS y RPC.

## Consecuencias

Una sesión administrativa robada después de autenticarse solo con contraseña no
puede mutar cartera, integraciones, equipo o credenciales API. Las lecturas
siguen disponibles para permitir recuperar la sesión desde ajustes. El sistema
debe habilitar TOTP en Supabase antes de producción y los clientes que ejecuten
mutaciones administrativas deben manejar el error `42501` solicitando elevar la
sesión. La prueba SQL demuestra que AAL ausente/AAL1 fallan, AAL2 funciona y un
rol operativo autorizado no cambia de política.
