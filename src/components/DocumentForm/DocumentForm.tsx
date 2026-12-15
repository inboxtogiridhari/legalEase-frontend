import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Bot, CheckCircle, Eye, EyeOff, QrCode, Smartphone, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  apiAssistantHelp,
  apiConfirmPayment,
  apiCreatePaymentOrder,
  apiDocumentsCreate,
  apiDraftSessionGet,
  apiDraftSessionSave,
  apiEstimateStampDuty,
  apiFormSchema,
  apiGetDocumentPreviewPdf,
} from '../../lib/api';
import {
  useAuth,
} from '../../contexts/AuthContext';
import {
  clearGuestDraftSnapshot,
  readGuestDraftSnapshot,
  writeGuestDraftSnapshot,
} from '../../utils/guestDraftStorage';
import { Document, PaymentIntentOrder } from '../../types';
import { useToast } from '../Toast/ToastProvider';
import { INDIAN_STATES } from '../../constants/indianStates';
import { generatePuterLegalDraft } from '../../lib/legalDrafting';
import TrustSignals from '../TrustSignals';
import LegalPaperPreview from '../DocumentPreview/LegalPaperPreview';
import {
  validateChequeBounceTimeline,
  validateField,
  validateLegalNoticeFields,
} from '../../utils/validators';

import { WizardLayout } from '../document-wizard/WizardLayout';
import { WizardHeader } from '../document-wizard/WizardHeader';
import { WizardStepper } from '../document-wizard/WizardStepper';
import { WizardFooter } from '../document-wizard/WizardFooter';
import { AutoSaveIndicator } from '../document-wizard/AutoSaveIndicator';
import { ValidationSummary } from '../document-wizard/ValidationSummary';
import { WizardProvider } from '../document-wizard/WizardContext';
import { useAutoSave } from '../document-wizard/useAutoSave';
import WizardTransition from '../document-wizard/WizardTransition';

interface DocumentFormProps {
  documentType: 'legal_notice' | 'rent_agreement' | 'affidavit';
  preselectedNoticeSubtype?: string;
  initialFormData?: Record<string, string>;
  skipDraftSession?: boolean;
  initialDraftId?: string;
  onClose: () => void;
  onSuccess?: (createdDoc?: unknown) => void;
  onRequireAuth?: (action: AuthGateAction, resume: () => void | Promise<void>) => void;
}

export type AuthGateAction = 'save' | 'download' | 'advocate-review' | 'payment';

type SchemaField = {
  key: string;
  label: string;
  type: string;
  required?: boolean;
  options?: Array<{ id: string; label: string }>;
};

type SchemaStep = {
  title: string;
  fields: SchemaField[];
};

type FormSchema = {
  title: string;
  steps: SchemaStep[];
};

function normalizeFormSchema(schema: unknown): FormSchema {
  if (!schema || typeof schema !== 'object') {
    throw new Error('The document form service returned an invalid schema.');
  }

  const candidate = schema as { title?: unknown; steps?: unknown };
  if (!Array.isArray(candidate.steps)) {
    throw new Error('The document form service returned an invalid step list.');
  }

  const steps = candidate.steps.flat(Infinity).map((step: unknown): SchemaStep => {
    if (!step || typeof step !== 'object' || Array.isArray(step)) {
      throw new Error('The document form service returned an invalid step.');
    }

    const stepCandidate = step as { title?: unknown; fields?: unknown };
    if (typeof stepCandidate.title !== 'string' || !Array.isArray(stepCandidate.fields)) {
      throw new Error('The document form service returned an invalid step definition.');
    }

    return {
      title: stepCandidate.title,
      fields: stepCandidate.fields as SchemaField[],
    };
  });

  return {
    title: typeof candidate.title === 'string' ? candidate.title : '',
    steps,
  };
}

const EMPTY_SCHEMA_STEPS: SchemaStep[] = [];

const FIELD_HINT_KEYS: Record<string, string> = {
  noticeType: 'forms.fieldHints.noticeType',
  noticeDate: 'forms.fieldHints.noticeDate',
  senderName: 'forms.fieldHints.senderName',
  senderAddress: 'forms.fieldHints.senderAddress',
  recipientName: 'forms.fieldHints.recipientName',
  recipientAddress: 'forms.fieldHints.recipientAddress',
  subject: 'forms.fieldHints.subject',
  description: 'forms.fieldHints.description',
  causeOfAction: 'forms.fieldHints.causeOfAction',
  demands: 'forms.fieldHints.demands',
  timeline: 'forms.fieldHints.timeline',
  rentAmount: 'forms.fieldHints.rentAmount',
  leasePeriod: 'forms.fieldHints.leasePeriod',
  startDate: 'forms.fieldHints.startDate',
  deponentName: 'forms.fieldHints.deponentName',
  facts: 'forms.fieldHints.facts',
  verification: 'forms.fieldHints.verification',
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character);
}

