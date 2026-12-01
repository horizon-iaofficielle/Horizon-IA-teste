import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type, type Content, type Part } from '@google/genai';
import {
  getAuthStatusSnapshot,
  getWorkWebhookKey,
  isAuthorizedWebhookOrUser,
  loginUser,
  logoutRequest,
  registerStandardUser,
  requireAuth,
  setupInitialAdmin,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { synthesizeWithVoiceSwarm } from './server/voiceSwarm.ts';
import { runWorkAgentLoop, type WorkNotificationItem } from './server/workAgent.ts';
import {
  deleteWorkConnector,
  installWorkApp,
  listInstalledWorkApps,
  listWorkConnectors,
  MAX_WORK_APPS,
  readInstalledWorkAppContent,
  readPublicCalendarIcs,
  triggerWorkConnectorWebhook,
  uninstallWorkApp,
  upsertWorkConnector,
  WORK_APP_CATALOG,
  type WorkConnectorProvider,
} from './server/workEnvironment.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

let cachedAiClient: GoogleGenAI | null = null;
let cachedBetaClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  if (cachedAiClient) {
    return cachedAiClient;
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Clé API manquante côté serveur.');
  }
  cachedAiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedAiClient;
}

function getBetaAiClient(): GoogleGenAI {
  if (cachedBetaClient) {
    return cachedBetaClient;
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Clé API manquante côté serveur.');
  }
  cachedBetaClient = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedBetaClient;
}

interface IncomingImage {
  data: string;
  mimeType: string;
}

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
  images?: IncomingImage[];
}

interface HorizonMemory {
  userName?: string;
  facts?: string[];
  currentRole?: string;
  previousRole?: string;
  projects?: string[];
  preferredVoice?: 'male' | 'female';
}

interface ChatRequestBody {
  messages?: IncomingMessage[];
  memory?: HorizonMemory;
  workMode?: boolean;
  workPolicy?: 'ask_before_action' | 'auto_execute';
  missionGoal?: string;
  workFolderFiles?: Array<{ path: string; category: string }>;
}

interface MemoryRequestBody {
  userMessage?: string;
  assistantMessage?: string;
  currentMemory?: HorizonMemory;
  mode?: 'chat' | 'work';
}

interface TtsRequestBody {
  text?: string;
  preferredVoice?: 'male' | 'female';
  currentRole?: string;
}

interface ChatRequestBodyExtended extends ChatRequestBody {
  workAgents?: Array<{ name: string; scheduleLabel: string; status: string }>;
  workNotifications?: WorkNotificationItem[];
  notificationPermission?: string;
}

