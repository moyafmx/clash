// Game simulation's public entry point. Internals live in ./game-simulation/: game-loop (pre-game to post-game for
// one Game), recorder (drives the Rulebook and keeps the records), pre-game (seed data and rosters), runoff (the Clock
// between Plays), and season (a whole Season for one League).
export { simulateGame } from './game-simulation/game-loop.ts';
export { loadSeasonData, prepareGame } from './game-simulation/pre-game.ts';
export { GameRecorder } from './game-simulation/recorder.ts';
export { simulateSeason } from './game-simulation/season.ts';
