export const EXACT_SITE_TITLE =
  'ari.. e un momento serio questo, vorrei solamente rendere ogni giorno sempre migliore senza farti pensare che sono quello che ti minaccia e anche altro.. vorrei solo che apri la tua mente e ti metti a scrivere di cosa pensi di guido, che intenzioni hai di lui e cosa vorresti fare con guido, prova a spingere la tua mente al massimo su questa domanda semplice';

export const GOOGLE_DOC_TITLE = 'arianna ti ha risposto';

export const STILL_LIFE_IMAGE_PATH = '/src/assets/images/quiet_letter_still_life_1796742719904.jpg';

export interface SavedResponseRecord {
  id: string;
  text: string;
  createdAt: string;
  synced: boolean;
  documentId: string | null;
  documentUrl: string | null;
  syncedAt: string | null;
}

export interface ValidationResult {
  valid: boolean;
  trimmed: string;
  error?: string;
}

export function validateResponseText(input: string): ValidationResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      valid: false,
      trimmed,
      error: 'Scrivi prima i tuoi pensieri nello spazio qui sopra.',
    };
  }
  if (trimmed.length > 50000) {
    return {
      valid: false,
      trimmed,
      error: 'Il testo supera la lunghezza massima consentita.',
    };
  }
  return {
    valid: true,
    trimmed,
  };
}

export function formatItalianDateTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return isoDate;
  }
  return new Intl.DateTimeFormat('it-IT', {
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(date);
}

export function formatGoogleDocContent(responseText: string, submittedAtIso: string): string {
  const formattedDate = formatItalianDateTime(submittedAtIso);
  return [
    'arianna ti ha risposto',
    '',
    `Inviato il: ${formattedDate}`,
    '',
    responseText.trim(),
    '',
  ].join('\n');
}

export function buildCreateDocPayload(title: string = GOOGLE_DOC_TITLE): { title: string } {
  return { title };
}

export function buildInsertTextBatchUpdate(content: string): {
  requests: Array<{
    insertText: {
      location: { index: number };
      text: string;
    };
  }>;
} {
  return {
    requests: [
      {
        insertText: {
          location: { index: 1 },
          text: content,
        },
      },
    ],
  };
}

export function buildGoogleDocUrl(documentId: string): string {
  return `https://docs.google.com/document/d/${encodeURIComponent(documentId)}/edit`;
}

export function isAllowedGoogleDocUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'docs.google.com' &&
      parsed.pathname.startsWith('/document/d/')
    );
  } catch {
    return false;
  }
}

export function isAllowedAppsScriptWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'script.google.com' ||
        parsed.hostname === 'script.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

export const GOOGLE_APPS_SCRIPT_TEMPLATE = `function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var doc = DocumentApp.create("arianna ti ha risposto");
  doc.getBody().setText(data.formattedContent || data.text || "");
  doc.saveAndClose();
  return ContentService
    .createTextOutput(JSON.stringify({
      ok: true,
      documentId: doc.getId(),
      documentUrl: doc.getUrl()
    }))
    .setMimeType(ContentService.MimeType.JSON);
}`;
