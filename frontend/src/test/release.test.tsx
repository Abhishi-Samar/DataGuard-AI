import { expect, it } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { downloadSignal, resetDownloads } from '../api/client';
import type { V2Step } from '../api/types-v2';
import { RuleFields } from '../components/v2/RuleFields';
import { validatePipelineDefinition } from '../lib/pipelineValidation';

it('invalidates in-flight downloads on an owner switch without aborting new ones', () => {
  const oldSession = downloadSignal();
  resetDownloads();
  expect(oldSession.aborted).toBe(true);
  expect(downloadSignal().aborted).toBe(false);
});

function Form() {
  const [rules, setRules] = useState<Extract<V2Step, {op:'rules'}>['rules']>([
    { op: 'unique', column: 'price' },
  ]);
  const errors = validatePipelineDefinition({name:'Rules', steps:[{id:'check',op:'rules',rules}]});
  return <>
    <RuleFields rules={rules} onChange={setRules} />
    <button disabled={errors.length > 0}>Save rules</button>
    <output>{JSON.stringify(rules)}</output>
  </>;
}

it('accepts a zero limit, removes irrelevant parameters and checks mapping values', () => {
  render(<Form />);
  const op = screen.getByLabelText('Rule operation');
  const save = screen.getByText('Save rules');
  fireEvent.change(op, { target: {value:'min'} });
  expect(save).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Numeric limit'), { target: {value:'0'} });
  expect(save).toBeEnabled();
  fireEvent.change(op, { target: {value:'maps_to'} });
  fireEvent.change(screen.getByLabelText('Second column'), { target: {value:'region'} });
  const map = screen.getByLabelText(/Mapping as JSON/);
  fireEvent.change(map, { target: {value:'{"city":42}'} });
  expect(save).toBeDisabled();
  fireEvent.change(map, { target: {value:'{"city":"N"}'} });
  expect(save).toBeEnabled();
  expect(screen.getByRole('status')).toHaveTextContent('"city":"N"');
});

it('rejects empty or repeated composite key parts', () => {
  for (const keys of [['region',''],['region','region']]) {
    expect(validatePipelineDefinition({name:'Preview',steps:[
      {id:'d',op:'duplicates',keys,remove:false},
    ]})).toHaveLength(1);
  }
});

it('allows a missing-value filter without a literal but requires a comparison value', () => {
  for (const operator of ['missing','gt'] as const) {
    const errors = validatePipelineDefinition({ name:'Filter', steps:[
      {id:'f',op:'filter',where:{column:'amount',operator}},
    ]});
    expect(errors).toHaveLength(operator==='missing' ? 0 : 1);
  }
});
