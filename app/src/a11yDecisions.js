// Her accessibility decisions of 26 Nov 2026 (CHIP rules, "Accessibility records for specimens and marks"): what a
// screen reader hears for each specimen and mark, and how a part with no colour of its own says so. The references
// settle them (WCAG 2.2), and she accepted the answers, so no run and no card asks them again.
// Pure: the gaps (server) and a run's questions read the same list.
export const DECIDED_ON = '2026-11-26';
const READS = 'Reads its name and value to a screen reader';
const SOURCE = 'WCAG 2.2 · 1.1.1 Non-text Content';
export const A11Y_DECIDED = {
  EasingCurve: { answer: `${READS}.`, source: SOURCE },
  RadiusTile: { answer: `${READS}.`, source: SOURCE },
  SpacingStep: { answer: `${READS}.`, source: SOURCE },
  Swatch: { answer: `${READS}; its button says Copy plus the name.`, source: SOURCE },
  TypeSpecimen: { answer: `${READS}, then the sample.`, source: SOURCE },
  EmptyState: { answer: 'The animated mark is hidden, because the title says it.', source: SOURCE },
  MapLine: { answer: 'Reads as the link it draws, “A connects to B”.', source: 'WCAG 2.2 · 1.3.1 Info and Relationships' },
};
export const NO_COLOUR_DECIDED = { answer: 'Its contract records "a11y.contrast": "none", and it counts as covered.', source: 'CHIP rules, 26 Nov' };
