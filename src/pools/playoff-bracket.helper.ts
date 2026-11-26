import { MatchStatus } from '../matches/schemas/match.schema.js';
import type {
  PlayoffBracketRound,
  PlayoffBracketTie,
  PlayoffLegMatchView,
  PlayoffSlotView,
} from './pool-playoff.service.js';

export interface PlayoffMatchRecord {
  _id: { toString(): string };
  roundIndex: number;
  legNumber?: 1 | 2;
  homeTeamId: { toString(): string };
  awayTeamId: { toString(): string };
  kickoffAt: Date;
  homeScore?: number;
  awayScore?: number;
  status: MatchStatus;
  penaltyWinnerTeamId?: { toString(): string };
}

export function buildInitialSeedOrder(totalTeams: number): number[] {
  if (totalTeams === 8) {
    return [1, 8, 4, 5, 3, 6, 2, 7];
  }
  let order = [1, 2];
  while (order.length < totalTeams) {
    const nextSum = order.length * 2 + 1;
    const expanded: number[] = [];
    for (const seed of order) {
      expanded.push(seed, nextSum - seed);
    }
    order = expanded;
  }
  return order;
}

export function getPlayoffRoundLabel(teamsInRound: number, roundIndex: number): string {
  switch (teamsInRound) {
    case 2:
      return 'Final';
    case 4:
      return 'Semifinales';
    case 8:
      return 'Cuartos de Final';
    case 16:
      return 'Octavos de Final';
    default:
      return `Ronda ${roundIndex + 1}`;
  }
}

function buildTie(
  roundIndex: number,
  tieIndex: number,
  roundName: string,
  isFinal: boolean,
  rawSlotA: PlayoffSlotView | null,
  rawSlotB: PlayoffSlotView | null,
  matches: PlayoffMatchRecord[],
): PlayoffBracketTie {
  // Ensure teamA is always the higher-seeded team (lower seed number = home in 2nd leg)
  let slotA = rawSlotA;
  let slotB = rawSlotB;
  if (slotA && slotB && slotA.seed > slotB.seed) {
    [slotA, slotB] = [slotB, slotA];
  }

  const tieMatches =
    slotA && slotB
      ? matches
          .filter(
            (match) =>
              match.roundIndex === roundIndex &&
              match.status !== MatchStatus.Cancelled &&
              ((match.homeTeamId.toString() === slotA.team.id &&
                match.awayTeamId.toString() === slotB.team.id) ||
                (match.homeTeamId.toString() === slotB.team.id &&
                  match.awayTeamId.toString() === slotA.team.id)),
          )
          .sort((a, b) => (a.legNumber ?? 9) - (b.legNumber ?? 9) || a.kickoffAt.getTime() - b.kickoffAt.getTime())
      : [];

  const legs: PlayoffLegMatchView[] = tieMatches.slice(0, 2).map((match, idx) => ({
    id: match._id.toString(),
    roundId: String(match.roundIndex),
    legNumber: match.legNumber ?? (idx === 0 ? 1 : 2),
    homeTeamId: match.homeTeamId.toString(),
    awayTeamId: match.awayTeamId.toString(),
    kickoffAt: match.kickoffAt,
    homeScore: match.homeScore,
    awayScore: match.awayScore,
    status: match.status,
  }));

  let scoreA = 0;
  let scoreB = 0;
  for (const leg of legs) {
    if (typeof leg.homeScore !== 'number' || typeof leg.awayScore !== 'number') {
      continue;
    }
    if (slotA && leg.homeTeamId === slotA.team.id) {
      scoreA += leg.homeScore;
      scoreB += leg.awayScore;
    } else if (slotA && leg.awayTeamId === slotA.team.id) {
      scoreA += leg.awayScore;
      scoreB += leg.homeScore;
    }
  }

  const twoLegsFinished =
    legs.length === 2 && legs.every((leg) => leg.status === MatchStatus.Finished);

  let winnerTeamId: string | null = null;
  let isTiedOnAggregate = false;
  let decidedBy: 'aggregate' | 'seed' | 'penalties' | null = null;

  if (twoLegsFinished && slotA && slotB) {
    if (scoreA > scoreB) {
      winnerTeamId = slotA.team.id;
      decidedBy = 'aggregate';
    } else if (scoreB > scoreA) {
      winnerTeamId = slotB.team.id;
      decidedBy = 'aggregate';
    } else if (!isFinal) {
      // Sporting advantage: higher seed (lower seed number) advances in Quarterfinals & Semifinals
      winnerTeamId = slotA.team.id;
      decidedBy = 'seed';
    } else {
      const penaltyMatch = tieMatches.find((match) => match.penaltyWinnerTeamId);
      const penaltyWinnerId = penaltyMatch?.penaltyWinnerTeamId?.toString();
      if (penaltyWinnerId === slotA.team.id || penaltyWinnerId === slotB.team.id) {
        winnerTeamId = penaltyWinnerId;
        decidedBy = 'penalties';
      } else {
        isTiedOnAggregate = true;
      }
    }
  }

  return {
    tieId: `r${roundIndex}-t${tieIndex}`,
    roundIndex,
    roundName,
    teamA: slotA
      ? {
          seed: slotA.seed,
          team: slotA.team,
          user: slotA.user,
          aggregateScore: scoreA,
        }
      : null,
    teamB: slotB
      ? {
          seed: slotB.seed,
          team: slotB.team,
          user: slotB.user,
          aggregateScore: scoreB,
        }
      : null,
    legs,
    winnerTeamId,
    isTiedOnAggregate,
    decidedBy,
  };
}

