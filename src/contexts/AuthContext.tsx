import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { Profile } from '../types';
import {
  apiDraftSessionGet,
  apiDraftSessionSave,
  apiMe,
  apiSignIn,
  apiSignUp,
  getAuthToken,
  setAuthToken,
} from '../lib/api';
import {
  clearGuestDraftSnapshot,
  GUEST_DRAFT_TYPES,
  readGuestDraftSnapshot,
} from '../utils/guestDraftStorage';

interface AuthUser {
  id: string;
  email: string | null;
}

interface AuthContextType {
  user: AuthUser | null;
  profile: Profile | null;
  loading: boolean;
  signUp: (email: string, password: string, fullName: string, role: 'client' | 'lawyer', phoneNumber?: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  syncGuestDrafts: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const guestDraftSyncRef = useRef<Promise<void> | null>(null);

  const syncGuestDrafts = useCallback((): Promise<void> => {
    if (!user?.id || profile?.role !== 'client') return Promise.resolve();
    if (guestDraftSyncRef.current) return guestDraftSyncRef.current;

    const syncPromise = (async () => {
      for (const documentType of GUEST_DRAFT_TYPES) {
        const guestDraft = readGuestDraftSnapshot(documentType);
        if (!guestDraft) continue;

        const { draft: remoteValue } = await apiDraftSessionGet(documentType);
        const remoteDraft = remoteValue && typeof remoteValue === 'object'
          ? remoteValue as {
              id?: string;
              form_data?: Record<string, string>;
              memory_snapshot?: Record<string, unknown>;
              notice_subtype?: string;
              state_law?: string;
            }
          : null;
        const { draft } = await apiDraftSessionSave({
          id: remoteDraft?.id,
          document_type: documentType,
          notice_subtype: guestDraft.notice_subtype || remoteDraft?.notice_subtype,
          state_law: guestDraft.state_law || remoteDraft?.state_law,
          form_data: { ...(remoteDraft?.form_data || {}), ...guestDraft.form_data },
          memory_snapshot: {
            ...(remoteDraft?.memory_snapshot || {}),
            ...(guestDraft.memory_snapshot || {}),
          },
        });
        if (!draft) {
          throw new Error(`The ${documentType.replace(/_/g, ' ')} draft could not be synced to your account.`);
        }
        clearGuestDraftSnapshot(documentType);
      }
    })();

    guestDraftSyncRef.current = syncPromise;
    return syncPromise.finally(() => {
      if (guestDraftSyncRef.current === syncPromise) guestDraftSyncRef.current = null;
    });
  }, [profile?.role, user?.id]);

  useEffect(() => {
    if (!user?.id || profile?.role !== 'client') return;
    syncGuestDrafts().catch((error) => {
      console.error('Guest draft sync failed; the local copy has been retained:', error);
    });
  }, [profile?.role, syncGuestDrafts, user?.id]);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setLoading(false);
      return;
    }

    // Timeout guard: if the backend doesn't respond within 8s, clear the
    // stale token and continue as unauthenticated instead of hanging forever.
    const timeoutId = setTimeout(() => {
      console.warn('Auth check timed out – clearing stale token');
      setAuthToken(null);
      setUser(null);
      setProfile(null);
      setLoading(false);
    }, 8000);

    apiMe()
      .then((data) => {
        clearTimeout(timeoutId);
        setUser(data.user);
        setProfile(data.profile);
      })
      .catch(() => {
        clearTimeout(timeoutId);
        setAuthToken(null);
        setUser(null);
        setProfile(null);
      })
      .finally(() => setLoading(false));
  }, []);

  async function refreshProfile() {
    const data = await apiMe();
    setUser(data.user);
    setProfile(data.profile);
  }

  async function signUp(email: string, password: string, fullName: string, role: 'client' | 'lawyer', phoneNumber?: string) {
    const data = await apiSignUp({
      email,
      password,
      full_name: fullName,
      role,
      phone_number: phoneNumber,
    });
    setAuthToken(data.token);
    setUser(data.user);
    setProfile(data.profile);
  }

  async function signIn(email: string, password: string) {
    const data = await apiSignIn({
      email,
      password,
    });
    setAuthToken(data.token);
    setUser(data.user);
    setProfile(data.profile);
  }

  async function signOut() {
    setAuthToken(null);
    setUser(null);
    setProfile(null);
  }

  const value = {
    user,
    profile,
    loading,
    signUp,
    signIn,
    signOut,
    refreshProfile,
    syncGuestDrafts,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
