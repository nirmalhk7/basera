import { describe, expect, it } from 'vitest';
import { isCompilation } from '@/components/city-plans/planCompilationValidation';

const evidence = {page:1, title:'Page', status:'approved', locations:[], extent:[], references:[]};
const document = {url:'https://example.invalid/plan.pdf', title:'Plan', publisher:'City', outcome:'extracted', format:'text-pdf', evidence:[evidence]};
const compilation = {coverage:'partial', note:'Synthetic', documents:[document], batch:1, hasMore:false};

describe('planning compilation validation', () => {
  it('accepts a complete rendered result and empty results', () => {
    expect(isCompilation(compilation)).toBe(true);
    expect(isCompilation({...compilation, documents:[]})).toBe(true);
  });
  it.each([
    null, {coverage:'partial'}, {...compilation, batch:0},
    {...compilation, documents:[{...document, url:'not a URL'}]},
    {...compilation, documents:[{...document, evidence:[{...evidence, locations:null}]}]},
    {...compilation, documents:[{...document, outcome:'unexpected'}]},
    {...compilation, documents:[{...document, alternateUrls:[42]}]},
  ])('rejects an incomplete or invalid response', value => {
    expect(isCompilation(value)).toBe(false);
  });
});
