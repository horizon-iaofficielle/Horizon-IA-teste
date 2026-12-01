import type { GoogleGenAI } from '@google/genai';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

export interface VoiceSynthesisOptions {
  text: string;
  preferredVoice?: 'male' | 'female';
  currentRole?: string;
  getGeminiClient: () => GoogleGenAI;
}

export interface VoiceSynthesisResult {
  audioBase64: string;
  mimeType: string;
  voiceName: string;
  agentId: string;
}

interface AgentHealth {
  cooldownUntil: number;
  reason?: string;
}

const agentHealthMap = new Map<string, AgentHealth>();
let edgeRoundRobinCursor = 0;
let googleMirrorCursor = 0;

const GEMINI_TTS_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
  'gemini-2.5-flash-preview-tts',
  'gemini-2.5-pro-preview-tts',
] as const;

const EDGE_MALE_AGENTS = [
  'fr-FR-RemyMultilingualNeural',
  'fr-FR-HenriNeural',
  'fr-CA-AntoineNeural',
  'fr-CA-ThierryNeural',
  'fr-CA-JeanNeural',
  'fr-BE-GerardNeural',
  'fr-CH-FabriceNeural',
] as const;

const EDGE_FEMALE_AGENTS = [
  'fr-FR-VivienneMultilingualNeural',
  'fr-FR-DeniseNeural',
  'fr-FR-EloiseNeural',
  'fr-CA-SylvieNeural',
  'fr-BE-CharlineNeural',
  'fr-CH-ArianeNeural',
] as const;

const GOOGLE_TTS_MIRRORS = [
  'https://translate.google.com/translate_tts',
  'https://translate.google.fr/translate_tts',
  'https://translate.google.be/translate_tts',
  'https://translate.google.ch/translate_tts',
  'https://translate.google.ca/translate_tts',
  'https://translate.googleapis.com/translate_tts',
] as const;

function isAgentAvailable(agentId: string): boolean {
  const health = agentHealthMap.get(agentId);
  if (!health) return true;
  if (Date.now() >= health.cooldownUntil) {
    agentHealthMap.delete(agentId);
    return true;
  }
  return false;
}

function markAgentCooldown(agentId: string, err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  let durationMs = 45_000; // transient error: 45s
  if (
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit')
  ) {
    durationMs = 20 * 60_000; // quota exhausted: 20 minutes
  } else if (
    lower.includes('404') ||
    lower.includes('not_found') ||
    lower.includes('not found') ||
    lower.includes('unsupported')
  ) {
    durationMs = 24 * 60 * 60_000; // unavailable model: 24h
  }

  agentHealthMap.set(agentId, {
    cooldownUntil: Date.now() + durationMs,
    reason: msg.slice(0, 180),
  });
}

function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function rotateArray<T>(items: readonly T[], startIndex: number): T[] {
  if (items.length === 0) return [];
  const offset = ((startIndex % items.length) + items.length) % items.length;
  return [...items.slice(offset), ...items.slice(0, offset)];
}

function splitTextForChunks(text: string, maxLen: number): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  if (normalized.length <= maxLen) return [normalized];

  const chunks: string[] = [];
  let remaining = normalized;

  while (remaining.length > maxLen) {
    const windowStr = remaining.slice(0, maxLen);
    const sentenceStop = Math.max(
      windowStr.lastIndexOf('. '),
      windowStr.lastIndexOf('! '),
      windowStr.lastIndexOf('? '),
      windowStr.lastIndexOf('; '),
      windowStr.lastIndexOf(', '),
    );
    const spaceStop = windowStr.lastIndexOf(' ');
    const cutIndex =
      sentenceStop >= Math.floor(maxLen * 0.4)
        ? sentenceStop + 1
        : spaceStop >= Math.floor(maxLen * 0.4)
          ? spaceStop
          : maxLen;

    const part = remaining.slice(0, cutIndex).trim();
    if (part) chunks.push(part);
    remaining = remaining.slice(cutIndex).trim();
  }

  if (remaining) chunks.push(remaining);
  return chunks;
}

async function synthesizeWithGeminiAgent(
  modelName: string,
  options: VoiceSynthesisOptions,
): Promise<VoiceSynthesisResult> {
  const ai = options.getGeminiClient();
  const voiceName =
    options.preferredVoice === 'female'
      ? 'Kore'
      : options.currentRole
        ? 'Charon'
        : 'Puck';

  const stylePrompt = options.currentRole
    ? `Natural, calm, confident French voice speaking authentically like a real ${options.currentRole} sending a voice note`
    : 'Natural, conversational, expressive French voice speaking like a real person sending a voice note';

  const response = await ai.models.generateContent({
    model: modelName,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: options.text,
            speechMetadata: {
              style: stylePrompt,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  });

  const inlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  const base64Audio = inlineData?.data;
  if (!base64Audio) {
    throw new Error(`Empty audio returned by ${modelName}`);
  }

  return {
    audioBase64: base64Audio,
    mimeType: inlineData?.mimeType || 'audio/wav',
    voiceName,
    agentId: `gemini:${modelName}:${voiceName}`,
  };
}

async function synthesizeWithEdgeAgent(
  voiceName: string,
  text: string,
): Promise<VoiceSynthesisResult> {
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 7000,
    synthesisTimeoutMs: 15000,
  });

  try {
    await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const safeText = escapeXml(text);
    const { audioStream } = tts.toStream(safeText, { rate: 1.03 });

    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error(`Edge TTS timeout for ${voiceName}`));
      }, 16000);

      audioStream.on('data', (chunk: Buffer) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      audioStream.on('end', () => {
        clearTimeout(timeout);
        resolve();
      });
      audioStream.on('close', () => {
        clearTimeout(timeout);
        resolve();
      });
      audioStream.on('error', (err: Error) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    const audioBuffer = Buffer.concat(chunks);
    if (audioBuffer.length < 128) {
      throw new Error(`Edge TTS returned empty buffer for ${voiceName}`);
    }

    return {
      audioBase64: audioBuffer.toString('base64'),
      mimeType: 'audio/mpeg',
      voiceName,
      agentId: `edge:${voiceName}`,
    };
  } finally {
    try {
      tts.close();
    } catch {
      // Ignore close error
    }
  }
}

