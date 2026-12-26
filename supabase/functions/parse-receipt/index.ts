// Supabase Edge Function: extract structured expense data from a receipt photo with Gemini Flash.
// Request:  POST { image_base64: string, mime_type?: 'image/webp' | 'image/jpeg' }  (Authorization: Bearer <user JWT>)
// Response: { merchant, location, total_amount, date, category, line_items: [{ name, quantity, amount }], raw_text }
//           Amounts are returned in rupees (decimal) exactly as printed; the client converts to paise.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/cors.ts';

const MAX_BASE64_BYTES = 2_000_000; // ~1.5 MB image after decoding; client sends ~150–300 KB
const CATEGORIES = ['food', 'drinks', 'fuel', 'stay', 'groceries', 'shopping', 'health', 'general'];

const responseSchema = {
  type: 'OBJECT',
  properties: {
    merchant: { type: 'STRING', nullable: true, description: 'Shop / restaurant / fuel station name as a person would say it, e.g. "HP Petrol Pump", "Ritz Classic"' },
    location: { type: 'STRING', nullable: true, description: 'Short locality and town from the printed address, e.g. "Mapusa" or "Anjuna, Goa". No street numbers or PIN codes.' },
    total_amount: { type: 'NUMBER', nullable: true, description: 'Grand total actually payable, including tax and service charge' },
    date: { type: 'STRING', nullable: true, description: 'ISO date YYYY-MM-DD' },
    category: { type: 'STRING', enum: CATEGORIES },
    line_items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          quantity: { type: 'NUMBER', nullable: true },
          amount: { type: 'NUMBER', description: 'Line total for this item' },
        },
        required: ['name', 'amount'],
      },
    },
    raw_text: { type: 'STRING', description: 'All legible text on the receipt, including address/area, in reading order' },
  },
  required: ['category', 'line_items', 'raw_text'],
};

const PROMPT = `You are a receipt parser for an Indian expense-splitting app.
Extract the merchant name, the final payable total (after GST, service charge, round-off), the bill date,
a short location (locality/town), a category, every purchased line item with its line total, and the full raw text.
Categories: food = restaurants, cafes, shacks;
drinks = bars, pubs, wine/liquor shops, or bills that are mostly alcohol; fuel = petrol/diesel/CNG pumps and fuel stations;
stay = hotels, Airbnb, homestays, villas; groceries = supermarkets, kirana;
shopping, health (pharmacy/clinic), general = anything else.
Amounts are in Indian Rupees; return plain numbers without currency symbols or commas.
Do not include tax, service charge, discount or round-off rows as line items.
If something is unreadable, use null. Never invent items.`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return json(req, { error: 'method not allowed' }, 405);

  // Require a signed-in user (the platform also verifies the JWT by default).
  const authHeader = req.headers.get('Authorization') ?? '';
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json(req, { error: 'unauthorized' }, 401);

  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) return json(req, { error: 'GEMINI_API_KEY is not configured' }, 500);
  const model = Deno.env.get('GEMINI_MODEL') ?? 'gemini-flash-latest';

  let body: { image_base64?: string; mime_type?: string };
  try {
    body = await req.json();
  } catch {
    return json(req, { error: 'invalid JSON' }, 400);
  }
  const image = body.image_base64?.replace(/^data:[^,]+,/, '');
  const mime = body.mime_type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
  if (!image) return json(req, { error: 'image_base64 is required' }, 400);
  if (image.length > MAX_BASE64_BYTES) return json(req, { error: 'image too large; compress before upload' }, 413);

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: PROMPT }, { inline_data: { mime_type: mime, data: image } }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema },
    }),
  });

  if (!res.ok) {
    console.error('gemini error', res.status, await res.text());
    return json(req, { error: 'receipt parsing failed' }, 502);
  }

  const out = await res.json();
  const text: string | undefined = out?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) return json(req, { error: 'no result from model' }, 502);

  try {
    const parsed = JSON.parse(text);
    return json(req, {
      merchant: typeof parsed.merchant === 'string' ? parsed.merchant.slice(0, 140) : null,
      location: typeof parsed.location === 'string' && parsed.location.trim() ? parsed.location.trim().slice(0, 80) : null,
      total_amount: Number.isFinite(parsed.total_amount) ? parsed.total_amount : null,
      date: /^\d{4}-\d{2}-\d{2}$/.test(parsed.date ?? '') ? parsed.date : null,
      category: CATEGORIES.includes(parsed.category) ? parsed.category : 'general',
      line_items: Array.isArray(parsed.line_items)
        ? parsed.line_items
            .filter((i: { name?: unknown; amount?: unknown }) => typeof i?.name === 'string' && Number.isFinite(i?.amount))
            .slice(0, 100)
            .map((i: { name: string; quantity?: number; amount: number }) => ({
              name: i.name.slice(0, 120),
              quantity: Number.isFinite(i.quantity) ? i.quantity : null,
              amount: i.amount,
            }))
        : [],
      raw_text: typeof parsed.raw_text === 'string' ? parsed.raw_text.slice(0, 20_000) : '',
    });
  } catch {
    return json(req, { error: 'model returned invalid JSON' }, 502);
  }
});
