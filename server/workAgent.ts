import {
  type Content,
  type FunctionDeclaration,
  type GoogleGenAI,
  ThinkingLevel,
  Type,
} from '@google/genai';
import {
  installWorkApp,
  listInstalledWorkApps,
  listWorkConnectors,
  MAX_WORK_APPS,
  readPublicCalendarIcs,
  triggerWorkConnectorWebhook,
  uninstallWorkApp,
  WORK_APP_CATALOG,
} from './workEnvironment.ts';

export interface WorkAgentDraft {
  name: string;
  objective: string;
  scheduleLabel: string;
  dailyTime?: string;
  intervalMinutes: number;
  accessDetails: string;
  taskPrompt: string;
  status: 'active' | 'paused';
}

export interface WorkNotificationItem {
  id?: string;
  source: string;
  title: string;
  body: string;
  direction: 'incoming' | 'outgoing';
  read?: boolean;
  createdAt?: number;
}

export interface WorkAgentEvents {
  onStep: (label: string) => void;
  onWorkFile: (file: { path: string; category: 'email' | 'vente' | 'analyse' | 'note'; content: string }) => void;
  onWorkAgent?: (agent: WorkAgentDraft) => void;
  onWorkNotification?: (notification: { source: string; title: string; body: string }) => void;
  onWorkEnvironmentChanged?: () => void;
  onDelta: (text: string) => void;
  onSources: (sources: Array<{ title: string; uri: string }>) => void;
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  if (/^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) {
    return true;
  }
  return false;
}

function normalizeCategory(raw: string): 'email' | 'vente' | 'analyse' | 'note' {
  const lower = (raw || '').trim().toLowerCase();
  if (lower.includes('mail')) return 'email';
  if (lower.includes('vent') || lower.includes('client') || lower.includes('clos')) return 'vente';
  if (lower.includes('analys') || lower.includes('plan') || lower.includes('strat') || lower.includes('video') || lower.includes('vidéo')) {
    return 'analyse';
  }
  return 'note';
}

async function fetchPublicWebPage(rawUrl: string): Promise<{
  ok: boolean;
  url: string;
  title?: string;
  excerpt?: string;
  error?: string;
}> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, url: rawUrl, error: 'URL invalide.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, url: rawUrl, error: 'Protocole non autorisé.' };
  }

  if (isPrivateOrBlockedHost(parsed.hostname)) {
    return { ok: false, url: rawUrl, error: 'Hôte privé bloqué.' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    const resp = await fetch(parsed.toString(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
        'Accept-Language': 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    });

    if (!resp.ok) {
      return { ok: false, url: parsed.toString(), error: `HTTP ${resp.status}` };
    }

    const html = await resp.text();
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : parsed.hostname;
    const metaDescMatch =
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
    const metaDesc = metaDescMatch ? metaDescMatch[1].replace(/\s+/g, ' ').trim() : '';

    const cleanedText = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 4000);

    const excerpt = metaDesc ? `${metaDesc}\n\n${cleanedText}`.slice(0, 4500) : cleanedText;

    return {
      ok: true,
      url: resp.url || parsed.toString(),
      title,
      excerpt,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      url: parsed.toString(),
      error: err instanceof Error ? err.message : 'Erreur réseau',
    };
  } finally {
    clearTimeout(timer);
  }
}

const visitWebPageDeclaration: FunctionDeclaration = {
  name: 'visitWebPage',
  description:
    'Visite et lit le contenu texte réel d’une page web publique (site d’outil IA gratuit, page tarifs/free tier, documentation, article) pour vérifier ses limites, conditions gratuites et fonctionnalités exactes.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      url: {
        type: Type.STRING,
        description: 'URL complète commençant par https:// ou http://',
      },
      purpose: {
        type: Type.STRING,
        description: 'Ce que tu cherches à vérifier sur cette page (ex: crédits gratuits, filigrane, inscription).',
      },
    },
    required: ['url'],
  },
};

