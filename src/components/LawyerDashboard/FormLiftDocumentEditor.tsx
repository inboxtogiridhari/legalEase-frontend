import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import { Download, Eye, X } from 'lucide-react';
import type { Answers } from 'formlift';
import { FormEditor, setPdfWorker, type FormDoc } from 'formlift/react';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import formLiftCss from 'formlift/style.css?raw';
import {
  apiGetLawyerEditorSource,
  apiGetLawyerEditorState,
  apiSaveLawyerEditor,
} from '../../lib/api';

setPdfWorker(pdfWorkerUrl);

export interface FormLiftDocumentEditorHandle {
  save: () => Promise<number>;
  isDirty: () => boolean;
  download: () => Promise<void>;
}

interface FormLiftDocumentEditorProps {
  documentId: string;
  documentType: string;
  lawyerNotes: string;
  reviewPanel?: ReactNode;
  onSaved: (version: number) => void;
  onSaveStateChange?: (state: 'saved' | 'dirty' | 'saving' | 'error') => void;
  onError: (message: string) => void;
}

function answersFromDefaults(formDoc: FormDoc): Answers {
  const answers: Answers = {};
  for (const field of formDoc.fields) {
    if (field.defaultValue !== undefined) answers[field.key] = field.defaultValue;
  }
  return answers;
}

function pdfBlob(bytes: Uint8Array) {
  const copy = new Uint8Array(bytes);
  return new Blob([copy.buffer], { type: 'application/pdf' });
}

function validateLineReplacements(formDoc: FormDoc) {
  const layout = formDoc.layout;
  if (!layout) return;
  const canvas = window.document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Text replacement validation is unavailable in this browser.');

  for (const element of layout.elements) {
    if (element.type !== 'text' || !element.replaces || element.text === element.replaces) continue;
    const page = layout.pages[element.page - 1];
    if (!page) throw new Error('A text replacement refers to a missing PDF page.');

    const fontSize = element.fontSize ?? 10;
    const family = element.font === 'serif'
      ? 'Times New Roman, Times, serif'
      : element.font === 'mono'
        ? 'Courier New, monospace'
        : 'Arial, sans-serif';
    context.font = `${element.italic ? 'italic ' : ''}${element.bold ? 'bold ' : ''}${fontSize}px ${family}`;

    const widthPt = element.position.width * page.width;
    const heightPt = element.position.height * page.height;
    const lines: string[] = [];
    for (const paragraph of (element.text || '').split('\n')) {
      let line = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        const measuredWidthPt = context.measureText(next).width * 0.75 * 1.15;
        if (measuredWidthPt > widthPt * 0.9) {
          if (!line) {
            lines.push(next);
            line = '';
          } else {
            lines.push(line);
            line = word;
          }
        } else {
          line = next;
        }
      }
      if (line || !paragraph) lines.push(line);
    }

    if (lines.some((line) => context.measureText(line).width * 0.75 * 1.15 > widthPt * 0.92)
      || lines.length * fontSize * 1.2 > heightPt - 1) {
      throw new Error(
        'This replacement is too long for the original PDF line. FormLift edits one line at a time and cannot reflow paragraphs; shorten the replacement or add a separate text element.',
      );
    }
  }
}

function formLiftHasUnsavedChanges(root: HTMLDivElement | null): boolean | null {
  if (!root) return null;
  const status = Array.from(root.querySelectorAll('span'))
    .map((element) => element.textContent?.trim())
    .find((text) => text === 'Unsaved changes' || text === 'All changes saved');
  return status === undefined ? null : status === 'Unsaved changes';
}

