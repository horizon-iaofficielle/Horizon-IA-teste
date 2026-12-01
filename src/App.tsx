import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  LogOut,
  Moon,
  PanelLeft,
  RotateCcw,
  SquarePen,
  Sun,
  ThumbsDown,
  ThumbsUp,
  Volume2,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { ChatLogo } from './components/ChatLogo';
import { Composer } from './components/Composer';
import { MarkdownRenderer } from './components/MarkdownRenderer';
import { Sidebar } from './components/Sidebar';
import { VoiceMessagePlayer } from './components/VoiceMessagePlayer';
import { WorkLaunchAnimation } from './components/WorkLaunchAnimation';
import { WorkWorkspace } from './components/WorkWorkspace';
import type {
  AttachedImage,
  AuthUser,
  ChatMessage,
  Conversation,
  HorizonMemory,
  SourceLink,
  ThemeMode,
  WorkAgent,
  WorkFile,
  WorkMission,
  WorkNotification,
} from './types/chat';

const STORAGE_CONVS_KEY = 'horizon_ia_conversations_v1';
const STORAGE_THEME_KEY = 'horizon_ia_theme_v1';
const STORAGE_MEMORY_KEY = 'horizon_ia_memory_v1';
const STORAGE_WORK_MEMORY_KEY = 'horizon_work_memory_v1';
const STORAGE_WORK_MISSIONS_KEY = 'horizon_work_missions_v1';
const STORAGE_WORK_FILES_KEY = 'horizon_work_files_v1';
const STORAGE_WORK_AGENTS_KEY = 'horizon_work_agents_v1';
const STORAGE_WORK_NOTIFICATIONS_KEY = 'horizon_work_notifications_v1';

const DEFAULT_MEMORY: HorizonMemory = {
  facts: [],
  projects: [],
  updatedAt: 0,
};

