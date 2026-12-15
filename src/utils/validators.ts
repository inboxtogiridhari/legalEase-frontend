/**
 * Centralized Form & Profile Validation Rules
 */

export function validateEmail(email: string): boolean {
  if (!email || typeof email !== 'string') return false;
  const trimmed = email.trim();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(trimmed);
}

export function validatePhone(phone: string): boolean {
  if (!phone || typeof phone !== 'string') return false;
  const sanitized = phone.replace(/[\s-]/g, '');
  const phoneRegex = /^\+?[0-9]{10,15}$/;
  return phoneRegex.test(sanitized);
}

export function validateIndianMobile(phone: string): boolean {
  if (!phone || typeof phone !== 'string') return false;
  const sanitized = phone.replace(/[\s-]/g, '');
  return /^[6-9]\d{9}$/.test(sanitized);
}

export function validateAmount(amount: string | number): boolean {
  if (amount === undefined || amount === null || amount === '') return false;
  const num = Number(amount);
  return !isNaN(num) && num > 0;
}

export function validatePositiveAmount(amount: string | number): boolean {
  if (amount === undefined || amount === null || amount === '') return false;
  const num = Number(amount);
  return !isNaN(num) && num >= 0;
}

export function validateDate(dateStr: string): boolean {
  if (!dateStr || typeof dateStr !== 'string') return false;
  const parsed = Date.parse(dateStr);
  return !isNaN(parsed);
}

export function validatePinCode(pin: string): boolean {
  if (!pin || typeof pin !== 'string') return false;
  const sanitized = pin.replace(/\s/g, '');
  return /^[1-9][0-9]{5}$/.test(sanitized);
}

export function validateChequeNumber(chequeNo: string): boolean {
  if (!chequeNo || typeof chequeNo !== 'string') return false;
  const sanitized = chequeNo.replace(/\s/g, '');
  return /^[A-Za-z0-9]{6,18}$/.test(sanitized);
}

export function validateName(name: string): boolean {
  if (!name || typeof name !== 'string') return false;
  const trimmed = name.trim();
  if (trimmed.length < 2) return false;
  if (trimmed.length > 100) return false;
  return /^[A-Za-z\s.\-']+$/.test(trimmed);
}

export function validateRequired(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'number') return !isNaN(value);
  if (Array.isArray(value)) return value.length > 0;
  return Boolean(value);
}

export interface ValidationError {
  field: string;
  message: string;
}

const PLACEHOLDER_VALUES = new Set([
  'client',
  'noticee',
  'our client',
  'advocate',
  'address as available on record',
  'address to be inserted',
  'address pending',
  'to be completed',
  'to be inserted',
  'to be specified',
  'unknown',
  'n/a',
  'na',
  'demand-cum-legal notice',
  'legal notice',
]);

export function isPlaceholderText(value: unknown): boolean {
  const text = String(value ?? '').trim().toLowerCase();
  return !text
    || /\[[^\]]+\]/.test(text)
    || /^_{3,}$/.test(text)
    || PLACEHOLDER_VALUES.has(text)
    || /\[[^\]]+\]/.test(text)
    || /^(?:to be completed|to be inserted|to be specified|insert here)\b/.test(text);
}

function isValidIsoDate(value: unknown): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

export function validateField(key: string, label: string, value: unknown, rules?: { required?: boolean; type?: string }): string | null {
  const strVal = String(value || '').trim();
  if (rules?.required && !validateRequired(value)) {
    return `${label} is required.`;
  }
  if (!strVal) return null;

  const lowerKey = key.toLowerCase();

  if (rules?.type === 'email' || lowerKey.includes('email')) {
    if (!validateEmail(strVal)) return `${label} must be a valid email address.`;
  }
  if (rules?.type === 'tel' || lowerKey.includes('phone') || lowerKey.includes('mobile')) {
    if (!validatePhone(strVal)) return `${label} must be a valid phone number (10-15 digits).`;
  }
  if (lowerKey.includes('mobile') && !validateIndianMobile(strVal)) {
    return `${label} must be a valid Indian mobile number (10 digits starting with 6-9).`;
  }
  if (rules?.type === 'number' || lowerKey.includes('amount') || lowerKey.includes('price') || lowerKey.includes('rent')) {
    if (!validateAmount(strVal)) return `${label} must be a valid positive number.`;
  }
  if (lowerKey.includes('chequenumber')) {
    if (!validateChequeNumber(strVal)) return `${label} must be 6-18 alphanumeric characters.`;
  }
  if (lowerKey.includes('pincode') || lowerKey.includes('pin_code')) {
    if (!validatePinCode(strVal)) return `${label} must be a valid 6-digit PIN code.`;
  }
  if (lowerKey.includes('name') && !lowerKey.includes('recipientname') && !lowerKey.includes('sendername')) {
    if (!validateName(strVal)) return `${label} contains invalid characters.`;
  }
  if (rules?.type === 'date' || lowerKey.includes('date')) {
    if (!validateDate(strVal)) return `${label} must be a valid date.`;
  }

  return null;
}

