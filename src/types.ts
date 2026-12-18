export type IncidentSeverity = 'critical' | 'high' | 'medium' | 'low';

export type IncidentStatus = 'open' | 'investigating' | 'resolved';

export const INCIDENT_CATEGORIES = [
  'Database',
  'API & Integration',
  'Application Crash',
  'Deployment & CI/CD',
  'Networking & Connectivity',
  'Performance & Memory',
  'Security & Auth',
  'Infrastructure',
] as const;

export type IncidentCategory = (typeof INCIDENT_CATEGORIES)[number];

export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface ExtractedTechnicalDetails {
  normalizedSummary: string;
  errorSignatures: string[];
  affectedComponents: string[];
  keywords: string[];
}

export interface PossibleRootCause {
  cause: string;
  likelihood: 'High' | 'Medium' | 'Low';
  evidence: string;
}

export interface InvestigationStep {
  step: string;
  rationale: string;
}

export interface SuggestedResolution {
  summary: string;
  steps: string[];
}

export interface HistoricalMatch {
  incidentId: string;
  incidentCode: string;
  title: string;
  technology: string;
  category: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  score: number;
  matchReasons: string[];
  rootCause: string | null;
  resolution: string | null;
  resolvedAt: string | null;
}

export interface HindsightMemoryItem {
  id: string;
  text: string;
  type: string;
  entities: string[];
}

export interface MemoryTraceEvent {
  id: string;
  userId: string;
  operation: 'retain' | 'recall' | 'reflect';
  status: 'ok' | 'skipped' | 'error';
  summary: string;
  detail: string;
  createdAt: string;
}

export interface HindsightStatus {
  configured: boolean;
  apiUrl: string;
  bankId: string;
  totalIncidents: number;
  resolvedIncidents: number;
  learningStage: 'cold_start' | 'building_memory' | 'pattern_aware';
  recentEvents: MemoryTraceEvent[];
}

export interface ReflectResult {
  text: string;
  abstained: boolean;
  basedOnCount: number;
  bankId: string;
}

export interface AiAnalysis {
  analyzedAt: string;
  extractedTechnicalDetails: ExtractedTechnicalDetails;
  possibleRootCauses: PossibleRootCause[];
  recommendedInvestigationSteps: InvestigationStep[];
  suggestedResolution: SuggestedResolution;
  historicalContextUsage: string;
  confidenceAndUncertainty: string;
  missingInformationQuestions: string[];
  matchedHistoricalIncidents: HistoricalMatch[];
  hindsightMemoriesUsed?: HindsightMemoryItem[];
}

export interface IncidentResolution {
  rootCause: string;
  resolution: string;
  resolutionNotes: string;
  resolvedAt: string;
  resolvedBy: string;
}

export interface Incident {
  id: string;
  userId: string;
  incidentCode: string;
  title: string;
  description: string;
  errorMessage: string;
  technology: string;
  category: IncidentCategory | string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  logs: string;
  occurredAt: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  aiAnalysis: AiAnalysis | null;
  resolution: IncidentResolution | null;
}

export interface IncidentFilterParams {
  search?: string;
  status?: IncidentStatus | 'all';
  severity?: IncidentSeverity | 'all';
  category?: string | 'all';
}

export interface DashboardStats {
  totalIncidents: number;
  openIncidents: number;
  investigatingIncidents: number;
  resolvedIncidents: number;
  criticalAndHighCount: number;
  categoryDistribution: Array<{category: string; count: number}>;
  severityDistribution: Array<{severity: IncidentSeverity; count: number}>;
  recentIncidents: Incident[];
}

export interface ReferencedIncidentSummary {
  incidentId: string;
  incidentCode: string;
  title: string;
  technology: string;
  status: IncidentStatus;
  score: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  referencedIncidents?: ReferencedIncidentSummary[];
}

export interface Conversation {
  id: string;
  userId: string;
  title: string;
  incidentId: string | null;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface CreateIncidentInput {
  title: string;
  description: string;
  errorMessage: string;
  technology: string;
  category: string;
  severity: IncidentSeverity;
  logs: string;
  occurredAt: string;
}

export interface ResolveIncidentInput {
  rootCause: string;
  resolution: string;
  resolutionNotes: string;
  resolvedAt: string;
}
