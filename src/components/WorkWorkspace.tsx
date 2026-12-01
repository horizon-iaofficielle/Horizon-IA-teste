import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Bell,
  Bot,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Loader2,
  LogOut,
  Mail,
  Monitor,
  Moon,
  Package,
  Paperclip,
  Pause,
  Pencil,
  Play,
  Plug,
  Plus,
  RotateCcw,
  Square,
  Sun,
  Target,
  Trash2,
  UserCheck,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AttachedImage,
  AuthUser,
  ChatMessage,
  HorizonMemory,
  ThemeMode,
  WorkAgent,
  WorkCatalogApp,
  WorkConnector,
  WorkConnectorProvider,
  WorkEnvironmentApp,
  WorkFile,
  WorkMission,
  WorkNotification,
  WorkPolicy,
} from '../types/chat';
import { parseWorkOutput } from '../utils/workParser';
import { ChatLogo } from './ChatLogo';
import { MarkdownRenderer } from './MarkdownRenderer';
import { VoiceMessagePlayer } from './VoiceMessagePlayer';

interface WorkWorkspaceProps {
  theme: ThemeMode;
  authToken: string;
  authUser: AuthUser;
  memory: HorizonMemory;
  missions: WorkMission[];
  activeMissionId: string | null;
  workFiles: WorkFile[];
  workAgents: WorkAgent[];
  runningAgentIds: string[];
  workNotifications: WorkNotification[];
  notificationPermission: string;
  onCloseWorkMode: () => void;
  onLogout: () => void;
  onUnauthorized: () => void;
  onToggleTheme: () => void;
  onSelectMission: (id: string | null) => void;
  onCreateOrUpdateMission: (updater: (prev: WorkMission[]) => WorkMission[]) => void;
  onDeleteMission: (id: string) => void;
  onSaveWorkFiles: (files: WorkFile[]) => void;
  onDeleteWorkFile: (id: string) => void;
  onSaveWorkAgent: (draft: {
    name: string;
    objective: string;
    scheduleLabel: string;
    dailyTime?: string;
    intervalMinutes: number;
    accessDetails: string;
    taskPrompt: string;
    status: 'active' | 'paused';
  }) => void;
  onUpdateWorkAgentStatus: (id: string, status: WorkAgent['status']) => void;
  onDeleteWorkAgent: (id: string) => void;
  onRunWorkAgentNow: (id: string) => void;
  onRequestNotificationPermission: () => void;
  onPushWorkNotification: (item: {
    source: string;
    title: string;
    body: string;
    direction?: 'incoming' | 'outgoing';
  }) => void;
  onMarkAllNotificationsRead: () => void;
  onDeleteWorkNotification: (id: string) => void;
  onUpdateMemory: (userMsg: string, assistantMsg: string) => void;
}

const CONNECTOR_PROVIDERS: Array<{
  id: WorkConnectorProvider;
  label: string;
  placeholderUrl: string;
  needsEmail?: boolean;
  supportsIcs?: boolean;
}> = [
  { id: 'gmail', label: 'Gmail', placeholderUrl: 'https://script.google.com/macros/s/.../exec', needsEmail: true },
  { id: 'drive', label: 'Google Drive', placeholderUrl: 'https://hook.eu2.make.com/...' },
  { id: 'calendar', label: 'Google Agenda', placeholderUrl: 'https://hook.eu2.make.com/...', supportsIcs: true },
  { id: 'docs', label: 'Google Docs', placeholderUrl: 'https://hook.eu2.make.com/...' },
  { id: 'sheets', label: 'Google Sheets', placeholderUrl: 'https://hook.eu2.make.com/...' },
  { id: 'tasks', label: 'Google Tasks', placeholderUrl: 'https://hook.eu2.make.com/...' },
  { id: 'email_webhook', label: 'E-mail (Webhook)', placeholderUrl: 'https://hooks.zapier.com/hooks/catch/...', needsEmail: true },
  { id: 'custom_webhook', label: 'Webhook autre', placeholderUrl: 'https://...' },
];

const SLASH_TEMPLATES = [
  {
    cmd: '/agent',
    label: 'Créer un agent automatisé',
    template: 'Chaque matin fais-moi un e-mail sur mon compte et automatise la tâche chaque jour.',
  },
  {
    cmd: '/video',
    label: 'Créer une vidéo (sites gratuits)',
    template:
      'Fais-moi une vidéo sur [sujet / produit] : vérifie les meilleurs sites gratuits, rédige le script, donne les prompts et enregistre dans le Dossier Work.',
  },
  {
    cmd: '/emails',
    label: 'Agent e-mails quotidiens',
    template:
      'Crée un agent qui traite et prépare mes e-mails chaque matin. Demande-moi d’abord l’heure et les accès nécessaires.',
  },
  {
    cmd: '/vente',
    label: 'Vente & psychologie client',
    template:
      'Aide-moi à vendre mon produit à cette cliente. Demande-moi l’offre et ses réponses pour préparer les messages exacts à copier-coller.',
  },
  {
    cmd: '/objectif',
    label: 'Définir un but précis',
    template: 'Voici ma tâche : [décris la tâche]. Fixe le but précis et automatise-la.',
  },
];

function createId(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function fileToBase64(file: File): Promise<AttachedImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIndex = result.indexOf(',');
      const base64 = commaIndex >= 0 ? result.slice(commaIndex + 1) : result;
      resolve({
        id: createId(),
        name: file.name,
        mimeType: file.type || 'image/png',
        data: base64,
        previewUrl: result,
      });
    };
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
    reader.readAsDataURL(file);
  });
}

function getCategoryLabel(cat: WorkFile['category']): string {
  if (cat === 'email') return 'E-mail';
  if (cat === 'vente') return 'Vente';
  if (cat === 'analyse') return 'Analyse';
  return 'Note';
}

function CategoryIcon({ category }: { category: WorkFile['category'] }) {
  if (category === 'email') return <Mail className="w-3.5 h-3.5 shrink-0" />;
  if (category === 'vente') return <UserCheck className="w-3.5 h-3.5 shrink-0" />;
  return <FileText className="w-3.5 h-3.5 shrink-0" />;
}

interface WorkComposerProps {
  policy: WorkPolicy;
  onTogglePolicy: () => void;
  attachments: AttachedImage[];
  onAddAttachments: (files: FileList) => void;
  onRemoveAttachment: (id: string) => void;
  isStreaming: boolean;
  onStop: () => void;
  onSend: (text: string) => void;
  resetSignal: number;
}

