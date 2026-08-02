# ADR 0028: telemetría cliente autenticada y sin PII

## Estado

Aceptado — 2026-07-27.

## Contexto

`CapabilityBoundary` emite una señal local cuando una pantalla falla, pero el
colector SLO regional no es un destino válido para el navegador: utiliza un
secreto dedicado que jamás debe publicarse como variable `VITE_`.

Enviar el error, URL, usuario u organización tampoco es necesario para alertar
que una capacidad está fallando y aumentaría el riesgo de privacidad.

## Decisión

Se introduce `OperationalTelemetryGateway` como puerto reemplazable:

- el runtime local usa un adaptador nulo y no transmite datos;
- el runtime Supabase invoca `ingest-client-telemetry` con la sesión actual;
- la Edge Function revalida el JWT mediante `auth.getUser()`;
- el contrato acepta exclusivamente `capability` y `releaseId`;
- región y request ID se agregan en el servidor;
- una cuota local permite 20 señales por minuto y sesión; su clave es un
  SHA-256 efímero del bearer, nunca se registra y la memoria se limita a 10,000
  claves por instancia;
- una segunda cuota PostgreSQL deriva la identidad de `auth.uid()` y aplica
  atómicamente 20 señales por minuto entre todas las instancias;
- el log estructurado no incluye usuario, organización, URL ni mensaje de
  error.

La función no usa `SUPABASE_SERVICE_ROLE_KEY` ni el secreto del colector SLO.
El gateway es best effort: una caída de observabilidad no bloquea la operación.

## Consecuencias

- Un agregador externo puede contar fallos por release, región y capacidad.
- La señal está conectada al plano de logs, pero no constituye evidencia SLO
  hasta configurar el sink, las métricas y las alertas productivas.
- La cuota local absorbe ráfagas y la cuota privada distribuida impide que
  varias instancias multipliquen el límite.
- `VITE_RELEASE_ID` es metadata pública; nunca contiene secretos ni datos de
  cliente.
