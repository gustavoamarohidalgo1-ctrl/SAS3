# Seguridad del navegador

`public/_headers` es el contrato desplegable de encabezados. Exige:

- CSP sin `unsafe-inline` ni `unsafe-eval`;
- scripts, estilos y fuentes del mismo origen;
- conexiones únicamente al origen y proyectos Supabase por HTTPS/WSS;
- prohibición de objetos, iframes externos, cámara, micrófono y geolocalización;
- `nosniff`, aislamiento de opener y política estricta de referencia;
- caché inmutable para assets con hash y `no-store` para `index.html`.

Los indicadores dinámicos usan `<progress>` o atributos SVG, no estilos inline.
`npm run test:browser-security` impide relajar accidentalmente estas
directivas. Si el hosting no interpreta archivos `_headers`, el mismo conjunto
de encabezados debe configurarse en su CDN o reverse proxy y comprobarse sobre
la URL desplegada.

La CSP local es un contrato de configuración, no evidencia de que el proveedor
la haya aplicado. Antes de producción se debe inspeccionar la respuesta HTTPS
real y registrar esa comprobación junto al release.
