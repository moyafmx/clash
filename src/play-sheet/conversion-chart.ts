// GameSim's two-point chart: from the 3rd quarter on, the score margin after the touchdown decides.
import { REGULATION_QUARTERS, type Situation } from './situation.ts';

/** Points behind after the touchdown (negative when ahead) and whether to go for two. */
const CHART: ReadonlyMap<number, boolean> = new Map([
  [0, false],
  [1, false],
  [2, true],
  [4, false],
  [5, true],
  [7, false],
  [8, false],
  [10, true],
  [11, false],
  [13, true],
  [14, false],
  [15, false],
  [18, true],
  [-1, true],
  [-2, false],
  [-3, false],
  [-5, true],
  [-6, false],
  [-7, false],
  [-8, false],
  [-9, false],
  [-10, false],
  [-12, true],
  [-13, false],
  [-14, false],
]);

export function goForTwo(situation: Situation): boolean {
  const { pointsDown, quarter, random } = situation;
  if (pointsDown === 2 && random.next() < 0.7) return true;
  if (quarter >= REGULATION_QUARTERS - 1) {
    const chart = CHART.get(pointsDown);
    if (chart !== undefined) return chart;
  }
  return random.next() >= 0.95;
}
