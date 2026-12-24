import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// CRITICAL: pass explicit firestoreDatabaseId from firebase-applet-config.json
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatCloudErrorMessage(error: unknown, lang: 'ar' | 'en'): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('Quota exceeded for quota metric') && raw.includes('free tier database')) {
    const url = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
    return lang === 'ar'
      ? `تم تجاوز الحصة اليومية المجانية لقاعدة البيانات (تتجدد منتصف الليل بتوقيت المحيط الهادئ). للترقية: ${url}`
      : `Daily free-tier database quota exceeded (resets midnight Pacific). Upgrade here: ${url}`;
  }
  if (raw.includes('Quota exceeded')) {
    return lang === 'ar'
      ? 'تم تجاوز حصة الاستخدام اليومية (تتجدد منتصف الليل بتوقيت المحيط الهادئ).'
      : 'Usage quota exceeded (resets daily at midnight Pacific).';
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return lang === 'ar' ? 'تم إغلاق نافذة تسجيل الدخول.' : 'Sign-in popup was closed.';
  }
  if (raw.includes('auth/popup-blocked')) {
    return lang === 'ar'
      ? 'حظر المتصفح نافذة تسجيل الدخول. اسمح بالنوافذ المنبثقة لهذا الموقع.'
      : 'Browser blocked the sign-in popup. Please allow popups for this site.';
  }
  if (raw.includes('Missing or insufficient permissions')) {
    return lang === 'ar'
      ? 'تعذر الوصول للبيانات السحابية — تأكد من تسجيل الدخول بحساب Google موثَّق.'
      : 'Permission denied — please sign in with a verified Google account.';
  }
  return raw.slice(0, 240);
}

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}
