
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store'
  }
});

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'content-type'
};

const withCors = (response) => {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsHeaders)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    headers
  });
};

const round2 = (n) =>
  Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const inr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;

function buildFinance(input) {
  const marginCapital = Number(input.marginCapital);

  if (!Number.isFinite(marginCapital) ||
      marginCapital <= 0 ||
      marginCapital > 10000000) {
    throw new Error('Enter a valid margin capital amount greater than ₹0.');
  }

  const projectCost = marginCapital / 0.10;
  const baseLoan = projectCost * 0.90;

  let scheme = null;

  if (projectCost < 140000) {
    scheme = {
      id: 'micro-finance',
      name: 'Micro Finance Scheme (indicative)',
      rate: 0.065,
      rateLabel: '6.5% p.a.',
      tenureMonths: 36,
      moratoriumMonths: 3,
      cap: 125000
    };
  } else if (projectCost <= 5000000) {
    scheme = {
      id: 'term-loan',
      name: 'Term Loan Scheme (indicative)',
      rate: 0.08,
      rateLabel: '8% p.a.',
      tenureMonths: 84,
      moratoriumMonths: 6,
      cap: 4500000
    };
  }

  if (!scheme) {
    return {
      eligible: false,
      marginCapital,
      projectCost,
      baseLoan,
      message: 'No configured scheme band matches a project cost above ₹50 lakh. Contact the channelizing agency.'
    };
  }

  const approvedLoanEstimate = Math.min(baseLoan, scheme.cap);
  const additionalContribution = Math.max(
    0,
    projectCost - marginCapital - approvedLoanEstimate
  );

  const quarters = Math.round(scheme.tenureMonths / 3);
  const graceQuarters = Math.round(scheme.moratoriumMonths / 3);
  const repayQuarters = Math.max(1, quarters - graceQuarters);
  const quarterlyRate = scheme.rate / 4;

  const quarterlyInstallment = quarterlyRate === 0
    ? approvedLoanEstimate / repayQuarters
    : approvedLoanEstimate * quarterlyRate /
      (1 - Math.pow(1 + quarterlyRate, -repayQuarters));

  let outstanding = approvedLoanEstimate;
  const schedule = [];

  for (let q = 1; q <= quarters; q++) {
    const interest = outstanding * quarterlyRate;
    let payment = interest;
    let principalPaid = 0;
    let phase = 'Moratorium: interest-only assumption';

    if (q > graceQuarters) {
      phase = 'Regular quarterly instalment';
      payment = Math.min(outstanding + interest, quarterlyInstallment);
      principalPaid = Math.max(0, payment - interest);
      outstanding = Math.max(0, outstanding - principalPaid);
    }

    schedule.push({
      quarter: q,
      phase,
      payment: round2(payment),
      interest: round2(interest),
      principal: round2(principalPaid),
      outstanding: round2(outstanding)
    });
  }

  return {
    eligible: true,
    currency: 'INR',
    marginCapital: round2(marginCapital),
    projectCost: round2(projectCost),
    baseLoan: round2(baseLoan),
    approvedLoanEstimate: round2(approvedLoanEstimate),
    additionalContribution: round2(additionalContribution),
    scheme,
    quarterlyInstallment: round2(quarterlyInstallment),
    schedule,
    notes: [
      'All scheme parameters are taken from the project brief and are indicative, not an official sanction or lender offer.',
      'The model assumes interest-only payments during the moratorium and quarterly repayments afterwards. Confirm compounding, repayment frequency, fees and moratorium treatment with the channelizing agency.',
      additionalContribution > 0
        ? `The scheme cap creates an estimated additional contribution of ${inr(additionalContribution)} beyond the entered margin.`
        : 'The entered margin and estimated loan cover the modelled project cost under the 10%/90% assumption.'
    ]
  };
}

async function handleMarket(body) {
  const lat = Number(body.lat);
  const lon = Number(body.lon);

  const radiusKm = Math.min(
    10,
    Math.max(1, Number(body.radiusKm) || 5)
  );

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180
  ) {
    throw new Error(
      'A valid map latitude and longitude are required for competitor discovery.'
    );
  }

  const radius = Math.round(radiusKm * 1000);

  const query = `[out:json][timeout:20];(node(around:${radius},${lat},${lon})[shop];way(around:${radius},${lat},${lon})[shop];relation(around:${radius},${lat},${lon})[shop];node(around:${radius},${lat},${lon})[amenity~"restaurant|cafe|bank|clinic|pharmacy|marketplace"];way(around:${radius},${lat},${lon})[amenity~"restaurant|cafe|bank|clinic|pharmacy|marketplace"];);out center tags;`;

  const response = await fetch(
    'https://overpass-api.de/api/interpreter',
    {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded;charset=UTF-8'
      },
      body: new URLSearchParams({ data: query }),
      signal: AbortSignal.timeout(25000)
    }
  );

  if (!response.ok) {
    throw new Error('OpenStreetMap Overpass is temporarily unavailable.');
  }

  const payload = await response.json();

  const places = (payload.elements || []).map((e) => {
    const tags = e.tags || {};
    const point = e.center || e;

    return {
      id: `${e.type}/${e.id}`,
      name: tags.name || tags.brand || 'Unnamed mapped place',
      category: tags.shop || tags.amenity || 'business',
      lat: point.lat,
      lon: point.lon,
      address: [
        tags['addr:street'],
        tags['addr:city']
      ].filter(Boolean).join(', ')
    };
  });

  return {
    radiusKm,
    count: places.length,
    places,
    source: 'OpenStreetMap contributors via Overpass API',
    disclaimer: 'This is a discovery aid, not a complete competitor census. OpenStreetMap coverage varies by village; missing map entries do not prove that a competitor does not exist. Verify locally before making a business or lending decision.'
  };
}

