import { adjudicateConversion } from './conversions.ts';
import { adjudicateKick } from './kicks.ts';
import { adjudicateScrimmage } from './scrimmage.ts';
import type { RulebookInput, RulebookResult } from './types.ts';

export function adjudicateAction(input: RulebookInput): RulebookResult {
  switch (input.startingPlayType) {
    case 'kickoff':
    case 'onsideKick':
    case 'punt':
    case 'fieldGoal':
      return adjudicateKick(input);
    case 'rush':
    case 'pass':
      return adjudicateScrimmage(input);
    case 'extraPoint':
    case 'twoPointConversion':
      return adjudicateConversion(input);
    default: {
      const unsupported: never = input;
      throw new RangeError(`Unsupported Rulebook starting Play Type: ${JSON.stringify(unsupported)}`);
    }
  }
}
