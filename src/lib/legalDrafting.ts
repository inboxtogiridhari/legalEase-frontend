import type { ChatResponse } from '@heyputer/puter.js';
import puter from './puter';

type SupportedDraftType = 'legal_notice' | 'rent_agreement' | 'affidavit';

const DRAFTING_PROMPT = [
  'You are a legal-drafting assistant preparing a general Indian legal-document draft from user-provided facts. Do not claim to be an advocate, give legal advice, or describe any output as court-ready.',
  'Formats and legal requirements vary by document purpose, state, court and receiving authority. Do not claim universal filing validity.',
  'Never invent facts, dates, amounts, legal provisions, interest rates, deadlines, advocate details, signatures, seals, notarisation, stamp duty or registration. Use [To be completed] where required information is missing. Do not state that a document has been sworn, signed, served or registered unless the input confirms it.',
  'Return only valid HTML with inline CSS, no markdown or conversational text. Use A4 paper, Times New Roman, 12pt body text, 1.5 line spacing, black text, justified paragraphs and numbered factual paragraphs where appropriate.',
  'For a legal notice, use formal Indian legal correspondence on A4 with the service line REGISTERED A.D. / SPEED POST / EMAIL, the heading LEGAL NOTICE, date, separate TO and FROM party blocks, subject, numbered facts, a cause-of-action section, numbered relief/demands, the supplied reply timeline and a sender/advocate signature block. A legal notice is correspondence, not a court pleading: do not add a court cause title, witnesses, official seal or invented advocate details.',
  'Use only the supplied notice date and timeline. If either is missing or any required party, address, fact, cause of action or demand is missing, show [To be completed] and do not invent a substitute.',
  'For a rent agreement, use an agreement structure with the parties, property, term, rent, deposit and only the terms supplied by the user. Do not assume an 11-month term or that one tenancy/licence label or stamp-duty rule applies throughout India.',
  'For an affidavit, use an affidavit heading, deponent details, numbered statements, verification, place/date and signature/attestation spaces. Name a court, notary or other attesting authority only when supplied; leave missing execution details as placeholders.',
  'Keep each document type distinct. Do not add legal provisions unless supplied in the input or clearly necessary and verified; otherwise leave them out for advocate review.',
].join(' ');

function extractText(response: ChatResponse): string {
  const content = response.message?.content;
  if (typeof content === 'string') return content.trim();
  if (!Array.isArray(content)) return '';

  return content
    .map((part) => {
      if (typeof part === 'string') return part;
      if (typeof part === 'object' && part !== null && 'text' in part && typeof part.text === 'string') {
        return part.text;
      }
      return '';
    })
    .join('')
    .trim();
}

/**
 * Robustly maps form data to template placeholders with safe defaults.
 */
function mapLegalNoticeData(formData: any): Record<string, string> {
  const safe = (val: any) => val && String(val).trim() !== '' ? String(val) : '[________]';
  const noticeDate = safe(formData.noticeDate);
  const parsedDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(noticeDate);
  const noticeType = formData.noticeType || 'General Legal Notice';
  
  let dynamicHeader = 'LEGAL NOTICE';
  if (noticeType.toLowerCase().includes('cheque bounce')) {
    dynamicHeader = 'NOTICE UNDER SECTION 138 OF THE NEGOTIABLE INSTRUMENTS ACT, 1881';
  } else if (noticeType.toLowerCase().includes('money recovery')) {
    dynamicHeader = 'LEGAL NOTICE FOR RECOVERY OF MONEY';
  } else if (noticeType.toLowerCase().includes('tenant eviction')) {
    dynamicHeader = 'LEGAL NOTICE FOR EVICTION AND ARREARS OF RENT';
  }

  return {
    noticeDate: parsedDate ? `${parsedDate[3]}/${parsedDate[2]}/${parsedDate[1]}` : noticeDate,
    place: safe(formData.place || '[Place]'),
    recipientName: safe(formData.recipientName),
    recipientAddress: safe(formData.recipientAddress),
    subject: safe(formData.subject),
    clientName: safe(formData.senderName),
    dynamicHeader,
    detailedFacts: safe(formData.description),
    causeOfAction: safe(formData.causeOfAction || formData.cause_of_action),
    legalDemands: safe(formData.demands),
    lawyerName: '[Advocate Name]', 
    witness1: safe(formData.witness1 || '[Witness 1 Name]'),
    witness2: safe(formData.witness2 || '[Witness 2 Name]')
  };
}

/**
 * Generates an initial Indian legal-document draft for advocate review.
 */
export async function generatePuterLegalDraft(documentType: SupportedDraftType, formData: Record<string, unknown>) {
  const mappedData = documentType === 'legal_notice' ? mapLegalNoticeData(formData) : formData;
  
  const prompt = [
    DRAFTING_PROMPT,
    `Document type: ${documentType}`,
    `Mapped Data: ${JSON.stringify(mappedData)}`,
    `Raw Form JSON: ${JSON.stringify(formData)}`,
  ].join('\n\n');

  const result = await puter.ai.chat(prompt, {
    model: 'gpt-4o',
  });

  const html = extractText(result);
  if (!html || !/<html[\s>]|<body[\s>]|<div[\s>]|<p[\s>]/i.test(html)) {
    throw new Error('Puter draft response was not valid HTML');
  }

  // Clean up potential markdown artifacts from AI response
  const cleanedHtml = html
    .replace(/^```html\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  return cleanedHtml;
}
