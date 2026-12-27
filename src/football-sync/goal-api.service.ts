import type { GoalSeason } from '../seasons/schemas/season.schema.js';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type GoalFixture = {
  id: string; status: string; homeScore: number | null; awayScore: number | null;
  homeTeamId?: string; awayTeamId?: string;
  homeTeamName: string | null; awayTeamName: string | null; kickoffAt: Date | null;
  scoreShape: string;
};

export type GoalFixturesResponse = {
  fixtures: GoalFixture[];
  rows: number;
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const score = (value: unknown) => {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : NaN;
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
};
const firstScore = (...values: unknown[]) => values.map(score).find((value): value is number => value !== null) ?? null;
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null;
const teamName = (value: unknown) => isRecord(value) ? text(value.name) : text(value);
const scoreShape = (home: unknown, away: unknown) => {
  const describe = (value: unknown) => {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    if (isRecord(value)) return `object:${Object.keys(value).sort().join(',')}`;
    return typeof value;
  };
  return `home=${describe(home)};away=${describe(away)}`;
};
const fixtureShape = (value: Record<string, unknown>) =>
  `fields=${Object.keys(value).sort().join(',')};${scoreShape(value.homeScore, value.awayScore)}`;

@Injectable()
export class GoalApiService {
  private readonly logger = new Logger(GoalApiService.name);

  constructor(private readonly config: ConfigService) {}

  async fixtures(leagueId: string, from?: Date, to?: Date): Promise<GoalFixturesResponse> {
    const url = new URL('https://api.goal-api.com/v1/fixtures');
    url.searchParams.set('leagueId', leagueId);
    url.searchParams.set('limit', '100');
    if (from) url.searchParams.set('from', from.toISOString().slice(0, 10));
    if (to) url.searchParams.set('to', to.toISOString().slice(0, 10));
    const body = await this.request(url);
    if (!isRecord(body) || body.success !== true || !Array.isArray(body.data)) {
      this.logger.warn('goal-api request failed category=response');
      throw new ServiceUnavailableException('GOAL API respondió datos inválidos');
    }
    return { rows: body.data.length, fixtures: body.data.flatMap((item): GoalFixture[] => {
      const fixture = this.toFixture(item);
      return fixture ? [fixture] : [];
    }) };
  }

  async ligaMxSeasons() {
    const leagueId = this.config.get<string>('GOAL_API_LEAGUE_ID')?.trim();
    if (!leagueId) throw new ServiceUnavailableException('Falta configurar la liga de Goal API');

    // Include the full current and next Liga MX semester, even when the first matches have passed.
    const now = new Date();
    const month = now.getUTCMonth() < 6 ? 0 : 6;
    const from = new Date(Date.UTC(now.getUTCFullYear(), month, 1)).toISOString().slice(0, 10);
    const to = new Date(Date.UTC(now.getUTCFullYear() + 1, month, 0)).toISOString().slice(0, 10);
    const seasons = new Map<string, { name: string; startDate: string; endDate: string; goalApi: GoalSeason }>();
    for (const row of await this.calendarRows(leagueId, from, to)) {
      const { goalApi, date } = row;
      const key = goalApi.leagueYear + ':' + goalApi.stageKey;
      const [first, last] = goalApi.leagueYear.split('/');
      const stage = goalApi.stageName.toLowerCase();
      const apertura = stage === 'apertura' || (stage === 'current' && date.startsWith(first));
      const name = apertura ? 'Apertura ' + first : 'Clausura ' + last;
      const season = seasons.get(key) ?? { name, startDate: date, endDate: date, goalApi };
      if (date < season.startDate) season.startDate = date;
      if (date > season.endDate) season.endDate = date;
      seasons.set(key, season);
    }
    return [...seasons.values()].sort((a, b) => a.startDate.localeCompare(b.startDate));
  }

  async seasonFixtures(source: GoalSeason) {
    if (source.leagueId !== this.config.get<string>('GOAL_API_LEAGUE_ID')?.trim()) {
      throw new ServiceUnavailableException('La liga vinculada no coincide con la configuración');
    }
    const [first, last] = source.leagueYear.split('/');
    const rows = await this.calendarRows(source.leagueId, first + '-07-01', last + '-06-30');
    return rows.filter(row => row.goalApi.leagueYear === source.leagueYear &&
      row.goalApi.stageKey === source.stageKey);
  }

  private async calendarRows(leagueId: string, from: string, to: string) {
    const url = new URL('https://api.goal-api.com/v1/fixtures');
    url.search = new URLSearchParams({ leagueId, from, to, limit: '100' }).toString();
    const rows = new Map<string, { fixture: GoalFixture; goalApi: GoalSeason; date: string; number: number }>();
    for (let offset = 0; offset < 500; offset += 100) {
      url.searchParams.set('offset', String(offset));
      const body = await this.request(url);
      if (!isRecord(body) || body.success !== true || !Array.isArray(body.data) ||
          !isRecord(body.pagination) || typeof body.pagination.hasMore !== 'boolean') {
        throw new ServiceUnavailableException('Goal API devolvió un calendario inválido');
      }
      for (const row of body.data) {
        if (!isRecord(row) || row.leagueId !== leagueId || !/^Liga MX\b/i.test(text(row.leagueName) ?? '')) continue;
        const stageName = text(row.stageName);
        const leagueYear = text(row.leagueYear);
        const stageKey = String(row.fkStageKey ?? '');
        const number = Number(row.matchRound);
        if (!stageName || !/^(apertura|clausura|current)$/i.test(stageName) ||
            !leagueYear || !/^\d{4}\/\d{4}$/.test(leagueYear) || !/^\d+$/.test(stageKey) ||
            !Number.isSafeInteger(number) || number < 1) continue;
        const fixture = this.toFixture({ ...row, homeTeam: text(row.homeTeamName) ?? row.homeTeam,
          awayTeam: text(row.awayTeamName) ?? row.awayTeam });
        if (!fixture?.kickoffAt || !fixture.id || /^(cancelled|canceled)$/i.test(fixture.status)) continue;
        const date = fixture.kickoffAt.toISOString().slice(0, 10);
        if (date < from || date > to) continue;
        rows.set(fixture.id, { fixture, date, number, goalApi: { leagueId, stageKey, stageName, leagueYear } });
      }
      if (!body.pagination.hasMore) return [...rows.values()];
    }
    throw new ServiceUnavailableException('No se pudo obtener el calendario completo de Goal API');
  }

  async fixture(id: string): Promise<GoalFixture | null> {
    const body = await this.request(new URL(`https://api.goal-api.com/v1/fixtures/${encodeURIComponent(id)}`));
    return isRecord(body) && body.success === true ? this.toFixture(body.data) : null;
  }

  private async request(url: URL): Promise<unknown> {
    const key = this.config.get<string>('GOAL_API_KEY')?.trim();
    if (!key) throw new ServiceUnavailableException('GOAL API no está configurada');
    let response: Response;
    try {
      response = await fetch(url, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8_000) });
    } catch {
      this.logger.warn('goal-api request failed category=network');
      throw new ServiceUnavailableException('GOAL API no está disponible');
    }
    if (!response.ok) {
      this.logger.warn(`goal-api request failed status=${response.status}`);
      throw new ServiceUnavailableException('GOAL API no está disponible');
    }
    return response.json().catch(() => null);
  }

  private toFixture(value: unknown): GoalFixture | null {
    if (!isRecord(value) || typeof value.id !== 'string') return null;
    const status = text(value.status) ?? text(value.matchStatus);
    if (!status) return null;
    const kickoff = text(value.kickoffUtc);
    const kickoffAt = kickoff && Number.isFinite(new Date(kickoff).getTime()) ? new Date(kickoff) : null;
    const finished = ['FINISHED', 'FT', 'AET', 'PEN', 'AFTER_ET', 'AFTER_PEN'].includes(status.toUpperCase());
    return { id: value.id, status,
      homeTeamId: text(value.homeTeamId) ?? undefined,
      awayTeamId: text(value.awayTeamId) ?? undefined,
      homeScore: finished ? firstScore(value.homeTeamFtScore, value.homeTeamScore, value.homeScore) : firstScore(value.homeTeamScore, value.homeScore),
      awayScore: finished ? firstScore(value.awayTeamFtScore, value.awayTeamScore, value.awayScore) : firstScore(value.awayTeamScore, value.awayScore),
      homeTeamName: teamName(value.homeTeam), awayTeamName: teamName(value.awayTeam), kickoffAt,
      scoreShape: fixtureShape(value) };
  }
}
