import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {createServer as createViteServer} from 'vite';
import {
  generateSessionToken,
  hashPassword,
  requireAuth,
  verifyPassword,
} from './server/auth.ts';
import type {AuthenticatedRequest} from './server/auth.ts';
import {
  analyzeIncidentWithGemini,
  runAgentChatWithGemini,
} from './server/gemini.ts';
import {
  getBankIdForUser,
  getHindsightConfig,
  recallFromHindsight,
  reflectWithHindsight,
  retainIncidentInHindsight,
} from './server/hindsight.ts';
import {
  appendConversationMessages,
  createConversationForUser,
  createIncidentForUser,
  createSession,
  createUser,
  deleteSession,
  findUserByEmail,
  getConversationForUser,
  getDashboardStatsForUser,
  getIncidentForUser,
  listConversationsForUser,
  listIncidentsForUser,
  listMemoryEventsForUser,
  recordMemoryEvent,
  resolveIncidentForUser,
  saveIncidentAnalysisForUser,
  seedExampleIncidentsForUser,
  toPublicUser,
  updateIncidentStatusForUser,
} from './server/store.ts';
import type {ChatMessage, IncidentSeverity, IncidentStatus} from './src/types.ts';

const VALID_SEVERITIES = new Set<IncidentSeverity>(['critical', 'high', 'medium', 'low']);
const VALID_OPEN_STATUSES = new Set<IncidentStatus>(['open', 'investigating']);

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function asTrimmedString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function toIsoDateOrNow(value: unknown): string {
  if (typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return new Date().toISOString();
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return fallback;
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({limit: '1mb'}));

  // --- Auth routes ---
  app.post('/api/auth/register', (req, res) => {
    const name = asTrimmedString(req.body?.name, 80);
    const email = asTrimmedString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2) {
      res.status(400).json({error: 'Full name must be at least 2 characters.'});
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({error: 'Please enter a valid work email address.'});
      return;
    }
    if (password.length < 6) {
      res.status(400).json({error: 'Password must be at least 6 characters.'});
      return;
    }
    if (findUserByEmail(email)) {
      res.status(409).json({error: 'An account with this email already exists.'});
      return;
    }

    const {salt, hash} = hashPassword(password);
    const user = createUser({name, email, passwordSalt: salt, passwordHash: hash});
    const {token, tokenHash} = generateSessionToken();
    createSession(tokenHash, user.id);

    res.status(201).json({token, user: toPublicUser(user)});
  });

  app.post('/api/auth/login', (req, res) => {
    const email = asTrimmedString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({error: 'Email and password are required.'});
      return;
    }

    const user = findUserByEmail(email);
    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({error: 'Invalid email or password.'});
      return;
    }

    const {token, tokenHash} = generateSessionToken();
    createSession(tokenHash, user.id);

    res.json({token, user: toPublicUser(user)});
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.tokenHash) {
      deleteSession(req.tokenHash);
    }
    res.json({ok: true});
  });

  // --- Stats ---
  app.get('/api/stats', requireAuth, (req: AuthenticatedRequest, res) => {
    const stats = getDashboardStatsForUser(req.user!.id);
    res.json(stats);
  });

  // --- Incidents ---
  app.get('/api/incidents', requireAuth, (req: AuthenticatedRequest, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const statusParam = typeof req.query.status === 'string' ? req.query.status : 'all';
    const severityParam = typeof req.query.severity === 'string' ? req.query.severity : 'all';
    const categoryParam = typeof req.query.category === 'string' ? req.query.category : 'all';

    const status =
      statusParam === 'open' || statusParam === 'investigating' || statusParam === 'resolved'
        ? statusParam
        : 'all';
    const severity =
      severityParam === 'critical' ||
      severityParam === 'high' ||
      severityParam === 'medium' ||
      severityParam === 'low'
        ? severityParam
        : 'all';

    const incidents = listIncidentsForUser(req.user!.id, {
      search,
      status,
      severity,
      category: categoryParam,
    });
    res.json({incidents});
  });

  app.post('/api/incidents/seed-examples', requireAuth, async (req: AuthenticatedRequest, res) => {
    const existing = listIncidentsForUser(req.user!.id);
    if (existing.length > 0) {
      res.status(409).json({
        error: 'Example incidents can only be loaded into an empty workspace.',
      });
      return;
    }

    const incidents = seedExampleIncidentsForUser(req.user!);
    let syncedCount = 0;
    for (const inc of incidents) {
      const retained = await retainIncidentInHindsight(req.user!.id, inc, 'resolved');
      if (retained.ok) syncedCount += 1;
    }
    recordMemoryEvent(req.user!.id, {
      operation: 'retain',
      status: getHindsightConfig().configured
        ? syncedCount === incidents.length
          ? 'ok'
          : 'error'
        : 'skipped',
      summary: `Seeded ${incidents.length} realistic production incidents`,
      detail: getHindsightConfig().configured
        ? `Retained ${syncedCount}/${incidents.length} incidents into Hindsight bank ${getBankIdForUser(req.user!.id)}.`
        : 'Saved locally. Add HINDSIGHT_API_KEY in Settings > Secrets to sync to Hindsight Cloud.',
    });
    res.status(201).json({incidents});
  });

  app.post('/api/incidents', requireAuth, async (req: AuthenticatedRequest, res) => {
    const title = asTrimmedString(req.body?.title, 200);
    const description = asTrimmedString(req.body?.description, 8000);
    const errorMessage = asTrimmedString(req.body?.errorMessage, 4000);
    const technology = asTrimmedString(req.body?.technology, 240);
    const category = asTrimmedString(req.body?.category, 80) || 'Database';
    const rawSeverity = asTrimmedString(req.body?.severity, 20).toLowerCase() as IncidentSeverity;
    const severity: IncidentSeverity = VALID_SEVERITIES.has(rawSeverity) ? rawSeverity : 'high';
    const logs = asTrimmedString(req.body?.logs, 12000);
    const occurredAt = toIsoDateOrNow(req.body?.occurredAt);

    if (title.length < 3) {
      res.status(400).json({error: 'Incident title must be at least 3 characters.'});
      return;
    }
    if (description.length < 5) {
      res.status(400).json({error: 'Please provide a brief incident description.'});
      return;
    }
    if (technology.length < 2) {
      res.status(400).json({error: 'Please specify the affected technology or stack.'});
      return;
    }

    const incident = createIncidentForUser(req.user!.id, {
      title,
      description,
      errorMessage,
      technology,
      category,
      severity,
      logs,
      occurredAt,
    });
    const retainResult = await retainIncidentInHindsight(req.user!.id, incident, 'reported');
    recordMemoryEvent(req.user!.id, {
      operation: 'retain',
      status: retainResult.skipped ? 'skipped' : retainResult.ok ? 'ok' : 'error',
      summary: `Retain ${incident.incidentCode} (${incident.title})`,
      detail: retainResult.skipped
        ? 'Hindsight key not set yet; incident saved in local workspace store.'
        : retainResult.ok
          ? `Stored in Hindsight bank ${retainResult.bankId}.`
          : retainResult.error || 'Hindsight retain failed.',
    });
    res.status(201).json({incident});
  });

  app.get('/api/incidents/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const incident = getIncidentForUser(req.user!.id, req.params.id);
    if (!incident) {
      res.status(404).json({error: 'Incident not found.'});
      return;
    }
    res.json({incident});
  });

  app.patch('/api/incidents/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const status = asTrimmedString(req.body?.status, 30) as IncidentStatus;
    if (!VALID_OPEN_STATUSES.has(status)) {
      res.status(400).json({
        error: 'Status must be open or investigating. Use the resolve workflow to mark resolved.',
      });
      return;
    }

    const updated = updateIncidentStatusForUser(req.user!.id, req.params.id, status);
    if (!updated) {
      res.status(404).json({error: 'Incident not found.'});
      return;
    }
    res.json({incident: updated});
  });

  app.post('/api/incidents/:id/analyze', requireAuth, async (req: AuthenticatedRequest, res) => {
    const incident = getIncidentForUser(req.user!.id, req.params.id);
    if (!incident) {
      res.status(404).json({error: 'Incident not found.'});
      return;
    }

    try {
      const candidates = listIncidentsForUser(req.user!.id);
      const recallQuery = `${incident.title} ${incident.technology} ${incident.errorMessage} ${incident.description}`;
      const recalled = await recallFromHindsight(req.user!.id, recallQuery);
      recordMemoryEvent(req.user!.id, {
        operation: 'recall',
        status: recalled.skipped ? 'skipped' : recalled.ok ? 'ok' : 'error',
        summary: `Recall context for ${incident.incidentCode}`,
        detail: recalled.skipped
          ? 'Hindsight key not set yet; used local workspace retrieval.'
          : recalled.ok
            ? `Retrieved ${recalled.items.length} memories from bank ${recalled.bankId}.`
            : recalled.error || 'Hindsight recall failed.',
      });
      const analysis = await analyzeIncidentWithGemini(incident, candidates, recalled.items);
      const updated = saveIncidentAnalysisForUser(req.user!.id, incident.id, analysis);
      res.json({incident: updated, analysis});
    } catch (err) {
      res.status(502).json({
        error: extractErrorMessage(err, 'Failed to run Gemini incident analysis.'),
      });
    }
  });

  app.post('/api/incidents/:id/resolve', requireAuth, async (req: AuthenticatedRequest, res) => {
    const rootCause = asTrimmedString(req.body?.rootCause, 4000);
    const resolution = asTrimmedString(req.body?.resolution, 4000);
    const resolutionNotes = asTrimmedString(req.body?.resolutionNotes, 2000);
    const resolvedAt = toIsoDateOrNow(req.body?.resolvedAt);

    if (rootCause.length < 5) {
      res.status(400).json({error: 'Please enter the confirmed root cause (min 5 characters).'});
      return;
    }
    if (resolution.length < 5) {
      res.status(400).json({error: 'Please describe the applied resolution (min 5 characters).'});
      return;
    }

    const updated = resolveIncidentForUser(req.user!.id, req.params.id, {
      rootCause,
      resolution,
      resolutionNotes,
      resolvedAt,
      resolvedBy: req.user!.name,
    });
    if (!updated) {
      res.status(404).json({error: 'Incident not found.'});
      return;
    }
    const retainResult = await retainIncidentInHindsight(req.user!.id, updated, 'resolved');
    recordMemoryEvent(req.user!.id, {
      operation: 'retain',
      status: retainResult.skipped ? 'skipped' : retainResult.ok ? 'ok' : 'error',
      summary: `Retain verified fix for ${updated.incidentCode}`,
      detail: retainResult.skipped
        ? 'Hindsight key not set yet; verified resolution saved locally.'
        : retainResult.ok
          ? `Verified root cause & resolution retained in bank ${retainResult.bankId}.`
          : retainResult.error || 'Hindsight retain failed.',
    });
    res.json({incident: updated});
  });

  // --- Hindsight Memory & Learning Curve ---
  app.get('/api/memory', requireAuth, (req: AuthenticatedRequest, res) => {
    const cfg = getHindsightConfig();
    const incidents = listIncidentsForUser(req.user!.id);
    const resolvedIncidents = incidents.filter((inc) => inc.status === 'resolved').length;
    const learningStage =
      resolvedIncidents >= 6
        ? 'pattern_aware'
        : resolvedIncidents >= 2
          ? 'building_memory'
          : 'cold_start';

    res.json({
      configured: cfg.configured,
      apiUrl: cfg.apiUrl,
      bankId: getBankIdForUser(req.user!.id),
      totalIncidents: incidents.length,
      resolvedIncidents,
      learningStage,
      recentEvents: listMemoryEventsForUser(req.user!.id),
    });
  });

  app.post('/api/memory/sync', requireAuth, async (req: AuthenticatedRequest, res) => {
    const cfg = getHindsightConfig();
    if (!cfg.configured) {
      res.status(400).json({
        error:
          'Hindsight Cloud is not connected yet. Add HINDSIGHT_API_URL and HINDSIGHT_API_KEY in Settings > Secrets first.',
      });
      return;
    }

    const incidents = listIncidentsForUser(req.user!.id);
    let synced = 0;
    let firstError: string | undefined;
    for (const inc of incidents) {
      const eventType = inc.status === 'resolved' && inc.resolution ? 'resolved' : 'reported';
      const result = await retainIncidentInHindsight(req.user!.id, inc, eventType);
      if (result.ok) {
        synced += 1;
      } else if (!firstError && result.error) {
        firstError = result.error;
      }
    }

    const status = synced === incidents.length ? 'ok' : 'error';
    recordMemoryEvent(req.user!.id, {
      operation: 'retain',
      status,
      summary: `Synced ${synced}/${incidents.length} incidents to Hindsight Cloud`,
      detail: firstError ?? `All workspace records retained in bank ${getBankIdForUser(req.user!.id)}.`,
    });

    if (firstError && synced === 0) {
      res.status(502).json({error: firstError});
      return;
    }

    res.json({synced, total: incidents.length, bankId: getBankIdForUser(req.user!.id)});
  });

  app.post('/api/memory/reflect', requireAuth, async (req: AuthenticatedRequest, res) => {
    const query = asTrimmedString(req.body?.query, 2000);
    if (query.length < 4) {
      res.status(400).json({error: 'Please enter a reflection question.'});
      return;
    }

    try {
      const result = await reflectWithHindsight(req.user!.id, query);
      recordMemoryEvent(req.user!.id, {
        operation: 'reflect',
        status: 'ok',
        summary: `Reflect: ${query.slice(0, 60)}`,
        detail: `Synthesized using ${result.basedOnCount} recalled memories/models in bank ${result.bankId}.`,
      });
      res.json(result);
    } catch (err) {
      const message = extractErrorMessage(err, 'Failed to run Hindsight reflection.');
      recordMemoryEvent(req.user!.id, {
        operation: 'reflect',
        status: getHindsightConfig().configured ? 'error' : 'skipped',
        summary: `Reflect: ${query.slice(0, 60)}`,
        detail: message,
      });
      res.status(getHindsightConfig().configured ? 502 : 400).json({error: message});
    }
  });

  // --- Agent Conversations ---
  app.get('/api/conversations', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({conversations: listConversationsForUser(req.user!.id)});
  });

  app.post('/api/conversations', requireAuth, (req: AuthenticatedRequest, res) => {
    const title = asTrimmedString(req.body?.title, 120) || 'New Investigation';
    const rawIncidentId =
      typeof req.body?.incidentId === 'string' && req.body.incidentId.trim().length > 0
        ? req.body.incidentId.trim()
        : null;

    if (rawIncidentId && !getIncidentForUser(req.user!.id, rawIncidentId)) {
      res.status(404).json({error: 'Attached incident not found.'});
      return;
    }

    const conversation = createConversationForUser(req.user!.id, {
      title,
      incidentId: rawIncidentId,
    });
    res.status(201).json({conversation});
  });

  app.post(
    '/api/conversations/:id/messages',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const conversation = getConversationForUser(req.user!.id, req.params.id);
      if (!conversation) {
        res.status(404).json({error: 'Conversation not found.'});
        return;
      }

      const content = asTrimmedString(req.body?.content, 4000);
      if (!content) {
        res.status(400).json({error: 'Message cannot be empty.'});
        return;
      }

      const incidentIdOverride =
        req.body?.incidentId === null
          ? null
          : typeof req.body?.incidentId === 'string' && req.body.incidentId.trim().length > 0
            ? req.body.incidentId.trim()
            : conversation.incidentId;

      const activeIncident = incidentIdOverride
        ? getIncidentForUser(req.user!.id, incidentIdOverride)
        : undefined;

      if (incidentIdOverride && !activeIncident) {
        res.status(404).json({error: 'Attached incident not found.'});
        return;
      }

      try {
        const allIncidents = listIncidentsForUser(req.user!.id);
        const recalled = await recallFromHindsight(
          req.user!.id,
          `${content} ${activeIncident?.title ?? ''} ${activeIncident?.technology ?? ''}`,
        );
        const aiResult = await runAgentChatWithGemini({
          history: conversation.messages,
          userMessage: content,
          allIncidents,
          activeIncident,
          hindsightMemories: recalled.items,
        });
        recordMemoryEvent(req.user!.id, {
          operation: 'recall',
          status: recalled.skipped ? 'skipped' : recalled.ok ? 'ok' : 'error',
          summary: `Agent chat recall (${conversation.title.slice(0, 40)})`,
          detail: recalled.skipped
            ? 'Hindsight key not set yet; grounded chat using local workspace records.'
            : recalled.ok
              ? `Retrieved ${recalled.items.length} Hindsight memories.`
              : recalled.error || 'Hindsight recall failed.',
        });

        const now = new Date().toISOString();
        const userMessage: ChatMessage = {
          id: crypto.randomUUID(),
          role: 'user',
          content,
          createdAt: now,
        };
        const assistantMessage: ChatMessage = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: aiResult.content,
          createdAt: new Date().toISOString(),
          referencedIncidents: aiResult.referencedIncidents,
        };

        const shouldUpdateTitle = conversation.messages.length === 0;
        const nextTitle = shouldUpdateTitle
          ? content.length > 52
            ? `${content.slice(0, 49)}...`
            : content
          : undefined;

        const updated = appendConversationMessages(
          req.user!.id,
          conversation.id,
          [userMessage, assistantMessage],
          nextTitle,
          incidentIdOverride,
        );

        res.json({conversation: updated, message: assistantMessage});
      } catch (err) {
        res.status(502).json({
          error: extractErrorMessage(err, 'Failed to generate AI agent response.'),
        });
      }
    },
  );

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({error: 'API endpoint not found.'});
  });

  // Frontend serving (Vite dev middleware or built dist/)
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`IncidentIQ server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start IncidentIQ server:', err);
  process.exit(1);
});