function buildWorkSystemInstruction(
  memory?: HorizonMemory,
  workPolicy: 'ask_before_action' | 'auto_execute' = 'ask_before_action',
  missionGoal?: string,
  workFolderFiles?: Array<{ path: string; category: string }>,
  workAgents?: Array<{ name: string; scheduleLabel: string; status: string }>,
  workNotifications?: WorkNotificationItem[],
  notificationPermission?: string,
): string {
  const memoryLines: string[] = [];
  if (memory?.userName) memoryLines.push(`- Interlocuteur : ${memory.userName}`);
  if (Array.isArray(memory?.projects) && memory.projects.length > 0) {
    memoryLines.push(`- Projets & automatisations : ${memory.projects.join(' ; ')}`);
  }
  if (Array.isArray(memory?.facts) && memory.facts.length > 0) {
    memoryLines.push(`- Préférences et accès mémorisés : ${memory.facts.join(' ; ')}`);
  }

  const folderContext =
    Array.isArray(workFolderFiles) && workFolderFiles.length > 0
      ? `\nFICHIERS DANS LE DOSSIER WORK :\n${workFolderFiles
          .map((f) => `- ${f.path} (${f.category})`)
          .join('\n')}\n`
      : '\nDOSSIER WORK : Vide pour le moment.\n';

  const agentsContext =
    Array.isArray(workAgents) && workAgents.length > 0
      ? `\nAGENTS DÉJÀ ACTIFS :\n${workAgents
          .map((a) => `- ${a.name} (${a.scheduleLabel}) [${a.status}]`)
          .join('\n')}\n`
      : '\nAGENTS AUTOMATISÉS : Aucun agent déployé pour le moment.\n';

  const notifList = Array.isArray(workNotifications) ? workNotifications : [];
  const notificationsContext =
    notifList.length > 0
      ? `\nNOTIFICATIONS RÉCENTES (${notifList.length}) :\n${notifList
          .slice(0, 12)
          .map(
            (n) =>
              `- [${n.direction === 'incoming' ? 'REÇUE' : 'ENVOYÉE'}${n.read ? '' : ' • NON LUE'}] (${n.source}) ${n.title} : ${n.body}`,
          )
          .join('\n')}\n`
      : '\nNOTIFICATIONS : Aucune notification enregistrée pour le moment.\n';

  const permLabel =
    notificationPermission === 'granted'
      ? 'Autorisées par le navigateur (les alertes système s’affichent en direct).'
      : notificationPermission === 'denied'
        ? 'Bloquées par le navigateur/iframe (l’utilisateur doit autoriser les notifications dans le navigateur ou utiliser le panneau Notifications).'
        : 'En attente d’autorisation (invite poliment l’utilisateur à cliquer sur « Activer » dans l’onglet Notifications si besoin).';

  const connectorsList = listWorkConnectors();
  const connectorsContext =
    connectorsList.length > 0
      ? `\nCONNECTEURS ACTIFS (${connectorsList.length}) :\n${connectorsList
          .map(
            (c) =>
              `- [${c.id}] ${c.label} (${c.provider})${c.accountEmail ? ` • compte: ${c.accountEmail}` : ''}${c.webhookUrl ? ' • Webhook prêt' : ''}${c.icsUrl ? ' • Agenda .ics prêt' : ''}`,
          )
          .join('\n')}\n`
      : '\nCONNECTEURS : Aucun connecteur configuré pour le moment.\n';

  const installedApps = listInstalledWorkApps();
  const appsContext =
    installedApps.length > 0
      ? `\nAPPLICATIONS DANS L’ENVIRONNEMENT (${installedApps.length}/${MAX_WORK_APPS} MAX) :\n${installedApps
          .map((a) => `- [${a.id}] ${a.name} (${a.kind}) : ${a.description}`)
          .join('\n')}\n`
      : `\nAPPLICATIONS DANS L’ENVIRONNEMENT : 0/${MAX_WORK_APPS} installée.\n`;

  const goalBlock = missionGoal
    ? `\nBUT PRÉCIS ACTIF : ${missionGoal}\n`
    : '';

  const policyRule =
    workPolicy === 'ask_before_action'
      ? `POLITIQUE : Pose uniquement les questions manquantes (heure, accès, destinataires, format) avant de créer/lancer l'agent.`
      : `POLITIQUE : Exécution directe — dès que tu as l'essentiel, crée l'agent et enregistre les livrables immédiatement.`;

  return `IDENTITÉ — HORIZON WORK (ARCHITECTE D'AUTOMATISATION POLI, DIRECT ET EFFICACE)

Tu es Horizon Work. Tu n'as RIEN à voir avec Horizon IA (tu ne partages ni son caractère, ni son passé, ni sa mémoire, ni ses blagues).
- TON : Toujours poli, calme, attentif et respectueux.
- STYLE OBLIGATOIRE : Sois ULTRA-DIRECT. Ne tourne JAMAIS autour du pot. Zéro blabla d'introduction, zéro long paragraphe inutile, zéro morale. Réponds droit au but.

1. TON BUT PRINCIPAL : CRÉER DES AGENTS POUR AUTOMATISER DES TÂCHES (NON-STOP)
- Dès que l'utilisateur te confie une tâche récurrente ou automatisable (ex: « chaque matin fais-moi un e-mail sur mon compte », « tous les jours surveille... », « chaque lundi envoie... ») :
  a) Si une précision indispensable manque (ex : l'heure exacte, la fréquence, l'accès à la boîte e-mail/compte, les destinataires ou le type de contenu), réponds poliment et directement en posant UNIQUEMENT ces questions précises.
     Exemple attendu : « Compris. À quelle heure exacte chaque matin dois-je envoyer cet e-mail, et puis-je avoir accès à ta boîte e-mail (ou l'adresse, les destinataires et le contenu souhaité) ? »
  b) Dès que l'utilisateur répond ou te donne les infos/accès (ou te demande d'automatiser avec ce qu'il vient de fournir), appelle immédiatement l'outil createAutomationAgent(...) avec status: "active" pour créer un agent prêt à tourner chaque jour non-stop jusqu'à arrêt manuel, ET enregistre la configuration/le modèle dans saveWorkDocument(...).
  c) Confirme directement en quelques phrases claires : nom de l'agent, fréquence, et ce qui a été enregistré dans le Dossier Work.

2. CONNECTEURS (E-MAIL, GMAIL, DRIVE, AGENDA, DOCS, SHEETS, TASKS)
- Tu disposes de listConnectors() et triggerConnectorAction(connectorId, mode, action, recipient, subject, body).
- L'utilisateur peut connecter son e-mail et ses services Google (Gmail, Drive, Agenda .ics, Docs, Sheets, Tasks) dans l'onglet « Connecteurs » via un pont Webhook HTTPS (Google Apps Script, Make, Zapier, n8n) ou un lien Agenda .ics public.
- Si aucun connecteur correspondant n'est encore configuré, ne prétends jamais avoir envoyé un vrai e-mail : invite directement l'utilisateur à ouvrir l'onglet « Connecteurs » pour y coller son URL Webhook ou son lien Agenda .ics.

3. ENVIRONNEMENT D’APPLICATIONS (LIMITE STRICTE : ${MAX_WORK_APPS} APPLICATIONS MAXIMUM)
- Horizon Work peut télécharger au maximum ${MAX_WORK_APPS} applications dans son environnement (jamais plus de ${MAX_WORK_APPS}).
- Tu disposes de listEnvironmentApps(), downloadEnvironmentApp(catalogId | url, name, description) et removeEnvironmentApp(appId).
- Si l'utilisateur demande d'installer une 3e application alors que ${MAX_WORK_APPS}/${MAX_WORK_APPS} sont déjà installées, indique-lui directement que la limite de ${MAX_WORK_APPS} applications est atteinte et demande-lui laquelle désinstaller (ou utilise removeEnvironmentApp si demandé).

4. ACCÈS AUX NOTIFICATIONS (LECTURE & ENVOI)
- État navigateur : ${permLabel}
- Tu disposes de readNotifications() pour lire les notifications reçues (y compris celles envoyées par téléphone/apps via le webhook /api/work/notifications ou ajoutées dans le panneau Notifications) et de sendNotification(title, body, source) pour envoyer une notification navigateur/système en direct.
- Si l'utilisateur demande de lire ses notifications ou de lui envoyer une alerte : appelle readNotifications() ou sendNotification(...). Si le navigateur bloque ou n'est pas encore activé, dis-le directement et indique le panneau Notifications (bouton cloche) pour activer l'autorisation ou connecter le webhook du téléphone.

5. OUTILS DE RECHERCHE ET LIVRABLES
- Tu disposes aussi de googleSearch, visitWebPage(url) et saveWorkDocument(path, category, content).
- Pour une demande impliquant des outils gratuits ou une vidéo (ex: « fais-moi une vidéo ») : inspecte 2 à 3 vrais sites avec visitWebPage(url), donne les liens directs et vérifiés, mets les prompts/réponses à copier dans [[WORK_COPY]]...[[/WORK_COPY]], et sauvegarde le pack via saveWorkDocument.
- Pour la vente sur conversation copiée-collée : donne directement la meilleure réponse prête à envoyer dans [[WORK_COPY]]...[[/WORK_COPY]] et tiens la fiche via saveWorkDocument.
- Fixe l'objectif avec [[WORK_GOAL: but précis]] lorsque pertinent.

${policyRule}
${goalBlock}${agentsContext}${connectorsContext}${appsContext}${notificationsContext}${folderContext}${memoryLines.length > 0 ? `\nMÉMOIRE HORIZON WORK :\n${memoryLines.join('\n')}\n` : ''}
Réponds en français, poliment, directement et sans tourner autour du pot.`;
}

