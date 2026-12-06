// Translate the 272 legacy games into Clash Game records and validate every Play and Game.
//
// Usage: node scripts/legacy-translation/run-all.ts
//
// Reads local-only/legacy-translation/legacy/week-*/<game>.json and writes, per game,
// translated/week-*/<game>.new-format.json (the records npm run db:rebuild loads) and
// <game>.translation-log.json (per-play status and fidelity losses). The run summary goes to
// reports/summary.json. Games join the default League; each Game ID is its Scheduled Game ID.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Player } from '../../src/football-entities.ts';
import { checkGameRecords } from '../../src/game-records.ts';
import { checkPlayType } from '../../src/play-types.ts';
import { parseEventRow, parseGameRow, parseGameStateRow, parsePlayerRow, parsePlayRow } from '../../src/rows.ts';
import { TRANSLATED_GAMES } from '../translated-games.ts';
import { correctLegacy } from './legacy-corrections.ts';
import { type LegacyRow, translateGame } from './translate-game.ts';

const BASE = 'local-only/legacy-translation';
const LEGACY = join(BASE, 'legacy');
const REPORTS = join(BASE, 'reports');
const SEASON = '2026';

const readJson = (file: string): LegacyRow[] => JSON.parse(readFileSync(file, 'utf8'));
const players: LegacyRow[] = readJson('data/players.json').map(p => ({ ...p, season_id: SEASON }));
const games = readJson('data/games.json');
const teams = readJson('data/teams.json');
const strip = (o: LegacyRow) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith('_')));
const roleOf: Record<string, string> = {
  punt: 'P',
  kickoff: 'K',
  extraPointKick: 'K',
  fieldGoalKick: 'K',
  onsideKick: 'K',
};

interface Tally {
  count: number;
  examples: string[];
}
const tally = (map: Record<string, Tally>, key: string, add: number, example?: string) => {
  map[key] ??= { count: 0, examples: [] };
  map[key].count += add;
  if (example && map[key].examples.length < 3) map[key].examples.push(example);
};
const summary = {
  games: [] as { week: number; file: string; gameId: string; plays: number; playFails: number; gameOk: boolean }[],
  statuses: {} as Record<string, number>,
  losses: {} as Record<string, Tally>,
  nonPlay: {} as Record<string, Tally>,
  substitutions: [] as string[],
  untranslatable: [] as string[],
  playErrors: [] as string[],
  gameErrors: [] as string[],
  crashes: [] as string[],
};

const weeks = readdirSync(LEGACY)
  .filter(d => d.startsWith('week-'))
  .map(d => Number(d.slice(5)))
  .sort((a, b) => a - b);
