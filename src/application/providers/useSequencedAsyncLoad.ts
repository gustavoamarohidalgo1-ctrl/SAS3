import { useCallback, useMemo, useRef } from "react";

// Guardia de carreras para cargas asíncronas: next() abre una secuencia nueva
// e invalida las anteriores; solo la secuencia vigente (isCurrent) puede
// publicar estado. invalidate() descarta respuestas en vuelo sin abrir otra
// carga (por ejemplo al cerrar sesión) y peek() lee la secuencia vigente sin
// avanzarla. El objeto devuelto es estable entre renders para poder declararlo
// en las dependencias de useCallback/useEffect.
export function useSequencedAsyncLoad() {
  const sequence = useRef(0);
  const next = useCallback(() => ++sequence.current, []);
  const peek = useCallback(() => sequence.current, []);
  const isCurrent = useCallback(
    (token: number) => token === sequence.current,
    [],
  );
  const invalidate = useCallback(() => {
    sequence.current += 1;
  }, []);
  return useMemo(
    () => ({ next, peek, isCurrent, invalidate }),
    [next, peek, isCurrent, invalidate],
  );
}
