import type { Event } from './model.ts';

const bookkeeping = new Set(['flag', 'penaltyAccepted', 'penaltyDeclined', 'penaltiesOffset']);
const recoveries = new Set(['fumbleRecovered', 'puntRecovered', 'fieldGoalRecovered']);
const otherMovement = new Set([
  'sack',
  'fumble',
  'fumbleLost',
  'possessionChange',
  'passComplete',
  'puntReturn',
  'kickoffReturn',
  'onsideKickReturn',
  'interceptionReturn',
  'fumbleReturn',
  'fieldGoalReturn',
]);

export function recordedMovement(recorded: readonly Event[]) {
  const actions = recorded
    .filter(event => !bookkeeping.has(event.eventName))
    .sort((a, b) => a.eventOrder - b.eventOrder);
  let blocked = false;
  let movement: Event | undefined;
  return actions.map((event, index) => {
    const previous = actions[index - 1];
    const next = actions[index + 1];
    const name = event.eventName;
    if (name === 'possessionChange') blocked = false;
    if (name === 'puntBlocked' || name === 'fieldGoalBlocked') blocked = true;
    const run = name === 'run' || name === 'kneel';
    const recovery = recoveries.has(name);
    const facts = {
      event,
      previous,
      next,
      movement,
      run,
      recovery,
      blocked,
      dropbackFumble: name === 'fumble' && previous?.eventName === 'dropback',
      blockedRecoveryAdvance: recovery && blocked && event.eventYards !== null,
    };
    if (run || recovery || otherMovement.has(name)) movement = event;
    return facts;
  });
}
