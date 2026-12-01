import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const MAX_WORK_APPS = 2;

const WORK_ENV_ROOT = path.resolve(__dirname, '..', '.work-env');
const APPS_ROOT = path.resolve(WORK_ENV_ROOT, 'apps');
const APPS_REGISTRY_PATH = path.resolve(APPS_ROOT, 'registry.json');
const CONNECTORS_REGISTRY_PATH = path.resolve(WORK_ENV_ROOT, 'connectors.json');

export type WorkConnectorProvider =
  | 'gmail'
  | 'drive'
  | 'calendar'
  | 'docs'
  | 'sheets'
  | 'tasks'
  | 'email_webhook'
  | 'custom_webhook';

export interface WorkConnectorRecord {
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

export interface WorkEnvironmentAppRecord {
  id: string;
  name: string;
  description: string;
  sourceType: 'catalog' | 'url';
  sourceUrl?: string;
  version: string;
  kind: 'html' | 'text';
  entryFile: string;
  sizeBytes: number;
  installedAt: number;
}

export interface CatalogAppDefinition {
  id: string;
  name: string;
  description: string;
  version: string;
  category: string;
  kind: 'html' | 'text';
  entryFile: string;
  content: string;
}

export const WORK_APP_CATALOG: CatalogAppDefinition[] = [
  {
    id: 'invoice-doc-studio',
    name: 'Studio Devis & Factures',
    description: 'Générateur local de devis, factures et reçus imprimables dans l’environnement Work.',
    version: '1.0.0',
    category: 'Bureautique',
    kind: 'html',
    entryFile: 'index.html',
    content: `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>Studio Devis & Factures</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 20px; background: #141414; color: #ececec; }
  .card { background: #1f1f1f; border: 1px solid rgba(255,255,255,0.1); border-radius: 12px; padding: 16px; max-width: 680px; margin: 0 auto; }
  h1 { font-size: 18px; margin: 0 0 12px; color: #d97757; }
  label { display: block; font-size: 12px; color: #a8a8a8; margin-top: 10px; }
  input, textarea { width: 100%; box-sizing: border-box; margin-top: 4px; padding: 8px 10px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.12); background: #121212; color: #fff; font-size: 13px; }
  .row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  button { margin-top: 14px; padding: 9px 14px; border: 0; border-radius: 8px; background: #d97757; color: #fff; font-weight: 600; cursor: pointer; }
  pre { margin-top: 14px; padding: 12px; border-radius: 8px; background: #101010; border: 1px solid rgba(255,255,255,0.08); white-space: pre-wrap; font-size: 12.5px; }
</style>
</head>
<body>
  <div class="card">
    <h1>Studio Devis & Factures — Horizon Work</h1>
    <div class="row">
      <div><label>Émetteur</label><input id="sender" value="Mon Entreprise" /></div>
      <div><label>Client</label><input id="client" value="Client Pro" /></div>
    </div>
    <div class="row">
      <div><label>Prestation</label><input id="item" value="Accompagnement & Automatisation" /></div>
      <div><label>Montant TTC (€)</label><input id="amount" type="number" value="490" /></div>
    </div>
    <label>Notes</label>
    <textarea id="notes" rows="2">Paiement sous 7 jours.</textarea>
    <button onclick="renderDoc()">Générer le récapitulatif</button>
    <pre id="out"></pre>
  </div>
  <script>
    function renderDoc() {
      const s = document.getElementById('sender').value;
      const c = document.getElementById('client').value;
      const i = document.getElementById('item').value;
      const a = document.getElementById('amount').value;
      const n = document.getElementById('notes').value;
      document.getElementById('out').textContent =
        'DEVIS / FACTURE\\n' +
        'De : ' + s + '\\nPour : ' + c + '\\n' +
        'Prestation : ' + i + '\\nTotal TTC : ' + a + ' €\\n' +
        'Note : ' + n;
    }
    renderDoc();
  </script>
</body>
</html>`,
  },
  {
    id: 'csv-table-analyzer',
    name: 'Analyseur CSV & Prospects',
    description: 'Application d’analyse rapide de listes CSV (clients, e-mails, montants) avec comptage automatique.',
    version: '1.0.0',
    category: 'Données',
    kind: 'html',
    entryFile: 'index.html',
    content: `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>Analyseur CSV & Prospects</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 20px; background: #141414; color: #ececec; }
  .card { background: #1f1f1f; border: 1px solid rgba(255,255,255,0.1); border-radius: 12px; padding: 16px; max-width: 700px; margin: 0 auto; }
  h1 { font-size: 18px; margin: 0 0 10px; color: #d97757; }
  textarea { width: 100%; box-sizing: border-box; padding: 10px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.12); background: #121212; color: #fff; font-family: monospace; font-size: 12px; }
  button { margin-top: 10px; padding: 8px 14px; border: 0; border-radius: 8px; background: #d97757; color: #fff; font-weight: 600; cursor: pointer; }
  .stats { margin-top: 12px; font-size: 13px; color: #d4d4d4; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12px; }
  th, td { border: 1px solid rgba(255,255,255,0.1); padding: 6px 8px; text-align: left; }
  th { background: #262626; }
</style>
</head>
<body>
  <div class="card">
    <h1>Analyseur CSV & Prospects</h1>
    <textarea id="csv" rows="5">nom,email,statut
Camille,camille@exemple.fr,chaud
Lucas,lucas@exemple.fr,à relancer
Nadia,nadia@exemple.fr,client</textarea>
    <button onclick="parseCsv()">Analyser le tableau</button>
    <div id="stats" class="stats"></div>
    <div id="tableWrap"></div>
  </div>
  <script>
    function escapeHtml(v) {
      return String(v).replace(/[&<>"']/g, (ch) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
    }
    function parseCsv() {
      const lines = document.getElementById('csv').value.trim().split(/\\r?\\n/).filter(Boolean);
      if (!lines.length) return;
      const rows = lines.map((l) => l.split(',').map((c) => c.trim()));
      document.getElementById('stats').textContent = 'Lignes détectées : ' + Math.max(0, rows.length - 1);
      const html = '<table><thead><tr>' + rows[0].map((h) => '<th>' + escapeHtml(h) + '</th>').join('') +
        '</tr></thead><tbody>' +
        rows.slice(1).map((r) => '<tr>' + r.map((c) => '<td>' + escapeHtml(c) + '</td>').join('') + '</tr>').join('') +
        '</tbody></table>';
      document.getElementById('tableWrap').innerHTML = html;
    }
    parseCsv();
  </script>
</body>
</html>`,
  },
  {
    id: 'rss-web-reader',
    name: 'Veille RSS & Flux Web',
    description: 'Utilitaire de surveillance de flux RSS/Atom publics et résumés rapides pour vos agents.',
    version: '1.0.0',
    category: 'Veille',
    kind: 'html',
    entryFile: 'index.html',
    content: `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>Veille RSS & Flux Web</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 20px; background: #141414; color: #ececec; }
  .card { background: #1f1f1f; border: 1px solid rgba(255,255,255,0.1); border-radius: 12px; padding: 16px; max-width: 680px; margin: 0 auto; }
  h1 { font-size: 18px; margin: 0 0 8px; color: #d97757; }
  p { font-size: 13px; color: #b8b8b8; line-height: 1.5; }
  code { background: #121212; padding: 2px 6px; border-radius: 4px; color: #fff; }
</style>
</head>
<body>
  <div class="card">
    <h1>Veille RSS & Flux Web</h1>
    <p>Application active dans votre environnement Horizon Work. Demandez directement à Horizon Work d’inspecter un flux RSS ou une page publique avec <code>visitWebPage</code> pour résumer l’actualité ou enregistrer un rapport dans votre Dossier.</p>
  </div>
</body>
</html>`,
  },
  {
    id: 'webhook-inspector',
    name: 'Testeur Webhook & Payloads',
    description: 'Formateur et simulateur de payloads JSON pour relier Gmail, Drive, Make ou Zapier.',
    version: '1.0.0',
    category: 'Connecteurs',
    kind: 'html',
    entryFile: 'index.html',
    content: `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>Testeur Webhook & Payloads</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 20px; background: #141414; color: #ececec; }
  .card { background: #1f1f1f; border: 1px solid rgba(255,255,255,0.1); border-radius: 12px; padding: 16px; max-width: 680px; margin: 0 auto; }
  h1 { font-size: 18px; margin: 0 0 10px; color: #d97757; }
  textarea { width: 100%; box-sizing: border-box; padding: 10px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.12); background: #121212; color: #fff; font-family: monospace; font-size: 12px; }
  button { margin-top: 10px; padding: 8px 14px; border: 0; border-radius: 8px; background: #d97757; color: #fff; font-weight: 600; cursor: pointer; }
  pre { margin-top: 12px; padding: 10px; border-radius: 8px; background: #101010; font-size: 12px; overflow: auto; }
</style>
</head>
<body>
  <div class="card">
    <h1>Testeur Webhook & Payloads JSON</h1>
    <textarea id="raw" rows="5">{"event":"send_email","to":"client@exemple.fr","subject":"Suivi","body":"Bonjour !"}</textarea>
    <button onclick="fmt()">Valider & Formater</button>
    <pre id="res"></pre>
  </div>
  <script>
    function fmt() {
      const el = document.getElementById('res');
      try {
        const parsed = JSON.parse(document.getElementById('raw').value);
        el.textContent = 'JSON valide :\\n' + JSON.stringify(parsed, null, 2);
      } catch (e) {
        el.textContent = 'Erreur JSON : ' + e.message;
      }
    }
    fmt();
  </script>
</body>
</html>`,
  },
];

function ensureDirs(): void {
  fs.mkdirSync(APPS_ROOT, { recursive: true });
}

export function isBlockedExternalHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !h ||
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.startsWith('fc') ||
    h.startsWith('fd') ||
    h.startsWith('fe80') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === 'metadata.google.internal'
  ) {
    return true;
  }
  if (/^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) {
    return true;
  }
  return false;
}