function createId(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function buildTitleFromText(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Nouvelle conversation';
  return cleaned.length > 42 ? `${cleaned.slice(0, 42)}…` : cleaned;
}

function computeNextRunAt(intervalMinutes: number, dailyTime?: string, fromMs = Date.now()): number {
  if (dailyTime && /^\d{1,2}:\d{2}$/.test(dailyTime.trim())) {
    const [hStr, mStr] = dailyTime.trim().split(':');
    const target = new Date(fromMs);
    target.setHours(Number(hStr), Number(mStr), 0, 0);
    if (target.getTime() <= fromMs) {
      target.setDate(target.getDate() + 1);
    }
    return target.getTime();
  }
  return fromMs + Math.max(1, intervalMinutes) * 60_000;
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

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Ignore storage error
    }
    return 'light';
  });

  const [conversations, setConversations] = useState<Conversation[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_CONVS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });

  const [activeId, setActiveId] = useState<string | null>(null);
  const [memory, setMemory] = useState<HorizonMemory>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_MEMORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as HorizonMemory;
        if (parsed && typeof parsed === 'object') {
          return {
            ...DEFAULT_MEMORY,
            ...parsed,
            facts: Array.isArray(parsed.facts) ? parsed.facts : [],
            projects: Array.isArray(parsed.projects) ? parsed.projects : [],
          };
        }
      }
    } catch {
      // Ignore storage error
    }
    return DEFAULT_MEMORY;
  });
  const [workMemory, setWorkMemory] = useState<HorizonMemory>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_WORK_MEMORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as HorizonMemory;
        if (parsed && typeof parsed === 'object') {
          return {
            ...DEFAULT_MEMORY,
            ...parsed,
            facts: Array.isArray(parsed.facts) ? parsed.facts : [],
            projects: Array.isArray(parsed.projects) ? parsed.projects : [],
          };
        }
      }
    } catch {
      // Ignore storage error
    }
    return DEFAULT_MEMORY;
  });
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  );
  const [workMissions, setWorkMissions] = useState<WorkMission[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_WORK_MISSIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });
  const [activeWorkMissionId, setActiveWorkMissionId] = useState<string | null>(null);
  const [workFiles, setWorkFiles] = useState<WorkFile[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_WORK_FILES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });
  const [workAgents, setWorkAgents] = useState<WorkAgent[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_WORK_AGENTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });
  const [runningAgentIds, setRunningAgentIds] = useState<string[]>([]);
  const [workNotifications, setWorkNotifications] = useState<WorkNotification[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_WORK_NOTIFICATIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });
  const [notificationPermission, setNotificationPermission] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return window.Notification.permission;
  });
  const [composerResetSignal, setComposerResetSignal] = useState<number>(0);
  const [attachments, setAttachments] = useState<AttachedImage[]>([]);
  const [workMode, setWorkMode] = useState<boolean>(false);
  const [workTransitioning, setWorkTransitioning] = useState<boolean>(false);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);

  // Authentication state (Bearer token kept strictly in React memory)
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [needsSetup, setNeedsSetup] = useState<boolean>(false);
  const [adminConfiguredViaEnv, setAdminConfiguredViaEnv] = useState<boolean>(false);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const authTokenRef = useRef<string | null>(null);
  authTokenRef.current = authToken;

  const abortControllerRef = useRef<AbortController | null>(null);
  const workSwitchTimerRef = useRef<number | null>(null);
  const workDoneTimerRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const conversationsRef = useRef<Conversation[]>(conversations);
  conversationsRef.current = conversations;
  const workMissionsRef = useRef<WorkMission[]>(workMissions);
  workMissionsRef.current = workMissions;
  const workFilesRef = useRef<WorkFile[]>(workFiles);
  workFilesRef.current = workFiles;
  const workAgentsRef = useRef<WorkAgent[]>(workAgents);
  workAgentsRef.current = workAgents;
  const workMemoryRef = useRef<HorizonMemory>(workMemory);
  workMemoryRef.current = workMemory;
  const workNotificationsRef = useRef<WorkNotification[]>(workNotifications);
  workNotificationsRef.current = workNotifications;
  const lastWebhookPollRef = useRef<number>(0);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status');
      if (res.ok) {
        const data = (await res.json()) as {
          needsSetup?: boolean;
          adminConfiguredViaEnv?: boolean;
        };
        setNeedsSetup(Boolean(data.needsSetup));
        setAdminConfiguredViaEnv(Boolean(data.adminConfiguredViaEnv));
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setAuthChecking(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  const handleAuthenticated = useCallback((token: string, user: AuthUser) => {
    setAuthToken(token);
    setAuthUser(user);
    setNeedsSetup(false);
  }, []);

  const clearWorkTransitionTimers = useCallback(() => {
    if (workSwitchTimerRef.current !== null) {
      window.clearTimeout(workSwitchTimerRef.current);
      workSwitchTimerRef.current = null;
    }
    if (workDoneTimerRef.current !== null) {
      window.clearTimeout(workDoneTimerRef.current);
      workDoneTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearWorkTransitionTimers();
  }, [clearWorkTransitionTimers]);

  const handleUnauthorized = useCallback(() => {
    clearWorkTransitionTimers();
    abortControllerRef.current?.abort();
    setIsStreaming(false);
    setWorkTransitioning(false);
    setWorkMode(false);
    setAuthToken(null);
    setAuthUser(null);
    void refreshAuthStatus();
  }, [clearWorkTransitionTimers, refreshAuthStatus]);

  const handleLogout = useCallback(async () => {
    const token = authTokenRef.current;
    clearWorkTransitionTimers();
    abortControllerRef.current?.abort();
    setIsStreaming(false);
    setWorkTransitioning(false);
    setWorkMode(false);
    setAuthToken(null);
    setAuthUser(null);
    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Ignore network errors during logout
      }
    }
    void refreshAuthStatus();
  }, [clearWorkTransitionTimers, refreshAuthStatus]);

  // Sync theme with <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // Ignore storage error
    }
  }, [theme]);

  // Debounced persistence of conversations to avoid main-thread stalls during streaming
  useEffect(() => {
    const persist = () => {
      try {
        const serializable = conversationsRef.current.map((c) => ({
          ...c,
          messages: c.messages.map(
            ({ audioDataUrl: _a, audioLoading: _l, autoPlayAudio: _p, ...rest }) => rest,
          ),
        }));
        localStorage.setItem(STORAGE_CONVS_KEY, JSON.stringify(serializable));
      } catch {
        // Ignore storage error
      }
    };

    const timer = window.setTimeout(persist, 450);
    return () => window.clearTimeout(timer);
  }, [conversations]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      try {
        const serializable = conversationsRef.current.map((c) => ({
          ...c,
          messages: c.messages.map(
            ({ audioDataUrl: _a, audioLoading: _l, autoPlayAudio: _p, ...rest }) => rest,
          ),
        }));
        localStorage.setItem(STORAGE_CONVS_KEY, JSON.stringify(serializable));
      } catch {
        // Ignore storage error
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Debounced persistence for Horizon Work missions, saved Dossier files, and automated agents
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const serializable = workMissionsRef.current.map((mission) => ({
          ...mission,
          messages: mission.messages.map(
            ({ audioDataUrl: _a, audioLoading: _l, autoPlayAudio: _p, ...rest }) => rest,
          ),
        }));
        localStorage.setItem(STORAGE_WORK_MISSIONS_KEY, JSON.stringify(serializable));
      } catch {
        // Ignore storage error
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [workMissions]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_WORK_FILES_KEY, JSON.stringify(workFiles));
    } catch {
      // Ignore storage error
    }
  }, [workFiles]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_WORK_AGENTS_KEY, JSON.stringify(workAgents));
    } catch {
      // Ignore storage error
    }
  }, [workAgents]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_WORK_NOTIFICATIONS_KEY, JSON.stringify(workNotifications));
    } catch {
      // Ignore storage error
    }
  }, [workNotifications]);

  // Persist cross-chat memory (Horizon IA\ and Horizon Work are strictly separated)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_MEMORY_KEY, JSON.stringify(memory));
    } catch {
      // Ignore storage error
    }
  }, [memory]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_WORK_MEMORY_KEY, JSON.stringify(workMemory));
    } catch {
      // Ignore storage error
    }
  }, [workMemory]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId],
  );

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    if (activeConversation?.messages.length) {
      scrollToBottom();
    }
  }, [activeConversation?.messages.length, isStreaming, scrollToBottom]);

  const handleToggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => !prev);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleToggleWorkMode = useCallback(() => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
    clearWorkTransitionTimers();

    if (workMode) {
      setWorkTransitioning(false);
      setWorkMode(false);
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setWorkMode(true);
      return;
    }

    setWorkTransitioning(true);
    workSwitchTimerRef.current = window.setTimeout(() => {
      setWorkMode(true);
    }, 1620);
    workDoneTimerRef.current = window.setTimeout(() => {
      setWorkTransitioning(false);
      workSwitchTimerRef.current = null;
      workDoneTimerRef.current = null;
    }, 2200);
  }, [clearWorkTransitionTimers, workMode]);

  const handleCloseWorkMode = useCallback(() => {
    clearWorkTransitionTimers();
    setWorkTransitioning(false);
    setWorkMode(false);
  }, [clearWorkTransitionTimers]);

  const handleDeleteWorkMission = useCallback((id: string) => {
    setWorkMissions((prev) => prev.filter((m) => m.id !== id));
    setActiveWorkMissionId((prevId) => (prevId === id ? null : prevId));
  }, []);

  const handleSaveWorkFiles = useCallback((incomingFiles: WorkFile[]) => {
    setWorkFiles((prev) => {
      const next = [...prev];
      for (const file of incomingFiles) {
        const existingIdx = next.findIndex((item) => item.path === file.path);
        if (existingIdx >= 0) {
          next[existingIdx] = { ...file, id: next[existingIdx].id };
        } else {
          next.unshift(file);
        }
      }
      return next.slice(0, 120);
    });
  }, []);

  const handleDeleteWorkFile = useCallback((id: string) => {
    setWorkFiles((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const handleSaveWorkAgent = useCallback(
    (draft: {
      name: string;
      objective: string;
      scheduleLabel: string;
      dailyTime?: string;
      intervalMinutes: number;
      accessDetails: string;
      taskPrompt: string;
      status: 'active' | 'paused';
    }) => {
      const now = Date.now();
      const nextRunAt =
        draft.status === 'active'
          ? computeNextRunAt(draft.intervalMinutes, draft.dailyTime, now)
          : undefined;

      setWorkAgents((prev) => {
        const existingIdx = prev.findIndex(
          (a) => a.name.toLowerCase() === draft.name.toLowerCase() && a.status !== 'stopped',
        );
        if (existingIdx >= 0) {
          const updated = [...prev];
          updated[existingIdx] = {
            ...updated[existingIdx],
            ...draft,
            nextRunAt,
          };
          return updated;
        }
        const created: WorkAgent = {
          id: createId(),
          ...draft,
          runCount: 0,
          nextRunAt,
          createdAt: now,
        };
        return [created, ...prev];
      });
    },
    [],
  );

  const handleUpdateWorkAgentStatus = useCallback(
    (id: string, status: WorkAgent['status']) => {
      const now = Date.now();
      setWorkAgents((prev) =>
        prev.map((a) => {
          if (a.id !== id) return a;
          return {
            ...a,
            status,
            nextRunAt:
              status === 'active'
                ? computeNextRunAt(a.intervalMinutes, a.dailyTime, now)
                : undefined,
          };
        }),
      );
    },
    [],
  );

  const handleDeleteWorkAgent = useCallback((id: string) => {
    setWorkAgents((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const handleRequestNotificationPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermission('unsupported');
      return;
    }
    try {
      const result = await window.Notification.requestPermission();
      setNotificationPermission(result);
      if (result === 'granted') {
        try {
          new window.Notification('Horizon Work', {
            body: 'Accès aux notifications activé. Vos agents peuvent désormais vous alerter en direct.',
          });
        } catch {
          // Ignore notification constructor failure in restricted contexts
        }
      }
    } catch {
      setNotificationPermission(window.Notification.permission || 'denied');
    }
  }, []);

  const handlePushWorkNotification = useCallback(
    (item: {
      id?: string;
      source: string;
      title: string;
      body: string;
      direction?: 'incoming' | 'outgoing';
      createdAt?: number;
    }) => {
      const notif: WorkNotification = {
        id: item.id || createId(),
        source: item.source || 'Horizon Work',
        title: item.title || 'Notification',
        body: item.body,
        direction: item.direction || 'outgoing',
        read: false,
        createdAt: item.createdAt || Date.now(),
      };

      setWorkNotifications((prev) => {
        if (prev.some((existing) => existing.id === notif.id)) return prev;
        return [notif, ...prev].slice(0, 100);
      });

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted'
      ) {
        try {
          new window.Notification(notif.title, {
            body: `${notif.source} — ${notif.body}`,
          });
        } catch {
          // Ignore browser restriction
        }
      }
    },
    [],
  );

  const handleMarkAllNotificationsRead = useCallback(() => {
    setWorkNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const handleDeleteWorkNotification = useCallback((id: string) => {
    setWorkNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const executeWorkAgentById = useCallback(
    async (agentId: string) => {
      const token = authTokenRef.current;
      if (!token) return;
      const agent = workAgentsRef.current.find((a) => a.id === agentId);
      if (!agent) return;
      setRunningAgentIds((prev) => (prev.includes(agentId) ? prev : [...prev, agentId]));

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            workMode: true,
            workPolicy: 'auto_execute',
            missionGoal: agent.objective,
            memory: workMemoryRef.current,
            workNotifications: workNotificationsRef.current.slice(0, 20),
            notificationPermission,
            workFolderFiles: workFilesRef.current.slice(0, 20).map((f) => ({
              path: f.path,
              category: f.category,
            })),
            messages: [
              {
                role: 'user',
                content: `Exécution planifiée de l'agent "${agent.name}" (${agent.scheduleLabel}). Accès configurés : ${agent.accessDetails}.\nTâche exacte à produire maintenant : ${agent.taskPrompt}\nEnregistre le résultat directement dans le Dossier Work via saveWorkDocument.`,
              },
            ],
          }),
        });
        if (res.status === 401) {
          handleUnauthorized();
          return;
        }
        if (!res.ok || !res.body) return;

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let accumulated = '';
        const collectedFiles: WorkFile[] = [];

        const processLine = (rawLine: string) => {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) return;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) return;
          const payload = JSON.parse(jsonStr) as {
            type: string;
            text?: string;
            file?: { path: string; category: WorkFile['category']; content: string };
            notification?: { source: string; title: string; body: string };
          };
          if (payload.type === 'delta' && payload.text) {
            accumulated += payload.text;
          } else if (payload.type === 'work_file' && payload.file?.content) {
            collectedFiles.push({
              id: createId(),
              path: payload.file.path,
              category: payload.file.category,
              content: payload.file.content,
              missionId: `agent_${agent.id}`,
              updatedAt: Date.now(),
            });
          } else if (payload.type === 'work_notification' && payload.notification?.body) {
            handlePushWorkNotification({
              ...payload.notification,
              direction: 'outgoing',
            });
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';
          for (const line of lines) processLine(line);
        }

        if (collectedFiles.length === 0 && accumulated.trim()) {
          const slug = agent.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 32) || 'agent';
          const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
          collectedFiles.push({
            id: createId(),
            path: `agents/${slug}_${stamp}.txt`,
            category: 'email',
            content: accumulated.trim(),
            missionId: `agent_${agent.id}`,
            updatedAt: Date.now(),
          });
        }

        if (collectedFiles.length > 0) {
          handleSaveWorkFiles(collectedFiles);
        }

        handlePushWorkNotification({
          source: agent.name,
          title: `Agent exécuté : ${agent.name}`,
          body: collectedFiles.length > 0
            ? `Livrable enregistré dans le Dossier Work (${collectedFiles[0].path}).`
            : 'Exécution terminée avec succès.',
          direction: 'outgoing',
        });

        const finishedAt = Date.now();
        setWorkAgents((prev) =>
          prev.map((a) =>
            a.id === agentId
              ? {
                  ...a,
                  runCount: a.runCount + 1,
                  lastRunAt: finishedAt,
                  nextRunAt:
                    a.status === 'active'
                      ? computeNextRunAt(a.intervalMinutes, a.dailyTime, finishedAt)
                      : undefined,
                }
              : a,
          ),
        );
      } catch {
        // Keep agent intact on transient error
      } finally {
        setRunningAgentIds((prev) => prev.filter((id) => id !== agentId));
      }
    },
    [handlePushWorkNotification, handleSaveWorkFiles, handleUnauthorized, notificationPermission],
  );

  // Poll incoming webhook notifications & run due scheduled Work agents
  useEffect(() => {
    if (!authToken) return;

    const syncExternalNotifications = async () => {
      const token = authTokenRef.current;
      if (!token) return;
      try {
        const res = await fetch(`/api/work/notifications?since=${lastWebhookPollRef.current}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          handleUnauthorized();
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          notifications?: WorkNotification[];
          serverTime?: number;
        };
        if (data.serverTime) {
          lastWebhookPollRef.current = data.serverTime;
        }
        if (Array.isArray(data.notifications) && data.notifications.length > 0) {
          for (const item of data.notifications) {
            handlePushWorkNotification({ ...item, direction: 'incoming' });
          }
        }
      } catch {
        // Ignore transient network poll errors
      }
    };

    const tick = () => {
      void syncExternalNotifications();
      const now = Date.now();
      for (const agent of workAgentsRef.current) {
        if (agent.status === 'active' && agent.nextRunAt && agent.nextRunAt <= now) {
          void executeWorkAgentById(agent.id);
        }
      }
    };

    void syncExternalNotifications();
    const timer = window.setInterval(tick, 20_000);
    return () => window.clearInterval(timer);
  }, [authToken, executeWorkAgentById, handlePushWorkNotification, handleUnauthorized]);

  const handleNewChat = useCallback(() => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
    setActiveId(null);
    setComposerResetSignal((n) => n + 1);
    setAttachments([]);
  }, []);

  const handleSelectConversation = useCallback((id: string) => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
    setActiveId(id);
  }, []);

  const handleRenameConversation = useCallback((id: string, title: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title, updatedAt: Date.now() } : c)),
    );
  }, []);

  const handleDeleteConversation = useCallback((id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    setActiveId((prevActive) => (prevActive === id ? null : prevActive));
  }, []);

  const handleAddAttachments = useCallback(async (files: FileList) => {
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;
    const converted = await Promise.all(imageFiles.slice(0, 4).map(fileToBase64));
    setAttachments((prev) => [...prev, ...converted].slice(0, 4));
  }, []);

  const handleRemoveAttachment = useCallback((id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const generateVoiceForMessage = useCallback(
    async (convId: string, messageId: string, text: string, memSnapshot: HorizonMemory) => {
      const token = authTokenRef.current;
      if (!text.trim() || !token) return;
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== convId) return c;
          return {
            ...c,
            messages: c.messages.map((m) =>
              m.id === messageId ? { ...m, audioLoading: true, audioError: undefined } : m,
            ),
          };
        }),
      );

      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            text,
            preferredVoice: memSnapshot.preferredVoice,
            currentRole: memSnapshot.currentRole,
          }),
        });
        if (res.status === 401) {
          handleUnauthorized();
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
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== convId) return c;
            return {
              ...c,
              messages: c.messages.map((m) =>
                m.id === messageId
                  ? {
                      ...m,
                      audioDataUrl,
                      audioLoading: false,
                      audioError: undefined,
                      autoPlayAudio: true,
                    }
                  : m,
              ),
            };
          }),
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Erreur audio';
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== convId) return c;
            return {
              ...c,
              messages: c.messages.map((m) =>
                m.id === messageId
                  ? { ...m, audioLoading: false, audioError: message, autoPlayAudio: true }
                  : m,
              ),
            };
          }),
        );
      }
    },
    [handleUnauthorized],
  );

  const updateCrossChatMemory = useCallback(
    async (
      userMsg: string,
      assistantMsg: string,
      currentMem: HorizonMemory,
      mode: 'chat' | 'work' = 'chat',
    ) => {
      const token = authTokenRef.current;
      if (!token) return;
      try {
        const res = await fetch('/api/memory', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            userMessage: userMsg,
            assistantMessage: assistantMsg,
            currentMemory: currentMem,
            mode,
          }),
        });
        if (res.status === 401) {
          handleUnauthorized();
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as { memory?: Partial<HorizonMemory> };
        if (data?.memory) {
          const setter = mode === 'work' ? setWorkMemory : setMemory;
          setter((prev) => ({
            ...prev,
            ...data.memory,
            facts: Array.isArray(data.memory?.facts) ? data.memory.facts : prev.facts,
            projects: Array.isArray(data.memory?.projects) ? data.memory.projects : prev.projects,
            updatedAt: Date.now(),
          }));
        }
      } catch {
        // Silent background memory failure
      }
    },
    [handleUnauthorized],
  );

  const streamAssistantReply = async (
    convId: string,
    historyForApi: ChatMessage[],
    assistantMsgId: string,
  ) => {
    const token = authTokenRef.current;
    if (!token) {
      handleUnauthorized();
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsStreaming(true);

    const memorySnapshot = memory;
    const latestUserPrompt =
      [...historyForApi].reverse().find((m) => m.role === 'user')?.content || '';

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          memory: memorySnapshot,
          workMode,
          messages: historyForApi
            .filter((m) => !m.isError && (m.content.trim().length > 0 || (m.images && m.images.length > 0)))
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
        handleUnauthorized();
        return;
      }

      if (!response.ok || !response.body) {
        let errMessage = 'Impossible de contacter le serveur.';
        try {
          const errJson = await response.json();
          if (errJson?.error) errMessage = errJson.error;
        } catch {
          // Ignore JSON parse error
        }
        throw new Error(errMessage);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulatedText = '';
      let collectedSources: SourceLink[] = [];

      const processLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) return;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) return;

        const payload = JSON.parse(jsonStr) as {
          type: 'delta' | 'done' | 'error';
          text?: string;
          sources?: SourceLink[];
          message?: string;
        };

        if (payload.type === 'delta' && payload.text) {
          accumulatedText += payload.text;
          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== convId) return c;
              return {
                ...c,
                updatedAt: Date.now(),
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: accumulatedText } : m,
                ),
              };
            }),
          );
        } else if (payload.type === 'done') {
          if (Array.isArray(payload.sources)) {
            collectedSources = payload.sources;
          }
          const finalText = accumulatedText || 'Aucune réponse générée.';
          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== convId) return c;
              return {
                ...c,
                updatedAt: Date.now(),
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content: finalText,
                        sources: collectedSources,
                      }
                    : m,
                ),
              };
            }),
          );

          if (accumulatedText.trim().length > 0) {
            void updateCrossChatMemory(latestUserPrompt, accumulatedText, memorySnapshot);

            const lowerPrompt = latestUserPrompt.toLowerCase();
            const userRequestedAudio =
              lowerPrompt.includes('vocal') ||
              lowerPrompt.includes('audio') ||
              lowerPrompt.includes('voix') ||
              lowerPrompt.includes('lis-moi') ||
              lowerPrompt.includes('parle-moi');
            if (accumulatedText.length >= 380 || userRequestedAudio) {
              void generateVoiceForMessage(convId, assistantMsgId, accumulatedText, memorySnapshot);
            }
          }
        } else if (payload.type === 'error') {
          throw new Error(payload.message || 'Erreur lors de la génération.');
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
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Une erreur inattendue est survenue. Veuillez réessayer.';
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== convId) return c;
          return {
            ...c,
            messages: c.messages.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    content: m.content ? `${m.content}\n\n${message}` : message,
                    isError: true,
                  }
                : m,
            ),
          };
        }),
      );
    } finally {
      abortControllerRef.current = null;
      setIsStreaming(false);
    }
  };

  const sendMessage = async (submittedText: string) => {
    const textToSend = submittedText.trim();
    const currentAttachments = attachments;

    if ((!textToSend && currentAttachments.length === 0) || isStreaming) {
      return;
    }

    const now = Date.now();
    const userMessage: ChatMessage = {
      id: createId(),
      role: 'user',
      content: textToSend,
      images: currentAttachments.map((a) => ({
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

    let targetConvId = activeId;
    let historyForApi: ChatMessage[] = [];

    if (!targetConvId || !conversations.some((c) => c.id === targetConvId)) {
      const newConvId = createId();
      const newConv: Conversation = {
        id: newConvId,
        title: buildTitleFromText(textToSend || 'Image envoyée'),
        messages: [userMessage, assistantPlaceholder],
        mode: 'standard',
        createdAt: now,
        updatedAt: now,
      };
      targetConvId = newConvId;
      historyForApi = [userMessage];
      setConversations((prev) => [newConv, ...prev]);
      setActiveId(newConvId);
    } else {
      const existing = conversations.find((c) => c.id === targetConvId)!;
      historyForApi = [...existing.messages, userMessage];
      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetConvId
            ? {
                ...c,
                updatedAt: now,
                messages: [...c.messages, userMessage, assistantPlaceholder],
              }
            : c,
        ),
      );
    }

    setAttachments([]);
    await streamAssistantReply(targetConvId, historyForApi, assistantMsgId);
  };

  const sendMessageRef = useRef(sendMessage);
  sendMessageRef.current = sendMessage;

  const handleComposerSend = useCallback((text: string) => {
    void sendMessageRef.current(text);
  }, []);

  const handleStop = useCallback(() => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
  }, []);

  const handleRegenerate = async (assistantMessageId: string) => {
    if (!activeConversation || isStreaming) return;
    const msgIndex = activeConversation.messages.findIndex((m) => m.id === assistantMessageId);
    if (msgIndex <= 0) return;

    const historyUpToUser = activeConversation.messages.slice(0, msgIndex);
    const newAssistantId = createId();
    const placeholder: ChatMessage = {
      id: newAssistantId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
    };

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              updatedAt: Date.now(),
              messages: [...historyUpToUser, placeholder],
            }
          : c,
      ),
    );

    await streamAssistantReply(
      activeConversation.id,
      historyUpToUser,
      newAssistantId,
    );
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedMessageId(msg.id);
      setTimeout(() => setCopiedMessageId(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleFeedback = (messageId: string, vote: 'up' | 'down') => {
    if (!activeConversation) return;
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== activeConversation.id) return c;
        return {
          ...c,
          messages: c.messages.map((m) =>
            m.id === messageId
              ? { ...m, feedback: m.feedback === vote ? null : vote }
              : m,
          ),
        };
      }),
    );
  };

  const hasMessages = Boolean(activeConversation && activeConversation.messages.length > 0);

  const handleWorkMemorySync = useCallback(
    (userMsg: string, assistantMsg: string) => {
      void updateCrossChatMemory(userMsg, assistantMsg, workMemory, 'work');
    },
    [updateCrossChatMemory, workMemory],
  );

  if (authChecking) {
    return (
      <div className="min-h-[100dvh] w-full flex items-center justify-center bg-white dark:bg-[#191919] text-[#0D0D0D] dark:text-[#ECECEC]">
        <Loader2 className="w-6 h-6 animate-spin text-[#676767] dark:text-[#9B9B9B]" />
      </div>
    );
  }

  if (!authToken || !authUser) {
    return (
      <AuthScreen
        theme={theme}
        needsSetup={needsSetup}
        adminConfiguredViaEnv={adminConfiguredViaEnv}
        onToggleTheme={handleToggleTheme}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <>
      {workMode ? (
        <WorkWorkspace
          theme={theme}
          authToken={authToken}
          authUser={authUser}
          memory={workMemory}
          missions={workMissions}
          activeMissionId={activeWorkMissionId}
          workFiles={workFiles}
          workAgents={workAgents}
          runningAgentIds={runningAgentIds}
          workNotifications={workNotifications}
          notificationPermission={notificationPermission}
          onCloseWorkMode={handleCloseWorkMode}
          onLogout={handleLogout}
          onUnauthorized={handleUnauthorized}
          onToggleTheme={handleToggleTheme}
          onSelectMission={setActiveWorkMissionId}
          onCreateOrUpdateMission={setWorkMissions}
          onDeleteMission={handleDeleteWorkMission}
          onSaveWorkFiles={handleSaveWorkFiles}
          onDeleteWorkFile={handleDeleteWorkFile}
          onSaveWorkAgent={handleSaveWorkAgent}
          onUpdateWorkAgentStatus={handleUpdateWorkAgentStatus}
          onDeleteWorkAgent={handleDeleteWorkAgent}
          onRunWorkAgentNow={executeWorkAgentById}
          onRequestNotificationPermission={handleRequestNotificationPermission}
          onPushWorkNotification={handlePushWorkNotification}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onDeleteWorkNotification={handleDeleteWorkNotification}
          onUpdateMemory={handleWorkMemorySync}
        />
      ) : (
        <div className="flex h-[100dvh] w-full overflow-hidden bg-white dark:bg-[#212121] text-[#0D0D0D] dark:text-[#ECECEC]">
          <Sidebar
        conversations={conversations}
        activeId={activeId}
        isOpen={sidebarOpen}
        theme={theme}
        authUser={authUser}
        onLogout={handleLogout}
        onToggleSidebar={handleToggleSidebar}
        onNewChat={handleNewChat}
        onSelectConversation={handleSelectConversation}
        onRenameConversation={handleRenameConversation}
        onDeleteConversation={handleDeleteConversation}
        onToggleTheme={handleToggleTheme}
      />

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 h-full relative">
        {/* Top Header Bar */}
        <header className="h-14 px-3.5 flex items-center justify-between shrink-0 z-20">
          <div className="flex items-center gap-1">
            {!sidebarOpen && (
              <>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  title="Ouvrir la barre latérale"
                  className="w-10 h-10 rounded-lg flex items-center justify-center text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-[#F4F4F4] dark:hover:bg-[#2F2F2F] hover:text-[#0D0D0D] dark:hover:text-white transition-colors cursor-pointer"
                >
                  <PanelLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={handleNewChat}
                  title="Nouveau chat"
                  className="w-10 h-10 rounded-lg flex items-center justify-center text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-[#F4F4F4] dark:hover:bg-[#2F2F2F] hover:text-[#0D0D0D] dark:hover:text-white transition-colors cursor-pointer"
                >
                  <SquarePen className="w-[18px] h-[18px]" />
                </button>
              </>
            )}

            {/* Brand Title */}
            <div
              aria-label="Horizon IA\"
              className="px-2.5 py-1.5 text-[17px] font-semibold text-[#0D0D0D] dark:text-[#ECECEC] whitespace-nowrap shrink-0 inline-flex items-baseline"
            >
              <span>Horizon IA</span>
              <svg
                viewBox="0 0 10 14"
                aria-hidden="true"
                className="inline-block h-[0.72em] w-[0.52em] align-baseline ml-[0.5px]"
              >
                <polygon points="0.6,0 2.75,0 9.4,14 7.25,14" fill="currentColor" />
              </svg>
            </div>
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleTheme}
              title={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-[#F4F4F4] dark:hover:bg-[#2F2F2F] hover:text-[#0D0D0D] dark:hover:text-white transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="Se déconnecter"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
            >
              <LogOut className="w-[18px] h-[18px]" />
            </button>
            {hasMessages && (
              <button
                type="button"
                onClick={handleNewChat}
                className="h-9 px-3.5 rounded-full border border-black/10 dark:border-white/15 text-sm font-medium text-[#0D0D0D] dark:text-[#ECECEC] hover:bg-[#F4F4F4] dark:hover:bg-[#2F2F2F] transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              >
                <SquarePen className="w-4 h-4" />
                <span>Nouveau chat</span>
              </button>
            )}
          </div>
        </header>

        {/* Empty Chat State (Centered ChatGPT Home) */}
        {!hasMessages ? (
          <div className="flex-1 flex flex-col items-center justify-center px-4 pb-16 overflow-y-auto">
            <div className="w-full max-w-[768px] flex flex-col items-center">
              <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-tight text-[#0D0D0D] dark:text-white mb-7 text-center text-balance">
                Comment puis-je vous aider ?
              </h1>

              <Composer
                onSend={handleComposerSend}
                onStop={handleStop}
                isStreaming={isStreaming}
                attachments={attachments}
                onAddAttachments={handleAddAttachments}
                onRemoveAttachment={handleRemoveAttachment}
                workMode={workMode}
                onToggleWorkMode={handleToggleWorkMode}
                resetSignal={composerResetSignal}
                autoFocus
              />
            </div>
          </div>
        ) : (
          /* Active Conversation Viewport */
          <>
            <div className="flex-1 overflow-y-auto">
              <div className="max-w-[768px] mx-auto px-4 pt-4 pb-10 space-y-7">
                {activeConversation?.messages.map((msg, index) => {
                  const isLastMessage =
                    index === activeConversation.messages.length - 1;
                  const isCurrentlyStreamingThis = isStreaming && isLastMessage;

                  if (msg.role === 'user') {
                    return (
                      <div key={msg.id} className="flex flex-col items-end gap-2">
                        {msg.images && msg.images.length > 0 && (
                          <div className="flex flex-wrap justify-end gap-2 max-w-[75%]">
                            {msg.images.map((img, i) => (
                              <img
                                key={`${msg.id}_img_${i}`}
                                src={img.previewUrl}
                                alt="Image envoyée"
                                referrerPolicy="no-referrer"
                                className="max-h-56 rounded-2xl border border-black/10 dark:border-white/10 object-cover"
                              />
                            ))}
                          </div>
                        )}
                        {msg.content && (
                          <div className="bg-[#F4F4F4] dark:bg-[#2F2F2F] text-[#0D0D0D] dark:text-[#ECECEC] rounded-3xl px-5 py-3 max-w-[78%] text-[15.5px] leading-[1.6] whitespace-pre-wrap break-words">
                            {msg.content}
                          </div>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className="flex items-start gap-4 group">
                      <div className="w-8 h-8 rounded-full border border-black/10 dark:border-white/15 bg-white dark:bg-[#212121] flex items-center justify-center shrink-0 mt-0.5 text-[#0D0D0D] dark:text-white">
                        <ChatLogo className="w-[18px] h-[18px]" />
                      </div>

                      <div className="flex-1 min-w-0">
                        {msg.content === '' && isCurrentlyStreamingThis ? (
                          <div className="py-1.5 text-sm text-[#676767] dark:text-[#9B9B9B]">
                            Rédaction en cours…
                          </div>
                        ) : msg.isError ? (
                          <div className="rounded-2xl border border-red-200 dark:border-red-500/30 bg-red-50/70 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
                            <span>{msg.content}</span>
                            <button
                              type="button"
                              onClick={() => handleRegenerate(msg.id)}
                              className="px-3 py-1.5 rounded-full bg-white dark:bg-[#2F2F2F] border border-red-200 dark:border-red-500/30 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Réessayer</span>
                            </button>
                          </div>
                        ) : (
                          <>
                            {(msg.audioLoading || msg.audioDataUrl || msg.audioError) &&
                              !isCurrentlyStreamingThis && (
                                <VoiceMessagePlayer
                                  audioDataUrl={msg.audioDataUrl}
                                  isLoading={msg.audioLoading}
                                  error={msg.audioError}
                                  fallbackText={msg.content}
                                  autoPlay={msg.autoPlayAudio}
                                  onRetry={() =>
                                    activeConversation &&
                                    generateVoiceForMessage(
                                      activeConversation.id,
                                      msg.id,
                                      msg.content,
                                      memory,
                                    )
                                  }
                                />
                              )}
                            <MarkdownRenderer content={msg.content} />
                          </>
                        )}

                        {/* Grounding Sources */}
                        {msg.sources && msg.sources.length > 0 && !isCurrentlyStreamingThis && (
                          <div className="mt-3 pt-2.5 border-t border-black/[0.06] dark:border-white/[0.06]">
                            <div className="text-xs font-medium text-[#676767] dark:text-[#9B9B9B] mb-1.5">
                              Sources
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {msg.sources.slice(0, 5).map((source) => (
                                <a
                                  key={source.uri}
                                  href={source.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F4F4F4] dark:bg-[#2F2F2F] text-xs text-[#424242] dark:text-[#D4D4D4] hover:text-[#0D0D0D] dark:hover:text-white transition-colors max-w-[240px]"
                                >
                                  <span className="truncate">{source.title}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </a>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Assistant Message Action Bar */}
                        {!isCurrentlyStreamingThis && msg.content && !msg.isError && (
                          <div className="flex items-center gap-1 mt-2 text-[#676767] dark:text-[#9B9B9B]">
                            <button
                              type="button"
                              onClick={() => handleCopyMessage(msg)}
                              title="Copier"
                              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#F4F4F4] dark:hover:bg-[#2F2F2F] hover:text-[#0D0D0D] dark:hover:text-white transition-colors cursor-pointer"
                            >
                              {copiedMessageId === msg.id ? (
                                <Check className="w-4 h-4" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                activeConversation &&
                                generateVoiceForMessage(
                                  activeConversation.id,
                                  msg.id,
                                  msg.content,
                                  memory,
                                )
                              }
                              title="Écouter en vocal"
                              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#F4F4F4] dark:hover:bg-[#2F2F2F] hover:text-[#0D0D0D] dark:hover:text-white transition-colors cursor-pointer"
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleFeedback(msg.id, 'up')}
                              title="Bonne réponse"
                              className={`w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#F4F4F4] dark:hover:bg-[#2F2F2F] transition-colors cursor-pointer ${
                                msg.feedback === 'up'
                                  ? 'text-[#0D0D0D] dark:text-white'
                                  : 'hover:text-[#0D0D0D] dark:hover:text-white'
                              }`}
                            >
                              <ThumbsUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleFeedback(msg.id, 'down')}
                              title="Mauvaise réponse"
                              className={`w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#F4F4F4] dark:hover:bg-[#2F2F2F] transition-colors cursor-pointer ${
                                msg.feedback === 'down'
                                  ? 'text-[#0D0D0D] dark:text-white'
                                  : 'hover:text-[#0D0D0D] dark:hover:text-white'
                              }`}
                            >
                              <ThumbsDown className="w-4 h-4" />
                            </button>
                            {isLastMessage && (
                              <button
                                type="button"
                                onClick={() => handleRegenerate(msg.id)}
                                title="Régénérer"
                                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#F4F4F4] dark:hover:bg-[#2F2F2F] hover:text-[#0D0D0D] dark:hover:text-white transition-colors cursor-pointer"
                              >
                                <RotateCcw className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
            </div>

            {/* Bottom Anchored Composer */}
            <div className="w-full max-w-[768px] mx-auto px-4 pb-3 pt-1 shrink-0">
              <Composer
                onSend={handleComposerSend}
                onStop={handleStop}
                isStreaming={isStreaming}
                attachments={attachments}
                onAddAttachments={handleAddAttachments}
                onRemoveAttachment={handleRemoveAttachment}
                workMode={workMode}
                onToggleWorkMode={handleToggleWorkMode}
                resetSignal={composerResetSignal}
              />
              <p className="text-[12px] text-[#676767] dark:text-[#9B9B9B] text-center mt-2">
                <span className="inline-flex items-baseline">
                  <span>Horizon IA</span>
                  <svg
                    viewBox="0 0 10 14"
                    aria-hidden="true"
                    className="inline-block h-[0.72em] w-[0.52em] align-baseline ml-[0.5px]"
                  >
                    <polygon points="0.6,0 2.6,0 9.4,14 7.4,14" fill="currentColor" />
                  </svg>
                </span>{' '}
                peut faire des erreurs. Pensez à vérifier les informations importantes.
              </p>
            </div>
          </>
        )}
      </main>
    </div>
      )}
      {workTransitioning && <WorkLaunchAnimation />}
    </>
  );
}
