import { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FileText,
  Loader2,
  LogOut,
  Trash2,
  X,
} from 'lucide-react';
import {
  createAriannaGoogleDoc,
  googleSignIn,
  logout,
} from '../services/googleAuth';
import {
  formatItalianDateTime,
  GOOGLE_APPS_SCRIPT_TEMPLATE,
  GOOGLE_DOC_TITLE,
  isAllowedGoogleDocUrl,
  SavedResponseRecord,
} from '../utils/letterConfig';

interface GoogleDocsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  accessToken: string | null;
  onAuthUpdated: (user: User | null, token: string | null) => void;
}

export function GoogleDocsModal({
  isOpen,
  onClose,
  user,
  accessToken,
  onAuthUpdated,
}: GoogleDocsModalProps) {
  const [responses, setResponses] = useState<SavedResponseRecord[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [isAutoSyncing, setIsAutoSyncing] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [webhookConfigured, setWebhookConfigured] = useState<boolean | null>(null);
  const [showRemoteGuide, setShowRemoteGuide] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const autoSyncedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !accessToken) {
      return;
    }
    let cancelled = false;

    const loadAndAutoSync = async () => {
      setIsLoadingList(true);
      setErrorMsg(null);
      try {
        const [resList, resWebhook] = await Promise.all([
          fetch('/api/responses', {
            headers: { Authorization: `Bearer ${accessToken}` },
          }),
          fetch('/api/webhook-status', {
            headers: { Authorization: `Bearer ${accessToken}` },
          }),
        ]);

        if (!resList.ok) {
          throw new Error('Impossibile caricare le risposte salvate.');
        }

        const data = (await resList.json()) as { responses?: SavedResponseRecord[] };
        const initialList = Array.isArray(data.responses) ? data.responses : [];

        if (resWebhook.ok) {
          const wh = (await resWebhook.json()) as { configured?: boolean };
          if (!cancelled) {
            setWebhookConfigured(Boolean(wh.configured));
          }
        }

        if (cancelled) return;
        setResponses(initialList);
        setIsLoadingList(false);

        const pending = initialList.filter(
          (item) => !item.synced && !autoSyncedIdsRef.current.has(item.id)
        );
        if (pending.length === 0) return;

        setIsAutoSyncing(true);
        let syncedCount = 0;

        for (const item of pending) {
          if (cancelled) break;
          autoSyncedIdsRef.current.add(item.id);
          try {
            const created = await createAriannaGoogleDoc(
              accessToken,
              item.text,
              item.createdAt
            );
            const patchRes = await fetch(
              `/api/responses/${encodeURIComponent(item.id)}/synced`,
              {
                method: 'PATCH',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({
                  documentId: created.documentId,
                  documentUrl: created.documentUrl,
                }),
              }
            );
            if (patchRes.ok) {
              const updated = (await patchRes.json()) as SavedResponseRecord;
              syncedCount += 1;
              if (!cancelled) {
                setResponses((prev) =>
                  prev.map((row) => (row.id === item.id ? updated : row))
                );
              }
            }
          } catch (syncErr) {
            autoSyncedIdsRef.current.delete(item.id);
            if (!cancelled) {
              setErrorMsg(
                syncErr instanceof Error
                  ? syncErr.message
                  : 'Errore nella sincronizzazione automatica su Google Documenti.'
              );
            }
          }
        }

        if (!cancelled && syncedCount > 0) {
          setStatusMsg(
            syncedCount === 1
              ? `Documento «${GOOGLE_DOC_TITLE}» creato automaticamente su Google Documenti.`
              : `${syncedCount} documenti «${GOOGLE_DOC_TITLE}» creati automaticamente su Google Documenti.`
          );
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Errore nel caricamento.');
        }
      } finally {
        if (!cancelled) {
          setIsLoadingList(false);
          setIsAutoSyncing(false);
        }
      }
    };

    loadAndAutoSync();
    return () => {
      cancelled = true;
    };
  }, [isOpen, accessToken]);

  if (!isOpen) {
    return null;
  }

  const handleGoogleLogin = async () => {
    setIsSigningIn(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const result = await googleSignIn();
      onAuthUpdated(result.user, result.accessToken);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Accesso con Google non riuscito. Riprova.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleLogout = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    await logout();
    setResponses([]);
    setWebhookConfigured(null);
    onAuthUpdated(null, null);
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_TEMPLATE);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      setErrorMsg('Copia automatica non riuscita. Seleziona il codice manualmente.');
    }
  };

  const handleDeleteConfirmed = async (id: string) => {
    if (!accessToken) return;
    setDeletingId(id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/responses/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!res.ok) {
        throw new Error('Impossibile eliminare la risposta.');
      }
      setResponses((prev) => prev.filter((item) => item.id !== id));
      setConfirmDeleteId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Errore eliminazione.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1916]/45 backdrop-blur-[2px] p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="docs-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-[#FAF7F2] border border-[#E5DDD0] rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between gap-4 px-6 py-5 border-b border-[#E5DDD0]">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-4 h-4 text-[#6B2D39] shrink-0" aria-hidden="true" />
            <h2
              id="docs-modal-title"
              className="text-base font-medium text-[#1E1916] truncate"
            >
              Google Documenti
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi finestra Google Documenti"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#6B625B] hover:text-[#1E1916] hover:bg-[#EFE9DF] transition-colors focus-visible:outline-2 focus-visible:outline-[#6B2D39]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {!user || !accessToken ? (
            <div className="space-y-4">
              <p className="text-sm leading-relaxed text-[#4F4741]">
                Accedi qui per sincronizzare le risposte della sessione corrente su Google Documenti in un file chiamato <strong className="font-medium text-[#1E1916]">«{GOOGLE_DOC_TITLE}»</strong>. Per sicurezza di Google, l&apos;accesso tramite browser vale finché la pagina resta aperta; per ricevere i documenti anche quando sei offline e lontano dal sito, usa l&apos;opzione permanente qui sotto.
              </p>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={isSigningIn}
                  className="gsi-material-button"
                >
                  <div className="gsi-material-button-state" />
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        style={{ display: 'block' }}
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {isSigningIn ? 'Accesso in corso...' : 'Sign in with Google'}
                    </span>
                    <span style={{ display: 'none' }}>Sign in with Google</span>
                  </div>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E5DDD0]">
                <div className="text-sm text-[#4F4741] min-w-0">
                  <span className="text-[#6B625B]">Account collegato · </span>
                  <span className="font-medium text-[#1E1916] break-all">
                    {user.email || 'Account Google'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#4F4741] hover:text-[#1E1916] border border-[#DDD4C6] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Disconnetti
                </button>
              </div>

              {isAutoSyncing && (
                <div className="flex items-center gap-2.5 text-sm text-[#4F4741] bg-[#F3EEE6] border border-[#E5DDD0] rounded-lg px-4 py-3">
                  <Loader2 className="w-4 h-4 animate-spin text-[#6B2D39]" aria-hidden="true" />
                  <span>Creazione automatica di «{GOOGLE_DOC_TITLE}» in corso...</span>
                </div>
              )}

              {statusMsg && (
                <p className="text-sm text-[#2E5939] bg-[#EDF5EF] border border-[#C6DFCC] rounded-lg px-4 py-3">
                  {statusMsg}
                </p>
              )}

              {isLoadingList ? (
                <div className="flex items-center gap-2.5 py-6 text-sm text-[#6B625B]">
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Caricamento risposte...</span>
                </div>
              ) : responses.length === 0 ? (
                <p className="text-sm text-[#6B625B] py-2 leading-relaxed">
                  Nessuna risposta ricevuta al momento. Appena Arianna invierà il suo messaggio, verrà salvato automaticamente in «{GOOGLE_DOC_TITLE}».
                </p>
              ) : (
                <div className="space-y-4">
                  {responses.map((item) => (
                    <div
                      key={item.id}
                      className="bg-[#FFFFFF] border border-[#E5DDD0] rounded-xl p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B625B]">
                        <span>
                          {formatItalianDateTime(item.createdAt)} ·{' '}
                          {item.synced
                            ? 'Creato su Google Documenti'
                            : 'Sincronizzazione in corso'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteId(
                              confirmDeleteId === item.id ? null : item.id
                            )
                          }
                          aria-label="Elimina questa risposta"
                          className="p-1.5 text-[#8A7F76] hover:text-[#6B2D39] rounded transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <p className="text-sm leading-relaxed text-[#1E1916] whitespace-pre-wrap">
                        {item.text}
                      </p>

                      {confirmDeleteId === item.id && (
                        <div className="pt-2 border-t border-[#EFE9DF] flex flex-wrap items-center justify-between gap-3">
                          <span className="text-xs text-[#6B2D39]">
                            Vuoi eliminare definitivamente questa risposta dall&apos;archivio locale?
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-3 py-1.5 text-xs font-medium text-[#4F4741] border border-[#DDD4C6] rounded-md hover:bg-[#FAF7F2] whitespace-nowrap shrink-0"
                            >
                              Annulla
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={() => handleDeleteConfirmed(item.id)}
                              className="px-3 py-1.5 text-xs font-medium text-[#FAF7F2] bg-[#6B2D39] rounded-md hover:bg-[#55212B] disabled:opacity-50 whitespace-nowrap shrink-0"
                            >
                              {deletingId === item.id ? 'Eliminazione...' : 'Conferma'}
                            </button>
                          </div>
                        </div>
                      )}

                      {item.documentUrl && isAllowedGoogleDocUrl(item.documentUrl) && (
                        <div className="pt-1">
                          <a
                            href={item.documentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#FAF7F2] bg-[#6B2D39] hover:bg-[#55212B] rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            <span>Apri «{GOOGLE_DOC_TITLE}»</span>
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

            </div>
          )}

          <div className="pt-3 border-t border-[#E5DDD0]">
            <button
              type="button"
              aria-expanded={showRemoteGuide}
              onClick={() => setShowRemoteGuide((prev) => !prev)}
              className="w-full flex items-center justify-between gap-3 text-left text-xs font-medium text-[#4F4741] hover:text-[#1E1916] py-1"
            >
              <span>
                {webhookConfigured
                  ? 'Sincronizzazione automatica anche offline · Attiva'
                  : 'Attiva sincronizzazione automatica anche quando sei offline'}
              </span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${
                  showRemoteGuide ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {showRemoteGuide && (
              <div className="mt-3 space-y-3 text-xs leading-relaxed text-[#4F4741] bg-[#F3EEE6] border border-[#E5DDD0] rounded-xl p-4">
                <p>
                  Configurando questo collegamento una sola volta sul tuo account Google, il server crea <strong className="font-medium text-[#1E1916]">«{GOOGLE_DOC_TITLE}»</strong> istantaneamente appena Arianna invia il messaggio, anche se sei offline o non stai guardando il sito:
                </p>
                <ol className="list-decimal list-inside space-y-1">
                  <li>Apri <span className="font-medium">script.google.com</span> con il tuo account Google e crea un nuovo progetto.</li>
                  <li>Incolla questo codice, poi clicca <span className="font-medium">Esegui deployment → Nuovo deployment → App web</span> (Esegui come: <span className="font-medium">Me</span>, Chi può accedere: <span className="font-medium">Chiunque</span>).</li>
                  <li>Copia l&apos;URL finale e salvalo nei Secrets dell&apos;app come <span className="font-mono">GOOGLE_DOCS_WEBHOOK_URL</span>.</li>
                </ol>

                <div className="relative">
                  <pre className="bg-[#FFFFFF] border border-[#DDD4C6] rounded-lg p-3 text-[11px] leading-relaxed overflow-x-auto text-[#1E1916]">
                    {GOOGLE_APPS_SCRIPT_TEMPLATE}
                  </pre>
                  <button
                    type="button"
                    onClick={handleCopyScript}
                    className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E1916] bg-[#FFFFFF] border border-[#DDD4C6] rounded-md hover:bg-[#FAF7F2]"
                  >
                    {copiedScript ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#2E5939]" aria-hidden="true" />
                        <span>Copiato</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copia codice</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {errorMsg && (
            <p className="text-sm text-[#7A2029] bg-[#FDF1F2] border border-[#ECC8CC] rounded-lg px-4 py-3">
              {errorMsg}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
