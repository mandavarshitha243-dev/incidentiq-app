import {HindsightClient} from '@vectorize-io/hindsight-client';
import type {HindsightMemoryItem, Incident, ReflectResult} from '../src/types.ts';

const DEFAULT_API_URL = 'https://api.hindsight.vectorize.io';

export interface HindsightRuntimeConfig {
  configured: boolean;
  apiUrl: string;
  apiKey: string | undefined;
}

export function getHindsightConfig(): HindsightRuntimeConfig {
  const apiUrl = (process.env.HINDSIGHT_API_URL ?? DEFAULT_API_URL).trim() || DEFAULT_API_URL;
  const rawKey = (process.env.HINDSIGHT_API_KEY ?? '').trim();
  const isPlaceholder = rawKey.length === 0 || rawKey === 'MY_HINDSIGHT_API_KEY';

  return {
    configured: !isPlaceholder,
    apiUrl,
    apiKey: isPlaceholder ? undefined : rawKey,
  };
}

export function getBankIdForUser(userId: string): string {
  const sanitized = userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 18);
  return `incidentiq-${sanitized || 'workspace'}`;
}

function createClient(): HindsightClient | null {
  const cfg = getHindsightConfig();
  if (!cfg.configured || !cfg.apiKey) {
    return null;
  }
  return new HindsightClient({
    baseUrl: cfg.apiUrl,
    apiKey: cfg.apiKey,
    userAgent: 'incidentiq-app',
  });
}

function formatIncidentForRetention(
  incident: Incident,
  eventType: 'reported' | 'resolved',
): string {
  const parts = [
    `Incident ${incident.incidentCode}: ${incident.title}`,
    `Status: ${incident.status} | Severity: ${incident.severity} | Category: ${incident.category}`,
    `Technology stack: ${incident.technology}`,
    `Occurred at: ${incident.occurredAt}`,
    `Description: ${incident.description}`,
  ];
  if (incident.errorMessage) {
    parts.push(`Error signature: ${incident.errorMessage}`);
  }
  if (incident.logs) {
    parts.push(`Key logs:\n${incident.logs.slice(0, 1200)}`);
  }
  if (eventType === 'resolved' && incident.resolution) {
    parts.push(`Confirmed Root Cause: ${incident.resolution.rootCause}`);
    parts.push(`Verified Resolution Applied: ${incident.resolution.resolution}`);
    if (incident.resolution.resolutionNotes) {
      parts.push(`Verification Notes: ${incident.resolution.resolutionNotes}`);
    }
    parts.push(`Resolved at: ${incident.resolution.resolvedAt}`);
  }
  return parts.join('\n');
}

export async function retainIncidentInHindsight(
  userId: string,
  incident: Incident,
  eventType: 'reported' | 'resolved',
): Promise<{ok: boolean; skipped?: boolean; error?: string; bankId: string}> {
  const bankId = getBankIdForUser(userId);
  const client = createClient();
  if (!client) {
    return {ok: false, skipped: true, bankId};
  }

  try {
    const tags = [
      'incident',
      eventType,
      incident.category.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      incident.severity,
    ];
    await client.retain(bankId, formatIncidentForRetention(incident, eventType), {
      timestamp: eventType === 'resolved' && incident.resolvedAt ? incident.resolvedAt : incident.occurredAt,
      context:
        eventType === 'resolved'
          ? `Verified production incident resolution for ${incident.incidentCode}`
          : `New production incident report ${incident.incidentCode}`,
      documentId: `incident-${incident.incidentCode.toLowerCase()}-${eventType}`,
      metadata: {
        incidentCode: incident.incidentCode,
        category: incident.category,
        severity: incident.severity,
        status: incident.status,
      },
      tags,
    });
    return {ok: true, bankId};
  } catch (err) {
    return {
      ok: false,
      bankId,
      error: err instanceof Error ? err.message : 'Hindsight retain failed.',
    };
  }
}

export async function recallFromHindsight(
  userId: string,
  query: string,
): Promise<{
  ok: boolean;
  skipped?: boolean;
  bankId: string;
  items: HindsightMemoryItem[];
  error?: string;
}> {
  const bankId = getBankIdForUser(userId);
  const client = createClient();
  if (!client) {
    return {ok: false, skipped: true, bankId, items: []};
  }

  try {
    const response = await client.recall(bankId, query, {
      budget: 'mid',
      maxTokens: 1600,
    });
    const items: HindsightMemoryItem[] = (response.results ?? []).slice(0, 6).map((r) => ({
      id: r.id,
      text: r.text,
      type: r.type ?? 'memory',
      entities: Array.isArray(r.entities) ? r.entities : [],
    }));
    return {ok: true, bankId, items};
  } catch (err) {
    return {
      ok: false,
      bankId,
      items: [],
      error: err instanceof Error ? err.message : 'Hindsight recall failed.',
    };
  }
}

export async function reflectWithHindsight(
  userId: string,
  query: string,
): Promise<ReflectResult> {
  const cfg = getHindsightConfig();
  const bankId = getBankIdForUser(userId);
  const client = createClient();
  if (!client || !cfg.configured) {
    throw new Error(
      'Hindsight Cloud is not connected yet. Add HINDSIGHT_API_URL and HINDSIGHT_API_KEY in Settings > Secrets to run live Hindsight reflection.',
    );
  }

  const response = await client.reflect(bankId, query, {
    context:
      'You are IncidentIQ, an SRE incident response agent analyzing recurring failure patterns, verified root causes, and evolving operational lessons for this engineering workspace.',
    budget: 'mid',
    includeFacts: true,
  });

  const basedOnMemories = response.based_on?.memories?.length ?? 0;
  const basedOnModels = response.based_on?.mental_models?.length ?? 0;

  return {
    text: response.text ?? '',
    abstained: Boolean(response.abstained),
    basedOnCount: basedOnMemories + basedOnModels,
    bankId,
  };
}
