# Battle simulation, 2026-12-22

4000 piloted battles, decks of 5 (at least two damaging spells) drawn from 588 spells (36 platform, 552 generated Basic), random terrain, avatar and playstyle. Engine config as committed (turn limit 40).

## How battles end

| | |
|---|---|
| Average length | 8.1 turns |
| Ended by defeat | 85.5% |
| Ended at the turn limit | 0.1% |
| Ended with neither side able to cast | 12.8% |
| Draws | 1.7% |
| Casts that failed (Broken) | 0.2% |
| Casts knocked off (Failing) | 0.4% |

## Will band dwell time (share of a side's turns begun in each band)

| Avatar (base Will) | sharp | steady | strained | failing | broken |
|---|---|---|---|---|---|
| The Ashen (100) | 81.6% | 15.5% | 2.7% | 0.3% | 0.0% |
| Emberveil (100) | 82.6% | 13.0% | 3.3% | 1.0% | 0.1% |
| Tidecaller (95) | 81.9% | 12.4% | 3.4% | 1.7% | 0.6% |
| Galeborn (115) | 88.3% | 10.8% | 0.9% | 0.0% | 0.0% |
| Stonewarden (95) | 79.4% | 17.6% | 2.8% | 0.2% | 0.0% |
| Voidwalker (120) | 89.8% | 8.7% | 1.4% | 0.1% | 0.0% |
| Dawnbringer (125) | 89.9% | 9.5% | 0.6% | 0.0% | 0.0% |
| Chaosborn (110) | 86.6% | 11.5% | 1.7% | 0.1% | 0.0% |

## Worth bringing

Win rate of three damaging Basics plus two of the kind, against five damaging Basics, 800 battles a cell. 50% means as good as one more attack; (!) is outside 40 to 60.

| | All | Instant | Trap | Charged | Continuous | Channeled |
|---|---|---|---|---|---|---|
| Attack | 47% | 48% | 44% | 43% | 56% | 47% |
| Defense | 50% | 53% | 63% (!) | 41% | 55% | 39% (!) |
| Regen | 43% | 37% (!) | 35% (!) | 45% | 52% | 46% |
| Debuff | 50% | 55% | 50% | 44% | 55% | 46% |
| Buff | 42% | 47% | 39% (!) | 46% | 39% (!) | 42% |
| Drain | 56% | 62% (!) | 53% | 49% | 65% (!) | 52% |
| Environmental | 40% | 35% (!) | 38% (!) | 41% | 43% | 43% |
| Summon | 41% |  |  |  | 41% |  |
| Physical | 41% | 33% (!) | 32% (!) | 43% | 49% | 46% |
| Hybrid | 54% | 60% | 53% | 49% | 61% (!) | 50% |
| All | | 48% | 45% | 44% | 51% | 46% |

## Win rates

A spell counts toward the side that cast it at least once. Anything outside 40 to 60 percent is flagged (Build Plan 11).

### By category

| | Samples | Win rate | Flag |
|---|---|---|---|
| Drain | 3145 | 65.5% | outside 40 to 60 |
| Attack | 3625 | 59.9% |  |
| Hybrid | 3358 | 55.8% |  |
| Debuff | 1215 | 53.8% |  |
| Summon | 264 | 52.3% |  |
| Defense | 1388 | 45.5% |  |
| Physical | 2534 | 43.1% |  |
| Buff | 927 | 42.3% |  |
| Regen | 850 | 41.6% |  |
| Environmental | 398 | 33.4% | outside 40 to 60 |

### By cast type

| | Samples | Win rate | Flag |
|---|---|---|---|
| Continuous | 3033 | 63.8% | outside 40 to 60 |
| Channeled | 2898 | 56.9% |  |
| Charged | 2644 | 53.4% |  |
| Instant | 5586 | 51.3% |  |
| Trap | 3543 | 46.1% |  |

### By element

| | Samples | Win rate | Flag |
|---|---|---|---|
| Chaos | 1564 | 58.5% |  |
| Void | 1478 | 57.7% |  |
| Shadow | 1419 | 54.4% |  |
| Water | 1553 | 54.0% |  |
| Light | 1442 | 53.3% |  |
| Fire | 1451 | 53.2% |  |
| Earth | 1510 | 52.8% |  |
| Frost | 1461 | 52.6% |  |
| Wind | 1415 | 52.1% |  |
| Nature | 1550 | 52.0% |  |
| Arcane | 1376 | 51.7% |  |
| Lightning | 1485 | 51.0% |  |

### By tier

| | Samples | Win rate | Flag |
|---|---|---|---|
| Mega | 476 | 93.3% | outside 40 to 60 |
| Advanced | 420 | 61.2% | outside 40 to 60 |
| Basic | 16808 | 52.3% |  |

### By avatar

| | Samples | Win rate | Flag |
|---|---|---|---|
| chaosborn | 1018 | 52.2% |  |
| tidecaller | 974 | 51.4% |  |
| stonewarden | 953 | 51.3% |  |
| ashen | 960 | 49.8% |  |
| dawnbringer | 1042 | 49.6% |  |
| galeborn | 956 | 49.3% |  |
| emberveil | 993 | 49.1% |  |
| voidwalker | 970 | 47.2% |  |

### By playstyle

| | Samples | Win rate | Flag |
|---|---|---|---|
| risk high | 2614 | 56.9% |  |
| aggression high | 2611 | 52.4% |  |
| risk mid | 2594 | 50.9% |  |
| discipline high | 2626 | 50.9% |  |
| discipline mid | 2568 | 49.8% |  |
| aggression mid | 2622 | 49.7% |  |
| discipline low | 2672 | 49.3% |  |
| aggression low | 2633 | 47.9% |  |
| risk low | 2658 | 42.3% |  |

### First mover, by terrain

| | Samples | Win rate | Flag |
|---|---|---|---|
| void_rift | 283 | 64.0% | outside 40 to 60 |
| shadow_labyrinth | 247 | 62.3% | outside 40 to 60 |
| verdant_overgrowth | 259 | 61.8% | outside 40 to 60 |
| neutral_grounds | 265 | 61.5% | outside 40 to 60 |
| arcane_spire | 271 | 61.3% | outside 40 to 60 |
| volcanic_rift | 258 | 61.2% | outside 40 to 60 |
| astral_plain | 283 | 61.1% | outside 40 to 60 |
| sanctum_of_dawn | 236 | 61.0% | outside 40 to 60 |
| stone_barrow | 233 | 60.9% | outside 40 to 60 |
| abyssal_depths | 281 | 60.5% | outside 40 to 60 |
| storm_peaks | 261 | 60.2% | outside 40 to 60 |
| thunder_wastes | 258 | 58.5% |  |
| ruined_colosseum | 265 | 58.5% |  |
| chaos_crucible | 266 | 58.3% |  |
| glacial_expanse | 267 | 54.7% |  |

