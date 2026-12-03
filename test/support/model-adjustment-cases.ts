import type { PlayType } from '../../src/football-entities.ts';
import type { makePlayCase } from './play-cases.ts';

type Example = {
  playType: PlayType;
  branch: string[];
  caseOptions: Parameters<typeof makePlayCase>[2];
  expectedGain: number | null;
};

/** Worked examples for the agreed model adjustments, including optional branch insertions. */
export const modelAdjustmentCases: Example[] = [
  {
    playType: 'punt',
    branch: ['snap', 'punt', 'possessionChange', 'fairCatch'],
    caseOptions: { kickingRole: 'kicker' },
    expectedGain: null,
  },
  {
    playType: 'fieldGoal',
    branch: ['snap', 'fieldGoalKick', 'fieldGoalGood'],
    caseOptions: { kickingRole: 'punter' },
    expectedGain: 47,
  },
  {
    playType: 'extraPoint',
    branch: ['snap', 'extraPointKick', 'extraPointGood'],
    caseOptions: { kickingRole: 'punter' },
    expectedGain: null,
  },
  { playType: 'kickoff', branch: ['kickoff', 'touchback'], caseOptions: { kickingRole: 'punter' }, expectedGain: null },
  {
    playType: 'onsideKick',
    branch: ['onsideKick', 'onsideKickSuccessful', 'tackleInbounds'],
    caseOptions: { kickingRole: 'punter' },
    expectedGain: null,
  },
  ...[22, -3, null].flatMap(
    depth =>
      [
        {
          playType: 'pass',
          branch: ['snap', 'dropback', 'passIncomplete'],
          caseOptions: { eventYards: { 2: depth } },
          expectedGain: 0,
        },
        {
          playType: 'twoPointConversion',
          branch: ['snap', 'dropback', 'passIncomplete', 'twoPointConversionFailed'],
          caseOptions: { eventYards: { 2: depth } },
          expectedGain: null,
        },
      ] satisfies Example[],
  ),
  { playType: 'rush', branch: ['snap', 'kneel'], caseOptions: { eventYards: { 1: -2 } }, expectedGain: -2 },
  {
    playType: 'pass',
    branch: ['snap', 'dropback', 'fumble', 'fumbleRecovered', 'tackleAssist', 'tackleInbounds'],
    caseOptions: { eventYards: { 2: -8, 3: 9 }, namedRecoveryTackles: true },
    expectedGain: 1,
  },
  {
    playType: 'pass',
    branch: ['snap', 'dropback', 'sack', 'fumble', 'fumbleRecovered', 'tackleOutbounds'],
    caseOptions: { eventYards: { 4: 9 }, namedRecoveryTackles: true },
    expectedGain: 2,
  },
  {
    playType: 'rush',
    branch: ['snap', 'run', 'fumble', 'fumbleRecovered', 'playerOutbounds'],
    caseOptions: { eventYards: { 3: 5 } },
    expectedGain: 13,
  },
  {
    playType: 'rush',
    branch: ['snap', 'run', 'fumble', 'fumbleRecovered', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
    caseOptions: { eventYards: { 3: 5, 5: 7 }, namedRecoveryTackles: true },
    expectedGain: 20,
  },
  {
    playType: 'pass',
    branch: [
      'snap',
      'dropback',
      'interception',
      'possessionChange',
      'interceptionReturn',
      'fumble',
      'fumbleRecovered',
      'tackleOutbounds',
    ],
    caseOptions: { eventYards: { 6: 6 }, namedRecoveryTackles: true },
    expectedGain: -11,
  },
  {
    playType: 'rush',
    branch: [
      'snap',
      'run',
      'fumble',
      'fumbleLost',
      'possessionChange',
      'fumbleReturn',
      'fumble',
      'fumbleRecovered',
      'tackleInbounds',
    ],
    caseOptions: { eventYards: { 7: 5 }, namedRecoveryTackles: true },
    expectedGain: -17,
  },
  {
    playType: 'punt',
    branch: ['snap', 'punt', 'possessionChange', 'puntReturn', 'fumble', 'fumbleRecovered', 'tackleOutbounds'],
    caseOptions: { eventYards: { 5: 5 }, namedRecoveryTackles: true },
    expectedGain: null,
  },
  {
    playType: 'fieldGoal',
    branch: [
      'snap',
      'fieldGoalKick',
      'fieldGoalBlocked',
      'fieldGoalLost',
      'possessionChange',
      'fieldGoalReturn',
      'fumble',
      'fumbleRecovered',
      'playerOutbounds',
    ],
    caseOptions: { eventYards: { 7: 5 } },
    expectedGain: null,
  },
  {
    playType: 'twoPointConversion',
    branch: ['snap', 'dropback', 'fumble', 'fumbleRecovered', 'twoPointConversionGood'],
    caseOptions: { eventYards: { 2: -5, 3: 7 } },
    expectedGain: null,
  },
  {
    playType: 'twoPointConversion',
    branch: ['snap', 'run', 'fumble', 'fumbleRecovered', 'tackleAssist', 'tackleInbounds', 'twoPointConversionFailed'],
    caseOptions: { eventYards: { 1: 0, 3: 1 }, namedRecoveryTackles: true },
    expectedGain: null,
  },
  {
    playType: 'twoPointConversion',
    branch: ['snap', 'run', 'fumble', 'fumbleRecovered', 'fumble', 'fumbleRecovered', 'twoPointConversionGood'],
    caseOptions: { eventYards: { 1: 0, 3: 1, 5: 1 } },
    expectedGain: null,
  },
  {
    playType: 'rush',
    branch: ['snap', 'run', 'fumble', 'fumbleRecovered', 'touchdown'],
    caseOptions: { eventYards: { 3: 52 } },
    expectedGain: 60,
  },
  {
    playType: 'punt',
    branch: ['snap', 'punt', 'possessionChange', 'puntReturn', 'fumble', 'fumbleRecovered', 'touchdown'],
    caseOptions: { eventYards: { 5: 65 } },
    expectedGain: null,
  },
  {
    playType: 'rush',
    branch: ['snap', 'run', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
    caseOptions: { namedRecoveryTackles: true },
    expectedGain: 8,
  },
  {
    playType: 'rush',
    branch: ['snap', 'run', 'fumble', 'fumbleRecovered', 'tackleAssist', 'tackleInbounds'],
    caseOptions: { eventYards: { 3: -3 }, namedRecoveryTackles: true },
    expectedGain: 5,
  },
  {
    playType: 'pass',
    branch: ['snap', 'dropback', 'fumble', 'fumbleRecovered', 'tackleOutbounds'],
    caseOptions: { eventYards: { 2: -8, 3: -3 }, namedRecoveryTackles: true },
    expectedGain: -11,
  },
  {
    playType: 'pass',
    branch: [
      'snap',
      'dropback',
      'interception',
      'possessionChange',
      'interceptionReturn',
      'fumble',
      'fumbleRecovered',
      'playerOutbounds',
    ],
    caseOptions: { eventYards: { 6: -3 } },
    expectedGain: -2,
  },
  {
    playType: 'rush',
    branch: [
      'snap',
      'run',
      'fumble',
      'fumbleLost',
      'possessionChange',
      'fumbleReturn',
      'fumble',
      'fumbleRecovered',
      'tackleInbounds',
    ],
    caseOptions: { eventYards: { 7: -3 }, namedRecoveryTackles: true },
    expectedGain: -9,
  },
  {
    playType: 'rush',
    branch: ['snap', 'run', 'fumble', 'fumbleRecovered', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
    caseOptions: { eventYards: { 3: -3, 5: -2 }, namedRecoveryTackles: true },
    expectedGain: 3,
  },
  {
    playType: 'punt',
    branch: ['snap', 'punt', 'possessionChange', 'puntReturn', 'fumble', 'fumbleRecovered', 'tackleOutbounds'],
    caseOptions: { eventYards: { 5: -3 }, namedRecoveryTackles: true },
    expectedGain: null,
  },
  {
    playType: 'fieldGoal',
    branch: [
      'snap',
      'fieldGoalKick',
      'fieldGoalBlocked',
      'fieldGoalLost',
      'possessionChange',
      'fieldGoalReturn',
      'fumble',
      'fumbleRecovered',
      'playerOutbounds',
    ],
    caseOptions: { eventYards: { 7: -3 } },
    expectedGain: null,
  },
  {
    playType: 'twoPointConversion',
    branch: ['snap', 'run', 'fumble', 'fumbleRecovered', 'tackleInbounds', 'twoPointConversionFailed'],
    caseOptions: { eventYards: { 3: -3 }, namedRecoveryTackles: true },
    expectedGain: null,
  },
  {
    playType: 'twoPointConversion',
    branch: ['snap', 'run', 'fumble', 'fumbleRecovered', 'fumble', 'fumbleRecovered', 'twoPointConversionGood'],
    caseOptions: { eventYards: { 1: 0, 3: -1, 5: 3 } },
    expectedGain: null,
  },
];
