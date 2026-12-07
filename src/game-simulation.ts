// Game simulation's public entry point. Internals live in ./game-simulation/: recorder (drives the Rulebook through
// one Game and keeps its Plays, Events, and Game States).
export { GameRecorder, type GameRecorderOptions, type Rulebook } from './game-simulation/recorder.ts';
