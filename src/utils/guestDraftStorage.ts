export type GuestDraftDocumentType = 'legal_notice' | 'rent_agreement' | 'affidavit';

export interface GuestDraftSnapshot {
  document_type: GuestDraftDocumentType;
  notice_subtype?: string;
  state_law?: string;
  form_data: Record<string, string>;
  memory_snapshot?: Record<string, unknown>;
  updated_at?: string;
}

export const GUEST_DRAFT_STORAGE_PREFIX = 'legalease_guest_draft_';
export const GUEST_DRAFT_TYPES: GuestDraftDocumentType[] = ['legal_notice', 'rent_agreement', 'affidavit'];

export function guestDraftStorageKey(documentType: GuestDraftDocumentType) {
  return `${GUEST_DRAFT_STORAGE_PREFIX}${documentType}`;
}

export function readGuestDraftSnapshot(documentType: GuestDraftDocumentType): GuestDraftSnapshot | null {
  try {
    const raw = window.localStorage.getItem(guestDraftStorageKey(documentType));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GuestDraftSnapshot>;
    if (parsed.document_type !== documentType || !parsed.form_data || typeof parsed.form_data !== 'object') {
      console.error(`Guest draft for ${documentType} has an invalid shape.`);
      return null;
    }
    return parsed as GuestDraftSnapshot;
  } catch (error) {
    console.error(`Failed to read guest draft for ${documentType}:`, error);
    return null;
  }
}

export function writeGuestDraftSnapshot(snapshot: GuestDraftSnapshot) {
  window.localStorage.setItem(guestDraftStorageKey(snapshot.document_type), JSON.stringify(snapshot));
}

export function clearGuestDraftSnapshot(documentType: GuestDraftDocumentType) {
  try {
    window.localStorage.removeItem(guestDraftStorageKey(documentType));
  } catch (error) {
    console.warn(`Could not clear synced guest draft for ${documentType}:`, error);
  }
}
