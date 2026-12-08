export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const webhookUrl = process.env.GOOGLE_DOCS_WEBHOOK_URL;
  if (!webhookUrl) {
    return res.status(500).json({ error: 'GOOGLE_DOCS_WEBHOOK_URL mancante' });
  }

  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body),
    });
    const text = await response.text();
    return res.status(200).json({ ok: true, result: text });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}
