# Guía de estilos

CobraClaro no usa framework CSS. Los estilos activos viven en `src/styles.css`
(contratos base) y `src/styles/` (`workspace-refresh.css`,
`professional-workspace.css`, `workspace-theme.css`, `fintech-premium.css`,
`design-refinement.css` y `feature-polish.css`),
importados en ese orden desde `src/main.tsx`. Las capas históricas
`workspace-refresh.css` y `professional-workspace.css` permanecen activas porque
contienen contratos estructurales del shell y de varias vistas operativas.
La fuente de verdad de los valores repetidos son los design tokens
definidos como custom properties en `:root` de `src/styles.css`; la capa
premium define sus propios tokens `--prem-*` en
`src/styles/fintech-premium.css` (con variante oscura en el mismo
archivo).

`feature-polish.css` es la capa final para los presets de marca, la presentación
ejecutiva y los primitives interactivos compartidos. No se debe crear una
nueva capa global para ajustes puntuales: se modifica el dueño semántico o esta
autoridad final.

## Tokens

Los valores se derivaron del CSS existente; ningún token introduce un
valor nuevo. Los tokens de color heredados (`--ink`, `--muted`,
`--forest`, `--teal`, `--mint`, `--lime`, `--coral`, `--amber`,
`--line`, `--paper`, `--cream`, `--surface-soft`, `--accent`,
`--warning`, `--danger`, `--shadow`) tienen variante en
`:root[data-theme="dark"]`. Los tokens listados abajo son estáticos:
valen lo mismo en claro y en oscuro.

### Tipografía

| Token | Valor | Uso |
| --- | --- | --- |
| `--font-sans` | `"Avenir Next", "Segoe UI", system-ui, sans-serif` | Texto general |
| `--font-display` | `"Manrope", sans-serif` | Titulares y cifras destacadas |
| `--text-2xs` | `8px` | Etiquetas mínimas |
| `--text-xs` | `9px` | Metadatos |
| `--text-sm` | `10px` | Texto auxiliar |
| `--text-md` | `11px` | Texto de tabla y controles |
| `--text-lg` | `12px` | Texto base de paneles |
| `--text-xl` | `13px` | Énfasis |
| `--font-semibold` | `600` | |
| `--font-bold` | `700` | |
| `--font-extrabold` | `800` | |

### Espaciado

Escala en píxeles, nombrada por su valor: `--space-6`, `--space-7`,
`--space-8`, `--space-9`, `--space-10`, `--space-11`, `--space-12`,
`--space-14`, `--space-16`, `--space-20`, `--space-24`. Aplica a `gap`,
`padding` y `margin` de un solo valor.

### Radios

| Token | Valor |
| --- | --- |
| `--radius-7` | `7px` |
| `--radius-8` | `8px` |
| `--radius-9` | `9px` |
| `--radius-sm` | `10px` (heredado) |
| `--radius-11` | `11px` |
| `--radius-20` | `20px` |

`--radius-sm` es el token original del proyecto; el resto sigue la
convención `--radius-<px>`.

### Colores estáticos

| Token | Valor | Rol |
| --- | --- | --- |
| `--white` | `#ffffff` | Blanco puro (texto sobre acento, fondos) |
| `--slate` | `#475569` | Gris de texto secundario fuerte |
| `--slate-light` | `#55677f` | Gris azulado intermedio |
| `--steel` | `#8ba3c4` | Bordes y texto tenue en oscuro |
| `--sky` | `#9cc4e8` | Acento azul claro |
| `--sky-soft` | `#e6eef8` | Fondo azul pálido |
| `--navy` | `#2b3b52` | Texto azul oscuro |
| `--forest-soft` | `#33507a` | Variante clara de `--forest` |
| `--success` | `#1e6e46` | Éxito |
| `--success-soft` | `#e2f2e8` | Fondo de éxito |
| `--warning-strong` | `#8a5a10` | Ámbar oscuro |
| `--danger-strong` | `#a53c26` | Coral oscuro |
| `--overlay-ink` | `rgba(15, 23, 42, 0.05)` | Veladura oscura |
| `--overlay-soft` | `rgba(255, 255, 255, 0.055)` | Veladura clara sutil |
| `--overlay-strong` | `rgba(255, 255, 255, 0.09)` | Veladura clara visible |

Para colores que cambian con el tema usa los tokens heredados
(`--ink`, `--muted`, `--teal`, `--line`, `--paper`, `--cream`, etc.).
No los reemplaces por su hexadecimal del tema claro: perderían la
variante oscura.

### Capas (z-index)

