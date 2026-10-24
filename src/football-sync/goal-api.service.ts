import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type GoalFixture = {
  id: string; status: string; homeScore: number | null; awayScore: number | null;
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
      homeScore: finished ? firstScore(value.homeTeamFtScore, value.homeTeamScore, value.homeScore) : firstScore(value.homeTeamScore, value.homeScore),
      awayScore: finished ? firstScore(value.awayTeamFtScore, value.awayTeamScore, value.awayScore) : firstScore(value.awayTeamScore, value.awayScore),
      homeTeamName: teamName(value.homeTeam), awayTeamName: teamName(value.awayTeam), kickoffAt,
      scoreShape: fixtureShape(value) };
  }
}
