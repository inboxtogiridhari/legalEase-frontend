import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  BellRing,
  FileCheck2,
  FileSearch,
  LockKeyhole,
  Scale,
  Search,
  Stamp,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { apiPublicLawyers } from '../../lib/api';
import { getVerificationStatusMeta } from '../../utils/barCouncilVerification';
import TrustSignals from '../TrustSignals';
import LegalPaperPreview from '../DocumentPreview/LegalPaperPreview';

type DocumentType = 'legal_notice' | 'rent_agreement' | 'affidavit';
type CatalogTab = 'notices' | 'agreements' | 'affidavits';

interface LandingPageProps {
  onGetStarted: () => void;
  onSignIn: () => void;
  onCreateDocument: (documentType: DocumentType, subtype?: string) => void;
  onOpenAdmin?: () => void;
}

const catalogItems: Array<{
  id: string;
  tab: CatalogTab;
  type: DocumentType;
  subtype?: string;
  title: { en: string; hi: string };
  duration: string;
  inclusions: { en: string[]; hi: string[] };
}> = [
  {
    id: 'section-138',
    tab: 'notices',
    type: 'legal_notice',
    subtype: 'cheque_bounce',
    title: { en: 'Cheque Bounce · Section 138', hi: 'चेक बाउंस · धारा 138' },
    duration: '10–15 min',
    inclusions: { en: ['Section 138 fact checklist', 'Court-ready formatting', 'Advocate review option'], hi: ['धारा 138 तथ्य चेकलिस्ट', 'कोर्ट-रेडी प्रारूप', 'अधिवक्ता समीक्षा का विकल्प'] },
  },
  {
    id: 'money-recovery',
    tab: 'notices',
    type: 'legal_notice',
    subtype: 'money_recovery',
    title: { en: 'Money Recovery', hi: 'धन वसूली' },
    duration: '8–12 min',
    inclusions: { en: ['Payment and due-date details', 'Demand and response timeline', 'Advocate review option'], hi: ['भुगतान और देय तिथि विवरण', 'मांग और जवाब की समय-सीमा', 'अधिवक्ता समीक्षा का विकल्प'] },
  },
  {
    id: 'tenant-dispute',
    tab: 'notices',
    type: 'legal_notice',
    subtype: 'tenant_eviction',
    title: { en: 'Landlord / Tenant Dispute', hi: 'मकान-मालिक / किरायेदार विवाद' },
    duration: '10–15 min',
    inclusions: { en: ['Tenancy and property facts', 'Rent / arrears summary', 'Advocate review option'], hi: ['किरायेदारी और संपत्ति विवरण', 'किराया / बकाया सारांश', 'अधिवक्ता समीक्षा का विकल्प'] },
  },
  {
    id: 'consumer-complaint',
    tab: 'notices',
    type: 'legal_notice',
    title: { en: 'Consumer Complaint', hi: 'उपभोक्ता शिकायत' },
    duration: '8–12 min',
    inclusions: { en: ['Purchase and service details', 'Issue and requested remedy', 'Court-ready formatting'], hi: ['खरीद और सेवा विवरण', 'समस्या और अपेक्षित समाधान', 'कोर्ट-रेडी प्रारूप'] },
  },
  {
    id: 'residential-rent',
    tab: 'agreements',
    type: 'rent_agreement',
    title: { en: 'Residential Rent Agreement', hi: 'आवासीय किराया समझौता' },
    duration: '8–12 min',
    inclusions: { en: ['Rent and lease terms', 'State-wise stamp duty estimate', 'Advocate review option'], hi: ['किराया और पट्टा शर्तें', 'राज्य-वार स्टाम्प शुल्क अनुमान', 'अधिवक्ता समीक्षा का विकल्प'] },
  },
  {
    id: 'commercial-lease',
    tab: 'agreements',
    type: 'rent_agreement',
    title: { en: 'Commercial Lease', hi: 'वाणिज्यिक पट्टा' },
    duration: '10–15 min',
    inclusions: { en: ['Premises and lease details', 'State-wise stamp duty estimate', 'Court-ready formatting'], hi: ['परिसर और पट्टा विवरण', 'राज्य-वार स्टाम्प शुल्क अनुमान', 'कोर्ट-रेडी प्रारूप'] },
  },
  {
    id: 'service-nda',
    tab: 'agreements',
    type: 'rent_agreement',
    title: { en: 'Service Agreement / NDA', hi: 'सेवा समझौता / NDA' },
    duration: '10–15 min',
    inclusions: { en: ['Parties and key terms', 'Review the live draft before saving', 'Advocate review option'], hi: ['पक्ष और मुख्य शर्तें', 'सेव करने से पहले लाइव ड्राफ्ट देखें', 'अधिवक्ता समीक्षा का विकल्प'] },
  },
  {
    id: 'name-change',
    tab: 'affidavits',
    type: 'affidavit',
    title: { en: 'Name Change Affidavit', hi: 'नाम परिवर्तन शपथपत्र' },
    duration: '5–8 min',
    inclusions: { en: ['Deponent and identity details', 'Statement and verification', 'Court-ready formatting'], hi: ['शपथकर्ता और पहचान विवरण', 'बयान और सत्यापन', 'कोर्ट-रेडी प्रारूप'] },
  },
  {
    id: 'address-proof',
    tab: 'affidavits',
    type: 'affidavit',
    title: { en: 'Address Proof Affidavit', hi: 'पता प्रमाण शपथपत्र' },
    duration: '5–8 min',
    inclusions: { en: ['Current and previous address', 'Purpose-specific declaration', 'Advocate review option'], hi: ['वर्तमान और पिछला पता', 'उद्देश्य-विशिष्ट घोषणा', 'अधिवक्ता समीक्षा का विकल्प'] },
  },
  {
    id: 'general-affidavit',
    tab: 'affidavits',
    type: 'affidavit',
    title: { en: 'General Affidavit', hi: 'सामान्य शपथपत्र' },
    duration: '5–8 min',
    inclusions: { en: ['Guided facts and statements', 'Verification section', 'Court-ready formatting'], hi: ['निर्देशित तथ्य और बयान', 'सत्यापन अनुभाग', 'कोर्ट-रेडी प्रारूप'] },
  },
];

