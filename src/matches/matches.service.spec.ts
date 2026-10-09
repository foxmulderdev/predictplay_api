import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { RoundsService } from '../rounds/rounds.service.js';
import { SeasonsService } from '../seasons/seasons.service.js';
import { TeamsService } from '../teams/teams.service.js';
import { MatchesService } from './matches.service.js';
import { Match, MatchStatus } from './schemas/match.schema.js';

describe('MatchesService.create', () => {
  const round = { _id: new Types.ObjectId(), seasonId: new Types.ObjectId() };
  const dto = {
    homeTeamId: new Types.ObjectId().toString(),
    awayTeamId: new Types.ObjectId().toString(),
    kickoffAt: '2026-10-10T20:00:00Z',
  };
  const items = {
    create: jest.fn(),
  };
  const rounds = { requireOne: jest.fn() };
  const seasons = { requireOne: jest.fn(), requireTeams: jest.fn() };
  const teams = { requireOne: jest.fn() };
  const service = new MatchesService(
    items as unknown as Model<Match>,
    rounds as unknown as RoundsService,
    seasons as unknown as SeasonsService,
    teams as unknown as TeamsService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    rounds.requireOne.mockResolvedValue(round);
    teams.requireOne.mockResolvedValue({});
    seasons.requireOne.mockResolvedValue({ _id: round.seasonId });
    seasons.requireTeams.mockResolvedValue(undefined);
    items.create.mockImplementation((data: Partial<Match>) =>
      Promise.resolve({
        ...data,
        _id: new Types.ObjectId(),
        status: MatchStatus.Scheduled,
      }),
    );
  });

  it('derives the season from the round and stores ObjectIds', async () => {
    const result = await service.create(round._id.toString(), dto);
    expect(items.create).toHaveBeenCalledWith({
      seasonId: round.seasonId,
      roundId: round._id,
      homeTeamId: new Types.ObjectId(dto.homeTeamId),
      awayTeamId: new Types.ObjectId(dto.awayTeamId),
      kickoffAt: new Date(dto.kickoffAt),
    });
    expect(seasons.requireTeams).toHaveBeenCalledWith(round.seasonId, [
      new Types.ObjectId(dto.homeTeamId),
      new Types.ObjectId(dto.awayTeamId),
    ]);
    expect(result.seasonId).toBe(round.seasonId.toString());
    expect(seasons.requireOne).toHaveBeenCalledWith(round.seasonId.toString());
    expect(result.status).toBe('scheduled');
    expect(result.result).toBeUndefined();
  });

  it('rejects the same team even with different hexadecimal casing', async () => {
    const id = 'abcdefabcdefabcdefabcdef';
    await expect(service.create(round._id.toString(), {
      ...dto,
      homeTeamId: id,
      awayTeamId: id.toUpperCase(),
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(items.create).not.toHaveBeenCalled();
  });

  it('does not save when a team does not belong to the season', async () => {
    seasons.requireTeams.mockRejectedValue(new BadRequestException());
    await expect(service.create(round._id.toString(), dto))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(items.create).not.toHaveBeenCalled();
  });

  it('returns conflict for a duplicate match', async () => {
    items.create.mockRejectedValue(Object.assign(new Error('duplicate'), { code: 11000 }));
    await expect(service.create(round._id.toString(), dto))
      .rejects.toBeInstanceOf(ConflictException);
  });

  it('does not save when the round references a missing season', async () => {
    seasons.requireOne.mockRejectedValue(new NotFoundException());
    await expect(service.create(round._id.toString(), dto))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(items.create).not.toHaveBeenCalled();
  });
});
