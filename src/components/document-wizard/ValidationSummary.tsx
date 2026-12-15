import { AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface ValidationSummaryProps {
  missingFields: string[];
  fieldLabels?: Record<string, string>;
}

export function ValidationSummary({ missingFields, fieldLabels = {} }: ValidationSummaryProps) {
  const { t } = useTranslation();
  if (!missingFields || missingFields.length === 0) return null;

  return (
    <div className="mb-6 rounded-lg border border-rose-200 bg-rose-50 p-4" role="alert" aria-live="assertive">
      <div className="flex">
        <div className="flex-shrink-0">
          <AlertCircle className="h-5 w-5 text-rose-500" aria-hidden="true" />
        </div>
        <div className="ml-3">
          <h3 className="text-sm font-medium text-rose-800">
            {t('forms.validationSummaryTitle')}
          </h3>
          <div className="mt-2 text-sm text-rose-700">
            <ul role="list" className="list-disc space-y-1 pl-5">
              {missingFields.map((field) => (
                <li key={field}>{fieldLabels[field] || field.replace(/([A-Z])/g, ' $1').trim()}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