const faqItems = {
  en: [
    ['Is this valid for court or as a formal notice?', 'The guided draft follows common Indian document structures, but legal requirements depend on your facts and jurisdiction. A preview is not a court filing or legal advice; request advocate review for case-specific guidance.'],
    ['Can a verified advocate review my draft?', 'Yes. You can request advocate review after creating an account. Advocate profiles are reviewed using enrolment details and supporting documents before they are listed as verified.'],
    ['Do I need to pay before seeing the preview?', 'No. Explore the catalog, answer questions, and inspect the live preview first. Payment is requested only when you continue to a paid service.'],
    ['Is stamp duty exact?', 'The calculator provides an estimate based on available state rules and the information entered. Final duty, registration, and local charges should be confirmed with the relevant authority or an advocate.'],
    ['Who can see the details I enter?', 'Your draft is saved locally while you explore. After sign-in, it is stored in your account and shared only as needed to provide the service, including with an assigned advocate when you request review.'],
  ],
  hi: [
    ['क्या यह अदालत या औपचारिक नोटिस के लिए मान्य है?', 'निर्देशित ड्राफ्ट सामान्य भारतीय दस्तावेज़ संरचनाओं का पालन करता है, पर कानूनी आवश्यकताएँ आपके तथ्यों और क्षेत्राधिकार पर निर्भर करती हैं। प्रीव्यू कानूनी सलाह या अदालत में दाखिला नहीं है; मामले-विशिष्ट मार्गदर्शन के लिए अधिवक्ता समीक्षा लें।'],
    ['क्या कोई सत्यापित अधिवक्ता मेरे ड्राफ्ट की समीक्षा कर सकता है?', 'हाँ। खाता बनाने के बाद आप अधिवक्ता समीक्षा का अनुरोध कर सकते हैं। सत्यापित के रूप में सूचीबद्ध करने से पहले नामांकन विवरण और सहायक दस्तावेज़ों की समीक्षा की जाती है।'],
    ['क्या प्रीव्यू देखने से पहले भुगतान करना होगा?', 'नहीं। पहले दस्तावेज़ देखें, सवालों के जवाब दें और लाइव प्रीव्यू देखें। भुगतान केवल तब माँगा जाएगा जब आप सशुल्क सेवा आगे बढ़ाएँगे।'],
    ['क्या स्टाम्प शुल्क की राशि अंतिम है?', 'कैलकुलेटर उपलब्ध राज्य नियमों और आपके विवरण के आधार पर अनुमान देता है। अंतिम शुल्क और पंजीकरण लागत संबंधित प्राधिकरण या अधिवक्ता से पुष्टि करें।'],
    ['मेरे द्वारा दी गई जानकारी कौन देख सकता है?', 'प्रीव्यू करते समय ड्राफ्ट आपके डिवाइस पर सेव रहता है। साइन इन के बाद यह आपके खाते में रहता है और सेवा के लिए आवश्यक लोगों, जैसे समीक्षा हेतु नियुक्त अधिवक्ता, के साथ ही साझा होता है।'],
  ],
};

