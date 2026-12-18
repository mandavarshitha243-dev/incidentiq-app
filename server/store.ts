import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AiAnalysis,
  ChatMessage,
  Conversation,
  DashboardStats,
  Incident,
  IncidentFilterParams,
  IncidentResolution,
  IncidentSeverity,
  IncidentStatus,
  MemoryTraceEvent,
  User,
} from '../src/types.ts';

export interface StoredUser extends User {
  passwordHash: string;
  passwordSalt: string;
}

export interface StoredSession {
  tokenHash: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

interface StoreData {
  users: StoredUser[];
  sessions: StoredSession[];
  incidents: Incident[];
  conversations: Conversation[];
  memoryEvents: MemoryTraceEvent[];
  incidentCounters: Record<string, number>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'incidentiq-store.json');

function emptyStore(): StoreData {
  return {
    users: [],
    sessions: [],
    incidents: [],
    conversations: [],
    memoryEvents: [],
    incidentCounters: {},
  };
}

let cachedStore: StoreData | null = null;

function ensureLoaded(): StoreData {
  if (cachedStore) {
    return cachedStore;
  }

  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      cachedStore = {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        incidents: Array.isArray(parsed.incidents) ? parsed.incidents : [],
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
        memoryEvents: Array.isArray(parsed.memoryEvents) ? parsed.memoryEvents : [],
        incidentCounters:
          parsed.incidentCounters && typeof parsed.incidentCounters === 'object'
            ? parsed.incidentCounters
            : {},
      };
      return cachedStore;
    }
  } catch (err) {
    console.error('Failed to read IncidentIQ store, initializing clean store:', err);
  }

  cachedStore = emptyStore();
  return cachedStore;
}

