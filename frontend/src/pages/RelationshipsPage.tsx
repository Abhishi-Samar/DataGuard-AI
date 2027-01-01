import { useDialogFocus } from '../lib/useDialogFocus';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  type Edge as FlowEdge,
  type Node as FlowNode,
} from '@xyflow/react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  GitFork,
  KeyRound,
  Link2,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useDatasets } from '../api/queries';
import { apiV2 } from '../api/client-v2';
import {
  useAnalyzeV2Group,
  useCancelV2Job,
  useCreateV2Group,
  useDeleteV2Group,
  useRetryV2Job,
  useUpdateV2Group,
  useV2Availability,
  useV2Group,
  useV2Groups,
  useV2Job,
  useV2JobRows,
} from '../api/queries-v2';
import type {
  V2Group,
  V2GroupReport,
  V2Link,
  V2Mapping,
  V2Pair,
  V2Ref,
} from '../api/types-v2';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatCell, formatNumber } from '../lib/format';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { PageSkeleton } from '../components/ui/Skeleton';
import { JobTrackerBanner } from '../components/v2/JobTrackerBanner';
import { V2UnavailableNotice } from '../components/v2/V2UnavailableNotice';

const CARDINALITY_LABELS: Record<string, string> = {
  one_to_one: '1 : 1',
  one_to_many: '1 : N',
  many_to_one: 'N : 1',
  many_to_many: 'N : M',
  unknown: '? : ?',
};