const sampleNoticeHtml = `
  <div class="legal-notice-renderer">
    <p style="text-align:center;font-weight:bold">BY REGISTERED POST / SPEED POST / EMAIL</p>
    <h1 class="court-title">LEGAL NOTICE</h1>
    <div class="header-section"><span>To: Sample Recipient</span><span>Date: 15 December 2026</span></div>
    <p class="address-block"><strong>To,</strong><br/>Mr. Sample Recipient<br/>12 Example Road, Pune, Maharashtra</p>
    <p class="subject-line">Subject: Demand for payment of an outstanding amount</p>
    <p class="preamble">Sir / Madam,</p>
    <div class="numbered-para"><span class="para-num">1.</span><span class="para-content">My client, Sample Client, states that an amount remains due under the transaction described in the records shared for this sample.</span></div>
    <div class="numbered-para"><span class="para-num">2.</span><span class="para-content">Despite prior communication, the stated amount has not been paid. The dates and particulars must be checked against the original documents before sending.</span></div>
    <div class="numbered-para"><span class="para-num">3.</span><span class="para-content">You are called upon to respond and resolve the matter within the applicable period stated in the final, advocate-reviewed notice.</span></div>
    <p class="stamp-duty-block" style="border:1px solid #64748b;padding:12px"><strong>STAMP / DUTY NOTE</strong><br/>Any stamp duty or court fee shown is indicative only and depends on the state, document type, and applicable rules.</p>
    <div class="footer-section"><p>Yours faithfully,</p><div class="signature-block"><div class="sig-line">Sample Client / Advocate sign-off</div><div class="sig-line">Place and date</div></div></div>
    <p style="font-size:9pt;color:#475569">Illustrative sample only. Not a notice ready to send.</p>
  </div>
`;

const sampleAgreementHtml = `
  <div class="legal-notice-renderer">
    <p style="text-align:center;font-weight:bold">INDIA · SAMPLE FORMAT</p>
    <h1 class="court-title">RESIDENTIAL RENT AGREEMENT</h1>
    <p>This sample agreement is made on <strong>[Date]</strong> at <strong>[City, State]</strong> between:</p>
    <div class="numbered-para"><span class="para-num">1.</span><span class="para-content"><strong>Landlord:</strong> Sample Landlord, residing at [Address], referred to as the “Landlord”.</span></div>
    <div class="numbered-para"><span class="para-num">2.</span><span class="para-content"><strong>Tenant:</strong> Sample Tenant, residing at [Address], referred to as the “Tenant”.</span></div>
    <div class="numbered-para"><span class="para-num">3.</span><span class="para-content"><strong>Premises and term:</strong> The premises at [Property Address] are let for [Term], commencing on [Start Date].</span></div>
    <div class="numbered-para"><span class="para-num">4.</span><span class="para-content"><strong>Rent and deposit:</strong> Monthly rent, deposit, payment date, maintenance, and utilities should be completed by the parties.</span></div>
    <div class="numbered-para"><span class="para-num">5.</span><span class="para-content"><strong>Termination and notices:</strong> The parties should confirm the applicable notice period and local requirements before signing.</span></div>
    <p class="stamp-duty-block" style="border:1px solid #64748b;padding:12px"><strong>INDICATIVE STAMP DUTY</strong><br/>State-wise estimate shown in the guided wizard. Confirm the final amount and registration requirements locally.</p>
    <div class="footer-section"><div class="signature-block"><div class="sig-line">Landlord</div><div class="sig-line">Tenant</div></div><div class="signature-block"><div class="sig-line">Witness 1</div><div class="sig-line">Witness 2</div></div></div>
    <p style="font-size:9pt;color:#475569">Illustrative sample only. Obtain case-specific review before signing.</p>
  </div>
`;

