// Game simulation's public entry point. Internals live in ./game-simulation/: game-loop (pre-game to post-game for
// one Game), recorder (drives the Rulebook and keeps the records), pre-game (seed data and rosters), runoff (the Clock
// between Plays), and placeholder (stand-in Play Sheet and Action Generator until the ported ones replace it).
export { type SimulatedGame, type SimulationSettings, simulateGame } from './game-simulation/game-loop.ts';
export { loadSeasonData, prepareGame, type SeasonData } from './game-simulation/pre-game.ts';
export { GameRecorder, type GameRecorderOptions, type Rulebook } from './game-simulation/recorder.ts';
