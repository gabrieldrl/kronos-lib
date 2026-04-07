import { createOpenAI } from '@ai-sdk/openai';
import type { LanguageModelV3 } from '@ai-sdk/provider';

import { KRONOS_DEFAULT_WORKER_URL } from './defaults';

function resolveWorkerUrl(workerUrl?: string): string {
  const fromConfig = workerUrl?.trim();
  if (fromConfig) return fromConfig.replace(/\/$/, '');

  const fromEnv = process.env.KRONOS_OVERRIDE_WORKER_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, '');

  return KRONOS_DEFAULT_WORKER_URL.replace(/\/$/, '');
}

export interface CreateKronosAIOptions {
  clientSecret?: string;
  kronosUserId?: string;
  workerUrl?: string;
}

export interface KronosAIProvider {
  kronos: (modelId: string) => LanguageModelV3;
}

export function createKronosAI(options: CreateKronosAIOptions = {}): KronosAIProvider {
  const clientSecret = options.clientSecret?.trim();
  if (!clientSecret) {
    throw new Error(
      'createKronosAI: clientSecret is required. Set KRONOS_SYSTEM_WEB_CLIENT_SECRET and pass it in.',
    );
  }

  const workerUrl = resolveWorkerUrl(options.workerUrl);
  const apiKey = options.kronosUserId
    ? `${clientSecret}:${options.kronosUserId}`
    : clientSecret;

  const provider = createOpenAI({
    baseURL: `${workerUrl}/v1/platform/llm`,
    apiKey,
  });

  return {
    kronos: (modelId: string) => provider.chat(modelId),
  };
}
