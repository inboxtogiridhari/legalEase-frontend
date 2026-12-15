import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Save, Truck, MessageSquare } from 'lucide-react';
import { apiApproveDispatch, apiDocumentQuery, apiDocumentUpdate, apiGetDocumentPreviewPdf } from '../../lib/api';
import { Document } from '../../types';
import { useToast } from '../Toast/ToastProvider';
import type { FormLiftDocumentEditorHandle } from './FormLiftDocumentEditor';
import { validateChequeBounceTimeline, validateLegalNoticeFields } from '../../utils/validators';

const FormLiftDocumentEditor = lazy(() => import('./FormLiftDocumentEditor'));

interface DocumentReviewProps {
  document: Document;
  onClose: () => void;
}

export default function DocumentReview({ document, onClose }: DocumentReviewProps) {
  const { showToast } = useToast();
  const editorRef = useRef<FormLiftDocumentEditorHandle>(null);
  const [lawyerNotes, setLawyerNotes] = useState(document.lawyer_notes || 'Document reviewed and ready for dispatch.');
  const storedEditorMeta = document.document_meta?.formlift as {
    version?: number;
    versions?: Array<{ version: number; updatedAt?: string }>;
  } | undefined;
  const [editorVersion, setEditorVersion] = useState(Number(storedEditorMeta?.version) || 0);
  const [editorSaveState, setEditorSaveState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [savingReview, setSavingReview] = useState(false);
  const [requestingChanges, setRequestingChanges] = useState(false);
  const [approving, setApproving] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [querying, setQuerying] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const isEditableReview = ['lawyer_review', 'pending_review'].includes(document.status);

  const clientProfile = document.client_profile;
  const formData = (document.form_data && typeof document.form_data === 'object'
    ? document.form_data
    : {}) as Record<string, unknown>;
  const [queryTimeline, setQueryTimeline] = useState(() =>
      [...(document.timeline_events || [])]
        .filter((event) => ['query', 'query_reply'].includes(event.stage))
        .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()),
  );

  useEffect(() => {
    if (isEditableReview) return;

    let active = true;
    let objectUrl = '';
    setPreviewUrl('');
    setPreviewError('');
    setPreviewLoading(true);
    apiGetDocumentPreviewPdf(document.id)
      .then((bytes) => {
        if (!bytes.byteLength) throw new Error('The server returned an empty PDF.');
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        if (active) setPreviewUrl(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      })
      .catch((error: unknown) => {
        if (active) setPreviewError(error instanceof Error ? error.message : 'Failed to load the document PDF.');
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [document.id, isEditableReview, previewAttempt]);
  const chequeBounceErrors = useMemo(() => {
    if (document.document_type !== 'legal_notice' || document.notice_subtype !== 'cheque_bounce') return [];
    const fieldErrors = validateLegalNoticeFields(formData, 'cheque_bounce').map((error) => error.message);
    const timelineError = validateChequeBounceTimeline(formData);
    return [...fieldErrors, ...(timelineError ? [timelineError] : [])];
  }, [document.document_type, document.notice_subtype, formData]);
  const hasSignedPdfArtifact = document.status === 'signed'
    && document.esign_status === 'signed'
    && Boolean(document.signed_at)
    && typeof (document.document_meta?.esign as { signedPdfFilename?: unknown } | undefined)?.signedPdfFilename === 'string';

  const recipientName = String(formData.recipientName || formData.tenantName || 'Recipient');
  const recipientAddress = String(formData.recipientAddress || formData.propertyAddress || 'Address not provided');

  const reviewSummary = useMemo(() => {
    if (document.document_type === 'legal_notice') return 'Notice facts, legal basis, and demand are reviewed; ensure the chronology and compliance language are consistent.';
    if (document.document_type === 'rent_agreement') return 'Rent clauses, maintenance, deposit, and termination clauses are checked for legal consistency and clarity.';
    return 'Affidavit statements are verified for factual accuracy, legal grounding, and signature-ready language.';
  }, [document.document_type]);

  const checklistItems = [
    'Names and addresses checked against the submitted details',
    'Dates, amounts and claims checked for consistency',
    'Legal grounds and required clauses reviewed',
    'Attachments and signature blocks reviewed',
    'Formatting and page breaks checked',
  ];

  const reviewPanel = (
    <div className="max-h-full space-y-4 overflow-y-auto p-4 text-sm">
      <section>
        <h3 className="font-semibold text-slate-900">Client and recipient</h3>
        <dl className="mt-2 space-y-2 text-slate-700">
          <div><dt className="font-medium">Client</dt><dd>{clientProfile?.full_name || document.client_email || 'Client'}</dd></div>
          <div><dt className="font-medium">Contact</dt><dd>{clientProfile?.email || '-'} · {clientProfile?.phone_number || '-'}</dd></div>
          <div><dt className="font-medium">Client address</dt><dd>{clientProfile?.address || '-'}</dd></div>
          <div><dt className="font-medium">Recipient</dt><dd>{recipientName}<br />{recipientAddress}</dd></div>
        </dl>
      </section>

      <section className="border-t border-slate-200 pt-3">
        <h3 className="font-semibold text-slate-900">Document facts</h3>
        <p className="mt-1 capitalize text-slate-600">{document.document_type.replace(/_/g, ' ')} · {document.state_law || 'State law not specified'}</p>
        <details className="mt-2">
          <summary className="cursor-pointer font-medium text-slate-700">Submitted dates, amounts, claims and grounds</summary>
          <dl className="mt-2 space-y-2">
            {Object.entries(formData).map(([key, value]) => (
              <div key={key} className="rounded-lg bg-slate-50 p-2">
                <dt className="font-medium capitalize text-slate-700">{key.replace(/([A-Z])/g, ' $1').trim()}</dt>
                <dd className="mt-1 whitespace-pre-wrap break-words text-slate-600">
                  {typeof value === 'string' ? value : JSON.stringify(value, null, 2)}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      </section>

      <section className="border-t border-slate-200 pt-3">
        <h3 className="font-semibold text-slate-900">Review checklist</h3>
        <p className="mt-1 text-xs text-amber-800">Review aid only. Checking items does not certify legal compliance.</p>
        <div className="mt-2 space-y-2">
          {checklistItems.map((item) => (
            <label key={item} className="flex items-start gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={Boolean(checkedItems[item])}
                onChange={(event) => setCheckedItems((current) => ({ ...current, [item]: event.target.checked }))}
                className="mt-0.5 accent-indigo-700"
              />
              <span>{item}</span>
            </label>
          ))}
        </div>
        <p className="mt-3 rounded-lg bg-indigo-50 p-2 text-xs text-indigo-900">{reviewSummary}</p>
      </section>

      <section className="border-t border-slate-200 pt-3">
        <h3 className="font-semibold text-slate-900">Attachments</h3>
        {document.attachments?.length ? (
          <ul className="mt-2 list-inside list-disc text-slate-700">
            {document.attachments.map((attachment, index) => <li key={`${attachment.name}-${index}`}>{attachment.name}</li>)}
          </ul>
        ) : <p className="mt-1 text-slate-500">No attachments listed.</p>}
      </section>

      <section className="border-t border-slate-200 pt-3">
        {chequeBounceErrors.length > 0 && (
          <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            <h3 className="font-semibold">Missing or inconsistent cheque-bounce details</h3>
            <ul className="mt-2 list-inside list-disc">
              {chequeBounceErrors.map((error) => <li key={error}>{error}</li>)}
            </ul>
            <p className="mt-2 text-xs">Approval remains blocked until the facts are corrected and the statutory timeline is reviewed.</p>
          </div>
        )}
      </section>

      <section className="border-t border-slate-200 pt-3">
        <h3 className="font-semibold text-slate-900">Version history</h3>
        <ol className="mt-2 space-y-2 text-xs text-slate-600">
          <li>Submitted original · {new Date(document.created_at).toLocaleString()}</li>
          {(storedEditorMeta?.versions || []).map((version, index) => (
            <li key={`${version.version}-${version.updatedAt || index}`}>
              FormLift revision {version.version}{version.version === editorVersion ? ' · latest' : ''}
              {version.updatedAt ? ` · ${new Date(version.updatedAt).toLocaleString()}` : ''}
            </li>
          ))}
        </ol>
      </section>

      <section className="border-t border-slate-200 pt-3">
        <label htmlFor="lawyer-review-notes" className="font-semibold text-slate-900">Lawyer notes</label>
        <textarea
          id="lawyer-review-notes"
          value={lawyerNotes}
          onChange={(event) => setLawyerNotes(event.target.value)}
          rows={5}
          className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
          placeholder="Add review notes or questions for the client."
        />
      </section>

      <section className="border-t border-slate-200 pt-3">
        <h3 className="font-semibold text-slate-900">Query thread</h3>
        {queryTimeline.length ? (
          <ol className="mt-2 space-y-2">
            {queryTimeline.map((event) => (
              <li key={event.id} className="rounded-lg bg-slate-50 p-2">
                <p className="text-xs font-semibold uppercase text-slate-500">{event.stage === 'query_reply' ? 'Client reply' : 'Lawyer query'}</p>
                <p className="mt-1 whitespace-pre-wrap text-slate-700">{String(event.metadata?.message || '')}</p>
                <p className="mt-1 text-[11px] text-slate-500">{new Date(event.at).toLocaleString()}</p>
              </li>
            ))}
          </ol>
        ) : <p className="mt-1 text-slate-500">No clarification thread yet.</p>}
      </section>
    </div>
  );

  async function saveEditor(): Promise<number> {
    if (!editorRef.current) throw new Error('The FormLift editor is not ready.');
    return editorRef.current.save();
  }

  async function handleSave() {
    setSavingReview(true);
    try {
      await saveEditor();
      await apiDocumentUpdate(document.id, { lawyer_notes: lawyerNotes });
      showToast('Review saved. The document remains unapproved.', 'success');
    } catch (error) {
      console.error('Error saving review:', error);
      showToast(error instanceof Error ? error.message : 'Failed to save review', 'error');
    } finally {
      setSavingReview(false);
    }
  }

  async function handleRequestChanges() {
    setRequestingChanges(true);
    try {
      const version = await saveEditor();
      await apiDocumentUpdate(document.id, {
        lawyer_notes: lawyerNotes,
        status: 'pending_review',
        editor_version: version,
      });
      showToast('Changes requested from the client', 'success');
      onClose();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to request changes', 'error');
    } finally {
      setRequestingChanges(false);
    }
  }

  async function handleApprove() {
    setApproving(true);
    try {
      const version = await saveEditor();
      await apiDocumentUpdate(document.id, {
        lawyer_notes: lawyerNotes,
        status: 'verified',
        editor_version: version,
      });
      showToast('Edited document approved and verified', 'success');
      onClose();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Approval failed', 'error');
    } finally {
      setApproving(false);
    }
  }

  async function handleApproveDispatch() {
    if (!window.confirm('Approve and dispatch hard copy?')) return;
    setDispatching(true);
    try {
      const result = await apiApproveDispatch(document.id, {
        delivery_address: {
          name: recipientName,
          address: recipientAddress,
        },
      });
      showToast(`Dispatched. Tracking ID: ${result.tracking_id}`, 'success');
      setTimeout(() => onClose(), 1200);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Dispatch failed', 'error');
    } finally {
      setDispatching(false);
    }
  }

  async function handleQueryClient() {
    const message = window.prompt('Enter your query for the client:');
    if (!message) return;
    setQuerying(true);
    try {
      await apiDocumentQuery(document.id, { message });
      setQueryTimeline((current) => [...current, {
        id: `query-${Date.now()}`,
        stage: 'query',
        actor: 'lawyer',
        at: new Date().toISOString(),
        metadata: { message },
      }]);
      setLawyerNotes((current) => current ? `${current}\n\nFollow-up query: ${message}` : `Follow-up query: ${message}`);
      showToast('Query sent to client', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to send query', 'error');
    } finally {
      setQuerying(false);
    }
  }

  const saveStateLabel = {
    saved: 'Saved',
    dirty: 'Unsaved changes',
    saving: 'Saving…',
    error: 'Save failed',
  }[editorSaveState];
  const hasChangesRequest = (document.timeline_events || []).some((event) => event.stage === 'changes_requested');
  const reviewStatusLabel = isEditableReview
    ? hasChangesRequest ? 'Draft · changes requested' : `Draft · ${document.status.replace(/_/g, ' ')}`
    : `Approved · ${document.status.replace(/_/g, ' ')}`;

  return (
    <div className="w-full min-w-0 space-y-3">
      <header className="sticky top-0 z-30 flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white/95 py-3 backdrop-blur">
        <button onClick={onClose} className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
        <div className="min-w-[220px] flex-1">
          <h2 className="truncate text-lg font-bold capitalize text-slate-900">
            {document.document_type.replace(/_/g, ' ')}
          </h2>
          <p className="truncate text-xs text-slate-500">
            {clientProfile?.full_name || document.client_email || 'Client'} · {reviewStatusLabel}
          </p>
        </div>
        {isEditableReview && (
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
            editorSaveState === 'error' ? 'bg-red-100 text-red-800'
              : editorSaveState === 'dirty' ? 'bg-amber-100 text-amber-900'
                : 'bg-emerald-100 text-emerald-800'
          }`} aria-live="polite">
            {saveStateLabel} · revision {editorVersion}
          </span>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {isEditableReview && (
            <button onClick={handleSave} disabled={savingReview || dispatching || approving || requestingChanges} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50">
              <Save className="h-4 w-4" />
              {savingReview ? 'Saving…' : 'Save Review'}
            </button>
          )}
          <button onClick={handleQueryClient} disabled={querying} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50">
            <MessageSquare className="h-4 w-4" />
            {querying ? 'Sending…' : 'Query Client'}
          </button>
          {isEditableReview && (
            <>
              <button onClick={handleRequestChanges} disabled={requestingChanges || approving || dispatching || savingReview} className="rounded-lg bg-amber-600 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50">
                {requestingChanges ? 'Requesting…' : 'Request Changes'}
              </button>
              <button onClick={handleApprove} disabled={approving || dispatching || requestingChanges || savingReview || chequeBounceErrors.length > 0} className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50">
                {approving ? 'Approving…' : 'Approve'}
              </button>
            </>
          )}
          <button onClick={handleApproveDispatch} disabled={!hasSignedPdfArtifact || dispatching || approving || requestingChanges || savingReview} title={hasSignedPdfArtifact ? undefined : 'Dispatch is unavailable until an e-sign provider returns a verified signed PDF'} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50">
            <Truck className="h-4 w-4" />
            {dispatching ? 'Dispatching…' : 'Dispatch Signed Copy'}
          </button>
        </div>
      </header>

      {isEditableReview ? (
        <Suspense fallback={<div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">Loading FormLift…</div>}>
          <FormLiftDocumentEditor
            ref={editorRef}
            documentId={document.id}
            documentType={document.document_type}
            lawyerNotes={lawyerNotes}
            reviewPanel={reviewPanel}
            onSaved={setEditorVersion}
            onSaveStateChange={setEditorSaveState}
            onError={(message) => showToast(message, 'error')}
          />
        </Suspense>
      ) : (
        <div className="space-y-4">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
            This document has already been approved. It is available here for reference; use Query Client if you need further clarification.
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
            {previewLoading ? (
              <div className="flex min-h-[360px] items-center justify-center text-sm text-slate-600">Loading approved document…</div>
            ) : previewError ? (
              <div role="alert" className="space-y-3 p-6 text-sm text-red-800">
                <p>{previewError}</p>
                <button
                  onClick={() => setPreviewAttempt((attempt) => attempt + 1)}
                  className="rounded-lg border border-red-300 bg-white px-4 py-2 font-semibold text-red-900 hover:bg-red-50"
                >
                  Retry PDF
                </button>
              </div>
            ) : previewUrl ? (
              <iframe
                title={`${document.document_type.replace(/_/g, ' ')} approved PDF`}
                src={previewUrl}
                className="h-[78vh] min-h-[600px] w-full bg-white"
              />
            ) : null}
          </div>
          {document.lawyer_notes && (
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="font-semibold text-slate-900">Lawyer notes</h3>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{document.lawyer_notes}</p>
            </section>
          )}
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="font-semibold text-slate-900">Query thread</h3>
            {queryTimeline.length ? (
              <ol className="mt-3 space-y-2">
                {queryTimeline.map((event) => (
                  <li key={event.id} className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs font-semibold uppercase text-slate-500">{event.stage === 'query_reply' ? 'Client reply' : 'Lawyer query'}</p>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{String(event.metadata?.message || '')}</p>
                    <p className="mt-1 text-[11px] text-slate-500">{new Date(event.at).toLocaleString()}</p>
                  </li>
                ))}
              </ol>
            ) : <p className="mt-2 text-sm text-slate-500">No clarification thread yet.</p>}
          </section>
        </div>
      )}
    </div>
  );
}
