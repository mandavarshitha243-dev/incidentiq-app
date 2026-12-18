import type {
  AiAnalysis,
  AuthResponse,
  ChatMessage,
  Conversation,
  CreateIncidentInput,
  DashboardStats,
  HindsightStatus,
  Incident,
  IncidentFilterParams,
  IncidentStatus,
  ReflectResult,
  ResolveIncidentInput,
} from './types.ts';

let activeToken: string | null = null;

function setSessionToken(token: string | null): void {
  activeToken = token;
}

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (activeToken) {
    headers.set('Authorization', `Bearer ${activeToken}`);
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const rawText = await response.text();
  let data: Record<string, unknown> = {};
  if (rawText) {
    try {
      data = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      data = {error: rawText};
    }
  }

  if (!response.ok) {
    const message =
      typeof data.error === 'string' && data.error.length > 0
        ? data.error
        : `Request failed (${response.status})`;
    throw new Error(message);
  }

  return data as T;
}

export async function registerAccount(input: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const result = await apiRequest<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  setSessionToken(result.token);
  return result;
}

export async function loginAccount(input: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const result = await apiRequest<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  setSessionToken(result.token);
  return result;
}

export async function logoutAccount(): Promise<void> {
  try {
    if (activeToken) {
      await apiRequest<{ok: boolean}>('/api/auth/logout', {method: 'POST'});
    }
  } finally {
    setSessionToken(null);
  }
}

export async function fetchDashboardStats(): Promise<DashboardStats> {
  return apiRequest<DashboardStats>('/api/stats');
}

export async function fetchIncidents(filters?: IncidentFilterParams): Promise<Incident[]> {
  const params = new URLSearchParams();
  if (filters?.search) params.set('search', filters.search);
  if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters?.severity && filters.severity !== 'all') params.set('severity', filters.severity);
  if (filters?.category && filters.category !== 'all') params.set('category', filters.category);
  const query = params.toString();
  const data = await apiRequest<{incidents: Incident[]}>(`/api/incidents${query ? `?${query}` : ''}`);
  return data.incidents;
}

export async function fetchIncident(incidentId: string): Promise<Incident> {
  const data = await apiRequest<{incident: Incident}>(
    `/api/incidents/${encodeURIComponent(incidentId)}`,
  );
  return data.incident;
}

export async function createIncident(input: CreateIncidentInput): Promise<Incident> {
  const data = await apiRequest<{incident: Incident}>('/api/incidents', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.incident;
}

export async function analyzeIncident(
  incidentId: string,
): Promise<{incident: Incident; analysis: AiAnalysis}> {
  return apiRequest<{incident: Incident; analysis: AiAnalysis}>(
    `/api/incidents/${encodeURIComponent(incidentId)}/analyze`,
    {method: 'POST'},
  );
}

export async function updateIncidentStatus(
  incidentId: string,
  status: IncidentStatus,
): Promise<Incident> {
  const data = await apiRequest<{incident: Incident}>(
    `/api/incidents/${encodeURIComponent(incidentId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({status}),
    },
  );
  return data.incident;
}

export async function resolveIncident(
  incidentId: string,
  input: ResolveIncidentInput,
): Promise<Incident> {
  const data = await apiRequest<{incident: Incident}>(
    `/api/incidents/${encodeURIComponent(incidentId)}/resolve`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
  return data.incident;
}

export async function seedExampleIncidents(): Promise<Incident[]> {
  const data = await apiRequest<{incidents: Incident[]}>('/api/incidents/seed-examples', {
    method: 'POST',
  });
  return data.incidents;
}

export async function fetchConversations(): Promise<Conversation[]> {
  const data = await apiRequest<{conversations: Conversation[]}>('/api/conversations');
  return data.conversations;
}

export async function createConversation(input: {
  title?: string;
  incidentId?: string | null;
}): Promise<Conversation> {
  const data = await apiRequest<{conversation: Conversation}>('/api/conversations', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.conversation;
}

export async function sendConversationMessage(
  conversationId: string,
  input: {content: string; incidentId?: string | null},
): Promise<{conversation: Conversation; message: ChatMessage}> {
  return apiRequest<{conversation: Conversation; message: ChatMessage}>(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export async function fetchMemoryStatus(): Promise<HindsightStatus> {
  return apiRequest<HindsightStatus>('/api/memory');
}

export async function syncMemoryBank(): Promise<{
  synced: number;
  total: number;
  bankId: string;
}> {
  return apiRequest<{synced: number; total: number; bankId: string}>('/api/memory/sync', {
    method: 'POST',
  });
}

export async function runMemoryReflection(query: string): Promise<ReflectResult> {
  return apiRequest<ReflectResult>('/api/memory/reflect', {
    method: 'POST',
    body: JSON.stringify({query}),
  });
}