export function validatePublicHttpsUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'URL invalide.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Seules les URLs HTTPS publiques sont autorisées.' };
  }
  if (isBlockedExternalHost(parsed.hostname)) {
    return { ok: false, error: 'Hôte local ou privé interdit.' };
  }
  return { ok: true, url: parsed };
}

function sanitizeSafeAppId(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || `app-${Date.now().toString(36)}`;
}

function resolveConfinedAppDir(appId: string): string {
  const safeId = sanitizeSafeAppId(appId);
  const resolved = path.resolve(APPS_ROOT, safeId);
  if (!resolved.startsWith(APPS_ROOT + path.sep)) {
    throw new Error('Chemin d’application non autorisé.');
  }
  return resolved;
}

function resolveConfinedAppFile(appId: string, fileName: string): string {
  const appDir = resolveConfinedAppDir(appId);
  const safeFile = path.basename(fileName || 'index.html');
  const resolved = path.resolve(appDir, safeFile);
  if (!resolved.startsWith(appDir + path.sep)) {
    throw new Error('Chemin de fichier non autorisé.');
  }
  return resolved;
}

export function listInstalledWorkApps(): WorkEnvironmentAppRecord[] {
  ensureDirs();
  if (!fs.existsSync(APPS_REGISTRY_PATH)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(APPS_REGISTRY_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WorkEnvironmentAppRecord[]) : [];
  } catch {
    return [];
  }
}

