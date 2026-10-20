# Recordatorios Web Push

## Dependencias y configuración

Instalar manualmente en la raíz de la API (no se instalaron paquetes como parte del cambio):

```sh
npm install web-push
npm install --save-dev @types/web-push
```

La dependencia y sus tipos son necesarios para compilar la integración. No se cambian versiones de NestJS.

Variables requeridas para habilitar envíos:

- `VAPID_PUBLIC_KEY`: clave pública VAPID base64url.
- `VAPID_PRIVATE_KEY`: clave privada VAPID base64url, solo en el entorno del servidor.
- `VAPID_SUBJECT`: contacto del operador, por ejemplo `mailto:soporte@example.com`.
- `PUSH_CRON_SECRET`: secreto aleatorio de al menos 32 caracteres, distinto de JWT_SECRET.
- `PUSH_SUBSCRIPTION_ENCRYPTION_KEY`: 32 bytes aleatorios codificados en base64. Mantener estable; cambiarla sin migrar los datos hace ilegibles las suscripciones existentes.

Las claves VAPID se generan una vez mediante `web-push.generateVAPIDKeys()`. La clave de cifrado se genera con `crypto.randomBytes(32).toString('base64')`. Guardar las claves privadas y secretos directamente en el gestor de variables de entorno, nunca en el repositorio, logs o respuestas de la API. Compartir únicamente VAPID_PUBLIC_KEY con el cliente.

## Suscripciones

`POST /api/push/subscriptions`, con el AuthGuard existente (Bearer de Tino o cookie), recibe:

```json
{
  "endpoint": "https://fcm.googleapis.com/...",
  "keys": { "p256dh": "<clave pública del navegador>", "auth": "<clave auth>" },
  "platform": "android"
}
```

Responde `{ "registered": true }`. No recibe userId. Admite varios endpoints por usuario. Reasigna un endpoint al usuario autenticado únicamente si presenta las mismas claves p256dh y auth existentes; compara atómicamente el propietario y cifrado anteriores y vuelve a cifrar para el nuevo propietario. El índice único endpointHash evita duplicados. Enviar endpoint, keys y platform, no el objeto completo con expirationTime. platform admite android/desktop/ios; ios se rechaza. Omitir platform conserva la existente y usa unknown en registros nuevos. Solo android/desktop son elegibles para envíos manuales o diarios.

## Preferencia persistente

- `GET /api/push/preferences`: autenticado; devuelve `{ "pushNotificationsEnabled": false }`.
- `PATCH /api/push/preferences`: autenticado; recibe y devuelve `{ "pushNotificationsEnabled": true }` o false. Ambos usan `Cache-Control: no-store` y exclusivamente el usuario autenticado.
- Default false, también para usuarios históricos sin campo: requieren activación explícita. No se migran datos automáticamente.
- Registrar o eliminar un dispositivo no modifica la preferencia. Desactivarla conserva dispositivos pero detiene nuevos envíos de pruebas y recordatorios; los listados de destinatarios también la respetan.
- Logout conserva la preferencia. El cliente puede desvincular solo ese dispositivo mediante DELETE antes de cerrar sesión.
- Al iniciar sesión, consultar la preferencia y registrar nuevamente la suscripción del navegador mediante POST. Al cambiar de cuenta, registrar con la nueva sesión para desvincular al propietario anterior, incluso si la nueva preferencia está desactivada. POST no activa la preferencia: la activación explícita utiliza PATCH y persiste entre sesiones.
- El backend no detecta por sí solo cambios de cuenta en un navegador; el cliente debe registrar o desvincular el endpoint. Se revalidan propietario y preferencia antes del envío. Un mensaje ya aceptado por el proveedor no puede retirarse: el cliente debe descartar mensajes pendientes de una sesión anterior al cambiar de usuario.
- Si autoIndex está deshabilitado en MongoDB, debe existir el índice único endpointHash antes de registrar dispositivos concurrentemente.

## Pruebas individuales

- `GET /api/pools/:poolId/push/participants`: devuelve únicamente `{ "userIds": ["..."] }` con suscripciones elegibles registradas. Exige admin global o GroupMember owner del grupo de la quiniela, y cruza miembros del grupo y participantes de la Pool.
- `POST /api/pools/:poolId/participants/:userId/push-test`: sin body, mismos permisos. Verifica pertenencia del destinatario a Group y Pool. Envía solo a ese usuario: título `Tino`, cuerpo `Esta es una notificación de prueba.`. Devuelve `{ "accepted": 1, "attempted": 1 }`; accepted significa aceptación por el proveedor, no entrega confirmada.
- Reserva atómica de `lastTestAt` en cada suscripción: máximo un intento cada cinco minutos, compartido entre operadores, quinielas e instancias. Responde 429 si ninguna suscripción puede reservarse; no reintenta fallos ambiguos. No afecta las reservas diarias de PushDelivery.
- Unicidad de endpointHash evita repetir dispositivos registrados; HTTP 404/410 elimina la suscripción. El frontend refresca la elegibilidad después de cada intento. Sin endpoints ni claves en las respuestas.

