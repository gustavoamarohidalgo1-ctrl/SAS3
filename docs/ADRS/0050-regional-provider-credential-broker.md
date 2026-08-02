# ADR 0050 — Broker regional para credenciales de proveedores

## Estado

Aceptado — 2026-07-27.

## Contexto

Un JSON por variable de entorno es simple para un piloto, pero no permite
rotar, revocar y auditar secretos de 2,000 organizaciones sin redesplegar
workers. También aumenta el radio de exposición porque cada proceso recibe el
catálogo completo.

## Decisión

Banco y tributación usan un resolvedor configurable. Cuando están presentes
URL, identidad workload y región, consulta un broker antes de cada trabajo con
organización, capacidad y región explícitas. La respuesta debe incluir una
credencial efímera, versión, vencimiento y región coincidente.

El resolvedor:

- no almacena tokens en caché;
- observa cambios de configuración sin reiniciar el worker;
- exige HTTPS y deshabilita redirects;
- limita tiempo y tamaño de respuesta;
- rechaza credenciales con menos de 30 segundos de vigencia;
- clasifica disponibilidad como temporal y violaciones de autorización o
  región como definitivas;
- falla cerrado si la configuración está incompleta.

El JSON existente permanece como adaptador de transición solo cuando el broker
está totalmente ausente.

## Consecuencias

Una rotación se usa en el trabajo siguiente y cada worker recibe únicamente el
secreto solicitado. Se añade el broker como dependencia operativa, por lo que
necesita SLO, identidad workload y despliegue regional. Las pruebas locales
demuestran el handoff y la rotación, pero `secretsRegionScoped` solo puede
considerarse cumplido con evidencia del proveedor real.
