import { BadgeCheck, FileCheck2, Languages, Scale, Stamp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getVerificationStatusMeta } from '../utils/barCouncilVerification';

interface TrustSignalsProps {
  verificationStatus?: string | null;
  compact?: boolean;
}

export default function TrustSignals({ verificationStatus, compact = false }: TrustSignalsProps) {
  const { t } = useTranslation();
  const status = (verificationStatus || 'OFFICIAL_VERIFICATION_PENDING').toUpperCase();
  const verificationMeta = getVerificationStatusMeta(status);
  const verificationLabel = t(`landing.verificationStatus.${status}`, { defaultValue: verificationMeta.label });

  const items = [
    {
      icon: FileCheck2,
      title: t('landing.trust.indianFormat'),
      detail: t('landing.trust.indianFormatDetail'),
    },
    {
      icon: Stamp,
      title: t('landing.trust.stampDuty'),
      detail: t('landing.trust.stampDutyDetail'),
    },
    {
      icon: BadgeCheck,
      title: t('landing.trust.barCouncilTitle'),
      detail: t('landing.trust.barCouncilDetail'),
      badge: verificationLabel,
      badgeTone: verificationMeta.tone,
    },
    {
      icon: Languages,
      title: t('landing.trust.language'),
      detail: t('landing.trust.languageDetail'),
    },
  ];

  return (
    <ul className={`grid gap-x-6 gap-y-4 ${compact ? 'grid-cols-1' : 'sm:grid-cols-2'}`}>
      {items.map(({ icon: Icon, title, detail, badge, badgeTone }) => (
        <li key={title} className="flex items-start gap-3">
          <span className="mt-0.5 text-[#1a237e]" aria-hidden="true">
            <Icon className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-slate-800">{title}</span>
            <span className="mt-1 block text-xs leading-relaxed text-slate-600">{detail}</span>
            {badge && (
              <span className={`mt-2 inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold ${badgeTone}`}>
                <Scale className="h-3 w-3" aria-hidden="true" />
                {badge}
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
