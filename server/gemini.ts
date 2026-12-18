import {GoogleGenAI} from '@google/genai';
import {findSimilarIncidents} from './retrieval.ts';
import type {
  AiAnalysis,
  ChatMessage,
  ExtractedTechnicalDetails,
  HindsightMemoryItem,
  HistoricalMatch,
  Incident,
  ReferencedIncidentSummary,
} from '../src/types.ts';

const GEMINI_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets to enable AI analysis.',
    );
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
  });
}

function formatHistoricalMatchesForPrompt(matches: HistoricalMatch[]): string {
  if (matches.length === 0) {
    return 'No similar historical incidents were found in the user workspace database.';
  }

  return matches
    .map((m, idx) => {
      const lines = [
        `${idx + 1}. [${m.incidentCode}] ${m.title} (${m.score}% match | status: ${m.status} | severity: ${m.severity})`,
        `   Technology: ${m.technology} | Category: ${m.category}`,
        `   Match signals: ${m.matchReasons.join('; ')}`,
      ];
      if (m.rootCause) {
        lines.push(`   Confirmed Root Cause: ${m.rootCause}`);
      }
      if (m.resolution) {
        lines.push(`   Verified Resolution: ${m.resolution}`);
      }
      return lines.join('\n');
    })
    .join('\n\n');
}