function saveInstalledWorkApps(apps: WorkEnvironmentAppRecord[]): void {
  ensureDirs();
  fs.writeFileSync(APPS_REGISTRY_PATH, JSON.stringify(apps, null, 2), 'utf8');
}

export async function installWorkApp(params: {
  catalogId?: string;
  url?: string;
  name?: string;
  description?: string;
}): Promise<{ ok: true; app: WorkEnvironmentAppRecord; installedCount: number } | { ok: false; status: number; error: string }> {
  ensureDirs();
  const current = listInstalledWorkApps();

  if (params.catalogId) {
    const catalogItem = WORK_APP_CATALOG.find((c) => c.id === params.catalogId);
    if (!catalogItem) {
      return { ok: false, status: 404, error: 'Application introuvable dans le catalogue.' };
    }
    const existing = current.find((a) => a.id === catalogItem.id);
    if (existing) {
      return { ok: true, app: existing, installedCount: current.length };
    }
    if (current.length >= MAX_WORK_APPS) {
      return {
        ok: false,
        status: 409,
        error: `Limite atteinte (${MAX_WORK_APPS}/${MAX_WORK_APPS}) : Horizon Work ne peut télécharger que ${MAX_WORK_APPS} applications maximum dans son environnement. Désinstallez-en une d’abord.`,
      };
    }

    const appDir = resolveConfinedAppDir(catalogItem.id);
    fs.mkdirSync(appDir, { recursive: true });
    const entryPath = resolveConfinedAppFile(catalogItem.id, catalogItem.entryFile);
    fs.writeFileSync(entryPath, catalogItem.content, 'utf8');

    const record: WorkEnvironmentAppRecord = {
      id: catalogItem.id,
      name: catalogItem.name,
      description: catalogItem.description,
      sourceType: 'catalog',
      version: catalogItem.version,
      kind: catalogItem.kind,
      entryFile: catalogItem.entryFile,
      sizeBytes: Buffer.byteLength(catalogItem.content, 'utf8'),
      installedAt: Date.now(),
    };
    const next = [record, ...current];
    saveInstalledWorkApps(next);
    return { ok: true, app: record, installedCount: next.length };
  }

  if (params.url) {
    if (current.length >= MAX_WORK_APPS) {
      return {
        ok: false,
        status: 409,
        error: `Limite atteinte (${MAX_WORK_APPS}/${MAX_WORK_APPS}) : Horizon Work ne peut télécharger que ${MAX_WORK_APPS} applications maximum dans son environnement. Désinstallez-en une d’abord.`,
      };
    }

    const check = validatePublicHttpsUrl(params.url);
    if (!check.ok) {
      return { ok: false, status: 400, error: check.error };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    let contentText = '';
    let contentType = '';
    let finalUrl = check.url.toString();

    try {
      const resp = await fetch(check.url.toString(), {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent': 'Horizon-Work-Env/1.0',
          Accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.8',
        },
      });

      finalUrl = resp.url || check.url.toString();
      const finalCheck = validatePublicHttpsUrl(finalUrl);
      if (!finalCheck.ok) {
        return { ok: false, status: 400, error: 'Redirection vers un hôte non autorisé.' };
      }

      if (!resp.ok) {
        return { ok: false, status: 502, error: `Téléchargement impossible (HTTP ${resp.status}).` };
      }

      contentType = (resp.headers.get('content-type') || '').toLowerCase();
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.byteLength > 1024 * 1024) {
        return { ok: false, status: 413, error: 'Fichier trop volumineux (limite 1 Mo par application).' };
      }
      contentText = buf.toString('utf8');
    } catch (err: unknown) {
      return {
        ok: false,
        status: 502,
        error: err instanceof Error ? err.message : 'Échec du téléchargement.',
      };
    } finally {
      clearTimeout(timer);
    }

    const isHtml = contentType.includes('text/html') || /^\s*<!doctype\s+html/i.test(contentText);
    const derivedName =
      (params.name || '').trim() ||
      path.basename(check.url.pathname) ||
      check.url.hostname;
    const baseId = sanitizeSafeAppId(derivedName);
    const uniqueId = current.some((a) => a.id === baseId)
      ? `${baseId}-${Date.now().toString(36).slice(-4)}`
      : baseId;
    const entryFile = isHtml ? 'index.html' : 'app.txt';

    const appDir = resolveConfinedAppDir(uniqueId);
    fs.mkdirSync(appDir, { recursive: true });
    const entryPath = resolveConfinedAppFile(uniqueId, entryFile);
    fs.writeFileSync(entryPath, contentText, 'utf8');

    const record: WorkEnvironmentAppRecord = {
      id: uniqueId,
      name: derivedName.slice(0, 80),
      description: (params.description || `Application téléchargée depuis ${check.url.hostname}`).slice(0, 200),
      sourceType: 'url',
      sourceUrl: finalUrl,
      version: '1.0.0',
      kind: isHtml ? 'html' : 'text',
      entryFile,
      sizeBytes: Buffer.byteLength(contentText, 'utf8'),
      installedAt: Date.now(),
    };
    const next = [record, ...current];
    saveInstalledWorkApps(next);
    return { ok: true, app: record, installedCount: next.length };
  }

  return { ok: false, status: 400, error: 'Fournissez un identifiant catalogue ou une URL HTTPS.' };
}

