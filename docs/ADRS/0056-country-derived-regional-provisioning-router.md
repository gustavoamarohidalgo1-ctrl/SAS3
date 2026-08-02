# ADR 0056 — Router de provisioning regional derivado del país

## Estado

Aceptado.

## Contexto

El RPC regional ya impedía crear tenants en una base incompatible, pero el
caller todavía necesitaba conocer el proyecto destino. Exponer endpoints o
permitir que una interfaz enviara `dataRegion` trasladaría una decisión de
residencia al cliente.

## Decisión

`provision-organization` es una Edge Function interna que acepta exactamente
país e identidad mínima del tenant. El contrato prohíbe región, moneda, zona
horaria y campos adicionales.

Una tabla de routing compilada deriva región para PE/CO/EC/CL/MX. Los endpoints
y service role keys de exactamente dos proyectos se cargan desde
`PROVISIONING_REGIONAL_PROJECTS`, nunca desde el body. La invocación exige un
secreto interno independiente y conserva el idempotency key hasta el RPC.

El adaptador exige HTTPS, desactiva redirects, aplica timeout y tamaño máximo,
no registra el payload y valida que región, país, moneda y zona horaria de la
respuesta coincidan con la ruta esperada.

## Consecuencias

- El caller no puede elegir ni falsificar residencia.
- Un directorio parcial, extra o inseguro falla cerrado.
- La rotación de una service role key no cambia el dominio ni el contrato
  público.
- El router necesita que el usuario propietario ya exista en el proyecto Auth
  regional; la federación o saga de invitación continúa fuera de este contrato.
- Un shared secret protege la primera implementación. En producción debe
  residir en el gestor de secretos, rotarse y limitarse a la identidad del
  pipeline de onboarding.
