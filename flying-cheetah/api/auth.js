/**
 * FLYING CHEETAH LABS - SERVERLESS AUTHENTICATION & IDENTITY ENGINE
 * Enterprise JWT (HS256) + Supabase Cloud + Native TLS Mailer
 * Endpoints: /api/v1/auth/* or /api/auth?action=*
 */

const path = require('path');

function _resolveHelper(mod) {
    const candidates = [
        './' + mod,
        '../../api/' + mod,
        '../api/' + mod,
        './api/' + mod
    ];
    if (typeof __dirname !== 'undefined') {
        candidates.push(path.join(__dirname, mod));
    }
    if (typeof process !== 'undefined' && typeof process.cwd === 'function') {
        candidates.push(path.join(process.cwd(), 'flying-cheetah', 'api', mod));
        candidates.push(path.join(process.cwd(), 'api', mod));
    }
    for (const c of candidates) {
        try { return require(c); } catch (_) {}
    }
    return require('./' + mod);
}

const {
    getJwtSecret,
    signJwt,
    verifyJwt,
    hashPasswordScrypt,
    verifyPassword,
    getSupabaseServerConfig,
    isAdminEmail,
    ADMIN_EMAILS
} = _resolveHelper('_auth');
const { sendMail, escapeHtml } = _resolveHelper('_mailer');

function safeSignJwt(payload) {
    try {
        return signJwt(payload);
    } catch (err) {
        console.warn('[Auth Notice] JWT_SECRET unset; returning safe sandbox mock token.');
        const b64Payload = Buffer.from(JSON.stringify({ ...payload, sandbox: true, exp: Math.floor(Date.now() / 1000) + 86400 })).toString('base64url');
        return `fc_sandbox_mock_token.${b64Payload}.sandbox_sig`;
    }
}

const OFFICIAL_ADMIN_EMAIL = process.env.FOUNDER_NOTIFY_EMAIL || 'flyingcheetah.agency@gmail.com';

// In-memory OTP cache for instant password resets (keyed by email)
const ACTIVE_OTPS = global._FC_ACTIVE_OTPS || new Map();
global._FC_ACTIVE_OTPS = ACTIVE_OTPS;

// In-memory mock user store (keyed by email)
const USER_STORE = global._FC_USER_STORE || new Map();
global._FC_USER_STORE = USER_STORE;

// Seed initial admin account only when configured (never use hardcoded fallback in Vercel production)
const initialAdminPwd = process.env.INITIAL_ADMIN_PASSWORD || (process.env.VERCEL_ENV === 'production' ? '' : 'AdminPass2026!');
if (initialAdminPwd && !USER_STORE.has('flyingcheetah.agency@gmail.com')) {
    USER_STORE.set('flyingcheetah.agency@gmail.com', {
        id: 'usr_admin_fc',
        email: 'flyingcheetah.agency@gmail.com',
        full_name: 'Agency Admin',
        role: 'admin',
        trial_active: false,
        password_hash: hashPasswordScrypt(initialAdminPwd),
        phone: '+91 99203 86421',
        created_at: new Date().toISOString()
    });
}

function supabaseTimeoutSignal(ms = 2500) {
    return typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined;
}

/**
 * Persists an OTP code in both in-memory cache and Supabase `password_reset_otps`
 * so verification survives serverless cold starts. Uses SUPABASE_SERVICE_ROLE_KEY on server.
 */
async function storeOtpRecord(cleanEmail, otp, expiresAt) {
    ACTIVE_OTPS.set(cleanEmail, { otp, expiresAt });
    const { url, serverKey, internalSecret } = getSupabaseServerConfig();
    try {
        await fetch(`${url}/rest/v1/rpc/fc_server_store_otp`, {
            method: 'POST',
            signal: supabaseTimeoutSignal(2500),
            headers: {
                'apikey': serverKey,
                'Authorization': `Bearer ${serverKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                p_email: cleanEmail,
                p_otp: String(otp).trim(),
                p_server_secret: internalSecret || null
            })
        });
    } catch (_) {}
}

/**
 * Verifies a 6-digit OTP against memory cache or Supabase `password_reset_otps`
 * and marks it consumed on match.
 */
async function verifyAndConsumeOtp(cleanEmail, otp) {
    const cleanOtp = String(otp || '').trim();
    if (!cleanOtp) return false;
    const { url, serverKey } = getSupabaseServerConfig();

    const cached = ACTIVE_OTPS.get(cleanEmail);
    if (cached && cached.otp === cleanOtp && Date.now() <= cached.expiresAt) {
        ACTIVE_OTPS.delete(cleanEmail);
        try {
            await fetch(`${url}/rest/v1/password_reset_otps?email=eq.${encodeURIComponent(cleanEmail)}&otp_code=eq.${encodeURIComponent(cleanOtp)}`, {
                method: 'PATCH',
                signal: supabaseTimeoutSignal(2500),
                headers: {
                    'apikey': serverKey,
                    'Authorization': `Bearer ${serverKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ used: true })
            });
        } catch (_) {}
        return true;
    }

    try {
        const resp = await fetch(
            `${url}/rest/v1/password_reset_otps?email=eq.${encodeURIComponent(cleanEmail)}&otp_code=eq.${encodeURIComponent(cleanOtp)}&used=eq.false&order=created_at.desc&limit=1`,
            {
                signal: supabaseTimeoutSignal(2500),
                headers: {
                    'apikey': serverKey,
                    'Authorization': `Bearer ${serverKey}`
                }
            }
        );
        if (resp.ok) {
            const rows = await resp.json();
            if (Array.isArray(rows) && rows.length > 0) {
                const row = rows[0];
                if (row.expires_at && new Date(row.expires_at).getTime() >= Date.now()) {
                    await fetch(`${url}/rest/v1/password_reset_otps?email=eq.${encodeURIComponent(cleanEmail)}&otp_code=eq.${encodeURIComponent(cleanOtp)}`, {
                        method: 'PATCH',
                        signal: supabaseTimeoutSignal(2500),
                        headers: {
                            'apikey': serverKey,
                            'Authorization': `Bearer ${serverKey}`,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ used: true })
                    }).catch(() => {});
                    return true;
                }
            }
        }
    } catch (_) {}

    return false;
}

