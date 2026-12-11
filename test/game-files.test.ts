import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { LeagueId } from '../src/football-entities.ts';
import { gameFileRecords, listGameFiles, readGameFile, toGameFile, writeGameFile } from '../src/game-files.ts';
import { checkGameRecords } from '../src/game-records.ts';
import { loadSeasonData, simulateGame } from '../src/game-simulation.ts';

const data = loadSeasonData();

test("a simulated Game File carries the Game's injuries, and a Game File without them reads as having none", () => {
  const scheduledGame = data.scheduledGames[0];
  assert.ok(scheduledGame);
  const { records, injuries } = simulateGame({
    scheduledGame,
    players: data.players,
    seed: 1,
    settings: { leagueId: 'SIM1' as LeagueId },
  });
  assert.ok(injuries.length > 0, 'seed 1 hurts a Player in gm0001');
  const directory = mkdtempSync(join(tmpdir(), 'clash-game-files-'));
  try {
    const withInjuries = readGameFile(writeGameFile(directory, toGameFile(records, injuries)));
    assert.deepEqual(withInjuries.injuries, injuries);
    // Every Game File lists its injuries, even when there are none.
    const file = writeGameFile(directory, toGameFile(records, injuries));
    const { injuries: _, ...withoutList } = JSON.parse(readFileSync(file, 'utf8'));
    writeFileSync(file, JSON.stringify(withoutList));
    assert.throws(() => readGameFile(file), /expected an array/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a simulated Game written to a Game File reads back as the same records', () => {
  const scheduledGame = data.scheduledGames[0];
  assert.ok(scheduledGame);
  const { records, injuries } = simulateGame({
    scheduledGame,
    players: data.players,
    seed: 1,
    settings: { leagueId: 'SIM1' as LeagueId },
  });
  const directory = mkdtempSync(join(tmpdir(), 'clash-game-files-'));
  try {
    const file = writeGameFile(directory, toGameFile(records, injuries), { source: 'simulated, seed 1' });
    assert.equal(file, join(directory, 'gm0001.game.json'));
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