const WorkComposer: React.FC<WorkComposerProps> = React.memo(({
  policy,
  onTogglePolicy,
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  isStreaming,
  onStop,
  onSend,
  resetSignal,
}) => {
  const [text, setText] = useState('');
  const [slashOpen, setSlashOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const slashMenuRef = useRef<HTMLDivElement>(null);
  const resizeRafRef = useRef<number | null>(null);

  const canSend = (text.trim().length > 0 || attachments.length > 0) && !isStreaming;

  useEffect(() => {
    if (resetSignal > 0) {
      setText('');
      if (textareaRef.current) {
        textareaRef.current.style.height = '24px';
      }
    }
  }, [resetSignal]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!text) {
      el.style.height = '24px';
      return;
    }
    if (resizeRafRef.current !== null) {
      cancelAnimationFrame(resizeRafRef.current);
    }
    resizeRafRef.current = requestAnimationFrame(() => {
      el.style.height = '24px';
      el.style.height = `${Math.max(24, Math.min(el.scrollHeight, 180))}px`;
    });
    return () => {
      if (resizeRafRef.current !== null) {
        cancelAnimationFrame(resizeRafRef.current);
      }
    };
  }, [text]);

  useEffect(() => {
    if (!slashOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (slashMenuRef.current && !slashMenuRef.current.contains(e.target as Node)) {
        setSlashOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [slashOpen]);

  const submit = () => {
    if (!canSend) return;
    const trimmed = text.trim();
    setText('');
    if (textareaRef.current) {
      textareaRef.current.style.height = '24px';
    }
    onSend(trimmed);
  };

  return (
    <div className="w-full rounded-xl bg-[#FAFAFA] dark:bg-[#232323] border border-black/15 dark:border-[#D97757]/60 focus-within:border-[#0D0D0D]/40 dark:focus-within:border-[#D97757] px-3.5 pt-3 pb-2.5">
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-2.5">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="relative w-14 h-14 rounded-lg overflow-hidden border border-black/10 dark:border-white/15 bg-black/5 dark:bg-black/30"
            >
              <img
                src={att.previewUrl}
                alt={att.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => onRemoveAttachment(att.id)}
                title="Retirer"
                className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/80 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <textarea
        ref={textareaRef}
        rows={1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
        enterKeyHint="send"
        placeholder="Décris la mission ou colle la réponse client..."
        style={{ height: '24px' }}
        className="w-full resize-none bg-transparent text-[14.5px] leading-6 text-[#0D0D0D] dark:text-[#ECECEC] placeholder:text-[#8E8E8E] dark:placeholder:text-[#8A8A8A] focus:outline-none max-h-[180px] overflow-y-auto"
      />

      <div className="flex items-center justify-between gap-2 mt-2.5 pt-1">
        <div className="flex items-center gap-2 min-w-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onAddAttachments(e.target.files);
                e.target.value = '';
              }
            }}
          />

          <button
            type="button"
            onClick={onTogglePolicy}
            title="Changer la politique d'exécution"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5D5D5D] dark:text-[#A3A3A3] hover:text-[#0D0D0D] dark:hover:text-white cursor-pointer truncate"
          >
            <Pencil className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {policy === 'ask_before_action'
                ? 'Analyser & demander les accès avant action'
                : 'Exécution directe'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Joindre une capture ou un document"
            className="w-7 h-7 rounded-md flex items-center justify-center text-[#676767] dark:text-[#9B9B9B] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#0D0D0D] dark:hover:text-white cursor-pointer shrink-0"
          >
            <Paperclip className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 relative" ref={slashMenuRef}>
          <button
            type="button"
            onClick={() => setSlashOpen((prev) => !prev)}
            title="Modèles de mission rapide"
            className="w-7 h-7 rounded-md flex items-center justify-center text-sm font-mono text-[#676767] dark:text-[#9B9B9B] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#0D0D0D] dark:hover:text-white cursor-pointer"
          >
            /
          </button>

          {slashOpen && (
            <div className="absolute bottom-full right-0 mb-2 w-72 rounded-xl bg-white dark:bg-[#252525] border border-black/10 dark:border-white/15 shadow-xl p-1.5 z-40">
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#7D7D7D] dark:text-[#9B9B9B]">
                Missions rapides
              </div>
              {SLASH_TEMPLATES.map((item) => (
                <button
                  key={item.cmd}
                  type="button"
                  onClick={() => {
                    setText(item.template);
                    setSlashOpen(false);
                    textareaRef.current?.focus();
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#F4F4F4] dark:hover:bg-white/10 cursor-pointer flex items-center justify-between gap-2"
                >
                  <span className="text-xs font-medium text-[#0D0D0D] dark:text-[#ECECEC] truncate">
                    {item.label}
                  </span>
                  <span className="text-[11px] font-mono text-[#7D7D7D] dark:text-[#9B9B9B] shrink-0">
                    {item.cmd}
                  </span>
                </button>
              ))}
            </div>
          )}

          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              title="Arrêter l'agent"
              className="w-8 h-8 rounded-lg bg-[#D97757] text-white flex items-center justify-center hover:opacity-90 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={!canSend}
              title="Lancer la tâche"
              className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                canSend
                  ? 'bg-[#D97757] text-white hover:opacity-90 cursor-pointer'
                  : 'bg-[#D97757]/35 text-white/70 cursor-not-allowed'
              }`}
            >
              <ArrowUp className="w-4 h-4 stroke-[2.2]" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

export const WorkWorkspace: React.FC<WorkWorkspaceProps> = ({
  theme,
  authToken,
  authUser,
  memory,
  missions,
  activeMissionId,
  workFiles,
  workAgents,
  runningAgentIds,
  workNotifications,
  notificationPermission,
  onCloseWorkMode,
  onLogout,
  onUnauthorized,
  onToggleTheme,
  onSelectMission,
  onCreateOrUpdateMission,
  onDeleteMission,
  onSaveWorkFiles,
  onDeleteWorkFile,
  onSaveWorkAgent,
  onUpdateWorkAgentStatus,
  onDeleteWorkAgent,
  onRunWorkAgentNow,
  onRequestNotificationPermission,
  onPushWorkNotification,
  onMarkAllNotificationsRead,
  onDeleteWorkNotification,
  onUpdateMemory,
}) => {
  const [policy, setPolicy] = useState<WorkPolicy>('ask_before_action');
  const [attachments, setAttachments] = useState<AttachedImage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [agentStepLabel, setAgentStepLabel] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  const [agentsOpen, setAgentsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [connectorsOpen, setConnectorsOpen] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const [notifSource, setNotifSource] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);

  // Environment apps (strict cap: 2 apps max)
  const [installedApps, setInstalledApps] = useState<WorkEnvironmentApp[]>([]);
  const [catalogApps, setCatalogApps] = useState<WorkCatalogApp[]>([]);
  const [maxWorkApps, setMaxWorkApps] = useState(2);
  const [appsBusy, setAppsBusy] = useState(false);
  const [appsFeedback, setAppsFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [customAppUrl, setCustomAppUrl] = useState('');
  const [customAppName, setCustomAppName] = useState('');
  const [openedApp, setOpenedApp] = useState<{
    app: WorkEnvironmentApp;
    content: string;
  } | null>(null);

  // Connectors (Gmail/Drive/Calendar/Docs/Sheets/Tasks/E-mail Webhook)
  const [connectors, setConnectors] = useState<WorkConnector[]>([]);
  const [connProvider, setConnProvider] = useState<WorkConnectorProvider>('gmail');
  const [connLabel, setConnLabel] = useState('Gmail');
  const [connEmail, setConnEmail] = useState('');
  const [connWebhookUrl, setConnWebhookUrl] = useState('');
  const [connIcsUrl, setConnIcsUrl] = useState('');
  const [connBusy, setConnBusy] = useState(false);
  const [connFeedback, setConnFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const historyMenuRef = useRef<HTMLDivElement>(null);

  const activeMission = useMemo(
    () => missions.find((m) => m.id === activeMissionId) ?? null,
    [missions, activeMissionId],
  );

  const selectedFile = useMemo(
    () => workFiles.find((f) => f.id === selectedFileId) ?? workFiles[0] ?? null,
    [workFiles, selectedFileId],
  );

  const unreadNotificationsCount = useMemo(
    () => workNotifications.filter((n) => !n.read).length,
    [workNotifications],
  );

  const [webhookKey, setWebhookKey] = useState<string>('');

  const authHeaders = useMemo(
    () => ({
      Authorization: `Bearer ${authToken}`,
    }),
    [authToken],
  );

  const webhookUrl = useMemo(() => {
    const base =
      typeof window === 'undefined'
        ? '/api/work/notifications'
        : `${window.location.origin}/api/work/notifications`;
    return webhookKey ? `${base}?key=${encodeURIComponent(webhookKey)}` : base;
  }, [webhookKey]);

  const refreshWorkEnvironment = useCallback(async () => {
    try {
      const [appsRes, connRes, keyRes] = await Promise.all([
        fetch('/api/work/apps', { headers: authHeaders }),
        fetch('/api/work/connectors', { headers: authHeaders }),
        fetch('/api/work/notifications/webhook-info', { headers: authHeaders }),
      ]);
      if (appsRes.status === 401 || connRes.status === 401 || keyRes.status === 401) {
        onUnauthorized();
        return;
      }
      if (appsRes.ok) {
        const data = (await appsRes.json()) as {
          maxApps?: number;
          installed?: WorkEnvironmentApp[];
          catalog?: WorkCatalogApp[];
        };
        if (typeof data.maxApps === 'number') setMaxWorkApps(data.maxApps);
        if (Array.isArray(data.installed)) setInstalledApps(data.installed);
        if (Array.isArray(data.catalog)) setCatalogApps(data.catalog);
      }
      if (connRes.ok) {
        const cData = (await connRes.json()) as { connectors?: WorkConnector[] };
        if (Array.isArray(cData.connectors)) setConnectors(cData.connectors);
      }
      if (keyRes.ok) {
        const kData = (await keyRes.json()) as { webhookKey?: string };
        if (kData.webhookKey) setWebhookKey(kData.webhookKey);
      }
    } catch {
      // Ignore transient fetch failure
    }
  }, [authHeaders, onUnauthorized]);

  useEffect(() => {
    void refreshWorkEnvironment();
  }, [refreshWorkEnvironment]);

  const handleInstallCatalogApp = async (catalogId: string) => {
    setAppsBusy(true);
    setAppsFeedback(null);
    try {
      const res = await fetch('/api/work/apps/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ catalogId }),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        installed?: WorkEnvironmentApp[];
        error?: string;
      };
      if (!res.ok) {
        setAppsFeedback({ type: 'err', text: data.error || 'Installation impossible.' });
      } else {
        if (Array.isArray(data.installed)) setInstalledApps(data.installed);
        setAppsFeedback({ type: 'ok', text: 'Application téléchargée dans l’environnement.' });
      }
    } catch {
      setAppsFeedback({ type: 'err', text: 'Erreur réseau pendant le téléchargement.' });
    } finally {
      setAppsBusy(false);
    }
  };

  const handleInstallUrlApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customAppUrl.trim()) return;
    setAppsBusy(true);
    setAppsFeedback(null);
    try {
      const res = await fetch('/api/work/apps/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          url: customAppUrl.trim(),
          name: customAppName.trim() || undefined,
        }),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        installed?: WorkEnvironmentApp[];
        error?: string;
      };
      if (!res.ok) {
        setAppsFeedback({ type: 'err', text: data.error || 'Téléchargement refusé.' });
      } else {
        if (Array.isArray(data.installed)) setInstalledApps(data.installed);
        setCustomAppUrl('');
        setCustomAppName('');
        setAppsFeedback({ type: 'ok', text: 'Application téléchargée dans l’environnement.' });
      }
    } catch {
      setAppsFeedback({ type: 'err', text: 'Erreur réseau.' });
    } finally {
      setAppsBusy(false);
    }
  };

  const handleUninstallApp = async (appId: string) => {
    setAppsBusy(true);
    setAppsFeedback(null);
    try {
      const res = await fetch(`/api/work/apps/${encodeURIComponent(appId)}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const data = (await res.json()) as { installed?: WorkEnvironmentApp[] };
      if (Array.isArray(data.installed)) setInstalledApps(data.installed);
      if (openedApp?.app.id === appId) setOpenedApp(null);
      setAppsFeedback({ type: 'ok', text: 'Application désinstallée. Emplacement libéré.' });
    } catch {
      setAppsFeedback({ type: 'err', text: 'Impossible de désinstaller.' });
    } finally {
      setAppsBusy(false);
    }
  };

  const handleOpenInstalledApp = async (appId: string) => {
    try {
      const res = await fetch(`/api/work/apps/${encodeURIComponent(appId)}/content`, {
        headers: authHeaders,
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { app: WorkEnvironmentApp; content: string };
      if (data.app && typeof data.content === 'string') {
        setOpenedApp({ app: data.app, content: data.content });
      }
    } catch {
      // Ignore error
    }
  };

  const handleSaveConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnBusy(true);
    setConnFeedback(null);
    try {
      const res = await fetch('/api/work/connectors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          provider: connProvider,
          label: connLabel.trim() || connProvider,
          accountEmail: connEmail.trim() || undefined,
          webhookUrl: connWebhookUrl.trim() || undefined,
          icsUrl: connIcsUrl.trim() || undefined,
        }),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const data = (await res.json()) as { connectors?: WorkConnector[]; error?: string };
      if (!res.ok) {
        setConnFeedback({ type: 'err', text: data.error || 'Configuration invalide.' });
      } else {
        if (Array.isArray(data.connectors)) setConnectors(data.connectors);
        setConnEmail('');
        setConnWebhookUrl('');
        setConnIcsUrl('');
        setConnFeedback({ type: 'ok', text: 'Connecteur enregistré et prêt pour Horizon Work.' });
      }
    } catch {
      setConnFeedback({ type: 'err', text: 'Erreur réseau.' });
    } finally {
      setConnBusy(false);
    }
  };

  const handleTestConnector = async (id: string) => {
    setConnBusy(true);
    setConnFeedback(null);
    try {
      const res = await fetch(`/api/work/connectors/${encodeURIComponent(id)}/test`, {
        method: 'POST',
        headers: authHeaders,
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setConnFeedback({ type: 'err', text: data.error || 'Test échoué.' });
      } else {
        setConnFeedback({ type: 'ok', text: data.message || 'Test réussi.' });
      }
    } catch {
      setConnFeedback({ type: 'err', text: 'Erreur réseau pendant le test.' });
    } finally {
      setConnBusy(false);
    }
  };

  const handleDeleteConnector = async (id: string) => {
    setConnBusy(true);
    setConnFeedback(null);
    try {
      const res = await fetch(`/api/work/connectors/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const data = (await res.json()) as { connectors?: WorkConnector[] };
      if (Array.isArray(data.connectors)) setConnectors(data.connectors);
    } finally {
      setConnBusy(false);
    }
  };

  useEffect(() => {
    if (activeMission?.messages.length) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeMission?.messages.length, isStreaming]);

  useEffect(() => {
    if (!historyOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (historyMenuRef.current && !historyMenuRef.current.contains(e.target as Node)) {
        setHistoryOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [historyOpen]);

  const handleAddAttachments = useCallback(async (files: FileList) => {
    const imgs = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (imgs.length === 0) return;
    const converted = await Promise.all(imgs.slice(0, 4).map(fileToBase64));
    setAttachments((prev) => [...prev, ...converted].slice(0, 4));
  }, []);

  const handleRemoveAttachment = useCallback((id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const handleTogglePolicy = useCallback(() => {
    setPolicy((prev) =>
      prev === 'ask_before_action' ? 'auto_execute' : 'ask_before_action',
    );
  }, []);

  const handleNewMission = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
    onSelectMission(null);
    setAttachments([]);
    setResetSignal((n) => n + 1);
  }, [onSelectMission]);

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const generateVoiceForWorkMessage = useCallback(
    async (missionId: string, messageId: string, text: string) => {
      const cleanedForVoice = parseWorkOutput(text).cleanMarkdown || text;
      if (!cleanedForVoice.trim()) return;

      onCreateOrUpdateMission((prev) =>
        prev.map((m) =>
          m.id === missionId
            ? {
                ...m,
                messages: m.messages.map((msg) =>
                  msg.id === messageId
                    ? { ...msg, audioLoading: true, audioError: undefined }
                    : msg,
                ),
              }
            : m,
        ),
      );

      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({
            text: cleanedForVoice,
            preferredVoice: memory.preferredVoice,
          }),
        });
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        const data = (await res.json()) as {
          audioBase64?: string;
          mimeType?: string;
          error?: string;
        };
        if (!res.ok || !data.audioBase64) {
          throw new Error(data.error || 'Vocal indisponible');
        }
        const audioDataUrl = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
        onCreateOrUpdateMission((prev) =>
          prev.map((m) =>
            m.id === missionId
              ? {
                  ...m,
                  messages: m.messages.map((msg) =>
                    msg.id === messageId
                      ? {
                          ...msg,
                          audioDataUrl,
                          audioLoading: false,
                          audioError: undefined,
                          autoPlayAudio: true,
                        }
                      : msg,
                  ),
                }
              : m,
          ),
        );
      } catch (err: unknown) {
        const errMessage = err instanceof Error ? err.message : 'Erreur audio';
        onCreateOrUpdateMission((prev) =>
          prev.map((m) =>
            m.id === missionId
              ? {
                  ...m,
                  messages: m.messages.map((msg) =>
                    msg.id === messageId
                      ? {
                          ...msg,
                          audioLoading: false,
                          audioError: errMessage,
                          autoPlayAudio: true,
                        }
                      : msg,
                  ),
                }
              : m,
          ),
        );
      }
    },
    [authHeaders, memory.preferredVoice, onCreateOrUpdateMission, onUnauthorized],
  );

  const streamWorkReply = async (
    missionId: string,
    historyForApi: ChatMessage[],
    assistantMsgId: string,
    missionGoal?: string,
  ) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);

    const latestUserPrompt =
      [...historyForApi].reverse().find((m) => m.role === 'user')?.content || '';

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        signal: controller.signal,
        body: JSON.stringify({
          workMode: true,
          workPolicy: policy,
          missionGoal,
          workFolderFiles: workFiles.slice(0, 25).map((f) => ({
            path: f.path,
            category: f.category,
          })),
          workAgents: workAgents.slice(0, 15).map((a) => ({
            name: a.name,
            scheduleLabel: a.scheduleLabel,
            status: a.status,
          })),
          workNotifications: workNotifications.slice(0, 20),
          notificationPermission,
          memory,
          messages: historyForApi
            .filter(
              (m) => !m.isError && (m.content.trim().length > 0 || (m.images && m.images.length > 0)),
            )
            .map((m) => ({
              role: m.role,
              content: m.content,
              images: m.images?.map((img) => ({
                mimeType: img.mimeType,
                data: img.data,
              })),
            })),
        }),
      });

      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      if (!response.ok || !response.body) {
        throw new Error('Impossible de joindre Horizon Work.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      const processLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) return;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) return;

        const payload = JSON.parse(jsonStr) as {
          type:
            | 'delta'
            | 'done'
            | 'error'
            | 'agent_step'
            | 'work_file'
            | 'work_agent'
            | 'work_notification'
            | 'work_env_changed';
          text?: string;
          label?: string;
          file?: { path: string; category: WorkFile['category']; content: string };
          agent?: {
            name: string;
            objective: string;
            scheduleLabel: string;
            dailyTime?: string;
            intervalMinutes: number;
            accessDetails: string;
            taskPrompt: string;
            status: 'active' | 'paused';
          };
          notification?: {
            source: string;
            title: string;
            body: string;
            direction?: 'incoming' | 'outgoing';
          };
          sources?: Array<{ title: string; uri: string }>;
          message?: string;
        };

        if (payload.type === 'agent_step' && payload.label) {
          setAgentStepLabel(payload.label);
        } else if (payload.type === 'work_file' && payload.file?.content) {
          const newFile: WorkFile = {
            id: createId(),
            path: payload.file.path,
            category: payload.file.category,
            content: payload.file.content,
            missionId,
            updatedAt: Date.now(),
          };
          onSaveWorkFiles([newFile]);
          setSelectedFileId(newFile.id);
        } else if (payload.type === 'work_agent' && payload.agent?.name) {
          onSaveWorkAgent(payload.agent);
          setAgentsOpen(true);
          setFolderOpen(false);
          setNotificationsOpen(false);
          setConnectorsOpen(false);
          setAppsOpen(false);
        } else if (payload.type === 'work_notification' && payload.notification?.body) {
          onPushWorkNotification({
            source: payload.notification.source || 'Horizon Work',
            title: payload.notification.title || 'Alerte Horizon Work',
            body: payload.notification.body,
            direction: payload.notification.direction || 'outgoing',
          });
        } else if (payload.type === 'work_env_changed') {
          void refreshWorkEnvironment();
        } else if (payload.type === 'delta' && payload.text) {
          setAgentStepLabel(null);
          accumulated += payload.text;
          onCreateOrUpdateMission((prev) =>
            prev.map((m) =>
              m.id === missionId
                ? {
                    ...m,
                    updatedAt: Date.now(),
                    messages: m.messages.map((msg) =>
                      msg.id === assistantMsgId ? { ...msg, content: accumulated } : msg,
                    ),
                  }
                : m,
            ),
          );
        } else if (payload.type === 'done') {
          setAgentStepLabel(null);
          const finalText = accumulated || 'Aucune réponse générée.';
          const parsed = parseWorkOutput(finalText);

          if (parsed.files.length > 0) {
            const now = Date.now();
            const createdFiles: WorkFile[] = parsed.files.map((draft, i) => ({
              id: createId() + `_${i}`,
              path: draft.path,
              category: draft.category,
              content: draft.content,
              missionId,
              updatedAt: now + i,
            }));
            onSaveWorkFiles(createdFiles);
            setSelectedFileId(createdFiles[0].id);
          }

          if (parsed.agents.length > 0) {
            for (const draftAgent of parsed.agents) {
              onSaveWorkAgent({
                ...draftAgent,
                objective: parsed.goal || draftAgent.name,
              });
            }
            setAgentsOpen(true);
            setFolderOpen(false);
            setNotificationsOpen(false);
          }

          onCreateOrUpdateMission((prev) =>
            prev.map((m) =>
              m.id === missionId
                ? {
                    ...m,
                    goal: parsed.goal || m.goal,
                    updatedAt: Date.now(),
                    messages: m.messages.map((msg) =>
                      msg.id === assistantMsgId
                        ? {
                            ...msg,
                            content: finalText,
                            sources: Array.isArray(payload.sources) ? payload.sources : [],
                          }
                        : msg,
                    ),
                  }
                : m,
            ),
          );

          if (accumulated.trim().length > 0) {
            const cleanText = parsed.cleanMarkdown || accumulated;
            onUpdateMemory(latestUserPrompt, cleanText);

            const lowerPrompt = latestUserPrompt.toLowerCase();
            const userRequestedAudio =
              lowerPrompt.includes('vocal') ||
              lowerPrompt.includes('audio') ||
              lowerPrompt.includes('voix') ||
              lowerPrompt.includes('lis-moi') ||
              lowerPrompt.includes('parle-moi');
            if (cleanText.length >= 260 || userRequestedAudio) {
              void generateVoiceForWorkMessage(missionId, assistantMsgId, cleanText);
            }
          }
        } else if (payload.type === 'error') {
          throw new Error(payload.message || 'Erreur pendant la mission.');
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          processLine(line);
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) {
        for (const line of buffer.split(/\r?\n/)) {
          processLine(line);
        }
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const errMsg = err instanceof Error ? err.message : 'Erreur inattendue.';
      onCreateOrUpdateMission((prev) =>
        prev.map((m) =>
          m.id === missionId
            ? {
                ...m,
                messages: m.messages.map((msg) =>
                  msg.id === assistantMsgId
                    ? { ...msg, content: errMsg, isError: true }
                    : msg,
                ),
              }
            : m,
        ),
      );
    } finally {
      abortRef.current = null;
      setAgentStepLabel(null);
      setIsStreaming(false);
    }
  };

  const handleSend = async (submittedText: string) => {
    if ((!submittedText && attachments.length === 0) || isStreaming) return;
    const now = Date.now();
    const userMsg: ChatMessage = {
      id: createId(),
      role: 'user',
      content: submittedText,
      images: attachments.map((a) => ({
        mimeType: a.mimeType,
        data: a.data,
        previewUrl: a.previewUrl,
      })),
      createdAt: now,
    };

    const assistantMsgId = createId();
    const assistantPlaceholder: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: now + 1,
    };

    let targetMissionId = activeMissionId;
    let historyForApi: ChatMessage[] = [];
    let currentGoal = activeMission?.goal;

    if (!targetMissionId || !missions.some((m) => m.id === targetMissionId)) {
      const newId = createId();
      const title =
        submittedText.replace(/\s+/g, ' ').trim().slice(0, 42) || 'Nouvelle mission';
      const newMission: WorkMission = {
        id: newId,
        title,
        messages: [userMsg, assistantPlaceholder],
        createdAt: now,
        updatedAt: now,
      };
      targetMissionId = newId;
      historyForApi = [userMsg];
      currentGoal = undefined;
      onCreateOrUpdateMission((prev) => [newMission, ...prev]);
      onSelectMission(newId);
    } else {
      const existing = missions.find((m) => m.id === targetMissionId)!;
      historyForApi = [...existing.messages, userMsg];
      onCreateOrUpdateMission((prev) =>
        prev.map((m) =>
          m.id === targetMissionId
            ? {
                ...m,
                updatedAt: now,
                messages: [...m.messages, userMsg, assistantPlaceholder],
              }
            : m,
        ),
      );
    }

    setAttachments([]);
    await streamWorkReply(targetMissionId, historyForApi, assistantMsgId, currentGoal);
  };

  const handleSendRef = useRef(handleSend);
  handleSendRef.current = handleSend;

  const stableOnSend = useCallback((txt: string) => {
    void handleSendRef.current(txt);
  }, []);

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
  }, []);

  const hasMessages = Boolean(activeMission && activeMission.messages.length > 0);

  return (
    <div className="flex flex-col h-[100dvh] w-full overflow-hidden bg-white dark:bg-[#191919] text-[#0D0D0D] dark:text-[#ECECEC] animate-work-workspace-enter">
      {/* Top IDE-style Tab Bar (faithful to screenshot, strictly Horizon Work branded) */}
      <header className="h-11 px-2.5 bg-[#F3F3F3] dark:bg-[#141414] border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1 min-w-0">
          <div className="h-9 px-3 bg-white dark:bg-[#191919] border-t-2 border-t-[#D97757] border-x border-black/[0.08] dark:border-white/[0.08] rounded-t-lg flex items-center gap-2 text-[13px] font-medium text-[#0D0D0D] dark:text-[#ECECEC]">
            <ChatLogo className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
            <span className="whitespace-nowrap">Horizon Work</span>
            <button
              type="button"
              onClick={onCloseWorkMode}
              title="Revenir au chat standard"
              className="ml-1 w-4 h-4 rounded flex items-center justify-center text-[#676767] dark:text-[#9B9B9B] hover:text-[#0D0D0D] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onCloseWorkMode}
            title="Retour à Horizon IA\"
            className="h-8 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#0D0D0D] dark:hover:text-white cursor-pointer"
          >
            <ChatLogo className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Chat</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAgentsOpen((prev) => !prev);
              setFolderOpen(false);
              setNotificationsOpen(false);
              setConnectorsOpen(false);
              setAppsOpen(false);
            }}
            title="Agents automatisés actifs"
            className={`h-8 px-2 rounded-md flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
              agentsOpen
                ? 'bg-[#D97757]/15 text-[#D97757]'
                : 'text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#0D0D0D] dark:hover:text-white'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Agents</span>
            <span>({workAgents.filter((a) => a.status === 'active').length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setConnectorsOpen((prev) => !prev);
              setAgentsOpen(false);
              setFolderOpen(false);
              setNotificationsOpen(false);
              setAppsOpen(false);
            }}
            title="Connecteurs (E-mail, Gmail, Drive, Agenda...)"
            className={`h-8 px-2 rounded-md flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
              connectorsOpen
                ? 'bg-[#D97757]/15 text-[#D97757]'
                : 'text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#0D0D0D] dark:hover:text-white'
            }`}
          >
            <Plug className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Connecteurs</span>
            {connectors.length > 0 && <span>({connectors.length})</span>}
          </button>

          <button
            type="button"
            onClick={() => {
              setAppsOpen((prev) => !prev);
              setAgentsOpen(false);
              setFolderOpen(false);
              setNotificationsOpen(false);
              setConnectorsOpen(false);
            }}
            title="Applications dans l'environnement (max 2)"
            className={`h-8 px-2 rounded-md flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
              appsOpen
                ? 'bg-[#D97757]/15 text-[#D97757]'
                : 'text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#0D0D0D] dark:hover:text-white'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Apps</span>
            <span>({installedApps.length}/{maxWorkApps})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !notificationsOpen;
              setNotificationsOpen(next);
              setAgentsOpen(false);
              setFolderOpen(false);
              setConnectorsOpen(false);
              setAppsOpen(false);
              if (next && unreadNotificationsCount > 0) {
                onMarkAllNotificationsRead();
              }
            }}
            title="Notifications Horizon Work"
            className={`h-8 px-2 rounded-md flex items-center gap-1.5 text-xs font-medium cursor-pointer relative ${
              notificationsOpen
                ? 'bg-[#D97757]/15 text-[#D97757]'
                : 'text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#0D0D0D] dark:hover:text-white'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Notifications</span>
            {unreadNotificationsCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#D97757] text-white text-[10px] font-semibold flex items-center justify-center">
                {unreadNotificationsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setFolderOpen((prev) => !prev);
              setAgentsOpen(false);
              setNotificationsOpen(false);
              setConnectorsOpen(false);
              setAppsOpen(false);
            }}
            title="Ouvrir le dossier de travail"
            className={`h-8 px-2 rounded-md flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
              folderOpen
                ? 'bg-[#D97757]/15 text-[#D97757]'
                : 'text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#0D0D0D] dark:hover:text-white'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Dossier</span>
            <span>({workFiles.length})</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
            className="w-8 h-8 rounded-md flex items-center justify-center text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#0D0D0D] dark:hover:text-white cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onLogout}
            title={`Déconnexion (${authUser.name})`}
            className="w-8 h-8 rounded-md flex items-center justify-center text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Secondary Sub-header: Missions récentes v | + */}
      <div className="h-10 px-4 border-b border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between shrink-0 bg-white dark:bg-[#191919]">
        <div className="relative" ref={historyMenuRef}>
          <button
            type="button"
            onClick={() => setHistoryOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#0D0D0D] dark:text-[#ECECEC] hover:opacity-80 cursor-pointer"
          >
            <span className="truncate max-w-[220px]">
              {activeMission ? activeMission.title : 'Missions récentes'}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-[#676767] dark:text-[#9B9B9B]" />
          </button>

          {historyOpen && (
            <div className="absolute left-0 top-full mt-1.5 w-72 rounded-xl bg-white dark:bg-[#242424] border border-black/10 dark:border-white/12 shadow-xl p-1.5 z-40 max-h-72 overflow-y-auto">
              {missions.length === 0 ? (
                <div className="px-3 py-3 text-xs text-[#7D7D7D] dark:text-[#9B9B9B]">
                  Aucune mission enregistrée.
                </div>
              ) : (
                missions.map((m) => (
                  <div
                    key={m.id}
                    className={`flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-xs ${
                      m.id === activeMissionId
                        ? 'bg-[#F4F4F4] dark:bg-white/10 text-[#0D0D0D] dark:text-white'
                        : 'text-[#424242] dark:text-[#D4D4D4] hover:bg-[#F4F4F4] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectMission(m.id);
                        setHistoryOpen(false);
                      }}
                      className="flex-1 text-left truncate cursor-pointer font-medium"
                    >
                      {m.title}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteMission(m.id);
                      }}
                      title="Supprimer la mission"
                      className="p-1 text-[#7D7D7D] hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleNewMission}
          title="Nouvelle mission"
          className="w-7 h-7 rounded-md flex items-center justify-center text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#0D0D0D] dark:hover:text-white cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Main Split Body: Mission Stream + Optional Dossier Drawer */}
      <div className="flex-1 flex min-h-0 relative">
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {activeMission?.goal && (
            <div className="px-4 py-2 border-b border-black/[0.06] dark:border-white/[0.06] bg-[#FAFAFA] dark:bg-[#1E1E1E] flex items-center gap-2 text-xs">
              <Target className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
              <span className="font-semibold text-[#0D0D0D] dark:text-white shrink-0">
                But précis :
              </span>
              <span className="text-[#424242] dark:text-[#D4D4D4] truncate">
                {activeMission.goal}
              </span>
            </div>
          )}

          {!hasMessages ? (
            <div className="flex-1 flex flex-col items-center justify-center px-6 text-center overflow-y-auto">
              <div className="flex items-center gap-2.5 mb-8">
                <ChatLogo className="w-6 h-6 text-[#D97757]" />
                <span className="text-2xl font-semibold tracking-tight text-[#0D0D0D] dark:text-[#ECECEC]">
                  Horizon Work
                </span>
              </div>

              <div className="w-16 h-16 rounded-2xl bg-[#F4F4F4] dark:bg-[#242424] border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-center mb-6 text-[#D97757]">
                <Monitor className="w-8 h-8" />
              </div>

              <p className="max-w-md text-[14.5px] leading-relaxed text-[#5D5D5D] dark:text-[#A8A8A8]">
                Confie une tâche ou une automatisation à Horizon Work : elle te pose directement
                les questions essentielles (horaire, accès), crée un agent prêt à tourner non-stop
                et sauvegarde tout dans ton Dossier.
              </p>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto px-4 py-5">
              <div className="max-w-[780px] mx-auto space-y-6">
                {activeMission?.messages.map((msg, idx) => {
                  const isLast = idx === activeMission.messages.length - 1;
                  const isStreamingThis = isStreaming && isLast;

                  if (msg.role === 'user') {
                    return (
                      <div key={msg.id} className="flex flex-col items-end gap-2">
                        {msg.images && msg.images.length > 0 && (
                          <div className="flex flex-wrap justify-end gap-2 max-w-[75%]">
                            {msg.images.map((img, i) => (
                              <img
                                key={`${msg.id}_img_${i}`}
                                src={img.previewUrl}
                                alt="Capture"
                                referrerPolicy="no-referrer"
                                className="max-h-52 rounded-xl border border-black/10 dark:border-white/10 object-cover"
                              />
                            ))}
                          </div>
                        )}
                        {msg.content && (
                          <div className="bg-[#F4F4F4] dark:bg-[#282828] text-[#0D0D0D] dark:text-[#ECECEC] rounded-2xl px-4 py-2.5 max-w-[82%] text-[14.5px] leading-relaxed whitespace-pre-wrap break-words">
                            {msg.content}
                          </div>
                        )}
                      </div>
                    );
                  }

                  const parsed = parseWorkOutput(msg.content);

                  return (
                    <div key={msg.id} className="flex items-start gap-3.5">
                      <div className="w-7 h-7 rounded-lg bg-[#D97757]/15 text-[#D97757] flex items-center justify-center shrink-0 mt-0.5">
                        <ChatLogo className="w-4 h-4" />
                      </div>

                      <div className="flex-1 min-w-0 space-y-3">
                        {msg.content === '' && isStreamingThis ? (
                          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#7D7D7D] dark:text-[#A8A8A8] py-1">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D97757]" />
                            <span>{agentStepLabel || 'Analyse et recherche en cours…'}</span>
                          </div>
                        ) : msg.isError ? (
                          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-600 dark:text-red-300 flex items-center justify-between gap-3">
                            <span>{msg.content}</span>
                            <button
                              type="button"
                              onClick={() => handleNewMission()}
                              className="inline-flex items-center gap-1 underline cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Relancer</span>
                            </button>
                          </div>
                        ) : (
                          <>
                            {(msg.audioLoading || msg.audioDataUrl || msg.audioError) &&
                              !isStreamingThis && (
                                <VoiceMessagePlayer
                                  audioDataUrl={msg.audioDataUrl}
                                  isLoading={msg.audioLoading}
                                  error={msg.audioError}
                                  fallbackText={parsed.cleanMarkdown || msg.content}
                                  autoPlay={msg.autoPlayAudio}
                                  onRetry={() =>
                                    activeMission &&
                                    generateVoiceForWorkMessage(
                                      activeMission.id,
                                      msg.id,
                                      msg.content,
                                    )
                                  }
                                />
                              )}

                            {parsed.cleanMarkdown && (
                              <MarkdownRenderer content={parsed.cleanMarkdown} />
                            )}

                            {/* Copy-paste ready sales/reply blocks */}
                            {parsed.copyBlocks.map((block, bIdx) => {
                              const blockId = `${msg.id}_copy_${bIdx}`;
                              return (
                                <div
                                  key={blockId}
                                  className="rounded-xl border border-[#D97757]/35 bg-[#FFF8F5] dark:bg-[#251E1B] p-3.5"
                                >
                                  <div className="flex items-center justify-between gap-2 mb-2">
                                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[#D97757]">
                                      Message prêt à copier-coller
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleCopy(blockId, block)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#D97757] text-white text-xs font-medium hover:opacity-90 cursor-pointer"
                                    >
                                      {copiedId === blockId ? (
                                        <>
                                          <Check className="w-3 h-3" />
                                          <span>Copié</span>
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="w-3 h-3" />
                                          <span>Copier</span>
                                        </>
                                      )}
                                    </button>
                                  </div>
                                  <p className="text-[14px] leading-relaxed text-[#0D0D0D] dark:text-[#ECECEC] whitespace-pre-wrap">
                                    {block}
                                  </p>
                                </div>
                              );
                            })}

                            {/* Files written directly into Dossier Work */}
                            {parsed.files.length > 0 && (
                              <div className="flex flex-wrap gap-2 pt-1">
                                {parsed.files.map((draft, fIdx) => (
                                  <button
                                    key={`${msg.id}_file_${fIdx}`}
                                    type="button"
                                    onClick={() => {
                                      const found = workFiles.find((wf) => wf.path === draft.path);
                                      if (found) setSelectedFileId(found.id);
                                      setFolderOpen(true);
                                      setAgentsOpen(false);
                                      setNotificationsOpen(false);
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F4F4F4] dark:bg-[#262626] border border-black/[0.08] dark:border-white/[0.08] text-xs font-medium text-[#0D0D0D] dark:text-[#ECECEC] hover:border-[#D97757]/60 cursor-pointer"
                                  >
                                    <CategoryIcon category={draft.category} />
                                    <span>Enregistré : {draft.path}</span>
                                  </button>
                                ))}
                              </div>
                            )}

                            {/* Verified Websites / Grounding Sources */}
                            {msg.sources && msg.sources.length > 0 && !isStreamingThis && (
                              <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06]">
                                <div className="text-[11px] font-medium text-[#676767] dark:text-[#9B9B9B] mb-1.5">
                                  Sites vérifiés
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {msg.sources.slice(0, 6).map((src) => (
                                    <a
                                      key={src.uri}
                                      href={src.uri}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F4F4F4] dark:bg-[#252525] text-xs text-[#424242] dark:text-[#D4D4D4] hover:text-[#0D0D0D] dark:hover:text-white max-w-[240px]"
                                    >
                                      <span className="truncate">{src.title}</span>
                                      <ExternalLink className="w-3 h-3 shrink-0" />
                                    </a>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Work Message Action Bar (Copy + Auto-play Voice) */}
                            {!isStreamingThis && (parsed.cleanMarkdown || msg.content) && (
                              <div className="flex items-center gap-1 pt-1 text-[#676767] dark:text-[#9B9B9B]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopy(`${msg.id}_msg`, parsed.cleanMarkdown || msg.content)
                                  }
                                  title="Copier"
                                  className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#0D0D0D] dark:hover:text-white cursor-pointer"
                                >
                                  {copiedId === `${msg.id}_msg` ? (
                                    <Check className="w-3.5 h-3.5" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    activeMission &&
                                    generateVoiceForWorkMessage(
                                      activeMission.id,
                                      msg.id,
                                      msg.content,
                                    )
                                  }
                                  title="Écouter en vocal"
                                  className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#0D0D0D] dark:hover:text-white cursor-pointer"
                                >
                                  <Volume2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>
            </div>
          )}

          {/* Bottom Framed Composer */}
          <div className="w-full max-w-[780px] mx-auto px-4 pb-4 pt-2 shrink-0">
            <WorkComposer
              policy={policy}
              onTogglePolicy={handleTogglePolicy}
              attachments={attachments}
              onAddAttachments={handleAddAttachments}
              onRemoveAttachment={handleRemoveAttachment}
              isStreaming={isStreaming}
              onStop={handleStop}
              onSend={stableOnSend}
              resetSignal={resetSignal}
            />
          </div>
        </div>

        {/* Persistent Automation Agents Drawer */}
        {agentsOpen && (
          <aside className="fixed md:static inset-y-0 right-0 z-40 w-84 max-w-[92vw] bg-[#F8F8F8] dark:bg-[#151515] border-l border-black/[0.08] dark:border-white/[0.08] flex flex-col shrink-0">
            <div className="h-11 px-3.5 border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0D0D0D] dark:text-white">
                <Bot className="w-4 h-4 text-[#D97757]" />
                <span>Agents automatisés</span>
              </div>
              <button
                type="button"
                onClick={() => setAgentsOpen(false)}
                className="w-7 h-7 rounded-md flex items-center justify-center text-[#676767] dark:text-[#9B9B9B] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {workAgents.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-xs text-[#7D7D7D] dark:text-[#8E8E8E]">
                <Bot className="w-8 h-8 mb-2.5 opacity-50" />
                <p>
                  Demande une tâche récurrente dans Horizon Work (ex : « chaque matin prépare un
                  e-mail ») pour créer un agent actif non-stop.
                </p>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {workAgents.map((agent) => {
                  const isRunning = runningAgentIds.includes(agent.id);
                  const statusColor =
                    agent.status === 'active'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : agent.status === 'paused'
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : 'bg-black/10 dark:bg-white/10 text-[#676767] dark:text-[#9B9B9B]';
                  const statusLabel =
                    agent.status === 'active'
                      ? 'Actif non-stop'
                      : agent.status === 'paused'
                        ? 'En pause'
                        : 'Arrêté';

                  return (
                    <div
                      key={agent.id}
                      className="rounded-xl bg-white dark:bg-[#1E1E1E] border border-black/[0.08] dark:border-white/[0.08] p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#0D0D0D] dark:text-white truncate">
                            {agent.name}
                          </div>
                          <div className="text-[11px] text-[#D97757] font-medium">
                            {agent.scheduleLabel}
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${statusColor}`}>
                          {statusLabel}
                        </span>
                      </div>

                      <p className="text-[11.5px] text-[#424242] dark:text-[#C8C8C8] leading-snug">
                        {agent.objective}
                      </p>

                      <div className="text-[11px] text-[#676767] dark:text-[#8E8E8E]">
                        Accès : {agent.accessDetails}
                      </div>

                      <div className="text-[10.5px] text-[#7D7D7D] dark:text-[#8A8A8A] flex items-center justify-between">
                        <span>Exécutions : {agent.runCount}</span>
                        {agent.lastRunAt && (
                          <span>
                            Dernière :{' '}
                            {new Date(agent.lastRunAt).toLocaleTimeString('fr-FR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          disabled={isRunning || agent.status === 'stopped'}
                          onClick={() => onRunWorkAgentNow(agent.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#D97757] text-white text-[11px] font-medium hover:opacity-90 disabled:opacity-45 cursor-pointer"
                        >
                          {isRunning ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Play className="w-3 h-3" />
                          )}
                          <span>{isRunning ? 'Exécution…' : 'Lancer'}</span>
                        </button>

                        {agent.status === 'active' ? (
                          <button
                            type="button"
                            onClick={() => onUpdateWorkAgentStatus(agent.id, 'paused')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-black/5 dark:bg-white/10 text-[11px] text-[#0D0D0D] dark:text-[#ECECEC] cursor-pointer"
                          >
                            <Pause className="w-3 h-3" />
                            <span>Pause</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onUpdateWorkAgentStatus(agent.id, 'active')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-black/5 dark:bg-white/10 text-[11px] text-[#0D0D0D] dark:text-[#ECECEC] cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            <span>Activer</span>
                          </button>
                        )}

                        {agent.status !== 'stopped' && (
                          <button
                            type="button"
                            onClick={() => onUpdateWorkAgentStatus(agent.id, 'stopped')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-black/5 dark:bg-white/10 text-[11px] text-red-600 dark:text-red-400 cursor-pointer"
                          >
                            <Square className="w-2.5 h-2.5 fill-current" />
                            <span>Stop</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onDeleteWorkAgent(agent.id)}
                          title="Supprimer l’agent"
                          className="ml-auto p-1 text-[#7D7D7D] hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        )}

        {/* Notifications Access & Bridge Drawer */}
        {notificationsOpen && (
          <aside className="fixed md:static inset-y-0 right-0 z-40 w-84 max-w-[92vw] bg-[#F8F8F8] dark:bg-[#151515] border-l border-black/[0.08] dark:border-white/[0.08] flex flex-col shrink-0">
            <div className="h-11 px-3.5 border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0D0D0D] dark:text-white">
                <Bell className="w-4 h-4 text-[#D97757]" />
                <span>Notifications</span>
              </div>
              <div className="flex items-center gap-1">
                {unreadNotificationsCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllNotificationsRead}
                    className="px-2 py-1 rounded-md text-[11px] font-medium text-[#D97757] hover:bg-[#D97757]/10 cursor-pointer"
                  >
                    Tout lire
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotificationsOpen(false)}
                  className="w-7 h-7 rounded-md flex items-center justify-center text-[#676767] dark:text-[#9B9B9B] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {/* Browser permission card */}
              <div className="rounded-xl bg-white dark:bg-[#1E1E1E] border border-black/[0.08] dark:border-white/[0.08] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0D0D0D] dark:text-white">
                    Alertes navigateur
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      notificationPermission === 'granted'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : notificationPermission === 'denied'
                          ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {notificationPermission === 'granted'
                      ? 'Autorisées'
                      : notificationPermission === 'denied'
                        ? 'Bloquées dans le navigateur'
                        : notificationPermission === 'unsupported'
                          ? 'Non supportées'
                          : 'Non activées'}
                  </span>
                </div>
                <p className="text-[11px] text-[#5D5D5D] dark:text-[#9B9B9B] leading-snug">
                  Autorise Horizon Work à afficher tes alertes système et déclencher tes agents en
                  direct.
                </p>
                {notificationPermission !== 'granted' && notificationPermission !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={onRequestNotificationPermission}
                    className="w-full py-1.5 px-3 rounded-lg bg-[#D97757] text-white text-xs font-medium hover:opacity-90 cursor-pointer"
                  >
                    Activer dans le navigateur
                  </button>
                )}
              </div>

              {/* Webhook bridge card */}
              <div className="rounded-xl bg-white dark:bg-[#1E1E1E] border border-black/[0.08] dark:border-white/[0.08] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0D0D0D] dark:text-white">
                    Pont téléphone / apps (Webhook)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy('webhook_url', webhookUrl)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-black/5 dark:bg-white/10 text-[11px] font-medium text-[#0D0D0D] dark:text-[#ECECEC] cursor-pointer"
                  >
                    {copiedId === 'webhook_url' ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Copié</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copier URL</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-[#5D5D5D] dark:text-[#9B9B9B] leading-snug">
                  Transfère tes notifications (Raccourcis iOS, Tasker, Make, Zapier) vers ce lien
                  POST pour que Horizon Work les lise automatiquement :
                </p>
                <div className="rounded-lg bg-[#F4F4F4] dark:bg-[#141414] px-2.5 py-1.5 text-[10.5px] font-mono text-[#0D0D0D] dark:text-[#D4D4D4] break-all">
                  {webhookUrl}
                </div>
                <div className="rounded-lg bg-[#F4F4F4] dark:bg-[#141414] px-2.5 py-1.5 text-[10px] font-mono text-[#5D5D5D] dark:text-[#9B9B9B] break-all">
                  {'{ "source": "Téléphone", "title": "Nouveau message", "body": "..." }'}
                </div>
              </div>

              {/* Manual quick forward */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const cleanBody = notifBody.trim();
                  if (!cleanBody) return;
                  const cleanSource = notifSource.trim() || 'Notification';
                  onPushWorkNotification({
                    source: cleanSource,
                    title: cleanSource,
                    body: cleanBody,
                    direction: 'incoming',
                  });
                  setNotifSource('');
                  setNotifBody('');
                }}
                className="rounded-xl bg-white dark:bg-[#1E1E1E] border border-black/[0.08] dark:border-white/[0.08] p-3 space-y-2"
              >
                <div className="text-xs font-semibold text-[#0D0D0D] dark:text-white">
                  Transférer une notification manuellement
                </div>
                <input
                  type="text"
                  value={notifSource}
                  onChange={(e) => setNotifSource(e.target.value)}
                  placeholder="Source (ex : WhatsApp, Gmail, Client)"
                  className="w-full rounded-lg bg-[#F4F4F4] dark:bg-[#141414] border border-black/[0.08] dark:border-white/[0.08] px-2.5 py-1.5 text-xs text-[#0D0D0D] dark:text-[#ECECEC] placeholder:text-[#8E8E8E] focus:outline-none focus:border-[#D97757]"
                />
                <textarea
                  rows={2}
                  value={notifBody}
                  onChange={(e) => setNotifBody(e.target.value)}
                  placeholder="Contenu de la notification..."
                  className="w-full resize-none rounded-lg bg-[#F4F4F4] dark:bg-[#141414] border border-black/[0.08] dark:border-white/[0.08] px-2.5 py-1.5 text-xs text-[#0D0D0D] dark:text-[#ECECEC] placeholder:text-[#8E8E8E] focus:outline-none focus:border-[#D97757]"
                />
                <button
                  type="submit"
                  disabled={!notifBody.trim()}
                  className="w-full py-1.5 px-3 rounded-lg bg-[#0D0D0D] dark:bg-white text-white dark:text-[#0D0D0D] text-xs font-medium hover:opacity-90 disabled:opacity-40 cursor-pointer"
                >
                  Ajouter à Horizon Work
                </button>
              </form>

              {/* Notification feed */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-[#676767] dark:text-[#9B9B9B]">
                  Flux récent ({workNotifications.length})
                </div>
                {workNotifications.length === 0 ? (
                  <div className="rounded-xl bg-white dark:bg-[#1E1E1E] border border-black/[0.06] dark:border-white/[0.06] p-4 text-center text-xs text-[#7D7D7D] dark:text-[#8E8E8E]">
                    Aucune notification reçue ou envoyée pour le moment.
                  </div>
                ) : (
                  workNotifications.map((notif) => (
                    <div
                      key={notif.id}
                      className={`rounded-xl bg-white dark:bg-[#1E1E1E] border p-2.5 space-y-1.5 ${
                        notif.read
                          ? 'border-black/[0.08] dark:border-white/[0.08]'
                          : 'border-[#D97757]/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                notif.direction === 'incoming'
                                  ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                  : 'bg-[#D97757]/15 text-[#D97757]'
                              }`}
                            >
                              {notif.direction === 'incoming' ? 'Reçue' : 'Envoyée'}
                            </span>
                            <span className="text-[11px] font-medium text-[#676767] dark:text-[#9B9B9B] truncate">
                              {notif.source}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-[#0D0D0D] dark:text-white mt-0.5 truncate">
                            {notif.title}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteWorkNotification(notif.id)}
                          title="Supprimer"
                          className="p-1 text-[#7D7D7D] hover:text-red-500 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <p className="text-[11.5px] text-[#424242] dark:text-[#C8C8C8] leading-snug whitespace-pre-wrap break-words">
                        {notif.body}
                      </p>
                      <div className="text-[10px] text-[#7D7D7D] dark:text-[#8A8A8A]">
                        {new Date(notif.createdAt).toLocaleTimeString('fr-FR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </aside>
        )}

        {/* Connectors Drawer (E-mail, Gmail, Drive, Agenda, Docs, Sheets, Tasks) */}
        {connectorsOpen && (
          <aside className="fixed md:static inset-y-0 right-0 z-40 w-84 max-w-[92vw] bg-[#F8F8F8] dark:bg-[#151515] border-l border-black/[0.08] dark:border-white/[0.08] flex flex-col shrink-0">
            <div className="h-11 px-3.5 border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0D0D0D] dark:text-white">
                <Plug className="w-4 h-4 text-[#D97757]" />
                <span>Connecteurs Work</span>
              </div>
              <button
                type="button"
                onClick={() => setConnectorsOpen(false)}
                className="w-7 h-7 rounded-md flex items-center justify-center text-[#676767] dark:text-[#9B9B9B] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              <div className="rounded-xl bg-white dark:bg-[#1E1E1E] border border-black/[0.08] dark:border-white/[0.08] p-3 space-y-1.5">
                <div className="text-xs font-semibold text-[#0D0D0D] dark:text-white">
                  E-mail & Services Google (Pont Webhook)
                </div>
                <p className="text-[11px] text-[#5D5D5D] dark:text-[#9B9B9B] leading-snug">
                  La connexion Google directe n’ayant pas été validée, connectez Gmail, Drive,
                  Agenda (.ics), Docs, Sheets, Tasks ou votre boîte e-mail via un pont HTTPS
                  (Google Apps Script, Make, Zapier ou n8n).
                </p>
              </div>

              {connFeedback && (
                <div
                  className={`rounded-xl px-3 py-2 text-[11px] flex items-center gap-2 ${
                    connFeedback.type === 'ok'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-red-500/15 text-red-700 dark:text-red-300'
                  }`}
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{connFeedback.text}</span>
                </div>
              )}

              <form
                onSubmit={handleSaveConnector}
                className="rounded-xl bg-white dark:bg-[#1E1E1E] border border-black/[0.08] dark:border-white/[0.08] p-3 space-y-2.5"
              >
                <div className="text-xs font-semibold text-[#0D0D0D] dark:text-white">
                  Ajouter un connecteur
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {CONNECTOR_PROVIDERS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setConnProvider(p.id);
                        setConnLabel(p.label);
                      }}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-medium text-left truncate cursor-pointer border ${
                        connProvider === p.id
                          ? 'bg-[#D97757]/15 border-[#D97757] text-[#D97757]'
                          : 'bg-[#F4F4F4] dark:bg-[#141414] border-transparent text-[#424242] dark:text-[#CCCCCC]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={connLabel}
                  onChange={(e) => setConnLabel(e.target.value)}
                  placeholder="Nom du connecteur"
                  className="w-full rounded-lg bg-[#F4F4F4] dark:bg-[#141414] border border-black/[0.08] dark:border-white/[0.08] px-2.5 py-1.5 text-xs text-[#0D0D0D] dark:text-[#ECECEC] focus:outline-none focus:border-[#D97757]"
                />

                {CONNECTOR_PROVIDERS.find((p) => p.id === connProvider)?.needsEmail && (
                  <input
                    type="email"
                    value={connEmail}
                    onChange={(e) => setConnEmail(e.target.value)}
                    placeholder="Votre adresse e-mail (ex: nom@gmail.com)"
                    className="w-full rounded-lg bg-[#F4F4F4] dark:bg-[#141414] border border-black/[0.08] dark:border-white/[0.08] px-2.5 py-1.5 text-xs text-[#0D0D0D] dark:text-[#ECECEC] focus:outline-none focus:border-[#D97757]"
                  />
                )}

                <input
                  type="url"
                  value={connWebhookUrl}
                  onChange={(e) => setConnWebhookUrl(e.target.value)}
                  placeholder={
                    CONNECTOR_PROVIDERS.find((p) => p.id === connProvider)?.placeholderUrl ||
                    'https://...'
                  }
                  className="w-full rounded-lg bg-[#F4F4F4] dark:bg-[#141414] border border-black/[0.08] dark:border-white/[0.08] px-2.5 py-1.5 text-xs text-[#0D0D0D] dark:text-[#ECECEC] focus:outline-none focus:border-[#D97757]"
                />

                {CONNECTOR_PROVIDERS.find((p) => p.id === connProvider)?.supportsIcs && (
                  <input
                    type="url"
                    value={connIcsUrl}
                    onChange={(e) => setConnIcsUrl(e.target.value)}
                    placeholder="Ou lien Agenda Google (.ics HTTPS)"
                    className="w-full rounded-lg bg-[#F4F4F4] dark:bg-[#141414] border border-black/[0.08] dark:border-white/[0.08] px-2.5 py-1.5 text-xs text-[#0D0D0D] dark:text-[#ECECEC] focus:outline-none focus:border-[#D97757]"
                  />
                )}

                <button
                  type="submit"
                  disabled={connBusy}
                  className="w-full py-1.5 px-3 rounded-lg bg-[#D97757] text-white text-xs font-medium hover:opacity-90 disabled:opacity-45 cursor-pointer"
                >
                  {connBusy ? 'Enregistrement…' : 'Connecter à Work'}
                </button>
              </form>

              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-[#676767] dark:text-[#9B9B9B]">
                  Connecteurs configurés ({connectors.length})
                </div>
                {connectors.length === 0 ? (
                  <div className="rounded-xl bg-white dark:bg-[#1E1E1E] border border-black/[0.06] dark:border-white/[0.06] p-4 text-center text-xs text-[#7D7D7D] dark:text-[#8E8E8E]">
                    Aucun connecteur configuré.
                  </div>
                ) : (
                  connectors.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl bg-white dark:bg-[#1E1E1E] border border-black/[0.08] dark:border-white/[0.08] p-2.5 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#0D0D0D] dark:text-white truncate">
                            {c.label}
                          </div>
                          {c.accountEmail && (
                            <div className="text-[11px] text-[#676767] dark:text-[#9B9B9B] truncate">
                              {c.accountEmail}
                            </div>
                          )}
                        </div>
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold shrink-0">
                          Prêt
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          disabled={connBusy}
                          onClick={() => handleTestConnector(c.id)}
                          className="px-2.5 py-1 rounded-md bg-black/5 dark:bg-white/10 text-[11px] font-medium text-[#0D0D0D] dark:text-[#ECECEC] cursor-pointer"
                        >
                          Tester
                        </button>
                        <button
                          type="button"
                          disabled={connBusy}
                          onClick={() => handleDeleteConnector(c.id)}
                          title="Supprimer"
                          className="ml-auto p-1 text-[#7D7D7D] hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </aside>
        )}

        {/* Environment Apps Drawer (strictly capped at 2 apps max) */}
        {appsOpen && (
          <aside className="fixed md:static inset-y-0 right-0 z-40 w-84 max-w-[92vw] bg-[#F8F8F8] dark:bg-[#151515] border-l border-black/[0.08] dark:border-white/[0.08] flex flex-col shrink-0">
            <div className="h-11 px-3.5 border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0D0D0D] dark:text-white">
                <Package className="w-4 h-4 text-[#D97757]" />
                <span>
                  Environnement ({installedApps.length}/{maxWorkApps} apps)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAppsOpen(false)}
                className="w-7 h-7 rounded-md flex items-center justify-center text-[#676767] dark:text-[#9B9B9B] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {/* Quota bar */}
              <div className="rounded-xl bg-white dark:bg-[#1E1E1E] border border-black/[0.08] dark:border-white/[0.08] p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#0D0D0D] dark:text-white">
                    Capacité maximale
                  </span>
                  <span
                    className={`font-semibold ${
                      installedApps.length >= maxWorkApps
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {installedApps.length} / {maxWorkApps}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#D97757] transition-all"
                    style={{
                      width: `${Math.min(100, (installedApps.length / Math.max(1, maxWorkApps)) * 100)}%`,
                    }}
                  />
                </div>
                <p className="text-[11px] text-[#5D5D5D] dark:text-[#9B9B9B] leading-snug">
                  Horizon Work peut télécharger et exécuter au maximum {maxWorkApps} applications dans
                  son environnement.
                </p>
              </div>

              {appsFeedback && (
                <div
                  className={`rounded-xl px-3 py-2 text-[11px] flex items-center gap-2 ${
                    appsFeedback.type === 'ok'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-red-500/15 text-red-700 dark:text-red-300'
                  }`}
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{appsFeedback.text}</span>
                </div>
              )}

              {/* Installed Apps */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-[#676767] dark:text-[#9B9B9B]">
                  Installées ({installedApps.length}/{maxWorkApps})
                </div>
                {installedApps.length === 0 ? (
                  <div className="rounded-xl bg-white dark:bg-[#1E1E1E] border border-black/[0.06] dark:border-white/[0.06] p-3 text-center text-xs text-[#7D7D7D] dark:text-[#8E8E8E]">
                    Aucune application téléchargée.
                  </div>
                ) : (
                  installedApps.map((app) => (
                    <div
                      key={app.id}
                      className="rounded-xl bg-white dark:bg-[#1E1E1E] border border-[#D97757]/40 p-2.5 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#0D0D0D] dark:text-white truncate">
                            {app.name}
                          </div>
                          <div className="text-[10.5px] text-[#7D7D7D] dark:text-[#9B9B9B]">
                            {(app.sizeBytes / 1024).toFixed(1)} Ko • {app.sourceType === 'url' ? 'URL' : 'Catalogue'}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={appsBusy}
                          onClick={() => handleUninstallApp(app.id)}
                          title="Désinstaller"
                          className="p-1 text-[#7D7D7D] hover:text-red-500 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-[11px] text-[#424242] dark:text-[#C8C8C8] leading-snug">
                        {app.description}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleOpenInstalledApp(app.id)}
                        className="w-full py-1 px-2.5 rounded-md bg-[#D97757] text-white text-[11px] font-medium hover:opacity-90 cursor-pointer"
                      >
                        Ouvrir dans l’environnement
                      </button>
                    </div>
                  ))
                )}
              </div>

              {/* Catalog */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-[#676767] dark:text-[#9B9B9B]">
                  Catalogue Work
                </div>
                {catalogApps.map((cat) => {
                  const isInstalled = installedApps.some((a) => a.id === cat.id);
                  const limitReached = installedApps.length >= maxWorkApps;
                  return (
                    <div
                      key={cat.id}
                      className="rounded-xl bg-white dark:bg-[#1E1E1E] border border-black/[0.08] dark:border-white/[0.08] p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#0D0D0D] dark:text-white truncate">
                          {cat.name}
                        </span>
                        <span className="text-[10px] text-[#7D7D7D] dark:text-[#9B9B9B] shrink-0">
                          {cat.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#5D5D5D] dark:text-[#A8A8A8] leading-snug">
                        {cat.description}
                      </p>
                      <button
                        type="button"
                        disabled={appsBusy || isInstalled || limitReached}
                        onClick={() => handleInstallCatalogApp(cat.id)}
                        className="w-full py-1 px-2.5 rounded-md bg-black/5 dark:bg-white/10 text-[11px] font-medium text-[#0D0D0D] dark:text-[#ECECEC] hover:bg-black/10 dark:hover:bg-white/15 disabled:opacity-45 cursor-pointer inline-flex items-center justify-center gap-1"
                      >
                        <Download className="w-3 h-3" />
                        <span>
                          {isInstalled
                            ? 'Déjà installée'
                            : limitReached
                              ? `Limite ${maxWorkApps}/${maxWorkApps} atteinte`
                              : 'Télécharger'}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Custom HTTPS Download */}
              <form
                onSubmit={handleInstallUrlApp}
                className="rounded-xl bg-white dark:bg-[#1E1E1E] border border-black/[0.08] dark:border-white/[0.08] p-3 space-y-2"
              >
                <div className="text-xs font-semibold text-[#0D0D0D] dark:text-white">
                  Télécharger depuis une URL HTTPS
                </div>
                <input
                  type="url"
                  value={customAppUrl}
                  onChange={(e) => setCustomAppUrl(e.target.value)}
                  placeholder="https://exemple.com/outil.html"
                  className="w-full rounded-lg bg-[#F4F4F4] dark:bg-[#141414] border border-black/[0.08] dark:border-white/[0.08] px-2.5 py-1.5 text-xs text-[#0D0D0D] dark:text-[#ECECEC] focus:outline-none focus:border-[#D97757]"
                />
                <input
                  type="text"
                  value={customAppName}
                  onChange={(e) => setCustomAppName(e.target.value)}
                  placeholder="Nom court (optionnel)"
                  className="w-full rounded-lg bg-[#F4F4F4] dark:bg-[#141414] border border-black/[0.08] dark:border-white/[0.08] px-2.5 py-1.5 text-xs text-[#0D0D0D] dark:text-[#ECECEC] focus:outline-none focus:border-[#D97757]"
                />
                <button
                  type="submit"
                  disabled={
                    appsBusy ||
                    !customAppUrl.trim() ||
                    installedApps.length >= maxWorkApps
                  }
                  className="w-full py-1.5 px-3 rounded-lg bg-[#0D0D0D] dark:bg-white text-white dark:text-[#0D0D0D] text-xs font-medium hover:opacity-90 disabled:opacity-40 cursor-pointer"
                >
                  {installedApps.length >= maxWorkApps
                    ? `Limite ${maxWorkApps}/${maxWorkApps} atteinte`
                    : 'Télécharger dans Work'}
                </button>
              </form>
            </div>
          </aside>
        )}

        {/* Persistent Work Folder Panel (Dossier Work) */}
        {folderOpen && (
          <aside className="fixed md:static inset-y-0 right-0 z-40 w-80 max-w-[90vw] bg-[#F8F8F8] dark:bg-[#151515] border-l border-black/[0.08] dark:border-white/[0.08] flex flex-col shrink-0">
            <div className="h-11 px-3.5 border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0D0D0D] dark:text-white">
                <FolderOpen className="w-4 h-4 text-[#D97757]" />
                <span>Dossier Work</span>
              </div>
              <button
                type="button"
                onClick={() => setFolderOpen(false)}
                className="w-7 h-7 rounded-md flex items-center justify-center text-[#676767] dark:text-[#9B9B9B] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {workFiles.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-xs text-[#7D7D7D] dark:text-[#8E8E8E]">
                <FolderOpen className="w-8 h-8 mb-2.5 opacity-50" />
                <p>
                  Les e-mails préparés, analyses et livrables créés par Horizon Work seront
                  enregistrés automatiquement ici.
                </p>
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="max-h-52 overflow-y-auto p-2 space-y-1 border-b border-black/[0.08] dark:border-white/[0.08]">
                  {workFiles.map((file) => {
                    const isSelected = selectedFile?.id === file.id;
                    return (
                      <div
                        key={file.id}
                        className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg text-xs ${
                          isSelected
                            ? 'bg-white dark:bg-[#232323] text-[#0D0D0D] dark:text-white shadow-xs'
                            : 'text-[#424242] dark:text-[#B4B4B4] hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedFileId(file.id)}
                          className="flex-1 flex items-center gap-2 text-left min-w-0 cursor-pointer"
                        >
                          <CategoryIcon category={file.category} />
                          <span className="truncate font-medium">{file.path}</span>
                        </button>
                        <span className="text-[10px] text-[#7D7D7D] dark:text-[#8A8A8A] shrink-0">
                          {getCategoryLabel(file.category)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteWorkFile(file.id)}
                          title="Supprimer ce fichier"
                          className="p-1 text-[#7D7D7D] hover:text-red-500 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {selectedFile && (
                  <div className="flex-1 flex flex-col min-h-0 p-3">
                    <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
                      <span className="text-xs font-mono font-medium text-[#0D0D0D] dark:text-white truncate">
                        {selectedFile.path}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(selectedFile.id, selectedFile.content)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-black/5 dark:bg-white/10 text-[11px] font-medium text-[#0D0D0D] dark:text-[#ECECEC] cursor-pointer shrink-0"
                      >
                        {copiedId === selectedFile.id ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>Copié</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copier</span>
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="flex-1 overflow-y-auto rounded-lg bg-white dark:bg-[#1E1E1E] border border-black/[0.08] dark:border-white/[0.08] p-3 text-xs leading-relaxed font-mono text-[#0D0D0D] dark:text-[#D4D4D4] whitespace-pre-wrap break-words">
                      {selectedFile.content}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Sandboxed Environment App Runner Modal */}
      {openedApp && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl h-[80vh] rounded-2xl bg-white dark:bg-[#181818] border border-black/15 dark:border-white/15 shadow-2xl flex flex-col overflow-hidden">
            <div className="h-11 px-4 border-b border-black/10 dark:border-white/10 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0D0D0D] dark:text-white truncate">
                <Package className="w-4 h-4 text-[#D97757] shrink-0" />
                <span className="truncate">{openedApp.app.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setOpenedApp(null)}
                className="w-7 h-7 rounded-md flex items-center justify-center text-[#676767] dark:text-[#9B9B9B] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {openedApp.app.kind === 'html' ? (
              <iframe
                title={openedApp.app.name}
                sandbox="allow-scripts"
                srcDoc={openedApp.content}
                className="flex-1 w-full border-0 bg-[#141414]"
              />
            ) : (
              <pre className="flex-1 overflow-auto p-4 text-xs font-mono text-[#0D0D0D] dark:text-[#ECECEC] whitespace-pre-wrap break-words">
                {openedApp.content}
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