function parseJsonObject<T>(raw: string | undefined, contextLabel: string): T {
  const text = (raw ?? '').trim();
  if (!text) {
    throw new Error(`Gemini returned an empty response during ${contextLabel}.`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Gemini returned invalid JSON during ${contextLabel}.`);
  }
}

function formatHindsightMemories(items: HindsightMemoryItem[]): string {
  if (items.length === 0) {
    return 'No external Hindsight Cloud memories returned for this query.';
  }
  return items
    .map((m, i) => `${i + 1}. [${m.type}] ${m.text}`)
    .join('\n\n');
}

export async function analyzeIncidentWithGemini(
  incident: Incident,
  historicalCandidates: Incident[],
  hindsightMemories: HindsightMemoryItem[] = [],
): Promise<AiAnalysis> {
  const ai = getGeminiClient();

  const incidentSummaryText = [
    `Incident Code: ${incident.incidentCode}`,
    `Title: ${incident.title}`,
    `Category: ${incident.category}`,
    `Severity: ${incident.severity}`,
    `Technology Stack: ${incident.technology}`,
    `Occurred At: ${incident.occurredAt}`,
    `Description:\n${incident.description}`,
    `Error Message:\n${incident.errorMessage || 'Not provided'}`,
    `Relevant Logs:\n${incident.logs || 'Not provided'}`,
  ].join('\n\n');

  // Stage 1: Structured Technical Signal Extraction
  const extractionInteraction = await ai.interactions.create({
    model: GEMINI_MODEL,
    system_instruction:
      'You extract crisp, factual technical signals from incident reports to support historical database retrieval. Only include terms present in or directly implied by the report. Never invent log lines or error codes.',
    input: incidentSummaryText,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          normalizedSummary: {
            type: 'string',
            description: 'One concise factual sentence summarizing the observed failure.',
          },
          errorSignatures: {
            type: 'array',
            items: {type: 'string'},
            description: 'Exact error codes, HTTP statuses, exceptions, or timeout signatures found in the report.',
          },
          affectedComponents: {
            type: 'array',
            items: {type: 'string'},
            description: 'Affected services, endpoints, databases, proxies, or modules.',
          },
          keywords: {
            type: 'array',
            items: {type: 'string'},
            description: 'Up to 10 high-signal technical search keywords for matching past incidents.',
          },
        },
        required: [
          'normalizedSummary',
          'errorSignatures',
          'affectedComponents',
          'keywords',
        ],
      },
    },
  });

  const extracted = parseJsonObject<ExtractedTechnicalDetails>(
    extractionInteraction.output_text,
    'signal extraction',
  );

  // Stage 2: Historical Incident Retrieval from Database
  const matchedHistoricalIncidents = findSimilarIncidents(
    historicalCandidates,
    {
      text: `${incident.title} ${incident.description} ${extracted.normalizedSummary} ${incident.logs.slice(0, 1500)}`,
      technology: incident.technology,
      category: incident.category,
      errorMessage: incident.errorMessage,
      extractedKeywords: extracted.keywords,
      extractedSignatures: extracted.errorSignatures,
      excludeIncidentId: incident.id,
    },
    4,
  );

  // Stage 3: Evidence-Grounded Synthesis
  const synthesisPrompt = [
    'CURRENT INCIDENT REPORT:',
    incidentSummaryText,
    '',
    'EXTRACTED SIGNALS:',
    JSON.stringify(extracted, null, 2),
    '',
    'RETRIEVED HISTORICAL INCIDENTS FROM THIS WORKSPACE:',
    formatHistoricalMatchesForPrompt(matchedHistoricalIncidents),
    '',
    'HINDSIGHT CLOUD LONG-TERM MEMORIES:',
    formatHindsightMemories(hindsightMemories),
  ].join('\n');

  const synthesisInteraction = await ai.interactions.create({
    model: GEMINI_MODEL,
    system_instruction: [
      'You are IncidentIQ, a senior site reliability engineering incident response assistant.',
      'Analyze the current incident report strictly using the provided evidence and retrieved historical incidents.',
      'Clearly separate unconfirmed AI hypotheses from verified historical fixes.',
      'Reference incident codes (e.g. INC-0001) only when they appear in the retrieved historical records.',
      'Be honest about uncertainty and missing telemetry. Recommend safe, human-reviewed diagnostic steps before destructive production changes.',
    ].join(' '),
    input: synthesisPrompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          possibleRootCauses: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                cause: {type: 'string'},
                likelihood: {type: 'string', enum: ['High', 'Medium', 'Low']},
                evidence: {type: 'string'},
              },
              required: ['cause', 'likelihood', 'evidence'],
            },
          },
          recommendedInvestigationSteps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                step: {type: 'string'},
                rationale: {type: 'string'},
              },
              required: ['step', 'rationale'],
            },
          },
          suggestedResolution: {
            type: 'object',
            properties: {
              summary: {type: 'string'},
              steps: {type: 'array', items: {type: 'string'}},
            },
            required: ['summary', 'steps'],
          },
          historicalContextUsage: {
            type: 'string',
            description: 'Plain explanation of how retrieved historical records informed this diagnosis, or note if none matched.',
          },
          confidenceAndUncertainty: {
            type: 'string',
            description: 'Honest statement of diagnostic confidence and current evidence gaps.',
          },
          missingInformationQuestions: {
            type: 'array',
            items: {type: 'string'},
            description: 'Specific questions or logs the engineer should gather to confirm root cause.',
          },
        },
        required: [
          'possibleRootCauses',
          'recommendedInvestigationSteps',
          'suggestedResolution',
          'historicalContextUsage',
          'confidenceAndUncertainty',
          'missingInformationQuestions',
        ],
      },
    },
  });

  const synthesis = parseJsonObject<
    Omit<AiAnalysis, 'analyzedAt' | 'extractedTechnicalDetails' | 'matchedHistoricalIncidents'>
  >(synthesisInteraction.output_text, 'root-cause synthesis');

  return {
    analyzedAt: new Date().toISOString(),
    extractedTechnicalDetails: extracted,
    possibleRootCauses: synthesis.possibleRootCauses,
    recommendedInvestigationSteps: synthesis.recommendedInvestigationSteps,
    suggestedResolution: synthesis.suggestedResolution,
    historicalContextUsage: synthesis.historicalContextUsage,
    confidenceAndUncertainty: synthesis.confidenceAndUncertainty,
    missingInformationQuestions: synthesis.missingInformationQuestions,
    matchedHistoricalIncidents,
    hindsightMemoriesUsed: hindsightMemories,
  };
}

export async function runAgentChatWithGemini(params: {
  history: ChatMessage[];
  userMessage: string;
  allIncidents: Incident[];
  activeIncident?: Incident;
  hindsightMemories?: HindsightMemoryItem[];
}): Promise<{content: string; referencedIncidents: ReferencedIncidentSummary[]}> {
  const ai = getGeminiClient();

  const searchSeed = [
    params.userMessage,
    params.activeIncident?.title ?? '',
    params.activeIncident?.errorMessage ?? '',
  ].join(' ');

  const matched = findSimilarIncidents(
    params.allIncidents,
    {
      text: searchSeed,
      technology: params.activeIncident?.technology,
      category: params.activeIncident?.category,
      errorMessage: params.activeIncident?.errorMessage,
      excludeIncidentId: params.activeIncident?.id,
    },
    4,
  );

  // If no strong keyword match on a broad question like "what past issues?", include up to 4 recent resolved records
  let contextMatches = matched;
  if (contextMatches.length === 0 && params.allIncidents.length > 0) {
    contextMatches = params.allIncidents
      .filter((inc) => inc.id !== params.activeIncident?.id)
      .slice(0, 4)
      .map((inc) => ({
        incidentId: inc.id,
        incidentCode: inc.incidentCode,
        title: inc.title,
        technology: inc.technology,
        category: inc.category,
        severity: inc.severity,
        status: inc.status,
        score: 35,
        matchReasons: ['Recent workspace record'],
        rootCause: inc.resolution?.rootCause ?? null,
        resolution: inc.resolution?.resolution ?? null,
        resolvedAt: inc.resolvedAt,
      }));
  }

  const activeBlock = params.activeIncident
    ? [
        'ATTACHED ACTIVE INCIDENT CONTEXT:',
        `[${params.activeIncident.incidentCode}] ${params.activeIncident.title}`,
        `Status: ${params.activeIncident.status} | Severity: ${params.activeIncident.severity} | Category: ${params.activeIncident.category}`,
        `Technology: ${params.activeIncident.technology}`,
        `Description: ${params.activeIncident.description}`,
        `Error: ${params.activeIncident.errorMessage || 'Not provided'}`,
        params.activeIncident.logs ? `Logs:\n${params.activeIncident.logs.slice(0, 2000)}` : '',
        params.activeIncident.resolution
          ? `Verified Resolution: Root Cause = ${params.activeIncident.resolution.rootCause}; Fix = ${params.activeIncident.resolution.resolution}`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    : 'No specific incident is attached to this turn.';

  const systemInstruction = [
    'You are IncidentIQ, an AI incident response engineer assisting an SRE team.',
    'Always ground answers in the workspace incident records provided below.',
    'Cite incident codes (like INC-0001) only when present in the provided context.',
    'Distinguish clearly between verified historical root causes/fixes and unconfirmed hypotheses.',
    'Provide clear, concise, actionable guidance with plain formatting (avoid excessive markdown clutter).',
    '',
    activeBlock,
    '',
    'RETRIEVED HISTORICAL RECORDS:',
    formatHistoricalMatchesForPrompt(contextMatches),
    '',
    'HINDSIGHT CLOUD LONG-TERM MEMORIES:',
    formatHindsightMemories(params.hindsightMemories ?? []),
  ].join('\n');

  const priorTurns = params.history.slice(-10).map((msg) => ({
    type: msg.role === 'user' ? ('user_input' as const) : ('model_output' as const),
    content: [{type: 'text' as const, text: msg.content}],
  }));

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    system_instruction: systemInstruction,
    input: [
      ...priorTurns,
      {
        type: 'user_input',
        content: [{type: 'text', text: params.userMessage}],
      },
    ],
    store: false,
  });

  const content = (interaction.output_text ?? '').trim();
  if (!content) {
    throw new Error('Gemini returned an empty response. Please try again.');
  }

  const referencedIncidents: ReferencedIncidentSummary[] = contextMatches.map((m) => ({
    incidentId: m.incidentId,
    incidentCode: m.incidentCode,
    title: m.title,
    technology: m.technology,
    status: m.status,
    score: m.score,
  }));

  return {content, referencedIncidents};
}