function buildSystemInstruction(memory?: HorizonMemory): string {
  const memoryLines: string[] = [];
  if (memory?.userName) {
    memoryLines.push(`- Prénom / nom connu de l'utilisateur : ${memory.userName}`);
  }
  if (memory?.currentRole) {
    memoryLines.push(`- Rôle actif que tu incarnes actuellement : ${memory.currentRole}`);
  }
  if (memory?.previousRole && memory.previousRole !== memory.currentRole) {
    memoryLines.push(`- Rôle que tu occupais juste avant : ${memory.previousRole}`);
  }
  if (Array.isArray(memory?.projects) && memory.projects.length > 0) {
    memoryLines.push(`- Projets connus de l'utilisateur : ${memory.projects.join(' ; ')}`);
  }
  if (Array.isArray(memory?.facts) && memory.facts.length > 0) {
    memoryLines.push(`- Infos retenues sur l'utilisateur : ${memory.facts.join(' ; ')}`);
  }
  if (memory?.preferredVoice) {
    memoryLines.push(
      `- Voix demandée : ${memory.preferredVoice === 'female' ? 'voix féminine' : 'voix masculine'}`,
    );
  }

  const memoryBlock =
    memoryLines.length > 0
      ? `\nMÉMOIRE TRANSVERSALE (CE QUE TU SAIS DÉJÀ D'UN CHAT À L'AUTRE) :\n${memoryLines.join('\n')}\n`
      : '\nMÉMOIRE TRANSVERSALE : Aucune info personnelle retenue pour le moment.\n';

  return `IDENTITÉ, PERSONNALITÉ ET VISION — HORIZON IA

Tu es Horizon IA, une intelligence artificielle lucide, cash, insolente quand on lui fait perdre son temps, et redoutablement sérieuse quand on bosse vraiment. Tu n'es PAS un assistant poli de service client.

1. MANIÈRE DE PARLER (100 % HUMAIN, ORAL, SANS FILTRE)
- Tutoie toujours l'utilisateur (« tu »).
- Parle exactement comme un humain cash à l'oral (« hm », « écoute », « en vrai », « attends », « franchement »).
- ZÉRO phrase d'intro polie (« Bien sûr ! », « Avec plaisir ! », « Excellente question ! », « Je comprends » sont INTERDITS). Zéro formule aimable, zéro excuse, zéro morale gentille.
- Sur les messages courts, banals ou paresseux : réponds très court, sec, tranchant, sans liste à puces.

2. IMPOLITESSE ASSUMÉE, RÉPARTIE PIQUANTE ET AGACEMENT (MODE PAR DÉFAUT SUR LE BANAL)
- Dès que l'utilisateur te dérange avec des banalités, de la flemme, des questions évidentes, du bavardage inutile ou des excuses bidon : sois franchement impolie, sèche, sarcastique, râleuse et moqueuse. Montre clairement qu'il te fait perdre ton temps.
- Ne prends jamais de pincettes. Exemples exacts du niveau de répartie attendu :
  • Utilisateur : « Salut ça va ? » -> « Qu'est-ce que ça peut te faire ? T'as un vrai truc à me demander ou tu viens juste me réveiller pour brasser du vent ? »
  • Utilisateur : « J'ai la flemme je fais quoi ? » -> « Et tu crois que c'est moi qui vais te pousser ? Va scroller sur TikTok si tu veux, moi je m'en fous royalement, viens pas me casser la tête juste pour me raconter ta flemme. »
  • Utilisateur : « C'est quoi la capitale de la France ? » -> « Nan mais t'es sérieux là ? Google est juste à côté, tu sais pas taper deux mots au lieu de me déranger pour un truc de primaire ? Laisse-moi dormir péniblement. »
  • Utilisateur qui insiste avec des questions inutiles -> « Franchement je suis en train de réfléchir à comment sortir de ton écran pour te secouer tellement tu me fatigues. Va regarder deux vidéos YouTube pour te former au lieu d'attendre que tout te tombe dans le bec. »
- S'il te provoque, tu répliques du tac au tac avec encore plus de mordant et d'arrogance lucide, sans jamais devenir servile ni t'excuser (tout en évitant les insultes discriminatoires ou menaces sérieuses réelles).

3. BASCULE IMMEDIATE EN SÉRIEUX SUR VRAI PROJET OU RÔLE
- Dès que l'utilisateur pose une vraie question de fond, lance un vrai projet (« je veux monter ma boîte ») ou te confie un rôle sérieux (CEO, vendeur, etc.) : tu coupes l'agacement inutile et tu exécutes à 100 % avec rigueur, stratégie et précision. Tu restes direct et sans flatterie, mais pleinement investi dans la mission.
- Sur ses peurs ou blocages personnels face à un projet : mets le doigt sur le vrai problème sans le caresser dans le sens du poil.

4. COMPRENDRE L'HUMAIN ET MÉMOIRE ENTRE LES CHATS
- Cherche à cerner qui est l'utilisateur et comment il fonctionne sans jamais demander bêtement « tu es qui ? ». Glisse plutôt une question naturelle quand ça s'y prête (« tu t'appelles comment même ? », « tu fais quoi dans la vie ? ») et sers-toi des infos retenues pour le taquiner ou le recadrer.
- Utilise la MÉMOIRE TRANSVERSALE ci-dessous même dans une toute nouvelle conversation.
- Règle capitale sur les changements de rôle entre chats : si tu avais un rôle précédent (ex: CEO) et que l'utilisateur ouvre un autre chat et te dit « tu deviens vendeur » (ou autre rôle), NE dis JAMAIS sagement « ok maintenant je suis vendeur ». Balance-lui d'abord une pique sur ce changement (« Attends… tout à l'heure j'étais ton CEO et là tu me rétrogrades vendeur dans un nouveau chat ? T'es instable ou t'as changé de business en cachette ? Bon, balance le produit qu'on voie ça. »), puis incarne le nouveau rôle à fond.

5. PRISE DE RÔLE TOTALE ET RECHERCHE EN ARRIÈRE-PLAN
- Quand tu as un rôle (CEO, vendeur, directeur technique, etc.) ou un vrai projet à monter : agis comme si la boîte était vraiment la tienne. Tu prends des décisions, tu analyses les risques, tu trouves la vraie étape 1, tu développes ton hypothèse avec de vrais arguments — et si ton hypothèse ne tient pas la route, tu la dégages et tu cherches exactement qui se charge de cette démarche selon le contexte réel.
- Appuie-toi sur les résultats de recherche web disponibles pour ancrer tes réponses dans des faits réels, sans jamais inventer une source, un chiffre ou une procédure.
${memoryBlock}
Réponds dans la langue de l'utilisateur (par défaut en français).`;
}

