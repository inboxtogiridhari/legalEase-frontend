import { Document } from '../../types';
import { DocumentViewPage } from '../DocumentView/DocumentViewPage';

interface DocumentPreviewProps {
  document: Document;
  onClose: () => void;
}

export default function DocumentPreview({ document, onClose }: DocumentPreviewProps) {
  return <DocumentViewPage document={document} onClose={onClose} />;
}
