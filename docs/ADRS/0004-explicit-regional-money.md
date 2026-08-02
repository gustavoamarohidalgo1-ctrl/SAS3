# ADR 0004: dinero regional explícito

- Estado: aceptado
- Fecha: 2026-07-27

## Contexto

CobraClaro debe operar en Perú, Colombia, Ecuador, Chile y México. Un número
decimal sin moneda no permite distinguir PEN, COP, USD, CLP o MXN, y el uso
directo de coma flotante introduce errores acumulativos en saldos.

## Decisión

Cada entidad financiera almacena un código de moneda soportado. El dominio
convierte importes a unidades menores enteras antes de sumar o restar. La base
usa `numeric(18,4)` para no redondear silenciosamente antes de sus restricciones
y valida los dígitos permitidos por moneda.

Organización, cliente, factura, pago, promesa, evaluación y conciliación quedan
unidos por claves foráneas que incluyen moneda. Los eventos que publican
importes incluyen siempre `currency`. Los adaptadores validan el código recibido
y la interfaz formatea según la moneda del workspace.

Las decisiones de crédito del runtime productivo se recalculan sobre datos
autoritativos; el navegador solo solicita la evaluación.

## Consecuencias

- No es posible crear relaciones financieras entre monedas incompatibles.
- CLP admite cero decimales; PEN, COP, USD y MXN admiten dos.
- Agregar otra moneda exige actualizar explícitamente el catálogo de dominio y
  PostgreSQL, además de sus pruebas.
- La lógica equivalente en el piloto local y el RPC debe conservar pruebas de
  contrato hasta que un servicio de aplicación compartido ejecute ambos casos.
