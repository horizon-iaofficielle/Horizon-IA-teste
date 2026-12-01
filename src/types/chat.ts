export type ChatMode = 'standard' | 'rapide' | 'raisonnement';

export type ThemeMode = 'light' | 'dark';

export type WorkPolicy = 'ask_before_action' | 'auto_execute';

export interface AttachedImage {
  id: string;
  name: string;
  mimeType: string;
  data: string; // base64 without prefix
  previewUrl: string;
}

export interface SourceLink {
  title: string;
  uri: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  images?: Array<{
    mimeType: string;
    data: string;
    previewUrl: string;
  }>;
  sources?: SourceLink[];
  audioDataUrl?: string;
  audioLoading?: boolean;
  audioError?: string;
  autoPlayAudio?: boolean;
  feedback?: 'up' | 'down' | null;
  isError?: boolean;
  createdAt: number;
}

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  mode: ChatMode;
  createdAt: number;
  updatedAt: number;
}

export interface WorkFile {
  id: string;
  path: string;
  category: 'email' | 'vente' | 'analyse' | 'note';
  content: string;
  missionId: string;
  updatedAt: number;
}

export interface WorkAgent {
  id: string;
  name: string;
  objective: string;
  scheduleLabel: string;
  intervalMinutes: number;
  dailyTime?: string;
  accessDetails: string;
  taskPrompt: string;
  status: 'active' | 'paused' | 'stopped';
  runCount: number;
  lastRunAt?: number;
  nextRunAt?: number;
  createdAt: number;
}

export interface WorkMission {
  id: string;
  title: string;
  goal?: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface WorkNotification {
  id: string;
  source: string;
  title: string;
  body: string;
  direction: 'incoming' | 'outgoing';
  read: boolean;
  createdAt: number;
}

export type WorkConnectorProvider =
  | 'gmail'
  | 'drive'
  | 'calendar'
  | 'docs'
  | 'sheets'
  | 'tasks'
  | 'email_webhook'
  | 'custom_webhook';

export interface WorkConnector {
  id: string;
  provider: WorkConnectorProvider;
  label: string;
  accountEmail?: string;
  webhookUrl?: string;
  icsUrl?: string;
  connected: boolean;
  lastTriggeredAt?: number;
  createdAt: number;
}

export interface WorkEnvironmentApp {
  id: string;
  name: string;
  description: string;
  sourceType: 'catalog' | 'url';
  sourceUrl?: string;
  version: string;
  kind: 'html' | 'text';
  sizeBytes: number;
  installedAt: number;
}

export interface WorkCatalogApp {
  id: string;
  name: string;
  description: string;
  version: string;
  category: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'user';
}

export interface HorizonMemory {
  userName?: string;
  facts: string[];
  currentRole?: string;
  previousRole?: string;
  projects: string[];
  preferredVoice?: 'male' | 'female';
  updatedAt: number;
}
