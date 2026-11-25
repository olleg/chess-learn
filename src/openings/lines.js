// The opening lines, in display order. Shared by the opening trainer and the
// home page (which shows progress across them).

import dragonData from '../../data/openings/dragon-main-line.json';
import italianData from '../../data/openings/italian-giuoco.json';
import dragonG4Data from '../../data/openings/dragon-g4.json';
import dragonH5Data from '../../data/openings/dragon-h5.json';
import dragonKb1Data from '../../data/openings/dragon-kb1.json';
import alapinData from '../../data/openings/alapin.json';
import moscowData from '../../data/openings/moscow.json';
import closedSicilianData from '../../data/openings/closed-sicilian.json';
import morraData from '../../data/openings/morra.json';
import kingsIndianData from '../../data/openings/kings-indian.json';
import caroKannData from '../../data/openings/caro-kann.json';
import englishData from '../../data/openings/english.json';

// The picker groups lines by what the opponent plays first, which is how the
// choice comes up over the board. Within 1.e4: the four Open Sicilian Dragons,
// then the anti-Sicilians, then the Caro-Kann as the second answer.
export const GROUPS = [
  {
    title: 'Против 1.e4',
    lines: [
      dragonData, dragonKb1Data, dragonG4Data, dragonH5Data,
      alapinData, moscowData, closedSicilianData, morraData,
      caroKannData,
    ],
  },
  { title: 'Против 1.d4', lines: [kingsIndianData] },
  { title: 'Против 1.c4', lines: [englishData] },
  { title: 'За белых', lines: [italianData] },
];

// Every line, in display order.
export const LINES = GROUPS.flatMap(g => g.lines);
