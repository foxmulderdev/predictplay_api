# Notificaciones personalizadas

Los endpoints usan AuthGuard y Bearer/cookie existentes. Los permisos se consultan
en MongoDB: admin global o GroupMember.role=owner. El cliente nunca decide el rol,
remitente, destinatarios ni suscripciones. No se alteran los recordatorios ni sus
cronjobs, VAPID, cifrado o registro de dispositivos.

## Contratos

`GET /api/push/custom/recipients?scope=pool&scopeId=<ObjectId>`

Respuesta: `{ "eligibleUsers": 10, "devices": 14 }`. No incluye datos personales.
Es una estimación actual: una suscripción guardada solo se confirma como caducada
cuando el proveedor responde 404/410. Los destinatarios se recalculan al enviar.

`GET /api/push/custom/pools/:poolId/recipients?search=Ana&page=1&pageSize=20`

Lista únicamente PoolMembers elegibles, después de validar admin/owner del grupo.
Devuelve `{ "items": [{ "userId": "...", "name": "Ana", "devices": 2 }],
"total": 1, "page": 1, "pageSize": 20 }`. Búsqueda literal por nombre (máximo
100 caracteres), página desde 1 y tamaño entre 1 y 100 (default 20). No devuelve
emails, endpoints ni claves; total corresponde al filtro de búsqueda.

`POST /api/push/custom`

```json
{
  "scope": "pool",
  "scopeId": "<ObjectId de quiniela>",
  "title": "Aviso de la quiniela",
  "body": "Recuerda revisar la próxima jornada.",
  "userIds": ["<ObjectId participante elegido>"],
  "confirm": true,
  "idempotencyKey": "<UUID v4 nuevo por mensaje>"
}
```

`userIds` es opcional para conservar el envío a todo el ámbito. Si se incluye,
debe tener entre 1 y 5000 IDs; se normalizan, ordenan y deduplican. Se validan todos
contra membresía, preferencia y suscripciones actuales antes de crear el envío y
antes de continuar sus lotes. Si alguno no es elegible, se devuelve 403 genérico
sin indicar qué ID falló ni si existe. Un arreglo vacío o null devuelve 400.
La selección forma parte de la idempotencia y se envía a todos los dispositivos
elegibles del snapshot de cada usuario seleccionado. No se incorporan nuevos
dispositivos a una campaña ya creada. Cambios posteriores de membresía/preferencia
se revalidan antes del envío a cada dispositivo; pueden provocar omisiones seguras.
Repetir una campaña completada solo consulta su auditoría, no revalida para reenviar.

Ámbitos:

- `group` + ObjectId: miembros del grupo. Owner de ese grupo o admin.
- `pool` + ObjectId: exclusivamente PoolMembers de la quiniela. Owner del grupo
  al que pertenece o admin. Ser owner no agrega automáticamente al remitente como
  destinatario de la quiniela.
- `self` + `scopeId: "self"`: prueba únicamente en las suscripciones del remitente.
  Requiere ser admin u owner de al menos un grupo. No acepta otro userId.
- `global` + `scopeId: "all"`: solo admin y solamente con
  `PUSH_CUSTOM_GLOBAL_ENABLED=true`. Por defecto está deshabilitado.

Todos los ámbitos filtran usuarios con pushNotificationsEnabled=true y dispositivos
Android, desktop o iOS. Se deduplican usuarios/endpoints. Al enviar se revalida la
membresía, el rol actual del remitente, la preferencia y que la suscripción siga
perteneciendo al usuario del snapshot. Cambios de cuenta/registro invalidan ese
destino; no se redirige el mensaje al nuevo usuario.

Título: 1–80 caracteres; cuerpo: 1–500; texto no vacío, sin HTML, controles ni
controles bidireccionales. El backend antepone `Administración ·` o `Owner ·` al
título y genera senderRole desde DB. El owner no puede enviar como administrador.
No es necesario enviar `destination` ni `url`. Para `scope=pool`, el backend siempre
construye `/#/pools/<scopeId>` e ignora un destination heredado. Para los demás ámbitos
destination sigue siendo opcional; por defecto usa el grupo correspondiente o home.
El campo `url` no forma parte del DTO. El destination opcional solo admite estas rutas internas, sin query strings, esquemas, codificación
porcentual, barras inversas ni dominios:

