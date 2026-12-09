// The opening lines, in display order. Shared by the opening trainer and the
// home page (which shows progress across them).
//
// Only the coach's lines are offered (his request, November 2026). The lines
// written for the trainer from theory, and the two whose source is unknown, are
// kept in data/openings/archive/ — still validated, not shown. To bring one
// back, move its file up a level and import it here.

import dragonG4Data from '../../data/openings/dragon-g4.json';
import dragonH5Data from '../../data/openings/dragon-h5.json';
import dragonKb1Data from '../../data/openings/dragon-kb1.json';
import alapinData from '../../data/openings/alapin.json';
import closedQd2Data from '../../data/openings/closed-g2-qd2.json';
import closedF4Data from '../../data/openings/closed-g2-f4.json';
import englishData from '../../data/openings/english.json';
import chekhoverData from '../../data/openings/chekhover.json';
import kiaFrenchData from '../../data/openings/kia-french.json';
import kiaFrenchC5Data from '../../data/openings/kia-french-c5.json';

// The picker groups lines by what the opponent plays first, which is how the
// choice comes up over the board.
export const GROUPS = [
  {
    title: 'Против 1.e4',
    lines: [
      dragonKb1Data, dragonG4Data, dragonH5Data, alapinData,
      closedQd2Data, closedF4Data,
    ],
  },
  { title: 'Против 1.c4', lines: [englishData] },
  { title: 'За белых', lines: [chekhoverData, kiaFrenchData, kiaFrenchC5Data] },
];

// Every line, in display order.
export const LINES = GROUPS.flatMap(g => g.lines);
