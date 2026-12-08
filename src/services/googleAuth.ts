import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  buildCreateDocPayload,
  buildGoogleDocUrl,
  buildInsertTextBatchUpdate,
  formatGoogleDocContent,
  GOOGLE_DOC_TITLE,
} from '../utils/letterConfig';

export const SCOPES = ['https://www.googleapis.com/auth/documents'];

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const googleSignIn = async (): Promise<{ user: User; accessToken: string }> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Impossibile ottenere il token di accesso da Google.');
    }

    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export const logout = async (): Promise<void> => {
  await auth.signOut();
  cachedAccessToken = null;
};

export interface CreatedGoogleDocResult {
  documentId: string;
  documentUrl: string;
  title: string;
}

export async function createAriannaGoogleDoc(
  accessToken: string,
  responseText: string,
  submittedAtIso: string
): Promise<CreatedGoogleDocResult> {
  const createRes = await fetch('https://docs.googleapis.com/v1/documents', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(buildCreateDocPayload(GOOGLE_DOC_TITLE)),
  });

  if (!createRes.ok) {
    if (createRes.status === 401) {
      throw new Error('Sessione Google scaduta. Ricollega il tuo account Google.');
    }
    const errPayload = await createRes.json().catch(() => ({}));
    throw new Error(
      errPayload?.error?.message || `Errore creazione Google Doc (${createRes.status}).`
    );
  }

  const createdDoc = (await createRes.json()) as { documentId?: string };
  const documentId = createdDoc.documentId;
  if (!documentId) {
    throw new Error('Google Documenti non ha restituito un ID documento valido.');
  }

  const formattedBody = formatGoogleDocContent(responseText, submittedAtIso);
  const updateRes = await fetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildInsertTextBatchUpdate(formattedBody)),
    }
  );

  if (!updateRes.ok) {
    const errPayload = await updateRes.json().catch(() => ({}));
    throw new Error(
      errPayload?.error?.message || `Errore scrittura contenuto su Google Doc (${updateRes.status}).`
    );
  }

  return {
    documentId,
    documentUrl: buildGoogleDocUrl(documentId),
    title: GOOGLE_DOC_TITLE,
  };
}