async function fetchGoogleChunkWithMirrors(chunkText: string): Promise<{
  buffer: Buffer;
  mirror: string;
}> {
  const mirrors = rotateArray(GOOGLE_TTS_MIRRORS, googleMirrorCursor++);
  let lastError: unknown = null;

  for (const baseUrl of mirrors) {
    const agentId = `gtranslate:${baseUrl}`;
    if (!isAgentAvailable(agentId)) continue;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const url = `${baseUrl}?ie=UTF-8&tl=fr&client=tw-ob&q=${encodeURIComponent(chunkText)}`;
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Referer: 'https://translate.google.com/',
        },
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} from ${baseUrl}`);
      }
      const arr = await resp.arrayBuffer();
      const buf = Buffer.from(arr);
      if (buf.length < 64) {
        throw new Error(`Empty audio chunk from ${baseUrl}`);
      }
      return { buffer: buf, mirror: baseUrl };
    } catch (err: unknown) {
      lastError = err;
      markAgentCooldown(agentId, err);
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error ? lastError : new Error('All Google TTS mirrors failed');
}

async function synthesizeWithGoogleTranslatePool(text: string): Promise<VoiceSynthesisResult> {
  const chunks = splitTextForChunks(text, 180);
  if (chunks.length === 0) {
    throw new Error('No chunks for Google TTS');
  }

  const buffers: Buffer[] = [];
  let usedMirror = '';
  for (const chunk of chunks) {
    const res = await fetchGoogleChunkWithMirrors(chunk);
    buffers.push(res.buffer);
    usedMirror = res.mirror;
  }

  const combined = Buffer.concat(buffers);
  return {
    audioBase64: combined.toString('base64'),
    mimeType: 'audio/mpeg',
    voiceName: 'fr-FR-Standard',
    agentId: `gtranslate:${usedMirror || 'pool'}`,
  };
}

export async function synthesizeWithVoiceSwarm(
  options: VoiceSynthesisOptions,
): Promise<VoiceSynthesisResult> {
  const errors: string[] = [];

  // 1. Try Gemini Neural Voice Agents (each model has independent quota)
  for (const modelName of GEMINI_TTS_MODELS) {
    const agentId = `gemini:${modelName}`;
    if (!isAgentAvailable(agentId)) continue;
    try {
      return await synthesizeWithGeminiAgent(modelName, options);
    } catch (err: unknown) {
      markAgentCooldown(agentId, err);
      errors.push(`${agentId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 2. Hand off seamlessly to Microsoft Edge Neural French Voice Agents (unlimited pool)
  const edgePool =
    options.preferredVoice === 'female' ? EDGE_FEMALE_AGENTS : EDGE_MALE_AGENTS;
  const secondaryEdgePool =
    options.preferredVoice === 'female' ? EDGE_MALE_AGENTS : EDGE_FEMALE_AGENTS;

  // Keep Remy/Henri/Vivienne prioritized on casual/CEO roles, while rotating healthy backup agents
  const primaryCursor = edgeRoundRobinCursor % 2;
  edgeRoundRobinCursor++;
  const orderedEdgeVoices = [
    ...rotateArray(edgePool.slice(0, 2), primaryCursor),
    ...edgePool.slice(2),
    ...secondaryEdgePool,
  ];

  for (const voiceName of orderedEdgeVoices) {
    const agentId = `edge:${voiceName}`;
    if (!isAgentAvailable(agentId)) continue;
    try {
      return await synthesizeWithEdgeAgent(voiceName, options.text);
    } catch (err: unknown) {
      markAgentCooldown(agentId, err);
      errors.push(`${agentId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 3. Hand off to Chunked Google Translate Mirror Agents
  try {
    return await synthesizeWithGoogleTranslatePool(options.text);
  } catch (err: unknown) {
    errors.push(`gtranslate: ${err instanceof Error ? err.message : String(err)}`);
  }

  // 4. Last-resort reset of transient cooldowns on Edge voices and one final attempt
  for (const voiceName of orderedEdgeVoices.slice(0, 3)) {
    agentHealthMap.delete(`edge:${voiceName}`);
    try {
      return await synthesizeWithEdgeAgent(voiceName, options.text);
    } catch (err: unknown) {
      errors.push(`retry:${voiceName}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  throw new Error(`Tous les agents vocaux sont saturés temporairement. (${errors.slice(-2).join(' | ')})`);
}
