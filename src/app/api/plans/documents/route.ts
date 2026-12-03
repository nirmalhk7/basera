import { NextResponse } from 'next/server';
import { compilePlanDocuments, MAX_DOCUMENT_BATCH } from '@/server/plan-documents/compile';
import { PRIVATE_NO_STORE_HEADERS } from '@/server/http';

export const runtime = 'nodejs';
export const maxDuration = 30;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const area = params.get('area')?.trim();
  const batch = params.get('batch') ?? '1';
  if (!area || area.length > 100) {
    return NextResponse.json({ error: 'Enter an area name up to 100 characters.' }, { status: 400, headers: PRIVATE_NO_STORE_HEADERS });
  }
  if (!/^[1-9]$/.test(batch) || Number(batch) > MAX_DOCUMENT_BATCH) {
    return NextResponse.json({ error: 'Invalid document batch.' }, { status: 400, headers: PRIVATE_NO_STORE_HEADERS });
  }
  return NextResponse.json(await compilePlanDocuments(area, Number(batch)), { headers: PRIVATE_NO_STORE_HEADERS });
}
