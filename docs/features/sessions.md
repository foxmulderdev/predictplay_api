# Sesiones con expiración absoluta

## Contratos

POST `/api/auth/login`, `/api/auth/register` y `/api/auth/google` conservan sus campos y respuesta `{ user, token }`. Admiten además `sessionMode: "standard" | "persistent"`; omitirlo usa standard.

- Desktop: enviar standard, sesión de 2 horas desde el login.
- Android/iPhone/PWA: enviar persistent, sesión de 30 días desde el login.
- Es una elección explícita de persistencia, disponible para ambos tipos de cliente, no una prueba de identidad del dispositivo. No se confía en User-Agent.
- Cada login crea una sesión independiente. No revoca sesiones de otros dispositivos.
- Access JWT: 1 hora, o el tiempo restante si la sesión vence antes. La expiración absoluta nunca se desplaza al renovar.

POST `/api/auth/refresh` recibe `{}` y la cookie HttpOnly `predictplay_refresh`, devuelve `{ user, token }` y rota ambas cookies. Nunca recibe ni devuelve refresh tokens en JSON. Expiración, revocación y reutilización responden 401.

POST `/api/auth/logout` recibe `{}` y revoca la sesión identificada por refresh cookie y/o access JWT firmado; limpia ambas cookies y devuelve 204. Puede utilizarse aunque el access token haya expirado. No modifica Web Push.

El cliente debe enviar `credentials: "include"` (Angular: `withCredentials: true`) en login/register/google/refresh/logout. Puede seguir enviando el access JWT mediante Authorization Bearer al resto de endpoints. La renovación automática requiere que el cliente llame a refresh antes de expirar o tras un 401; no se modifica Angular en este cambio.

## Cookies y CSRF

- `predictplay_refresh`: HttpOnly, Path=/api/auth, Expires y Max-Age calculados contra la fecha absoluta de la sesión (hasta 30 días en persistent).
- `predictplay_session`: access JWT de compatibilidad, HttpOnly, Path=/, Expires y Max-Age de hasta una hora.
- Producción: Secure y SameSite=Lax. Para el WebView Android con Origin exacto `https://localhost`: Secure y SameSite=None, porque la API es cross-site. Las cookies son host-only, sin Domain. Desarrollo: Secure=false y SameSite=Lax.
- Los cinco POST que establecen, renuevan o cierran sesión requieren `Content-Type: application/json` y Origin exacto incluido en CORS_ORIGINS. Origen ausente, null o no autorizado: 403. Herramientas HTTP también deben proporcionar Origin y un cuerpo `{}` cuando aplique.
- AuthGuard exige Origin autorizado en escrituras autenticadas mediante cookie. Bearer mantiene prioridad y no requiere esta validación en endpoints funcionales. CORS conserva su configuración y headers actuales.
- Origin estricto es la barrera CSRF; el navegador no permite falsificar ese encabezado desde otro sitio. No se confía en Host, Referer ni cabeceras forwarded.
- La API de producción debe estar bajo `api.predictplay.online`; usar un `*.vercel.app` la convertiría en un sitio distinto y puede impedir cookies persistentes en iPhone PWA. No almacenar refresh tokens en JavaScript como alternativa.

## Rotación, concurrencia y revocación

Refresh aleatorio de 32 bytes; MongoDB guarda solo SHA-256. Cada rotación consume el hash anterior y crea el siguiente en una transacción. La sesión se actualiza dentro de esa misma transacción para serializar rotaciones, logout y reutilización. Los hashes consumidos se conservan hasta la fecha absoluta para detectar replay.

Reutilizar un refresh consumido revoca toda esa sesión, incluidos sus nuevos access y refresh. La revocación se confirma antes de responder 401. No hay período de gracia: solicitudes simultáneas con el mismo token y reintentos de una respuesta perdida pueden revocar la sesión. El cliente debe coordinar una única renovación entre pestañas y no reintentar ciegamente una rotación.

Cambiar contraseña mediante el flujo actual incrementa User.sessionVersion en la misma operación atómica que cambia passwordHash y consume el token de recuperación. AuthGuard y refresh comparan esa versión; se invalidan todas las sesiones de ese usuario, sin depender de borrados posteriores ni afectar a otros usuarios.

Los JWT anteriores sin sid/sv siguen funcionando hasta su expiración con versión implícita 0. Un cambio de contraseña también los invalida. No tienen refresh ni revocación individual retroactiva: logout limpia su cookie, pero una copia del JWT legacy sigue válida hasta expirar. Para obtener la nueva política se requiere iniciar sesión de nuevo. No se cambia JWT_SECRET ni la respuesta pública de /auth/me.

## Despliegue

No hay nuevas variables ni paquetes. Conservar MONGODB_URI, JWT_SECRET, GOOGLE_CLIENT_ID, NODE_ENV y CORS_ORIGINS. NODE_ENV=production en Vercel y CORS_ORIGINS con los orígenes HTTPS exactos del frontend; en local autorizar explícitamente localhost. JWT_EXPIRES_IN sigue siendo requerido por la configuración existente de JwtModule, pero la emisión de estas sesiones fija 3600 segundos como máximo independientemente de ese valor.

MongoDB debe admitir transacciones (Atlas/replica set). Nuevas colecciones authsessions y refreshtokens; crear los índices declarados si autoIndex está deshabilitado: tokenHash único, referencias userId/sessionId e índices TTL expiresAt. El TTL solo limpia datos: cada acceso verifica expiración explícitamente. No se modifican registros existentes ni se generan secretos durante el despliegue.

Validación realizada: revisión estática y git diff --check. No se ejecutaron tests, build ni lint; queda pendiente comprobar el ciclo completo y concurrencia en el entorno de integración.
