/* LIVO x Sha7nawy Gate API v2.0 — Cloudflare Worker (Security-Hardened Final)
 * Secrets required in Cloudflare Worker Secrets:
 *   - SHA7NAWY_PUBLIC_KEY       (Authorization header on /payment/create & /payment/confirm — NO Bearer prefix!)
 *   - SHA7NAWY_SECRET_KEY       (Authorization header on /payment/info/{ref} + HMAC-SHA256 webhook verification)
 *   - WEBHOOK_BRIDGE_SECRET     (shared secret checked inside Supabase SECURITY DEFINER RPCs)
 *   - SUPABASE_URL              (e.g. https://nhtwdmmegnfagsfsylng.supabase.co)
 *   - SUPABASE_ANON_KEY         (public anon key — NO service_role key!)
 *   - ALLOWED_ORIGIN            (e.g. https://livo.dkforsteell.workers.dev)
 */

const SHA7NAWY_HOST = "https://gate.sha7nawy.com";

export const ALLOWED_METHODS = new Map([
  ["vf_cash", { label: "Vodafone Cash", instructions: "افتح رسالة التأكيد أو اطلب #9* لإتمام الدفع من فودافون كاش." }],
  ["or_cash", { label: "Orange Cash", instructions: "افتح رسالة التأكيد أو تطبيق Orange Cash لتأكيد عملية الدفع." }],
  ["et_cash", { label: "Etisalat Cash", instructions: "افتح رسالة التأكيد أو اطلب #777* لإتمام الدفع من اتصالات كاش." }]
]);

// Server-enforced package prices (515 EGP / 1,000 diamonds + genuine volume savings)
// NOTE: Official Sha7nawy Gate v2.0 limit (SH-4022) is 5 to 10,000 EGP per transaction.
export const TOPUP_PACKAGES = new Map([
  [100,   52.00],
  [500,   258.00],
  [1000,  515.00],
  [3000,  1515.00],
  [10000, 4944.00]
]);

const ERROR_MESSAGES = {
  "SH-4001": "مفتاح API غير صحيح في بوابة شحناوي جيت.",
  "SH-4002": "حساب شحناوي جيت غير نشط أو المفتاح منتهي.",
  "SH-4010": "بيانات الدفع ناقصة.",
  "SH-4021": "رقم المحفظة المصرية غير صحيح (11 رقماً يبدأ بـ 010/011/012/015).",
  "SH-4022": "قيمة الدفع خارج الحد المسموح في شحناوي جيت (5 إلى 10,000 ج.م للعملية الواحدة).",
  "SH-4030": "تم إلغاء العملية أو انتهت مهلتها.",
  "SH-5000": "خطأ مؤقت لدى مزود المحفظة، يرجى المحاولة بعد قليل."
};

export function normalizeStatus(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (["completed", "transaction.completed", "paid", "success", "succeeded"].includes(s)) return "Completed";
  if (["rejected", "transaction.rejected", "failed", "declined", "cancelled", "canceled", "expired"].includes(s)) return "Rejected";
  return "Pending";
}

function corsHeaders(env, origin) {
  const allowed = env.ALLOWED_ORIGIN || "https://livo.dkforsteell.workers.dev";
  const allowOrigin = origin === allowed ? origin : allowed;
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Vary": "Origin"
  };
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...extraHeaders }
  });
}

