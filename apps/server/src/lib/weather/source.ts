import type { DynamicSource } from '../sources/index.js';
import { generateReport, isReporting, pregenerateReports } from './report.js';

/** Weather reports: a picture of the forecast, drawn in a moment shortly before a Canvas changes. */
export const weatherSource: DynamicSource = {
  id: 'weather',
  types: ['weather'],
  generated: true,
  async refresh(ctx, c) {
    await generateReport(ctx, c.id);
  },
  isBusy: isReporting,
  pregenerate: (ctx, now) => pregenerateReports(ctx, now),
};
