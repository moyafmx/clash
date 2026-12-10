<!-- Generated 2026-12-06 at commit 40bd860 with `node scripts/calibration-report.ts` (seed 1 against the 272 legacy Games). -->

# Calibration: simulated seed 1 against legacy GameSim

272 simulated Games, 272 baseline Games. Gate 30%.

## Teams

| Metric | Baseline | Simulated | Difference | Gate |
| --- | ---: | ---: | ---: | --- |
| points | 11764 | 12181 | 4% | pass |
| scrimmagePlays | 33377 | 33314 | -0% | pass |
| passAttempts | 17403 | 17413 | 0% | pass |
| passCompletions | 10613 | 10651 | 0% | pass |
| passYards | 119221 | 119139 | -0% | pass |
| rushAttempts | 14635 | 14701 | 0% | pass |
| rushYards | 69402 | 68377 | -1% | pass |
| rushYardsPerAttemptTimes100 | 474 | 465 | -2% | pass |
| sacked | 1339 | 1200 | -10% | pass |
| interceptionsThrown | 449 | 408 | -9% | pass |
| fumblesLost | 309 | 273 | -12% | pass |
| firstDowns | 10777 | 10868 | 1% | pass |
| punts | 2578 | 2516 | -2% | pass |
| puntYards | 122133 | 118048 | -3% | pass |
| kickoffTouchbacks | 483 | 455 | -6% | pass |
| onsideKicks | 53 | 62 | 17% | pass |
| fgAttempts | 966 | 880 | -9% | pass |
| fgMade | 728 | 679 | -7% | pass |
| fgAttempts0To19 | 10 | 9 | -10% | pass |
| fgMade0To19 | 10 | 9 | -10% | pass |
| fgAttempts20To29 | 167 | 187 | 12% | pass |
| fgMade20To29 | 153 | 170 | 11% | pass |
| fgAttempts30To39 | 284 | 245 | -14% | pass |
| fgMade30To39 | 245 | 222 | -9% | pass |
| fgAttempts40To49 | 328 | 271 | -17% | pass |
| fgMade40To49 | 238 | 192 | -19% | pass |
| fgAttempts50Plus | 177 | 168 | -5% | pass |
| fgMade50Plus | 82 | 86 | 5% | pass |
| xpAttempts | 1232 | 1307 | 6% | pass |
| twoPointAttempts | 138 | 143 | 4% | pass |
| penalties | 2984 | 2872 | -4% | pass |
| penaltyYards | 23979 | 22225 | -7% | pass |
| timeoutsUsed | 2180 | 2205 | 1% | pass |
| overtimeGames | 13 | 11 | -15% | pass |

## Players

A position's metric passes when at least 80% of its judged Players are within 30%, with at least 5 judged.

| Position | Metric | Floor | Judged | Within gate | Gate | Largest misses (baseline to simulated) |
| --- | --- | ---: | ---: | ---: | --- | --- |
| QB | passYards | 300 | 34 | 88% | pass | Case Keenum 345 to 0; Ty Simpson 429 to 0; Tyler Shough 2485 to 3610 |
| QB | rushYards | 500 | 5 | 100% | pass | Malik Willis 563 to 677; Lamar Jackson 785 to 649; Jalen Hurts 753 to 657 |
| QB | passCompletions | 30 | 33 | 97% | pass | Ty Simpson 32 to 0; Matthew Stafford 376 to 470; Tyler Shough 250 to 304 |
| QB | passAttempts | 30 | 36 | 89% | pass | Joe Flacco 30 to 0; Case Keenum 44 to 0; Ty Simpson 52 to 0 |
| QB | passTouchdowns | 30 | 6 | 83% | pass | Drake Maye 30 to 48; Jared Goff 40 to 30; Caleb Williams 33 to 40 |
| QB | interceptionsThrown | 5, not gated | 32 | 78% | report | Aaron Rodgers 7 to 15; Jayden Daniels 22 to 8; Justin Herbert 16 to 8 |
| RB | rushYards | 100 | 73 | 68% | FAIL | Ty Johnson 184 to 496; Cam Skattebo 567 to 1335; Jaylen Wright 166 to 0 |
| RB | receivingYards | 5, not gated | 94 | 39% | report | Jadarian Price 17 to 271; Ty Johnson 45 to 226; Ronnie Rivers 10 to 32 |
| RB | rushAttempts | 30 | 67 | 84% | pass | Jaylen Wright 36 to 0; Nicholas Singleton 117 to 8; Cam Skattebo 123 to 235 |
| RB | rushTouchdowns | 5, not gated | 46 | 50% | report | J.K. Dobbins 5 to 16; Jonathan Taylor 6 to 13; Jacory Croskey-Merritt 6 to 13 |
| RB | receptions | 30 | 30 | 73% | FAIL | Ray Davis 30 to 3; Kenneth Walker III 32 to 51; Tyler Allgeier 38 to 21 |
| WR | receivingYards | 500 | 57 | 72% | FAIL | George Pickens 1315 to 488; Chris Olave 660 to 1004; Terry McLaurin 889 to 1334 |
| WR | receptions | 20 | 100 | 67% | FAIL | Davante Adams 53 to 95; Christian Watson 39 to 68; Elic Ayomanor 21 to 7 |
| WR | targets | 30 | 103 | 79% | FAIL | Davante Adams 67 to 120; Malik Nabers 64 to 114; Jaylin Lane 58 to 19 |
| WR | receivingTouchdowns | 5, not gated | 30 | 43% | report | Jaxon Smith-Njigba 8 to 17; J. Michael Sturdivant 6 to 1; Emeka Egbuka 7 to 2 |
| TE | receivingYards | 700 | 13 | 77% | FAIL | Colston Loveland 879 to 1461; Tucker Kraft 902 to 1249; Hunter Henry 838 to 1105 |
| TE | receptions | 30 | 42 | 69% | FAIL | Tanner Arkin 33 to 0; Hunter Long 30 to 9; Cole Kmet 52 to 20 |
| TE | targets | 30 | 60 | 73% | FAIL | Tyler Higbee 31 to 104; AJ Barner 32 to 90; Drew Sample 37 to 102 |
| TE | receivingTouchdowns | 5, not gated | 18 | 28% | report | Colston Loveland 6 to 16; Mike Gesicki 5 to 0; Dallas Goedert 6 to 2 |

8 gates failed.