const saveWorkDocumentDeclaration: FunctionDeclaration = {
  name: 'saveWorkDocument',
  description:
    'Enregistre immédiatement un fichier structuré (e-mail, script vidéo, prompts, fiche psychologique client, plan d’action, liste de sites vérifiés) dans le Dossier Work persistant de l’utilisateur.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      path: {
        type: Type.STRING,
        description: 'Chemin du fichier dans le dossier (ex: video/script_et_prompts.txt, emails/relance_01.txt, vente/fiche_client.txt).',
      },
      category: {
        type: Type.STRING,
        description: 'Catégorie parmi : email, vente, analyse, note',
      },
      content: {
        type: Type.STRING,
        description: 'Contenu complet et directement exploitable du fichier.',
      },
    },
    required: ['path', 'category', 'content'],
  },
};

const createAutomationAgentDeclaration: FunctionDeclaration = {
  name: 'createAutomationAgent',
  description:
    'Crée et déploie immédiatement un agent automatisé persistant dans Horizon Work capable d’exécuter une tâche récurrente ou continue (ex: chaque matin, chaque semaine, non-stop jusqu’à arrêt manuel).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      name: {
        type: Type.STRING,
        description: 'Nom court et clair de l’agent (ex: Agent E-mail Matinal).',
      },
      objective: {
        type: Type.STRING,
        description: 'Objectif précis de l’agent.',
      },
      scheduleLabel: {
        type: Type.STRING,
        description: 'Fréquence lisible (ex: Chaque jour à 08:00, Toutes les heures).',
      },
      dailyTime: {
        type: Type.STRING,
        description: 'Heure quotidienne optionnelle au format HH:MM (ex: 08:00).',
      },
      intervalMinutes: {
        type: Type.NUMBER,
        description: 'Intervalle en minutes entre deux exécutions (ex: 1440 pour chaque jour, 60 pour chaque heure).',
      },
      accessDetails: {
        type: Type.STRING,
        description: 'Résumé des accès ou comptes fournis (ex: Boîte Gmail pro configurée, ou En attente d’accès e-mail).',
      },
      taskPrompt: {
        type: Type.STRING,
        description: 'Instructions exactes que l’agent exécutera automatiquement à chaque déclenchement.',
      },
      status: {
        type: Type.STRING,
        description: '"active" si l’agent est prêt à tourner non-stop, ou "paused" s’il attend un dernier accès.',
      },
    },
    required: ['name', 'objective', 'scheduleLabel', 'intervalMinutes', 'accessDetails', 'taskPrompt', 'status'],
  },
};

const readNotificationsDeclaration: FunctionDeclaration = {
  name: 'readNotifications',
  description:
    'Lit la liste actuelle des notifications reçues et envoyées dans Horizon Work (y compris les notifications poussées par webhook externe).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      onlyUnread: {
        type: Type.BOOLEAN,
        description: 'Si true, retourne uniquement les notifications non lues.',
      },
    },
  },
};

const sendNotificationDeclaration: FunctionDeclaration = {
  name: 'sendNotification',
  description:
    'Envoie immédiatement une notification à l’utilisateur dans Horizon Work (et en notification navigateur/système si autorisée).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: 'Titre court de la notification.',
      },
      body: {
        type: Type.STRING,
        description: 'Message détaillé de la notification.',
      },
      source: {
        type: Type.STRING,
        description: 'Nom de l’expéditeur ou de l’agent (ex: Horizon Work, Agent E-mail).',
      },
    },
    required: ['title', 'body'],
  },
};

const listEnvironmentAppsDeclaration: FunctionDeclaration = {
  name: 'listEnvironmentApps',
  description:
    'Liste les applications actuellement téléchargées dans l’environnement Horizon Work (limite stricte de 2 applications maximum) et le catalogue disponible.',
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

const downloadEnvironmentAppDeclaration: FunctionDeclaration = {
  name: 'downloadEnvironmentApp',
  description:
    'Télécharge une application dans l’environnement Horizon Work depuis le catalogue ou une URL HTTPS publique. Limite stricte : 2 applications maximum au total.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      catalogId: {
        type: Type.STRING,
        description: 'ID d’une application du catalogue (ex: invoice-doc-studio, csv-table-analyzer, rss-web-reader, webhook-inspector).',
      },
      url: {
        type: Type.STRING,
        description: 'URL HTTPS publique d’une application ou outil web à télécharger si ce n’est pas un ID catalogue.',
      },
      name: {
        type: Type.STRING,
        description: 'Nom court de l’application (optionnel si URL).',
      },
      description: {
        type: Type.STRING,
        description: 'Description courte (optionnelle si URL).',
      },
    },
  },
};

