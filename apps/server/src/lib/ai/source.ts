import { HttpError } from '../context.js';
import { userMessage } from '../errors.js';
import type { Source } from '../sources/index.js';
import { aiConfig, aiConfigured } from './settings.js';
import { collectionConfig, forgetState, generateFor, isGenerating, pregenerate, validateCollectionConfig } from './generate.js';
import { AiError } from './providers.js';

/** AI pictures: drawn by the AI service from a prompt or a news feed, shortly before a Canvas changes. */
export const aiSource: Source = {
  id: 'ai',
  group: 'hub',
  configured: (db) => aiConfigured(aiConfig(db)),
  fill: {
    types: ['ai'],
    generated: true,
    // Drawing takes minutes: "Sync" answers at once and the picture arrives later.
    background: true,

    checkConfig(config, lang) {
      try {
        validateCollectionConfig(collectionConfig({ config } as never));
      } catch (err) {
        if (err instanceof AiError) throw new HttpError(400, 'ai_config_invalid', { reason: userMessage(lang, err) });
        throw err;
      }
    },
    async refresh(ctx, c) {
      await generateFor(ctx, c.id);
    },
    isBusy: isGenerating,
    pregenerate: (ctx, now) => pregenerate(ctx, now),
    forget: forgetState,
  },
};