export function readInstalledWorkAppContent(appId: string): { app: WorkEnvironmentAppRecord; content: string } | null {
  const apps = listInstalledWorkApps();
  const app = apps.find((a) => a.id === appId);
  if (!app) return null;
  try {
    const filePath = resolveConfinedAppFile(app.id, app.entryFile);
    if (!fs.existsSync(filePath)) return null;
    const content = fs.readFileSync(filePath, 'utf8');
    return { app, content };
  } catch {
    return null;
  }
}

export function uninstallWorkApp(appId: string): { ok: boolean; apps: WorkEnvironmentAppRecord[] } {
  const apps = listInstalledWorkApps();
  const target = apps.find((a) => a.id === appId);
  if (!target) {
    return { ok: false, apps };
  }
  try {
    const appDir = resolveConfinedAppDir(target.id);
    if (fs.existsSync(appDir)) {
      fs.rmSync(appDir, { recursive: true, force: true });
    }
  } catch {
    // Ignore cleanup errors
  }
  const next = apps.filter((a) => a.id !== appId);
  saveInstalledWorkApps(next);
  return { ok: true, apps: next };
}

export function listWorkConnectors(): WorkConnectorRecord[] {
  ensureDirs();
  if (!fs.existsSync(CONNECTORS_REGISTRY_PATH)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(CONNECTORS_REGISTRY_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WorkConnectorRecord[]) : [];
  } catch {
    return [];
  }
}

