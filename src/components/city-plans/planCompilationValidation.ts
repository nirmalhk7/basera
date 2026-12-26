import type { PlanCompilation } from '@/domain/planDocuments';

type RecordValue = Record<string, unknown>;
const formats = ['text-pdf','pdf-needs-ocr','vector-sheet','raster-sheet','mixed-sheet','pdf-sheet-unclassified','image-sheet','unknown'];
const stages = ['proposed','consultation','approved','tendered','construction','completed','cancelled','unknown'];
const outcomes = ['extracted','unknown','unsupported','failed'];
const isRecord = (value: unknown): value is RecordValue => typeof value === 'object' && value !== null;
const optionalType = (data: RecordValue, key: string, type: string) => data[key] === undefined || typeof data[key] === type;
const optionalStrings = (data: RecordValue, keys: string[]) => keys.every(key => optionalType(data, key, 'string'));
const optionalNumbers = (data: RecordValue, keys: string[]) => keys.every(key => optionalType(data, key, 'number'));
const stringList = (value: unknown): value is string[] => Array.isArray(value) && value.every(part => typeof part === 'string');
const optionalStringList = (value: unknown) => value === undefined || stringList(value);
const member = (value: unknown, choices: string[]) => typeof value === 'string' && choices.includes(value);
const optionalMember = (value: unknown, choices: string[]) => value === undefined || member(value, choices);

function validEvidence(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (!Number.isInteger(value.page) || typeof value.title !== 'string') return false;
  if (!member(value.status, stages) || !optionalType(value, 'dateMention', 'string')) return false;
  if (!optionalMember(value.sheetFormat, formats)) return false;
  return ['locations','extent','references'].every(key => stringList(value[key]));
}

function validUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try { new URL(value); return true; } catch { return false; }
}

function validDocumentIdentity(value: RecordValue): boolean {
  return validUrl(value.url) && typeof value.title === 'string' && typeof value.publisher === 'string';
}

function validDocumentMetadata(value: RecordValue): boolean {
  return member(value.outcome, outcomes) && member(value.format, formats) && optionalStringList(value.alternateUrls);
}

function validDocumentEvidence(value: RecordValue): boolean {
  return Array.isArray(value.evidence) && value.evidence.every(validEvidence);
}

function validDocument(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return validDocumentIdentity(value) && validDocumentMetadata(value) && validDocumentContent(value);
}

function validDocumentContent(value: RecordValue): boolean {
  return validDocumentEvidence(value) && optionalStrings(value, ['note','publishedOn','sha256','previousSha256','indexUrl']) &&
    optionalNumbers(value, ['totalPages','inspectedPages']);
}

function validCompilationMetadata(value: RecordValue): boolean {
  return validBatch(value.batch) && optionalType(value, 'hasMore', 'boolean') && optionalType(value, 'indexChecked', 'boolean');
}

function validCompilationContent(value: RecordValue): boolean {
  return typeof value.note === 'string' && Array.isArray(value.documents) && value.documents.every(validDocument);
}

export function isCompilation(value: unknown): value is PlanCompilation {
  if (!isRecord(value)) return false;
  return member(value.coverage, ['partial','unsupported','failed','unknown']) && validCompilationContent(value) && validCompilationOptions(value);
}

function validCompilationOptions(value: RecordValue): boolean {
  return validCompilationMetadata(value) && optionalType(value, 'discoveredCount', 'number');
}

function validBatch(value: unknown): boolean {
  if (value === undefined) return true;
  if (!Number.isInteger(value)) return false;
  return Number(value) >= 1;
}