const removeEnvironmentAppDeclaration: FunctionDeclaration = {
  name: 'removeEnvironmentApp',
  description:
    'Désinstalle une application de l’environnement Horizon Work pour libérer l’un des 2 emplacements.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      appId: {
        type: Type.STRING,
        description: 'ID de l’application installée à supprimer.',
      },
    },
    required: ['appId'],
  },
};

const listConnectorsDeclaration: FunctionDeclaration = {
  name: 'listConnectors',
  description:
    'Liste tous les connecteurs configurés dans Horizon Work (E-mail, Gmail/Drive/Calendar/Docs/Sheets/Tasks via Webhook ou Agenda .ics).',
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

const triggerConnectorActionDeclaration: FunctionDeclaration = {
  name: 'triggerConnectorAction',
  description:
    'Déclenche un connecteur configuré (ex: envoyer un e-mail/donnée via Webhook HTTPS, ou lire les prochains événements d’un Google Calendar .ics connecté).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      connectorId: {
        type: Type.STRING,
        description: 'ID du connecteur configuré.',
      },
      mode: {
        type: Type.STRING,
        description: '"webhook" pour envoyer une action/e-mail via Webhook, ou "read_calendar" pour lire les événements d’un agenda .ics.',
      },
      action: {
        type: Type.STRING,
        description: 'Type d’action (ex: send_email, save_to_drive, create_task).',
      },
      recipient: {
        type: Type.STRING,
        description: 'Destinataire e-mail optionnel.',
      },
      subject: {
        type: Type.STRING,
        description: 'Objet optionnel.',
      },
      body: {
        type: Type.STRING,
        description: 'Contenu / corps du message ou de la donnée à envoyer.',
      },
    },
    required: ['connectorId'],
  },
};

const workModelCooldowns = new Map<string, number>();

function isWorkModelHealthy(modelName: string): boolean {
  const until = workModelCooldowns.get(modelName);
  if (!until) return true;
  if (Date.now() >= until) {
    workModelCooldowns.delete(modelName);
    return true;
  }
  return false;
}

function markWorkModelCooldown(modelName: string, err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err);
  const isQuota =
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.toLowerCase().includes('quota');
  workModelCooldowns.set(modelName, Date.now() + (isQuota ? 5 * 60_000 : 30_000));
}