- `/#/home`, `/#/profile`, `/#/groups`, `/#/pools`
- `/#/groups/<ObjectId>`, `/#/pools/<ObjectId>`
- `/#/pools/<ObjectId>/rounds/<ObjectId>`

La aplicación debe implementar la navegación de las rutas que utilice y mantener
sus controles de acceso. Payload Web Push: `{ title, body, tag, data }`, donde data
contiene `type: "custom"`, `url`, `senderRole`, `scope`, `scopeId`, `notificationId`.
No se modificó Angular ni su service worker. Se revisó `public/push-sw.js`: ya
interpreta `data.type="custom"` y `data.url` con este formato de hash routing.

## Idempotencia y ejecución en Vercel

Cada POST procesa como máximo **5 dispositivos**, con timeout de 5 segundos por
envío. Devuelve `id`, `scope`, `scopeId`, `senderRole`, `status`, `eligibleUsers`,
`devices`, `attempted`, `accepted`, `failed`, `skipped`, `uncertain`, `remaining`,
`createdAt`, `updatedAt`. No expone suscripciones, destinatarios ni credenciales.

Si `remaining > 0`, repetir el mismo POST con **idéntico contenido y UUID** para
continuar. No crear UUID nuevos para continuar/reintentar una campaña. Cambiar el
contenido con el mismo UUID devuelve 409. Solicitudes concurrentes al mismo mensaje
devuelven 409 mientras esté ocupado; el lease vence tras 90 segundos. Una solicitud
completada devuelve la auditoría sin volver a enviar. No hay tareas en memoria ni
procesamiento posterior a la respuesta HTTP. Sin nuevas llamadas, los lotes
pendientes no avanzan automáticamente.

`GET /api/push/custom/:id` consulta el estado y contadores, únicamente para el
remitente original que aún conserve permisos en ese ámbito. No realiza envíos.

Cada dispositivo se reserva atómicamente antes de contactar al proveedor. No se
reintentan destinos ya reservados, incluso tras un timeout o interrupción: garantiza
como máximo un intento por dispositivo/campaña. `uncertain` refleja reservas sin
resultado registrado (también puede aparecer durante un envío activo). `complete`
significa que no quedan destinos por intentar, no que todos se entregaron.
`accepted` significa aceptado por el proveedor, no leído ni mostrado al usuario.
TTL del mensaje: 60 segundos. Un push ya aceptado no puede retirarse si después
cambia la cuenta del dispositivo; sigue siendo necesaria la gestión de sesión
del cliente prevista en el soporte push existente.

## Antispam y auditoría

- Un mensaje nuevo cada 60 segundos por remitente, incluidas pruebas.
- Uno cada 10 minutos por grupo o quiniela, compartido entre remitentes.
- Global: uno por hora; pruebas: una por minuto por usuario.
- Máximo 20 campañas nuevas por remitente y día UTC.
- Máximo 5000 dispositivos por campaña; exceso: 413, sin envío parcial.
- Límite alcanzado: 429. Los lotes del mismo UUID no consumen una campaña nueva.

La campaña y las reservas de frecuencia se crean en una transacción de Atlas.
Colecciones nuevas: `custompushes` (auditoría y snapshot interno, sin claves de
suscripción) y `custompushlimits` (límites). La auditoría conserva remitente/rol,
contenido, ámbito, fechas, cantidades y resultado. No tiene TTL para no reabrir
claves de idempotencia; definir retención operacional antes de purgarla. Si se
deshabilita autoIndex, crear el índice único actorId+idempotencyKey antes de usar.

No se instalaron dependencias. Única variable nueva opcional:
`PUSH_CUSTOM_GLOBAL_ENABLED=true`. Conservar las variables VAPID y de cifrado actuales.
La compilación y pruebas funcionales quedan pendientes; no se ejecutaron por
instrucción. Los endpoints previos, incluido el push-test de participantes,
conservan su contrato; los límites descritos corresponden a `/push/custom`.