function LiveDraftPreview({
  documentType,
  formData,
  stateLaw,
  stampDutyEstimate,
  stampDutyError,
}: {
  documentType: DocumentFormProps['documentType'];
  formData: Record<string, string>;
  stateLaw: string;
  stampDutyEstimate: number | null;
  stampDutyError: boolean;
}) {
  const { t } = useTranslation();
  const documentTitle = documentType === 'legal_notice'
    ? t('forms.createLegalNotice')
    : documentType === 'rent_agreement'
      ? t('forms.createRentAgreement')
      : t('forms.createAffidavit');
  const html = useMemo(() => {
    const value = (...keys: string[]) => keys.map((key) => formData[key]?.trim()).find(Boolean) || '';
    const field = (label: string, fieldValue: string) => (
      `<p><strong>${escapeHtml(label)}:</strong> ${escapeHtml(fieldValue || '—')}</p>`
    );
    const stampDuty = stampDutyEstimate !== null
      ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(stampDutyEstimate)
      : stampDutyError
        ? t('forms.stampDutyError')
        : t('forms.stampDutyPending');
    let body = '';

    if (documentType === 'legal_notice') {
      body = `
        <p style="text-align:center;font-weight:bold">BY REGISTERED POST / SPEED POST / EMAIL</p>
        <h1 class="court-title">${escapeHtml(value('noticeType') || 'LEGAL NOTICE')}</h1>
        ${field('Date', value('noticeDate'))}
        <p><strong>To,</strong></p>
        ${field('Recipient', value('recipientName'))}
        ${field('Address', value('recipientAddress'))}
        <p class="subject-line">Subject: ${escapeHtml(value('subject') || 'Matter for notice')}</p>
        <p class="preamble">Sir / Madam,</p>
        <div class="numbered-para"><span class="para-num">1.</span><span class="para-content">${escapeHtml(value('description') || 'Facts will appear here as you complete the form.')}</span></div>
        <div class="numbered-para"><span class="para-num">2.</span><span class="para-content"><strong>Cause of action:</strong> ${escapeHtml(value('causeOfAction') || 'Add the relevant events and breach.')}</span></div>
        <div class="numbered-para"><span class="para-num">3.</span><span class="para-content"><strong>Demand:</strong> ${escapeHtml(value('demands', 'requestedAction', 'reliefSought') || 'Add the action or payment requested.')}</span></div>
        <div class="numbered-para"><span class="para-num">4.</span><span class="para-content"><strong>Reply timeline:</strong> ${escapeHtml(value('timeline') || 'Add the time allowed for a reply.')}</span></div>
        <p><strong>From,</strong><br/>${escapeHtml(value('senderName') || 'Sender / Advocate')}<br/>${escapeHtml(value('senderAddress') || 'Sender address')}</p>
        <div class="signature-block"><div class="sig-line">Sender / Advocate sign-off</div><div class="sig-line">Place and date</div></div>
      `;
    } else if (documentType === 'rent_agreement') {
      body = `
        <p style="text-align:center;font-weight:bold">INDIA · DRAFT FORMAT</p>
        <h1 class="court-title">${escapeHtml(value('agreementKind') || 'RENT / LEAVE AND LICENSE AGREEMENT')}</h1>
        <p>This agreement is made between the following parties:</p>
        <div class="numbered-para"><span class="para-num">1.</span><span class="para-content"><strong>Landlord / Licensor:</strong> ${escapeHtml(value('landlordName') || 'Landlord / Licensor')}; ${escapeHtml(value('landlordAddress') || 'address to be completed')}.</span></div>
        <div class="numbered-para"><span class="para-num">2.</span><span class="para-content"><strong>Tenant / Licensee:</strong> ${escapeHtml(value('tenantName') || 'Tenant / Licensee')}; ${escapeHtml(value('tenantAddress') || 'address to be completed')}.</span></div>
        <div class="numbered-para"><span class="para-num">3.</span><span class="para-content"><strong>Premises:</strong> ${escapeHtml(value('propertyAddress') || 'Property address to be completed')}.</span></div>
        <div class="numbered-para"><span class="para-num">4.</span><span class="para-content"><strong>Rent and deposit:</strong> Monthly rent INR ${escapeHtml(value('rentAmount') || '—')}; security deposit INR ${escapeHtml(value('securityDeposit') || '—')}.</span></div>
        <div class="numbered-para"><span class="para-num">5.</span><span class="para-content"><strong>Term:</strong> ${escapeHtml(value('leasePeriod') || 'Lease period to be completed')}, starting ${escapeHtml(value('startDate') || '—')}.</span></div>
        ${field('Maintenance / utilities', value('utilities'))}
        ${field('Termination clause', value('terminationClause'))}
        <p class="stamp-duty-block" style="border:1px solid #64748b;padding:12px"><strong>INDICATIVE STAMP DUTY</strong><br/>${escapeHtml(stampDuty)} · ${escapeHtml(stateLaw || 'State not selected')}<br/><small>Confirm final duty and registration requirements locally.</small></p>
        <div class="signature-block"><div class="sig-line">Landlord / Licensor</div><div class="sig-line">Tenant / Licensee</div></div>
      `;
    } else {
      body = `
        <p style="text-align:center;font-weight:bold">IN THE MATTER OF AN AFFIDAVIT</p>
        <h1 class="court-title">AFFIDAVIT</h1>
        <p>I, <strong>${escapeHtml(value('deponentName') || 'Deponent')}</strong>, residing at <strong>${escapeHtml(value('deponentAddress') || 'Address to be completed')}</strong>, do hereby solemnly affirm and state:</p>
        <div class="numbered-para"><span class="para-num">1.</span><span class="para-content"><strong>Purpose:</strong> ${escapeHtml(value('purpose') || 'Purpose to be completed')}.</span></div>
        <div class="numbered-para"><span class="para-num">2.</span><span class="para-content"><strong>Statement of facts:</strong> ${escapeHtml(value('facts') || 'Facts will appear here as you complete the form.')}</span></div>
        <div class="numbered-para"><span class="para-num">3.</span><span class="para-content"><strong>Verification:</strong> ${escapeHtml(value('verification') || 'Add a verification statement.')}</span></div>
        <div class="signature-block"><div class="sig-line">${escapeHtml(value('deponentName') || 'Deponent')}</div><div class="sig-line">Place and date</div></div>
      `;
    }

    return `<div style="font-family:'Times New Roman',serif;padding:14mm 8mm"><p style="text-align:center;font-size:9pt;color:#475569">DRAFT PREVIEW · NOT LAWYER-APPROVED</p>${body}<p style="font-size:9pt;color:#475569">Illustrative draft only. Review all facts, legal requirements, and jurisdiction-specific rules before use.</p></div>`;
  }, [documentType, formData, stampDutyError, stampDutyEstimate, stateLaw, t]);

  return (
    <section className="sticky top-6" aria-label={t('forms.previewTitle')}>
      <div className="mb-3">
        <h2 className="text-base font-semibold text-slate-900">{t('forms.previewTitle')}</h2>
        <p className="mt-1 text-xs leading-5 text-slate-500">{t('forms.previewHint')}</p>
      </div>
      <LegalPaperPreview html={html} title={documentTitle} />
    </section>
  );
}