function persist(store: StoreData): void {
  fs.mkdirSync(DATA_DIR, {recursive: true});
  const tmpPath = `${STORE_PATH}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

export function toPublicUser(user: StoredUser): User {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}

export function findUserByEmail(email: string): StoredUser | undefined {
  const normalized = email.trim().toLowerCase();
  return ensureLoaded().users.find((u) => u.email.toLowerCase() === normalized);
}

export function findUserById(userId: string): StoredUser | undefined {
  return ensureLoaded().users.find((u) => u.id === userId);
}

export function createUser(input: {
  name: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
}): StoredUser {
  const store = ensureLoaded();
  const user: StoredUser = {
    id: crypto.randomUUID(),
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    passwordHash: input.passwordHash,
    passwordSalt: input.passwordSalt,
    createdAt: new Date().toISOString(),
  };
  store.users.push(user);
  persist(store);
  return user;
}

export function createSession(tokenHash: string, userId: string, ttlDays = 7): StoredSession {
  const store = ensureLoaded();
  const now = Date.now();
  store.sessions = store.sessions.filter((s) => new Date(s.expiresAt).getTime() > now);
  const session: StoredSession = {
    tokenHash,
    userId,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttlDays * 24 * 60 * 60 * 1000).toISOString(),
  };
  store.sessions.push(session);
  persist(store);
  return session;
}

export function findValidSession(tokenHash: string): StoredSession | undefined {
  const store = ensureLoaded();
  const now = Date.now();
  return store.sessions.find(
    (s) => s.tokenHash === tokenHash && new Date(s.expiresAt).getTime() > now,
  );
}

export function deleteSession(tokenHash: string): void {
  const store = ensureLoaded();
  const next = store.sessions.filter((s) => s.tokenHash !== tokenHash);
  if (next.length !== store.sessions.length) {
    store.sessions = next;
    persist(store);
  }
}

function nextIncidentCode(store: StoreData, userId: string): string {
  const current = store.incidentCounters[userId] ?? 0;
  const next = current + 1;
  store.incidentCounters[userId] = next;
  return `INC-${String(next).padStart(4, '0')}`;
}

export function listIncidentsForUser(userId: string, filters?: IncidentFilterParams): Incident[] {
  const store = ensureLoaded();
  let items = store.incidents.filter((inc) => inc.userId === userId);

  if (filters?.status && filters.status !== 'all') {
    items = items.filter((inc) => inc.status === filters.status);
  }
  if (filters?.severity && filters.severity !== 'all') {
    items = items.filter((inc) => inc.severity === filters.severity);
  }
  if (filters?.category && filters.category !== 'all') {
    items = items.filter((inc) => inc.category === filters.category);
  }
  if (filters?.search && filters.search.trim().length > 0) {
    const q = filters.search.trim().toLowerCase();
    items = items.filter((inc) => {
      const haystack = [
        inc.incidentCode,
        inc.title,
        inc.description,
        inc.errorMessage,
        inc.technology,
        inc.category,
        inc.logs,
        inc.resolution?.rootCause ?? '',
        inc.resolution?.resolution ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }

  return items.sort(
    (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
  );
}

export function getIncidentForUser(userId: string, incidentId: string): Incident | undefined {
  return ensureLoaded().incidents.find((inc) => inc.userId === userId && inc.id === incidentId);
}

export function createIncidentForUser(
  userId: string,
  input: {
    title: string;
    description: string;
    errorMessage: string;
    technology: string;
    category: string;
    severity: IncidentSeverity;
    logs: string;
    occurredAt: string;
  },
): Incident {
  const store = ensureLoaded();
  const now = new Date().toISOString();
  const incident: Incident = {
    id: crypto.randomUUID(),
    userId,
    incidentCode: nextIncidentCode(store, userId),
    title: input.title.trim(),
    description: input.description.trim(),
    errorMessage: input.errorMessage.trim(),
    technology: input.technology.trim(),
    category: input.category.trim(),
    severity: input.severity,
    status: 'open',
    logs: input.logs.trim(),
    occurredAt: input.occurredAt,
    createdAt: now,
    updatedAt: now,
    resolvedAt: null,
    aiAnalysis: null,
    resolution: null,
  };
  store.incidents.push(incident);
  persist(store);
  return incident;
}

export function updateIncidentStatusForUser(
  userId: string,
  incidentId: string,
  status: IncidentStatus,
): Incident | undefined {
  const store = ensureLoaded();
  const incident = store.incidents.find((inc) => inc.userId === userId && inc.id === incidentId);
  if (!incident) return undefined;

  incident.status = status;
  incident.updatedAt = new Date().toISOString();
  if (status !== 'resolved') {
    incident.resolvedAt = null;
  }
  persist(store);
  return incident;
}

export function saveIncidentAnalysisForUser(
  userId: string,
  incidentId: string,
  analysis: AiAnalysis,
): Incident | undefined {
  const store = ensureLoaded();
  const incident = store.incidents.find((inc) => inc.userId === userId && inc.id === incidentId);
  if (!incident) return undefined;

  incident.aiAnalysis = analysis;
  incident.updatedAt = new Date().toISOString();
  persist(store);
  return incident;
}

export function resolveIncidentForUser(
  userId: string,
  incidentId: string,
  resolution: IncidentResolution,
): Incident | undefined {
  const store = ensureLoaded();
  const incident = store.incidents.find((inc) => inc.userId === userId && inc.id === incidentId);
  if (!incident) return undefined;

  incident.status = 'resolved';
  incident.resolvedAt = resolution.resolvedAt;
  incident.resolution = resolution;
  incident.updatedAt = new Date().toISOString();
  persist(store);
  return incident;
}

export function seedExampleIncidentsForUser(user: User): Incident[] {
  const store = ensureLoaded();
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  const examples: Array<{
    title: string;
    description: string;
    errorMessage: string;
    technology: string;
    category: string;
    severity: IncidentSeverity;
    logs: string;
    daysAgo: number;
    rootCause: string;
    resolution: string;
    resolutionNotes: string;
  }> = [
    {
      title: 'PostgreSQL connection pool exhaustion on checkout API',
      description:
        'Order checkout requests began returning HTTP 503 during peak traffic. Latency spiked across all pods writing to the primary orders database while read endpoints remained healthy.',
      errorMessage: 'Error: timeout exceeded when trying to connect (remaining connection slots are reserved)',
      technology: 'PostgreSQL, Node.js, PgBouncer',
      category: 'Database',
      severity: 'critical',
      logs: `[2026-12-04T14:21:08Z] ERROR orders-api: Error: timeout exceeded when trying to connect
[2026-12-04T14:21:09Z] ERROR pg-pool: acquired=20 max=20 waiting=64 idle=0
[2026-12-04T14:21:11Z] WARN postgres: remaining connection slots are reserved for non-replication superuser connections
[2026-12-04T14:21:14Z] ERROR checkout-handler: POST /v1/orders failed with 503 Service Unavailable after 10004ms`,
      daysAgo: 14,
      rootCause:
        'A batch refund worker deployed 2 hours earlier opened PostgreSQL transactions inside a loop without releasing clients on thrown validation errors, exhausting PgBouncer client slots and starving the checkout API pool.',
      resolution:
        'Moved client acquisition into a try/finally block ensuring client.release() always executes, reduced idle_in_transaction_session_timeout to 15s, and isolated the batch worker onto a separate PgBouncer pool capped at 5 connections.',
      resolutionNotes:
        'Verified checkout p99 returned below 180ms and pool waiting count dropped to 0. Added Prometheus alert for pg_pool_waiting > 10.',
    },
    {
      title: 'Nginx 502 Bad Gateway after rolling deployment of auth service',
      description:
        'Approximately 18% of login and token refresh requests returned 502 Bad Gateway for 12 minutes immediately following the v2.14 auth-service Kubernetes rollout.',
      errorMessage: 'upstream prematurely closed connection while reading response header from upstream',
      technology: 'Nginx, Kubernetes, Express',
      category: 'Deployment & CI/CD',
      severity: 'high',
      logs: `[2026-12-09T09:11:02Z] [error] 29#29: *88412 upstream prematurely closed connection while reading response header from upstream, client: 10.24.8.19, request: "POST /api/auth/refresh HTTP/1.1"
[2026-12-09T09:11:04Z] [error] 29#29: *88419 connect() failed (111: Connection refused) while connecting to upstream, upstream: "http://10.24.5.41:8080/api/auth/login"
[2026-12-09T09:11:09Z] kubelet: Killing container auth-api; SIGTERM sent during rollout`,
      daysAgo: 9,
      rootCause:
        'Express keepAliveTimeout defaulted to 5s while the Nginx ingress keepalive timeout was 65s, causing Nginx to reuse sockets closed by Node. In addition, pods terminated immediately on SIGTERM without draining in-flight HTTP requests.',
      resolution:
        'Set server.keepAliveTimeout = 68000 and server.headersTimeout = 70000 in the Express server, added a 10s preStop sleep hook and graceful SIGTERM drain handler in Kubernetes deployment manifests.',
      resolutionNotes:
        'Zero 502 errors observed across three subsequent canary and production rollouts.',
    },
    {
      title: 'Redis TLS handshake timeout causing session lookup failures',
      description:
        'User dashboard requests intermittently threw ETIMEDOUT during session middleware execution in us-east-1. CPU and memory on API servers stayed nominal.',
      errorMessage: 'ETIMEDOUT: Redis TLS handshake timed out after 5000ms (ECONNRESET)',
      technology: 'Redis, Node.js, AWS ElastiCache',
      category: 'Networking & Connectivity',
      severity: 'high',
      logs: `[2026-12-13T18:45:12Z] ERROR session-mw: ReplyError / Connection is closed. ETIMEDOUT after 5000ms
[2026-12-13T18:45:12Z] WARN ioredis: Reconnecting in 800ms (attempt 4) to rediss://sessions-prod.cache.amazonaws.com:6379
[2026-12-13T18:45:14Z] ERROR tls-socket: read ECONNRESET during TLS handshake`,
      daysAgo: 5,
      rootCause:
        'Security group egress rules on the newly autoscaled subnet blocked persistent session traffic to port 6379 on one ElastiCache replica AZ, forcing ioredis to stall until failover timeout expired.',
      resolution:
        'Updated the subnet Terraform security group module to allow TCP 6379 across all replica CIDR ranges, enabled keepAlive and explicit retryStrategy backoff in ioredis, and added a synthetic Redis read probe.',
      resolutionNotes:
        'Confirmed cross-AZ session lookup latency stabilized at 1.4ms with zero reconnect bursts over 72 hours.',
    },
    {
      title: 'Stripe webhook signature verification failing on EU checkout',
      description:
        'Card payments completed successfully in Stripe, but order fulfillment stayed pending because POST /webhooks/stripe rejected 100% of webhook deliveries with HTTP 400 after an Express middleware refactor.',
      errorMessage: 'StripeSignatureVerificationError: No signatures found matching the expected signature for payload',
      technology: 'Stripe, Express, Node.js',
      category: 'Security & Auth',
      severity: 'high',
      logs: `[2026-12-14T11:04:19Z] ERROR webhook-eu: StripeSignatureVerificationError: No signatures found matching the expected signature for payload
[2026-12-14T11:04:20Z] WARN express-router: req.body already parsed as object on POST /webhooks/stripe
[2026-12-14T11:04:21Z] INFO stripe-retry: delivery evt_3Q8xL2P9 failed with status 400`,
      daysAgo: 4,
      rootCause:
        'Global app.use(express.json()) was moved above the webhook route during refactoring, mutating the raw request body before Stripe HMAC signature verification could inspect the original bytes.',
      resolution:
        'Mounted express.raw({type: "application/json"}) exclusively on /webhooks/stripe prior to global JSON parsing and added a CI integration test sending a signed Stripe payload.',
      resolutionNotes:
        'Replayed 142 queued EU webhook events from Stripe dashboard; all fulfilled cleanly within 4 minutes.',
    },
    {
      title: 'PostgreSQL pool starvation during nightly invoice reconciliation',
      description:
        'Billing API endpoints spiked to 8.4s p99 latency and emitted HTTP 503 for 22 minutes at 02:00 UTC when invoice reconciliation ran concurrently with European morning traffic.',
      errorMessage: 'Error: timeout exceeded when trying to connect (pg-pool waiting=48)',
      technology: 'PostgreSQL, Node.js, PgBouncer',
      category: 'Database',
      severity: 'critical',
      logs: `[2026-12-16T02:08:11Z] ERROR billing-api: Error: timeout exceeded when trying to connect
[2026-12-16T02:08:12Z] ERROR pg-pool: acquired=20 max=20 waiting=48 idle=0
[2026-12-16T02:08:15Z] WARN invoice-cron: long-running transaction open 19400ms on table invoice_lines`,
      daysAgo: 2,
      rootCause:
        'Recurring pattern from INC-0001: the new invoice reconciliation cron job shared the primary API PgBouncer pool instead of using the isolated batch pool, exhausting available connections during peak overlap.',
      resolution:
        'Switched invoice-cron to the dedicated batch PgBouncer DSN (max 5 connections), capped batch query timeout at 10s, and enforced pool isolation checks in the Kubernetes Helm chart.',
      resolutionNotes:
        'Next two 02:00 UTC runs completed with billing p99 under 140ms and zero waiting API connections.',
    },
    {
      title: 'Kafka consumer lag spike on order-events notification worker',
      description:
        'Order confirmation emails and SMS alerts were delayed by up to 38 minutes after a downstream email provider returned intermittent HTTP 429 rate-limit responses.',
      errorMessage: 'KafkaJSProtocolError: Rebalance in progress (consumer lag=184,200)',
      technology: 'Kafka, Node.js, SendGrid',
      category: 'API & Integration',
      severity: 'medium',
      logs: `[2026-12-17T16:33:04Z] WARN notify-worker: SendGrid API returned 429 Too Many Requests; retrying synchronously
[2026-12-17T16:33:41Z] ERROR kafkajs: Member heartbeat missed; triggering consumer group rebalance
[2026-12-17T16:34:02Z] WARN metrics: order-events partition lag crossed 184,200 messages`,
      daysAgo: 1,
      rootCause:
        'Synchronous exponential backoff retries inside the Kafka message handler exceeded the 30s sessionTimeout, causing repeated consumer group rebalances that halted processing across all partitions.',
      resolution:
        'Moved rate-limited retries onto a dedicated delayed retry topic with dead-letter fallback, raised sessionTimeout to 60s, and added concurrency throttling capped to SendGrid tier limits.',
      resolutionNotes:
        'Consumer lag cleared from 184k to 0 in 11 minutes. Alert threshold set at lag > 5,000 for 3 minutes.',
    },
  ];

  const created: Incident[] = examples.map((ex) => {
    const occurredAt = new Date(now - ex.daysAgo * dayMs).toISOString();
    const resolvedAt = new Date(now - ex.daysAgo * dayMs + 42 * 60 * 1000).toISOString();
    const incident: Incident = {
      id: crypto.randomUUID(),
      userId: user.id,
      incidentCode: nextIncidentCode(store, user.id),
      title: ex.title,
      description: ex.description,
      errorMessage: ex.errorMessage,
      technology: ex.technology,
      category: ex.category,
      severity: ex.severity,
      status: 'resolved',
      logs: ex.logs,
      occurredAt,
      createdAt: occurredAt,
      updatedAt: resolvedAt,
      resolvedAt,
      aiAnalysis: null,
      resolution: {
        rootCause: ex.rootCause,
        resolution: ex.resolution,
        resolutionNotes: ex.resolutionNotes,
        resolvedAt,
        resolvedBy: user.name,
      },
    };
    store.incidents.push(incident);
    return incident;
  });

  persist(store);
  return created;
}

export function getDashboardStatsForUser(userId: string): DashboardStats {
  const incidents = listIncidentsForUser(userId);
  let openIncidents = 0;
  let investigatingIncidents = 0;
  let resolvedIncidents = 0;
  let criticalAndHighCount = 0;

  const categoryCounts = new Map<string, number>();
  const severityCounts = new Map<IncidentSeverity, number>([
    ['critical', 0],
    ['high', 0],
    ['medium', 0],
    ['low', 0],
  ]);

  for (const inc of incidents) {
    if (inc.status === 'open') openIncidents += 1;
    else if (inc.status === 'investigating') investigatingIncidents += 1;
    else if (inc.status === 'resolved') resolvedIncidents += 1;

    if (inc.severity === 'critical' || inc.severity === 'high') {
      criticalAndHighCount += 1;
    }

    categoryCounts.set(inc.category, (categoryCounts.get(inc.category) ?? 0) + 1);
    severityCounts.set(inc.severity, (severityCounts.get(inc.severity) ?? 0) + 1);
  }

  const categoryDistribution = [...categoryCounts.entries()]
    .map(([category, count]) => ({category, count}))
    .sort((a, b) => b.count - a.count);

  const severityOrder: IncidentSeverity[] = ['critical', 'high', 'medium', 'low'];
  const severityDistribution = severityOrder.map((severity) => ({
    severity,
    count: severityCounts.get(severity) ?? 0,
  }));

  return {
    totalIncidents: incidents.length,
    openIncidents,
    investigatingIncidents,
    resolvedIncidents,
    criticalAndHighCount,
    categoryDistribution,
    severityDistribution,
    recentIncidents: incidents.slice(0, 8),
  };
}

export function listConversationsForUser(userId: string): Conversation[] {
  return ensureLoaded()
    .conversations.filter((c) => c.userId === userId)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export function getConversationForUser(
  userId: string,
  conversationId: string,
): Conversation | undefined {
  return ensureLoaded().conversations.find(
    (c) => c.userId === userId && c.id === conversationId,
  );
}

export function createConversationForUser(
  userId: string,
  input: {title?: string; incidentId?: string | null},
): Conversation {
  const store = ensureLoaded();
  const now = new Date().toISOString();
  const conversation: Conversation = {
    id: crypto.randomUUID(),
    userId,
    title: input.title?.trim() || 'Incident Investigation',
    incidentId: input.incidentId ?? null,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
  store.conversations.push(conversation);
  persist(store);
  return conversation;
}

export function appendConversationMessages(
  userId: string,
  conversationId: string,
  messages: ChatMessage[],
  nextTitle?: string,
  incidentId?: string | null,
): Conversation | undefined {
  const store = ensureLoaded();
  const conversation = store.conversations.find(
    (c) => c.userId === userId && c.id === conversationId,
  );
  if (!conversation) return undefined;

  conversation.messages.push(...messages);
  conversation.updatedAt = new Date().toISOString();
  if (nextTitle) {
    conversation.title = nextTitle;
  }
  if (incidentId !== undefined) {
    conversation.incidentId = incidentId;
  }
  persist(store);
  return conversation;
}

export function recordMemoryEvent(
  userId: string,
  input: {
    operation: 'retain' | 'recall' | 'reflect';
    status: 'ok' | 'skipped' | 'error';
    summary: string;
    detail: string;
  },
): MemoryTraceEvent {
  const store = ensureLoaded();
  const event: MemoryTraceEvent = {
    id: crypto.randomUUID(),
    userId,
    operation: input.operation,
    status: input.status,
    summary: input.summary,
    detail: input.detail,
    createdAt: new Date().toISOString(),
  };
  store.memoryEvents.push(event);
  if (store.memoryEvents.length > 200) {
    store.memoryEvents = store.memoryEvents.slice(-200);
  }
  persist(store);
  return event;
}

export function listMemoryEventsForUser(userId: string, limit = 25): MemoryTraceEvent[] {
  return ensureLoaded()
    .memoryEvents.filter((ev) => ev.userId === userId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit);
}
