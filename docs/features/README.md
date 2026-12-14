# Especificaciones y Guías de Funcionalidades (PredictPlay API)

Este directorio contiene las especificaciones técnicas, contratos y configuraciones operativas de módulos específicos de la API:

- **[Recuperación de Contraseña (`password-recovery.md`)](password-recovery.md)**: Configuración de la API HTTPS de Brevo, plantilla de correo y variables de entorno.
- **[Gestión de Sesiones (`sessions.md`)](sessions.md)**: Ciclo de vida de tokens de refresco, rotación y cookies de autenticación.
- **[Notificaciones Personalizadas (`custom-notifications.md`)](custom-notifications.md)**: Contratos y permisos de endpoints para envío manual de notificaciones Push.
- **[Recordatorios Web Push (`web-push-setup.md`)](web-push-setup.md)**: Configuración VAPID, variables de entorno y dependencias.
- **[Home - Último Campeón (`home-last-champion.md`)](home-last-champion.md)**: Contrato y estructura del objeto `lastChampion` en `GET /api/home`.
- **[Sincronización de Partidos (`matches-scheduler-sync.md`)](matches-scheduler-sync.md)**: Configuración del programador de tareas externo (`sync-started`) y secreto de autenticación.
- **[Cuentas de Transferencia (`payment-accounts.md`)](payment-accounts.md)**: Cifrado con clave de 32 bytes y almacenamiento seguro de cuentas de pago.

