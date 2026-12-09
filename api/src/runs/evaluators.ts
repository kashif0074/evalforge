export const EVALUATOR_TYPES = ['exact_match', 'contains', 'json_valid'] as const;
export type EvaluatorType = (typeof EVALUATOR_TYPES)[number];

export interface EvaluatorConfig {
  type: EvaluatorType;
  name?: string;
  value?: string;
  caseSensitive?: boolean;
}

export interface Score {
  evaluator: string;
  passed: boolean | null; // null = skipped
  detail?: string;
}

export const evaluatorName = (e: EvaluatorConfig) => e.name?.trim() || e.type;

const norm = (s: string, caseSensitive?: boolean) =>
  caseSensitive ? s.trim() : s.trim().toLowerCase();

const clip = (s: string) => (s.length > 120 ? s.slice(0, 120) + '…' : s);

export function runEvaluator(e: EvaluatorConfig, output: string, expected?: string): Score {
  const evaluator = evaluatorName(e);

  switch (e.type) {
    case 'json_valid':
      try {
        JSON.parse(output);
        return { evaluator, passed: true };
      } catch {
        return { evaluator, passed: false, detail: 'Output is not valid JSON' };
      }

    case 'exact_match': {
      if (!expected) return { evaluator, passed: null, detail: 'No expected answer' };
      const ok = norm(output, e.caseSensitive) === norm(expected, e.caseSensitive);
      return ok
        ? { evaluator, passed: true }
        : { evaluator, passed: false, detail: `Expected "${clip(expected)}"` };
    }

    case 'contains': {
      const needle = e.value || expected;
      if (!needle) return { evaluator, passed: null, detail: 'Nothing to look for' };
      const ok = norm(output, e.caseSensitive).includes(norm(needle, e.caseSensitive));
      return ok
        ? { evaluator, passed: true }
        : { evaluator, passed: false, detail: `Missing "${clip(needle)}"` };
    }
  }
}