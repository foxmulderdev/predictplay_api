import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Group } from '../groups/schemas/group.schema.js';
import { Pool } from '../pools/schemas/pool.schema.js';
import { PoolMember } from '../pools/schemas/pool-member.schema.js';
import { PoolRound } from '../pools/schemas/pool-round.schema.js';
import { Round } from '../rounds/schemas/round.schema.js';
import { Match, MatchStatus } from '../matches/schemas/match.schema.js';
import { Prediction } from '../predictions/schemas/prediction.schema.js';
import { PoolsService } from '../pools/pools.service.js';
import { PoolPlayoff } from '../pools/schemas/pool-playoff.schema.js';
import { PoolPlayoffSlot } from '../pools/schemas/pool-playoff-slot.schema.js';
@Injectable()
export class HomeService {
 constructor(@InjectModel(Group.name) private groups:Model<Group>,@InjectModel(Pool.name) private pools:Model<Pool>,@InjectModel(PoolMember.name) private members:Model<PoolMember>,@InjectModel(PoolRound.name) private links:Model<PoolRound>,@InjectModel(Round.name) private rounds:Model<Round>,@InjectModel(Match.name) private matches:Model<Match>,@InjectModel(Prediction.name) private predictions:Model<Prediction>,@InjectModel(PoolPlayoff.name) private playoffs:Model<PoolPlayoff>,@InjectModel(PoolPlayoffSlot.name) private playoffSlots:Model<PoolPlayoffSlot>, private readonly poolStandings:PoolsService) {}
 async get(userId:string){
  const uid=new Types.ObjectId(userId); const own=await this.members.find({userId:uid}).select('poolId').lean().exec(); const ids=own.map(x=>x.poolId);
  if(!ids.length)return {summary:{activePools:0,pendingRounds:0,pendingPredictions:0},pools:[],lastChampion:null};
  const [pools,links]=await Promise.all([this.pools.find({_id:{$in:ids}}).lean().exec(),this.links.find({poolId:{$in:ids}}).select('poolId roundId').lean().exec()]);
  const [groups,rounds]=await Promise.all([this.groups.find({_id:{$in:pools.map(p=>p.groupId)}}).select('_id name').lean().exec(),this.rounds.find({_id:{$in:links.map(x=>x.roundId)}}).lean().exec()]);
  const matches=rounds.length?await this.matches.find({roundId:{$in:rounds.map(r=>r._id)}}).lean().exec():[];
  const [preds, allMembers, playoffs, playoffSlots]=await Promise.all([
   matches.length?this.predictions.find({poolId:{$in:ids},matchId:{$in:matches.map(m=>m._id)}}).lean().exec():Promise.resolve([]),
   this.members.find({poolId:{$in:ids}}).select('poolId userId').lean().exec(),
   this.playoffs.find({poolId:{$in:ids}}).lean().exec(),
   this.playoffSlots.find({poolId:{$in:ids},userId:{$ne:null}}).select('poolId userId').lean().exec(),
  ]);
  const playoffByPoolId = new Map(playoffs.map(pf => [pf.poolId.toString(), pf]));
  const occupiedCountByPoolId = new Map<string, number>();
  const joinedPlayoffPools = new Set<string>();
  for (const slot of playoffSlots) {
   const pid = slot.poolId.toString();
   occupiedCountByPoolId.set(pid, (occupiedCountByPoolId.get(pid) ?? 0) + 1);
   if (slot.userId?.equals(uid)) {
    joinedPlayoffPools.add(pid);
   }
  }
  const poolById = new Map(pools.map(pool => [pool._id.toString(), pool]));
  const roundById = new Map(rounds.map(round => [round._id.toString(), round]));
  const matchesByRound = new Map<string, typeof matches>();
  const predictionsByRound = new Map<string, typeof preds>();
  const matchById = new Map(matches.map(match => [match._id.toString(), match]));
  const participants = new Set(allMembers.map(member => `${member.poolId}:${member.userId}`));
  for (const match of matches) {
   const key = match.roundId.toString();
   const items = matchesByRound.get(key) ?? [];
   items.push(match);
   matchesByRound.set(key, items);
  }
  for (const prediction of preds) {
   const match = matchById.get(prediction.matchId.toString());
   if (!match || !participants.has(`${prediction.poolId}:${prediction.userId}`)) continue;
   const key = `${prediction.poolId}:${match.roundId}`;
   const items = predictionsByRound.get(key) ?? [];
   items.push(prediction);
   predictionsByRound.set(key, items);
  }
  const latest = links.flatMap(link => {
   const pool = poolById.get(link.poolId.toString());
   const round = roundById.get(link.roundId.toString());
   const items = matchesByRound.get(link.roundId.toString()) ?? [];
   const evaluated = predictionsByRound.get(`${link.poolId}:${link.roundId}`) ?? [];
   if (!pool || !round || !round.seasonId.equals(pool.seasonId) || !items.length
    || !items.every(match => match.status === MatchStatus.Finished && match.seasonId.equals(pool.seasonId))
    || !evaluated.length || !evaluated.every(prediction => typeof prediction.isCorrect === 'boolean' && typeof prediction.points === 'number')) return [];
   // Match has no finishedAt; use its persisted final-result update timestamp.
   const completedAt = Math.max(...items.map(match => match.updatedAt?.getTime() ?? NaN));
   return Number.isFinite(completedAt) ? [{ pool, round, completedAt }] : [];
  }).sort((a, b) => b.completedAt - a.completedAt
   || a.pool._id.toString().localeCompare(b.pool._id.toString())
   || a.round._id.toString().localeCompare(b.round._id.toString()))[0];
  const standings = latest
   ? await this.poolStandings.roundStandings(userId, latest.pool._id.toString(), latest.round._id.toString())
   : [];
  const champion = standings[0];
  const champions = champion
   ? standings
    .filter(row => row.points === champion.points && row.correctPredictions === champion.correctPredictions)
    .map(({ name, correctPredictions, points }) => ({ name, correctPredictions, points }))
   : [];
  const lastChampion = latest && champion ? {
   poolId: latest.pool._id.toString(), poolName: latest.pool.name,
   roundId: latest.round._id.toString(), roundNumber: latest.round.number,
   championName: champion.name, correctPredictions: champion.correctPredictions, points: champion.points,
   champions,
  } : null;
  const gm=new Map(groups.map(g=>[g._id.toString(),g])), rm=new Map(rounds.map(r=>[r._id.toString(),r])), mm=new Map<string,any[]>(), lm=new Map<string,any[]>(), pm=new Map(preds.map(p=>[`${p.poolId}:${p.matchId}:${p.userId}`,p]));
  for(const m of matches){const k=m.roundId.toString();mm.set(k,[...(mm.get(k)??[]),m]);} for(const l of links){const k=l.poolId.toString();lm.set(k,[...(lm.get(k)??[]),l]);}
  const now=new Date(); const out=pools.map(p=>{const pid=p._id.toString();const xs=(lm.get(pid)??[]).map(l=>{const r=rm.get(l.roundId.toString());return r?{round:r,matches:mm.get(r._id.toString())??[]}:null}).filter((x):x is {round:any,matches:any[]}=>!!x&&x.matches.length>0);const cur=this.current(xs,now);const progress=cur?this.progress(cur.matches,p._id,uid,pm,now,p.status):null;const pf=playoffByPoolId.get(pid);return {poolId:pid,poolName:p.name,poolStatus:p.status,group:gm.get(p.groupId.toString())?{id:p.groupId.toString(),name:gm.get(p.groupId.toString())!.name}:null,currentRound:cur?{id:cur.round._id.toString(),number:cur.round.number,name:cur.round.name,...progress}:null,recentResult:this.recent(xs,cur?.round.number,p._id,uid,pm,allMembers),playoff:pf?{configured:true,status:pf.status,totalTeams:pf.totalTeams,occupiedCount:occupiedCountByPoolId.get(pid)??0,entryFee:pf.entryFee,hasJoined:joinedPlayoffPools.has(pid)}:null};});
  out.sort((a,b)=>{if(a.poolStatus!==b.poolStatus)return a.poolStatus==='active'?-1:1;return (a.currentRound?.nextKickoffAt?.getTime()??Infinity)-(b.currentRound?.nextKickoffAt?.getTime()??Infinity);});const active=out.filter(x=>x.poolStatus==='active');return {summary:{activePools:active.length,pendingRounds:active.filter(x=>(x.currentRound?.pendingPredictions??0)>0).length,pendingPredictions:active.reduce((n,x)=>n+(x.currentRound?.pendingPredictions??0),0)},pools:out,lastChampion};
 }
 private current(xs:{round:any,matches:any[]}[],now:Date){
  const unfinished=xs.filter(x=>!this.finished(x.matches));
  const running=unfinished.filter(x=>x.matches.some(m=>new Date(m.kickoffAt)<=now||m.status===MatchStatus.InProgress))
   .sort((a,b)=>a.round.number-b.round.number)[0];
  if(running)return running;
  const future=unfinished.filter(x=>x.matches.every(m=>new Date(m.kickoffAt)>now))
   .sort((a,b)=>this.first(a.matches)-this.first(b.matches)||a.round.number-b.round.number)[0];
  return future??unfinished.sort((a,b)=>a.round.number-b.round.number)[0]??[...xs].sort((a,b)=>b.round.number-a.round.number)[0]??null;
 }
 private finished(ms:Pick<Match,'status'>[]){return ms.length>0&&ms.every(m=>m.status===MatchStatus.Finished||m.status===MatchStatus.Cancelled);}
 private first(ms:any[]){return Math.min(...ms.map(m=>new Date(m.kickoffAt).getTime()));}
 private recent(xs:{round:any,matches:any[]}[],currentNumber:number|undefined,pid:Types.ObjectId,uid:Types.ObjectId,pm:Map<string,any>,members:any[]){
  const candidates=xs.filter(x=>currentNumber===undefined||x.round.number<currentNumber).filter(x=>this.finished(x.matches)&&x.matches.some(m=>m.status===MatchStatus.Finished));
  const selected=[...candidates].sort((a,b)=>b.round.number-a.round.number)[0]; if(!selected)return null;
  const poolMembers=members.filter(m=>m.poolId.toString()===pid.toString());
  const rows=poolMembers.map(member=>{const ps=selected.matches.map(m=>pm.get(`${pid}:${m._id}:${member.userId}`)).filter(Boolean);return {userId:member.userId.toString(),points:ps.reduce((n,p)=>n+(p.points??0),0),correct:ps.filter(p=>p.isCorrect===true).length};});
  rows.sort((a,b)=>b.points-a.points||b.correct-a.correct||a.userId.localeCompare(b.userId));
  const mine=rows.findIndex(row=>row.userId===uid.toString()); const predictions=selected.matches.map(m=>pm.get(`${pid}:${m._id}:${uid}`)).filter(Boolean);
  return {roundId:selected.round._id.toString(),roundNumber:selected.round.number,roundName:selected.round.name,totalMatches:selected.matches.length,predictedMatches:predictions.length,correct:predictions.filter(p=>p.isCorrect===true).length,incorrect:predictions.filter(p=>p.isCorrect===false).length,points:predictions.reduce((n,p)=>n+(p.points??0),0),position:mine+1,participantCount:rows.length};
 }
 private progress(ms:any[],pid:Types.ObjectId,uid:Types.ObjectId,pm:Map<string,any>,now:Date,status:string){const predicted=ms.filter(m=>pm.has(`${pid}:${m._id}:${uid}`)).length;const open=status==='active'?ms.filter(m=>new Date(m.kickoffAt)>now&&!pm.has(`${pid}:${m._id}:${uid}`)):[];return {totalMatches:ms.length,predictedMatches:predicted,pendingPredictions:open.length,nextKickoffAt:open.sort((a,b)=>new Date(a.kickoffAt).getTime()-new Date(b.kickoffAt).getTime())[0]?.kickoffAt??null};}
}
