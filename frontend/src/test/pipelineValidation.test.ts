import { describe, expect, it } from 'vitest';
import { createDefaultStep, validatePipelineDefinition } from '../lib/pipelineValidation';
import type { V2Definition } from '../api/types-v2';

describe('validatePipelineDefinition', () => {
  it('accepts a valid sequential pipeline ending in export', () => {
    const def: V2Definition = {
      name: 'Valid pipeline',
      steps: [
        createDefaultStep('normalize', 'trim', 'city'),
        createDefaultStep('score', 'score_step', 'city', ['trim']),
        createDefaultStep('export', 'exp', 'city', ['score_step']),
      ],
    };
    expect(validatePipelineDefinition(def)).toEqual([]);
  });

  it('rejects duplicate step IDs', () => {
    const def: V2Definition = {
      name: 'Dup IDs',
      steps: [
        createDefaultStep('normalize', 's1', 'city'),
        createDefaultStep('score', 's1', 'city'),
      ],
    };
    expect(validatePipelineDefinition(def).some((e) => e.message.includes('Duplicate'))).toBe(true);
  });

  it('rejects forward references and cycles', () => {
    const def: V2Definition = {
      name: 'Cycle',
      steps: [
        createDefaultStep('normalize', 'a', 'city', ['b']),
        createDefaultStep('score', 'b', 'city', ['a']),
      ],
    };
    const errors = validatePipelineDefinition(def);
    expect(errors.some((e) => e.message.includes('does not precede it'))).toBe(true);
  });

  it('rejects export step when not last', () => {
    const def: V2Definition = {
      name: 'Bad export',
      steps: [
        createDefaultStep('export', 'exp', 'city'),
        createDefaultStep('score', 'sc', 'city', ['exp']),
      ],
    };
    expect(validatePipelineDefinition(def).some((e) => e.message.includes('must be the final'))).toBe(true);
  });

  it('enforces constant fill value rules', () => {
    const missingVal: V2Definition = {
      name: 'Fill const missing',
      steps: [{ id: 'f1', after: [], op: 'fill', column: 'price', method: 'constant', value: null }],
    };
    expect(validatePipelineDefinition(missingVal).some((e) => e.message.includes('requires a constant'))).toBe(true);

    const extraVal: V2Definition = {
      name: 'Fill median extra',
      steps: [{ id: 'f2', after: [], op: 'fill', column: 'price', method: 'median', value: 42 }],
    };
    expect(validatePipelineDefinition(extraVal).some((e) => e.message.includes('must not specify'))).toBe(true);
  });
});