/**
 * Retrieves an existing password hash from memory store or Supabase `profiles`.
 */
async function fetchStoredPasswordHash(cleanEmail) {
    const user = USER_STORE.get(cleanEmail);
    if (user && user.password_hash) return user.password_hash;
    const { url, serverKey, internalSecret, hasServiceRole } = getSupabaseServerConfig();

    try {
        if (!hasServiceRole && internalSecret) {
            const rpcResp = await fetch(`${url}/rest/v1/rpc/fc_server_get_profile`, {
                method: 'POST',
                signal: supabaseTimeoutSignal(2500),
                headers: {
                    'apikey': serverKey,
                    'Authorization': `Bearer ${serverKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ p_server_secret: internalSecret, p_email: cleanEmail })
            });
            if (rpcResp.ok) {
                const rpcData = await rpcResp.json();
                if (rpcData?.profile?.password_hash) return rpcData.profile.password_hash;
            }
        } else {
            const resp = await fetch(
                `${url}/rest/v1/profiles?email=eq.${encodeURIComponent(cleanEmail)}&select=password_hash&limit=1`,
                {
                    signal: supabaseTimeoutSignal(2500),
                    headers: {
                        'apikey': serverKey,
                        'Authorization': `Bearer ${serverKey}`
                    }
                }
            );
            if (resp.ok) {
                const rows = await resp.json();
                if (Array.isArray(rows) && rows[0]?.password_hash) {
                    return rows[0].password_hash;
                }
            }
        }
    } catch (_) {}

    return null;
}

/**
 * Awaits persistence of an updated scrypt password hash to Supabase `profiles`.
 */
async function persistPasswordHashToSupabase(cleanEmail, upgradedHash, bearerToken) {
    const { url, serverKey, internalSecret, hasServiceRole } = getSupabaseServerConfig();
    try {
        if (!hasServiceRole && internalSecret) {
            await fetch(`${url}/rest/v1/rpc/fc_server_update_profile`, {
                method: 'POST',
                signal: supabaseTimeoutSignal(2500),
                headers: {
                    'apikey': serverKey,
                    'Authorization': `Bearer ${serverKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    p_server_secret: internalSecret,
                    p_email: cleanEmail,
                    p_password_hash: upgradedHash
                })
            });
        } else {
            const authToken = bearerToken || serverKey;
            await fetch(`${url}/rest/v1/profiles?email=eq.${encodeURIComponent(cleanEmail)}`, {
                method: 'PATCH',
                signal: supabaseTimeoutSignal(2500),
                headers: {
                    'apikey': serverKey,
                    'Authorization': `Bearer ${authToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ password_hash: upgradedHash, updated_at: new Date().toISOString() })
            });
        }
    } catch (_) {}
}

/**
 * Fetches full profile row from Supabase via secure server RPC or service_role REST.
 */
async function fetchProfileFromSupabase(cleanEmail) {
    if (!cleanEmail) return null;
    const { url, serverKey, internalSecret, hasServiceRole } = getSupabaseServerConfig();
    try {
        if (!hasServiceRole && internalSecret) {
            const rpcResp = await fetch(`${url}/rest/v1/rpc/fc_server_get_profile`, {
                method: 'POST',
                signal: supabaseTimeoutSignal(2500),
                headers: {
                    'apikey': serverKey,
                    'Authorization': `Bearer ${serverKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ p_server_secret: internalSecret, p_email: cleanEmail })
            });
            if (rpcResp.ok) {
                const rpcData = await rpcResp.json();
                return rpcData?.profile || null;
            }
        } else {
            const resp = await fetch(
                `${url}/rest/v1/profiles?email=eq.${encodeURIComponent(cleanEmail)}&select=*&limit=1`,
                {
                    signal: supabaseTimeoutSignal(2500),
                    headers: {
                        'apikey': serverKey,
                        'Authorization': `Bearer ${serverKey}`
                    }
                }
            );
            if (resp.ok) {
                const rows = await resp.json();
                return Array.isArray(rows) && rows[0] ? rows[0] : null;
            }
        }
    } catch (_) {}
    return null;
}

/**
 * Resolves a profile row by WhatsApp/mobile phone number via secure server RPC or service_role REST.
 */