for (const week of weeks) {
  const source = join(LEGACY, `week-${week}`);
  const outDir = join(TRANSLATED_GAMES, `week-${week}`);
  mkdirSync(outDir, { recursive: true });
  for (const f of readdirSync(source)
    .filter(x => x.endsWith('.json'))
    .sort()) {
    const tag = `w${week} ${f.slice(0, 3)}`;
    try {
      const legacy = JSON.parse(readFileSync(join(source, f), 'utf8'));
      for (const c of correctLegacy(f.slice(0, 3), legacy))
        tally(summary.losses, 'legacy correction', 1, `${tag}: ${c}`);
      const res = translateGame(f.slice(0, 3), legacy, players, games, week);
      const gameTeams = [res.game.home_team_id, res.game.away_team_id];
      const gamePlayers = players.filter(p => gameTeams.includes(p.team_id));
      // Validation only: a specialist who filled the other kicking role gets a second roster entry in that role.
      const subs = new Map<string, string>();
      for (const e of res.events) {
        const role = roleOf[e.event_name];
        if (!role) continue;
        const id = ['kickoff', 'onsideKick'].includes(e.event_name) ? e.related_player_id : e.main_player_id;
        const p = gamePlayers.find(x => x.player_id === id);
        if (p && p.detailed_position !== role)
          subs.set(`${id}:${role}`, `${p.player_name} (${p.detailed_position}) as ${role}`);
      }
      const extra = [...subs.keys()].map(k => {
        const [id, role] = k.split(':');
        return {
          ...gamePlayers.find(x => x.player_id === id),
          detailed_position: role,
          position: 'K',
          player_unit: 'kicking',
        };
      });
      for (const v of subs.values()) summary.substitutions.push(`${tag}: ${v}`);
      const strictPlayers = gamePlayers.map(parsePlayerRow);
      const parsedPlayers = [...gamePlayers, ...extra].map(parsePlayerRow);
      const game = parseGameRow(res.game);
      const plays = res.plays.map(p => parsePlayRow(strip(p)));
      const events = res.events.map(e => parseEventRow(e));
      const states = res.states.map(s => parseGameStateRow(strip(s)));

      // Per-Play validation; a strict failure is retried with the specialist substitutions.
      let playFails = 0;
      const eventsOf = (id: number) => events.filter(e => e.playId === id);
      const check = (i: number, roster: Player[]) => {
        const raw = res.plays[i];
        const init = res.states.find(s => s.play_id === raw.play_id);
        const next = res.states.find(s => s.play_id > raw.play_id);
        const report = res.reports.find(r => r.playIds?.includes(raw.play_id));
        if (!init) throw new RangeError(`Missing Initial Game State for Play ${raw.play_id}`);
        const situation = {
          gameId: game.gameId,
          playId: plays[i].playId,
          initialYardsToGoal: init.yards_to_goal,
          endingYardsToGoal: report?._awardedYtg ?? next?.yards_to_goal,
          fieldGoalDistance: raw._fieldGoalDistance,
        };
        checkPlayType({
          play: plays[i],
          events: eventsOf(plays[i].playId),
          game,
          players: roster,
          situation,
          previousPlay: plays[i - 1],
          previousEvents: plays[i - 1] ? eventsOf(plays[i - 1].playId) : [],
          followingPlay: plays[i + 1],
          followingEvents: plays[i + 1] ? eventsOf(plays[i + 1].playId) : [],
        });
      };
      for (const i of plays.keys()) {
        try {
          check(i, strictPlayers);
        } catch (strict) {
          const report = res.reports.find(r => r.playIds?.includes(res.plays[i].play_id));
          if (report) {
            report.status = 'untranslatable';
            report.untranslatable = (strict as Error).message;
          }
          try {
            check(i, parsedPlayers);
          } catch (e) {
            playFails++;
            summary.playErrors.push(`${tag} play ${res.plays[i].play_id}: ${(e as Error).message}`);
          }
        }
      }
      let gameOk = true;
      try {
        checkGameRecords({
          game,
          plays,
          states,
          events,
          players: parsedPlayers,
          isComplete: true,
          periodSeconds: { Q1: 900, Q2: 900, Q3: 900, Q4: 900, OT: 600 },
          kickoffReceivingTeamIds: res.kickoffReceiving,
        });
      } catch (e) {
        gameOk = false;
        summary.gameErrors.push(`${tag}: ${(e as Error).message}`);
      }

      for (const r of res.reports) {
        const key = `${r.penalty ? 'penalty-' : ''}${r.status}`;
        summary.statuses[key] = (summary.statuses[key] ?? 0) + 1;
        if (r.status === 'untranslatable') summary.untranslatable.push(`${tag} ${r.lines}: ${r.untranslatable}`);
        for (const l of r.losses) tally(summary.losses, l.kind, 1, `${tag} ${r.lines}: ${l.detail}`);
      }
      for (const n of res.nonPlay) tally(summary.nonPlay, n.type, n.count, n.examples[0]);
      summary.games.push({ week, file: f, gameId: res.game.game_id, plays: res.plays.length, playFails, gameOk });

      if (gameOk && playFails === 0) {
        const records = {
          source: join(source, f),
          game: res.game,
          teams: teams.filter(t => gameTeams.includes(t.team_id)),
          plays: res.plays.map(strip),
          events: res.events,
          gameStates: res.states.map(strip),
        };
        writeFileSync(join(outDir, f.replace('.json', '.new-format.json')), `${JSON.stringify(records, null, 1)}\n`);
      }
      writeFileSync(
        join(outDir, f.replace('.json', '.translation-log.json')),
        `${JSON.stringify(res.reports, null, 1)}\n`,
      );
    } catch (e) {
      summary.crashes.push(`${tag}: ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}`);
    }
  }
}
mkdirSync(REPORTS, { recursive: true });
writeFileSync(join(REPORTS, 'summary.json'), `${JSON.stringify(summary, null, 1)}\n`);

const passing = summary.games.filter(g => g.gameOk && !g.playFails).length;
console.log(`games passing: ${passing} of ${summary.games.length}`);
console.log('statuses', summary.statuses);
console.log('losses', Object.fromEntries(Object.entries(summary.losses).map(([k, v]) => [k, v.count])));
for (const [label, list] of [
  ['crashes', summary.crashes],
  ['play errors', summary.playErrors],
  ['game errors', summary.gameErrors],
  ['untranslatable', summary.untranslatable],
] as const)
  console.log(label, list.length, list.slice(0, 15));
console.log(`summary written to ${join(REPORTS, 'summary.json')}`);
if (summary.crashes.length || summary.playErrors.length || summary.gameErrors.length) process.exitCode = 1;
