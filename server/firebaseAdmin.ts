import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export interface VerifiedTokenUser {
  uid: string;
  name?: string;
}

const BEARER_RE = /^Bearer\s+(\S+)$/i;

function getAdminApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;
  return initializeApp({ projectId: firebaseConfig.projectId });
}

export function getAdminFirestore(): Firestore {
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  return getFirestore(getAdminApp(), databaseId);
}

/**
 * Verify a Firebase ID Token locally via RS256 public x509 certificates.
 * Never pass checkRevoked=true because Cloud Run's default compute SA only has roles/datastore.user.
 */
export async function verifyFirebaseBearerToken(authHeader: string | undefined): Promise<VerifiedTokenUser | null> {
  if (!authHeader) return null;
  const match = BEARER_RE.exec(authHeader.trim());
  if (!match) return null;
  try {
    const decoded = await getAuth(getAdminApp()).verifyIdToken(match[1]);
    if (!decoded.uid) return null;
    return {
      uid: decoded.uid,
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
    };
  } catch {
    return null;
  }
}

export function serverTimestamp(): FieldValue {
  return FieldValue.serverTimestamp();
}
