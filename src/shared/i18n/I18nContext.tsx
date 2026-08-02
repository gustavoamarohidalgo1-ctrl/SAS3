/**
 * i18n mínimo sin dependencias — patrón de referencia para migrar componentes.
 *
 * Por qué sin librería: hoy hay un solo componente migrado y un catálogo
 * pequeño; React Context + `useMemo` cubren el caso sin peso extra en el
 * bundle ni superficie de dependencias. Es la misma lógica del ADR 0060
 * (router/estado propios): mantener la pieza casera mientras el tamaño lo
 * justifique y declarar criterios de salida verificables.
 *
 * Cómo añadir una clave:
 * 1. Agrégala al catálogo fuente `es.ts` con prefijo del componente
 *    (p. ej. `"activationFunnel.title"`); `CatalogKey` se deriva solo.
 * 2. `en.ts` está tipado como `Record<CatalogKey, string>`, así que `tsc`
 *    falla hasta que la traducción exista: ningún locale queda incompleto.
 * 3. Consúmela con `const { t } = useI18n();` y `t("tu.clave")`.
 *
 * Criterios de salida a una librería real (react-i18next, FormatJS, Lingui):
 * evaluar la migración cuando aparezca cualquiera de estos:
 * - interpolación de variables o pluralización (reglas CLDR);
 * - carga perezosa de catálogos por locale o por ruta;
 * - más de ~3 locales mantenidos a mano, o traducción por terceros
 *   (formatos ICU/XLIFF);
 * - formateo de fechas/números acoplado al catálogo (hoy vive aparte, en
 *   `shared/lib/formatters.ts` y en props `locale` regionales).
 *
 * Detección de locale: PENDIENTE. El locale es fijo `es` en `main.tsx`; el
 * trabajo futuro debe derivarlo del navegador o del perfil de la organización
 * y pasarlo a `<I18nProvider locale={...}>`.
 */

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { en } from "./en";
import { es, type CatalogKey } from "./es";

export type Locale = "es" | "en";
export type Translate = (key: CatalogKey) => string;

type I18nValue = { locale: Locale; t: Translate };

const catalogs: Record<Locale, Record<CatalogKey, string>> = { es, en };

// Español por defecto incluso sin provider: los tests y cualquier consumidor
// fuera del árbol principal siguen viendo la UI en su idioma actual.
const defaultValue: I18nValue = { locale: "es", t: (key) => es[key] };

const I18nContext = createContext<I18nValue>(defaultValue);

export function I18nProvider({
  locale = "es",
  children,
}: {
  locale?: Locale;
  children: ReactNode;
}) {
  const value = useMemo<I18nValue>(() => {
    const catalog = catalogs[locale] ?? es;
    return { locale, t: (key) => catalog[key] };
  }, [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