export function RelationshipsPage() {
  const { isAuthenticated, token, openTokenGate } = useAuth();
  const toast = useToast();
  const availability = useV2Availability();
  const datasetsQuery = useDatasets();
  const groupsQuery = useV2Groups(0, 50);

  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newMemberIds, setNewMemberIds] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<V2Group | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  // Add/confirm relationship editor state
  const [linkChild, setLinkChild] = useState('');
  const [linkParent, setLinkParent] = useState('');
  const [linkChildKey, setLinkChildKey] = useState('');
  const [linkParentKey, setLinkParentKey] = useState('');
  const [linkMode, setLinkMode] = useState<'exact' | 'fuzzy'>('exact');
  const [linkThreshold, setLinkThreshold] = useState(0.9);
  const [linkCompareLeft, setLinkCompareLeft] = useState('');
  const [linkCompareRight, setLinkCompareRight] = useState('');
  const [linkConfirmed, setLinkConfirmed] = useState(false);

  // Evidence filters
  const [evidenceOffset, setEvidenceOffset] = useState(0);
  const [filterDataset, setFilterDataset] = useState('');
  const [filterKind, setFilterKind] = useState('');
  const [filterQuery, setFilterQuery] = useState('');

  const createGroup = useCreateV2Group();
  const updateGroup = useUpdateV2Group();
  const deleteGroup = useDeleteV2Group();
  const analyzeGroup = useAnalyzeV2Group();
  const cancelJob = useCancelV2Job();
  const retryJob = useRetryV2Job();

  const groupQuery = useV2Group(selectedGroupId ?? undefined);
  const group = groupQuery.data ?? null;
  const jobQuery = useV2Job(activeJobId);
  const job = group && jobQuery.data?.group?.id === group.id &&
    jobQuery.data.group.version === group.version ? jobQuery.data : null;
  const report =
    job?.state === 'succeeded' && job.result?.kind === 'relationships'
      ? (job.result as V2GroupReport)
      : null;

  const rowsQuery = useV2JobRows(
    activeJobId,
    Boolean(job?.state === 'succeeded' && job.total > 0),
    evidenceOffset,
    25
  );

  const datasets = useMemo(() => datasetsQuery.data ?? [], [datasetsQuery.data]);
  const datasetById = useMemo(
    () => new Map(datasets.map((d) => [d.id, d])),
    [datasets]
  );

  useEffect(() => {
    if (!selectedGroupId && groupsQuery.data?.items.length) {
      setSelectedGroupId(groupsQuery.data.items[0].id);
    }
  }, [groupsQuery.data, selectedGroupId]);

  useEffect(() => {
    if (group && group.sources.length >= 2) {
      if (!linkChild || !group.sources.some((s) => s.id === linkChild)) {
        setLinkChild(group.sources[0].id);
      }
      if (!linkParent || !group.sources.some((s) => s.id === linkParent) || linkParent === linkChild) {
        setLinkParent(group.sources.find((item) => item.id !== (linkChild || group.sources[0].id))!.id);
      }
    }
  }, [group, linkChild, linkParent]);

  // Build React Flow graph from group sources (nodes), confirmed edges (solid teal), and suggestions (dashed amber)
  const { flowNodes, flowEdges } = useMemo(() => {
    if (!group) return { flowNodes: [] as FlowNode[], flowEdges: [] as FlowEdge[] };

    const cols = Math.min(3, Math.max(1, group.sources.length));
    const nodes: FlowNode[] = group.sources.map((ref, idx) => {
      const ds = datasetById.get(ref.id);
      const colIdx = idx % cols;
      const rowIdx = Math.floor(idx / cols);
      return {
        id: ref.id,
        position: { x: colIdx * 310 + 20, y: rowIdx * 210 + 20 },
        data: {
          label: (
            <div className="min-w-[200px] text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                  {ds?.name ?? ref.id}
                </span>
                <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                  v{ref.version}
                </span>
              </div>
              <p className="mt-1 text-[10px] text-slate-600 dark:text-slate-300">
                {ds ? `${formatNumber(ds.rows, 0)} rows · ${ds.columns.length} cols` : 'Dataset ref'}
              </p>
              {ds && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {ds.columns.slice(0, 4).map((c) => (
                    <span
                      key={c}
                      className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9px] text-slate-600 dark:bg-navy-700 dark:text-slate-300"
                    >
                      {c}
                    </span>
                  ))}
                  {ds.columns.length > 4 && (
                    <span className="text-[9px] text-slate-600 dark:text-slate-300">+{ds.columns.length - 4}</span>
                  )}
                </div>
              )}
            </div>
          ),
        },
        style: {
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-strong)',
          borderRadius: '14px',
          padding: '10px 12px',
          boxShadow: '0 2px 10px rgba(15,23,42,0.08)',
        },
      };
    });

    const edges: FlowEdge[] = [];
    // Confirmed relationships
    const confirmedLinks = group.relationships ?? [];
    confirmedLinks.forEach((rel, idx) => {
      const stats = report?.edges.find((e) => e.relationship === idx);
      const labelParts = [
        `${rel.child_key.join(' + ')} → ${rel.parent_key.join(' + ')}`,
        stats ? CARDINALITY_LABELS[stats.cardinality] ?? stats.cardinality : rel.mode,
      ];
      if (stats && stats.orphans > 0) labelParts.push(`${stats.orphans} orphans`);
      edges.push({
        id: `confirmed-${idx}`,
        source: rel.child,
        target: rel.parent,
        label: labelParts.join(' · '),
        animated: false,
        style: { stroke: '#0d9488', strokeWidth: 2.5 },
        labelStyle: { fontSize: 10, fontWeight: 600, fill: '#0f766e' },
        labelBgStyle: { fill: 'var(--bg-surface)', fillOpacity: 0.92 },
        markerEnd: { type: MarkerType.ArrowClosed, color: '#0d9488' },
      });
    });

    // Suggested mappings (clearly dashed amber, distinct from confirmed)
    (report?.mappings ?? []).forEach((m, idx) => {
      const alreadyConfirmed = confirmedLinks.some(
        (r) =>
          r.child === m.child &&
          r.parent === m.parent &&
          r.child_key.join(',') === m.child_key.join(',') &&
          r.parent_key.join(',') === m.parent_key.join(',')
      );
      if (alreadyConfirmed) return;
      edges.push({
        id: `suggested-${idx}`,
        source: m.child,
        target: m.parent,
        label: `Suggested: ${m.child_key.join('+')} → ${m.parent_key.join('+')} (cov ${m.coverage.toFixed(2)})`,
        style: { stroke: '#d97706', strokeWidth: 2, strokeDasharray: '6 4' },
        labelStyle: { fontSize: 10, fontWeight: 500, fill: '#b45309' },
        labelBgStyle: { fill: 'var(--bg-surface)', fillOpacity: 0.92 },
        markerEnd: { type: MarkerType.ArrowClosed, color: '#d97706' },
      });
    });

    return { flowNodes: nodes, flowEdges: edges };
  }, [group, datasetById, report]);

  // Shared column names across member datasets for side-by-side schema comparison
  const schemaMatrix = useMemo(() => {
    if (!group) return [];
    const allCols = new Set<string>();
    group.sources.forEach((ref) => {
      datasetById.get(ref.id)?.columns.forEach((c) => allCols.add(c));
    });
    return Array.from(allCols).sort();
  }, [group, datasetById]);

  const filteredEvidence = useMemo(() => {
    const items = rowsQuery.data?.items ?? [];
    return items.filter((rec) => {
      if (filterDataset && rec.dataset !== filterDataset) return false;
      const kind = String(rec.values.kind ?? '');
      if (filterKind && kind !== filterKind) return false;
      if (filterQuery.trim()) {
        const q = filterQuery.toLowerCase();
        const blob = `${rec.dataset ?? ''} ${rec.column ?? ''} ${JSON.stringify(rec.values)}`.toLowerCase();
        if (!blob.includes(q)) return false;
      }
      return true;
    });
  }, [rowsQuery.data, filterDataset, filterKind, filterQuery]);

  const dialogRef = useDialogFocus(createOpen);
  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-2xl py-12">
        <EmptyState
          icon={<KeyRound className="h-6 w-6" />}
          title="Connect your bearer token"
          description="Cross-dataset relationship groups are owner-scoped. Enter your token to inspect or validate related datasets."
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
          Cross-Dataset Relationships
        </h1>
        <V2UnavailableNotice feature="Cross-Dataset Validation & Relationship Graph" />
      </div>
    );
  }

  if (groupsQuery.isLoading || availability === 'checking') {
    return <PageSkeleton />;
  }

  const handleCreateGroup = () => {
    if (!newGroupName.trim() || newMemberIds.length < 2) return;
    const sources: V2Ref[] = newMemberIds.map((id) => ({
      id,
      version: datasetById.get(id)?.version ?? 0,
    }));
    createGroup.mutate(
      { name: newGroupName.trim(), sources, relationships: [] },
      {
        onSuccess: (created) => {
          toast.push('Group created', 'success', `${created.name} ready for key discovery.`);
          setActiveJobId(null);
          setSelectedGroupId(created.id);
          setCreateOpen(false);
          setNewGroupName('');
          setNewMemberIds([]);
        },
        onError: (err) => {
          toast.push('Create failed', 'error', err instanceof Error ? err.message : undefined);
        },
      }
    );
  };

  const handleAddLink = () => {
    if (!group || !linkConfirmed) return;
    const childKeys = linkChildKey.split(',').map((s) => s.trim()).filter(Boolean);
    const parentKeys = linkParentKey.split(',').map((s) => s.trim()).filter(Boolean);
    if (childKeys.length < 1 || childKeys.length > 3 || childKeys.length !== parentKeys.length) {
      toast.push('Invalid keys', 'error', 'Specify 1–3 matching comma-separated key columns on each side.');
      return;
    }
    if (linkChild === linkParent) {
      toast.push('Invalid link', 'error', 'Child and parent datasets must be distinct.');
      return;
    }
    const compare: V2Pair[] =
      linkMode === 'exact' && linkCompareLeft.trim() && linkCompareRight.trim()
        ? [{ left: linkCompareLeft.trim(), right: linkCompareRight.trim() }]
        : [];

    const newLink: V2Link = {
      child: linkChild,
      parent: linkParent,
      child_key: childKeys,
      parent_key: parentKeys,
      mode: linkMode,
      threshold: linkThreshold,
      compare,
      confirmed: true,
    };

    updateGroup.mutate(
      {
        id: group.id,
        body: {
          version: group.version,
          name: group.name,
          sources: group.sources,
          relationships: [...(group.relationships ?? []), newLink],
        },
      },
      {
        onSuccess: () => {
          toast.push('Relationship confirmed', 'success', 'Run analysis to validate this link.');
          setLinkConfirmed(false);
          setLinkChildKey('');
          setLinkParentKey('');
          setLinkCompareLeft('');
          setLinkCompareRight('');
        },
        onError: (err) => {
          toast.push('Update failed', 'error', err instanceof Error ? err.message : undefined);
        },
      }
    );
  };

  const confirmSuggestedMapping = (mapping: V2Mapping) => {
    if (!group) return;
    const newLink: V2Link = {
      child: mapping.child,
      parent: mapping.parent,
      child_key: mapping.child_key,
      parent_key: mapping.parent_key,
      mode: 'exact',
      threshold: 0.9,
      compare: [],
      confirmed: true,
    };
    updateGroup.mutate(
      {
        id: group.id,
        body: {
          version: group.version,
          name: group.name,
          sources: group.sources,
          relationships: [...(group.relationships ?? []), newLink],
        },
      },
      {
        onSuccess: () => {
          toast.push('Suggested link confirmed', 'success', 'Re-run analysis to check orphans and cardinality.');
        },
        onError: (err) => {
          toast.push('Could not confirm', 'error', err instanceof Error ? err.message : undefined);
        },
      }
    );
  };

  const removeLink = (index: number) => {
    if (!group) return;
    updateGroup.mutate(
      {
        id: group.id,
        body: {
          version: group.version,
          name: group.name,
          sources: group.sources,
          relationships: (group.relationships ?? []).filter((_, i) => i !== index),
        },
      },
      {
        onSuccess: () => toast.push('Relationship removed', 'info'),
        onError: (err) => toast.push('Remove failed', 'error', err instanceof Error ? err.message : undefined),
      }
    );
  };

  const runAnalysis = () => {
    if (!group) return;
    setEvidenceOffset(0);
    setFilterDataset('');
    setFilterKind('');
    setFilterQuery('');
    analyzeGroup.mutate(
      { id: group.id, version: group.version },
      {
        onSuccess: (createdJob) => {
          setActiveJobId(createdJob.id);
          toast.push('Validation queued', 'info', `Job ${createdJob.id} submitted.`);
        },
        onError: (err) => toast.push('Analysis failed', 'error', err instanceof Error ? err.message : undefined),
      }
    );
  };

  const handleExport = async (format: 'csv' | 'json') => {
    if (!activeJobId || !token) return;
    try {
      const res = await apiV2.downloadJobResult(
        token,
        activeJobId,
        format,
        `relationships_${activeJobId}.${format}`
      );
      toast.push('Report exported', 'success', `${res.filename} (${formatBytes(res.bytes)})`);
    } catch (err) {
      toast.push('Export failed', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const groups = groupsQuery.data?.items ?? [];

  return (
    <div className="animate-fade-in space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Cross-Dataset Relationships
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Group 2–6 version-pinned tables, discover candidate keys, confirm links and audit orphans,
            duplicates, conflicts and fuzzy matches.
          </p>
        </div>
        <Button variant="primary" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          New dataset group
        </Button>
      </div>

      {groupsQuery.isError && <ErrorBanner error={groupsQuery.error} onRetry={() => void groupsQuery.refetch()} />}

      {/* Group selector */}
      {groups.length === 0 && !createOpen ? (
        <EmptyState
          icon={<GitFork className="h-6 w-6" />}
          title="No dataset groups yet"
          description="Select 2 to 6 datasets to compare schemas side by side, discover candidate foreign keys and run cross-dataset integrity checks."
          action={
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Create first group
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Sidebar list of groups */}
          <Card className="lg:col-span-3">
            <CardHeader title={`Groups (${groups.length})`} />
            <ul className="divide-y divide-slate-100 dark:divide-navy-700/70">
              {groups.map((g) => {
                const active = g.id === selectedGroupId;
                return (
                  <li key={g.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedGroupId(g.id);
                        setActiveJobId(null);
                      }}
                      className={`w-full cursor-pointer px-4 py-3 text-left transition ${
                        active
                          ? 'bg-indigo-50/80 dark:bg-indigo-500/15'
                          : 'hover:bg-slate-50 dark:hover:bg-navy-750/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {g.name}
                        </span>
                        <Badge tone="neutral">v{g.version}</Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                        {g.sources.length} tables · {(g.relationships ?? []).length} confirmed links
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>

          {/* Active group workspace */}
          <div className="space-y-5 lg:col-span-9">
            {group && (
              <>
                <Card className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                          {group.name}
                        </h2>
                        <Badge tone="indigo">v{group.version}</Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                        Members: {group.sources.map((s) => `${datasetById.get(s.id)?.name ?? s.id} (v${s.version})`).join(', ')}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        loading={analyzeGroup.isPending}
                        onClick={runAnalysis}
                      >
                        <Play className="h-3.5 w-3.5" />
                        {(group.relationships ?? []).length ? 'Run validation' : 'Discover keys & links'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label="Delete group"
                        onClick={() => setDeleteTarget(group)}
                        className="text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </Card>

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

                {/* Interactive React Flow Relationship Graph */}
                <Card>
                  <CardHeader
                    title="Relationship Diagram"
                    description="Solid teal edges are confirmed relationships; dashed amber edges are unconfirmed suggestions."
                    action={
                      <div className="flex items-center gap-2 text-[11px]">
                        <Badge tone="teal" dot>Confirmed</Badge>
                        <Badge tone="amber" dot>Suggested</Badge>
                      </div>
                    }
                  />
                  <div className="h-[340px] w-full overflow-hidden rounded-b-2xl bg-slate-50/70 dark:bg-navy-950/60">
                    <ReactFlow
                      nodes={flowNodes}
                      edges={flowEdges}
                      fitView
                      nodesConnectable={false}
                      proOptions={{ hideAttribution: true }}
                    >
                      <Background gap={20} size={1} />
                      <Controls showInteractive={false} />
                      <MiniMap />
                    </ReactFlow>
                  </div>
                </Card>

                {/* Warnings */}
                {report && report.warnings.length > 0 && (
                  <div className="rounded-xl border border-amber-300/70 bg-amber-50/80 p-3.5 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
                    {report.warnings.map((w, i) => (
                      <p key={i}>{w}</p>
                    ))}
                  </div>
                )}

                {/* Suggested mappings cards */}
                {report && report.mappings.length > 0 && (
                  <Card>
                    <CardHeader
                      title={`Suggested Relationships (${report.mappings.length})`}
                      description="Coverage and similarity scores are descriptive — not probabilities. Confirm explicitly to validate."
                    />
                    <div className="grid grid-cols-1 gap-3 p-5 md:grid-cols-2">
                      {report.mappings.map((m, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 dark:border-amber-500/30 dark:bg-amber-500/5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                                {datasetById.get(m.child)?.name ?? m.child} →{' '}
                                {datasetById.get(m.parent)?.name ?? m.parent}
                              </span>
                              <p className="mt-1 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                {m.child_key.join(' + ')} → {m.parent_key.join(' + ')}
                              </p>
                            </div>
                            <Badge tone={m.compatible ? 'teal' : 'rose'}>
                              {m.compatible ? 'Compatible' : 'Mismatch'}
                            </Badge>
                          </div>
                          <div className="mt-2.5 flex flex-wrap gap-3 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                            <span>cov: {m.coverage.toFixed(3)}</span>
                            <span>name: {m.name_similarity.toFixed(3)}</span>
                            <span>rank: {m.rank_score.toFixed(3)}</span>
                            <span>checked: {m.checked}</span>
                          </div>
                          <div className="mt-3 flex justify-end">
                            <Button
                              size="xs"
                              variant="primary"
                              loading={updateGroup.isPending}
                              onClick={() => confirmSuggestedMapping(m)}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Confirm link
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                )}

                {/* Candidate keys */}
                {report && report.keys.length > 0 && (
                  <Card>
                    <CardHeader title="Candidate Keys" />
                    <div role="region" aria-label="Candidate keys" tabIndex={0} className="overflow-x-auto">
                      <table className="w-full min-w-[500px] text-left text-xs">
                        <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 dark:bg-navy-900 dark:text-slate-400">
                          <tr>
                            <th className="px-4 py-2.5">Dataset</th>
                            <th className="px-4 py-2.5">Key columns</th>
                            <th className="px-4 py-2.5 text-right">Unique</th>
                            <th className="px-4 py-2.5 text-right">Missing</th>
                            <th className="px-4 py-2.5">Primary candidate</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-navy-700/60">
                          {report.keys.map((k, idx) => (
                            <tr key={idx}>
                              <td className="px-4 py-2 font-medium text-slate-900 dark:text-white">
                                {datasetById.get(k.dataset)?.name ?? k.dataset}
                              </td>
                              <td className="px-4 py-2 font-mono">{k.columns.join(' + ')}</td>
                              <td className="px-4 py-2 text-right font-mono tabular-nums">{k.unique}</td>
                              <td className="px-4 py-2 text-right font-mono tabular-nums">{k.missing}</td>
                              <td className="px-4 py-2">
                                <Badge tone={k.primary_candidate ? 'teal' : 'neutral'}>
                                  {k.primary_candidate ? 'Yes' : 'No'}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                )}

                {/* Confirmed links & Edge stats */}
                <Card>
                  <CardHeader
                    title={`Confirmed Relationships (${(group.relationships ?? []).length})`}
                    description="Only confirmed links execute orphan, conflict, duplicate and fuzzy-threshold checks."
                  />
                  <div className="space-y-4 p-5">
                    {(group.relationships ?? []).length > 0 && (
                      <div className="space-y-2">
                        {(group.relationships ?? []).map((rel, idx) => {
                          const edge = report?.edges.find((e) => e.relationship === idx);
                          return (
                            <div
                              key={idx}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200/80 bg-teal-50/40 p-3.5 text-xs dark:border-teal-500/30 dark:bg-teal-500/5"
                            >
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Link2 className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                                  <span className="font-semibold text-slate-900 dark:text-white">
                                    {datasetById.get(rel.child)?.name ?? rel.child} ({rel.child_key.join('+')})
                                    {' → '}
                                    {datasetById.get(rel.parent)?.name ?? rel.parent} ({rel.parent_key.join('+')})
                                  </span>
                                  <Badge tone="teal">{rel.mode === 'fuzzy' ? `fuzzy ≥ ${rel.threshold}` : 'exact'}</Badge>
                                  {edge && (
                                    <Badge tone="indigo">
                                      {CARDINALITY_LABELS[edge.cardinality] ?? edge.cardinality}
                                    </Badge>
                                  )}
                                </div>
                                {edge && (
                                  <div className="flex flex-wrap gap-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                    <span>exact: {edge.exact}</span>
                                    <span className={edge.orphans > 0 ? 'font-semibold text-rose-600 dark:text-rose-400' : ''}>
                                      orphans: {edge.orphans}
                                    </span>
                                    <span>incomplete: {edge.incomplete}</span>
                                    <span>parent_dups: {edge.parent_duplicates}</span>
                                    <span>conflicts: {edge.conflicts}</span>
                                    <span>fuzzy_cand: {edge.fuzzy_candidates}</span>
                                    <span>mismatches: {edge.mismatches}</span>
                                  </div>
                                )}
                              </div>
                              <Button
                                size="xs"
                                variant="ghost"
                                aria-label={`Remove relationship ${idx + 1}`}
                                onClick={() => removeLink(idx)}
                                className="text-slate-600 dark:text-slate-300 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Manual link builder */}
                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 p-4 dark:border-navy-600 dark:bg-navy-900/40">
                      <p className="mb-3 text-xs font-semibold text-slate-800 dark:text-slate-100">
                        Add & confirm relationship
                      </p>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <select
                          value={linkChild}
                          onChange={(e) => setLinkChild(e.target.value)}
                          aria-label="Child dataset"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                        >
                          {group.sources.map((s) => (
                            <option key={s.id} value={s.id}>
                              Child: {datasetById.get(s.id)?.name ?? s.id}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={linkChildKey}
                          onChange={(e) => setLinkChildKey(e.target.value)}
                          placeholder="Child key cols (e.g. region,account_id)"
                          aria-label="Child key columns"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                        />
                        <select
                          value={linkMode}
                          onChange={(e) => setLinkMode(e.target.value as 'exact' | 'fuzzy')}
                          aria-label="Match mode"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                        >
                          <option value="exact">Exact key match</option>
                          <option value="fuzzy">Fuzzy candidate check</option>
                        </select>
                        <select
                          value={linkParent}
                          onChange={(e) => setLinkParent(e.target.value)}
                          aria-label="Parent dataset"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                        >
                          {group.sources.map((s) => (
                            <option key={s.id} value={s.id}>
                              Parent: {datasetById.get(s.id)?.name ?? s.id}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={linkParentKey}
                          onChange={(e) => setLinkParentKey(e.target.value)}
                          placeholder="Parent key cols (e.g. region,account_id)"
                          aria-label="Parent key columns"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                        />
                        {linkMode === 'fuzzy' ? (
                          <div className="flex items-center gap-2 text-xs">
                            <span className="shrink-0 text-slate-500">Threshold:</span>
                            <input
                              type="range"
                              min={0.5}
                              max={1}
                              step={0.01}
                              aria-label="Fuzzy matching threshold"
                              value={linkThreshold}
                              onChange={(e) => setLinkThreshold(Number(e.target.value))}
                              className="w-full accent-indigo-600"
                            />
                            <span className="font-mono font-semibold">{linkThreshold.toFixed(2)}</span>
                          </div>
                        ) : (
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={linkCompareLeft}
                              onChange={(e) => setLinkCompareLeft(e.target.value)}
                              aria-label="Child comparison field"
                              placeholder="Compare left col"
                              className="w-1/2 rounded-lg border border-slate-200 bg-white px-2 py-2 font-mono text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                            />
                            <input
                              type="text"
                              value={linkCompareRight}
                              onChange={(e) => setLinkCompareRight(e.target.value)}
                              aria-label="Parent comparison field"
                              placeholder="Compare right col"
                              className="w-1/2 rounded-lg border border-slate-200 bg-white px-2 py-2 font-mono text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                            />
                          </div>
                        )}
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={linkConfirmed}
                            onChange={(e) => setLinkConfirmed(e.target.checked)}
                            className="accent-teal-600"
                          />
                          I confirm this relationship definition (fuzzy candidates never auto-verify orphans)
                        </label>
                        <Button
                          size="sm"
                          variant="teal"
                          disabled={!linkConfirmed}
                          loading={updateGroup.isPending}
                          onClick={handleAddLink}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Save confirmed link
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>

                {/* Side-by-side schema comparison */}
                {schemaMatrix.length > 0 && (
                  <Card>
                    <CardHeader
                      title="Side-by-Side Schema Comparison"
                      description="Column presence across member datasets in this group."
                    />
                    <div role="region" aria-label="Schema comparison" tabIndex={0} className="overflow-x-auto">
                      <table className="w-full min-w-[480px] text-left text-xs">
                        <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 dark:bg-navy-900 dark:text-slate-400">
                          <tr>
                            <th className="px-4 py-2.5">Column</th>
                            {group.sources.map((s) => (
                              <th key={s.id} className="px-4 py-2.5 text-center">
                                {datasetById.get(s.id)?.name ?? s.id}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-navy-700/60">
                          {schemaMatrix.map((col) => (
                            <tr key={col}>
                              <td className="px-4 py-2 font-mono font-medium text-slate-800 dark:text-slate-100">
                                {col}
                              </td>
                              {group.sources.map((s) => {
                                const present = datasetById.get(s.id)?.columns.includes(col);
                                return (
                                  <td key={s.id} className="px-4 py-2 text-center">
                                    {present ? (
                                      <Badge tone="teal">Present</Badge>
                                    ) : (
                                      <span className="text-slate-300 dark:text-navy-600">—</span>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                )}

                {/* Validation Evidence Inspector */}
                {job?.state === 'succeeded' && (
                  <Card>
                    <CardHeader
                      title={`Validation Evidence (${job.total})`}
                      description="Orphans, incomplete keys, duplicate parent IDs, conflicts, fuzzy candidates and field mismatches."
                      action={
                        <div className="flex items-center gap-2">
                          <Button size="xs" variant="secondary" onClick={() => void handleExport('csv')}>
                            <Download className="h-3.5 w-3.5" />
                            CSV
                          </Button>
                          <Button size="xs" variant="secondary" onClick={() => void handleExport('json')}>
                            <Download className="h-3.5 w-3.5" />
                            JSON
                          </Button>
                        </div>
                      }
                    />
                    <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-3 dark:border-navy-700">
                      <select
                        value={filterDataset}
                        onChange={(e) => setFilterDataset(e.target.value)}
                        aria-label="Filter evidence dataset"
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                      >
                        <option value="">All datasets</option>
                        {group.sources.map((s) => (
                          <option key={s.id} value={s.id}>
                            {datasetById.get(s.id)?.name ?? s.id}
                          </option>
                        ))}
                      </select>
                      <select
                        value={filterKind}
                        onChange={(e) => setFilterKind(e.target.value)}
                        aria-label="Filter evidence type"
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                      >
                        <option value="">All issue kinds</option>
                        <option value="orphan">Orphans</option>
                        <option value="incomplete">Incomplete keys</option>
                        <option value="duplicate">Duplicates</option>
                        <option value="conflict">Conflicts</option>
                        <option value="fuzzy_candidate">Fuzzy candidates</option>
                        <option value="incomplete_parent">Incomplete parent keys</option>
                        <option value="repeated_child">Repeated child keys</option>
                        <option value="mismatch">Field mismatches</option>
                      </select>
                      <div className="relative">
                        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-600 dark:text-slate-300" />
                        <input
                          type="search"
                          value={filterQuery}
                          onChange={(e) => setFilterQuery(e.target.value)}
                          aria-label="Search this page of evidence"
                          placeholder="Search this page…"
                          className="rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                        />
                      </div>
                    </div>
                    {job.total === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-500">
                        Zero cross-dataset issues returned for the confirmed links.
                      </p>
                    ) : (
                      <div role="region" aria-label="Validation evidence" tabIndex={0} className="overflow-x-auto">
                        <table className="w-full min-w-[680px] text-left text-xs">
                          <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 dark:bg-navy-900 dark:text-slate-400">
                            <tr>
                              <th className="px-4 py-2.5">Source</th>
                              <th className="px-3 py-2.5">Row</th>
                              <th className="px-3 py-2.5">Column</th>
                              <th className="px-3 py-2.5">Related</th>
                              <th className="px-3 py-2.5">Details</th>
                              <th className="px-4 py-2.5 text-right">Review</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-navy-700/60">
                            {filteredEvidence.map((rec, idx) => (
                              <tr key={idx}>
                                <td className="px-4 py-2 font-medium text-slate-900 dark:text-white">
                                  {datasetById.get(rec.dataset ?? '')?.name ?? rec.dataset ?? '—'}
                                </td>
                                <td className="px-3 py-2 font-mono">{rec.row_id ?? '—'}</td>
                                <td className="px-3 py-2 font-mono">{rec.column ?? '—'}</td>
                                <td className="px-3 py-2 font-mono text-slate-500">
                                  {rec.related_dataset
                                    ? `${datasetById.get(rec.related_dataset)?.name ?? rec.related_dataset}${rec.related_row ? ` #${rec.related_row}` : ''}`
                                    : '—'}
                                </td>
                                <td className="px-3 py-2 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                                  {Object.entries(rec.values)
                                    .map(([k, v]) => `${k}: ${formatCell(v)}`)
                                    .join(' · ')}
                                </td>
                                <td className="px-4 py-2 text-right">
                                  {rec.dataset && (
                                    <Link
                                      to={`/datasets/${rec.dataset}/review`}
                                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                                    >
                                      Open <ExternalLink className="h-3 w-3" />
                                    </Link>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {job.total > 25 && (
                      <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs dark:border-navy-700">
                        <span>
                          Showing {evidenceOffset + 1}–{Math.min(evidenceOffset + 25, job.total)} of {job.total}
                        </span>
                        <div className="flex gap-2">
                          <Button
                            size="xs"
                            variant="secondary"
                            disabled={evidenceOffset === 0}
                            onClick={() => setEvidenceOffset((o) => Math.max(0, o - 25))}
                          >
                            Prev
                          </Button>
                          <Button
                            size="xs"
                            variant="secondary"
                            disabled={evidenceOffset + 25 >= job.total}
                            onClick={() => setEvidenceOffset((o) => o + 25)}
                          >
                            Next
                          </Button>
                        </div>
                      </div>
                    )}
                  </Card>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Create Group Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          ref={dialogRef}
          onKeyDown={e => { if (e.key === 'Escape') setCreateOpen(false); }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-group-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCreateOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-navy-600 dark:bg-navy-800">
            <h2 id="create-group-title" className="text-base font-semibold text-slate-900 dark:text-white">
              Create Dataset Group (2–6 tables)
            </h2>
            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="dg-group-name" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Group name
                </label>
                <input
                  id="dg-group-name"
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="e.g. Orders & Accounts"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                />
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  Select member datasets ({newMemberIds.length}/6)
                </p>
                {datasets.length < 2 ? (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                    Upload at least 2 datasets in the Dashboard before creating a relationship group.
                  </p>
                ) : (
                  <div className="max-h-52 space-y-1.5 overflow-y-auto">
                    {datasets.map((ds) => {
                      const checked = newMemberIds.includes(ds.id);
                      return (
                        <label
                          key={ds.id}
                          className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-navy-600"
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!checked && newMemberIds.length >= 6}
                              onChange={(e) =>
                                setNewMemberIds((prev) =>
                                  e.target.checked
                                    ? [...prev, ds.id]
                                    : prev.filter((id) => id !== ds.id)
                                )
                              }
                              className="accent-indigo-600"
                            />
                            <span className="font-medium text-slate-900 dark:text-white">{ds.name}</span>
                          </span>
                          <span className="font-mono text-slate-600 dark:text-slate-300">v{ds.version} · {ds.rows} rows</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={!newGroupName.trim() || newMemberIds.length < 2}
                loading={createGroup.isPending}
                onClick={handleCreateGroup}
              >
                Create group
              </Button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete group "${deleteTarget?.name}"?`}
        description="Removes the relationship group definition. Member datasets remain completely untouched."
        confirmLabel="Delete group"
        destructive
        loading={deleteGroup.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteGroup.mutate(
            { id: deleteTarget.id, version: deleteTarget.version },
            {
              onSuccess: () => {
                toast.push('Group deleted', 'success');
                if (selectedGroupId === deleteTarget.id) setSelectedGroupId(null);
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