export function validateLegalNoticeFields(formData: Record<string, unknown>, noticeType: string): ValidationError[] {
  const errors: ValidationError[] = [];
  const fields: Array<{ key: string; label: string; aliases?: string[]; address?: boolean; date?: boolean }> = [
    { key: 'senderName', label: 'Sender name', aliases: ['landlordName', 'clientName'] },
    { key: 'senderAddress', label: 'Sender address', aliases: ['landlordAddress', 'clientAddress'], address: true },
    { key: 'recipientName', label: 'Recipient name', aliases: ['tenantName', 'licenseeName', 'oppositePartyName', 'noticeeName', 'employerName'] },
    { key: 'recipientAddress', label: 'Recipient address', aliases: ['tenantAddress', 'licenseeAddress', 'oppositePartyAddress', 'noticeeAddress', 'employerAddress'], address: true },
    { key: 'subject', label: 'Notice subject', aliases: ['reason'] },
    { key: 'noticeDate', label: 'Notice date', date: true },
    { key: 'description', label: 'Core facts', aliases: ['facts', 'underlyingLiability', 'evictionGround', 'breachDescription'] },
    { key: 'causeOfAction', label: 'Cause of action', aliases: ['cause_of_action'] },
    { key: 'demands', label: 'Relief sought', aliases: ['requestedAction', 'reliefSought'] },
    { key: 'timeline', label: 'Reply timeline', aliases: ['compliancePeriod'] },
  ];

  if (noticeType === 'cheque_bounce') {
    fields.push(
      { key: 'chequeNumber', label: 'Cheque number' },
      { key: 'chequeDate', label: 'Cheque date', date: true },
      { key: 'chequeAmount', label: 'Cheque amount' },
      { key: 'bankName', label: 'Bank name' },
      { key: 'branch', label: 'Bank branch' },
      { key: 'presentationDate', label: 'Presentation date', date: true },
      { key: 'dishonourDate', label: 'Dishonour date', date: true },
      { key: 'dishonourReason', label: 'Dishonour reason' },
      { key: 'returnMemoDate', label: 'Return memo date', date: true },
      { key: 'bankInformationReceivedDate', label: 'Date bank informed the client', date: true },
    );
  }
  if (noticeType === 'tenant_eviction') {
    fields.push(
      { key: 'propertyAddress', label: 'Property address', address: true },
      { key: 'tenancyAgreementDate', label: 'Tenancy agreement date', date: true },
      { key: 'rentAmount', label: 'Rent amount' },
      { key: 'arrears', label: 'Arrears amount' },
      { key: 'evictionGround', label: 'Eviction ground' },
      { key: 'requiredPossessionDate', label: 'Required possession date', date: true },
    );
  }
  if (noticeType === 'money_recovery') {
    fields.push(
      { key: 'transactionDate', label: 'Transaction date', date: true },
      { key: 'transactionType', label: 'Transaction type' },
      { key: 'principalAmount', label: 'Principal amount' },
      { key: 'totalOutstanding', label: 'Total outstanding' },
      { key: 'dueDate', label: 'Due date', date: true },
    );
  }
  if (noticeType === 'divorce_family') {
    fields.push(
      { key: 'spouseName', label: 'Spouse name' },
      { key: 'marriageDate', label: 'Marriage date', date: true },
      { key: 'marriagePlace', label: 'Marriage place' },
      { key: 'matrimonialResidence', label: 'Matrimonial residence', address: true },
    );
  }
  if (noticeType === 'employment_dispute') {
    fields.push(
      { key: 'employeeName', label: 'Employee name' },
      { key: 'employerName', label: 'Employer name' },
      { key: 'designation', label: 'Designation' },
      { key: 'disputeType', label: 'Dispute type' },
      { key: 'employmentStartDate', label: 'Employment start date', date: true },
    );
  }

  for (const rule of fields) {
    const keys = [rule.key, ...(rule.aliases || [])];
    const values = keys.map((key) => formData[key]);
    const value = values.find((candidate) => !isPlaceholderText(candidate))
      ?? values.find((candidate) => candidate !== undefined && candidate !== null);
    if (isPlaceholderText(value)) {
      errors.push({ field: rule.key, message: `${rule.label} is required and cannot be placeholder text.` });
    } else if (rule.address && String(value).trim().length < 8) {
      errors.push({ field: rule.key, message: `${rule.label} must include a complete address.` });
    } else if (rule.date && !isValidIsoDate(value)) {
      errors.push({ field: rule.key, message: `${rule.label} must be a valid date.` });
    }
  }

  return errors;
}

export function validateChequeBounceTimeline(formData: Record<string, unknown>): string | null {
  if (!/\b15\s*days?\b/i.test(String(formData.timeline || ''))) {
    return 'Cheque-bounce notices must state the statutory 15-day reply period.';
  }
  const parseDate = (value: unknown) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return date;
  };
  const chequeDate = parseDate(formData.chequeDate);
  const presentationDate = parseDate(formData.presentationDate);
  const dishonourDate = parseDate(formData.dishonourDate);
  const returnMemoDate = parseDate(formData.returnMemoDate);
  const bankInformationReceivedDate = parseDate(formData.bankInformationReceivedDate);
  const noticeDate = parseDate(formData.noticeDate);

  if (!chequeDate || !presentationDate || !dishonourDate || !returnMemoDate || !bankInformationReceivedDate || !noticeDate) {
    return null;
  }
  if (chequeDate > presentationDate) {
    return 'Cheque date must be on or before the presentation date.';
  }
  if (presentationDate > dishonourDate) {
    return 'Presentation date must be on or before the dishonour date.';
  }
  if (dishonourDate > returnMemoDate) {
    return 'Return memo date must be on or after the dishonour date.';
  }
  if (bankInformationReceivedDate < dishonourDate) {
    return 'Date bank informed the client must be on or after the dishonour date.';
  }
  if (noticeDate < bankInformationReceivedDate) {
    return 'Notice date must be on or after the date the bank informed the client.';
  }
  if ((noticeDate.getTime() - bankInformationReceivedDate.getTime()) / 86400000 > 30) {
    return 'Notice date is more than 30 days after the bank information date; the advocate must review statutory compliance.';
  }

  return null;
}
