# ADR 0034: recuperación acotada de chunks obsoletos

## Estado

Aceptado — 2026-07-27.

## Contexto

Las capacidades se cargan mediante imports dinámicos. Una pestaña abierta antes
de un despliegue conserva referencias a los chunks de su release; si el
alojamiento retira o no propaga uno de esos archivos, Vite emite
`vite:preloadError`.

La política principal sigue siendo publicar todos los chunks antes del HTML y
conservar los assets anteriores durante la ventana de rollback. Aun así, una
recarga defensiva mejora la recuperación frente a una publicación incompleta o
una pestaña excepcionalmente antigua. Recargar sin límite convertiría una
release defectuosa en un ciclo que inutiliza toda la aplicación.

## Decisión

`installStaleReleaseRecovery` escucha `vite:preloadError` antes de montar React.
Permite exactamente una recarga automática por `VITE_RELEASE_ID` y sesión del
navegador:

1. guarda una marca sin datos personales en `sessionStorage`;
2. cancela el primer error y recarga para obtener el HTML vigente;
3. si el mismo release vuelve a fallar, no cancela el evento;
4. React entrega entonces el fallo a `CapabilityBoundary`, que conserva shell,
   sesión y navegación.

Si `sessionStorage` está bloqueado, no se intenta la recarga automática porque
no existe una forma durable de evitar el ciclo.

## Consecuencias

- Una pestaña desactualizada puede adoptar la release vigente sin intervención.
- Una release rota solo provoca una recarga automática, nunca una recarga
  infinita.
- El mecanismo no inspecciona ni transmite el error original.
- La recuperación es una segunda barrera; no autoriza borrar temprano los
  assets anteriores ni cachear el HTML de forma inmutable.
- Las pruebas ejercitan primera falla, falla repetida, cambio de release,
  almacenamiento bloqueado y desinstalación del listener.
