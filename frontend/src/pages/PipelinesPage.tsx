import { useDialogFocus } from '../lib/useDialogFocus';
import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  type Connection,
  type Edge as FlowEdge,
  type Node as FlowNode,
} from '@xyflow/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  LayoutList,
  Play,
  Plus,
  Save,
  Trash2,
  Workflow,
} from 'lucide-react';
import { useDatasets } from '../api/queries';
import { apiV2 } from '../api/client-v2';
import {
  useApproveV2Job,
  useCancelV2Job,
  useCreateV2Pipeline,
  useCreateV2Schedule,
  useDeleteV2Pipeline,
  useDeleteV2Schedule,
  useDuplicateV2Pipeline,
  usePreviewV2Pipeline,
  useRetryV2Job,
  useUpdateV2Pipeline,
  useV2Availability,
  useV2Job,
  useV2Pipelines,
  useV2Schedules,
  useV2Templates,
} from '../api/queries-v2';
import type {
  V2Definition,
  V2Pipeline,
  V2PipelineReport,
  V2Step,
  V2StepOp,
} from '../api/types-v2';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { QUALITY_DIMENSIONS } from '../lib/constants';
import { formatBytes, formatScore, formatTimestamp } from '../lib/format';
import {
  PIPELINE_STEP_CATALOG,
  createDefaultStep,
  validatePipelineDefinition,
} from '../lib/pipelineValidation';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { PageSkeleton } from '../components/ui/Skeleton';
import { RuleFields } from '../components/v2/RuleFields';
import { PreviewEvidence } from '../components/v2/PreviewEvidence';
import { JobTrackerBanner } from '../components/v2/JobTrackerBanner';
import { V2UnavailableNotice } from '../components/v2/V2UnavailableNotice';