| Token | Valor | Elemento |
| --- | --- | --- |
| `--z-base` | `1` | Apilamiento local |
| `--z-raised` | `2` | Apilamiento local elevado |
| `--z-topbar` | `20` | Barra superior fija |
| `--z-overlay` | `35` | Velo móvil |
| `--z-sidebar` | `40` | Navegación lateral |
| `--z-modal` | `100` | Fondos de modal |
| `--z-toast` | `150` | Notificaciones |

Cualquier capa nueva debe ubicarse en esta escala, no introducir
números sueltos.

### Tokens `--prem-*` (capa fintech premium)

Definidos en `:root` de `src/styles/fintech-premium.css`, todos con
variante sincronizada en `:root[data-theme="dark"]` del mismo archivo:

| Token | Rol |
| --- | --- |
| `--prem-ink` / `--prem-ink-soft` / `--prem-muted` | Jerarquía de texto (titulares, énfasis, secundario) |
| `--prem-canvas` / `--prem-surface` / `--prem-subtle` | Fondo de app, tarjetas, rellenos internos |
| `--prem-border` / `--prem-border-strong` | Bordes base y de hover |
| `--prem-accent` / `--prem-accent-strong` / `--prem-accent-soft` / `--prem-ring` | Acento interactivo y anillo de foco |
| `--prem-success(-bg)` / `--prem-warning(-bg)` / `--prem-danger(-bg)` / `--prem-info(-bg)` | Parejas texto/fondo de badges semánticos |
| `--prem-radius` / `--prem-radius-lg` | Radios de la capa (12px / 14px) |
| `--prem-shadow-sm` / `--prem-shadow-md` | Sombra de reposo y de elevación (hover) |
| `--prem-ease` / `--prem-fast` / `--prem-med` | Curva y duraciones de micro-interacciones |

Las transiciones nuevas usan `var(--prem-fast)`/`var(--prem-med)` con
`var(--prem-ease)` y quedan cubiertas por las reglas globales de
`prefers-reduced-motion`.

### Sombras

`--shadow` (con variante oscura) es la sombra estándar de tarjetas y
paneles. `box-shadow: none` se sigue escribiendo literal.

## Convención de nombres de clases

El código existente usa kebab-case con bloques por componente y
descendientes prefijados: `.client-card` con `.client-card-data`,
`.client-contact`; `.metric-card` con `.metric-value`, `.metric-title`.
Los estados y variantes se expresan como clase adicional
(`.metric-helper.up`, `.metric-helper.down`) o como clase propia de
rol (`.ghost-button`, `.secondary-button`, `.icon-button`). No hay
metodología BEM; sigue el patrón del componente vecino antes que
inventar uno nuevo. Las excepciones de tema oscuro viven en
`src/styles/workspace-theme.css` bajo `:root[data-theme="dark"]`.

## Regla para código nuevo

- Un valor que ya tiene token debe escribirse como `var(--token)`,
  nunca como literal duplicado.
- Si un valor nuevo se repite cinco veces o más, se promueve a token
  en `:root` de `src/styles.css` siguiendo la convención de su
  categoría (`--space-<px>`, `--radius-<px>`, nombre evocativo para
  colores) y se documenta en esta guía.
- Los literales de un solo uso (tamaños puntuales, `clamp()` de
  portada, posiciones) pueden quedar hardcodeados.
- No se migran a tokens heredados los hexadecimales cuyo token tiene
  variante oscura (p. ej. `#64748b` → `--muted`), porque el literal es
  estático y el token cambia con el tema; esa migración requiere
  revisión visual del tema oscuro y se hará aparte.

## Contratos de componentes

Los primitives React reutilizables viven en
`src/shared/components/ProductUI.tsx`: `ProductSectionHeading`, `ProductState`,
`ProductSegmentedControl` y `ProductStatus`. Una capacidad nueva debe preferir
estos contratos antes de copiar encabezados, estados vacíos o selectores.

- Los botones de acción primaria usan `.primary-button`; los secundarios,
  `.secondary-button`; y las acciones de icono siempre requieren
  `aria-label` y `.icon-button`.
- Paneles operativos usan `.panel`, encabezado con `.eyebrow` + `h2` y un
  estado vacío explícito. Los estados no se comunican solo mediante color.
- Popovers (`.command-results`, `.notification-popover`,
  `.contextual-help`) se anclan al disparador, respetan la escala de capas y
  deben poder cerrarse o abandonarse con teclado.
- Tablas de cartera mantienen selección accesible, encabezados visibles y
  una alternativa de exportación; la densidad responde a
  `data-density="comfortable|compact"`.

## Control de regresión visual

Las referencias de Resumen y Cartera viven en
`e2e-visual/__screenshots__`. `npm run test:visual-regression` compara las
vistas desktop y móvil; `npm run test:visual-regression:update` actualiza las
referencias después de una revisión consciente. El workflow
`.github/workflows/visual-regression.yml` publica los diffs cuando una
comparación falla.
