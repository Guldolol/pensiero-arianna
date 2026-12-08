import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXACT_SITE_TITLE,
  GOOGLE_DOC_TITLE,
  validateResponseText,
  formatGoogleDocContent,
  buildCreateDocPayload,
  buildInsertTextBatchUpdate,
  buildGoogleDocUrl,
  isAllowedGoogleDocUrl,
  isAllowedAppsScriptWebhookUrl,
} from './letterConfig';

test('EXACT_SITE_TITLE matches the required verbatim text', () => {
  assert.equal(
    EXACT_SITE_TITLE,
    'ari.. e un momento serio questo, vorrei solamente rendere ogni giorno sempre migliore senza farti pensare che sono quello che ti minaccia e anche altro.. vorrei solo che apri la tua mente e ti metti a scrivere di cosa pensi di guido, che intenzioni hai di lui e cosa vorresti fare con guido, prova a spingere la tua mente al massimo su questa domanda semplice'
  );
});

test('GOOGLE_DOC_TITLE matches "arianna ti ha risposto"', () => {
  assert.equal(GOOGLE_DOC_TITLE, 'arianna ti ha risposto');
});

test('validateResponseText rejects empty or whitespace-only text', () => {
  assert.equal(validateResponseText('').valid, false);
  assert.equal(validateResponseText('   \n\t  ').valid, false);
  assert.ok(validateResponseText('').error);
});

test('validateResponseText accepts and trims meaningful text', () => {
  const res = validateResponseText('  Penso che dovremmo parlarne con calma.  ');
  assert.equal(res.valid, true);
  assert.equal(res.trimmed, 'Penso che dovremmo parlarne con calma.');
  assert.equal(res.error, undefined);
});

test('formatGoogleDocContent includes heading, formatted date, and trimmed body', () => {
  const content = formatGoogleDocContent('  Ecco cosa penso davvero.  ', '2026-12-08T15:00:00.000Z');
  assert.ok(content.startsWith('arianna ti ha risposto\n'));
  assert.ok(content.includes('Inviato il: '));
  assert.ok(content.includes('Ecco cosa penso davvero.'));
});

test('buildCreateDocPayload creates exact Google Docs title payload', () => {
  assert.deepEqual(buildCreateDocPayload(), { title: 'arianna ti ha risposto' });
});

test('buildInsertTextBatchUpdate places text at index 1', () => {
  const batch = buildInsertTextBatchUpdate('Ciao Guido');
  assert.deepEqual(batch, {
    requests: [
      {
        insertText: {
          location: { index: 1 },
          text: 'Ciao Guido',
        },
      },
    ],
  });
});

test('buildGoogleDocUrl constructs a valid edit link', () => {
  assert.equal(
    buildGoogleDocUrl('doc-123_abc'),
    'https://docs.google.com/document/d/doc-123_abc/edit'
  );
});

test('isAllowedGoogleDocUrl accepts valid Google Docs URLs and rejects unsafe schemes', () => {
  assert.equal(isAllowedGoogleDocUrl('https://docs.google.com/document/d/abc123/edit'), true);
  assert.equal(isAllowedGoogleDocUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedGoogleDocUrl('https://evil.example.com/document/d/abc123/edit'), false);
});

test('isAllowedAppsScriptWebhookUrl accepts Google Apps Script HTTPS URLs and blocks private/arbitrary hosts', () => {
  assert.equal(
    isAllowedAppsScriptWebhookUrl('https://script.google.com/macros/s/AKfycbx123/exec'),
    true
  );
  assert.equal(isAllowedAppsScriptWebhookUrl('http://127.0.0.1:8080/hook'), false);
  assert.equal(isAllowedAppsScriptWebhookUrl('http://169.254.169.254/latest/meta-data'), false);
  assert.equal(isAllowedAppsScriptWebhookUrl('https://example.com/hook'), false);
});
