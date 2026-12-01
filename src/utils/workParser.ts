import type { WorkFile } from '../types/chat';

export interface ParsedWorkFileDraft {
  path: string;
  category: WorkFile['category'];
  content: string;
}

export interface ParsedWorkAgentDraft {
  name: string;
  scheduleLabel: string;
  dailyTime?: string;
  intervalMinutes: number;
  status: 'active' | 'paused';
  accessDetails: string;
  taskPrompt: string;
}

export interface ParsedWorkOutput {
  cleanMarkdown: string;
  goal?: string;
  copyBlocks: string[];
  files: ParsedWorkFileDraft[];
  agents: ParsedWorkAgentDraft[];
}

function normalizeCategory(raw: string): WorkFile['category'] {
  const lower = raw.trim().toLowerCase();
  if (lower.includes('mail')) return 'email';
  if (lower.includes('vent') || lower.includes('client') || lower.includes('clos')) return 'vente';
  if (lower.includes('analys') || lower.includes('plan') || lower.includes('strat')) return 'analyse';
  return 'note';
}

export function parseWorkOutput(rawText: string): ParsedWorkOutput {
  let clean = rawText;
  let goal: string | undefined;
  const copyBlocks: string[] = [];
  const files: ParsedWorkFileDraft[] = [];
  const agents: ParsedWorkAgentDraft[] = [];

  // Extract [[WORK_GOAL:...]]
  clean = clean.replace(/\[\[WORK_GOAL:([\s\S]*?)\]\]/g, (_match, captured: string) => {
    const trimmed = captured.trim();
    if (trimmed) {
      goal = trimmed;
    }
    return '';
  });

  // Extract [[WORK_COPY]]...[[/WORK_COPY]]
  clean = clean.replace(/\[\[WORK_COPY\]\]([\s\S]*?)\[\[\/WORK_COPY\]\]/g, (_match, captured: string) => {
    const trimmed = captured.trim();
    if (trimmed) {
      copyBlocks.push(trimmed);
    }
    return '';
  });

  // Extract [[WORK_FILE:path|category]]...[[/WORK_FILE]]
  clean = clean.replace(
    /\[\[WORK_FILE:([^|\]]+)(?:\|([^\]]*))?\]\]([\s\S]*?)\[\[\/WORK_FILE\]\]/g,
    (_match, rawPath: string, rawCategory: string | undefined, rawBody: string) => {
      const path = rawPath.trim() || 'dossier/document.txt';
      const category = normalizeCategory(rawCategory || 'note');
      const content = rawBody.trim();
      if (content) {
        files.push({ path, category, content });
      }
      return '';
    },
  );

  // Extract [[WORK_AGENT:name|scheduleLabel|dailyTime|intervalMinutes|status|accessDetails]]taskPrompt[[/WORK_AGENT]]
  clean = clean.replace(
    /\[\[WORK_AGENT:([^\]]+)\]\]\s*([\s\S]*?)\[\[\/WORK_AGENT\]\]/g,
    (_match, header: string, body: string) => {
      const [name, scheduleLabel, dailyTime, intervalStr, statusRaw, accessDetails] = header
        .split('|')
        .map((s) => s.trim());
      const parsedInterval = Number(intervalStr);
      agents.push({
        name: name || 'Agent Automatisé',
        scheduleLabel: scheduleLabel || 'Chaque jour',
        dailyTime: dailyTime || undefined,
        intervalMinutes: Number.isFinite(parsedInterval) && parsedInterval > 0 ? parsedInterval : 1440,
        status: statusRaw === 'paused' ? 'paused' : 'active',
        accessDetails: accessDetails || 'Configuré dans Horizon Work',
        taskPrompt: body.trim() || name || 'Exécuter la mission',
      });
      return '';
    },
  );

  // While streaming, hide incomplete trailing [[WORK_... block cleanly
  const unclosedIdx = clean.search(/\[\[WORK_(?:GOAL|COPY|FILE|AGENT)/);
  if (unclosedIdx !== -1) {
    clean = clean.slice(0, unclosedIdx);
  }

  return {
    cleanMarkdown: clean.replace(/\n{3,}/g, '\n\n').trim(),
    goal,
    copyBlocks,
    files,
    agents,
  };
}
