# Catálogo de componentes CobraClaro

Este catálogo documenta los patrones reutilizables del workspace. La fuente de
verdad visual final está en `src/styles/feature-polish.css`; los componentes deben
usar variables de tema y conservar navegación por teclado, foco visible y
contraste WCAG AA.

## Superficies

### Primitives React

- `ProductSectionHeading`: jerarquía consistente con icono, eyebrow,
  descripción y acciones opcionales.
- `ProductState`: vacío, error, advertencia o éxito con región accesible.
- `ProductSegmentedControl`: selección mutuamente excluyente operable con
  teclado.
- `ProductStatus`: estado semántico que siempre conserva una etiqueta textual.

La implementación está en `src/shared/components/ProductUI.tsx` y cuenta con
pruebas unitarias propias.

- `panel`: contenedor de contenido con borde y elevación moderada.
- `suite-heading`: encabezado para centros operativos de alto nivel.
- `suite-grid` y `suite-card`: composición responsive de herramientas.
- `advanced-heading`: encabezado compacto dentro de un panel.
- `form-status`: resultado anunciado mediante una región accesible.

## Estados

- Éxito: `--prem-success` y `--prem-success-bg`.
- Advertencia: `--prem-warning` y `--prem-warning-bg`.
- Error o acción destructiva: `--prem-danger` y `--prem-danger-bg`.
- Información: `--prem-info` y `--prem-info-bg`.

Los estados no dependen únicamente del color: deben incluir texto, icono o
etiqueta. Las operaciones remotas muestran explícitamente si son autoritativas,
locales, están en cola o requieren configurar un proveedor.

## Controles

Los botones críticos exigen confirmación o aprobación. Los formularios muestran
unidades, moneda y límites. Las tablas grandes usan paginación o
`content-visibility`; no deben renderizar colecciones ilimitadas.

## Validación

El catálogo queda protegido por TypeScript, ESLint, pruebas unitarias, Playwright,
axe, regresión visual y los presupuestos de chunks definidos por el proyecto.

## Variantes de producto

- Preset `classic`: material sobrio y elevación mínima.
- Preset `executive`: jerarquía financiera y superficies elevadas.
- Preset `contrast`: bordes reforzados y texto secundario de alto contraste.
- Geometría `soft` o `structured`.
- Dashboard `executive` u `operational`, con modo presentación.
- Tablas `comfortable` o `compact`, con agrupación y columnas configurables.
- Navegación móvil y favoritos configurables por usuario.
- Comparador `ClientComparisonPanel` con selección máxima de tres clientes.
- `DashboardGoalPanel` con progreso accesible y brecha mensual explicada.