/**
 * Builds the Liga MX Liguilla bracket:
 * - Quarterfinals: 1v8, 4v5, 3v6, 2v7
 * - Semifinals & Final: re-seeded dynamically once ALL ties in the previous round are decided
 */
export function buildLigaMxBracket(
  totalTeams: number,
  slotViews: PlayoffSlotView[],
  matches: PlayoffMatchRecord[],
): PlayoffBracketRound[] {
  const slotBySeed = new Map(slotViews.map((slot) => [slot.seed, slot]));
  const slotByTeamId = new Map(slotViews.map((slot) => [slot.team.id, slot]));

  const initialSeeds = buildInitialSeedOrder(totalTeams);
  let currentParticipants: Array<PlayoffSlotView | null> = initialSeeds.map(
    (seed) => slotBySeed.get(seed) ?? null,
  );

  const rounds: PlayoffBracketRound[] = [];
  let roundIndex = 0;

  while (currentParticipants.length >= 2) {
    const roundName = getPlayoffRoundLabel(currentParticipants.length, roundIndex);
    const isFinal = currentParticipants.length === 2;
    const ties: PlayoffBracketTie[] = [];
    const winnerSlots: Array<PlayoffSlotView | null> = [];

    for (let i = 0; i < currentParticipants.length; i += 2) {
      const tie = buildTie(
        roundIndex,
        i / 2,
        roundName,
        isFinal,
        currentParticipants[i],
        currentParticipants[i + 1],
        matches,
      );
      ties.push(tie);
      winnerSlots.push(tie.winnerTeamId ? (slotByTeamId.get(tie.winnerTeamId) ?? null) : null);
    }

    rounds.push({ roundIndex, name: roundName, ties });

    if (isFinal) {
      break;
    }

    const allTiesDecided = winnerSlots.every((slot): slot is PlayoffSlotView => slot !== null);
    if (allTiesDecided) {
      // Re-seed survivors by regular-season standing: best vs worst, 2nd best vs 2nd worst
      const reseeded = [...winnerSlots].sort((a, b) => a.seed - b.seed);
      const nextPairs: Array<PlayoffSlotView | null> = [];
      for (let i = 0; i < reseeded.length / 2; i++) {
        nextPairs.push(reseeded[i], reseeded[reseeded.length - 1 - i]);
      }
      currentParticipants = nextPairs;
    } else {
      currentParticipants = Array.from({ length: winnerSlots.length }, () => null);
    }

    roundIndex++;
  }

  return rounds;
}