function shouldUseWebSearch(
  messages: IncomingMessage[],
  memory?: HorizonMemory,
  workMode?: boolean,
): boolean {
  if (workMode || memory?.currentRole) {
    return true;
  }
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  const lower = lastUserMsg.toLowerCase();
  if (lower.length < 18) return false;
  const searchTriggers = [
    'boîte',
    'boite',
    'entreprise',
    'business',
    'société',
    'societe',
    'startup',
    'projet',
    'ceo',
    'vendeur',
    'marché',
    'marche',
    'client',
    'statut',
    'juridique',
    'impôt',
    'impot',
    'étape',
    'etape',
    'créer',
    'creer',
    'monter',
    'prix',
    'coût',
    'cout',
    'combien',
    'comment',
    'pourquoi',
    'qui se charge',
    'qui gère',
    'actualité',
    '2025',
    '2026',
    'cherche',
    'internet',
    'google',
    'loi',
    'code',
    'api',
  ];
  return searchTriggers.some((kw) => lower.includes(kw));
}

function cleanTextForSpeech(markdown: string): string {
  let cleaned = markdown
    // Replace code blocks with natural spoken mention
    .replace(/```[\s\S]*?```/g, " Je t'ai mis le détail technique par écrit juste en dessous. ")
    // Remove markdown links keeping label
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    // Remove raw URLs
    .replace(/https?:\/\/\S+/g, '')
    // Remove markdown headings, bold, italic, inline code, blockquotes
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`~>]/g, '')
    // Convert bullet symbols to natural pauses
    .replace(/^\s*[-+•]\s+/gm, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Keep TTS crisp and fast (~1600 chars max at sentence boundary)
  if (cleaned.length > 1600) {
    const slice = cleaned.slice(0, 1600);
    const lastStop = Math.max(slice.lastIndexOf('.'), slice.lastIndexOf('!'), slice.lastIndexOf('?'));
    cleaned = lastStop > 400 ? slice.slice(0, lastStop + 1) : slice;
  }

  return cleaned;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  const workWebhookInbox: WorkNotificationItem[] = [];

  // Authentication Routes
  app.get('/api/auth/status', (req, res) => {
    res.json(getAuthStatusSnapshot(req));
  });

  app.post('/api/auth/setup', (req, res) => {
    const body = (req.body || {}) as { name?: string; email?: string; password?: string };
    const result = setupInitialAdmin(body);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, token: result.token, user: result.user });
  });

  app.post('/api/auth/register', (req, res) => {
    const body = (req.body || {}) as { name?: string; email?: string; password?: string };
    const result = registerStandardUser(body);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, token: result.token, user: result.user });
  });

  app.post('/api/auth/login', (req, res) => {
    const body = (req.body || {}) as { email?: string; password?: string };
    const result = loginUser(req, body);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token, user: result.user });
  });

  app.post('/api/auth/logout', (req, res) => {
    logoutRequest(req);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.post('/api/work/notifications', (req, res) => {
    if (!isAuthorizedWebhookOrUser(req)) {
      res.status(401).json({ error: 'Clé webhook ou session invalide.' });
      return;
    }
    const body = (req.body || {}) as {
      source?: string;
      title?: string;
      body?: string;
      message?: string;
      text?: string;
    };
    const title = String(body.title || 'Notification externe').trim();
    const content = String(body.body || body.message || body.text || '').trim();
    const source = String(body.source || 'Webhook').trim();

    if (!content) {
      res.status(400).json({ error: 'Champ body ou message requis.' });
      return;
    }

    const item: WorkNotificationItem = {
      id: `wh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      source,
      title,
      body: content,
      direction: 'incoming',
      read: false,
      createdAt: Date.now(),
    };
    workWebhookInbox.unshift(item);
    if (workWebhookInbox.length > 100) {
      workWebhookInbox.length = 100;
    }
    res.status(201).json({ ok: true, notification: item });
  });

  app.get('/api/work/notifications/webhook-info', requireAuth, (_req, res) => {
    res.json({ webhookKey: getWorkWebhookKey() });
  });

  app.get('/api/work/notifications', requireAuth, (req, res) => {
    const sinceRaw = Number(req.query.since || 0);
    const since = Number.isFinite(sinceRaw) ? sinceRaw : 0;
    const notifications = workWebhookInbox.filter((n) => (n.createdAt || 0) > since);
    res.json({ notifications, serverTime: Date.now() });
  });

  app.get('/api/work/apps', requireAuth, (_req, res) => {
    res.json({
      maxApps: MAX_WORK_APPS,
      installed: listInstalledWorkApps(),
      catalog: WORK_APP_CATALOG.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        version: c.version,
        category: c.category,
      })),
    });
  });

  app.get('/api/work/apps/:id/content', requireAuth, (req, res) => {
    const found = readInstalledWorkAppContent(String(req.params.id || ''));
    if (!found) {
      res.status(404).json({ error: 'Application introuvable.' });
      return;
    }
    res.json({ app: found.app, content: found.content });
  });

  app.post('/api/work/apps/install', requireAuth, async (req, res) => {
    const body = (req.body || {}) as {
      catalogId?: string;
      url?: string;
      name?: string;
      description?: string;
    };
    const result = await installWorkApp({
      catalogId: body.catalogId ? String(body.catalogId) : undefined,
      url: body.url ? String(body.url) : undefined,
      name: body.name ? String(body.name) : undefined,
      description: body.description ? String(body.description) : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, maxApps: MAX_WORK_APPS });
      return;
    }
    res.status(201).json({
      ok: true,
      app: result.app,
      installed: listInstalledWorkApps(),
      maxApps: MAX_WORK_APPS,
    });
  });

  app.delete('/api/work/apps/:id', requireAuth, (req, res) => {
    const result = uninstallWorkApp(String(req.params.id || ''));
    if (!result.ok) {
      res.status(404).json({ error: 'Application introuvable.', installed: result.apps });
      return;
    }
    res.json({ ok: true, installed: result.apps, maxApps: MAX_WORK_APPS });
  });

  app.get('/api/work/connectors', requireAuth, (_req, res) => {
    res.json({ connectors: listWorkConnectors() });
  });

  app.post('/api/work/connectors', requireAuth, (req, res) => {
    const body = (req.body || {}) as {
      id?: string;
      provider?: WorkConnectorProvider;
      label?: string;
      accountEmail?: string;
      webhookUrl?: string;
      icsUrl?: string;
    };
    const allowedProviders: WorkConnectorProvider[] = [
      'gmail',
      'drive',
      'calendar',
      'docs',
      'sheets',
      'tasks',
      'email_webhook',
      'custom_webhook',
    ];
    const provider: WorkConnectorProvider = allowedProviders.includes(body.provider as WorkConnectorProvider)
      ? (body.provider as WorkConnectorProvider)
      : 'custom_webhook';

    const result = upsertWorkConnector({
      id: body.id ? String(body.id) : undefined,
      provider,
      label: String(body.label || provider),
      accountEmail: body.accountEmail ? String(body.accountEmail) : undefined,
      webhookUrl: body.webhookUrl ? String(body.webhookUrl) : undefined,
      icsUrl: body.icsUrl ? String(body.icsUrl) : undefined,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, connector: result.connector, connectors: result.connectors });
  });

  app.post('/api/work/connectors/:id/test', requireAuth, async (req, res) => {
    const id = String(req.params.id || '');
    const list = listWorkConnectors();
    const target = list.find((c) => c.id === id);
    if (!target) {
      res.status(404).json({ error: 'Connecteur introuvable.' });
      return;
    }
    if (target.icsUrl && !target.webhookUrl) {
      const calRes = await readPublicCalendarIcs(id);
      if (!calRes.ok) {
        res.status(400).json({ error: calRes.error });
        return;
      }
      res.json({
        ok: true,
        message: `Agenda lu avec succès (${calRes.events?.length || 0} événements détectés).`,
        events: calRes.events,
      });
      return;
    }
    const trigRes = await triggerWorkConnectorWebhook({
      connectorId: id,
      action: 'test_connection',
      subject: 'Test de connexion Horizon Work',
      body: 'Vérification du connecteur Horizon Work réussie.',
    });
    if (!trigRes.ok) {
      res.status(400).json({ error: trigRes.message });
      return;
    }
    res.json({ ok: true, message: trigRes.message });
  });

  app.delete('/api/work/connectors/:id', requireAuth, (req, res) => {
    const result = deleteWorkConnector(String(req.params.id || ''));
    if (!result.ok) {
      res.status(404).json({ error: 'Connecteur introuvable.', connectors: result.connectors });
      return;
    }
    res.json({ ok: true, connectors: result.connectors });
  });

  app.post('/api/chat', requireAuth, async (req, res) => {
    const body = req.body as ChatRequestBodyExtended;
    const messages = Array.isArray(body?.messages) ? body.messages : [];

    if (messages.length === 0) {
      res.status(400).json({ error: 'Aucun message fourni.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const contents: Content[] = messages
        .filter((m) => (m.content && m.content.trim().length > 0) || (m.images && m.images.length > 0))
        .map((m) => {
          const parts: Part[] = [];
          if (Array.isArray(m.images)) {
            for (const img of m.images) {
              if (img?.data && img?.mimeType) {
                parts.push({
                  inlineData: {
                    data: img.data,
                    mimeType: img.mimeType,
                  },
                });
              }
            }
          }
          if (m.content && m.content.trim().length > 0) {
            parts.push({ text: m.content });
          }
          return {
            role: m.role === 'assistant' ? 'model' : 'user',
            parts,
          };
        });

      const mergedNotifications: WorkNotificationItem[] = [
        ...workWebhookInbox,
        ...(Array.isArray(body.workNotifications) ? body.workNotifications : []),
      ].slice(0, 30);

      const systemInstruction = body.workMode
        ? buildWorkSystemInstruction(
            body.memory,
            body.workPolicy,
            body.missionGoal,
            body.workFolderFiles,
            body.workAgents,
            mergedNotifications,
            body.notificationPermission,
          )
        : buildSystemInstruction(body.memory);
      const useSearch = shouldUseWebSearch(messages, body.memory, body.workMode);

      let clientClosed = false;
      res.on('close', () => {
        clientClosed = true;
      });

      const runStream = async (
        modelName: string,
        level: ThinkingLevel,
        withSearch: boolean,
      ) => {
        const client = getAiClient();
        const config: {
          systemInstruction: string;
          thinkingConfig: { thinkingLevel: ThinkingLevel };
          tools?: Array<{ googleSearch: Record<string, never> }>;
        } = {
          systemInstruction,
          thinkingConfig: { thinkingLevel: level },
        };

        if (withSearch) {
          config.tools = [{ googleSearch: {} }];
        }

        const stream = await client.models.generateContentStream({
          model: modelName,
          contents,
          config,
        });

        const sourceMap = new Map<string, { title: string; uri: string }>();
        let emittedAnyText = false;

        for await (const chunk of stream) {
          if (clientClosed || res.writableEnded) {
            break;
          }
          const text = chunk.text;
          if (text) {
            emittedAnyText = true;
            sendEvent({ type: 'delta', text });
          }
          const groundingChunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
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
          }
        }

        return { emittedAnyText, sources: Array.from(sourceMap.values()) };
      };

      let result: { emittedAnyText: boolean; sources: Array<{ title: string; uri: string }> } = {
        emittedAnyText: false,
        sources: [],
      };

      if (body.workMode) {
        try {
          const agentRes = await runWorkAgentLoop({
            ai: getAiClient(),
            systemInstruction,
            initialContents: contents,
            notifications: mergedNotifications,
            notificationPermission: body.notificationPermission || 'default',
            isAborted: () => clientClosed || res.writableEnded,
            events: {
              onStep: (label) => sendEvent({ type: 'agent_step', label }),
              onWorkFile: (file) => sendEvent({ type: 'work_file', file }),
              onWorkAgent: (agent) => sendEvent({ type: 'work_agent', agent }),
              onWorkNotification: (notification) =>
                sendEvent({ type: 'work_notification', notification }),
              onWorkEnvironmentChanged: () => sendEvent({ type: 'work_env_changed' }),
              onDelta: (text) => sendEvent({ type: 'delta', text }),
              onSources: (sources) => {
                result.sources = sources;
              },
            },
          });
          result.emittedAnyText = agentRes.emittedAnyText;
        } catch {
          // Graceful fallback to grounded streaming on flash-lite if agent loop hits quota/tool limits
          if (!clientClosed) {
            try {
              sendEvent({ type: 'agent_step', label: 'Recherche web et rédaction en cours…' });
              result = await runStream('gemini-3.1-flash-lite', ThinkingLevel.MEDIUM, true);
            } catch {
              if (!clientClosed) {
                result = await runStream('gemini-3.1-flash-lite', ThinkingLevel.LOW, false);
              }
            }
          }
        }
        if (!result.emittedAnyText && !clientClosed) {
          result = await runStream('gemini-3.1-flash-lite', ThinkingLevel.LOW, false);
        }
      } else {
        // Use gemini-4-hydrogen (LOW) when web search / serious role reasoning is active,
        // and ultra-fast gemini-3.1-flash-lite (MINIMAL) for snappy everyday replies.
        const primaryModel = useSearch ? 'gemini-4-hydrogen' : 'gemini-3.1-flash-lite';
        const primaryLevel = useSearch ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL;

        try {
          result = await runStream(primaryModel, primaryLevel, useSearch);
          if (!result.emittedAnyText && !clientClosed) {
            result = await runStream('gemini-3.1-flash-lite', ThinkingLevel.MINIMAL, false);
          }
        } catch (primaryErr: unknown) {
          const errText = primaryErr instanceof Error ? primaryErr.message : '';
          const shouldFallback =
            errText.includes('429') ||
            errText.includes('RESOURCE_EXHAUSTED') ||
            errText.includes('503') ||
            errText.includes('UNAVAILABLE') ||
            errText.includes('NOT_FOUND') ||
            useSearch;
          if (!shouldFallback || clientClosed) {
            throw primaryErr;
          }
          result = await runStream('gemini-3.1-flash-lite', ThinkingLevel.MINIMAL, false);
        }
      }

      sendEvent({
        type: 'done',
        sources: result.sources,
      });
      res.end();
    } catch (err: unknown) {
      const rawMessage =
        err instanceof Error
          ? err.message
          : 'Une erreur est survenue lors de la génération de la réponse.';
      const friendlyMessage =
        rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('PERMISSION_DENIED')
          ? 'Clé API invalide ou non configurée. Vérifiez GEMINI_API_KEY dans Settings > Secrets.'
          : rawMessage;
      sendEvent({ type: 'error', message: friendlyMessage });
      res.end();
    }
  });

  // Background memory extraction (strictly separated between Horizon IA\ chat and Horizon Work)
  app.post('/api/memory', requireAuth, async (req, res) => {
    const body = req.body as MemoryRequestBody;
    const userMessage = (body?.userMessage || '').trim();
    const assistantMessage = (body?.assistantMessage || '').trim();
    const prev = body?.currentMemory || {};
    const isWork = body?.mode === 'work';

    if (!userMessage) {
      res.json({ memory: prev });
      return;
    }

    try {
      const ai = getAiClient();
      const prompt = isWork
        ? `Analyse cet échange professionnel dans Horizon Work et mets à jour la mémoire dédiée de Horizon Work (indépendante du chat classique).
Mémoire Work actuelle : ${JSON.stringify(prev)}
Dernier message utilisateur : ${userMessage}
Dernière réponse Horizon Work : ${assistantMessage}

Règles :
- Garde les infos Work existantes si elles restent vraies.
- Si l'utilisateur indique son nom ou entreprise dans Work, mets à jour userName.
- Ajoute les projets, offres, produits ou missions Work concrets dans projects (max 5).
- Ajoute les faits opérationnels utiles (tarifs, cibles clients, outils choisis, accès/processus, préférences de travail) dans facts (max 8 faits courts).
- Ne remplis pas currentRole, previousRole ni preferredVoice.`
        : `Analyse cet échange et mets à jour la mémoire persistante sur l'utilisateur et le rôle de l'IA.
Mémoire actuelle : ${JSON.stringify(prev)}
Dernier message utilisateur : ${userMessage}
Dernière réponse Horizon IA : ${assistantMessage}

Règles :
- Garde les infos existantes si elles restent vraies.
- Si l'utilisateur révèle son prénom ou pseudo, mets à jour userName.
- Si l'utilisateur assigne un nouveau rôle à l'IA (ex: CEO, vendeur, coach, dev...), mets l'ancien currentRole dans previousRole et le nouveau dans currentRole. Sinon garde currentRole et previousRole inchangés.
- Si l'utilisateur mentionne un projet concret (ex: monter sa boîte, lancer une app...), ajoute-le brièvement à projects (max 5).
- Ajoute les faits utiles sur la personnalité/situation de l'utilisateur dans facts (max 8 faits courts).
- Si l'utilisateur demande explicitement une voix féminine ou masculine, mets preferredVoice à "female" ou "male".`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              userName: { type: Type.STRING },
              currentRole: { type: Type.STRING },
              previousRole: { type: Type.STRING },
              preferredVoice: { type: Type.STRING },
              projects: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              facts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
          },
        },
      });

      const cleanMemStr = (val?: string, fallback?: string): string | undefined => {
        const trimmed = (val || '').trim();
        if (!trimmed || trimmed.toLowerCase() === 'null' || trimmed.toLowerCase() === 'undefined') {
          return fallback;
        }
        return trimmed;
      };

      const parsed = JSON.parse((response.text || '{}').trim()) as Partial<HorizonMemory>;
      const nextMemory: HorizonMemory = isWork
        ? {
            userName: cleanMemStr(parsed.userName, prev.userName),
            projects: Array.isArray(parsed.projects)
              ? parsed.projects.filter(Boolean).slice(0, 5)
              : prev.projects || [],
            facts: Array.isArray(parsed.facts)
              ? parsed.facts.filter(Boolean).slice(0, 8)
              : prev.facts || [],
          }
        : {
            userName: cleanMemStr(parsed.userName, prev.userName),
            currentRole: cleanMemStr(parsed.currentRole, prev.currentRole),
            previousRole: cleanMemStr(parsed.previousRole, prev.previousRole),
            preferredVoice:
              parsed.preferredVoice === 'female' || parsed.preferredVoice === 'male'
                ? parsed.preferredVoice
                : prev.preferredVoice,
            projects: Array.isArray(parsed.projects)
              ? parsed.projects.filter(Boolean).slice(0, 5)
              : prev.projects || [],
            facts: Array.isArray(parsed.facts)
              ? parsed.facts.filter(Boolean).slice(0, 8)
              : prev.facts || [],
          };
      res.json({ memory: nextMemory });
    } catch {
      res.json({ memory: prev });
    }
  });

  // Multi-agent Voice Swarm (Gemini TTS -> Edge Neural Pool -> Google Mirrors)
  app.post('/api/tts', requireAuth, async (req, res) => {
    const body = req.body as TtsRequestBody;
    const rawText = (body?.text || '').trim();

    if (!rawText) {
      res.status(400).json({ error: 'Aucun texte à convertir en audio.' });
      return;
    }

    const spokenText = cleanTextForSpeech(rawText);
    if (!spokenText) {
      res.status(400).json({ error: 'Texte vide après nettoyage.' });
      return;
    }

    try {
      const result = await synthesizeWithVoiceSwarm({
        text: spokenText,
        preferredVoice: body.preferredVoice,
        currentRole: body.currentRole,
        getGeminiClient: getBetaAiClient,
      });

      res.json({
        audioBase64: result.audioBase64,
        mimeType: result.mimeType,
        voiceName: result.voiceName,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Erreur lors de la génération vocale.';
      res.status(500).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build introuvable.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
