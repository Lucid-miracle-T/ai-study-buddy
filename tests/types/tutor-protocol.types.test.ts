import type { TeachingAction, Result, QuestionSpec, TutorStreamEvent, ErrorType, QuestionType, VerifiedBy, EvidenceSource } from '../../src/core/tutor-protocol.types';
import * as Protocol from '../../tutor-protocol.js';

const action: TeachingAction = 'diagnose';
// @ts-expect-error typo
const typo: TeachingAction = 'diagnos';
const result: Result = 'ungraded';
// @ts-expect-error unsupported result
const wrong: Result = 'passed';
const event: TutorStreamEvent = { type: 'text_delta', text: 'hi' };
// @ts-expect-error missing text
const missing: TutorStreamEvent = { type: 'text_delta' };
// @ts-expect-error missing message
const missingError: TutorStreamEvent = { type: 'error', code: '' };
// @ts-expect-error unrelated field
const unrelated: TutorStreamEvent = { type: 'done', text: 'hi' };
declare const question: QuestionSpec;
// @ts-expect-error difficulty is a number
const badQuestion: QuestionSpec = { ...question, difficulty: '2' };
declare const external: unknown;
const normalized = Protocol.validateTutorTurnRequest(external);
// @ts-expect-error readonly
normalized.action = 'explain';
// @ts-expect-error readonly array
normalized.messages.push({ role: 'user', content: 'hi' });
// @ts-expect-error readonly message
normalized.messages[0].content = 'changed';
const stream = Protocol.validateTutorStreamEvent(external);
if (stream.type === 'text_delta') {
  const content: string = stream.text;
} else {
  // @ts-expect-error other event variants do not have text
  stream.text;
}
const q = Protocol.validateQuestionSpec(external);
// @ts-expect-error validator also returns numeric difficulty
const badDifficulty: string = q.difficulty;

// Both directions: neither a runtime enum nor its public type may gain a member alone.
type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;
type ActionContract = Assert<Equal<typeof Protocol.ACTIONS[number], TeachingAction>>;
type ResultContract = Assert<Equal<typeof Protocol.RESULTS[number], Result>>;
type ErrorTypeContract = Assert<Equal<typeof Protocol.ERROR_TYPES[number], ErrorType>>;
type QuestionTypeContract = Assert<Equal<typeof Protocol.QUESTION_TYPES[number], QuestionType>>;
type VerifiedByContract = Assert<Equal<typeof Protocol.VERIFIED_BY[number], VerifiedBy>>;
type SourceContract = Assert<Equal<typeof Protocol.EVIDENCE_SOURCES[number], EvidenceSource>>;
type StreamContract = Assert<Equal<typeof Protocol.STREAM_EVENTS[number], TutorStreamEvent['type']>>;
