import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { StructuredChart } from '../components/v2/StructuredChart';
import { JobStatusBadge } from '../components/v2/JobStatusBadge';
import type { V2JobState, V2Record } from '../api/types-v2';

describe('StructuredChart', () => {
  const records: V2Record[] = [
    { values: { city: 'Jaipur', mean: 15.5 } },
    { values: { city: 'Udaipur', mean: 22.0 } },
  ];

  it('renders accessible caption and switches to underlying data table', () => {
    render(
      <StructuredChart
        chart={{ type: 'bar', x: 'city', y: 'mean' }}
        records={records}
        caption="Mean revenue by city"
      />
    );
    expect(screen.getByText(/Mean revenue by city/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Data table/i }));
    expect(screen.getByText('Jaipur')).toBeInTheDocument();
    expect(screen.getByText('15.5')).toBeInTheDocument();
    expect(screen.getByText('Udaipur')).toBeInTheDocument();
  });

  it('handles non-numeric empty records gracefully without fabricating points', () => {
    render(
      <StructuredChart
        chart={{ type: 'bar', x: 'city', y: 'mean' }}
        records={[{ values: { city: 'A', mean: null } }]}
      />
    );
    expect(screen.getByText(/No numeric observations available/i)).toBeInTheDocument();
  });
});

describe('JobStatusBadge', () => {
  const states: Array<[V2JobState, string]> = [
    ['queued', 'Queued'],
    ['running', 'Running'],
    ['cancelling', 'Cancelling'],
    ['cancelled', 'Cancelled'],
    ['succeeded', 'Succeeded'],
    ['failed', 'Failed'],
  ];

  it.each(states)('renders %s as %s', (state, label) => {
    render(<JobStatusBadge state={state} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });
});