function hexToBytes(hex) {
  const clean = String(hex || "").trim().replace(/^sha256=/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function hmacVerifyText(text, sigBytes, cryptoKey) {
  return crypto.subtle.verify("HMAC", cryptoKey, sigBytes, new TextEncoder().encode(text));
}

/**
 * Verify Sha7nawy Gate v2.0 HMAC-SHA256 signature.
 * Official SDK supports raw body AND composite stringToSign: reference|number|amount|method|status
 */
export async function verifySha7nawySignature(data, signatureHeader, secretKey, rawBody = "") {
  if (!secretKey || !signatureHeader) return false;
  const sigBytes = hexToBytes(signatureHeader);
  if (!sigBytes) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secretKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );

  const candidates = [];
  if (rawBody) {
    candidates.push(rawBody);
    candidates.push(rawBody.trim());
  }
  if (data && typeof data === "object") {
    const reference = String(data.reference || data.ref_code || "");
    const number = String(data.number || "");
    const amountRaw = data.amount ?? 0;
    const amountNum = Number(amountRaw) || 0;
    const method = String(data.method || "");
    const status = String(data.status || "");

    candidates.push(`${reference}|${number}|${amountNum}|${method}|${status}`);
    candidates.push(`${reference}|${number}|${amountRaw}|${method}|${status}`);
    candidates.push(`${reference}|${number}|${amountNum.toFixed(2)}|${method}|${status}`);
    candidates.push(JSON.stringify(data));
  }

  for (const c of candidates) {
    if (await hmacVerifyText(c, sigBytes, key)) return true;
  }
  return false;
}

async function supabaseRpc(env, fnName, args, userJwt = null) {
  const headers = {
    "Content-Type": "application/json",
    "apikey": env.SUPABASE_ANON_KEY
  };
  if (userJwt) headers["Authorization"] = `Bearer ${userJwt}`;
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: "POST",
    headers,
    body: JSON.stringify(args)
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  return { ok: res.ok, status: res.status, data };
}

function isValidEgyptPhone(phone) {
  return /^01[0125]\d{8}$/.test(String(phone || "").trim());
}

function readJwtCustomerHints(userJwt) {
  try {
    const parts = String(userJwt || "").split(".");
    if (parts.length !== 3) return {};

    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const claims = JSON.parse(atob(padded));

    const email = String(claims?.email || "").trim();
    const name = String(
      claims?.user_metadata?.full_name ||
      claims?.user_metadata?.name ||
      claims?.user_metadata?.username ||
      (email ? email.split("@")[0] : "")
    ).trim();

    return { email, name, userId: String(claims?.sub || "") };
  } catch {
    return {};
  }
}

async function handleCreatePayment(request, env, headers) {
  const auth = request.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return json({ error: "يجب تسجيل الدخول أولاً." }, 401, headers);
  const userJwt = auth.slice(7).trim();
  if (!userJwt) return json({ error: "يجب تسجيل الدخول أولاً." }, 401, headers);

  let body;
  try { body = await request.json(); } catch { return json({ error: "طلب JSON غير صالح." }, 400, headers); }

  const diamonds = Number(body?.diamonds);
  const method = String(body?.method || "").trim();
  const phone = String(body?.wallet_phone || "").trim();

  if (diamonds === 50000) {
    return json({ error: "باقة 50,000 ماسة (24,205 ج.م) تتجاوز حد العملية الواحدة في شحناوي جيت (10,000 ج.م). استخدم باقات أصغر أو شحناً مجزأً." }, 400, headers);
  }
  if (!TOPUP_PACKAGES.has(diamonds)) {
    return json({ error: "باقة الماسات غير معتمدة." }, 400, headers);
  }
  if (!ALLOWED_METHODS.has(method)) {
    return json({ error: "وسيلة الدفع غير مدعومة." }, 400, headers);
  }
  if (!isValidEgyptPhone(phone)) {
    return json({ error: "أدخل رقم محفظة مصرية صحيح (11 رقماً يبدأ بـ 010/011/012/015)." }, 400, headers);
  }

  const expectedAmount = TOPUP_PACKAGES.get(diamonds);
  if (expectedAmount > 10000) {
    return json({ error: ERROR_MESSAGES["SH-4022"] }, 400, headers);
  }

  const clientOrderRef = `LIVO-${crypto.randomUUID()}`;

  // 1) Create Pending order inside Supabase using USER's JWT (RLS enforced, NO service_role)
  const createRes = await supabaseRpc(env, "livo_create_topup_order", {
    p_order_ref: clientOrderRef,
    p_diamonds: diamonds,
    p_amount_egp: expectedAmount,
    p_method: method,
    p_wallet_phone: phone
  }, userJwt);

  if (!createRes.ok || !createRes.data?.id) {
    return json({ error: createRes.data?.message || "تعذر إنشاء طلب الشحن." }, createRes.status || 500, headers);
  }

  // 2) Call official Sha7nawy Gate v2.0 endpoint: POST /api/v2/payment/create
  //    Authorization header is RAW public_key (no Bearer prefix!)
  const webhookUrl = `${new URL(request.url).origin}/api/sha7nawy/webhook`;
  try {
    const gwRes = await fetch(`${SHA7NAWY_HOST}/api/v2/payment/create`, {
      method: "POST",
      headers: {
        "Authorization": String(env.SHA7NAWY_PUBLIC_KEY || ""),
        "Accept": "application/json",
        "Content-Type": "application/json",
        "X-App-Name": "livo"
      },
      body: JSON.stringify((() => {
        const customer = readJwtCustomerHints(userJwt);
        return {
          order_id: clientOrderRef,
          number: phone,
          amount: expectedAmount,
          method,
          customer_name: customer.name || "LIVO User",
          customer_email: customer.email || "",
          customer_phone: phone,
          description: `LIVO - ${diamonds} diamonds (${clientOrderRef})`,
          webhook_url: webhookUrl,
          metadata: {
            order_id: clientOrderRef,
            livo_order_uuid: createRes.data.id,
            user_id: customer.userId || null,
            diamonds
          }
        };
      })())
    });
    const gwJson = await gwRes.json().catch(() => ({}));
    const code = String(gwJson?.code || "");
    const gwData = gwJson?.data || null;
    const isOk = gwRes.ok && (!!gwJson?.success || code === "SH-2000" || (!!gwData && !gwJson?.error));

    if (!isOk || !gwData) {
      return json({
        order_id: createRes.data.id,
        order_ref: clientOrderRef,
        status: "Rejected",
        code,
        error: ERROR_MESSAGES[code] || gwJson?.message || gwJson?.error || "تعذر الاتصال ببوابة شحناوي جيت حالياً."
      }, 502, headers);
    }

    const providerRef = String(gwData.reference || gwData.ref_code || "").trim();
    if (!providerRef) {
      return json({
        order_id: createRes.data.id,
        order_ref: clientOrderRef,
        status: "Rejected",
        error: "بوابة شحناوي جيت لم تُرجع مرجع دفع صالح."
      }, 502, headers);
    }

    // 3) Bind provider_reference to the newly created Pending order server-side
    //    Protected by WEBHOOK_BRIDGE_SECRET — retries up to 3 times on HTTP OR thrown network errors.
    //    Never falls into the outer catch, so provider_reference + needs_recovery are always returned on failure.
    let attachRes = null;
    let attachErr = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        attachRes = await supabaseRpc(env, "livo_attach_topup_provider_ref", {
          p_bridge_secret: env.WEBHOOK_BRIDGE_SECRET,
          p_order_ref: clientOrderRef,
          p_provider_reference: providerRef
        });
        attachErr = null;
        if (attachRes.ok) break;
      } catch (err) {
        attachRes = null;
        attachErr = err;
      }
      if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 150));
    }

    if (!attachRes?.ok) {
      return json({
        order_id: createRes.data.id,
        order_ref: clientOrderRef,
        provider_reference: providerRef,
        status: "Pending",
        needs_recovery: true,
        error: attachRes?.data?.message || attachErr?.message || "تم إنشاء العملية لدى البوابة لكن تعذر حفظ ربطها مؤقتاً. لا تنشئ طلباً جديداً؛ استخدم استعادة التحقق."
      }, 503, headers);
    }

    const paymentUrl = gwData.payment_url || gwData.redirect_url || null;
    const providerInstructions = gwData.instructions || gwData.message || ALLOWED_METHODS.get(method).instructions;

    return json({
      order_id: createRes.data.id,
      order_ref: clientOrderRef,
      provider_reference: providerRef,
      status: "Pending", // Never credit on create response — webhook or bound server /payment/info only!
      amount_egp: expectedAmount,
      diamonds,
      method,
      payment_url: paymentUrl,
      instructions: providerInstructions
    }, 200, headers);
  } catch (err) {
    return json({
      ok: false,
      order_id: createRes.data.id,
      order_ref: clientOrderRef,
      status: "Unknown",
      needs_recovery: true,
      error: "تعذر تأكيد استجابة بوابة الدفع. لا تنشئ طلباً جديداً قبل التحقق من الطلب الحالي.",
      details: String(err?.message || "Gateway connection error")
    }, 502, headers);
  }
}

