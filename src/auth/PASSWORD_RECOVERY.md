# Recuperación de contraseña

## Configuración

Se utiliza la API HTTPS de Brevo mediante fetch nativo, sin paquetes adicionales:
`POST https://api.brevo.com/v3/smtp/email`, con encabezado `api-key`.
Referencia: https://developers.brevo.com/reference/send-transac-email

Configurar en Vercel y en el entorno local:

- `FRONTEND_URL`: `https://www.predictplay.online`.
- `BREVO_API_KEY`: credencial privada de Brevo con permiso de envío transaccional.
- `BREVO_SENDER_EMAIL`: email del remitente autorizado en Brevo.
- `BREVO_SENDER_NAME`: nombre del remitente, por ejemplo `PredictPlay`.

El enlace es `https://www.predictplay.online/#/reset-password?token=...`. No se obtiene
el dominio del cliente, Origin ni Host. Se preserva un subdirectorio de la URL
base cuando exista. No se envían correos mientras falte configuración válida.
Este cambio no implementa la pantalla Angular.

Asunto: `PredictPlay - Recuperar contraseña`. El mensaje incluye HTML oscuro con
acento verde neón y botón `Restablecer contraseña`, además de alternativa de texto
plano. El enlace se escapa al insertarlo en HTML y nunca se devuelve por HTTP.
Los fallos de entrega registran únicamente operación, categoría
(`provider`, `timeout`, `network`) y estado HTTP cuando esté disponible.

## Contratos públicos

- `POST /api/auth/forgot-password`, cuerpo `{ "email": "usuario@example.com" }`.
  Responde 200 con `{ "message": "Si la cuenta permite recuperar contraseña, recibirás un enlace por correo." }`
  para emails válidos, incluyendo cuentas inexistentes, Google-only, solicitudes
  limitadas, fallos de configuración y errores de correo.
- `POST /api/auth/reset-password`, cuerpo `{ "token": "<64 caracteres hexadecimales>", "password": "<nueva contraseña>" }`.
  Responde 200 con `{ "message": "Contraseña actualizada. Inicia sesión con tu nueva contraseña." }`.
  Token inválido, vencido o consumido: 400. Límite de intentos: 429.

La contraseña sigue la política actual: mínimo 8 caracteres, máximo 72
caracteres y 72 bytes UTF-8. Se usa bcrypt con coste 12, igual que registro.
No se devuelve JWT ni cookie y no se inicia sesión automáticamente.

## Persistencia y concurrencia

Se generan 32 bytes aleatorios, enviados como 64 caracteres hexadecimales.
Solo se guarda SHA-256 del token en User, con vencimiento a los 15 minutos;
ambos campos quedan excluidos de las consultas por defecto y del usuario público.
Cada solicitud admitida reemplaza el token previo. Usuarios sin passwordHash
no reciben un token ni adquieren una contraseña mediante este flujo.

La actualización de passwordHash y eliminación del token se realiza en una
única operación condicional sobre el mismo documento: exige hash coincidente,
fecha futura y contraseña local existente. Solo una petición concurrente puede
consumirlo. No depende de transacciones ni del borrado TTL para validar vencimiento.
Un error de envío invalida únicamente el token de ese intento, sin borrar uno
más reciente que otra solicitud pudiera haber generado.

## Límites y privacidad

Contadores atómicos en MongoDB, compartidos entre instancias serverless:

- forgot: 10 solicitudes por IP y 3 por email normalizado por ventana fija de 15 minutos.
- reset: 10 por IP y 5 por token por ventana fija de 15 minutos, antes de bcrypt.

Las claves de contadores son hashes SHA-256; no contienen emails, IPs ni tokens
en texto plano. La colección RecoveryRateLimit usa el índice único nativo `_id`
y un índice TTL en `expiresAt` para limpiar contadores. La corrección del límite
no depende de la puntualidad de TTL. Si falla MongoDB, el límite falla cerrado.
Las ventanas fijas pueden admitir dos cuotas alrededor de un cambio de ventana.

En Vercel se utiliza `x-vercel-forwarded-for`, sobrescrito por la plataforma;
fuera de Vercel se usa la dirección del socket y no headers aportados por cliente.
No configurar manualmente `VERCEL=1` en servidores expuestos directamente.
Otros proxies agrupan clientes por IP del proxy hasta configurar explícitamente
una política de proxies confiables. Referencia:
https://vercel.com/docs/headers/request-headers

Forgot tiene un tiempo mínimo de respuesta de 5 segundos para reducir diferencias
entre cuentas; el envío tiene timeout de 3 segundos y se espera dentro de la
invocación. No garantiza tiempo constante ante latencias excepcionales de MongoDB.
Los logs propios contienen solo operación y fallo, nunca email, contraseña,
token, enlace o respuesta del proveedor. No habilitar captura de cuerpos sensibles
en infraestructura de observabilidad. No se generan ni muestran tokens en consola.

## Sesiones JWT

Los JWT emitidos anteriormente permanecen válidos hasta su expiración actual.
Se conserva deliberadamente el contrato de sesiones existente. La revocación
inmediata requerirá un cambio coordinado: versión de sesión o fecha de cambio
de contraseña persistida, emisión del claim correspondiente y validación en
AuthGuard con transición compatible para tokens previos. No se cambia JWT_SECRET
ni se invalida globalmente a los demás usuarios.

## Validación pendiente

Revisión estática y diff únicamente. No se ejecutaron tests, build ni lint,
no se enviaron correos ni se modificaron usuarios en MongoDB. Antes de habilitar
el flujo, configurar el proveedor y comprobar entrega y consumo desde el entorno
de despliegue. No registrar los enlaces de esa comprobación.