function saveWorkConnectors(list: WorkConnectorRecord[]): void {
  ensureDirs();
  fs.writeFileSync(CONNECTORS_REGISTRY_PATH, JSON.stringify(list, null, 2), 'utf8');
}

export function upsertWorkConnector(input: {
  id?: string;
  provider: WorkConnectorProvider;
  label: string;
  accountEmail?: string;
  webhookUrl?: string;
  icsUrl?: string;
}): { ok: true; connector: WorkConnectorRecord; connectors: WorkConnectorRecord[] } | { ok: false; error: string } {
  const cleanLabel = (input.label || '').trim();
  if (!cleanLabel) {
    return { ok: false, error: 'Nom du connecteur requis.' };
  }

  const cleanWebhook = (input.webhookUrl || '').trim();
  if (cleanWebhook) {
    const check = validatePublicHttpsUrl(cleanWebhook);
    if (!check.ok) {
      return { ok: false, error: `URL Webhook invalide : ${check.error}` };
    }
  }

  const cleanIcs = (input.icsUrl || '').trim();
  if (cleanIcs) {
    const check = validatePublicHttpsUrl(cleanIcs);
    if (!check.ok) {
      return { ok: false, error: `URL Agenda (.ics) invalide : ${check.error}` };
    }
  }

  if (!cleanWebhook && !cleanIcs && !(input.accountEmail || '').trim()) {
    return { ok: false, error: 'Renseignez une adresse e-mail, une URL Webhook HTTPS ou un lien Agenda (.ics).' };
  }

  const list = listWorkConnectors();
  const now = Date.now();
  const id = input.id || `conn_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const record: WorkConnectorRecord = {
    id,
    provider: input.provider,
    label: cleanLabel.slice(0, 80),
    accountEmail: (input.accountEmail || '').trim().slice(0, 120) || undefined,
    webhookUrl: cleanWebhook || undefined,
    icsUrl: cleanIcs || undefined,
    connected: Boolean(cleanWebhook || cleanIcs || (input.accountEmail || '').trim()),
    createdAt: now,
  };

  const existingIdx = list.findIndex((c) => c.id === id || c.provider === input.provider && c.label.toLowerCase() === cleanLabel.toLowerCase());
  let next: WorkConnectorRecord[];
  if (existingIdx >= 0) {
    next = [...list];
    next[existingIdx] = { ...list[existingIdx], ...record, id: list[existingIdx].id, createdAt: list[existingIdx].createdAt };
  } else {
    next = [record, ...list];
  }
  saveWorkConnectors(next);
  return { ok: true, connector: existingIdx >= 0 ? next[existingIdx] : record, connectors: next };
}

export function deleteWorkConnector(id: string): { ok: boolean; connectors: WorkConnectorRecord[] } {
  const list = listWorkConnectors();
  const next = list.filter((c) => c.id !== id);
  saveWorkConnectors(next);
  return { ok: next.length !== list.length, connectors: next };
}

export async function triggerWorkConnectorWebhook(params: {
  connectorId: string;
  action: string;
  recipient?: string;
  subject?: string;
  body: string;
}): Promise<{ ok: boolean; status?: number; message: string }> {
  const list = listWorkConnectors();
  const connector = list.find((c) => c.id === params.connectorId);
  if (!connector) {
    return { ok: false, message: 'Connecteur introuvable.' };
  }
  if (!connector.webhookUrl) {
    return {
      ok: false,
      message: `Le connecteur "${connector.label}" n’a pas encore d’URL Webhook HTTPS configurée pour l’envoi automatique.`,
    };
  }

  const check = validatePublicHttpsUrl(connector.webhookUrl);
  if (!check.ok) {
    return { ok: false, message: check.error };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(check.url.toString(), {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Horizon-Work-Connector/1.0',
      },
      body: JSON.stringify({
        source: 'Horizon Work',
        provider: connector.provider,
        connectorLabel: connector.label,
        accountEmail: connector.accountEmail || null,
        action: params.action || 'send',
        recipient: params.recipient || null,
        subject: params.subject || null,
        body: params.body,
        timestamp: new Date().toISOString(),
      }),
    });

    connector.lastTriggeredAt = Date.now();
    saveWorkConnectors(list);

    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status,
        message: `Le webhook "${connector.label}" a répondu HTTP ${resp.status}.`,
      };
    }
    return {
      ok: true,
      status: resp.status,
      message: `Action envoyée avec succès via "${connector.label}" (HTTP ${resp.status}).`,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Erreur réseau lors de l’appel du connecteur.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function readPublicCalendarIcs(connectorId: string): Promise<{
  ok: boolean;
  events?: Array<{ summary: string; start: string; end?: string }>;
  error?: string;
}> {
  const list = listWorkConnectors();
  const connector = list.find((c) => c.id === connectorId);
  if (!connector || !connector.icsUrl) {
    return { ok: false, error: 'Aucun lien Agenda (.ics) configuré sur ce connecteur.' };
  }

  const check = validatePublicHttpsUrl(connector.icsUrl);
  if (!check.ok) {
    return { ok: false, error: check.error };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(check.url.toString(), { signal: controller.signal });
    if (!resp.ok) {
      return { ok: false, error: `Impossible de lire l’agenda (HTTP ${resp.status}).` };
    }
    const text = (await resp.text()).slice(0, 500_000);
    const blocks = text.split('BEGIN:VEVENT').slice(1, 20);
    const events = blocks.map((blk) => {
      const summaryMatch = blk.match(/SUMMARY(?:;[^:]*)?:([^\r\n]+)/);
      const startMatch = blk.match(/DTSTART(?:;[^:]*)?:([^\r\n]+)/);
      const endMatch = blk.match(/DTEND(?:;[^:]*)?:([^\r\n]+)/);
      return {
        summary: (summaryMatch?.[1] || 'Événement').trim(),
        start: (startMatch?.[1] || '').trim(),
        end: endMatch?.[1]?.trim(),
      };
    });
    return { ok: true, events };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erreur lecture .ics' };
  } finally {
    clearTimeout(timer);
  }
}