async function handleOrderStatus(request, env, headers) {
  const auth = request.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return json({ error: "يجب تسجيل الدخول أولاً." }, 401, headers);
  const userJwt = auth.slice(7).trim();
  if (!userJwt) return json({ error: "يجب تسجيل الدخول أولاً." }, 401, headers);

  const url = new URL(request.url);
  const orderRef = String(url.searchParams.get("order_ref") || "").trim();
  if (!orderRef) return json({ error: "order_ref مطلوب." }, 400, headers);

  const res = await supabaseRpc(env, "livo_get_my_topup_order", { p_order_ref: orderRef }, userJwt);
  if (!res.ok) return json({ error: res.data?.message || "الطلب غير موجود." }, res.status || 404, headers);
  return json(res.data, 200, headers);
}

/**
 * Backup server-side verification using official GET /api/v2/payment/info/{reference}
 * Security guarantees:
 *   1) Authenticates caller with userJwt and loads ONLY the caller's own order via livo_get_my_topup_order.
 *   2) Uses the authoritative provider_reference stored in DB (rejects any mismatched client reference).
 *   3) Verifies returned gateway reference, order_id (when present), amount_egp, and diamonds (when present).
 *   4) Finalizes via livo_finalize_topup_webhook (FOR UPDATE lock + credited_at + UNIQUE constraints).
 *   5) Never uses service_role key.
 */
