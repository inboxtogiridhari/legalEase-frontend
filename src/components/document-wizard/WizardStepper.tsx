import { useTranslation } from 'react-i18next';

interface WizardStepperProps {
  currentStep: number;
  totalSteps: number;
  stepLabels?: string[];
}

export function WizardStepper({ currentStep, totalSteps, stepLabels = [] }: WizardStepperProps) {
  const { t } = useTranslation();
  const step = Math.min(Math.max(currentStep, 1), totalSteps);
  const progress = totalSteps > 0 ? Math.round((step / totalSteps) * 100) : 0;
  const currentLabel = stepLabels[step - 1];

  return (
    <nav className="border-b border-slate-100 bg-slate-50/60 px-6 py-5 sm:px-8" aria-label={t('forms.progressLabel')}>
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <p className="text-sm font-semibold text-slate-800" aria-live="polite">
          {t('forms.step', { current: step, total: totalSteps })}
          {currentLabel ? <span className="ml-2 font-normal text-slate-600">· {currentLabel}</span> : null}
        </p>
        <span className="shrink-0 text-xs font-medium text-slate-500">{progress}%</span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        aria-label={t('forms.step', { current: step, total: totalSteps })}
      >
        <div
          className="h-full rounded-full bg-[#1a237e] transition-all duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>
      <ol className="sr-only">
        {Array.from({ length: totalSteps }, (_, index) => (
          <li key={index + 1} aria-current={index + 1 === step ? 'step' : undefined}>
            {stepLabels[index] || t('forms.step', { current: index + 1, total: totalSteps })}
          </li>
        ))}
      </ol>
    </nav>
  );
}
