# Cuentas para transferencias

Configurar `PAYMENT_ACCOUNT_ENCRYPTION_KEY` en Vercel (en cada ambiente donde
se use la funcionalidad) y en `.env` local. Debe ser una clave independiente
de Web Push y JWT: 32 bytes aleatorios en Base64 canónico.

Generarla una sola vez en una terminal privada:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Conservar la misma clave para las instancias que comparten MongoDB. No agregarla
al repositorio ni a logs. Cambiarla sin migrar el cifrado impide leer las cuentas
existentes. La falta de configuración válida responde 503 al guardar o descifrar.

## API

Todos los endpoints requieren autenticación existente (Bearer o cookie) y
responden con `Cache-Control: no-store` al devolver datos bancarios.

- `GET /api/profile/payment-account`: cuenta propia enmascarada o JSON `null`.
- `PUT /api/profile/payment-account`: crea/reemplaza la cuenta propia; cuerpo
  `{ "holder": "Nombre del titular", "bank": "Nombre del banco", "clabe": "<18 dígitos>" }`.
  Responde `{ holder, bank, clabe, last4 }` con CLABE enmascarada.
- `DELETE /api/profile/payment-account`: elimina la cuenta propia; respuesta 204.
- `GET /api/pools/:poolId/payment-account`: `{ holder, bank, clabe, last4 }` con
  CLABE completa, o JSON `null` si el owner no tiene cuenta.

Perfil exige que el usuario sea owner de al menos un grupo. La consulta por
quiniela permite únicamente sus PoolMembers y el owner de su grupo, incluso
si este último no es PoolMember. La cuenta pertenece al owner actual del grupo;
el rol admin no concede acceso. No se acepta `userId` del cliente.

Se valida longitud numérica y dígito verificador (pesos cíclicos 3, 7, 1,
módulo 10). Esto no comprueba existencia de la cuenta, titularidad ni que el
nombre de banco declarado corresponda a la CLABE. Referencia del algoritmo:
https://github.com/GerardoLucero/validador-clabe/

MongoDB guarda titular, banco, últimos cuatro dígitos y CLABE cifrada con
AES-256-GCM: IV aleatorio de 12 bytes, tag de 16 bytes y ciphertext. El userId
es dato autenticado adicional. El ciphertext se excluye de consultas por defecto
y nunca se devuelve. No se registran cuerpos ni datos bancarios en este módulo.

El índice único de `UserPaymentAccount.userId` limita a una cuenta por usuario.
Debe estar creado en MongoDB antes de habilitar escrituras si el despliegue
desactiva la creación automática de índices. PUT concurrentes sobre una cuenta
existente conservan la última escritura; una colisión al crear responde 409.
No se procesan pagos ni se confirman transferencias.
