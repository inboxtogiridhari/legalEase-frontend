import { useEffect, useRef, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import AuthPage from './components/Auth/AuthPage';
import ClientDashboard from './components/ClientDashboard/ClientDashboard';
import LawyerDashboard from './components/LawyerDashboard/LawyerDashboard';
import LandingPage from './components/LandingPage/LandingPage';
import AdversaryPortal from './components/AdversaryPortal/AdversaryPortal';
import { ToastProvider, useToast } from './components/Toast/ToastProvider';
import AdminPanel from './components/Admin/AdminPanel';
import DocumentForm, { type AuthGateAction } from './components/DocumentForm/DocumentForm';

type ClientServiceRoute = 'legal_notice' | 'rent_agreement' | 'affidavit' | null;
type ClientDocumentType = Exclude<ClientServiceRoute, null>;

const createRouteTypes: Record<string, ClientDocumentType> = {
  'legal-notice': 'legal_notice',
  'rent-agreement': 'rent_agreement',
  affidavit: 'affidavit',
};

function parseCreateRoute(path: string): { documentType: ClientDocumentType; variant?: string } | null {
  const [, routeType, variant] = /^\/create\/([^/]+)(?:\/([^/]+))?$/.exec(path) || [];
  const documentType = createRouteTypes[routeType];
  return documentType ? { documentType, variant: variant ? decodeURIComponent(variant) : undefined } : null;
}

function createDocumentPath(documentType: ClientDocumentType, variant?: string) {
  const routeType = Object.entries(createRouteTypes).find(([, type]) => type === documentType)?.[0];
  return `/create/${routeType}${variant ? `/${encodeURIComponent(variant)}` : ''}`;
}

export function spaNavigate(to: string) {
  if (window.location.pathname !== to) {
    window.history.pushState({}, '', to);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
}

function AppContent() {
  const { user, profile, loading, syncGuestDrafts } = useAuth();
  const { showToast } = useToast();
  const [showAdmin, setShowAdmin] = useState(false);
  const [showActionAuth, setShowActionAuth] = useState(false);
  const [authGateAction, setAuthGateAction] = useState<AuthGateAction | null>(null);
  const [currentPath, setCurrentPath] = useState(window.location.pathname);
  const pendingAuthResume = useRef<(() => void | Promise<void>) | null>(null);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (!user || !profile || !showActionAuth) return;
    const resume = pendingAuthResume.current;
    pendingAuthResume.current = null;
    setShowActionAuth(false);
    setAuthGateAction(null);
    if (!resume) return;
    if (profile.role !== 'client') {
      showToast('Sign in with a client account to continue this document action.', 'error');
      return;
    }

    syncGuestDrafts()
      .catch((error: unknown) => {
        console.error('Guest draft sync failed; continuing with the in-memory draft:', error);
        showToast('Your local draft is still available. We could not sync it yet; please try saving again.', 'error');
      })
      .then(() => resume())
      .catch((error: unknown) => {
        showToast(error instanceof Error ? error.message : 'Could not continue that action.', 'error');
      });
  }, [profile, showActionAuth, showToast, syncGuestDrafts, user]);

  function requireAuthentication(action: AuthGateAction, resume: () => void | Promise<void>) {
    pendingAuthResume.current = resume;
    setAuthGateAction(action);
    setShowActionAuth(true);
  }

  function closeActionAuth() {
    pendingAuthResume.current = null;
    setAuthGateAction(null);
    setShowActionAuth(false);
  }

  function renderCreateForm(route: { documentType: ClientDocumentType; variant?: string }) {
    return (
      <DocumentForm
        key={currentPath}
        documentType={route.documentType}
        preselectedNoticeSubtype={route.documentType === 'legal_notice' ? route.variant : undefined}
        initialFormData={route.documentType === 'rent_agreement' && route.variant ? { agreementKind: route.variant } : undefined}
        onClose={() => spaNavigate(user && profile?.role === 'client' ? '/dashboard' : '/')}
        onRequireAuth={requireAuthentication}
      />
    );
  }

  function renderActionAuthModal() {
    if (!showActionAuth || user) return null;
    const actionText: Record<AuthGateAction, string> = {
      save: 'Save your draft to your dashboard',
      download: 'Download your document PDF',
      'advocate-review': 'Request advocate review',
      payment: 'Proceed to payment',
    };
    return (
      <div className="fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Sign in to continue">
        <div className="relative max-h-[95vh] w-full max-w-md overflow-y-auto rounded-3xl shadow-2xl">
          <button type="button" onClick={closeActionAuth} aria-label="Close sign in" className="absolute right-4 top-4 z-20 rounded-full bg-white p-2 text-slate-600 shadow hover:text-slate-900">
            <span aria-hidden="true">×</span>
          </button>
          {authGateAction && <p className="bg-white px-6 pt-5 text-center text-sm font-semibold text-indigo-900">{actionText[authGateAction]}</p>}
          <AuthPage isModal onBackToLanding={closeActionAuth} />
        </div>
      </div>
    );
  }

  if (currentPath.startsWith('/notice/verify/') || currentPath.startsWith('/verify/')) {
    const secureToken = currentPath.startsWith('/verify/')
      ? currentPath.replace('/verify/', '').split('/')[0]
      : currentPath.replace('/notice/verify/', '').split('/')[0];
    return <AdversaryPortal secureToken={secureToken} />;
  }

  if (loading) {
    return (
      <div
        className="min-h-screen bg-slate-900 flex items-center justify-center"
        style={{ minHeight: '100vh', background: '#0f172a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        <div className="text-center" style={{ textAlign: 'center' }}>
          <div
            className="inline-block animate-spin rounded-full h-12 w-12 border-4 border-slate-300 border-t-white mb-4"
            style={{ width: 48, height: 48, border: '4px solid #334155', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin 1s linear infinite' }}
          />
          <p className="text-white" style={{ color: '#fff', marginTop: 16 }}>Loading LegalEase...</p>
        </div>
      </div>
    );
  }

  if (!user || !profile) {
    if (showAdmin) return <AdminPanel onBack={() => setShowAdmin(false)} />;
    if (currentPath === '/login' || currentPath === '/signup') {
      return <AuthPage onBackToLanding={() => spaNavigate('/')} onOpenAdmin={() => setShowAdmin(true)} />;
    }
    const createRoute = parseCreateRoute(currentPath);
    if (createRoute) {
      return <>{renderCreateForm(createRoute)}{renderActionAuthModal()}</>;
    }
    return (
      <>
        <LandingPage
          onGetStarted={() => spaNavigate(createDocumentPath('legal_notice'))}
          onSignIn={() => spaNavigate('/login')}
          onCreateDocument={(documentType, subtype) => spaNavigate(createDocumentPath(documentType, subtype))}
          onOpenAdmin={() => setShowAdmin(true)}
        />
        {renderActionAuthModal()}
      </>
    );
  }

  if (profile.role === 'lawyer') return <LawyerDashboard />;

  const createRoute = parseCreateRoute(currentPath);
  if (createRoute) return <>{renderCreateForm(createRoute)}{renderActionAuthModal()}</>;

  const clientRouteMap: Record<string, ClientServiceRoute> = {
    '/dashboard/legal-notice': 'legal_notice',
    '/dashboard/legal-notices': 'legal_notice',
    '/notice-form': 'legal_notice',
    '/dashboard/rent-agreement': 'rent_agreement',
    '/dashboard/rent-agreements': 'rent_agreement',
    '/rent-form': 'rent_agreement',
    '/dashboard/affidavit': 'affidavit',
    '/dashboard/affidavits': 'affidavit',
    '/affidavit-form': 'affidavit',
  };

  return <ClientDashboard serviceRoute={clientRouteMap[currentPath] || null} />;
}

function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <AppContent />
      </ToastProvider>
    </AuthProvider>
  );
}

export default App;