export default function LandingPage({ onGetStarted, onSignIn, onCreateDocument, onOpenAdmin }: LandingPageProps) {
  const { t, i18n } = useTranslation();
  const [verificationStatus, setVerificationStatus] = useState('OFFICIAL_VERIFICATION_PENDING');
  const [activeTab, setActiveTab] = useState<CatalogTab>('notices');
  const [search, setSearch] = useState('');
  const [sampleTab, setSampleTab] = useState<'notice' | 'agreement'>('notice');

  useEffect(() => {
    let active = true;
    apiPublicLawyers()
      .then(({ lawyers }) => {
        if (active && lawyers.length > 0) setVerificationStatus('VERIFIED');
      })
      .catch((error) => console.error('Failed to load advocate verification status:', error));
    return () => {
      active = false;
    };
  }, []);

  const changeLanguage = (language: 'en' | 'hi') => {
    i18n.changeLanguage(language).catch((error) => console.error('Failed to change language:', error));
    try {
      window.localStorage.setItem('legalease_lang', language);
    } catch (error) {
      console.warn('Could not save language preference:', error);
    }
  };

  const language = i18n.resolvedLanguage || i18n.language;
  const isHindi = language === 'hi';
  const copy = isHindi ? {
    navExplore: 'दस्तावेज़ देखें',
    navSample: 'नमूना प्रारूप',
    navAdvocates: 'सत्यापित अधिवक्ता',
    navHow: 'कैसे काम करता है',
    start: 'मुफ़्त में ड्राफ्ट शुरू करें',
    browse: 'दस्तावेज़ देखें',
    guestNote: 'साइन इन से पहले सवालों के जवाब दें और लाइव प्रीव्यू देखें।',
    catalogTitle: 'अपनी ज़रूरत का दस्तावेज़ चुनें',
    catalogText: 'श्रेणी चुनें या दस्तावेज़ खोजें। शुरू करने के लिए लॉगिन की ज़रूरत नहीं।',
    searchPlaceholder: 'दस्तावेज़ खोजें…',
    time: 'अनुमानित समय',
    includes: 'इसमें शामिल',
    viewSample: 'नमूना देखें',
    createPreview: 'मुफ़्त में बनाएँ और प्रीव्यू करें',
    sampleTitle: 'न्यायालय प्रारूप का नमूना देखें',
    sampleText: 'A4 आकार का नमूना देखें—यह केवल उदाहरण है, कानूनी सलाह या दाखिले के लिए तैयार दस्तावेज़ नहीं।',
    notice: 'नमूना कानूनी नोटिस',
    agreement: 'नमूना किराया समझौता',
    facilities: 'एक ही जगह पर उपयोगी सुविधाएँ',
    advocatesTitle: 'सत्यापित अधिवक्ता, स्पष्ट प्रक्रिया',
    howTitle: 'तीन आसान चरण',
    faqTitle: 'अक्सर पूछे जाने वाले सवाल',
    noResults: 'इस श्रेणी में कोई मेल खाता दस्तावेज़ नहीं मिला।',
    reviewOnly: 'नमूना प्रारूप · अंतिम उपयोग से पहले समीक्षा करें',
    privacyTitle: 'आपके विवरण निजी रहते हैं',
    privacyText: 'ड्राफ्ट देखते समय आपके डिवाइस पर सेव रहता है। अधिवक्ता समीक्षा का अनुरोध करने पर आवश्यक विवरण नियुक्त अधिवक्ता के साथ साझा होते हैं।',
    verifiedDetail: 'अधिवक्ता के नामांकन विवरण और सहायक प्रमाण की समीक्षा की जाती है। सत्यापन की स्थिति प्रोफ़ाइल पर दिखाई जाती है।',
    platformNote: 'नोट: प्रारूप और शुल्क क्षेत्र, तथ्य, स्थानीय नियम तथा लागू कानून के अनुसार बदल सकते हैं।',
  } : {
    navExplore: 'Explore Documents',
    navSample: 'Sample Court Format',
    navAdvocates: 'Verified Advocates',
    navHow: 'How It Works',
    start: 'Start Drafting Free',
    browse: 'Explore documents',
    guestNote: 'Answer guided questions and inspect your live preview before signing in.',
    catalogTitle: 'Choose a document for your need',
    catalogText: 'Pick a category or search the catalog. No login is needed to start.',
    searchPlaceholder: 'Search documents…',
    time: 'Estimated time',
    includes: 'Key inclusions',
    viewSample: 'View Sample',
    createPreview: 'Create & Preview Free',
    sampleTitle: 'See a sample court format',
    sampleText: 'Preview an A4-style example. It is illustrative, not legal advice or a filing-ready document.',
    notice: 'Sample Legal Notice',
    agreement: 'Sample Rent Agreement',
    facilities: 'Useful facilities in one place',
    advocatesTitle: 'Verified advocates, transparent process',
    howTitle: 'Three simple steps',
    faqTitle: 'Frequently asked questions',
    noResults: 'No matching document in this category.',
    reviewOnly: 'Sample format · review before use',
    privacyTitle: 'Your details stay private',
    privacyText: 'Your draft stays on your device while you explore. If you request advocate review, only the information needed for that service is shared with the assigned advocate.',
    verifiedDetail: 'Advocate enrolment details and supporting proof are reviewed. Verification status is shown on the profile.',
    platformNote: 'Note: Formats and fees can vary with jurisdiction, facts, local rules, and applicable law.',
  };

  const visibleItems = useMemo(() => catalogItems.filter((item) => {
    if (item.tab !== activeTab) return false;
    const query = search.trim().toLowerCase();
    return !query || item.title.en.toLowerCase().includes(query) || item.title.hi.toLowerCase().includes(query);
  }), [activeTab, search]);
  const verificationMeta = getVerificationStatusMeta(verificationStatus);

  function showSample(tab: 'notice' | 'agreement') {
    setSampleTab(tab);
    document.getElementById('sample-court-format')?.scrollIntoView({ behavior: 'smooth' });
  }

  const facilityItems = [
    { icon: Sparkles, title: isHindi ? 'AI-सहायता वाला निर्देशित ड्राफ्ट' : 'AI-assisted guided drafting', body: isHindi ? 'साधारण सवालों के जवाब दें और तुरंत बदलता प्रीव्यू देखें।' : 'Answer plain-language questions and see the preview update as you go.' },
    { icon: Stamp, title: isHindi ? 'राज्य-वार स्टाम्प शुल्क अनुमान' : 'State-wise stamp duty estimate', body: isHindi ? 'किराया और अवधि के आधार पर संकेतात्मक अनुमान देखें।' : 'See an indicative estimate based on state, rent, and lease term.' },
    { icon: BadgeCheck, title: isHindi ? 'बार काउंसिल विवरण की समीक्षा' : 'Bar Council details reviewed', body: isHindi ? 'अधिवक्ता प्रोफ़ाइल प्रकाशित होने से पहले नामांकन विवरण और प्रमाण की जाँच होती है।' : 'Enrolment details and supporting documents are reviewed before an advocate is listed.' },
    { icon: FileCheck2, title: isHindi ? 'ई-साइन और डिस्पैच ट्रैकिंग' : 'E-sign and dispatch tracking', body: isHindi ? 'उपलब्ध सेवा के अनुसार हस्ताक्षर और डिलीवरी की प्रगति देखें।' : 'Track signing and delivery progress where those services are available.' },
    { icon: BellRing, title: isHindi ? 'SMS / WhatsApp अपडेट' : 'SMS / WhatsApp updates', body: isHindi ? 'समर्थित चैनलों पर दस्तावेज़ की स्थिति के अपडेट पाएँ।' : 'Receive document status updates through supported channels.' },
  ];

  const faqs = faqItems[isHindi ? 'hi' : 'en'];

  return (
    <div className="min-h-screen bg-[#fbfaf7] text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-3 sm:px-8">
          <a href="/" className="flex items-center gap-3" aria-label="LegalEase home">
            <span className="rounded-xl bg-[#1a237e] p-2.5 text-white"><Scale className="h-5 w-5" aria-hidden="true" /></span>
            <span>
              <span className="block text-lg font-bold tracking-tight">LegalEase</span>
              <span className="block text-xs text-slate-500">{t('landing.brandTagline')}</span>
            </span>
          </a>
          <nav className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2" aria-label="Main navigation">
            <a href="#explore-documents" className="hidden text-sm font-medium text-slate-600 hover:text-[#1a237e] lg:inline">{copy.navExplore}</a>
            <a href="#sample-court-format" className="hidden text-sm font-medium text-slate-600 hover:text-[#1a237e] lg:inline">{copy.navSample}</a>
            <a href="#verified-advocates" className="hidden text-sm font-medium text-slate-600 hover:text-[#1a237e] lg:inline">{copy.navAdvocates}</a>
            <a href="#how-it-works" className="hidden text-sm font-medium text-slate-600 hover:text-[#1a237e] lg:inline">{copy.navHow}</a>
            <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-1" aria-label={t('common.language')}>
              <button type="button" onClick={() => changeLanguage('en')} aria-pressed={!isHindi} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${!isHindi ? 'bg-white text-[#1a237e] shadow-sm' : 'text-slate-600'}`}>English</button>
              <button type="button" onClick={() => changeLanguage('hi')} aria-pressed={isHindi} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${isHindi ? 'bg-white text-[#1a237e] shadow-sm' : 'text-slate-600'}`}>हिंदी</button>
            </div>
            <button type="button" onClick={onSignIn} className="text-sm font-semibold text-slate-700 hover:text-[#1a237e]">{t('nav.signIn')}</button>
            <button type="button" onClick={onGetStarted} className="rounded-full bg-[#1a237e] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#141b61]">{copy.start}</button>
          </nav>
        </div>
      </header>

      <main>
        <section className="overflow-hidden border-b border-slate-200 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-indigo-100 via-[#fbfaf7] to-[#fbfaf7]">
          <div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
            <div>
              <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#d9d9e8] bg-white px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-[#1a237e]">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                {t('landing.eyebrow')}
              </p>
              <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight text-slate-950 sm:text-5xl">
                {t('landing.headline')}
              </h1>
              <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-600">{t('landing.subhead')}</p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button type="button" onClick={onGetStarted} className="inline-flex items-center gap-2 rounded-full bg-[#1a237e] px-6 py-3.5 text-sm font-semibold text-white shadow-sm hover:bg-[#141b61]">
                  {copy.start}<ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <a href="#explore-documents" className="text-sm font-semibold text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-[#1a237e]">{copy.browse}</a>
              </div>
              <p className="mt-4 text-sm text-slate-600">{copy.guestNote}</p>
              <div className="mt-8 border-t border-slate-200 pt-6">
                <p className="mb-4 text-xs font-semibold uppercase tracking-[0.15em] text-slate-500">{t('landing.trustTitle')}</p>
                <TrustSignals verificationStatus={verificationStatus} />
              </div>
            </div>
            <div className="rounded-[2rem] border border-indigo-100 bg-white/90 p-6 shadow-[0_30px_90px_rgba(26,35,126,0.12)] sm:p-8">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-700">LegalEase Explorer</p>
                  <h2 className="mt-2 text-2xl font-semibold text-slate-950">{copy.catalogTitle}</h2>
                </div>
                <FileSearch className="h-8 w-8 shrink-0 text-indigo-800" aria-hidden="true" />
              </div>
              <p className="mt-2 text-sm leading-6 text-slate-600">{copy.catalogText}</p>
              <a href="#explore-documents" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-indigo-800 hover:underline">{copy.browse}<ArrowRight className="h-4 w-4" /></a>
              <div className="mt-6 grid grid-cols-3 gap-2 text-center">
                {[
                  [isHindi ? '10+' : '10+', isHindi ? 'दस्तावेज़ प्रकार' : 'document paths'],
                  [isHindi ? '3' : '3', isHindi ? 'श्रेणियाँ' : 'categories'],
                  [isHindi ? '0' : '0', isHindi ? 'प्रीव्यू से पहले लॉगिन' : 'logins before preview'],
                ].map(([value, label]) => (
                  <div key={label} className="rounded-xl bg-slate-50 p-3">
                    <p className="text-xl font-bold text-indigo-900">{value}</p>
                    <p className="mt-1 text-[11px] leading-4 text-slate-600">{label}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="explore-documents" className="scroll-mt-24 mx-auto max-w-7xl px-5 py-16 sm:px-8">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-700">{copy.browse}</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{copy.catalogTitle}</h2>
              <p className="mt-3 max-w-2xl leading-7 text-slate-600">{copy.catalogText}</p>
            </div>
            <label className="relative block w-full md:max-w-xs">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={copy.searchPlaceholder} className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-4 text-sm outline-none focus:border-indigo-700 focus:ring-2 focus:ring-indigo-100" />
            </label>
          </div>
          <div className="mt-8 flex flex-wrap gap-2 border-b border-slate-200" role="tablist" aria-label={copy.browse}>
            {([
              ['notices', isHindi ? 'कानूनी नोटिस' : 'Legal Notices'],
              ['agreements', isHindi ? 'समझौते' : 'Agreements'],
              ['affidavits', isHindi ? 'शपथपत्र' : 'Affidavits'],
            ] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={activeTab === id} onClick={() => setActiveTab(id)} className={`border-b-2 px-4 py-3 text-sm font-semibold ${activeTab === id ? 'border-indigo-800 text-indigo-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
                {label}
              </button>
            ))}
          </div>
          {visibleItems.length ? (
            <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {visibleItems.map((item) => (
                <article key={item.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-lg font-semibold leading-6 text-slate-950">{item.title[isHindi ? 'hi' : 'en']}</h3>
                    <span className="shrink-0 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-800">{item.duration}</span>
                  </div>
                  <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">{copy.includes}</p>
                  <ul className="mt-2 flex-1 space-y-2 text-sm text-slate-700">
                    {item.inclusions[isHindi ? 'hi' : 'en'].map((inclusion) => (
                      <li key={inclusion} className="flex gap-2"><span className="text-emerald-700">✓</span><span>{inclusion}</span></li>
                    ))}
                  </ul>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <button type="button" onClick={() => showSample(item.type === 'rent_agreement' ? 'agreement' : 'notice')} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-indigo-700 hover:text-indigo-800">{copy.viewSample}</button>
                    <button type="button" onClick={() => onCreateDocument(item.type, item.subtype)} className="flex-1 rounded-lg bg-indigo-800 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-900">{copy.createPreview}</button>
                  </div>
                </article>
              ))}
            </div>
          ) : <p className="mt-8 rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-600">{copy.noResults}</p>}
        </section>

        <section id="sample-court-format" className="scroll-mt-24 border-y border-slate-200 bg-white">
          <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-700">{copy.navSample}</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{copy.sampleTitle}</h2>
              <p className="mt-3 leading-7 text-slate-600">{copy.sampleText}</p>
              <div className="mt-6 inline-flex rounded-full border border-slate-200 bg-slate-50 p-1" role="tablist" aria-label={copy.navSample}>
                <button type="button" role="tab" aria-selected={sampleTab === 'notice'} onClick={() => setSampleTab('notice')} className={`rounded-full px-4 py-2 text-sm font-semibold ${sampleTab === 'notice' ? 'bg-indigo-800 text-white' : 'text-slate-600'}`}>{copy.notice}</button>
                <button type="button" role="tab" aria-selected={sampleTab === 'agreement'} onClick={() => setSampleTab('agreement')} className={`rounded-full px-4 py-2 text-sm font-semibold ${sampleTab === 'agreement' ? 'bg-indigo-800 text-white' : 'text-slate-600'}`}>{copy.agreement}</button>
              </div>
            </div>
            <div className="mt-8">
              <div className="mb-4 flex items-center justify-center gap-2 text-xs font-semibold text-amber-800"><FileCheck2 className="h-4 w-4" />{copy.reviewOnly}</div>
              <LegalPaperPreview html={sampleTab === 'notice' ? sampleNoticeHtml : sampleAgreementHtml} title={sampleTab === 'notice' ? copy.notice : copy.agreement} />
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-700">{copy.facilities}</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{copy.facilities}</h2>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {facilityItems.map(({ icon: Icon, title, body }) => (
              <article key={title} className="rounded-2xl border border-slate-200 bg-white p-5">
                <Icon className="h-5 w-5 text-indigo-800" aria-hidden="true" />
                <h3 className="mt-4 font-semibold text-slate-900">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{body}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="verified-advocates" className="scroll-mt-24 border-y border-indigo-100 bg-indigo-50/60">
          <div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-700">{copy.navAdvocates}</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{copy.advocatesTitle}</h2>
              <div className="mt-5 flex items-center gap-3">
                <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${verificationMeta.tone}`}>
                  {t(`landing.verificationStatus.${verificationStatus}`, { defaultValue: verificationMeta.label })}
                </span>
                {verificationStatus === 'VERIFIED' && <span className="text-sm text-slate-600">{isHindi ? 'सार्वजनिक अधिवक्ता सूची उपलब्ध है' : 'Public advocate listings are available'}</span>}
              </div>
              <p className="mt-4 leading-7 text-slate-700">{copy.verifiedDetail}</p>
              <div className="mt-6 rounded-2xl border border-indigo-100 bg-white p-5">
                <div className="flex items-center gap-2 font-semibold text-slate-900"><LockKeyhole className="h-4 w-4 text-indigo-800" />{copy.privacyTitle}</div>
                <p className="mt-2 text-sm leading-6 text-slate-600">{copy.privacyText}</p>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h3 className="mb-5 text-lg font-semibold text-slate-900">{isHindi ? 'भरोसे के संकेत' : 'Trust at every step'}</h3>
              <TrustSignals verificationStatus={verificationStatus} />
            </div>
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-24 border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-700">{copy.navHow}</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{copy.howTitle}</h2>
              <p className="mt-3 text-slate-600">{t('landing.journeySubtitle')}</p>
            </div>
            <ol className="mt-10 grid gap-8 md:grid-cols-3 md:gap-10">
              {[1, 2, 3].map((step) => (
                <li key={step} className="border-t border-slate-200 pt-5">
                  <span className="text-sm font-semibold text-indigo-800">0{step}</span>
                  <h3 className="mt-3 text-lg font-semibold text-slate-900">{t(`landing.journeyStep${['One', 'Two', 'Three'][step - 1]}Title`)}</h3>
                  <p className="mt-2 leading-7 text-slate-600">{t(`landing.journeyStep${['One', 'Two', 'Three'][step - 1]}Text`)}</p>
                </li>
              ))}
            </ol>
            <p className="mt-8 text-xs leading-5 text-slate-500">{t('landing.journeyFinePrint')} {copy.platformNote}</p>
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-5 py-16 sm:px-8">
          <div className="text-center">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-700">{copy.faqTitle}</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{copy.faqTitle}</h2>
          </div>
          <div className="mt-8 space-y-3">
            {faqs.map(([question, answer]) => (
              <details key={question} className="group rounded-xl border border-slate-200 bg-white p-5">
                <summary className="cursor-pointer list-none pr-6 font-semibold text-slate-900 marker:hidden">{question}</summary>
                <p className="mt-3 text-sm leading-7 text-slate-600">{answer}</p>
              </details>
            ))}
          </div>
          <div className="mt-10 text-center">
            <button type="button" onClick={onGetStarted} className="inline-flex items-center gap-2 rounded-full bg-indigo-800 px-6 py-3.5 text-sm font-semibold text-white hover:bg-indigo-900">{copy.start}<ArrowRight className="h-4 w-4" /></button>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-7 text-sm text-slate-500 sm:px-8">
          <span>{t('landing.footer')}</span>
          <div className="flex items-center gap-4">
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${verificationMeta.tone}`}>
              {t(`landing.verificationStatus.${verificationStatus}`, { defaultValue: verificationMeta.label })}
            </span>
            {onOpenAdmin && <button type="button" onClick={onOpenAdmin} className="text-xs hover:text-slate-900">{t('nav.admin')}</button>}
          </div>
        </div>
      </footer>
    </div>
  );
}
