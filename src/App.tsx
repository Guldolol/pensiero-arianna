/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { GoogleDocsModal } from './components/GoogleDocsModal';
import { LetterPage } from './components/LetterPage';
import { initAuth } from './services/googleAuth';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isDocsModalOpen, setIsDocsModalOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('docs') === '1';
    }
    return false;
  });

  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setAccessToken(token);
      },
      () => {
        setUser(null);
        setAccessToken(null);
      }
    );
    return () => unsubscribe();
  }, []);

  return (
    <>
      <LetterPage
        isGoogleConnected={Boolean(user && accessToken)}
        accessToken={accessToken}
        onOpenDocsModal={() => setIsDocsModalOpen(true)}
      />

      <GoogleDocsModal
        isOpen={isDocsModalOpen}
        onClose={() => setIsDocsModalOpen(false)}
        user={user}
        accessToken={accessToken}
        onAuthUpdated={(nextUser, nextToken) => {
          setUser(nextUser);
          setAccessToken(nextToken);
        }}
      />
    </>
  );
}
