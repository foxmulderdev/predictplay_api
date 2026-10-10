import type { Model, Types } from 'mongoose';
import type { Match } from '../matches/schemas/match.schema.js';

export async function getRoundLocks(matches: Model<Match>, roundIds: Types.ObjectId[]) {
  const items = await matches.find({ roundId: { $in: roundIds } })
    .select('roundId kickoffAt').lean().exec();
  const datesByRound = new Map<string, unknown[]>();
  for (const item of items) {
    const id = item.roundId.toString();
    const dates = datesByRound.get(id) ?? [];
    dates.push(item.kickoffAt);
    datesByRound.set(id, dates);
  }
  const now = Date.now();
  return new Map(roundIds.map(roundId => {
    const dates = datesByRound.get(roundId.toString()) ?? [];
    let first: number | null = null;
    let invalid = dates.length === 0;
    for (const date of dates) {
      if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
        invalid = true;
        continue;
      }
      first = first === null ? date.getTime() : Math.min(first, date.getTime());
    }
    return [roundId.toString(), {
      firstKickoffAt: first === null ? null : new Date(first),
      isLocked: invalid || first === null || now >= first,
    }];
  }));
}
