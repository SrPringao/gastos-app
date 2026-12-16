# Notificaciones del banco

Detecta los cargos que no entraron con el atajo de Apple Pay y los propone en **Por revisar**.

```
Notificación del banco o de Wallet
  -> Atajo: POST /api/bank-notifications
  -> 23:59 (México): /api/cron/bank-review
       Haiku separa las compras y lee comercio, monto y tarjeta
       El código asigna la cuenta y descarta lo ya registrado
  -> Push -> /por-revisar: agregar, dividir o rechazar
```

## Atajo

`POST https://TU-DOMINIO/api/bank-notifications`

- `Authorization: Bearer TU_TOKEN` (el mismo tipo de token del atajo de Apple Pay; identifica al usuario)
- `Content-Type: application/json`

```json
{ "app": "BBVA", "title": "Compra con TDC", "body": "COMPRA TDC EN OXXO $74.50 14 noviembre 15:23h" }
```

Manda el texto tal cual, al momento de recibirlo: la hora la pone el servidor. Para Wallet, `app` debe ser `Wallet`.

Responde `{ "success": true, "stored": true }`. Los códigos de autorización, los avisos vacíos y los que no traen un monto responden `stored: false` y no se guardan.

## Puesta en marcha

1. Crear columnas y tablas en la base **antes** de desplegar: `npx tsx scripts/add-bank-notifications.ts` (usa `DATABASE_URL` de `.env.local`).
2. Variables en Vercel: `ANTHROPIC_API_KEY` y `CRON_SECRET`.
3. En Cuentas, llenar banco y últimos 4 dígitos de cada tarjeta.

Para probar sin esperar a la noche:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" "https://TU-DOMINIO/api/cron/bank-review"
```

## Reglas (`lib/bank-review/match.ts`)

- Un cargo acepta una notificación del banco y una de Wallet. Tres compras iguales son tres cargos; la copia de Wallet, hasta 15 días después, no es uno nuevo.
- Se compara contra gastos y propuestas, también rechazadas, con su monto original aunque se haya dividido.
- Cuenta: últimos 4 dígitos, nombre de Wallet, única tarjeta del banco, última elegida para ese banco, sugerencia de la IA. Si nada aplica, se pide elegir.

Las notificaciones que no son compras se borran al revisarlas; las demás, a los 45 días. Si la IA falla, quedan pendientes para la siguiente noche.
