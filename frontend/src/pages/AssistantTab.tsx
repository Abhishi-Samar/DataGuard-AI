import { useState, type FormEvent } from 'react';
import { Bot, Lock, Send, ShieldCheck, User } from 'lucide-react';
import { useDatasetContext } from './DatasetLayout';
import { useAskAssistant } from '../api/queries';
import type { Answer } from '../api/types';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { ErrorBanner } from '../components/ui/ErrorBanner';

interface Message {
  role: 'user' | 'assistant';
  text: string;
  meta?: Answer;
}

const SUGGESTIONS = [
  'Summarize the top quality issues in this revision.',
  'Which columns have the most missing values?',
  'Explain the detected duplicate candidates.',
  'What should I fix first before training a model?',
];

export function AssistantTab() {
  const { dataset } = useDatasetContext();
  const askMutation = useAskAssistant(dataset.id);

  const [question, setQuestion] = useState('');
  const [provider, setProvider] = useState<'local' | 'groq'>('local');
  const [consent, setConsent] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);

  const submitQuestion = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    if (provider === 'groq' && !consent) return;

    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setQuestion('');

    askMutation.mutate(
      {
        question: trimmed,
        provider,
        consent: provider === 'groq' ? consent : false,
      },
      {
        onSuccess: (answer) => {
          setMessages((prev) => [
            ...prev,
            { role: 'assistant', text: answer.answer, meta: answer },
          ]);
          // Reset remote consent after each request for strict per-request opt-in.
          setConsent(false);
        },
      }
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitQuestion(question);
  };

  return (
    <div className="animate-fade-in grid grid-cols-1 gap-4 lg:grid-cols-12">
      <Card className="flex flex-col lg:col-span-8">
        <CardHeader
          title="Read-Only Quality Assistant"
          description="Explains profiles, evidence and next steps without making automatic edits."
          action={
            <Badge tone={provider === 'local' ? 'teal' : 'amber'} dot>
              {provider === 'local' ? 'Local only' : 'Groq (opt-in)'}
            </Badge>
          }
        />

        <div className="flex-1 space-y-4 overflow-y-auto p-5" style={{ minHeight: '360px', maxHeight: '520px' }}>
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-8 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                <Bot className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Ask about {dataset.name} (v{dataset.version})
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Local summarization runs strictly on your backend with zero external data transfer.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => submitQuestion(s)}
                    disabled={provider === 'groq' && !consent}
                    className="cursor-pointer rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-300 dark:hover:border-indigo-500/50"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
                    <Bot className="h-4 w-4" />
                  </div>
                )}
                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                  {msg.meta && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 pt-2 text-[10px] text-slate-500 dark:border-navy-700 dark:text-slate-400">
                      <span className="font-mono uppercase">{msg.meta.provider}</span>
                      <span>· v{msg.meta.version}</span>
                      {msg.meta.sources.length > 0 && (
                        <>
                          <span>· Sources:</span>
                          {msg.meta.sources.map((src) => (
                            <span
                              key={src}
                              className="rounded bg-white px-1.5 py-0.5 font-mono text-slate-600 dark:bg-navy-800 dark:text-slate-300"
                            >
                              {src}
                            </span>
                          ))}
                        </>
                      )}
                    </div>
                  )}
                </div>
                {msg.role === 'user' && (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-200 text-slate-700 dark:bg-navy-700 dark:text-slate-200">
                    <User className="h-4 w-4" />
                  </div>
                )}
              </div>
            ))
          )}
          {askMutation.isError && <ErrorBanner error={askMutation.error} compact />}
        </div>

        <form
          onSubmit={handleSubmit}
          className="border-t border-slate-100 p-4 dark:border-navy-700"
        >
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              maxLength={500}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submitQuestion(question);
                }
              }}
              placeholder="Ask a question about columns, issues or quality (max 500 chars)…"
              aria-label="Ask assistant"
              className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
            />
            <Button
              type="submit"
              variant="primary"
              loading={askMutation.isPending}
              disabled={!question.trim() || (provider === 'groq' && !consent)}
            >
              <Send className="h-4 w-4" />
              Ask
            </Button>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
            <span>Enter to send · Shift+Enter for newline</span>
            <span className="font-mono">{question.length}/500</span>
          </div>
        </form>
      </Card>

      <div className="space-y-4 lg:col-span-4">
        <Card className="p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Lock className="h-4 w-4 text-teal-500" />
            Processing Privacy
          </h3>
          <div className="mt-4 space-y-2.5">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs dark:border-navy-600">
              <input
                type="radio"
                name="dg-provider"
                checked={provider === 'local'}
                onChange={() => {
                  setProvider('local');
                  setConsent(false);
                }}
                className="mt-0.5 accent-indigo-600"
              />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  Local summary (default)
                </p>
                <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                  No data leaves your DataGuard backend instance.
                </p>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs dark:border-navy-600">
              <input
                type="radio"
                name="dg-provider"
                checked={provider === 'groq'}
                onChange={() => {
                  setProvider('groq');
                  setConsent(false);
                }}
                className="mt-0.5 accent-indigo-600"
              />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  Groq remote LLM (opt-in)
                </p>
                <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                  Requires server <code className="font-mono">GROQ_API_KEY</code> and explicit
                  per-request consent below.
                </p>
              </div>
            </label>

            {provider === 'groq' && (
              <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-amber-300 bg-amber-50/80 p-3 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 accent-amber-600"
                />
                <span>
                  I consent to send aggregate quality diagnostics (numeric counts and score only —
                  no raw rows) to Groq for this single question only.
                </span>
              </label>
            )}
          </div>
        </Card>

        <Card className="p-5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          <div className="mb-2 flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
            <ShieldCheck className="h-4 w-4 text-indigo-500" />
            Guardrails
          </div>
          <p>
            The assistant is strictly read-only. It never edits cells, approves fixes, merges rows
            or changes scoring weights. Apply all decisions manually in Workspace or Review.
          </p>
        </Card>
      </div>
    </div>
  );
}
