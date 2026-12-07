import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { TRANSLATED_GAMES } from '../scripts/translated-games.ts';
import type { LeagueId } from '../src/football-entities.ts';
import { gameFileRecords, listGameFiles, readGameFile, writeGameFile } from '../src/game-files.ts';
import { checkGameRecords } from '../src/game-records.ts';
import { loadSeasonData, simulateGame } from '../src/game-simulation.ts';

const data = loadSeasonData();

test('a simulated Game written to a Game File reads back as the same records', () => {
  const scheduledGame = data.scheduledGames[0];
  assert.ok(scheduledGame);
  const { records } = simulateGame({
    scheduledGame,
    players: data.players,
    seed: 1,
    settings: { leagueId: 'SIM1' as LeagueId, periodSeconds: 900 },
  });
  const directory = mkdtempSync(join(tmpdir(), 'clash-game-files-'));
  try {
    const file = writeGameFile(
      directory,
      { game: records.game, plays: records.plays, events: records.events ?? [], gameStates: records.states },
      { source: 'simulated, seed 1' },
    );
    assert.equal(file, join(directory, 'gm0001.new-format.json'));
    assert.deepEqual(listGameFiles(directory), [file]);
    const read = readGameFile(file);
    assert.deepEqual(
      [read.game, read.plays, read.events, read.gameStates],
      [records.game, records.plays, records.events, records.states],
    );
    checkGameRecords(gameFileRecords(read, data.players));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a translated legacy Game File reads and writes back unchanged', {
  skip: !existsSync(TRANSLATED_GAMES) && 'no local translated legacy Games',
}, () => {
  const [file] = listGameFiles(TRANSLATED_GAMES);
  assert.ok(file);
  const directory = mkdtempSync(join(tmpdir(), 'clash-game-files-'));
  try {
    const original = JSON.parse(readFileSync(file, 'utf8'));
    const written = JSON.parse(readFileSync(writeGameFile(directory, readGameFile(file)), 'utf8'));
    for (const key of ['game', 'plays', 'events', 'gameStates']) assert.deepEqual(written[key], original[key], key);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
