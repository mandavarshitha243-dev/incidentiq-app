import type {HistoricalMatch, Incident} from '../src/types.ts';

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'have',
  'has',
  'had',
  'was',
  'were',
  'are',
  'not',
  'but',
  'you',
  'your',
  'our',
  'can',
  'will',
  'into',
  'when',
  'after',
  'before',
  'about',
  'what',
  'why',
  'how',
  'any',
  'all',
  'also',
  'more',
  'than',
  'then',
  'they',
  'them',
  'their',
  'there',
  'here',
  'being',
  'been',
  'over',
  'under',
  'while',
  'during',
  'error',
  'issue',
  'incident',
  'service',
  'request',
  'requests',
  'failed',
  'failing',
]);

function tokenize(text: string): Set<string> {
  const matches = text
    .toLowerCase()
    .split(/[^a-z0-9_.:/-]+/)
    .map((tok) => tok.replace(/^[-_.:/]+|[-_.:/]+$/g, ''))
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok));
  return new Set(matches);
}

function splitListTokens(text: string): Set<string> {
  const items = text
    .toLowerCase()
    .split(/[,;/|]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
  const result = new Set<string>(items);
  for (const item of items) {
    for (const part of item.split(/\s+/)) {
      if (part.length >= 2 && !STOP_WORDS.has(part)) {
        result.add(part);
      }
    }
  }
  return result;
}

export interface RetrievalQuery {
  text: string;
  technology?: string;
  category?: string;
  errorMessage?: string;
  extractedKeywords?: string[];
  extractedSignatures?: string[];
  excludeIncidentId?: string;
}

export function findSimilarIncidents(
  candidates: Incident[],
  query: RetrievalQuery,
  limit = 4,
): HistoricalMatch[] {
  const queryTextTokens = tokenize(
    [
      query.text,
      query.errorMessage ?? '',
      ...(query.extractedKeywords ?? []),
      ...(query.extractedSignatures ?? []),
    ].join(' '),
  );
  const queryErrorTokens = tokenize(
    [query.errorMessage ?? '', ...(query.extractedSignatures ?? [])].join(' '),
  );
  const queryTechTokens = splitListTokens(query.technology ?? '');
  const queryCategory = (query.category ?? '').trim().toLowerCase();

  const matches: HistoricalMatch[] = [];

  for (const inc of candidates) {
    if (query.excludeIncidentId && inc.id === query.excludeIncidentId) {
      continue;
    }

    const reasons: string[] = [];
    let rawScore = 0;

    // 1. Category alignment
    if (queryCategory && inc.category.toLowerCase() === queryCategory) {
      rawScore += 18;
      reasons.push(`Same category (${inc.category})`);
    }

    // 2. Technology overlap
    const incTechTokens = splitListTokens(inc.technology);
    const sharedTech: string[] = [];
    for (const tech of incTechTokens) {
      if (queryTechTokens.has(tech) || queryTextTokens.has(tech)) {
        sharedTech.push(tech);
      }
    }
    if (sharedTech.length > 0) {
      rawScore += Math.min(28, 12 + sharedTech.length * 8);
      reasons.push(`Shared tech: ${sharedTech.slice(0, 3).join(', ')}`);
    }

    // 3. Error signature / error message token overlap
    const incErrorTokens = tokenize([inc.errorMessage, inc.logs].join(' '));
    const sharedErrorTokens: string[] = [];
    const errorSource = queryErrorTokens.size > 0 ? queryErrorTokens : queryTextTokens;
    for (const tok of errorSource) {
      if (incErrorTokens.has(tok)) {
        sharedErrorTokens.push(tok);
      }
    }
    if (sharedErrorTokens.length > 0) {
      rawScore += Math.min(30, sharedErrorTokens.length * 7);
      reasons.push(`Error match: ${sharedErrorTokens.slice(0, 3).join(', ')}`);
    }

    // 4. General semantic/keyword overlap across title, description, resolution
    const incTextTokens = tokenize(
      [
        inc.title,
        inc.description,
        inc.errorMessage,
        inc.technology,
        inc.category,
        inc.resolution?.rootCause ?? '',
        inc.resolution?.resolution ?? '',
      ].join(' '),
    );
    let sharedCount = 0;
    const sharedKeywords: string[] = [];
    for (const tok of queryTextTokens) {
      if (incTextTokens.has(tok)) {
        sharedCount += 1;
        if (sharedKeywords.length < 4 && !sharedTech.includes(tok) && !sharedErrorTokens.includes(tok)) {
          sharedKeywords.push(tok);
        }
      }
    }
    if (sharedCount > 0) {
      const ratio = queryTextTokens.size > 0 ? sharedCount / Math.min(queryTextTokens.size, 14) : 0;
      rawScore += Math.min(26, Math.round(ratio * 26));
      if (sharedKeywords.length > 0 && reasons.length < 3) {
        reasons.push(`Keywords: ${sharedKeywords.slice(0, 3).join(', ')}`);
      }
    }

    // 5. Small priority bonus for verified resolved incidents
    if (inc.status === 'resolved' && inc.resolution && rawScore >= 14) {
      rawScore += 6;
      reasons.push('Verified fix available');
    }

    const score = Math.min(98, Math.round(rawScore));
    if (score >= 16) {
      matches.push({
        incidentId: inc.id,
        incidentCode: inc.incidentCode,
        title: inc.title,
        technology: inc.technology,
        category: inc.category,
        severity: inc.severity,
        status: inc.status,
        score,
        matchReasons: reasons.slice(0, 3),
        rootCause: inc.resolution?.rootCause ?? null,
        resolution: inc.resolution?.resolution ?? null,
        resolvedAt: inc.resolvedAt,
      });
    }
  }

  return matches.sort((a, b) => b.score - a.score).slice(0, limit);
}