`DELETE /api/push/subscriptions` recibe `{ "endpoint": "..." }`, utiliza el mismo AuthGuard y devuelve 204 aunque ya no exista. Solo elimina registros del usuario autenticado.

Endpoint y claves se cifran juntos con AES-256-GCM, asociados al usuario y al hash del endpoint. Solo el hash se indexa. No se devuelven ni registran las suscripciones en logs. Se permiten endpoints HTTPS de Google FCM, Mozilla, Windows y Apple; se rechazan hosts arbitrarios para evitar peticiones del servidor a destinos proporcionados por el cliente.

## Ejecución programada

Un scheduler externo debe llamar:

```http
POST /api/internal/push/pending-predictions
Authorization: Bearer <PUSH_CRON_SECRET>
```

No recibe IDs ni filtros desde el cliente. Es un endpoint de ejecución interna, separado de JWT y AdminGuard. No se crea una tarea en memoria: el proceso puede ejecutarse en Vercel Functions. Configurar el scheduler para permitir POST con el header secreto; no ponerlo en la URL. El endpoint espera a que terminen los envíos y devuelve únicamente contadores agregados (`attempted`, `accepted`, `failed`, `expired`, `skipped`).

Se recorre exclusivamente a usuarios con suscripciones y sus PoolMembers/PoolRounds habilitadas. Se excluyen Pools finalizadas y jornadas no programadas, con startDate alcanzado o con algún partido no cancelado cuyo kickoffAt ya pasó o cuyo estado es in_progress/finished. Solo se consideran partidos scheduled/postponed. Basta un partido sin Prediction del usuario en esa Pool para recordar; si todos tienen Prediction se omite. Antes de cada envío se comprueba de nuevo suscripción, participación, Pool, PoolRound, Round y predicciones. No se modifica PredictionsService.

iOS está excluido en el frontend, incluyendo iPadOS con identificación de macOS. Al abrir la app se revoca cualquier suscripción anterior del dispositivo y se solicita su eliminación si pertenece al usuario autenticado. El POST también rechaza User-Agent con iPhone/iPad/iPod. Los registros históricos no guardan plataforma: los endpoints Apple no distinguen iOS de Safari macOS. No es posible purgar selectivamente dispositivos iOS que no vuelvan a abrir la app con los datos actuales; no se eliminan suscripciones de macOS por inferencia.

## Ventanas, concurrencia y reintentos

- Ventanas fijas de 24 horas en UTC, de 00:00 a 00:00. Puede ejecutarse el scheduler varias veces durante una ventana para alcanzar nuevos pendientes/dispositivos.
- Índice único por usuario, Pool, Round y ventana. Una reserva atómica por hash de endpoint impide envíos duplicados entre ejecuciones concurrentes y al volver a registrar el mismo dispositivo.
- Los índices únicos deben existir antes de habilitar el scheduler. El servicio espera la inicialización de los modelos; si el despliegue deshabilita autoIndex, crear los índices declarados en los schemas antes de ejecutar.
- Un intento se registra **antes** de llamar al proveedor. No se repite dentro de la ventana, incluso si hay timeout o el proceso termina sin registrar el resultado. Los dispositivos todavía no reservados sí pueden procesarse en la siguiente ejecución.
- La política prioriza evitar duplicados: puede perderse un recordatorio si el proceso cae tras reservarlo. No se promete entrega exactamente una vez entre MongoDB y un proveedor HTTP externo.
- `accepted` significa aceptado por el proveedor, no mostrado ni leído. El registro conserva contadores de aceptados, fallidos y omitidos; intentos sin resultado pueden identificarse por la diferencia con attemptedEndpoints.
- HTTP 404/410 elimina la suscripción caducada, sin borrar una suscripción renovada concurrentemente. Otros errores consumen el intento y no exponen información del proveedor.
- TTL limitado a una hora o al inicio de la jornada (primer kickoff elegible o startDate, el anterior), lo que ocurra primero. El mensaje solo incluye texto genérico, poolId y roundId del destinatario; no incluye otros usuarios, pronósticos, emails o clasificaciones.

No se modifica el frontend. Para mostrar notificaciones hace falta un service worker que procese el payload y registre las suscripciones con la clave pública VAPID. Esta tarea solo incorpora el backend.