export default function DocumentForm({
  documentType,
  preselectedNoticeSubtype,
  initialFormData,
  skipDraftSession = false,
  initialDraftId,
  onClose,
  onSuccess,
  onRequireAuth,
}: DocumentFormProps) {
  const { user, profile, syncGuestDrafts } = useAuth();
  const { showToast } = useToast();
  const { t } = useTranslation();
  const [initialGuestDraft] = useState(() => readGuestDraftSnapshot(documentType));
  const [currentStep, setCurrentStep] = useState(() => {
    const savedStep = initialGuestDraft?.memory_snapshot?.currentStep;
    return typeof savedStep === 'number' && savedStep > 0 ? savedStep : 1;
  });
  const [loading, setLoading] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [success, setSuccess] = useState(false);
  const [proofFiles, setProofFiles] = useState<File[]>([]);
  const [draftSessionId, setDraftSessionId] = useState<string>('');
  const [stateLaw, setStateLaw] = useState(initialGuestDraft?.state_law || 'Maharashtra');
  const [loadingDraft, setLoadingDraft] = useState(true);
  const [loadingSchema, setLoadingSchema] = useState(true);
  const [schema, setSchema] = useState<FormSchema | null>(null);
  const [assistantTerm, setAssistantTerm] = useState(() => String(initialGuestDraft?.memory_snapshot?.assistantTerm || ''));
  const [assistantReply, setAssistantReply] = useState('');
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [missingKeys, setMissingKeys] = useState<string[]>([]);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [stampDutyEstimate, setStampDutyEstimate] = useState<number | null>(null);
  const [stampDutyError, setStampDutyError] = useState(false);
  const [paymentOrder, setPaymentOrder] = useState<PaymentIntentOrder | null>(null);
  const [confirmingPayment, setConfirmingPayment] = useState(false);
  const paymentResolverRef = useRef<((value: { paid: boolean; paymentId?: string }) => void) | null>(null);

  const [formData, setFormData] = useState<Record<string, string>>(() => ({
    noticeType: preselectedNoticeSubtype || window.localStorage.getItem('preferred_notice_type') || '',
    ...(initialGuestDraft?.form_data || {}),
    ...(initialFormData || {}),
  }));

  const noticeSubtype = useMemo(
    () => (documentType === 'legal_notice' ? formData.noticeType : undefined),
    [documentType, formData.noticeType]
  );

  useEffect(() => {
    let active = true;
    async function loadSchema() {
      try {
        setLoadingSchema(true);
        const result = await apiFormSchema(documentType, noticeSubtype);
        if (!active) return;
        const normalizedSchema = normalizeFormSchema(result.schema);
        setSchema(normalizedSchema);
        setFormData((prev) => {
          const next: Record<string, string> = { ...prev };
          normalizedSchema.steps.forEach((step) => {
            step.fields.forEach((field) => {
              if (next[field.key] === undefined) next[field.key] = '';
            });
          });
          return next;
        });
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Failed to load schema', 'error');
      } finally {
        if (active) setLoadingSchema(false);
      }
    }
    loadSchema();
    return () => {
      active = false;
    };
  }, [documentType, noticeSubtype, showToast]);

  useEffect(() => {
    let active = true;
    async function loadDraftSession() {
      if (skipDraftSession) {
        setLoadingDraft(false);
        return;
      }
      if (!user?.id || profile?.role !== 'client') {
        setLoadingDraft(false);
        return;
      }
      try {
        setLoadingDraft(true);
        await syncGuestDrafts();
        const { draft } = await apiDraftSessionGet(documentType, initialDraftId);
        if (!active || !draft) return;
        const d = draft as Document;
        setDraftSessionId(d.id);
        setStateLaw(d.state_law || 'Maharashtra');
        if (d.notice_subtype) {
          setFormData((prev) => ({ ...prev, noticeType: d.notice_subtype || '' }));
        }
        if (d.memory_snapshot?.currentStep && typeof d.memory_snapshot.currentStep === 'number') {
          setCurrentStep(Number(d.memory_snapshot.currentStep));
        }
        if (typeof d.memory_snapshot?.assistantTerm === 'string') {
          setAssistantTerm(d.memory_snapshot.assistantTerm);
        }
        if (d.form_data && typeof d.form_data === 'object') {
          setFormData((prev) => ({ ...prev, ...((d.form_data as unknown) as Record<string, string>) }));
        }
      } catch (error) {
        console.error('Failed to load draft session:', error);
      } finally {
        if (active) setLoadingDraft(false);
      }
    }
    loadDraftSession();
    return () => {
      active = false;
    };
  }, [documentType, skipDraftSession, initialDraftId, profile?.role, syncGuestDrafts, user?.id]);

  // Use centralized autosave hook to debounce and persist draft sessions
  const { status: autoSaveStatus, lastSavedAt } = useAutoSave(
    {
      id: draftSessionId || undefined,
      document_type: documentType,
      notice_subtype: noticeSubtype || undefined,
      form_data: formData as object,
      state_law: stateLaw,
      memory_snapshot: {
        currentStep,
        assistantTerm,
      },
    },
    async (payload: {
      id?: string;
      document_type: 'legal_notice' | 'rent_agreement' | 'affidavit';
      notice_subtype?: string;
      state_law?: string;
      form_data: object;
      memory_snapshot?: Record<string, unknown>;
    }) => {
      if (!user || profile?.role !== 'client') {
        writeGuestDraftSnapshot({
          document_type: documentType,
          notice_subtype: payload.notice_subtype,
          state_law: payload.state_law,
          form_data: payload.form_data as Record<string, string>,
          memory_snapshot: payload.memory_snapshot,
          updated_at: new Date().toISOString(),
        });
        return { saved_locally: true };
      }
      const response = await apiDraftSessionSave(payload);
      const savedDraft = response.draft as Document | null;
      if (!savedDraft?.id) throw new Error('The draft could not be saved to your account.');
      if (savedDraft.id !== draftSessionId) setDraftSessionId(savedDraft.id);
      clearGuestDraftSnapshot(documentType);
      return response;
    },
    1000,
    !loadingDraft && !loadingSchema
  );

  const schemaSteps = schema?.steps ?? EMPTY_SCHEMA_STEPS;
  const totalSteps = (schemaSteps?.length || (documentType === 'affidavit' ? 3 : 4)) + 1; // +1 for Review step
  const activeStep = currentStep <= schemaSteps.length ? schemaSteps[currentStep - 1] : null;
  const isReviewStep = currentStep === totalSteps;
  const stepLabels = [...schemaSteps.map((step) => step.title), t('forms.reviewStep')];
  const fieldLabels = useMemo(
    () => Object.fromEntries(schemaSteps.flatMap((step) => (step.fields || []).map((field) => [field.key, field.label]))),
    [schemaSteps]
  );
  const legalNoticeErrors = useMemo(() => {
    if (documentType !== 'legal_notice') return [];
    const errors = validateLegalNoticeFields(formData, noticeSubtype || '');
    if (noticeSubtype === 'cheque_bounce') {
      const timelineError = validateChequeBounceTimeline(formData);
      if (timelineError) errors.push({ field: 'noticeDate', message: timelineError });
    }
    return errors;
  }, [documentType, formData, noticeSubtype]);

  useEffect(() => {
    if (isReviewStep) setPreviewVisible(true);
  }, [isReviewStep]);

  useEffect(() => {
    if (documentType !== 'rent_agreement') {
      setStampDutyEstimate(null);
      setStampDutyError(false);
      return;
    }

    const rentAmount = Number(String(formData.rentAmount || '').replace(/[^\d.]/g, ''));
    const leasePeriod = formData.leasePeriod || '';
    const duration = Number(leasePeriod.match(/\d+(?:\.\d+)?/)?.[0] || 0);
    const leaseMonths = /year/i.test(leasePeriod) ? duration * 12 : duration;
    if (!stateLaw.trim() || !Number.isFinite(rentAmount) || rentAmount <= 0 || !Number.isFinite(leaseMonths) || leaseMonths <= 0) {
      setStampDutyEstimate(null);
      setStampDutyError(false);
      return;
    }

    let active = true;
    setStampDutyEstimate(null);
    setStampDutyError(false);
    const timer = window.setTimeout(() => {
      apiEstimateStampDuty({
        state: stateLaw.trim(),
        rent_amount: rentAmount,
        lease_months: leaseMonths,
        document_type: 'rent_agreement',
      })
        .then((result) => {
          if (active) setStampDutyEstimate(result.estimated_stamp_duty);
        })
        .catch((error) => {
          console.error('Failed to estimate stamp duty:', error);
          if (active) setStampDutyError(true);
        });
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [documentType, formData.leasePeriod, formData.rentAmount, stateLaw]);

  const titles = {
    legal_notice: t('forms.createLegalNotice'),
    rent_agreement: t('forms.createRentAgreement'),
    affidavit: t('forms.createAffidavit'),
  } as const;

  function updateField(field: string, value: string) {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (value && missingKeys.includes(field)) {
      setMissingKeys((prev) => prev.filter((k) => k !== field));
    }
  }

  function validateCurrentStepKeys(): string[] {
    if (!activeStep) return [];
    const keys: string[] = [];
    (activeStep.fields || []).forEach((field) => {
      const value = formData[field.key];
      const err = validateField(field.key, field.label, value, { required: field.required, type: field.type });
      if (err) keys.push(field.key);
    });
    return keys;
  }

  function formatCurrency(amount: number) {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
    }).format(amount / 100);
  }

  function requestPaymentConfirmation(order: PaymentIntentOrder): Promise<{ paid: boolean; paymentId?: string }> {
    setPaymentOrder(order);
    return new Promise((resolve) => {
      paymentResolverRef.current = resolve;
    });
  }

  function closePaymentPrompt(result: { paid: boolean; paymentId?: string }) {
    paymentResolverRef.current?.(result);
    paymentResolverRef.current = null;
    setPaymentOrder(null);
  }

  // legacy helper removed in favor of validateCurrentStepKeys

  async function askAssistant() {
    if (!assistantTerm.trim()) {
      showToast(t('forms.assistantPlaceholder'), 'error');
      return;
    }
    if (!user) {
      setAssistantReply(t('forms.assistantFallback', { term: assistantTerm.trim() }));
      showToast(t('forms.assistantGuestNotice'), 'info');
      return;
    }
    setAssistantLoading(true);
    try {
      const reply = await apiAssistantHelp({
        term: assistantTerm.trim(),
        document_type: documentType,
        current_facts: JSON.stringify(formData).slice(0, 1000),
      });
      setAssistantReply(
        [reply.explanation, reply.when_it_matters && `When it matters: ${reply.when_it_matters}`, reply.caution && `Note: ${reply.caution}`]
          .filter(Boolean)
          .join('\n\n')
      );
    } catch (error) {
      const term = assistantTerm.trim();
      setAssistantReply(t('forms.assistantFallback', { term }));
      showToast(error instanceof Error ? error.message : t('errors.assistantUnavailable'), 'error');
    } finally {
      setAssistantLoading(false);
    }
  }

  function currentDraftSnapshot() {
    return {
      document_type: documentType,
      notice_subtype: noticeSubtype || undefined,
      state_law: stateLaw,
      form_data: { ...formData },
      memory_snapshot: { currentStep, assistantTerm },
      updated_at: new Date().toISOString(),
    };
  }

  function handleClose() {
    if (!user || profile?.role !== 'client') {
      try {
        writeGuestDraftSnapshot(currentDraftSnapshot());
      } catch (error) {
        showToast(error instanceof Error ? error.message : t('forms.guestSaveFailed'), 'error');
        return;
      }
    }
    onClose();
  }

  function requireAuthentication(action: AuthGateAction, resume: () => void | Promise<void>) {
    if (user && profile?.role === 'client') {
      void resume();
      return;
    }
    try {
      writeGuestDraftSnapshot(currentDraftSnapshot());
    } catch (error) {
      showToast(error instanceof Error ? error.message : t('forms.guestSaveFailed'), 'error');
      return;
    }
    if (!onRequireAuth) {
      showToast(t('forms.signInToContinue'), 'info');
      return;
    }
    onRequireAuth(action, resume);
  }

  async function saveDraftToAccount(): Promise<Document> {
    const response = await apiDraftSessionSave({
      id: draftSessionId || undefined,
      document_type: documentType,
      notice_subtype: noticeSubtype || undefined,
      form_data: formData,
      state_law: stateLaw,
      memory_snapshot: { currentStep, assistantTerm },
    });
    const savedDraft = response.draft as Document | null;
    if (!savedDraft?.id) throw new Error('The draft could not be saved to your account.');
    setDraftSessionId(savedDraft.id);
    clearGuestDraftSnapshot(documentType);
    return savedDraft;
  }

  function handleSaveToDashboard() {
    requireAuthentication('save', async () => {
      setSavingDraft(true);
      try {
        await saveDraftToAccount();
        showToast(t('forms.savedToDashboard'), 'success');
      } catch (error) {
        showToast(error instanceof Error ? error.message : t('forms.guestSaveFailed'), 'error');
      } finally {
        setSavingDraft(false);
      }
    });
  }

  function handleDownloadFinalPdf() {
    if (documentType === 'legal_notice' && legalNoticeErrors.length) {
      showToast(t('forms.requiredBeforeDownload'), 'error');
      return;
    }
    requireAuthentication('download', async () => {
      setSavingDraft(true);
      try {
        const draft = await saveDraftToAccount();
        const bytes = await apiGetDocumentPreviewPdf(draft.id);
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        const link = window.document.createElement('a');
        link.href = url;
        link.download = `legalease-${draft.id}-draft.pdf`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast(t('forms.downloadedDraftPdf'), 'success');
      } catch (error) {
        showToast(error instanceof Error ? error.message : t('forms.downloadFailed'), 'error');
      } finally {
        setSavingDraft(false);
      }
    });
  }

  function handleRequestAdvocateReview() {
    requireAuthentication('advocate-review', handleSubmit);
  }

  function handleProceedToPayment() {
    requireAuthentication('payment', () => handleSubmit(true));
  }

  async function handleSubmit(requirePayment = documentType === 'legal_notice') {
    if (loading) return;
    if (documentType === 'legal_notice' && legalNoticeErrors.length) {
      const missing = [...new Set(legalNoticeErrors.map((error) => error.field))];
      setMissingKeys(missing);
      showToast(
        `Complete the required legal notice details before payment: ${legalNoticeErrors.map((error) => error.message).join(' ')}`,
        'error'
      );
      return;
    }

    let proofFilesToUpload = [...proofFiles];
    if (proofFilesToUpload.length === 0) {
      const summaryText = `Client Self-Declaration\nDocument Type: ${documentType}\nState Law: ${stateLaw}\nSubmitted At: ${new Date().toISOString()}\nDetails:\n${JSON.stringify(formData, null, 2)}`;
      const fallbackFile = new File([summaryText], 'client_declaration.txt', { type: 'text/plain' });
      proofFilesToUpload = [fallbackFile];
    }
    setLoading(true);
    try {
      let paymentStatus: 'pending' | 'paid' = 'pending';
      let paymentOrderId = '';
      let paymentId = '';
      let amountPaid = 0;
      let clientGeneratedDraft = '';

      if (requirePayment) {
        const order = await apiCreatePaymentOrder({
          document_type: documentType,
          notice_subtype: noticeSubtype || undefined,
          draft_session_id: draftSessionId || undefined,
        });
        paymentOrderId = order.order_id;
        amountPaid = order.amount;

        const paymentResult = await requestPaymentConfirmation(order);
        if (!paymentResult.paid) {
          showToast(t('forms.paymentCancelled'), 'error');
          setLoading(false);
          return;
        }

        paymentStatus = 'paid';
        paymentId = paymentResult.paymentId || '';
      }

      try {
        clientGeneratedDraft = await generatePuterLegalDraft(documentType, {
          ...formData,
          stateLaw,
          noticeType: noticeSubtype || formData.noticeType || '',
          draftingStandard: 'Indian court-style legal drafting with e-stamp reserve and eSign block',
        });
      } catch (draftError) {
        console.error('Puter draft generation failed, using backend fallback:', draftError);
      }

      const createdDoc = await apiDocumentsCreate({
        document_type: documentType,
        client_email: user?.email ?? profile?.email ?? undefined,
        notice_subtype: noticeSubtype || undefined,
        client_generated_draft: clientGeneratedDraft || undefined,
        payment_status: paymentStatus,
        payment_order_id: paymentOrderId || undefined,
        payment_id: paymentId || undefined,
        amount_paid: amountPaid || undefined,
        draft_session_id: draftSessionId || undefined,
        state_law: stateLaw,
        memory_snapshot: {
          currentStep,
          assistantTerm,
        },
        form_data: formData as object,
        proof: proofFilesToUpload,
      });

      clearGuestDraftSnapshot(documentType);
      setSuccess(true);
      showToast(t('forms.submitSuccessBody'), 'success');
      onSuccess?.(createdDoc);
      setTimeout(() => {
        onClose();
      }, 2000);
    } catch (error) {
      console.error('Error creating document:', error);
      showToast(error instanceof Error ? error.message : t('errors.createDocFailed'), 'error');
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <WizardLayout>
        <div className="p-12 text-center">
          <div className="bg-emerald-100 w-24 h-24 rounded-full flex items-center justify-center mx-auto mb-6 shadow-sm">
            <CheckCircle className="w-12 h-12 text-emerald-600" />
          </div>
          <h3 className="text-3xl font-bold text-slate-900 mb-3">{t('forms.submitSuccessTitle')}</h3>
          <p className="text-slate-600 text-lg">{t('forms.submitSuccessBody')}</p>
        </div>
      </WizardLayout>
    );
  }

  if (loadingSchema && !schema) {
    return (
      <WizardLayout>
        <div className="p-16 text-center text-slate-500">
          <div className="animate-spin w-10 h-10 border-4 border-slate-200 border-t-[#1a237e] rounded-full mx-auto mb-4" />
          <p className="text-lg font-medium">Loading secure form...</p>
        </div>
      </WizardLayout>
    );
  }

  return (
    <>
      <WizardProvider totalSteps={totalSteps} controlledStep={currentStep} onStepChange={setCurrentStep}>
        <WizardLayout wide={previewVisible}>
          <WizardHeader title={titles[documentType]} onClose={handleClose}>
            <div className="flex flex-wrap items-center justify-end gap-4">
              {!skipDraftSession && (
                <AutoSaveIndicator status={autoSaveStatus} lastSavedAt={lastSavedAt || undefined} />
              )}
              <button
                type="button"
                onClick={() => setPreviewVisible((visible) => !visible)}
                aria-pressed={previewVisible}
                className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:border-[#1a237e] hover:text-[#1a237e]"
              >
                {previewVisible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                {t(previewVisible ? 'forms.previewHide' : 'forms.previewShow')}
              </button>
            </div>
          </WizardHeader>

          <WizardStepper currentStep={currentStep} totalSteps={totalSteps} stepLabels={stepLabels} />

          <div className="p-8 sm:p-10">
            <ValidationSummary missingFields={missingKeys} fieldLabels={fieldLabels} />

            <div className={`grid items-start gap-8 ${previewVisible ? 'lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]' : 'grid-cols-1'}`}>
              <div className="min-w-0">
                <div className="mb-8 grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                    <label htmlFor="document-state-law" className="mb-2 block text-sm font-semibold text-slate-700">{t('forms.stateLaw')}</label>
                    <input
                      id="document-state-law"
                      value={stateLaw}
                      onChange={(e) => setStateLaw(e.target.value)}
                      list="document-state-law-options"
                      placeholder={t('forms.stateLawPlaceholder')}
                      className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 shadow-sm outline-none transition-colors focus:border-[#1a237e] focus:ring-2 focus:ring-[#1a237e]/20"
                    />
                    <p className="mt-2 text-xs leading-5 text-slate-500">{t('forms.stateLawHelp')}</p>
                    <datalist id="document-state-law-options">
                      {INDIAN_STATES.map((state) => (
                        <option key={state} value={state} />
                      ))}
                    </datalist>
                  </div>
                  <details className="rounded-xl border border-slate-200 bg-white p-4">
                    <summary className="cursor-pointer text-sm font-semibold text-slate-700">{t('forms.assistant')}</summary>
                    <p className="mt-2 text-xs leading-5 text-slate-500">{t('forms.assistantHelp')}</p>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <input
                        value={assistantTerm}
                        onChange={(e) => setAssistantTerm(e.target.value)}
                        placeholder={t('forms.assistantPlaceholder')}
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 outline-none transition-colors focus:border-[#1a237e] focus:ring-2 focus:ring-[#1a237e]/20"
                      />
                      <button
                        type="button"
                        onClick={askAssistant}
                        disabled={assistantLoading}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Bot className="h-4 w-4" />
                        {assistantLoading ? t('common.thinking') : t('common.ask')}
                      </button>
                    </div>
                    {assistantReply && (
                      <div className="mt-4 whitespace-pre-wrap rounded-lg border border-[#1a237e]/20 bg-[#1a237e]/5 p-4 text-sm leading-relaxed text-[#1a237e]">
                        {assistantReply}
                      </div>
                    )}
                  </details>
                </div>

            {activeStep && (
              <WizardTransition>
                <div className="space-y-8">
                  <div className="mb-2 border-b border-slate-100 pb-4">
                    <h3 className="text-2xl font-bold text-slate-900">{activeStep.title}</h3>
                    <p className="text-slate-500 mt-1">{t('forms.stepDescription')}</p>
                  </div>

                  <div className="grid gap-6">
                    {(activeStep.fields || []).map((field) => {
                      const value = formData[field.key] || '';
                      const isMissing = missingKeys.includes(field.key);
                      const hintId = `hint-${field.key}`;
                      const errorId = `err-${field.key}`;
                      const hintKey = FIELD_HINT_KEYS[field.key];
                      const hint = t(hintKey || 'forms.fieldHint');
                      const baseClass = `w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 transition-all shadow-sm ${isMissing
                        ? 'border-rose-300 bg-rose-50 focus:ring-rose-200 focus:border-rose-400'
                        : 'bg-white border-slate-300 focus:ring-[#1a237e]/20 focus:border-[#1a237e] hover:border-slate-400'
                        }`;

                      const commonProps: {
                        id: string;
                        name: string;
                        value: string;
                        onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
                        className: string;
                        'aria-invalid'?: boolean;
                        'aria-describedby'?: string;
                      } = {
                        id: `field-${field.key}`,
                        name: field.key,
                        value,
                        onChange: (e) => updateField(field.key, e.target.value),
                        className: baseClass,
                        'aria-invalid': isMissing || undefined,
                        'aria-describedby': isMissing ? `${hintId} ${errorId}` : hintId,
                      };
                      const label = (
                        <label htmlFor={`field-${field.key}`} className="mb-2 block text-sm font-semibold text-slate-700">
                          {field.label} {field.required && <span className="text-rose-500">*</span>}
                        </label>
                      );
                      const guidance = (
                        <>
                          <p id={hintId} className="mt-2 text-xs leading-5 text-slate-500">{hint}</p>
                          {isMissing && <p id={errorId} className="mt-1 text-xs font-medium text-rose-700">{t('forms.fieldNeedsAttention')}</p>}
                        </>
                      );

                      if (field.type === 'textarea') {
                        return (
                          <div key={field.key}>
                            {label}
                            <textarea rows={4} {...commonProps} />
                            {guidance}
                          </div>
                        );
                      }

                      if (field.type === 'select') {
                        return (
                          <div key={field.key}>
                            {label}
                            <select {...commonProps}>
                              <option value="">{t('forms.selectOption')}</option>
                              {(field.options || []).map((opt) => (
                                <option key={opt.id} value={opt.id}>{opt.label}</option>
                              ))}
                            </select>
                            {guidance}
                          </div>
                        );
                      }

                      return (
                        <div key={field.key}>
                          {label}
                          <input type={field.type || 'text'} {...commonProps} />
                          {guidance}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </WizardTransition>
            )}
            {isReviewStep && (
              <div className="mt-6 space-y-6">
                <div className="bg-white border border-slate-200 rounded-xl p-6">
                  <h3 className="text-lg font-semibold text-slate-900 mb-3">{t('forms.reviewTitle')}</h3>
                  {legalNoticeErrors.length > 0 && (
                    <div className="mb-5 rounded-lg border border-rose-300 bg-rose-50 p-4 text-sm text-rose-800" role="alert">
                      <p className="font-semibold">{t('forms.requiredBeforePayment')}</p>
                      <ul className="mt-2 list-disc space-y-1 pl-5">
                        {legalNoticeErrors.map((error) => (
                          <li key={`${error.field}-${error.message}`}>{error.message}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="text-sm text-slate-700 space-y-3">
                    {Object.entries(formData).map(([key, value]) => (
                      <div key={key} className="flex items-start justify-between gap-4">
                        <div className="text-slate-600 capitalize">{key.replace(/([A-Z])/g, ' $1').trim()}</div>
                        <div className="text-slate-900 whitespace-pre-wrap text-right max-w-[60%]">{String(value)}</div>
                      </div>
                    ))}
                  </div>
                  {documentType === 'rent_agreement' && (
                    <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm" role="status">
                      <p className="font-semibold text-slate-800">
                        {stampDutyEstimate !== null
                          ? t('forms.stampDutyEstimate', {
                              state: stateLaw,
                              amount: new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(stampDutyEstimate),
                            })
                          : stampDutyError
                            ? t('forms.stampDutyError')
                            : t('forms.stampDutyPending')}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-slate-600">{t('landing.trust.stampDutyDetail')}</p>
                    </div>
                  )}
                </div>

                <TrustSignals compact verificationStatus="OFFICIAL_VERIFICATION_PENDING" />

                <div className="mt-4 p-6 bg-slate-50 border border-slate-200 rounded-xl">
                  <label className="block text-lg font-bold text-slate-900 mb-2">{t('forms.proofLabel')}</label>
                  <p className="text-slate-500 mb-4">{t('forms.proofDescription')}</p>

                  <div className="mt-1 flex justify-center px-6 pt-8 pb-10 border-2 border-slate-300 border-dashed rounded-xl bg-white hover:bg-slate-50 transition-colors shadow-inner">
                    <div className="space-y-2 text-center">
                      <svg className="mx-auto h-12 w-12 text-slate-400" stroke="currentColor" fill="none" viewBox="0 0 48 48" aria-hidden="true">
                        <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      <div className="flex text-sm text-slate-600 justify-center">
                        <label htmlFor="file-upload" className="relative cursor-pointer bg-white rounded-md font-medium text-[#1a237e] hover:text-[#1a237e]/80 focus-within:outline-none">
                          <span>{t('forms.uploadFiles')}</span>
                          <input
                            id="file-upload"
                            name="file-upload"
                            type="file"
                            className="sr-only"
                            multiple
                            accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.gif"
                            onChange={(e) => setProofFiles(Array.from(e.target.files || []))}
                          />
                        </label>
                        <p className="pl-1">{t('forms.dragAndDrop')}</p>
                      </div>
                      <p className="text-xs text-slate-500">{t('forms.fileSizeLimit')}</p>
                    </div>
                  </div>

                  {proofFiles.length > 0 && (
                    <div className="mt-6 p-4 bg-white border border-slate-200 rounded-lg shadow-sm">
                      <p className="text-sm font-semibold text-slate-700 mb-2">{t('forms.proofSelected', { count: proofFiles.length })}</p>
                      <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
                        {proofFiles.map((f, i) => <li key={i}>{f.name}</li>)}
                      </ul>
                    </div>
                  )}
                </div>
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-5">
                  <p className="text-sm leading-6 text-indigo-950">{t('forms.guestActionNote')}</p>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={handleSaveToDashboard}
                      disabled={loading || savingDraft}
                      className="rounded-lg border border-indigo-300 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-900 hover:bg-indigo-50 disabled:opacity-50"
                    >
                      {savingDraft ? t('common.processing') : t('forms.saveToDashboard')}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadFinalPdf}
                      disabled={loading || savingDraft}
                      className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                    >
                      {savingDraft ? t('common.processing') : t('forms.downloadFinalPdf')}
                    </button>
                    <button
                      type="button"
                      onClick={handleProceedToPayment}
                      disabled={loading || savingDraft}
                      className="rounded-lg border border-amber-300 bg-white px-4 py-2.5 text-sm font-semibold text-amber-900 hover:bg-amber-50 disabled:opacity-50"
                    >
                      {t('forms.proceedToPayment')}
                    </button>
                  </div>
                </div>
              </div>
            )}
              </div>
              {previewVisible && (
                <LiveDraftPreview
                  documentType={documentType}
                  formData={formData}
                  stateLaw={stateLaw}
                  stampDutyEstimate={stampDutyEstimate}
                  stampDutyError={stampDutyError}
                />
              )}
            </div>
          </div>

          <WizardFooter
            currentStep={currentStep}
            totalSteps={totalSteps}
            isLoading={loading || savingDraft}
            onPrevious={() => setCurrentStep(Math.max(1, currentStep - 1))}
            onNext={() => {
              const missingKeysHere = validateCurrentStepKeys();
              if (missingKeysHere.length) {
                setMissingKeys(missingKeysHere);
                // focus first missing field
                const first = document.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`[name="${missingKeysHere[0]}"]`);
                if (first) first.focus();
                const missingLabels = (activeStep?.fields || []).filter((f) => missingKeysHere.includes(f.key)).map((f) => f.label || f.key);
                showToast(t('forms.missingFields', { fields: missingLabels.join(', ') }), 'error');
                return;
              }
              setMissingKeys([]);
              setCurrentStep(currentStep + 1);
            }}
            nextLabel={currentStep + 1 === totalSteps ? t('forms.reviewStep') : t('common.next')}
            submitLabel={t('forms.requestAdvocateReview')}
            onSubmit={handleRequestAdvocateReview}
          />
        </WizardLayout>
      </WizardProvider>

      {/* Payment Modal remains outside the layout but visible */}
      {paymentOrder && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[2rem] border border-slate-200 bg-[linear-gradient(180deg,#fffef7,#ffffff_35%,#eff6ff)] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">UPI Payment</p>
                <p className="text-xs text-slate-500">Scan the QR or continue with your preferred app</p>
              </div>
              <button
                type="button"
                onClick={() => closePaymentPrompt({ paid: false })}
                className="rounded-full p-2 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5 px-5 py-5">
              <p className="rounded-xl border border-slate-200 bg-white/80 p-3 text-xs leading-5 text-slate-600">
                {t('forms.checkoutTrust')}
              </p>
              <TrustSignals compact verificationStatus="OFFICIAL_VERIFICATION_PENDING" />
              <div className="rounded-3xl border border-slate-200 bg-white p-5 text-center shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Payable Amount</p>
                <p className="mt-2 text-3xl font-bold text-slate-900">{formatCurrency(paymentOrder.amount)}</p>
                <p className="mt-1 text-xs text-slate-500">Order ID: {paymentOrder.order_id}</p>
                <div className="mt-4 flex justify-center">
                  <img src={paymentOrder.qr_code_data_url} alt="UPI QR code" className="h-56 w-56 rounded-3xl border border-slate-200 bg-white p-3 shadow-sm" />
                </div>
                <p className="mt-3 inline-flex items-center gap-2 text-sm text-slate-600">
                  <QrCode className="h-4 w-4" />
                  Dynamic QR generated for intent flow
                </p>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">UPI Apps</p>
                <div className="mt-3 grid grid-cols-3 gap-3">
                  {paymentOrder.apps.map((app) => (
                    <a
                      key={app.id}
                      href={app.intent_url}
                      className="rounded-3xl border border-slate-200 bg-white px-3 py-4 text-center text-sm font-semibold text-slate-700 shadow-sm hover:border-slate-900 transition-all hover:shadow-md"
                    >
                      <Smartphone className="mx-auto mb-2 h-4 w-4 text-[#1a237e]" />
                      {app.label}
                    </a>
                  ))}
                </div>
              </div>

              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end mt-6">
                <button
                  type="button"
                  onClick={() => closePaymentPrompt({ paid: false })}
                  className="rounded-full border border-slate-300 px-6 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={confirmingPayment}
                  onClick={async () => {
                    try {
                      setConfirmingPayment(true);
                      const pay = await apiConfirmPayment({ order_id: paymentOrder.order_id });
                      closePaymentPrompt({ paid: true, paymentId: pay.payment_id });
                    } catch (error) {
                      showToast(error instanceof Error ? error.message : 'Payment confirmation failed', 'error');
                    } finally {
                      setConfirmingPayment(false);
                    }
                  }}
                  className="rounded-full bg-[#1a237e] hover:bg-[#1a237e]/90 px-6 py-2.5 text-sm font-semibold text-white disabled:opacity-60 shadow-sm"
                >
                  {confirmingPayment ? 'Confirming payment...' : 'I have paid'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
