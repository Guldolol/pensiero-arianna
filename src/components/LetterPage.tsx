import { FormEvent, useState } from 'react';
import { motion } from 'motion/react';
import { ExternalLink, Loader2 } from 'lucide-react';
import { createAriannaGoogleDoc } from '../services/googleAuth';
import {
  EXACT_SITE_TITLE,
  GOOGLE_DOC_TITLE,
  isAllowedGoogleDocUrl,
  STILL_LIFE_IMAGE_PATH,
  validateResponseText,
} from '../utils/letterConfig';

interface LetterPageProps {
  isGoogleConnected: boolean;
  accessToken: string | null;
  onOpenDocsModal: () => void;
}

interface SubmissionSuccessState {
  documentUrl: string | null;
  syncedToDocs: boolean;
}

export function LetterPage({
  isGoogleConnected,
  accessToken,
  onOpenDocsModal,
}: LetterPageProps) {
  const [message, setMessage] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedState, setSubmittedState] = useState<SubmissionSuccessState | null>(null);
  const [imageLoadFailed, setImageLoadFailed] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setSubmitError(null);

    const validation = validateResponseText(message);
    if (!validation.valid) {
      setValidationError(validation.error || 'Scrivi prima una risposta.');
      return;
    }

    setIsSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      let createdDocId: string | null = null;
      let createdDocUrl: string | null = null;
      let syncedToDocs = false;

      if (accessToken) {
        try {
          const docResult = await createAriannaGoogleDoc(
            accessToken,
            validation.trimmed,
            nowIso
          );
          createdDocId = docResult.documentId;
          createdDocUrl = docResult.documentUrl;
          syncedToDocs = true;
        } catch {
          // Even if the token expired or Google Docs API failed temporarily,
          // still persist the response safely on the server so nothing is lost.
          syncedToDocs = false;
        }
      }

      const saveRes = await fetch('/api/responses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: validation.trimmed,
          documentId: createdDocId,
          documentUrl: createdDocUrl,
        }),
      });

      if (!saveRes.ok) {
        const errData = await saveRes.json().catch(() => ({}));
        throw new Error(
          errData?.error || 'Non è stato possibile inviare la risposta. Riprova.'
        );
      }

      setSubmittedState({
        documentUrl: createdDocUrl,
        syncedToDocs,
      });
      setMessage('');
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Si è verificato un errore durante l’invio.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1E1916] flex flex-col justify-between">
      <main className="flex-1 flex items-center w-full">
        <div className="max-w-6xl mx-auto w-full px-6 sm:px-10 lg:px-14 py-10 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-stretch">
            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-7 flex flex-col justify-center"
            >
              <h1 className="font-serif text-[clamp(1.45rem,2.2vw,2.05rem)] leading-[1.48] font-normal text-[#1E1916] tracking-[-0.01em] text-balance">
                {EXACT_SITE_TITLE}
              </h1>

              <div className="border-t border-[#DED5C8] my-7 w-16" aria-hidden="true" />

              {submittedState ? (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  className="bg-[#FFFFFF] border border-[#E5DDD0] rounded-2xl p-7 sm:p-8 space-y-5"
                >
                  <p className="font-serif text-2xl text-[#1E1916]">
                    La tua risposta è stata inviata.
                  </p>

                  {submittedState.syncedToDocs &&
                  submittedState.documentUrl &&
                  isAllowedGoogleDocUrl(submittedState.documentUrl) ? (
                    <div className="space-y-4">
                      <p className="text-sm leading-relaxed text-[#4F4741]">
                        Il documento chiamato «{GOOGLE_DOC_TITLE}» è stato creato su Google Documenti con le tue parole.
                      </p>
                      <a
                        href={submittedState.documentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#FAF7F2] bg-[#6B2D39] hover:bg-[#55212B] rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>Apri «{GOOGLE_DOC_TITLE}»</span>
                        <ExternalLink className="w-4 h-4" aria-hidden="true" />
                      </a>
                    </div>
                  ) : (
                    <p className="text-sm leading-relaxed text-[#4F4741]">
                      È stata salvata ed è pronta per essere letta su Google Documenti.
                    </p>
                  )}

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setSubmittedState(null)}
                      className="text-sm text-[#6B2D39] hover:text-[#55212B] underline underline-offset-4 transition-colors py-1"
                    >
                      Scrivi un altro pensiero
                    </button>
                  </div>
                </motion.div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="space-y-4">
                  <div>
                    <label htmlFor="arianna-response" className="sr-only">
                      Scrivi la tua risposta
                    </label>
                    <textarea
                      id="arianna-response"
                      name="response"
                      rows={7}
                      value={message}
                      onChange={(e) => {
                        setMessage(e.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      placeholder="Scrivi liberamente tutto quello che hai dentro..."
                      aria-invalid={Boolean(validationError)}
                      className="w-full min-h-[210px] rounded-2xl bg-[#FFFFFF] border border-[#DDD4C6] px-5 py-4 text-base leading-[1.75] text-[#1E1916] placeholder:text-[#9A9087] transition-colors focus:outline-none focus:border-[#6B2D39] focus:ring-2 focus:ring-[#6B2D39]/15 resize-y"
                    />
                  </div>

                  {validationError && (
                    <p role="alert" className="text-sm text-[#7A2029]">
                      {validationError}
                    </p>
                  )}

                  {submitError && (
                    <p role="alert" className="text-sm text-[#7A2029]">
                      {submitError}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-7 py-3 rounded-lg bg-[#6B2D39] hover:bg-[#55212B] disabled:opacity-65 text-[#FAF7F2] text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B2D39]"
                    >
                      {isSubmitting && (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      )}
                      <span>{isSubmitting ? 'Invio in corso...' : 'Invia la risposta'}</span>
                    </button>

                    {isGoogleConnected && (
                      <span className="text-xs text-[#6B625B]">
                        Verrà salvata automaticamente in «{GOOGLE_DOC_TITLE}»
                      </span>
                    )}
                  </div>
                </form>
              )}
            </motion.section>

            <motion.aside
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.6, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-5 flex"
            >
              <div className="w-full h-[240px] sm:h-[320px] lg:h-full lg:min-h-[540px] rounded-2xl overflow-hidden border border-[#E5DDD0] bg-gradient-to-br from-[#F3EDE3] to-[#E6DDD0]">
                {!imageLoadFailed ? (
                  <img
                    src={STILL_LIFE_IMAGE_PATH}
                    alt="Luce del pomeriggio su una parete chiara con un fiore di campo bianco"
                    referrerPolicy="no-referrer"
                    onError={() => setImageLoadFailed(true)}
                    className="w-full h-full object-cover object-[50%_62%] lg:object-center"
                  />
                ) : null}
              </div>
            </motion.aside>
          </div>
        </div>
      </main>

      <footer className="px-6 sm:px-10 lg:px-14 py-5 flex items-center justify-end">
        <button
          type="button"
          onClick={onOpenDocsModal}
          className="text-xs text-[#7D736B] hover:text-[#1E1916] transition-colors py-2 px-1 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#6B2D39]"
        >
          {isGoogleConnected
            ? 'Google Documenti · Collegato'
            : 'Collega Google Documenti'}
        </button>
      </footer>
    </div>
  );
}