async function handleVerifyPayment(request, env, headers) {
  const auth = request.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return json({ error: "يجب تسجيل الدخول أولاً." }, 401, headers);
  const userJwt = auth.slice(7).trim();
  if (!userJwt) return json({ error: "يجب تسجيل الدخول أولاً." }, 401, headers);

  let body;
  try { body = await request.json(); } catch { return json({ error: "طلب JSON غير صالح." }, 400, headers); }

  const orderRef = String(body?.order_ref || "").trim();
  const clientRef = String(body?.reference || "").trim();
  if (!orderRef) return json({ error: "order_ref مطلوب." }, 400, headers);

  // 1) Load original order owned by the authenticated user (NO service_role)
  const orderRes = await supabaseRpc(env, "livo_get_my_topup_order", { p_order_ref: orderRef }, userJwt);
  if (!orderRes.ok || !orderRes.data?.order_ref) {
    const status = orderRes.status === 401 || orderRes.status === 403 ? orderRes.status : 404;
    return json({ error: orderRes.data?.message || "الطلب غير موجود أو غير مملوك للمستخدم الحالي." }, status, headers);
  }

  const order = orderRes.data;
  const storedProviderRef = String(order.provider_reference || "").trim();

  // 2) Short-circuit if order is already credited
  if (order.credited_at || order.status === "Completed") {
    return json({
      ok: true,
      status: "Completed",
      credited: false,
      result: {
        status: "already_credited",
        credited: false,
        order_ref: order.order_ref,
        diamonds: Number(order.diamonds)
      }
    }, 200, headers);
  }

  // 3) Enforce strict binding between order_ref and stored provider_reference.
  //    If storedProviderRef is null (e.g. transient DB failure during create-payment),
  //    allow ONE safe recovery path ONLY when clientRef is verified directly against
  //    Sha7nawy Gate to carry exact order_id === order.order_ref, amount_egp, and diamonds.
  const isRecoveryMode = !storedProviderRef;
  if (isRecoveryMode && !clientRef) {
    return json({ error: "لا يوجد مرجع دفع مرتبط بهذا الطلب بعد." }, 409, headers);
  }
  if (!isRecoveryMode && clientRef && clientRef !== storedProviderRef) {
    return json({ error: "مرجع الدفع لا يطابق الطلب الأصلي." }, 403, headers);
  }

  const lookupRef = isRecoveryMode ? clientRef : storedProviderRef;

  // 4) Query Sha7nawy Gate with SHA7NAWY_SECRET_KEY
  const gwRes = await fetch(`${SHA7NAWY_HOST}/api/v2/payment/info/${encodeURIComponent(lookupRef)}`, {
    method: "GET",
    headers: {
      "Authorization": String(env.SHA7NAWY_SECRET_KEY || ""),
      "Accept": "application/json",
      "X-App-Name": "livo"
    }
  });
  const gwJson = await gwRes.json().catch(() => ({}));
  const data = gwJson?.data || null;
  if (!gwRes.ok || !data) {
    return json({ error: gwJson?.message || "تعذر التحقق من حالة الدفع." }, 502, headers);
  }

  // 5) Validate gateway response matches the original order strictly
  const returnedRef = String(data.reference || data.ref_code || "").trim();
  if (!returnedRef || returnedRef !== lookupRef) {
    return json({ error: "مرجع الدفع العائد من البوابة لا يطابق الطلب." }, 409, headers);
  }

  const gwOrderId = String(data.order_id || data.metadata?.order_id || "").trim();
  if (isRecoveryMode && (!gwOrderId || gwOrderId !== order.order_ref)) {
    return json({ error: "تعذر استعادة ربط الطلب: معرّف الطلب في بوابة الدفع غير مطابق أو مفقود." }, 409, headers);
  }
  if (!isRecoveryMode && gwOrderId && gwOrderId !== order.order_ref) {
    return json({ error: "معرّف الطلب في بوابة الدفع لا يطابق الطلب الأصلي." }, 409, headers);
  }

  const status = normalizeStatus(data.status);
  // Official Sha7nawy Gate SDK field is `data.amount` (whole EGP); reject missing/null/invalid explicitly.
  const amountEgp = (data.amount !== undefined && data.amount !== null && data.amount !== "")
    ? Number(data.amount)
    : NaN;
  const orderAmount = Number(order.amount_egp);
  if (!Number.isFinite(amountEgp) || amountEgp <= 0 || Math.abs(amountEgp - orderAmount) > 0.001) {
    return json({ error: "مبلغ الدفع العائد من البوابة لا يطابق قيمة الطلب." }, 409, headers);
  }

  const orderDiamonds = Number(order.diamonds);
  const gwDiamonds = (data.metadata?.diamonds !== undefined && data.metadata?.diamonds !== null)
    ? Number(data.metadata.diamonds)
    : null;
  if (gwDiamonds !== null && (!Number.isFinite(gwDiamonds) || gwDiamonds !== orderDiamonds)) {
    return json({ error: "عدد الماسات في بيانات الدفع لا يطابق الطلب." }, 409, headers);
  }

  // 5b) In recovery mode, persist the gateway-verified provider_reference atomically first
  if (isRecoveryMode) {
    const recoverRes = await supabaseRpc(env, "livo_attach_topup_provider_ref", {
      p_bridge_secret: env.WEBHOOK_BRIDGE_SECRET,
      p_order_ref: order.order_ref,
      p_provider_reference: returnedRef
    });
    if (!recoverRes.ok) {
      return json({ error: recoverRes.data?.message || "تعذر استعادة ربط مرجع الدفع بالطلب." }, recoverRes.status || 500, headers);
    }
  }

  // Do not spam sha7nawy_webhook_events with repeated Pending polls
  if (status === "Pending") {
    return json({
      ok: true,
      status: "Pending",
      credited: false,
      recovered: isRecoveryMode,
      order_ref: order.order_ref,
      provider_reference: returnedRef
    }, 200, headers);
  }

  // 6) Finalize atomically in Supabase (bridge secret + FOR UPDATE + credited_at + UNIQUE constraints)
  const deliveryId = `poll-${returnedRef}-${status}`;
  const rpcRes = await supabaseRpc(env, "livo_finalize_topup_webhook", {
    p_bridge_secret: env.WEBHOOK_BRIDGE_SECRET,
    p_delivery_id: deliveryId,
    p_order_ref: order.order_ref,
    p_provider_reference: returnedRef,
    p_status: status,
    p_amount_egp: amountEgp,
    p_diamonds: orderDiamonds,
    p_user_id: data.metadata?.user_id || null,
    p_raw_payload: gwJson
  });

  if (!rpcRes.ok) {
    return json({ error: rpcRes.data?.message || "فشل تحديث الطلب في قاعدة البيانات." }, rpcRes.status || 500, headers);
  }

  return json({ ok: true, status, result: rpcRes.data }, 200, headers);
}

