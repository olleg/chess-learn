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

// Dropdown order: the four Open Sicilian Dragons, then the anti-Sicilians, then
// the second answer to 1.e4, then 1.d4, then 1.c4, then the one White line.
export const LINES = [
  dragonData, dragonKb1Data, dragonG4Data, dragonH5Data,
  alapinData, moscowData, closedSicilianData, morraData,
  caroKannData, kingsIndianData, englishData, italianData,
];
