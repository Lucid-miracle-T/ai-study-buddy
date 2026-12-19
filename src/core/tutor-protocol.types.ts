// Normalized outputs of tutor-protocol.js; runtime validation remains in that file.
export type TeachingAction = 'diagnose' | 'explain' | 'check' | 'repair' | 'review' | 'needs_clarification' | 'completed';
export type Result = 'correct' | 'incorrect' | 'partial' | 'unknown' | 'ungraded';
export type ErrorType = 'conceptual' | 'procedural' | 'computational' | 'reading' | 'careless' | 'none';
export type QuestionType = 'mcq' | 'numeric' | 'symbolic' | 'free_response';
export type VerifiedBy = 'deterministic' | 'model' | 'none';
export type EvidenceSource = 'diagnostic' | 'practice' | 'review' | 'exam';
export type MessageRole = 'system' | 'user' | 'assistant' | 'tool';
export type TutorMessage = Readonly<{ role: MessageRole; content: string }>;
export type ProtocolRecord = Readonly<Record<string, unknown>>;

export interface TutorTurnRequest {
  readonly protocolVersion: 'tutor-protocol-v1';
  readonly turnId: string;
  readonly requestId: string;
  readonly learningSessionId: string;
  readonly courseKey: string;
  readonly chapterId: string;
  readonly knowledgeNodeId: string;
  readonly action: TeachingAction;
  readonly messages: readonly TutorMessage[];
  readonly contextRefs: readonly string[];
  readonly responseFormat: string;
}

export interface QuestionSpec {
  readonly questionId: string;
  readonly knowledgeNodeId: string;
  readonly type: QuestionType;
  readonly prompt: string;
  readonly options: readonly string[];
  readonly expectedAnswer: string;
  readonly rubric: string;
  // The runtime accepts finite numbers in [1, 3], including fractions.
  readonly difficulty: number;
  readonly sourceRefs: readonly string[];
  readonly verification: VerifiedBy;
}

export interface EvidenceDraft {
  readonly evidenceId: string;
  readonly knowledgeNodeId: string;
  readonly questionId: string;
  readonly result: Result;
  readonly errorType: ErrorType;
  readonly hintsUsed: number | readonly unknown[];
  readonly independent: boolean;
  readonly attemptCount: number;
  readonly confidence: number | null;
  readonly responseTimeMs: number | null;
  readonly source: EvidenceSource;
  readonly sessionId: string;
  readonly turnId: string;
  readonly verifiedBy: VerifiedBy;
  readonly modelAssessment: ProtocolRecord | null;
  readonly voided: boolean;
  readonly createdAt: string;
}

export type TutorStreamEvent =
  | Readonly<{ type: 'start' }>
  | Readonly<{ type: 'text_delta'; text: string }>
  | Readonly<{ type: 'tool_call'; name: string; args: ProtocolRecord }>
  | Readonly<{ type: 'usage'; usage: ProtocolRecord }>
  | Readonly<{ type: 'done' }>
  | Readonly<{ type: 'error'; code: string; message: string }>;
