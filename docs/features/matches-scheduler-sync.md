# Inicialización de partidos

Configurar una tarea en el scheduler externo usado para la ejecución interna de push:

- Frecuencia: cada minuto (`* * * * *`, UTC).
- Método: `POST`.
- URL: `<origen de la API>/api/internal/matches/sync-started`.
- Header: `Authorization: Bearer <PUSH_CRON_SECRET>`.
- Body: ninguno. Respuesta HTTP 200: `{ "updated": 0 }` (cantidad modificada).

Reutiliza `PUSH_CRON_SECRET` (al menos 32 caracteres) de la API en Vercel. Guardar el mismo secreto en el scheduler, nunca en la URL. El despliegue por sí solo no crea la tarea externa: debe activarse para funcionar sin usuarios conectados. Habilitar reintentos y monitorear respuestas fallidas; la ejecución espera la escritura en MongoDB.

`vercel.json` no tiene cron actualmente. Se conserva el mecanismo externo existente: Vercel Cron utiliza GET y Hobby solo permite ejecución diaria, con precisión de una hora, insuficiente para sincronizar cada minuto. Referencia: https://vercel.com/docs/cron-jobs/manage-cron-jobs

El retraso habitual es hasta el intervalo del scheduler más latencia/arranque de la función; durante fallos puede ser mayor. La siguiente ejecución recupera partidos atrasados sin límite inferior de fecha. Respetar las cuotas del scheduler y de Vercel Functions; no hay temporizadores en memoria.

La actualización es atómica por Match e idempotente: compara kickoffAt con la hora UTC del servidor, pasa scheduled a in_progress y completa cada marcador ausente/null con cero, preservando valores existentes. También completa marcadores faltantes de in_progress. Excluye finished, cancelled y postponed. Ejecuciones concurrentes reevalúan el filtro y conservan los valores actuales mediante `$ifNull`; no se crean documentos.

No escribe result ni evalúa pronósticos. El endpoint administrativo de resultado conserva la finalización y evaluación transaccional. El bloqueo de jornada sigue calculándose por kickoffAt, independientemente del retraso de esta sincronización.

El contrato público de Match no cambia: `status: "in_progress"`, `homeScore: 0`, `awayScore: 0`; result continúa ausente si aún no se ha registrado un resultado definitivo. El cliente debe mostrar «En curso» según status, sin interpretar 0-0 como resultado final. No se modifica Angular.