const FormLiftDocumentEditor = forwardRef<FormLiftDocumentEditorHandle, FormLiftDocumentEditorProps>(
  function FormLiftDocumentEditor(
    { documentId, documentType, lawyerNotes, reviewPanel, onSaved, onSaveStateChange, onError },
    forwardedRef,
  ) {
    const editorRootRef = useRef<HTMLDivElement>(null);
    const formDocRef = useRef<FormDoc | null>(null);
    const sourcePdfRef = useRef<Uint8Array | null>(null);
    const previewUrlRef = useRef('');
    const versionRef = useRef(0);
    const editorDirtyRef = useRef(false);
    const pendingSaveRef = useRef<{
      resolve: (version: number) => void;
      reject: (error: unknown) => void;
      timeoutId: number;
    } | null>(null);
    const [initialValue, setInitialValue] = useState<FormDoc | undefined>();
    const [editorPdf, setEditorPdf] = useState<Uint8Array | null>(null);
    const [loaded, setLoaded] = useState(false);
    const [loadError, setLoadError] = useState('');
    const [previewUrl, setPreviewUrl] = useState('');
    const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');

    useEffect(() => {
      onSaveStateChange?.(saveState);
    }, [onSaveStateChange, saveState]);

    useEffect(() => {
      if (!document.getElementById('formlift-editor-styles')) {
        const style = document.createElement('style');
        style.id = 'formlift-editor-styles';
        style.textContent = formLiftCss;
        document.head.append(style);
      }

      let active = true;
      setLoaded(false);
      setLoadError('');
      setInitialValue(undefined);
      setEditorPdf(null);
      setPreviewUrl('');
      formDocRef.current = null;
      sourcePdfRef.current = null;
      versionRef.current = 0;
      editorDirtyRef.current = false;
      if (pendingSaveRef.current) {
        window.clearTimeout(pendingSaveRef.current.timeoutId);
        pendingSaveRef.current.reject(new Error('The active document changed before the editor save completed.'));
      }
      pendingSaveRef.current = null;

      Promise.all([
        apiGetLawyerEditorSource(documentId),
        apiGetLawyerEditorState(documentId),
      ]).then(([sourcePdf, state]) => {
        if (!active) return;
        if (sourcePdf.length < 512 || new TextDecoder().decode(sourcePdf.subarray(0, 5)) !== '%PDF-') {
          throw new Error('The review PDF is empty or invalid.');
        }
        sourcePdfRef.current = sourcePdf;
        setEditorPdf(sourcePdf.slice());
        formDocRef.current = state.form_doc;
        versionRef.current = state.version;
        setInitialValue(state.form_doc || undefined);
        setLoaded(true);
      }).catch((error: unknown) => {
        if (!active) return;
        const message = error instanceof Error ? error.message : 'Failed to load the document editor.';
        setLoadError(message);
        setLoaded(false);
      });

      return () => {
        active = false;
        if (pendingSaveRef.current) {
          window.clearTimeout(pendingSaveRef.current.timeoutId);
          pendingSaveRef.current.reject(new Error('The editor closed before saving completed.'));
          pendingSaveRef.current = null;
        }
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = '';
      };
    }, [documentId]);

    const createCompletedPdf = useCallback(async (formDoc: FormDoc) => {
      const sourcePdf = sourcePdfRef.current;
      if (!sourcePdf) throw new Error('The original review PDF is not loaded.');
      validateLineReplacements(formDoc);
      const { completedPdf } = await import('formlift/server');
      const bytes = await completedPdf(
        sourcePdf,
        formDoc.fields,
        answersFromDefaults(formDoc),
        {},
        formDoc.layout,
      );
      if (bytes.length < 512 || new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') {
        throw new Error('FormLift produced an invalid PDF.');
      }
      return pdfBlob(bytes);
    }, []);

    const saveFormDoc = useCallback(async (formDoc: FormDoc) => {
      setSaveState('saving');
      try {
        const pdf = await createCompletedPdf(formDoc);
        const result = await apiSaveLawyerEditor(documentId, {
          formDoc,
          pdf,
          expectedVersion: versionRef.current,
          lawyerNotes,
        });
        versionRef.current = result.version;
        formDocRef.current = formDoc;
        setSaveState('saved');
        editorDirtyRef.current = false;
        onSaved(result.version);
        const pendingSave = pendingSaveRef.current;
        pendingSaveRef.current = null;
        if (pendingSave) {
          window.clearTimeout(pendingSave.timeoutId);
          pendingSave.resolve(result.version);
        }
      } catch (error) {
        setSaveState('error');
        const message = error instanceof Error ? error.message : 'Failed to save lawyer edits.';
        onError(message);
        const pendingSave = pendingSaveRef.current;
        pendingSaveRef.current = null;
        if (pendingSave) {
          window.clearTimeout(pendingSave.timeoutId);
          pendingSave.reject(error);
        }
        throw error;
      }
    }, [createCompletedPdf, documentId, lawyerNotes, onError, onSaved]);

    const download = useCallback(async () => {
      const formDoc = formDocRef.current;
      if (!formDoc) throw new Error('The document editor is not ready.');
      const file = await createCompletedPdf(formDoc);
      const url = URL.createObjectURL(file);
      const anchor = window.document.createElement('a');
      anchor.href = url;
      anchor.download = `legalease-${documentId}-edited.pdf`;
      anchor.click();
      URL.revokeObjectURL(url);
    }, [createCompletedPdf, documentId]);

    useImperativeHandle(forwardedRef, () => ({
      async save() {
        // FormLift 0.7.1's function component ref prop is unavailable under React 18.
        const saveButton = Array.from(editorRootRef.current?.querySelectorAll('button') || [])
          .find((button) => button.textContent?.trim() === 'Save');
        if (!saveButton) throw new Error('The FormLift save control is unavailable.');
        const hasUnsavedChanges = formLiftHasUnsavedChanges(editorRootRef.current) ?? editorDirtyRef.current;
        if (!hasUnsavedChanges) {
          editorDirtyRef.current = false;
          setSaveState('saved');
          return versionRef.current;
        }
        if (saveButton.disabled) throw new Error('FormLift is still processing changes. Wait for it to finish, then save again.');
        return new Promise<number>((resolve, reject) => {
          const timeoutId = window.setTimeout(() => {
            if (pendingSaveRef.current?.resolve !== resolve) return;
            pendingSaveRef.current = null;
            setSaveState('error');
            const error = new Error('FormLift did not save the document. Check the editor validation messages.');
            onError(error.message);
            reject(error);
          }, 30000);
          pendingSaveRef.current = { resolve, reject, timeoutId };
          saveButton.click();
        });
      },
      isDirty() {
        return formLiftHasUnsavedChanges(editorRootRef.current) ?? editorDirtyRef.current;
      },
      download,
    }), [download, onError]);

    async function handlePreview() {
      const formDoc = formDocRef.current;
      if (!formDoc) return;
      try {
        const file = await createCompletedPdf(formDoc);
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        const url = URL.createObjectURL(file);
        previewUrlRef.current = url;
        setPreviewUrl(url);
      } catch (error) {
        onError(error instanceof Error ? error.message : 'Failed to create PDF preview.');
      }
    }

    if (loadError) {
      return (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
          {loadError}
        </div>
      );
    }

    if (!loaded || !sourcePdfRef.current || !editorPdf) {
      return <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">Loading secure PDF editor…</div>;
    }

    return (
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-slate-600" aria-live="polite">
            {saveState === 'saving' && 'Saving edits…'}
            {saveState === 'saved' && 'Changes saved securely'}
            {saveState === 'dirty' && 'Unsaved changes'}
            {saveState === 'error' && 'Save failed'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePreview}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Eye className="h-4 w-4" />
              Preview PDF
            </button>
            <button
              type="button"
              onClick={() => void download().catch((error: unknown) => onError(error instanceof Error ? error.message : 'PDF download failed.'))}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              Download PDF
            </button>
          </div>
        </div>

        <div ref={editorRootRef} className="h-[calc(100vh-15rem)] min-h-[620px] max-h-[1200px] w-full overflow-hidden rounded-xl border border-slate-200 bg-white">
          <FormEditor
            key={documentId}
            pdf={editorPdf}
            initialValue={initialValue}
            title={`Lawyer review · ${documentType.replace(/_/g, ' ')}`}
            banner={
              <p className="text-xs text-amber-900">
                Text editing replaces individual PDF lines. Paragraphs do not reflow; longer replacements are blocked if they could overlap neighboring lines.
              </p>
            }
            tabs={reviewPanel ? [{ id: 'review', label: 'Review', content: reviewPanel }] : undefined}
            className="h-full w-full"
            stickyPanels
            onChange={(nextDoc) => {
              formDocRef.current = nextDoc;
              editorDirtyRef.current = true;
              requestAnimationFrame(() => {
                const hasUnsavedChanges = formLiftHasUnsavedChanges(editorRootRef.current) ?? true;
                editorDirtyRef.current = hasUnsavedChanges;
                setSaveState(hasUnsavedChanges ? 'dirty' : 'saved');
              });
            }}
            onSave={saveFormDoc}
            onError={(error) => {
              setSaveState('error');
              onError(error instanceof Error ? error.message : 'FormLift editor error.');
            }}
          />
        </div>

        {previewUrl && (
          <div className="fixed inset-0 z-[200] flex flex-col bg-slate-950/90 p-3 sm:p-6">
            <div className="mb-3 flex items-center justify-between rounded-xl bg-white px-4 py-3">
              <h3 className="font-semibold text-slate-900">Edited PDF preview</h3>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(previewUrl);
                  previewUrlRef.current = '';
                  setPreviewUrl('');
                }}
                aria-label="Close PDF preview"
                className="rounded-md p-2 text-slate-600 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <iframe title="Edited document PDF preview" src={previewUrl} className="min-h-0 flex-1 rounded-xl bg-white" />
          </div>
        )}
      </section>
    );
  },
);

export default FormLiftDocumentEditor;