async function handleChat(body) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    const error = new Error(
      'Gemini AI is not configured. Add GEMINI_API_KEY in Vercel Environment Variables.'
    );
    error.status = 503;
    throw error;
  }

  const message = String(body.message || '').trim().slice(0, 3000);

  if (!message) {
    throw new Error('Please enter a question.');
  }

  const profile =
    body.profile && typeof body.profile === 'object'
      ? body.profile
      : {};

  const history = Array.isArray(body.history)
    ? body.history.slice(-8).map((m) => ({
        role: m.sender === 'user' ? 'user' : 'model',
        parts: [{
          text: String(m.text || '').slice(0, 1500)
        }]
      }))
    : [];

  const instructions = `You are DISHA, an AI business-advisory assistant for rural and semi-urban micro-entrepreneurs in India.

Use simple, respectful language and answer in the user's selected language when possible.

Session facts (treat as user-provided, not independently verified):
${JSON.stringify(profile)}

The supplied DISHA project brief describes these indicative scheme assumptions:

Micro Finance:
- Project cost up to ₹1.40 lakh
- Up to 90% funding capped at ₹1.25 lakh
- 6.5% annual interest
- 3-year tenure
- 3-month moratorium

Term Loan:
- Project cost ₹1.40 lakh to ₹50 lakh
- Up to 90% funding capped at ₹45 lakh
- 8% annual interest
- 7-year tenure
- 6-month moratorium

These are project-brief assumptions, not verified current official terms.

Never invent government eligibility, mandatory documents, bank rules, interest terms, subsidy, collateral rules, local population, competitors, prices or approval chances.

Clearly label estimates and assumptions.

For local market questions, explain that verified local data is needed and that map listings may be incomplete.

If asked about official loan conditions, tell the user to confirm with the relevant State Channelizing Agency or lender. Do not claim loan sanction.

Do not present yourself as a government authority, bank, lawyer or financial advisor.

For financial questions, explain calculations transparently and distinguish project-brief assumptions from official policy.

If facts are missing, ask one concise question.`;

  const apiResponse = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: instructions }]
        },
        contents: [
          ...history,
          {
            role: 'user',
            parts: [{ text: message }]
          }
        ],
        generationConfig: {
          maxOutputTokens: 700,
          temperature: 0.4
        }
      }),
      signal: AbortSignal.timeout(30000)
    }
  );

  const data = await apiResponse.json();

  if (!apiResponse.ok) {
    const error = new Error(
      data.error?.message || 'Gemini AI request failed.'
    );
    error.status = 502;
    throw error;
  }

  const answer = (data.candidates || [])
    .flatMap((c) => c.content?.parts || [])
    .map((p) => p.text || '')
    .join('\n')
    .trim();

  return {
    answer: answer || 'I could not generate an answer. Please try again.'
  };
}

// Vercel Node.js Serverless Function handler

async function readBody(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }

  let raw = '';

  for await (const chunk of req) {
    raw += chunk;

    if (raw.length > 100000) {
      throw new Error('Request body is too large.');
    }
  }

  return raw ? JSON.parse(raw) : {};
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader(
    'Access-Control-Allow-Methods',
    'GET,POST,OPTIONS'
  );
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type'
  );

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const url = new URL(
    req.url || '/',
    `https://${req.headers.host || 'localhost'}`
  );

  const route =
    url.searchParams.get('route') || url.pathname;

  if (
    req.method === 'GET' &&
    (route === '/api/health' || url.pathname === '/api/index')
  ) {
    return res.status(200).json({
      status: 'ok',
      app: 'DISHA',
      api: 'ready',
      chatConfigured: Boolean(process.env.GEMINI_API_KEY),
      aiProvider: 'Gemini'
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({
      error: 'Method not allowed.'
    });
  }

  try {
    const body = await readBody(req);
    let result;

    if (route === '/api/finance') {
      result = buildFinance(body);
    } else if (route === '/api/market') {
      result = await handleMarket(body);
    } else if (route === '/api/chat') {
      result = await handleChat(body);
    } else {
      return res.status(404).json({
        error: 'Route not found.'
      });
    }

    return res.status(200).json(result);

  } catch (error) {
    const status = Number.isInteger(error.status)
      ? error.status
      : 400;

    return res.status(status).json({
      error: error.message || 'Unexpected server error.'
    });
  }
}
