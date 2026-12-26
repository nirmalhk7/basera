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

function validDocument(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (typeof value.url !== 'string') return false;
  if (typeof value.title !== 'string') return false;
  if (typeof value.publisher !== 'string') return false;
  if (!member(value.outcome, outcomes) || !member(value.format, formats)) return false;
  if (!Array.isArray(value.evidence) || !optionalStringList(value.alternateUrls)) return false;
  if (!optionalStrings(value, ['note','publishedOn','sha256','previousSha256','indexUrl'])) return false;
  if (!optionalNumbers(value, ['totalPages','inspectedPages'])) return false;
  try { new URL(value.url); } catch { return false; }
  return value.evidence.every(validEvidence);
}

export function isCompilation(value: unknown): value is PlanCompilation {
  if (!isRecord(value)) return false;
  if (!member(value.coverage, ['partial','unsupported','failed','unknown'])) return false;
  if (typeof value.note !== 'string' || !Array.isArray(value.documents)) return false;
  if (!validBatch(value.batch)) return false;
  if (!optionalType(value, 'hasMore', 'boolean') || !optionalType(value, 'indexChecked', 'boolean')) return false;
  if (!optionalType(value, 'discoveredCount', 'number')) return false;
  return value.documents.every(validDocument);
}

function validBatch(value: unknown): boolean {
  if (value === undefined) return true;
  if (!Number.isInteger(value)) return false;
  return Number(value) >= 1;
}
