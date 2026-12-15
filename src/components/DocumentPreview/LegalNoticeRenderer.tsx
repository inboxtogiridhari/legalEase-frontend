import { Document } from '../../types';
import type {
  AnnexureItem,
  DemandItem,
  FactParagraph,
  LegalProvision,
  StructuredLegalNoticeDocument,
} from '../../types/structuredDocument';
import {
  validateChequeBounceTimeline,
  validateLegalNoticeFields,
} from '../../utils/validators';

interface LegalNoticeRendererProps {
  document: Document;
  structured?: StructuredLegalNoticeDocument;
}

function text(value: unknown): string {
  return String(value ?? '').trim();
}

function formDataRecord(value: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value));
}

function splitParagraphs(value: unknown, label: string) {
  return text(value)
    .split(/\r?\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph, index) => ({ id: `${label}-${index + 1}`, label: `${label} ${index + 1}`, text: paragraph }));
}

function formatInputDate(value: unknown) {
  const date = text(value);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return date;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function getHeaderTitle(noticeType: string) {
  switch (noticeType) {
    case 'cheque_bounce':
      return 'NOTICE UNDER SECTION 138 OF THE NEGOTIABLE INSTRUMENTS ACT, 1881';
    case 'money_recovery':
      return 'LEGAL NOTICE FOR RECOVERY OF MONEY';
    case 'tenant_eviction':
      return 'LEGAL NOTICE FOR EVICTION AND ARREARS OF RENT';
    default:
      return 'LEGAL NOTICE';
  }
}

function buildFallbackDocument(document: Document): StructuredLegalNoticeDocument {
  const raw = formDataRecord(document.form_data || {});
  const noticeType = text(raw.noticeType || document.notice_subtype) || 'general';
  const facts = splitParagraphs(raw.description || raw.facts || raw.underlyingLiability, 'Fact');
  const demands = splitParagraphs(raw.demands || raw.requestedAction || raw.reliefSought, 'Demand');
  return {
    documentType: document.document_type,
    noticeType,
    header: getHeaderTitle(noticeType),
    jurisdiction: text(raw.jurisdiction || raw.state || document.state_law),
    state: text(raw.state || document.state_law),
    city: text(raw.city || raw.place),
    noticeDate: formatInputDate(raw.noticeDate),
    advocate: {
      name: text(raw.advocateName || raw.lawyerName),
      designation: text(raw.advocateDesignation),
      enrollmentNumber: text(raw.advocateEnrollmentNumber || raw.barCouncilId),
      firmName: text(raw.advocateFirmName || raw.firmName),
      address: text(raw.advocateAddress || raw.officeAddress),
      phone: text(raw.advocatePhone || raw.lawyerPhone),
      email: text(raw.advocateEmail || raw.lawyerEmail),
      signatureUrl: '',
    },
    client: {
      name: text(raw.senderName || raw.landlordName || raw.clientName),
      parentName: text(raw.senderParentName || raw.clientParentName),
      address: text(raw.senderAddress || raw.landlordAddress || raw.clientAddress),
      phone: text(raw.senderPhone || raw.clientPhone),
      email: text(raw.senderEmail || raw.clientEmail),
    },
    recipient: {
      name: text(raw.recipientName || raw.noticeeName || raw.oppositePartyName || raw.tenantName),
      parentName: text(raw.recipientParentName || raw.noticeeParentName),
      designation: text(raw.recipientDesignation),
      organization: text(raw.recipientOrganization),
      address: text(raw.recipientAddress || raw.noticeeAddress || raw.oppositePartyAddress || raw.tenantAddress),
      phone: text(raw.recipientPhone),
      email: text(raw.recipientEmail),
    },
    subject: text(raw.subject || raw.reason),
    facts: facts as FactParagraph[],
    causeOfAction: text(raw.causeOfAction || raw.cause_of_action),
    demands: demands as DemandItem[],
    compliancePeriod: text(raw.timeline || raw.compliancePeriod),
    consequences: text(raw.consequences),
    closing: text(raw.closing),
    signature: {
      hasWitness: Boolean(raw.witness1 || raw.witness2),
      witness1: text(raw.witness1),
      witness2: text(raw.witness2),
      clientSignatureLabel: 'Client',
      advocateSignatureLabel: 'Advocate',
      withoutPrejudice: false,
    },
    annexures: [],
    legalProvisions: [],
    metadata: {
      version: 1,
      status: document.status,
      createdAt: document.created_at,
      updatedAt: document.updated_at,
      reviewedAt: '',
      reviewedBy: '',
      reviewedByName: document.reviewed_by_name || '',
      sections: [],
      requiresLawyerReview: true,
      generatedFrom: 'form_data',
      hasAnnexures: false,
    },
  };
}

function buildRefNo(docId: string, docType: string) {
  const prefix = docType === 'affidavit' ? 'AFF' : docType === 'rent_agreement' ? 'RA' : 'LN';
  return `${prefix}/${String(docId || 'DRAFT').slice(0, 8).toUpperCase()}`;
}

export default function LegalNoticeRenderer({ document, structured }: LegalNoticeRendererProps) {
  const stored = document.structured_draft as Partial<StructuredLegalNoticeDocument> | undefined;
  const savedDocument = structured || (stored?.client && stored?.recipient
    ? stored as StructuredLegalNoticeDocument
    : undefined);
  const fallback = buildFallbackDocument(document);
  const data: StructuredLegalNoticeDocument = savedDocument
    ? {
      ...fallback,
      ...savedDocument,
      header: savedDocument.header || getHeaderTitle(savedDocument.noticeType || fallback.noticeType),
      noticeDate: savedDocument.noticeDate || fallback.noticeDate,
      causeOfAction: savedDocument.causeOfAction || fallback.causeOfAction,
      metadata: { ...fallback.metadata, ...savedDocument.metadata },
    }
    : fallback;
  const rawFormData = formDataRecord(document.form_data || {});
  const validationErrors = validateLegalNoticeFields(rawFormData, data.noticeType);
  if (data.noticeType === 'cheque_bounce') {
    const timelineError = validateChequeBounceTimeline(rawFormData);
    if (timelineError) validationErrors.push({ field: 'noticeDate', message: timelineError });
  }
  const facts = data.facts || [];
  const demands = data.demands || [];
  const provisions = data.legalProvisions || [];
  const causeOfAction = data.causeOfAction || text(rawFormData.causeOfAction || rawFormData.cause_of_action);
  let paragraphNumber = 1;
  const numberedParagraph = (key: string, label: string, content: string) => {
    const number = paragraphNumber++;
    return (
      <div key={key} className="numbered-para">
        <span className="para-num">{number}.</span>
        <span className="para-content">{label && <strong>{label}. </strong>}{content}</span>
      </div>
    );
  };
  const fromName = data.client?.name || '[Sender name required]';
  const toName = data.recipient?.name || '[Recipient name required]';
  const hasAdvocateDetails = Boolean(
    data.advocate?.name
      || data.advocate?.designation
      || data.advocate?.enrollmentNumber
      || data.advocate?.firmName
      || data.advocate?.address
      || data.advocate?.phone
      || data.advocate?.email
  );

  return (
    <article className="legal-notice-renderer">
      <style>{`
        .legal-notice-renderer {
          box-sizing: border-box;
          width: 100%;
          min-height: 297mm;
          padding: 1in 1in 1in 1.5in;
          margin: 0 auto;
          background: #fff;
          color: #000;
          font: 12pt/1.5 "Times New Roman", Times, serif;
          text-align: justify;
        }
        .legal-notice-renderer * { box-sizing: border-box; }
        .service-mode {
          margin-bottom: 14pt;
          font-size: 10pt;
          font-weight: 700;
          letter-spacing: .06em;
          text-align: center;
        }
        .letterhead {
          display: table;
          width: 100%;
          margin-bottom: 16pt;
          break-inside: avoid-page;
        }
        .letterhead-left, .letterhead-right {
          display: table-cell;
          width: 50%;
          vertical-align: top;
        }
        .letterhead-right { text-align: right; }
        .advocate-name { font-size: 14pt; font-weight: 700; }
        .advocate-meta, .advocate-firm { font-size: 11pt; }
        .notice-meta-row {
          display: table;
          width: 100%;
          margin-bottom: 16pt;
          font-size: 11pt;
        }
        .notice-meta-row > div { display: table-cell; width: 50%; }
        .notice-meta-row > div:last-child { text-align: right; }
        .court-title {
          margin: 0 0 10pt;
          font-size: 14pt;
          font-weight: 700;
          line-height: 1.4;
          text-align: center;
          text-decoration: underline;
          text-transform: uppercase;
          break-after: avoid-page;
        }
        .notice-subtitle {
          margin: -4pt 0 16pt;
          font-size: 11pt;
          font-weight: 700;
          text-align: center;
        }
        .party-addresses {
          display: table;
          width: 100%;
          table-layout: fixed;
        }
        .address-block {
          display: table-cell;
          width: 50%;
          padding: 0 14pt 12pt 0;
          vertical-align: top;
        }
        .party-label { margin-bottom: 4pt; font-weight: 700; }
        .address-block p { margin: 0 0 3pt; text-align: left; }
        .subject-line {
          margin: 25pt 0;
          font-weight: 700;
          text-align: left;
        }
        .section-heading {
          margin: 16pt 0 8pt;
          font-size: 12pt;
          font-weight: 700;
          text-transform: uppercase;
          break-after: avoid-page;
          page-break-after: avoid;
        }
        .numbered-para {
          display: flex;
          margin: 0 0 8pt;
          text-align: justify;
          orphans: 3;
          widows: 3;
        }
        .para-num { flex: 0 0 28pt; font-weight: 700; }
        .para-content { min-width: 0; flex: 1; }
        .legal-provisions, .closing-block { margin-top: 12pt; }
        .consequences-block, .closing-block { break-inside: auto; }
        .retained-para { margin-top: 10pt; font-style: italic; }
        .legal-notice-renderer p { margin: 0 0 12pt; }
        .address-block p { margin-bottom: 3pt; }
        .advocate-signature-block { margin-top: 24pt; break-inside: avoid-page; }
        .signature-panel {
          display: flex;
          justify-content: flex-end;
          gap: 18pt;
          margin-top: 24pt;
          break-inside: avoid-page;
          page-break-inside: avoid;
        }
        .signature-party { max-width: 2.1in; text-align: center; }
        .signature-placeholder {
          min-height: .9in;
          display: flex;
          align-items: flex-end;
          justify-content: center;
          margin-bottom: 5pt;
        }
        .signature-caption { font-weight: 700; }
        .signature-subcaption { font-size: 10pt; }
        .witness-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 30pt;
          margin-top: 12pt;
          break-inside: avoid-page;
        }
        .annexures-block { break-before: page; page-break-before: always; }
        .draft-validation {
          margin: 0 0 14pt;
          padding: 10pt;
          border: 1px solid #b91c1c;
          background: #fff1f2;
          color: #881337;
          text-align: left;
          font: 10pt/1.4 Arial, sans-serif;
        }
        @media print {
          @page { size: A4; margin: 1in 1in 1in 1.5in; }
          .legal-notice-renderer {
            width: auto !important;
            min-height: 0;
            padding: 0 !important;
            margin: 0 !important;
          }
        }
      `}</style>

      <div className="service-mode">REGISTERED A.D. / SPEED POST / EMAIL</div>
      {validationErrors.length > 0 && (
        <section className="draft-validation" role="alert">
          <strong>Draft incomplete — PDF generation is blocked until these details are supplied:</strong>
          <ul>
            {validationErrors.map((error) => <li key={`${error.field}-${error.message}`}>{error.message}</li>)}
          </ul>
        </section>
      )}
      {hasAdvocateDetails && (
        <div className="letterhead">
          <div className="letterhead-left">
            <div className="advocate-name">{data.advocate.name}</div>
            {data.advocate.designation && <div className="advocate-meta">{data.advocate.designation}</div>}
            {data.advocate.firmName && <div className="advocate-firm">{data.advocate.firmName}</div>}
          </div>
          <div className="letterhead-right">
            {data.advocate.enrollmentNumber && <div><strong>Enrollment No.:</strong> {data.advocate.enrollmentNumber}</div>}
            {data.advocate.address && <div><strong>Office:</strong> {data.advocate.address}</div>}
            {(data.advocate.phone || data.advocate.email) && <div><strong>Contact:</strong> {data.advocate.phone || data.advocate.email}</div>}
          </div>
        </div>
      )}

      <div className="notice-meta-row">
        <div><strong>Ref No.:</strong> {buildRefNo(document.id, document.document_type)}</div>
        <div><strong>Date:</strong> {data.noticeDate || '[Notice date required]'}</div>
      </div>
      <div className="court-title">LEGAL NOTICE</div>
      {data.header && data.header !== 'LEGAL NOTICE' && <div className="notice-subtitle">{data.header}</div>}

      <div className="party-addresses">
        <div className="address-block">
          <div className="party-label">TO</div>
          <p><strong>{toName}</strong></p>
          {data.recipient?.designation && <p>{data.recipient.designation}</p>}
          {data.recipient?.organization && <p>{data.recipient.organization}</p>}
          <p>{data.recipient?.address || '[Recipient full address required]'}</p>
          {data.recipient?.phone && <p><strong>Phone:</strong> {data.recipient.phone}</p>}
        </div>
        <div className="address-block">
          <div className="party-label">FROM</div>
          <p><strong>{fromName}</strong></p>
          {data.client?.parentName && <p>{data.client.parentName}</p>}
          <p>{data.client?.address || '[Sender full address required]'}</p>
        </div>
      </div>

      <p className="subject-line"><strong>Subject:</strong> {data.subject || '[Subject required]'}</p>
      <p>Sir/Madam,</p>
      <p>This Legal Notice is issued by {fromName} in relation to the following matters:</p>

      <section>
        <h2 className="section-heading">Facts and Circumstances</h2>
        {facts.length
          ? facts.map((fact: FactParagraph, index) => numberedParagraph(`fact-${fact.id || index}`, fact.label, fact.text))
          : numberedParagraph('facts-missing', '', '[Core facts required]')}
      </section>

      <section>
        <h2 className="section-heading">Cause of Action</h2>
        {numberedParagraph('cause-of-action', '', causeOfAction || '[Cause of action required]')}
      </section>

      {provisions.length > 0 && (
        <section className="legal-provisions">
          <h2 className="section-heading">Legal Basis / Applicable Provisions</h2>
          {provisions.map((provision: LegalProvision, index) => numberedParagraph(`provision-${provision.id || index}`, '', provision.text))}
        </section>
      )}

      <section>
        <h2 className="section-heading">Relief Sought / Legal Demand</h2>
        {demands.length
          ? demands.map((demand: DemandItem, index) => numberedParagraph(`demand-${demand.id || index}`, demand.label, demand.text))
          : numberedParagraph('demand-missing', '', '[Relief sought required]')}
      </section>

      <section>
        <h2 className="section-heading">{data.noticeType === 'cheque_bounce' ? 'Statutory Reply Timeline' : 'Reply Timeline'}</h2>
        {numberedParagraph(
          'reply-timeline',
          '',
          `You are called upon to comply within ${data.compliancePeriod || '[Reply timeline required]'} from receipt of this Notice.`
        )}
      </section>

      {data.consequences && (
        <section>
          <h2 className="section-heading">Consequences of Non-Compliance</h2>
          <p>{data.consequences}</p>
        </section>
      )}
      <section className="closing-block">
        {data.closing && <p>{data.closing}</p>}
        <p className="retained-para">A copy of this Notice should be retained for future use and reference.</p>
      </section>

      {data.signature?.hasWitness && (
        <section>
          <h2 className="section-heading">Witnesses</h2>
          <div className="witness-grid">
            <div>1. {data.signature.witness1 || '____________________'}<br />____________________<br />(Signature)</div>
            <div>2. {data.signature.witness2 || '____________________'}<br />____________________<br />(Signature)</div>
          </div>
        </section>
      )}
      {data.metadata?.hasAnnexures && data.annexures?.length > 0 && (
        <section className="annexures-block">
          <h2 className="section-heading">Enclosures / Annexures</h2>
          {(data.annexures as AnnexureItem[]).map((annexure, index) => (
            <div key={annexure.id || index}>{index + 1}. <strong>{annexure.label}:</strong> {annexure.name}</div>
          ))}
        </section>
      )}

      <p>Yours faithfully,</p>
      <section className="signature-panel">
        <div className="signature-party">
          <div className="signature-placeholder">Client signature</div>
          <div className="signature-caption">{fromName}</div>
          <div className="signature-subcaption">Sender</div>
        </div>
        <div className="signature-party">
          <div className="signature-placeholder">Advocate signature</div>
          <div className="signature-caption">{data.advocate?.name || 'Advocate'}</div>
          <div className="signature-subcaption">Advocate</div>
        </div>
      </section>
    </article>
  );
}