export function PipelinesPage() {
  const navigate = useNavigate();
  const { isAuthenticated, token, openTokenGate } = useAuth();
  const toast = useToast();
  const availability = useV2Availability();

  const datasetsQuery = useDatasets();
  const pipelinesQuery = useV2Pipelines(0, 50);
  const templatesQuery = useV2Templates();
  const schedulesQuery = useV2Schedules(0, 25);

  const createPipeline = useCreateV2Pipeline();
  const updatePipeline = useUpdateV2Pipeline();
  const duplicatePipeline = useDuplicateV2Pipeline();
  const deletePipeline = useDeleteV2Pipeline();
  const previewPipeline = usePreviewV2Pipeline();
  const cancelJob = useCancelV2Job();
  const retryJob = useRetryV2Job();
  const approveJob = useApproveV2Job();
  const createSchedule = useCreateV2Schedule();
  const deleteSchedule = useDeleteV2Schedule();

  const [selectedPipelineId, setSelectedPipelineId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'canvas' | 'list'>('canvas');
  const [name, setName] = useState('New Cleaning Pipeline');
  const [steps, setSteps] = useState<V2Step[]>([
    createDefaultStep('normalize', 'trim_1', 'city'),
    createDefaultStep('score', 'score_1', 'city', ['trim_1']),
  ]);
  const [selectedStepId, setSelectedStepId] = useState<string | null>('trim_1');
  const [sourceDatasetId, setSourceDatasetId] = useState<string>('');
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<V2Pipeline | null>(null);
  const [approveOpen, setApproveOpen] = useState(false);
  const [derivedName, setDerivedName] = useState('');
  const [approveRemovals, setApproveRemovals] = useState(false);
  const [scheduleInterval, setScheduleInterval] = useState(1440);

  const datasets = useMemo(() => datasetsQuery.data ?? [], [datasetsQuery.data]);
  const pipelines = useMemo(() => pipelinesQuery.data?.items ?? [], [pipelinesQuery.data]);
  const activePipeline = pipelines.find((p) => p.id === selectedPipelineId) ?? null;

  const jobQuery = useV2Job(activeJobId);
  const dirty = Boolean(activePipeline && (name.trim() !== activePipeline.name ||
    JSON.stringify(steps) !== JSON.stringify(activePipeline.steps)));
  const pinned = jobQuery.data?.sources[0];
  const job = activePipeline && !dirty && jobQuery.data?.pipeline?.id === activePipeline.id &&
    jobQuery.data.pipeline.version === activePipeline.version && pinned?.id === sourceDatasetId &&
    pinned.version === datasets.find(d => d.id === sourceDatasetId)?.version ? jobQuery.data : null;
  const report =
    job?.state === 'succeeded' && job.result?.kind === 'pipeline'
      ? (job.result as V2PipelineReport)
      : null;

  useEffect(() => {
    if (!sourceDatasetId && datasets.length > 0) {
      setSourceDatasetId(datasets[0].id);
    }
  }, [datasets, sourceDatasetId]);

  const loadPipeline = (p: V2Pipeline) => {
    setSelectedPipelineId(p.id);
    setName(p.name);
    setSteps(p.steps);
    setSelectedStepId(p.steps[0]?.id ?? null);
    setActiveJobId(null);
  };

  const loadTemplate = (t: V2Definition) => {
    setSelectedPipelineId(null);
    setName(`${t.name} (copy)`);
    setSteps(t.steps);
    setSelectedStepId(t.steps[0]?.id ?? null);
    setActiveJobId(null);
    toast.push('Template loaded', 'info', 'Save to create a versioned pipeline.');
  };

  const validationErrors = useMemo(
    () => validatePipelineDefinition({ name, steps }),
    [name, steps]
  );

  const selectedStep = steps.find((s) => s.id === selectedStepId) ?? null;
  const sourceDataset = datasets.find((d) => d.id === sourceDatasetId);

  const addStep = (op: V2StepOp) => {
    if (steps.length >= 20) {
      toast.push('Step limit', 'warning', 'Pipelines support up to 20 steps.');
      return;
    }
    if (!PIPELINE_STEP_CATALOG.some(item => item.op === op)) return;
    let n = steps.length + 1;
    while (steps.some(step => step.id === `${op}_${n}`)) n++;
    const id = `${op}_${n}`;
    const prevId = steps.length > 0 ? [steps[steps.length - 1].id] : [];
    const defaultCol = sourceDataset?.columns[0] ?? 'column';
    const created = createDefaultStep(op, id, defaultCol, prevId);
    setSteps((prev) => [...prev, created]);
    setSelectedStepId(id);
  };

  const updateStep = (stepId: string, patch: Partial<V2Step>) => {
    setSteps((prev) =>
      prev.map((s) => (s.id === stepId ? ({ ...s, ...patch } as V2Step) : s))
    );
  };

  const removeStep = (stepId: string) => {
    setSteps((prev) =>
      prev
        .filter((s) => s.id !== stepId)
        .map((s) => ({ ...s, after: (s.after ?? []).filter((d) => d !== stepId) }))
    );
    if (selectedStepId === stepId) setSelectedStepId(null);
  };

  const moveStep = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= steps.length) return;
    setSteps((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const onCanvasConnect = (connection: Connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) return;
    setSteps((prev) =>
      prev.map((s) => {
        if (s.id !== connection.target) return s;
        const deps = s.after ?? [];
        if (deps.includes(connection.source!)) return s;
        return { ...s, after: [...deps, connection.source!] };
      })
    );
  };

  const { flowNodes, flowEdges } = useMemo(() => {
    const nodes: FlowNode[] = steps.map((step, idx) => {
      const meta = PIPELINE_STEP_CATALOG.find((m) => m.op === step.op);
      const selected = step.id === selectedStepId;
      return {
        id: step.id,
        position: { x: 40 + (idx % 3) * 260, y: 30 + Math.floor(idx / 3) * 140 },
        data: {
          label: (
            <div className="w-full text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[10px] font-bold uppercase tracking-wider" style={{ color: meta?.color }}>
                  {step.op}
                </span>
                <span className="shrink-0 font-mono text-[10px] text-slate-600 dark:text-slate-300">#{idx + 1}</span>
              </div>
              <p className="mt-0.5 truncate font-mono text-xs font-semibold text-slate-900 dark:text-white">
                {step.id}
              </p>
            </div>
          ),
        },
        style: {
          width: 196,
          background: 'var(--bg-surface)',
          border: selected ? '2px solid #4f46e5' : '1px solid var(--border-strong)',
          borderRadius: '12px',
          padding: '8px 12px',
          cursor: 'pointer',
        },
      };
    });
    const edges: FlowEdge[] = [];
    steps.forEach((step) => {
      (step.after ?? []).forEach((dep) => {
        edges.push({
          id: `${dep}->${step.id}`,
          source: dep,
          target: step.id,
          style: { stroke: '#6366f1', strokeWidth: 2 },
          markerEnd: { type: MarkerType.ArrowClosed, color: '#6366f1' },
        });
      });
    });
    return { flowNodes: nodes, flowEdges: edges };
  }, [steps, selectedStepId]);

  const handleSave = () => {
    if (validationErrors.length > 0) {
      toast.push('Validation errors', 'error', validationErrors[0].message);
      return;
    }
    if (activePipeline) {
      updatePipeline.mutate(
        { id: activePipeline.id, body: { version: activePipeline.version, name: name.trim(), steps } },
        {
          onSuccess: (updated) => {
            loadPipeline(updated);
            toast.push('Pipeline updated', 'success', `Saved version v${updated.version}.`);
          },
          onError: (err) => toast.push('Save failed', 'error', err instanceof Error ? err.message : undefined),
        }
      );
    } else {
      createPipeline.mutate(
        { name: name.trim(), steps },
        {
          onSuccess: (created) => {
            loadPipeline(created);
            toast.push('Pipeline created', 'success', `${created.name} saved at v${created.version}.`);
          },
          onError: (err) => toast.push('Create failed', 'error', err instanceof Error ? err.message : undefined),
        }
      );
    }
  };

  const handlePreview = () => {
    if (dirty || !activePipeline || !sourceDataset) {
      toast.push('Save & select source', 'warning', 'Save the pipeline and choose an input dataset first.');
      return;
    }
    previewPipeline.mutate(
      {
        id: activePipeline.id,
        body: { version: activePipeline.version, source: { id: sourceDataset.id, version: sourceDataset.version } },
      },
      {
        onSuccess: (createdJob) => {
          setActiveJobId(createdJob.id);
          toast.push('Preview queued', 'info', `Dry-run job ${createdJob.id} started.`);
        },
        onError: (err) => toast.push('Preview failed', 'error', err instanceof Error ? err.message : undefined),
      }
    );
  };

  const handleExportRecipe = async (format: 'json' | 'python') => {
    if (!activePipeline || !token) return;
    try {
      const ext = format === 'python' ? 'py' : 'json';
      const res = await apiV2.downloadRecipe(
        token,
        activePipeline.id,
        activePipeline.version,
        format,
        `${activePipeline.name.replace(/\s+/g, '_')}_v${activePipeline.version}.${ext}`
      );
      toast.push('Recipe downloaded', 'success', `${res.filename} (${formatBytes(res.bytes)})`);
    } catch (err) {
      toast.push('Export failed', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const dialogRef = useDialogFocus(Boolean(approveOpen && job && report));
  const handleApprove = () => {
    if (!job || !derivedName.trim()) return;
    const needsRemovalConsent = (report?.removed ?? 0) > 0;
    if (needsRemovalConsent && !approveRemovals) {
      toast.push('Removal confirmation required', 'warning', 'Confirm row removals to continue.');
      return;
    }
    approveJob.mutate(
      {
        id: job.id,
        body: {
          version: job.version,
          name: derivedName.trim(),
          approve: true,
          approve_removals: needsRemovalConsent ? approveRemovals : false,
        },
      },
      {
        onSuccess: (derived) => {
          toast.push('Derived dataset created', 'success', `${derived.name} opened at v${derived.version}.`);
          setApproveOpen(false);
          navigate(`/datasets/${derived.id}`);
        },
        onError: (err) => toast.push('Approval failed', 'error', err instanceof Error ? err.message : undefined),
      }
    );
  };

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-2xl py-12">
        <EmptyState
          icon={<KeyRound className="h-6 w-6" />}
          title="Connect your bearer token"
          description="Cleaning pipelines and dry-run previews are owner-scoped."
          action={
            <Button variant="primary" onClick={openTokenGate}>
              <KeyRound className="h-4 w-4" />
              Enter bearer token
            </Button>
          }
        />
      </div>
    );
  }

  if (availability === 'unavailable') {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Visual Cleaning Pipelines
        </h1>
        <V2UnavailableNotice feature="Pipeline Builder & Async Previews" />
      </div>
    );
  }

  if (pipelinesQuery.isLoading || availability === 'checking') {
    return <PageSkeleton />;
  }

  const qualityChartData = report
    ? QUALITY_DIMENSIONS.map((d) => ({
        name: d.label,
        before: Number((report.before.dimensions[d.key] ?? 0).toFixed(2)),
        after: Number((report.after.dimensions[d.key] ?? 0).toFixed(2)),
      }))
    : [];

  return (
    <div className="animate-fade-in space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Cleaning Pipeline Builder
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Build reusable, versioned cleaning workflows with dry-run previews and explicit approval.
            No original dataset is ever modified directly.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={viewMode === 'canvas' ? 'primary' : 'secondary'}
            onClick={() => setViewMode('canvas')}
          >
            <Workflow className="h-3.5 w-3.5" />
            Canvas
          </Button>
          <Button
            size="sm"
            variant={viewMode === 'list' ? 'primary' : 'secondary'}
            onClick={() => setViewMode('list')}
          >
            <LayoutList className="h-3.5 w-3.5" />
            Step list
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setSelectedPipelineId(null);
              setName('Untitled Pipeline');
              setSteps([createDefaultStep('normalize', 'norm_1', sourceDataset?.columns[0] ?? 'column')]);
              setSelectedStepId('norm_1');
              setActiveJobId(null);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </Button>
        </div>
      </div>

      {/* Saved Pipelines & Templates bar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-3">
          <CardHeader title={`Saved Pipelines (${pipelines.length})`} />
          {pipelines.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">Save your first pipeline or load a template.</p>
          ) : (
            <ul className="max-h-56 divide-y divide-slate-100 overflow-y-auto dark:divide-navy-700/70">
              {pipelines.map((p) => (
                <li key={p.id} className="flex items-center justify-between px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => loadPipeline(p)}
                    className={`min-w-0 flex-1 cursor-pointer text-left ${
                      p.id === selectedPipelineId ? 'font-bold text-indigo-600 dark:text-indigo-300' : 'text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <p className="truncate text-xs">{p.name}</p>
                    <p className="font-mono text-[10px] text-slate-600 dark:text-slate-300">v{p.version} · {p.steps.length} steps</p>
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Duplicate ${p.name}`}
                      onClick={() =>
                        duplicatePipeline.mutate(
                          { id: p.id, body: { version: p.version, name: `${p.name} copy` } },
                          { onSuccess: (copy) => { loadPipeline(copy); toast.push('Pipeline duplicated', 'success'); } }
                        )
                      }
                      className="rounded p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-navy-700"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${p.name}`}
                      onClick={() => setDeleteTarget(p)}
                      className="rounded p-1 text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {(templatesQuery.data ?? []).length > 0 && (
            <div className="border-t border-slate-100 p-3 dark:border-navy-700">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Templates
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(templatesQuery.data ?? []).map((t) => (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => loadTemplate(t)}
                    className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-indigo-300 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-200"
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* Main Editor */}
        <div className="space-y-4 lg:col-span-9">
          {/* Toolbar */}
          <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-label="Pipeline name"
                className="w-56 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-semibold text-slate-900 dark:border-navy-600 dark:bg-navy-900 dark:text-white"
              />
              {activePipeline && <Badge tone="indigo">v{activePipeline.version}</Badge>}
              <Badge tone={validationErrors.length === 0 ? 'teal' : 'rose'}>
                {validationErrors.length === 0 ? 'Validated' : `${validationErrors.length} error(s)`}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={sourceDatasetId}
                onChange={(e) => { setActiveJobId(null); setApproveOpen(false); setSourceDatasetId(e.target.value); }}
                aria-label="Input dataset"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
              >
                {datasets.map((ds) => (
                  <option key={ds.id} value={ds.id}>
                    Input: {ds.name} (v{ds.version})
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                variant="secondary"
                loading={createPipeline.isPending || updatePipeline.isPending}
                onClick={handleSave}
              >
                <Save className="h-3.5 w-3.5" />
                Save
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={dirty || !activePipeline || !sourceDataset || validationErrors.length > 0}
                loading={previewPipeline.isPending}
                onClick={handlePreview}
              >
                <Play className="h-3.5 w-3.5" />
                Dry-run preview
              </Button>
              {activePipeline && (
                <>
                  <Button size="xs" variant="ghost" onClick={() => void handleExportRecipe('json')}>
                    <Download className="h-3.5 w-3.5" />
                    JSON
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => void handleExportRecipe('python')}>
                    <Download className="h-3.5 w-3.5" />
                    Python
                  </Button>
                </>
              )}
            </div>
          </Card>

          {dirty && <p role="status" className="text-sm">Save these edits before previewing or scheduling. Downloads use the last saved version.</p>}
          {/* Validation errors */}
          {validationErrors.length > 0 && (
            <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
              <ul className="ml-4 list-disc space-y-0.5">
                {validationErrors.map((e, i) => (
                  <li key={i}>{e.message}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Palette */}
          <Card className="p-3.5">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Operation palette (click or drag onto canvas)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {PIPELINE_STEP_CATALOG.map((meta) => (
                <button
                  key={meta.op}
                  type="button"
                  draggable
                  onDragStart={(e: DragEvent) => e.dataTransfer.setData('application/dg-op', meta.op)}
                  onClick={() => addStep(meta.op)}
                  title={meta.description}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-indigo-400 hover:bg-indigo-50 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-200"
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: meta.color }} />
                  {meta.label}
                </button>
              ))}
            </div>
          </Card>

          {/* Dual Canvas / Accessible Step List + Inspector */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <Card className="xl:col-span-7">
              {viewMode === 'canvas' ? (
                <div
                  className="h-[340px] w-full overflow-hidden rounded-2xl bg-slate-50/70 dark:bg-navy-950/60"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const op = e.dataTransfer.getData('application/dg-op') as V2StepOp;
                    if (op) addStep(op);
                  }}
                >
                  <ReactFlow
                    nodes={flowNodes}
                    edges={flowEdges}
                    fitView
                    fitViewOptions={{ padding: 0.28 }}
                    onConnect={onCanvasConnect}
                    onNodeClick={(_, node) => setSelectedStepId(node.id)}
                    proOptions={{ hideAttribution: true }}
                  >
                    <Background gap={20} size={1} />
                    <Controls showInteractive={false} />
                  </ReactFlow>
                </div>
              ) : (
                <ol className="divide-y divide-slate-100 p-2 dark:divide-navy-700/70">
                  {steps.map((step, idx) => (
                    <li
                      key={step.id}
                      className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 ${
                        step.id === selectedStepId ? 'bg-indigo-50/70 dark:bg-indigo-500/15' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedStepId(step.id)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                      >
                        <span className="font-mono text-xs text-slate-600 dark:text-slate-300">#{idx + 1}</span>
                        <Badge tone="indigo">{step.op}</Badge>
                        <span className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-white">
                          {step.id}
                        </span>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button size="xs" variant="ghost" disabled={idx === 0} onClick={() => moveStep(idx, -1)} aria-label="Move step up">
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="xs" variant="ghost" disabled={idx === steps.length - 1} onClick={() => moveStep(idx, 1)} aria-label="Move step down">
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="xs" variant="ghost" onClick={() => removeStep(step.id)} aria-label="Remove step" className="text-rose-500">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </Card>

            {/* Step Config Inspector */}
            <Card className="p-4 xl:col-span-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Step configuration
                </h3>
                {selectedStep && (
                  <Button size="xs" variant="ghost" onClick={() => removeStep(selectedStep.id)} className="text-rose-500">
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </Button>
                )}
              </div>

              {!selectedStep ? (
                <p className="py-8 text-center text-xs text-slate-600 dark:text-slate-300">
                  Select a step on the canvas or step list to configure its parameters.
                </p>
              ) : (
                <div className="space-y-3 text-xs">
                  <div className="flex items-center gap-2">
                    <Badge tone="indigo">{selectedStep.op}</Badge>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {selectedStep.id}
                    </span>
                  </div>

                  {/* Dependencies */}
                  {steps.length > 1 && (
                    <div>
                      <p className="mb-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Depends on (preceding steps only)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {steps
                          .slice(0, steps.findIndex((s) => s.id === selectedStep.id))
                          .map((prevStep) => {
                            const checked = (selectedStep.after ?? []).includes(prevStep.id);
                            return (
                              <label key={prevStep.id} className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 px-2 py-0.5 font-mono text-[10px] dark:border-navy-600">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const nextAfter = e.target.checked
                                      ? [...(selectedStep.after ?? []), prevStep.id]
                                      : (selectedStep.after ?? []).filter((d) => d !== prevStep.id);
                                    updateStep(selectedStep.id, { after: nextAfter });
                                  }}
                                  className="accent-indigo-600"
                                />
                                {prevStep.id}
                              </label>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Discriminated step fields */}
                  {selectedStep.op === 'normalize' && (
                    <>
                      <input
                        type="text"
                        aria-label="Step columns" value={selectedStep.columns.join(',')}
                        onChange={(e) =>
                          updateStep(selectedStep.id, {
                            columns: e.target.value.split(',').map((s) => s.trim()),
                          })
                        }
                        placeholder="Columns (comma-separated)"
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                      />
                      <select
                        aria-label="Transformation method" value={selectedStep.method}
                        onChange={(e) =>
                          updateStep(selectedStep.id, {
                            method: e.target.value as 'strip' | 'lower' | 'upper' | 'casefold',
                          })
                        }
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                      >
                        <option value="strip">strip</option>
                        <option value="lower">lower</option>
                        <option value="upper">upper</option>
                        <option value="casefold">casefold</option>
                      </select>
                    </>
                  )}

                  {selectedStep.op === 'fill' && (
                    <>
                      <input
                        type="text"
                        aria-label="Step column"
                        value={selectedStep.column}
                        onChange={(e) => updateStep(selectedStep.id, { column: e.target.value })}
                        placeholder="Column"
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                      />
                      <select
                        aria-label="Transformation method" value={selectedStep.method}
                        onChange={(e) => {
                          const m = e.target.value as 'constant' | 'median' | 'mean' | 'mode';
                          updateStep(selectedStep.id, { method: m, value: m === 'constant' ? '' : null });
                        }}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                      >
                        <option value="median">median</option>
                        <option value="mean">mean</option>
                        <option value="mode">mode</option>
                        <option value="constant">constant</option>
                      </select>
                      {selectedStep.method === 'constant' && (
                        <input
                          type="text"
                          value={selectedStep.value === null || selectedStep.value === undefined ? '' : String(selectedStep.value)}
                          onChange={(e) => updateStep(selectedStep.id, { value: e.target.value })}
                          placeholder="Constant fill value"
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                        />
                      )}
                    </>
                  )}

                  {selectedStep.op === 'convert' && (
                    <>
                      <input
                        type="text"
                        aria-label="Step column"
                        value={selectedStep.column}
                        onChange={(e) => updateStep(selectedStep.id, { column: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                      />
                      <select
                        aria-label="Conversion or rename target" value={selectedStep.to}
                        onChange={(e) =>
                          updateStep(selectedStep.id, { to: e.target.value as 'text' | 'number' | 'date' | 'boolean' })
                        }
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                      >
                        <option value="text">text</option>
                        <option value="number">number</option>
                        <option value="date">date</option>
                        <option value="boolean">boolean</option>
                      </select>
                    </>
                  )}

                  {selectedStep.op === 'duplicates' && (
                    <>
                      <input
                        type="text"
                        aria-label="Duplicate key columns"
                        value={selectedStep.keys.join(',')}
                        onChange={(e) =>
                          updateStep(selectedStep.id, {
                            keys: e.target.value.split(',').map((s) => s.trim()),
                          })
                        }
                        placeholder="Key columns (comma-separated)"
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                      />
                      <label className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={selectedStep.remove}
                          onChange={(e) => updateStep(selectedStep.id, { remove: e.target.checked })}
                          className="accent-rose-600"
                        />
                        Remove duplicate rows (requires explicit removal consent at approval)
                      </label>
                    </>
                  )}

                  {selectedStep.op === 'match' && (
                    <>
                      <input
                        type="text"
                        aria-label="Step column"
                        value={selectedStep.column}
                        onChange={(e) => updateStep(selectedStep.id, { column: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                      />
                      <div className="flex items-center gap-2">
                        <span>Threshold:</span>
                        <input
                          type="range"
                          min={0.5}
                          max={1}
                          step={0.01}
                          aria-label="Similarity threshold" value={selectedStep.threshold}
                          onChange={(e) => updateStep(selectedStep.id, { threshold: Number(e.target.value) })}
                          className="flex-1 accent-indigo-600"
                        />
                        <span className="font-mono font-semibold">{selectedStep.threshold.toFixed(2)}</span>
                      </div>
                    </>
                  )}

                  {selectedStep.op === 'rename' && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        aria-label="Step column"
                        value={selectedStep.column}
                        onChange={(e) => updateStep(selectedStep.id, { column: e.target.value })}
                        placeholder="From"
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                      />
                      <input
                        type="text"
                        aria-label="Conversion or rename target" value={selectedStep.to}
                        onChange={(e) => updateStep(selectedStep.id, { to: e.target.value })}
                        placeholder="To"
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                      />
                    </div>
                  )}

                  {(selectedStep.op === 'validate' || selectedStep.op === 'select') && (
                    <input
                      type="text"
                      aria-label="Step columns" value={selectedStep.columns.join(',')}
                      onChange={(e) =>
                        updateStep(selectedStep.id, {
                          columns: e.target.value.split(',').map((s) => s.trim()),
                          ...(selectedStep.op === 'validate' && {
                            types: Object.fromEntries(Object.entries(selectedStep.types ?? {}).filter(([key]) =>
                              e.target.value.split(',').map(c => c.trim()).includes(key))),
                          }),
                        })
                      }
                      placeholder="Columns (comma-separated)"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                    />
                  )}

                  {selectedStep.op === 'validate' && selectedStep.columns.filter(Boolean).map((column, i) =>
                    <label className="block" key={i}>Expected type for {column}
                      <select className="ml-2 rounded border p-1 dark:bg-navy-900" value={selectedStep.types?.[column] ?? ''}
                        onChange={e => {
                          const types = new Map(Object.entries(selectedStep.types ?? {}));
                          if (e.target.value) types.set(column, e.target.value as 'text' | 'number' | 'date' | 'boolean');
                          else types.delete(column);
                          updateStep(selectedStep.id, { types: Object.fromEntries(types) });
                        }}>
                        <option value="">Any</option>
                        {['text','number','date','boolean'].map(t => <option key={t}>{t}</option>)}
                      </select>
                    </label>)}
                  {selectedStep.op === 'rules' && <RuleFields key={selectedStep.id} rules={selectedStep.rules}
                    onChange={rules => updateStep(selectedStep.id, { rules })} />}
                  {selectedStep.op === 'filter' && (
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={selectedStep.where.column}
                        onChange={(e) =>
                          updateStep(selectedStep.id, { where: { ...selectedStep.where, column: e.target.value } })
                        }
                        placeholder="Column"
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                      />
                      <select
                        aria-label="Filter operator" value={selectedStep.where.operator}
                        onChange={(e) =>
                          updateStep(selectedStep.id, {
                            where: { ...selectedStep.where, operator: e.target.value as typeof selectedStep.where.operator },
                          })
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                      >
                        {['eq', 'ne', 'lt', 'le', 'gt', 'ge', 'contains', 'missing'].map((op) => (
                          <option key={op} value={op}>{op}</option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={selectedStep.where.value === null || selectedStep.where.value === undefined ? '' : String(selectedStep.where.value)}
                        onChange={(e) =>
                          updateStep(selectedStep.id, { where: { ...selectedStep.where, value: e.target.value || null } })
                        }
                        placeholder="Value"
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                      />
                    </div>
                  )}

                  {selectedStep.op === 'export' && (
                    <select
                      aria-label="File format" value={selectedStep.format}
                      onChange={(e) =>
                        updateStep(selectedStep.id, { format: e.target.value as 'csv' | 'json' | 'xlsx' })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                    >
                      <option value="csv">csv</option>
                      <option value="json">json</option>
                      <option value="xlsx">xlsx</option>
                    </select>
                  )}
                </div>
              )}
            </Card>
          </div>

          {/* Async job progress */}
          {job && (
            <JobTrackerBanner
              job={job}
              cancelling={cancelJob.isPending}
              retrying={retryJob.isPending}
              onCancel={() => cancelJob.mutate({ id: job.id, version: job.version })}
              onRetry={() =>
                retryJob.mutate(
                  { id: job.id, version: job.version },
                  { onSuccess: (next) => setActiveJobId(next.id) }
                )
              }
            />
          )}

          {/* Dry-run Preview Results & Explicit Approval */}
          {report && job && (
            <Card>
              <CardHeader
                title="Dry-Run Preview Comparison"
                description={`Quality ${formatScore(report.before.score)} → ${formatScore(report.after.score)} · ${report.removed} row(s) removed`}
                action={
                  <Button
                    size="sm"
                    variant="teal"
                    disabled={Boolean(job.derived)}
                    onClick={() => {
                      setDerivedName(`${name} — derived`);
                      setApproveRemovals(false);
                      setApproveOpen(true);
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {job.derived ? `Approved (${job.derived.id})` : 'Approve as new dataset'}
                  </Button>
                }
              />
              <div className="space-y-5 p-5">
                <p className="text-sm">Source {sourceDataset?.name} · v{pinned?.version} · {report.columns.join(', ')}</p>
                {report.warnings.map(w => <p key={w} className="text-xs">{w}</p>)}
                <PreviewEvidence key={job.id} jobId={job.id} />
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={qualityChartData} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                      <XAxis dataKey="name" tick={{ fill: 'var(--chart-text)', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis domain={[0, 100]} tick={{ fill: 'var(--chart-text)', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--chart-tooltip-bg)',
                          color: 'var(--chart-tooltip-text)',
                          border: 'none',
                          borderRadius: '10px',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="before" name="Before" fill="#94a3b8" radius={[6, 6, 0, 0]} maxBarSize={26} />
                      <Bar dataKey="after" name="After preview" fill="#0d9488" radius={[6, 6, 0, 0]} maxBarSize={26} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div role="region" aria-label="Pipeline step results" tabIndex={0} className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 dark:bg-navy-900 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2">Step</th>
                        <th className="px-3 py-2">Op</th>
                        <th className="px-3 py-2 text-right">Rows before</th>
                        <th className="px-3 py-2 text-right">Rows after</th>
                        <th className="px-3 py-2 text-right">Affected</th>
                        <th className="px-3 py-2 text-right">Findings</th>
                        <th className="px-4 py-2 text-right">Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-navy-700/60">
                      {report.steps.map((s) => (
                        <tr key={s.id}>
                          <td className="px-4 py-2 font-mono font-semibold text-slate-900 dark:text-white">{s.id}</td>
                          <td className="px-3 py-2"><Badge tone="indigo">{s.op}</Badge></td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">{s.rows_before}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">{s.rows_after}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">{s.affected}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">{s.findings}</td>
                          <td className="px-4 py-2 text-right font-mono tabular-nums">
                            {s.score !== null && s.score !== undefined ? formatScore(s.score) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Card>
          )}

          {/* Schedules (preview-only) */}
          {activePipeline && (
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                  <CalendarClock className="h-4 w-4 text-indigo-500" />
                  Preview Schedules (read-only pinned revision)
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <input
                    type="number"
                    min={15}
                    max={43200}
                    value={scheduleInterval}
                    onChange={(e) => setScheduleInterval(Number(e.target.value))}
                    aria-label="Schedule interval in minutes"
                    className="w-24 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                  />
                  <span className="text-slate-500">min</span>
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={dirty || !sourceDataset || validationErrors.length > 0}
                    loading={createSchedule.isPending}
                    onClick={() =>
                      sourceDataset &&
                      createSchedule.mutate(
                        {
                          id: activePipeline.id,
                          body: {
                            version: activePipeline.version,
                            source: { id: sourceDataset.id, version: sourceDataset.version },
                            interval_minutes: scheduleInterval,
                          },
                        },
                        {
                          onSuccess: () => toast.push('Schedule created', 'success'),
                          onError: (err) => toast.push('Schedule failed', 'error', err instanceof Error ? err.message : undefined),
                        }
                      )
                    }
                  >
                    Add schedule
                  </Button>
                </div>
              </div>
              {(schedulesQuery.data?.items ?? []).length > 0 && (
                <ul className="mt-3 space-y-1.5 text-xs">
                  {(schedulesQuery.data?.items ?? []).map((sch) => (
                    <li
                      key={sch.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 dark:bg-navy-900/60"
                    >
                      <span className="font-mono text-slate-700 dark:text-slate-300">
                        {sch.pipeline.id} v{sch.pipeline.version} · every {sch.interval_minutes}m · next {formatTimestamp(sch.next_at)}
                      </span>
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => deleteSchedule.mutate({ id: sch.id, version: sch.version })}
                        className="text-rose-500"
                      >
                        Remove
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>
      </div>

      {pipelinesQuery.isError && <ErrorBanner error={pipelinesQuery.error} />}

      {/* Approval Modal */}
      {approveOpen && job && report && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          ref={dialogRef}
          onKeyDown={e => { if (e.key === 'Escape') setApproveOpen(false); }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="approve-pipeline-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setApproveOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-navy-600 dark:bg-navy-800">
            <h2 id="approve-pipeline-title" className="text-base font-semibold text-slate-900 dark:text-white">
              Approve pipeline into new dataset
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Creates a brand-new v1 dataset at v0 without modifying the original table. Quality{' '}
              <strong>{formatScore(report.before.score)} → {formatScore(report.after.score)}</strong>.
            </p>
            <div className="mt-4 space-y-3">
              <input
                type="text"
                value={derivedName}
                onChange={(e) => setDerivedName(e.target.value)}
                aria-label="New derived dataset name"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-navy-600 dark:bg-navy-900 dark:text-white"
              />
              {report.removed > 0 && (
                <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
                  <input
                    type="checkbox"
                    checked={approveRemovals}
                    onChange={(e) => setApproveRemovals(e.target.checked)}
                    className="mt-0.5 accent-rose-600"
                  />
                  <span>
                    I explicitly approve removing <strong>{report.removed}</strong> row(s) in the new
                    derived dataset.
                  </span>
                </label>
              )}
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setApproveOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="teal"
                disabled={!derivedName.trim() || (report.removed > 0 && !approveRemovals)}
                loading={approveJob.isPending}
                onClick={handleApprove}
              >
                Create derived dataset
              </Button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete pipeline "${deleteTarget?.name}"?`}
        description="Removes this saved pipeline definition. Derived datasets created from earlier runs remain preserved."
        confirmLabel="Delete pipeline"
        destructive
        loading={deletePipeline.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          deletePipeline.mutate(
            { id: deleteTarget.id, version: deleteTarget.version },
            {
              onSuccess: () => {
                toast.push('Pipeline deleted', 'success');
                if (selectedPipelineId === deleteTarget.id) setSelectedPipelineId(null);
                setDeleteTarget(null);
              },
              onError: (err) => toast.push('Delete failed', 'error', err instanceof Error ? err.message : undefined),
            }
          );
        }}
      />
    </div>
  );
}
