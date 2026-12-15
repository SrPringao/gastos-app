# MCP de Expensebro

Servidor MCP para consultar y registrar finanzas desde Claude, otros asistentes, widgets o scripts.

| Campo | Valor |
|---|---|
| Transporte | Streamable HTTP, sin sesión (solo `POST`) |
| URL | `https://<tu-dominio>/api/mcp` |
| Encabezado | `Authorization: Bearer gastos_...` |

El token es el mismo tipo que usan los Atajos. Se genera en **Configuración > Agregar automatización > Conecta Claude y otros servicios (MCP)**. Cualquier token activo funciona, pero conviene uno por servicio para poder revocarlos por separado. Da acceso completo de lectura y escritura a la cuenta de su dueño.

## Conectar

**Claude (web, escritorio y móvil):** Configuración > Conectores > Agregar conector personalizado. Pon la URL y, en **Request headers**, `Authorization` con valor `Bearer gastos_...` (con la palabra Bearer y el espacio). Esa sección está en beta y no aparece en todas las cuentas. Para cambiar el token hay que quitar el conector y agregarlo de nuevo.

**Claude Code:**

```bash
claude mcp add --transport http expensebro https://<tu-dominio>/api/mcp --header "Authorization: Bearer gastos_..."
```

**Sin IA (script, Scriptable, Atajos):** es un `POST` normal.

```bash
curl https://<tu-dominio>/api/mcp \
  -H "Authorization: Bearer gastos_..." \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_summary","arguments":{}}}'
```

Los datos vienen en `result.structuredContent`. Si la herramienta falló, `result.isError` es `true` y el motivo está en `result.content[0].text`.

## Herramientas

Montos en pesos con decimales, nunca centavos. Fechas `AAAA-MM-DD`, `hoy`, `ayer` o `antier`; meses `AAAA-MM`. Cuentas y categorías por nombre o id.

| Consulta | Para qué |
|---|---|
| `get_summary` | Todo el mes en una llamada. La indicada para widgets |
| `list_expenses` | Buscar gastos por mes, rango, cuenta, categoría o texto |
| `get_spending_breakdown` | Totales por categoría, cuenta o día |
| `get_monthly_history` | Gastado contra presupuesto, hasta 24 meses |
| `check_budget_impact` | Simular un gasto sin registrarlo |
| `list_accounts`, `list_categories` | Catálogos |
| `list_frequent_merchants` | Botones de captura rápida |
| `list_fixed_expenses` | Gastos fijos y cuáles están pagados |
| `get_upcoming_payments` | Tarjetas, deudas y fijos pendientes |
| `get_net_worth` | Patrimonio completo |
| `list_exchange_expenses` | Intercambio (solo con la función encendida) |

| Cambio | Para qué |
|---|---|
| `add_expense`, `update_expense`, `delete_expense` | Gastos. Borrar es definitivo |
| `add_category` | Crear categoría |
| `set_budget` | Presupuesto de un mes o por defecto |
| `add_fixed_expense`, `update_fixed_expense`, `set_fixed_expense_paid` | Gastos fijos |
| `mark_card_payment` | Marcar pagada la fecha vigente de una tarjeta |
| `add_net_worth_entry`, `update_net_worth_entry` | Patrimonio |
| `add_exchange_expense` | Intercambio (solo con la función encendida) |

## Código

- `app/api/mcp/route.ts`: autenticación y transporte.
- `lib/mcp/server.ts`: instrucciones para la IA y definición de herramientas.
- `lib/mcp/reports.ts`: lecturas; reutilizan los cálculos de la app.
- `lib/mcp/support.ts`: fechas, montos, búsqueda de cuentas y errores.

Al agregar una herramienta, marca bien sus `annotations`: los clientes usan `readOnlyHint` para decidir qué puede correr sin confirmación.