export async function runWorkAgentLoop(params: {
  ai: GoogleGenAI;
  systemInstruction: string;
  initialContents: Content[];
  notifications?: WorkNotificationItem[];
  notificationPermission?: string;
  isAborted: () => boolean;
  events: WorkAgentEvents;
}): Promise<{ emittedAnyText: boolean }> {
  const {
    ai,
    systemInstruction,
    initialContents,
    notifications = [],
    notificationPermission = 'default',
    isAborted,
    events,
  } = params;
  const sourceMap = new Map<string, { title: string; uri: string }>();

  const candidateModels = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  const healthyModels = candidateModels.filter(isWorkModelHealthy);
  const modelsToTry = healthyModels.length > 0 ? healthyModels : ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'];

  let lastError: unknown = null;

  const executeAgentPass = async (modelName: string, enableGoogleSearch: boolean) => {
    const conversation: Content[] = [...initialContents];
    let emittedAnyText = false;
    const MAX_TURNS = 8;

    const declaredTools = [
      visitWebPageDeclaration,
      saveWorkDocumentDeclaration,
      createAutomationAgentDeclaration,
      readNotificationsDeclaration,
      sendNotificationDeclaration,
      listEnvironmentAppsDeclaration,
      downloadEnvironmentAppDeclaration,
      removeEnvironmentAppDeclaration,
      listConnectorsDeclaration,
      triggerConnectorActionDeclaration,
    ];

    const passTools = enableGoogleSearch
      ? [{ googleSearch: {} }, { functionDeclarations: declaredTools }]
      : [{ functionDeclarations: declaredTools }];

    const passConfig = enableGoogleSearch
      ? {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel: modelName === 'gemini-3.1-flash-lite' ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM,
          },
          tools: passTools,
          toolConfig: { includeServerSideToolInvocations: true },
        }
      : {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          tools: passTools,
        };

    events.onStep(
      enableGoogleSearch
        ? 'Analyse et recherche web en cours…'
        : 'Inspection des sites et rédaction des livrables…',
    );

    for (let turn = 0; turn < MAX_TURNS; turn++) {
      if (isAborted()) break;

      const isFinalSynthesisTurn = turn === MAX_TURNS - 1;
      const response = await ai.models.generateContent({
        model: modelName,
        contents: conversation,
        config: isFinalSynthesisTurn
          ? {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            }
          : passConfig,
      });

      const candidateContent = response.candidates?.[0]?.content;
      const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (Array.isArray(groundingChunks)) {
        for (const gc of groundingChunks) {
          const web = gc?.web;
          if (web?.uri) {
            sourceMap.set(web.uri, {
              uri: web.uri,
              title: web.title || web.uri,
            });
          }
        }
        events.onSources(Array.from(sourceMap.values()));
      }

      const functionCalls = isFinalSynthesisTurn ? undefined : response.functionCalls;

      if (functionCalls && functionCalls.length > 0 && candidateContent) {
        conversation.push(candidateContent);
        const responseParts: Array<{
          functionResponse: {
            id?: string;
            name: string;
            response: Record<string, unknown>;
          };
        }> = [];

        for (const call of functionCalls) {
          if (isAborted()) break;
          const callName = call.name || '';
          const args = (call.args || {}) as Record<string, unknown>;

          if (callName === 'visitWebPage') {
            const url = String(args.url || '');
            let hostLabel = url;
            try {
              hostLabel = new URL(url).hostname;
            } catch {
              // keep raw
            }
            events.onStep(`Inspection du site : ${hostLabel}…`);
            const pageData = await fetchPublicWebPage(url);
            if (pageData.ok) {
              sourceMap.set(pageData.url, {
                uri: pageData.url,
                title: pageData.title || hostLabel,
              });
              events.onSources(Array.from(sourceMap.values()));
            }
            responseParts.push({
              functionResponse: {
                id: call.id,
                name: 'visitWebPage',
                response: pageData as unknown as Record<string, unknown>,
              },
            });
          } else if (callName === 'saveWorkDocument') {
            const docPath = String(args.path || 'dossier/document.txt').trim();
            const category = normalizeCategory(String(args.category || 'note'));
            const content = String(args.content || '').trim();
            if (content) {
              events.onStep(`Enregistrement dans le Dossier : ${docPath}`);
              events.onWorkFile({ path: docPath, category, content });
            }
            responseParts.push({
              functionResponse: {
                id: call.id,
                name: 'saveWorkDocument',
                response: { saved: true, path: docPath, category },
              },
            });
          } else if (callName === 'createAutomationAgent') {
            const name = String(args.name || 'Agent Automatisé').trim();
            const objective = String(args.objective || '').trim();
            const scheduleLabel = String(args.scheduleLabel || 'Chaque jour').trim();
            const dailyTime = args.dailyTime ? String(args.dailyTime).trim() : undefined;
            const rawInterval = Number(args.intervalMinutes);
            const intervalMinutes = Number.isFinite(rawInterval) && rawInterval > 0 ? rawInterval : 1440;
            const accessDetails = String(args.accessDetails || 'Configuré dans Horizon Work').trim();
            const taskPrompt = String(args.taskPrompt || objective).trim();
            const status = String(args.status || '').toLowerCase() === 'paused' ? 'paused' : 'active';

            events.onStep(`Création de l’agent : ${name}`);
            events.onWorkAgent?.({
              name,
              objective,
              scheduleLabel,
              dailyTime,
              intervalMinutes,
              accessDetails,
              taskPrompt,
              status,
            });
            responseParts.push({
              functionResponse: {
                id: call.id,
                name: 'createAutomationAgent',
                response: { created: true, name, scheduleLabel, status },
              },
            });
          } else if (callName === 'readNotifications') {
            const onlyUnread = Boolean(args.onlyUnread);
            const filtered = onlyUnread
              ? notifications.filter((n) => !n.read)
              : notifications;
            events.onStep('Lecture des notifications…');
            responseParts.push({
              functionResponse: {
                id: call.id,
                name: 'readNotifications',
                response: {
                  browserPermission: notificationPermission,
                  count: filtered.length,
                  notifications: filtered.slice(0, 25),
                },
              },
            });
          } else if (callName === 'sendNotification') {
            const title = String(args.title || 'Horizon Work').trim();
            const body = String(args.body || '').trim();
            const source = String(args.source || 'Horizon Work').trim();
            if (body) {
              events.onStep(`Envoi notification : ${title}`);
              events.onWorkNotification?.({ source, title, body });
            }
            responseParts.push({
              functionResponse: {
                id: call.id,
                name: 'sendNotification',
                response: {
                  sent: Boolean(body),
                  browserPermission: notificationPermission,
                  title,
                },
              },
            });
          } else if (callName === 'listEnvironmentApps') {
            events.onStep('Vérification de l’environnement (max 2 apps)…');
            const installed = listInstalledWorkApps();
            responseParts.push({
              functionResponse: {
                id: call.id,
                name: 'listEnvironmentApps',
                response: {
                  maxApps: MAX_WORK_APPS,
                  installedCount: installed.length,
                  remainingSlots: Math.max(0, MAX_WORK_APPS - installed.length),
                  installedApps: installed.map((a) => ({
                    id: a.id,
                    name: a.name,
                    description: a.description,
                    sourceType: a.sourceType,
                    kind: a.kind,
                  })),
                  catalog: WORK_APP_CATALOG.map((c) => ({
                    id: c.id,
                    name: c.name,
                    description: c.description,
                    category: c.category,
                  })),
                },
              },
            });
          } else if (callName === 'downloadEnvironmentApp') {
            events.onStep('Téléchargement dans l’environnement Work…');
            const installRes = await installWorkApp({
              catalogId: args.catalogId ? String(args.catalogId) : undefined,
              url: args.url ? String(args.url) : undefined,
              name: args.name ? String(args.name) : undefined,
              description: args.description ? String(args.description) : undefined,
            });
            if (installRes.ok) {
              events.onWorkEnvironmentChanged?.();
            }
            responseParts.push({
              functionResponse: {
                id: call.id,
                name: 'downloadEnvironmentApp',
                response: installRes as unknown as Record<string, unknown>,
              },
            });
          } else if (callName === 'removeEnvironmentApp') {
            const appId = String(args.appId || '').trim();
            events.onStep(`Désinstallation de l’application : ${appId}`);
            const removeRes = uninstallWorkApp(appId);
            if (removeRes.ok) {
              events.onWorkEnvironmentChanged?.();
            }
            responseParts.push({
              functionResponse: {
                id: call.id,
                name: 'removeEnvironmentApp',
                response: {
                  removed: removeRes.ok,
                  installedCount: removeRes.apps.length,
                  maxApps: MAX_WORK_APPS,
                },
              },
            });
          } else if (callName === 'listConnectors') {
            events.onStep('Lecture des connecteurs Work…');
            const connectors = listWorkConnectors().map((c) => ({
              id: c.id,
              provider: c.provider,
              label: c.label,
              accountEmail: c.accountEmail,
              hasWebhook: Boolean(c.webhookUrl),
              hasIcsCalendar: Boolean(c.icsUrl),
              connected: c.connected,
            }));
            responseParts.push({
              functionResponse: {
                id: call.id,
                name: 'listConnectors',
                response: { count: connectors.length, connectors },
              },
            });
          } else if (callName === 'triggerConnectorAction') {
            const connectorId = String(args.connectorId || '').trim();
            const mode = String(args.mode || 'webhook').trim().toLowerCase();
            if (mode === 'read_calendar') {
              events.onStep('Lecture de l’agenda connecté…');
              const calRes = await readPublicCalendarIcs(connectorId);
              responseParts.push({
                functionResponse: {
                  id: call.id,
                  name: 'triggerConnectorAction',
                  response: calRes as unknown as Record<string, unknown>,
                },
              });
            } else {
              events.onStep('Exécution du connecteur…');
              const trigRes = await triggerWorkConnectorWebhook({
                connectorId,
                action: String(args.action || 'send'),
                recipient: args.recipient ? String(args.recipient) : undefined,
                subject: args.subject ? String(args.subject) : undefined,
                body: String(args.body || ''),
              });
              responseParts.push({
                functionResponse: {
                  id: call.id,
                  name: 'triggerConnectorAction',
                  response: trigRes as unknown as Record<string, unknown>,
                },
              });
            }
          }
        }

        if (responseParts.length > 0) {
          conversation.push({
            role: 'user',
            parts: responseParts,
          });
          continue;
        }
      }

      const finalText = response.text || '';
      if (finalText.trim().length > 0) {
        emittedAnyText = true;
        const chunkSize = 180;
        for (let i = 0; i < finalText.length; i += chunkSize) {
          if (isAborted()) break;
          events.onDelta(finalText.slice(i, i + chunkSize));
        }
      }
      break;
    }

    return emittedAnyText;
  };

  const runSearchScout = async (modelName: string): Promise<string> => {
    try {
      events.onStep('Recherche web en direct…');
      const searchResp = await ai.models.generateContent({
        model: modelName,
        contents: initialContents,
        config: {
          systemInstruction:
            "Extrais les faits récents, outils gratuits réels, limites actuelles et URLs officielles utiles pour répondre à la demande de l'utilisateur. Sois factuel et concis.",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          tools: [{ googleSearch: {} }],
        },
      });
      const chunks = searchResp.candidates?.[0]?.groundingMetadata?.groundingChunks;
      const foundUrls: string[] = [];
      if (Array.isArray(chunks)) {
        for (const gc of chunks) {
          const web = gc?.web;
          if (web?.uri) {
            sourceMap.set(web.uri, {
              uri: web.uri,
              title: web.title || web.uri,
            });
            foundUrls.push(`- ${web.title || web.uri} : ${web.uri}`);
          }
        }
      }
      const summary = (searchResp.text || '').trim();
      if (!summary && foundUrls.length === 0) return '';
      return `[RÉSULTATS RECHERCHE WEB EN DIRECT]\n${summary}\n\nURLS TROUVÉES À INSPECTER AVEC visitWebPage :\n${foundUrls.slice(0, 6).join('\n')}`;
    } catch (scoutErr: unknown) {
      const msg = scoutErr instanceof Error ? scoutErr.message : String(scoutErr);
      console.warn(`[WorkAgent] ${modelName} (search-scout) failed:`, msg.slice(0, 200));
      return '';
    }
  };

  for (const modelName of modelsToTry) {
    if (isAborted()) break;

    try {
      const okHybrid = await executeAgentPass(modelName, true);
      if (okHybrid) {
        events.onSources(Array.from(sourceMap.values()));
        return { emittedAnyText: true };
      }
    } catch (err: unknown) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      console.warn(`[WorkAgent] ${modelName} (search+tools) failed:`, errMsg.slice(0, 220));
      const isQuotaOrRate =
        errMsg.includes('429') ||
        errMsg.includes('RESOURCE_EXHAUSTED') ||
        errMsg.toLowerCase().includes('quota');

      if (isQuotaOrRate && modelName === 'gemini-4-hydrogen') {
        markWorkModelCooldown(modelName, err);
        continue;
      }

      // Retry with standalone Google Search scout + function declarations (visitWebPage + saveWorkDocument)
      if (!isAborted()) {
        const scoutNotes = await runSearchScout(modelName);
        if (scoutNotes) {
          initialContents.push({
            role: 'user',
            parts: [
              {
                text: `${scoutNotes}\n\nUtilise visitWebPage sur les URLs pertinentes pour vérifier les conditions exactes puis enregistre les livrables via saveWorkDocument.`,
              },
            ],
          });
        }
        try {
          const okToolsOnly = await executeAgentPass(modelName, false);
          if (okToolsOnly) {
            events.onSources(Array.from(sourceMap.values()));
            return { emittedAnyText: true };
          }
        } catch (innerErr: unknown) {
          lastError = innerErr;
          const innerMsg = innerErr instanceof Error ? innerErr.message : String(innerErr);
          console.warn(`[WorkAgent] ${modelName} (tools-only) failed:`, innerMsg.slice(0, 220));
          markWorkModelCooldown(modelName, innerErr);
        }
      }
    }
  }

  if (lastError) {
    throw lastError;
  }
  events.onSources(Array.from(sourceMap.values()));
  return { emittedAnyText: false };
}