async function handleWebhook(request, env) {
  const rawBody = await request.text();
  let body;
  try { body = JSON.parse(rawBody); } catch {
    return json({ ok: false, message: "Invalid JSON" }, 400);
  }

  const data = (body?.data && typeof body.data === "object") ? body.data : body;
  const event = String(body?.event || request.headers.get("X-Sha7nawy-Event") || "");
  const signature =
    request.headers.get("X-Sha7nawy-Signature-256") ||
    request.headers.get("x-sha7nawy-signature-256") ||
    request.headers.get("X-Sha7nawy-Signature") ||
    "";

  const valid = await verifySha7nawySignature(data, signature, env.SHA7NAWY_SECRET_KEY, rawBody);
  if (!valid) {
    return json({ ok: false, message: "Invalid signature" }, 401);
  }

  const providerRef = String(data?.reference || data?.ref_code || "").trim();
  const orderRef = String(data?.order_id || data?.metadata?.order_id || "").trim();
  const status = normalizeStatus(
    event === "transaction.completed"
      ? "completed"
      : event === "transaction.rejected"
        ? "rejected"
        : data?.status
  );
  // Official Sha7nawy Gate SDK field is `data.amount` (whole EGP); reject missing/null/invalid explicitly.
  const amountEgp = (data?.amount !== undefined && data?.amount !== null && data?.amount !== "")
    ? Number(data.amount)
    : NaN;
  const deliveryId = String(
    request.headers.get("X-Sha7nawy-Delivery-Id") ||
    request.headers.get("X-Delivery-Id") ||
    body?.delivery_id ||
    `${providerRef}:${status}`
  ).trim();

  if (!orderRef || !providerRef || !Number.isFinite(amountEgp) || amountEgp <= 0) {
    return json({ ok: false, message: "Missing or invalid required webhook fields" }, 400);
  }

  const rpcRes = await supabaseRpc(env, "livo_finalize_topup_webhook", {
    p_bridge_secret: env.WEBHOOK_BRIDGE_SECRET,
    p_delivery_id: deliveryId,
    p_order_ref: orderRef,
    p_provider_reference: providerRef,
    p_status: status,
    p_amount_egp: amountEgp,
    p_diamonds: (data?.metadata?.diamonds !== undefined && data?.metadata?.diamonds !== null)
      ? Number(data.metadata.diamonds)
      : null,
    p_user_id: data?.metadata?.user_id || null,
    p_raw_payload: body
  });

  if (!rpcRes.ok) {
    return json({ ok: false, message: rpcRes.data?.message || "Database verification failed" }, rpcRes.status || 500);
  }

  return json({ ok: true, status: status.toLowerCase(), result: rpcRes.data }, 200);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const headers = corsHeaders(env, origin);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === "/api/sha7nawy/create-payment" && request.method === "POST") {
      return handleCreatePayment(request, env, headers);
    }
    if (url.pathname === "/api/sha7nawy/order-status" && request.method === "GET") {
      return handleOrderStatus(request, env, headers);
    }
    if (url.pathname === "/api/sha7nawy/verify-payment" && request.method === "POST") {
      return handleVerifyPayment(request, env, headers);
    }
    if (url.pathname === "/api/sha7nawy/webhook" && request.method === "POST") {
      return handleWebhook(request, env);
    }

    if (env.ASSETS?.fetch) return env.ASSETS.fetch(request);
    return json({ error: "Not found" }, 404, headers);
  }
};