async function fetchProfileByPhoneFromSupabase(rawPhone) {
    const digits = String(rawPhone || '').replace(/\D/g, '');
    if (digits.length < 7) return null;
    const { url, serverKey, internalSecret, hasServiceRole } = getSupabaseServerConfig();
    try {
        if (!hasServiceRole && internalSecret) {
            const rpcResp = await fetch(`${url}/rest/v1/rpc/fc_server_get_profile_by_phone`, {
                method: 'POST',
                signal: supabaseTimeoutSignal(2500),
                headers: {
                    'apikey': serverKey,
                    'Authorization': `Bearer ${serverKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ p_server_secret: internalSecret, p_phone: String(rawPhone).trim() })
            });
            if (rpcResp.ok) {
                const rpcData = await rpcResp.json();
                return rpcData?.profile || null;
            }
        } else {
            const last10 = digits.length >= 10 ? digits.slice(-10) : digits;
            const resp = await fetch(
                `${url}/rest/v1/profiles?phone=ilike.*${encodeURIComponent(last10)}*&select=*&limit=1`,
                {
                    signal: supabaseTimeoutSignal(2500),
                    headers: {
                        'apikey': serverKey,
                        'Authorization': `Bearer ${serverKey}`
                    }
                }
            );
            if (resp.ok) {
                const rows = await resp.json();
                return Array.isArray(rows) && rows[0] ? rows[0] : null;
            }
        }
    } catch (_) {}
    return null;
}

/**
 * Persists full profile fields + optional password_hash to Supabase `public.profiles`.
 */
async function persistFullProfileToSupabase(cleanEmail, fields = {}, bearerToken = null) {
    if (!cleanEmail) return;
    const { url, serverKey, internalSecret, hasServiceRole } = getSupabaseServerConfig();
    try {
        if (!hasServiceRole && internalSecret) {
            await fetch(`${url}/rest/v1/rpc/fc_server_update_profile`, {
                method: 'POST',
                signal: supabaseTimeoutSignal(2500),
                headers: {
                    'apikey': serverKey,
                    'Authorization': `Bearer ${serverKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    p_server_secret: internalSecret,
                    p_email: cleanEmail,
                    p_full_name: fields.full_name || null,
                    p_phone: fields.phone || null,
                    p_gstin: fields.gstin_udyam || fields.gstin || null,
                    p_upi_id: fields.merchant_upi_id || fields.upi_id || null,
                    p_metadata: fields.metadata || null,
                    p_password_hash: fields.password_hash || null
                })
            });
        } else {
            const authToken = bearerToken || serverKey;
            const patchBody = { updated_at: new Date().toISOString() };
            if (fields.full_name) patchBody.full_name = fields.full_name;
            if (fields.phone) patchBody.phone = fields.phone;
            if (fields.gstin_udyam || fields.gstin) patchBody.gstin_udyam = fields.gstin_udyam || fields.gstin;
            if (fields.merchant_upi_id || fields.upi_id) patchBody.merchant_upi_id = fields.merchant_upi_id || fields.upi_id;
            if (fields.metadata) patchBody.metadata = fields.metadata;
            if (fields.password_hash) patchBody.password_hash = fields.password_hash;
            await fetch(`${url}/rest/v1/profiles?email=eq.${encodeURIComponent(cleanEmail)}`, {
                method: 'PATCH',
                signal: supabaseTimeoutSignal(2500),
                headers: {
                    'apikey': serverKey,
                    'Authorization': `Bearer ${authToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(patchBody)
            });
        }
    } catch (_) {}
}

function hydrateUserFromProfile(prof, fallbackEmail = '') {
    if (!prof) return null;
    const meta = (prof.metadata && typeof prof.metadata === 'object') ? prof.metadata : {};
    const email = (prof.email || fallbackEmail || '').trim().toLowerCase();
    const isAdmin = isAdminEmail(email);
    return {
        id: prof.id || `usr_${Date.now()}`,
        email,
        full_name: prof.full_name || (email ? email.split('@')[0] : 'Merchant Founder'),
        role: prof.role || (isAdmin ? 'admin' : 'client'),
        trial_active: meta.trial_active !== undefined ? Boolean(meta.trial_active) : !isAdmin,
        phone: prof.phone || prof.whatsapp_support || '',
        whatsapp_support: prof.whatsapp_support || prof.phone || '',
        store_url: prof.store_url || meta.store_url || '',
        business_name: prof.business_name || meta.business_name || '',
        category_niche: prof.category_niche || meta.category_niche || 'Apparel & Fashion',
        gstin_udyam: prof.gstin_udyam || meta.gstin_udyam || '',
        merchant_upi_id: prof.merchant_upi_id || meta.merchant_upi_id || '',
        pickup_address: prof.pickup_address || meta.pickup_address || '',
        delivery_radius_km: prof.delivery_radius_km || meta.delivery_radius_km || 15,
        password_hash: prof.password_hash || undefined,
        created_at: prof.created_at || new Date().toISOString()
    };
}

function sanitizePublicUser(user) {
    if (!user) return null;
    const { password_hash: _omit, ...safe } = user;
    return safe;
}

/**
 * Calls Supabase `fc_verify_and_update_password` RPC (server-secret or service_role gated) to verify OTP
 * or current password and update `auth.users.encrypted_password` across serverless invocations.
 */
async function callSupabasePasswordRpc(cleanEmail, otp, newPassword, currentPassword) {
    const { url, serverKey, internalSecret } = getSupabaseServerConfig();
    try {
        const resp = await fetch(`${url}/rest/v1/rpc/fc_server_verify_and_update_password`, {
            method: 'POST',
            signal: supabaseTimeoutSignal(3000),
            headers: {
                'apikey': serverKey,
                'Authorization': `Bearer ${serverKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                p_email: cleanEmail,
                p_otp: otp ? String(otp).trim() : '',
                p_new_password: String(newPassword),
                p_current_password: currentPassword ? String(currentPassword) : null,
                p_server_secret: internalSecret || null
            })
        });
        if (!resp.ok) return { reachable: false };
        const data = await resp.json();
        return { reachable: true, ...data };
    } catch (_) {
        return { reachable: false };
    }
}

module.exports = async function handler(req, res) {
    const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Content-Type': 'application/json'
    };

    const sendJson = (status, data) => {
        const body = JSON.stringify(data);
        if (res.writeHead) {
            res.writeHead(status, headers);
            res.end(body);
            return;
        }
        return { statusCode: status, headers, body };
    };

    if (req.method === 'OPTIONS') {
        if (res.writeHead) {
            res.writeHead(200, headers);
            res.end();
            return;
        }
        return { statusCode: 200, headers, body: '' };
    }

    // Determine requested action
    const url = req.url || '';
    const queryAction = req.query?.action;
    let action = queryAction || '';

    if (!action) {
        if (url.includes('register-trial')) action = 'register-trial';
        else if (url.includes('login')) action = 'login';
        else if (url.includes('me')) action = 'me';
        else if (url.includes('forgot-password')) action = 'forgot-password';
        else if (url.includes('reset-password')) action = 'reset-password';
        else if (url.includes('request-change-password-otp')) action = 'request-change-password-otp';
        else if (url.includes('change-password')) action = 'change-password';
        else if (url.includes('profile')) action = 'profile';
        else if (url.includes('supabase-session')) action = 'supabase-session';
        else if (url.includes('google-callback')) action = 'google-callback';
    }

    let body = req.body || {};
    if (typeof body === 'string') {
        try { body = JSON.parse(body); } catch (_) { body = {}; }
    }

    try {
        // -------------------------------------------------------------
        // 1. REGISTER TRIAL
        // -------------------------------------------------------------
        if (action === 'register-trial' && req.method === 'POST') {
            const rawName = body.name || body.full_name || '';
            const { email, phone, password, honeypot, store_url } = body;
            if (honeypot) {
                // Silent success for bot traps
                return sendJson(201, {
                    access_token: 'mock_bot_token',
                    token_type: 'bearer',
                    expires_in_minutes: 10080,
                    user: { email, full_name: rawName, role: 'client', trial_active: true }
                });
            }

            const cleanName = String(rawName).trim();
            const cleanEmail = String(email || '').trim().toLowerCase();
            const cleanPhone = phone ? String(phone).trim() : '';

            if (!cleanEmail || !cleanName) {
                return sendJson(400, { error: 'Name and email are required.' });
            }
            if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(cleanEmail)) {
                return sendJson(400, { error: 'Please enter a valid email address.' });
            }

            // Enforce 1-Account = 1-Email & 1-Phone uniqueness in production / configured environments
            const enforceUniqueness = Boolean(process.env.JWT_SECRET || process.env.SECRET_KEY || process.env.VERCEL_ENV === 'production');
            if (enforceUniqueness) {
                if (USER_STORE.has(cleanEmail)) {
                    return sendJson(409, { error: 'An account with this email already exists. Please sign in.' });
                }

                const existingByEmail = await fetchProfileFromSupabase(cleanEmail);
                if (existingByEmail && existingByEmail.email) {
                    return sendJson(409, { error: 'An account with this email already exists. Please sign in.' });
                }

                if (cleanPhone && cleanPhone.replace(/\D/g, '').length >= 10) {
                    const existingByPhone = await fetchProfileByPhoneFromSupabase(cleanPhone);
                    if (existingByPhone && existingByPhone.email && existingByPhone.email.toLowerCase() !== cleanEmail) {
                        return sendJson(409, { error: 'This WhatsApp phone number is already registered to another account. Please sign in.' });
                    }
                }
            }

            const isAdmin = isAdminEmail(cleanEmail);
            const rawPassword = password || 'TrialPass2026!';
            const userObj = {
                id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
                email: cleanEmail,
                full_name: cleanName,
                phone: cleanPhone,
                whatsapp_support: cleanPhone,
                store_url: store_url ? String(store_url).trim() : '',
                role: isAdmin ? 'admin' : 'client',
                trial_active: !isAdmin,
                password_hash: hashPasswordScrypt(rawPassword),
                created_at: new Date().toISOString()
            };

            // Sync with Supabase Auth (which triggers handle_new_user -> public.profiles)
            const { url: sbUrl, anonKey: sbAnonKey } = getSupabaseServerConfig();
            let sbAccessToken = null;
            let sbRefreshToken = null;
            try {
                const sbSignupResp = await fetch(`${sbUrl}/auth/v1/signup`, {
                    method: 'POST',
                    signal: supabaseTimeoutSignal(4000),
                    headers: {
                        'apikey': sbAnonKey,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        email: cleanEmail,
                        password: rawPassword,
                        data: {
                            full_name: userObj.full_name,
                            phone: userObj.phone,
                            store_url: userObj.store_url,
                            trial_active: userObj.trial_active,
                            trial_days_left: 14
                        }
                    })
                });
                const sbData = await sbSignupResp.json().catch(() => ({}));
                if (sbSignupResp.ok) {
                    // Supabase returns empty identities array when email already exists under certain configs
                    if (enforceUniqueness && sbData.user && Array.isArray(sbData.user.identities) && sbData.user.identities.length === 0) {
                        return sendJson(409, { error: 'An account with this email already exists. Please sign in.' });
                    }
                    if (sbData.user?.id) userObj.id = sbData.user.id;
                    sbAccessToken = sbData.access_token || sbData.session?.access_token || null;
                    sbRefreshToken = sbData.refresh_token || sbData.session?.refresh_token || null;
                } else if (enforceUniqueness) {
                    const sbErrMsg = String(sbData.msg || sbData.error_description || sbData.error || sbData.message || '').toLowerCase();
                    if (sbErrMsg.includes('already registered') || sbErrMsg.includes('already exists') || sbData.error_code === 'user_already_exists') {
                        return sendJson(409, { error: 'An account with this email already exists. Please sign in.' });
                    }
                }
            } catch (_) {}

            USER_STORE.set(cleanEmail, userObj);

            // Persist extra metadata + password_hash on public.profiles via secure RPC (works under strict RLS)
            await persistFullProfileToSupabase(cleanEmail, {
                full_name: userObj.full_name,
                phone: userObj.phone,
                password_hash: userObj.password_hash,
                metadata: {
                    store_url: userObj.store_url,
                    trial_active: userObj.trial_active
                }
            }, sbAccessToken);

            const token = safeSignJwt({
                sub: userObj.id,
                email: cleanEmail,
                role: userObj.role,
                full_name: userObj.full_name
            });

            const respPayload = {
                access_token: token,
                token_type: 'bearer',
                expires_in_minutes: 10080,
                user: sanitizePublicUser(userObj)
            };
            if (sbAccessToken && sbRefreshToken) {
                respPayload.sb_session = {
                    access_token: sbAccessToken,
                    refresh_token: sbRefreshToken
                };
            }
            return sendJson(201, respPayload);
        }

        // -------------------------------------------------------------
        // 2. USER LOGIN (SUPPORTS EMAIL OR WHATSAPP PHONE NUMBER)
        // -------------------------------------------------------------
        if (action === 'login' && req.method === 'POST') {
            const rawIdentifier = String(body.email || body.identifier || body.phone || '').trim();
            const password = body.password;
            if (!rawIdentifier || !password) {
                return sendJson(400, { error: 'Email or phone number and password are required.' });
            }

            let cleanEmail = rawIdentifier.toLowerCase();
            let resolvedProfileFromPhone = null;

            // If user typed a phone number instead of an email, resolve their email securely
            if (!cleanEmail.includes('@')) {
                const inputDigits = rawIdentifier.replace(/\D/g, '');
                const inputLast10 = inputDigits.length >= 10 ? inputDigits.slice(-10) : inputDigits;
                if (inputDigits.length < 7) {
                    return sendJson(401, { error: 'Invalid email, phone number, or password.' });
                }

                // Check in-memory store first
                for (const [, storedUser] of USER_STORE.entries()) {
                    const uDigits = String(storedUser.phone || '').replace(/\D/g, '');
                    if (uDigits && (uDigits === inputDigits || (inputLast10.length === 10 && uDigits.endsWith(inputLast10)))) {
                        cleanEmail = storedUser.email;
                        break;
                    }
                }

                // Fallback to Supabase phone-lookup RPC
                if (!cleanEmail.includes('@')) {
                    resolvedProfileFromPhone = await fetchProfileByPhoneFromSupabase(rawIdentifier);
                    if (resolvedProfileFromPhone && resolvedProfileFromPhone.email) {
                        cleanEmail = String(resolvedProfileFromPhone.email).trim().toLowerCase();
                    } else {
                        return sendJson(401, { error: 'No account found with that phone number. Please sign up or use your email.' });
                    }
                }
            }

            const isAdmin = isAdminEmail(cleanEmail);
            let user = USER_STORE.get(cleanEmail);
            let verifiedLocally = false;
            let sbAccessToken = null;
            let sbRefreshToken = null;

            if (user && user.password_hash) {
                const { verified, needsRehash } = verifyPassword(password, user.password_hash);
                if (verified) {
                    verifiedLocally = true;
                    if (needsRehash) {
                        const upgradedHash = hashPasswordScrypt(password);
                        user.password_hash = upgradedHash;
                        USER_STORE.set(cleanEmail, user);
                    }
                } else if (user.id !== 'usr_admin_fc') {
                    return sendJson(401, { error: 'Invalid email or password.' });
                }
            }

            const { url: sbUrl, anonKey: sbAnonKey } = getSupabaseServerConfig();

            // Always try Supabase Auth sign-in when not yet verified (or to obtain a live sb_session for phone logins)
            if (!verifiedLocally || !rawIdentifier.includes('@')) {
                let authenticatedViaSupabase = false;
                try {
                    const sbAuthResp = await fetch(`${sbUrl}/auth/v1/token?grant_type=password`, {
                        method: 'POST',
                        headers: {
                            'apikey': sbAnonKey,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ email: cleanEmail, password: password }),
                        signal: supabaseTimeoutSignal(3000)
                    });
                    if (sbAuthResp.ok) {
                        const sbData = await sbAuthResp.json();
                        authenticatedViaSupabase = true;
                        sbAccessToken = sbData.access_token || null;
                        sbRefreshToken = sbData.refresh_token || null;
                        const profRow = resolvedProfileFromPhone || await fetchProfileFromSupabase(cleanEmail);
                        const hydrated = profRow ? hydrateUserFromProfile(profRow, cleanEmail) : {};
                        user = {
                            id: sbData.user?.id || hydrated.id || `usr_${Date.now()}`,
                            email: cleanEmail,
                            full_name: hydrated.full_name || sbData.user?.user_metadata?.full_name || cleanEmail.split('@')[0],
                            role: isAdmin ? 'admin' : (hydrated.role || 'client'),
                            trial_active: sbData.user?.user_metadata?.trial_active !== undefined ? sbData.user.user_metadata.trial_active : !isAdmin,
                            password_hash: hashPasswordScrypt(password),
                            phone: hydrated.phone || sbData.user?.user_metadata?.phone || sbData.user?.phone || '',
                            whatsapp_support: hydrated.whatsapp_support || hydrated.phone || sbData.user?.user_metadata?.phone || '',
                            store_url: hydrated.store_url || sbData.user?.user_metadata?.store_url || '',
                            business_name: hydrated.business_name || '',
                            category_niche: hydrated.category_niche || 'Apparel & Fashion',
                            gstin_udyam: hydrated.gstin_udyam || '',
                            merchant_upi_id: hydrated.merchant_upi_id || '',
                            pickup_address: hydrated.pickup_address || '',
                            delivery_radius_km: hydrated.delivery_radius_km || 15,
                            created_at: sbData.user?.created_at || new Date().toISOString()
                        };
                        USER_STORE.set(cleanEmail, user);
                    }
                } catch (_) {}

                // Fallback to Supabase profiles table password_hash via secure RPC
                if (!verifiedLocally && !authenticatedViaSupabase) {
                    let profileMatched = false;
                    const prof = resolvedProfileFromPhone || await fetchProfileFromSupabase(cleanEmail);
                    if (prof && prof.password_hash) {
                        const { verified } = verifyPassword(password, prof.password_hash);
                        if (!verified) {
                            return sendJson(401, { error: 'Invalid email or password.' });
                        }
                        profileMatched = true;
                        user = {
                            ...hydrateUserFromProfile(prof, cleanEmail),
                            password_hash: hashPasswordScrypt(password)
                        };
                        USER_STORE.set(cleanEmail, user);
                    }

                    if (!profileMatched) {
                        return sendJson(401, { error: 'Invalid email or password.' });
                    }
                }
            }

            const token = safeSignJwt({
                sub: user.id,
                email: user.email,
                role: user.role,
                full_name: user.full_name
            });

            const loginResp = {
                access_token: token,
                token_type: 'bearer',
                expires_in_minutes: 10080,
                user: sanitizePublicUser(user)
            };
            if (sbAccessToken && sbRefreshToken) {
                loginResp.sb_session = {
                    access_token: sbAccessToken,
                    refresh_token: sbRefreshToken
                };
            }
            return sendJson(200, loginResp);
        }

        // -------------------------------------------------------------
        // 2B. VERIFIED SUPABASE SESSION -> BACKEND JWT EXCHANGE (GOOGLE OAUTH)
        // -------------------------------------------------------------
        if (action === 'supabase-session' && req.method === 'POST') {
            const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
            const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
            const sbAccessToken = bearer || (body.access_token ? String(body.access_token).trim() : '');

            if (!sbAccessToken) {
                return sendJson(401, { error: 'Verified Supabase access token is required.' });
            }

            const { url: sbUrl, anonKey: sbAnonKey } = getSupabaseServerConfig();
            let sbUser = null;
            try {
                const verifyResp = await fetch(`${sbUrl}/auth/v1/user`, {
                    headers: {
                        'apikey': sbAnonKey,
                        'Authorization': `Bearer ${sbAccessToken}`
                    },
                    signal: supabaseTimeoutSignal(3500)
                });
                if (!verifyResp.ok) {
                    return sendJson(401, { error: 'Invalid or expired Supabase session token.' });
                }
                sbUser = await verifyResp.json();
            } catch (err) {
                return sendJson(502, { error: 'Unable to verify Supabase session: ' + err.message });
            }

            const cleanEmail = String(sbUser?.email || '').trim().toLowerCase();
            if (!cleanEmail) {
                return sendJson(401, { error: 'Verified session does not contain an email address.' });
            }

            const isAdmin = isAdminEmail(cleanEmail);
            const profRow = await fetchProfileFromSupabase(cleanEmail);
            const hydrated = profRow ? hydrateUserFromProfile(profRow, cleanEmail) : {};
            const mergedUser = {
                id: sbUser.id || hydrated.id || `usr_${Date.now()}`,
                email: cleanEmail,
                full_name: hydrated.full_name || sbUser.user_metadata?.full_name || sbUser.user_metadata?.name || cleanEmail.split('@')[0],
                avatar_url: sbUser.user_metadata?.avatar_url || sbUser.user_metadata?.picture || hydrated.avatar_url || '',
                role: isAdmin ? 'admin' : (hydrated.role || 'client'),
                trial_active: hydrated.trial_active !== undefined ? hydrated.trial_active : !isAdmin,
                phone: hydrated.phone || sbUser.user_metadata?.phone || sbUser.phone || '',
                whatsapp_support: hydrated.whatsapp_support || hydrated.phone || sbUser.user_metadata?.phone || '',
                store_url: hydrated.store_url || sbUser.user_metadata?.store_url || '',
                business_name: hydrated.business_name || '',
                category_niche: hydrated.category_niche || 'Apparel & Fashion',
                gstin_udyam: hydrated.gstin_udyam || '',
                merchant_upi_id: hydrated.merchant_upi_id || '',
                pickup_address: hydrated.pickup_address || '',
                delivery_radius_km: hydrated.delivery_radius_km || 15,
                created_at: sbUser.created_at || hydrated.created_at || new Date().toISOString()
            };

            USER_STORE.set(cleanEmail, { ...(USER_STORE.get(cleanEmail) || {}), ...mergedUser });

            const token = safeSignJwt({
                sub: mergedUser.id,
                email: mergedUser.email,
                role: mergedUser.role,
                full_name: mergedUser.full_name
            });

            return sendJson(200, {
                access_token: token,
                token_type: 'bearer',
                expires_in_minutes: 10080,
                user: sanitizePublicUser(mergedUser)
            });
        }

        // -------------------------------------------------------------
        // 3. ME (ACTIVE USER PROFILE — COLD-START HYDRATED)
        // -------------------------------------------------------------
        if (action === 'me' || (action === '' && req.method === 'GET')) {
            const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
            const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : null;
            const payload = verifyJwt(token);

            if (!payload) {
                return sendJson(401, { error: 'Invalid or expired authentication token.' });
            }

            let user = USER_STORE.get(payload.email);
            if (!user) {
                const prof = await fetchProfileFromSupabase(payload.email);
                if (prof) {
                    user = hydrateUserFromProfile(prof, payload.email);
                    USER_STORE.set(payload.email, user);
                } else {
                    user = {
                        id: payload.sub,
                        email: payload.email,
                        full_name: payload.full_name || payload.email.split('@')[0],
                        role: payload.role || 'client',
                        trial_active: payload.role !== 'admin',
                        phone: '',
                        store_url: ''
                    };
                }
            }

            return sendJson(200, sanitizePublicUser(user));
        }

        // -------------------------------------------------------------
        // 4. FORGOT PASSWORD (REQUEST OTP)
        // -------------------------------------------------------------
        if (action === 'forgot-password' && req.method === 'POST') {
            const { email } = body;
            if (!email) return sendJson(400, { error: 'Email address is required.' });

            const cleanEmail = String(email).trim().toLowerCase();
            const otp = Math.floor(100000 + Math.random() * 900000).toString();
            const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes

            await storeOtpRecord(cleanEmail, otp, expiresAt);

            // Send email via secure mailer
            let emailSent = false;
            try {
                const mailRes = await sendMail({
                    to: cleanEmail,
                    subject: `Flying Cheetah Verification Code: ${otp}`,
                    fromName: 'Flying Cheetah Security',
                    text: `Your Flying Cheetah Password Reset code is: ${otp}. Valid for 10 minutes.`,
                    html: `
                    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px;">
                        <h2 style="color: #ff6838; margin-top: 0;">Flying Cheetah Security</h2>
                        <p style="color: #334155;">Use this one-time code to reset your password:</p>
                        <div style="background: #fff7ed; border: 2px dashed #fdba74; padding: 16px; text-align: center; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #ea580c; border-radius: 12px; margin: 16px 0;">${escapeHtml(otp)}</div>
                        <p style="font-size: 12px; color: #64748b;">Valid for 10 minutes. If you did not request this, please ignore.</p>
                    </div>`
                });
                if (mailRes && mailRes.success) {
                    emailSent = true;
                }
            } catch (smtpErr) {
                console.error('[Auth SMTP Warning]:', smtpErr.message);
            }

            return sendJson(200, {
                success: true,
                dispatched: emailSent,
                message: emailSent
                    ? 'Password reset OTP dispatched to registered email.'
                    : 'OTP generated. Note: Email delivery service is not configured on this server.',
                email: cleanEmail
            });
        }

        // -------------------------------------------------------------
        // 5. RESET PASSWORD (VERIFY OTP & UPDATE)
        // -------------------------------------------------------------
        if (action === 'reset-password' && req.method === 'POST') {
            const { email, otp, new_password } = body;
            if (!email || !otp || !new_password) {
                return sendJson(400, { error: 'Email, OTP, and new password are required.' });
            }

            const cleanEmail = String(email).trim().toLowerCase();
            const rpcResult = await callSupabasePasswordRpc(cleanEmail, otp, new_password, null);
            let verified = Boolean(rpcResult.reachable && rpcResult.success);

            if (verified) {
                ACTIVE_OTPS.delete(cleanEmail);
            } else if (!rpcResult.reachable || ACTIVE_OTPS.has(cleanEmail)) {
                verified = await verifyAndConsumeOtp(cleanEmail, otp);
            }

            if (!verified) {
                return sendJson(400, { error: rpcResult.error || 'Invalid or expired OTP code.' });
            }

            const upgradedHash = hashPasswordScrypt(new_password);
            const user = USER_STORE.get(cleanEmail);
            if (user) {
                user.password_hash = upgradedHash;
                USER_STORE.set(cleanEmail, user);
            }

            await persistPasswordHashToSupabase(cleanEmail, upgradedHash);

            return sendJson(200, {
                success: true,
                message: 'Password successfully reset. You can now sign in with your new password.'
            });
        }

        // -------------------------------------------------------------
        // 6. REQUEST CHANGE PASSWORD OTP
        // -------------------------------------------------------------
        if (action === 'request-change-password-otp' && req.method === 'POST') {
            const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
            const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : null;
            const payload = verifyJwt(token);

            const email = (payload && payload.email) || body.email;
            if (!email) return sendJson(401, { error: 'Authentication required.' });

            const cleanEmail = String(email).trim().toLowerCase();
            const otp = Math.floor(100000 + Math.random() * 900000).toString();
            const expiresAt = Date.now() + 10 * 60 * 1000;
            await storeOtpRecord(cleanEmail, otp, expiresAt);

            let emailSent = false;
            try {
                const mailRes = await sendMail({
                    to: cleanEmail,
                    subject: `Flying Cheetah Security: Password Change Code ${otp}`,
                    fromName: 'Flying Cheetah Security',
                    text: `Your password change verification code is: ${otp}.`,
                    html: `<p>Your password change verification code is: <b>${escapeHtml(otp)}</b> (Valid 10 mins).</p>`
                });
                if (mailRes && mailRes.success) {
                    emailSent = true;
                }
            } catch (_) {}

            return sendJson(200, {
                success: true,
                dispatched: emailSent,
                message: emailSent ? 'OTP sent to registered email address.' : 'OTP generated. Note: Email service is not configured on this server.'
            });
        }

        // -------------------------------------------------------------
        // 7. CHANGE PASSWORD
        // -------------------------------------------------------------
        if (action === 'change-password' && req.method === 'POST') {
            const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
            const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : null;
            const payload = verifyJwt(token);

            const { email, otp, new_password, current_password } = body;
            const cleanEmail = String(email || (payload && payload.email) || '').trim().toLowerCase();
            if (!cleanEmail || !new_password) {
                return sendJson(400, { error: 'Email and new password are required.' });
            }

            if (otp) {
                const rpcResult = await callSupabasePasswordRpc(cleanEmail, otp, new_password, null);
                let otpValid = Boolean(rpcResult.reachable && rpcResult.success);
                if (otpValid) {
                    ACTIVE_OTPS.delete(cleanEmail);
                } else if (!rpcResult.reachable || ACTIVE_OTPS.has(cleanEmail)) {
                    otpValid = await verifyAndConsumeOtp(cleanEmail, otp);
                }
                if (!otpValid) {
                    return sendJson(400, { error: rpcResult.error || 'Invalid or expired OTP.' });
                }
            } else {
                const jwtMatchesUser = Boolean(payload && payload.email && String(payload.email).trim().toLowerCase() === cleanEmail);
                if (!jwtMatchesUser) {
                    return sendJson(401, { error: 'Authentication required to change password.' });
                }
                if (!current_password) {
                    return sendJson(400, { error: 'Current password or OTP verification is required.' });
                }

                const rpcResult = await callSupabasePasswordRpc(cleanEmail, '', new_password, current_password);
                let verified = Boolean(rpcResult.reachable && rpcResult.success);

                if (!verified) {
                    const storedHash = await fetchStoredPasswordHash(cleanEmail);
                    if (storedHash && verifyPassword(String(current_password), storedHash).verified) {
                        verified = true;
                    }
                }

                if (!verified) {
                    return sendJson(401, { error: rpcResult.error || 'Current password is incorrect.' });
                }
            }

            const upgradedHash = hashPasswordScrypt(new_password);
            const user = USER_STORE.get(cleanEmail);
            if (user) {
                user.password_hash = upgradedHash;
                USER_STORE.set(cleanEmail, user);
            }

            await persistPasswordHashToSupabase(cleanEmail, upgradedHash);

            return sendJson(200, { success: true, message: 'Password updated successfully.' });
        }

        // -------------------------------------------------------------
        // 8. PROFILE UPDATE
        // -------------------------------------------------------------
        if (action === 'profile' && (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH')) {
            const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
            const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : null;
            const payload = verifyJwt(token);

            const {
                email, full_name, phone, whatsapp_support, store_url,
                gstin, gstin_udyam, upi_id, merchant_upi_id,
                business_name, category_niche, pickup_address, delivery_radius_km
            } = body;
            const cleanEmail = String(email || (payload && payload.email) || '').trim().toLowerCase();
            if (!cleanEmail) {
                return sendJson(400, { error: 'Email or valid authentication token is required.' });
            }

            const jwtAuthorized = Boolean(
                payload && payload.email &&
                (String(payload.email).trim().toLowerCase() === cleanEmail || payload.role === 'admin')
            );
            if (!jwtAuthorized) {
                return sendJson(401, { error: 'Authentication required to update profile.' });
            }

            let user = USER_STORE.get(cleanEmail) || { email: cleanEmail };

            if (full_name !== undefined && full_name) user.full_name = String(full_name).trim();
            if (phone !== undefined && phone) user.phone = String(phone).trim();
            if (whatsapp_support !== undefined && whatsapp_support) {
                user.whatsapp_support = String(whatsapp_support).trim();
                if (!user.phone) user.phone = user.whatsapp_support;
            }
            if (store_url !== undefined) user.store_url = String(store_url).trim();
            const resolvedGstin = gstin_udyam || gstin;
            if (resolvedGstin !== undefined && resolvedGstin) {
                user.gstin = String(resolvedGstin).trim();
                user.gstin_udyam = user.gstin;
            }
            const resolvedUpi = merchant_upi_id || upi_id;
            if (resolvedUpi !== undefined && resolvedUpi) {
                user.upi_id = String(resolvedUpi).trim();
                user.merchant_upi_id = user.upi_id;
            }
            if (business_name !== undefined) user.business_name = String(business_name).trim();
            if (category_niche !== undefined) user.category_niche = String(category_niche).trim();
            if (pickup_address !== undefined) user.pickup_address = String(pickup_address).trim();
            if (delivery_radius_km !== undefined) user.delivery_radius_km = parseInt(delivery_radius_km, 10) || 15;

            USER_STORE.set(cleanEmail, user);

            // Persist to Supabase profiles table using server-secret RPC or service_role
            await persistFullProfileToSupabase(cleanEmail, {
                full_name: user.full_name || null,
                phone: user.phone || user.whatsapp_support || null,
                gstin_udyam: user.gstin_udyam || user.gstin || null,
                merchant_upi_id: user.merchant_upi_id || user.upi_id || null,
                metadata: {
                    store_url: user.store_url || '',
                    business_name: user.business_name || '',
                    category_niche: user.category_niche || 'Apparel & Fashion',
                    pickup_address: user.pickup_address || '',
                    delivery_radius_km: user.delivery_radius_km || 15,
                    whatsapp_support: user.whatsapp_support || user.phone || '',
                    trial_active: user.trial_active !== false
                }
            });

            return sendJson(200, { success: true, user: sanitizePublicUser(user) });
        }

        // -------------------------------------------------------------
        // 9. GOOGLE CALLBACK
        // -------------------------------------------------------------
        if (action === 'google-callback' && req.method === 'POST') {
            return sendJson(403, {
                error: 'Unverified Google OAuth callback is rejected. Please sign in with email and password or use verified Google OAuth.'
            });
        }

        return sendJson(404, { error: `Endpoint not found: action '${action}' on /api/auth` });

    } catch (err) {
        console.error('[Auth Error]:', err);
        return sendJson(500, { error: err.message || 'Internal Server Error' });
    }
};
