import { Cloud, CloudFog, CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface AutoSaveIndicatorProps {
  status: 'idle' | 'saved' | 'saving' | 'error';
  lastSavedAt?: string;
}

export function AutoSaveIndicator({ status, lastSavedAt }: AutoSaveIndicatorProps) {
  const { t, i18n } = useTranslation();
  const savedTime = lastSavedAt
    ? new Intl.DateTimeFormat(i18n.resolvedLanguage === 'hi' ? 'hi-IN' : 'en-IN', { hour: '2-digit', minute: '2-digit' }).format(new Date(lastSavedAt))
    : '';

  return (
    <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
      {status === 'idle' && (
        <>
          <Cloud className="w-4 h-4 text-slate-400" />
          <span>{t('forms.autosaveIdle')}</span>
        </>
      )}
      {status === 'saving' && (
        <>
          <CloudFog className="w-4 h-4 animate-pulse text-amber-500" />
          <span>{t('forms.autosaving')}</span>
        </>
      )}
      {status === 'saved' && (
        <>
          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          <span>{lastSavedAt ? t('forms.autosaveSaved', { time: savedTime }) : t('forms.autosaved')}</span>
        </>
      )}
      {status === 'error' && (
        <>
          <Cloud className="w-4 h-4 text-rose-500" />
          <span className="text-rose-500">{t('forms.autosaveError')}</span>
        </>
      )}
    </div>
  );
}
