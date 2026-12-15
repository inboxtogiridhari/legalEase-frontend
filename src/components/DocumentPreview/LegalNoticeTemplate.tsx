import { useMemo } from 'react';
import { Document } from '../../types';
import { StructuredLegalNoticeDocument } from '../../types/structuredDocument';
import LegalNoticeRenderer from './LegalNoticeRenderer';

interface LegalNoticeTemplateProps {
  document: Document;
  structured?: StructuredLegalNoticeDocument;
}

export default function LegalNoticeTemplate({ document, structured }: LegalNoticeTemplateProps) {
  const resolvedStructured = useMemo(() => {
    if (structured) return structured;
    const raw = document.structured_draft as Partial<StructuredLegalNoticeDocument> | undefined;
    return raw?.client && raw?.recipient
      ? raw as StructuredLegalNoticeDocument
      : undefined;
  }, [document, structured]);

  return <LegalNoticeRenderer document={document} structured={resolvedStructured} />;
}
