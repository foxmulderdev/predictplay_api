# Home: último campeón

`GET /api/home` conserva `summary` y `pools` y agrega `lastChampion`:

```ts
lastChampion: {
  poolId: string;
  poolName: string;
  roundId: string;
  roundNumber: number;
  championName: string;
  correctPredictions: number;
  points: number;
} | null
```

Se consideran las quinielas donde el usuario autenticado tiene `PoolMember`,
incluidas las activas, y únicamente jornadas habilitadas mediante `PoolRound`.
La jornada y todos sus partidos deben pertenecer a la temporada de la quiniela.
Debe tener partidos, todos en `finished`, y pronósticos de participantes actuales.
Todos esos pronósticos deben tener `isCorrect` booleano y `points` numérico.
El bloqueo de pronósticos no significa que una jornada haya finalizado.

Se selecciona la jornada con el mayor `updatedAt` de sus partidos. No existe
`finishedAt`: esta referencia puede cambiar al editar un partido ya finalizado.
Se descartan fechas ausentes o inválidas; los empates se resuelven por `poolId`
y luego `roundId`, en orden ascendente.

El ganador es la primera fila de `PoolsService.roundStandings`, que conserva
sus permisos y desempates: puntos descendentes, aciertos descendentes y nombre
ascendente. Solo se consulta la clasificación de la jornada seleccionada;
los candidatos se obtienen de las consultas por lotes existentes de Home.
No se acumulan puntos entre jornadas ni se modifican datos.

Se devuelve `null` si no hay una jornada elegible o su clasificación no tiene
ganador. Para diagnosticarlo, revisar pertenencia, habilitación, temporada,
estados de todos los partidos, evaluación de pronósticos y fechas `updatedAt`
en la misma base que utiliza el despliegue.

Validación del cambio: revisión del diff y diagnóstico de datos de solo lectura.
No se ejecutaron tests, build ni lint.
