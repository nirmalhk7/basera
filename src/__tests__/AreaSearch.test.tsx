import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { AreaSearch } from '@/components/research/AreaSearch';

describe('AreaSearch', () => {
  it('renders disabled search controls until hydration', () => {
    const html = renderToString(<AreaSearch results={[]} source={null} isSearching={false} error={null} selectedArea={null} confirmedArea={null} hasSearched={false} onSearch={vi.fn()} onSelect={vi.fn()} onConfirm={vi.fn()} onCancel={vi.fn()} onEditBoundary={vi.fn()} />);
    expect(html).toContain('<fieldset disabled=""');
    expect(html).toContain('Loading search controls');
  });

  it('submits the selected supported search kind with the query', () => {
    const onSearch = vi.fn();
    render(<AreaSearch results={[]} source={null} isSearching={false} error={null} selectedArea={null} confirmedArea={null} hasSearched={false} onSearch={onSearch} onSelect={vi.fn()} onConfirm={vi.fn()} onCancel={vi.fn()} onEditBoundary={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Search kind'), { target: { value: 'ward' } });
    fireEvent.change(screen.getByLabelText('Search for an area'), { target: { value: 'Ward 12, Pune' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(onSearch).toHaveBeenCalledWith('Ward 12, Pune', 'ward');
  });
});
