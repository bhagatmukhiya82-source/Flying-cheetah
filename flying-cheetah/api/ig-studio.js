/**
 * FLYING CHEETAH LABS - UNIFIED INSTAGRAM AUTOMATION STUDIO API
 * Endpoint: /api/ig-studio (and /api/v1/ig-studio/:action)
 * Consolidates bootstrap, CRUD, checklist, live n8n R0bBl2WdNu5o8kAS bridge, and CTR tracking
 * into 1 serverless function (keeping total Vercel Hobby functions at 9/12).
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

const { getSupabaseServerConfig } = _resolveHelper('_auth');
const {
    isValidUuid,
    isSafePublicHttpsUrl,
    validateFlowAndTriggerLimits,
    buildHumanStudioResponse,
    callStudioRpc,
    filterAutomations
} = _resolveHelper('_ig_studio');

const CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Content-Type': 'application/json; charset=utf-8'
};

function sendJson(res, status, payload) {
    Object.entries(CORS_HEADERS).forEach(([k, v]) => res.setHeader(k, v));
    return res.status(status).end(JSON.stringify(payload));
}

async function readJsonBody(req) {
    try {
        const preParsed = req.body;
        if (preParsed !== undefined && preParsed !== null) {
            if (typeof preParsed === 'object' && !Buffer.isBuffer(preParsed)) {
                return { ok: true, body: preParsed };
            }
            const rawStr = Buffer.isBuffer(preParsed) ? preParsed.toString('utf8') : String(preParsed);
            if (!rawStr.trim()) return { ok: true, body: {} };
            return { ok: true, body: JSON.parse(rawStr) };
        }
    } catch (_) {
        return { ok: false, error: 'Malformed JSON request body.' };
    }

    return new Promise((resolve) => {
        let chunks = '';
        let settled = false;
        req.on('data', (chunk) => {
            chunks += chunk.toString('utf8');
            if (chunks.length > 256 * 1024 && !settled) {
                settled = true;
                resolve({ ok: false, error: 'Payload too large.' });
            }
        });
        req.on('end', () => {
            if (settled) return;
            settled = true;
            if (!chunks.trim()) return resolve({ ok: true, body: {} });
            try {
                resolve({ ok: true, body: JSON.parse(chunks) });
            } catch (_) {
                resolve({ ok: false, error: 'Malformed JSON request body.' });
            }
        });
        req.on('error', () => {
            if (!settled) {
                settled = true;
                resolve({ ok: false, error: 'Failed to read request stream.' });
            }
        });
    });
}

module.exports = async function handler(req, res) {
    if (req.method === 'OPTIONS') {
        return sendJson(res, 200, { ok: true });
    }

    const query = req.query || {};
    const action = String(query.action || 'bootstrap').trim().toLowerCase();
    const sbCfg = getSupabaseServerConfig();

    if (!sbCfg.internalSecret && !sbCfg.hasServiceRole) {
        return sendJson(res, 502, {
            ok: false,
            error: 'Server database secret is not configured.'
        });
    }

    try {
        // 1. GET bootstrap
        if (action === 'bootstrap') {
            if (req.method !== 'GET') {
                return sendJson(res, 405, { ok: false, error: 'Method not allowed for bootstrap.' });
            }
            const workspaceSlug = String(query.workspace || 'flying-cheetah-main').trim();
            const rpc = await callStudioRpc(sbCfg, 'fc_ig_bootstrap', {
                p_server_secret: sbCfg.internalSecret,
                p_workspace_slug: workspaceSlug
            });
            if (!rpc.ok || !rpc.json) {
                return sendJson(res, 502, { ok: false, error: 'Failed to load Studio bootstrap from Supabase.', detail: rpc.text });
            }
            return sendJson(res, 200, {
                ok: true,
                data_source: 'supabase_live',
                workspace: rpc.json.workspace,
                workspaces: rpc.json.workspaces || [],
                automations: rpc.json.automations || [],
                templates: rpc.json.templates || [],
                onboarding: rpc.json.onboarding || [],
                analytics_7d: rpc.json.analytics_7d || {},
                recent_runs: rpc.json.recent_runs || []
            });
        }

        // 2. GET automations (filtered)
        if (action === 'automations') {
            if (req.method !== 'GET') {
                return sendJson(res, 405, { ok: false, error: 'Method not allowed for automations.' });
            }
            const workspaceSlug = String(query.workspace || 'flying-cheetah-main').trim();
            const rpc = await callStudioRpc(sbCfg, 'fc_ig_bootstrap', {
                p_server_secret: sbCfg.internalSecret,
                p_workspace_slug: workspaceSlug
            });
            if (!rpc.ok || !rpc.json) {
                return sendJson(res, 502, { ok: false, error: 'Failed to fetch automations.' });
            }
            const filtered = filterAutomations(rpc.json.automations || [], query);
            return sendJson(res, 200, {
                ok: true,
                automations: filtered,
                items: filtered,
                data: filtered
            });
        }

        // 3. POST create
        if (action === 'create') {
            if (req.method !== 'POST') {
                return sendJson(res, 405, { ok: false, error: 'Method not allowed for create.' });
            }
            const parsed = await readJsonBody(req);
            if (!parsed.ok) {
                return sendJson(res, 400, { ok: false, error: parsed.error });
            }
            const body = parsed.body || {};
            const validationErr = validateFlowAndTriggerLimits(body, false);
            if (validationErr) {
                return sendJson(res, 400, { ok: false, error: validationErr });
            }
            if (body.workspace_id && !isValidUuid(body.workspace_id)) {
                return sendJson(res, 400, { ok: false, error: 'Invalid workspace_id UUID.' });
            }

            const rpc = await callStudioRpc(sbCfg, 'fc_ig_create_automation', {
                p_server_secret: sbCfg.internalSecret,
                p_payload: {
                    workspace_id: body.workspace_id || null,
                    workspace_slug: body.workspace_slug || 'flying-cheetah-main',
                    name: String(body.name).trim(),
                    category: body.category || 'my_automation',
                    folder: body.folder || 'Reels & Comments',
                    status: body.status || 'STOPPED',
                    has_unpublished_changes: Boolean(body.has_unpublished_changes),
                    trigger_type: body.trigger_type || 'reel_comment',
                    trigger_config: body.trigger_config || {},
                    flow_steps: Array.isArray(body.flow_steps) ? body.flow_steps : []
                }
            });
            if (!rpc.ok || !rpc.json || !rpc.json.automation) {
                return sendJson(res, 502, { ok: false, error: 'Failed to create automation in Supabase.', detail: rpc.text });
            }
            return sendJson(res, 201, {
                ok: true,
                automation: rpc.json.automation
            });
        }

        // 4. PATCH update
        if (action === 'update') {
            if (req.method !== 'PATCH' && req.method !== 'POST') {
                return sendJson(res, 405, { ok: false, error: 'Method not allowed for update.' });
            }
            const parsed = await readJsonBody(req);
            if (!parsed.ok) {
                return sendJson(res, 400, { ok: false, error: parsed.error });
            }
            const body = parsed.body || {};
            const id = String(body.id || query.id || '').trim();
            if (!isValidUuid(id)) {
                return sendJson(res, 400, { ok: false, error: 'Valid automation UUID is required.' });
            }
            const validationErr = validateFlowAndTriggerLimits(body, true);
            if (validationErr) {
                return sendJson(res, 400, { ok: false, error: validationErr });
            }

            const patch = {};
            ['name', 'category', 'folder', 'status', 'has_unpublished_changes', 'trigger_type', 'trigger_config', 'flow_steps'].forEach((k) => {
                if (Object.prototype.hasOwnProperty.call(body, k) && body[k] !== undefined) {
                    patch[k] = body[k];
                }
            });

            const rpc = await callStudioRpc(sbCfg, 'fc_ig_update_automation', {
                p_server_secret: sbCfg.internalSecret,
                p_id: id,
                p_patch: patch
            });
            if (!rpc.ok || !rpc.json) {
                return sendJson(res, 502, { ok: false, error: 'Failed to update automation.', detail: rpc.text });
            }
            if (rpc.json.not_found) {
                return sendJson(res, 404, { ok: false, error: 'Automation not found.' });
            }
            return sendJson(res, 200, {
                ok: true,
                automation: rpc.json.automation
            });
        }

        // 5. POST duplicate
        if (action === 'duplicate') {
            if (req.method !== 'POST') {
                return sendJson(res, 405, { ok: false, error: 'Method not allowed for duplicate.' });
            }
            const parsed = await readJsonBody(req);
            if (!parsed.ok) {
                return sendJson(res, 400, { ok: false, error: parsed.error });
            }
            const id = String((parsed.body && parsed.body.id) || query.id || '').trim();
            if (!isValidUuid(id)) {
                return sendJson(res, 400, { ok: false, error: 'Valid automation UUID is required.' });
            }
            const rpc = await callStudioRpc(sbCfg, 'fc_ig_duplicate_automation', {
                p_server_secret: sbCfg.internalSecret,
                p_id: id
            });
            if (!rpc.ok || !rpc.json) {
                return sendJson(res, 502, { ok: false, error: 'Failed to duplicate automation.' });
            }
            if (rpc.json.not_found) {
                return sendJson(res, 404, { ok: false, error: 'Automation not found.' });
            }
            return sendJson(res, 201, {
                ok: true,
                automation: rpc.json.automation
            });
        }

        // 6. DELETE delete
        if (action === 'delete') {
            if (req.method !== 'DELETE' && req.method !== 'POST') {
                return sendJson(res, 405, { ok: false, error: 'Method not allowed for delete.' });
            }
            let body = {};
            if (req.method === 'POST') {
                const parsed = await readJsonBody(req);
                if (!parsed.ok) return sendJson(res, 400, { ok: false, error: parsed.error });
                body = parsed.body || {};
            }
            const id = String(query.id || body.id || '').trim();
            if (!isValidUuid(id)) {
                return sendJson(res, 400, { ok: false, error: 'Valid automation UUID is required.' });
            }
            const hardParam = query.hard !== undefined ? String(query.hard) : String(Boolean(body.hard));
            const hard = hardParam === 'true' || hardParam === '1';

            const rpc = await callStudioRpc(sbCfg, 'fc_ig_archive_automation', {
                p_server_secret: sbCfg.internalSecret,
                p_id: id,
                p_hard: hard
            });
            if (!rpc.ok || !rpc.json) {
                return sendJson(res, 502, { ok: false, error: 'Failed to remove automation.' });
            }
            if (rpc.json.not_found) {
                return sendJson(res, 404, { ok: false, error: 'Automation not found.' });
            }
            return sendJson(res, 200, {
                ok: true,
                deleted_id: id,
                hard,
                automation: rpc.json.automation || null
            });
        }

        // 7. PATCH checklist
        if (action === 'checklist') {
            if (req.method !== 'PATCH' && req.method !== 'POST') {
                return sendJson(res, 405, { ok: false, error: 'Method not allowed for checklist.' });
            }
            const parsed = await readJsonBody(req);
            if (!parsed.ok) {
                return sendJson(res, 400, { ok: false, error: parsed.error });
            }
            const body = parsed.body || {};
            const stepKey = String(body.step_key || '').trim();
            if (!stepKey) {
                return sendJson(res, 400, { ok: false, error: 'step_key is required.' });
            }
            const wsId = body.workspace_id && isValidUuid(body.workspace_id) ? body.workspace_id : null;
            const rpc = await callStudioRpc(sbCfg, 'fc_ig_toggle_checklist', {
                p_server_secret: sbCfg.internalSecret,
                p_workspace_id: wsId,
                p_step_key: stepKey,
                p_completed: Boolean(body.completed)
            });
            if (!rpc.ok || !rpc.json) {
                return sendJson(res, 502, { ok: false, error: 'Failed to update onboarding checklist.' });
            }
            return sendJson(res, 200, {
                ok: true,
                onboarding: rpc.json.onboarding || []
            });
        }

        // 8. POST trigger (Live n8n R0bBl2WdNu5o8kAS bridge + deterministic fallback + Supabase run log)
        if (action === 'trigger') {
            if (req.method !== 'POST') {
                return sendJson(res, 405, { ok: false, error: 'Method not allowed for trigger.' });
            }
            const parsed = await readJsonBody(req);
            if (!parsed.ok) {
                return sendJson(res, 400, { ok: false, error: parsed.error });
            }
            const body = parsed.body || {};
            if (body.automation_id && !isValidUuid(body.automation_id)) {
                return sendJson(res, 400, { ok: false, error: 'Invalid automation_id UUID.' });
            }

            const t0 = Date.now();
            let matchedAutomation = null;
            if (body.automation_id) {
                const boot = await callStudioRpc(sbCfg, 'fc_ig_bootstrap', {
                    p_server_secret: sbCfg.internalSecret,
                    p_workspace_slug: body.workspace_slug || 'flying-cheetah-main'
                });
                if (boot.ok && boot.json && Array.isArray(boot.json.automations)) {
                    matchedAutomation = boot.json.automations.find((a) => a.id === body.automation_id) || null;
                }
            }

            const isCloudVercel = process.env.VERCEL === '1';
            const requestedN8nUrl = typeof body.n8n_url === 'string' ? body.n8n_url.trim() : '';
            const envN8nUrl = typeof process.env.N8N_IG_WEBHOOK_URL === 'string' ? process.env.N8N_IG_WEBHOOK_URL.trim() : '';
            let targetN8nUrl = requestedN8nUrl || envN8nUrl || (isCloudVercel ? '' : 'http://127.0.0.1:5678/webhook/ig-human-automation');

            // SSRF defense: never invoke non-HTTPS or private/loopback/metadata targets from cloud Vercel
            if (isCloudVercel && targetN8nUrl && !isSafePublicHttpsUrl(targetN8nUrl)) {
                targetN8nUrl = '';
            } else if (!isCloudVercel && requestedN8nUrl) {
                // Local dev/test: allow only public HTTPS or local 127.0.0.1 / localhost loopback
                let allowedLocal = false;
                try {
                    const u = new URL(requestedN8nUrl);
                    allowedLocal = isSafePublicHttpsUrl(requestedN8nUrl) ||
                        ((u.protocol === 'http:' || u.protocol === 'https:') && (u.hostname === '127.0.0.1' || u.hostname === 'localhost'));
                } catch (_) {
                    allowedLocal = false;
                }
                if (!allowedLocal) targetN8nUrl = '';
            }

            let executionStatus = 'fallback';
            let engineResponse = null;

            if (targetN8nUrl) {
                try {
                    const n8nRes = await fetch(targetN8nUrl, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        redirect: 'error',
                        signal: AbortSignal.timeout(7500),
                        body: JSON.stringify({
                            automation_id: body.automation_id || null,
                            automation_name: matchedAutomation ? matchedAutomation.name : null,
                            trigger_type: body.trigger_type || (matchedAutomation && matchedAutomation.trigger_type) || 'reel_comment',
                            username: body.username || '@shopper',
                            name: body.name || '',
                            is_follower: body.is_follower !== undefined ? Boolean(body.is_follower) : true,
                            text: body.text !== undefined ? String(body.text) : '',
                            reel_topic: body.reel_topic || (matchedAutomation && matchedAutomation.name) || 'Festive Silk Co-ord Set',
                            tone: body.tone || 'auto'
                        })
                    });
                    if (n8nRes.ok) {
                        const rawJson = await n8nRes.json();
                        const unpacked = Array.isArray(rawJson) ? rawJson[0] : rawJson;
                        if (unpacked && unpacked.instagram_response) {
                            engineResponse = unpacked;
                            executionStatus = 'live';
                        }
                    }
                } catch (_) {
                    executionStatus = 'fallback';
                }
            }

            if (!engineResponse) {
                engineResponse = buildHumanStudioResponse(body, matchedAutomation);
                executionStatus = 'fallback';
            }

            const latencyMs = Math.max(1, Date.now() - t0);
            const runRpc = await callStudioRpc(sbCfg, 'fc_ig_record_run', {
                p_server_secret: sbCfg.internalSecret,
                p_payload: {
                    automation_id: body.automation_id || null,
                    workspace_id: (body.workspace_id && isValidUuid(body.workspace_id)) ? body.workspace_id : null,
                    trigger_channel: String(body.trigger_type || 'reel_comment'),
                    ig_username: String(body.username || '@shopper'),
                    input_payload: {
                        text: String(body.text || ''),
                        is_follower: body.is_follower !== undefined ? Boolean(body.is_follower) : true,
                        source: body.source || 'studio'
                    },
                    response_payload: {
                        detected_intent: engineResponse.detected_intent || 'catalog_price_link',
                        route_branch: engineResponse.route_branch || 'reel_comment'
                    },
                    n8n_workflow_id: 'R0bBl2WdNu5o8kAS',
                    n8n_execution_status: executionStatus,
                    lead_captured: true,
                    latency_ms: latencyMs
                }
            });

            return sendJson(res, 200, {
                ok: true,
                n8n_workflow_id: 'R0bBl2WdNu5o8kAS',
                n8n_execution_status: executionStatus,
                response: engineResponse,
                automation: (runRpc.ok && runRpc.json && runRpc.json.automation) ? runRpc.json.automation : matchedAutomation,
                run: (runRpc.ok && runRpc.json && runRpc.json.run) ? runRpc.json.run : null
            });
        }

        // 9. POST click (CTR tracking)
        if (action === 'click') {
            if (req.method !== 'POST') {
                return sendJson(res, 405, { ok: false, error: 'Method not allowed for click.' });
            }
            const parsed = await readJsonBody(req);
            if (!parsed.ok) {
                return sendJson(res, 400, { ok: false, error: parsed.error });
            }
            const body = parsed.body || {};
            const automationId = String(body.automation_id || '').trim();
            if (!isValidUuid(automationId)) {
                return sendJson(res, 400, { ok: false, error: 'Valid automation_id UUID is required.' });
            }
            const runId = body.run_id && isValidUuid(body.run_id) ? body.run_id : null;

            const rpc = await callStudioRpc(sbCfg, 'fc_ig_record_click', {
                p_server_secret: sbCfg.internalSecret,
                p_automation_id: automationId,
                p_run_id: runId
            });
            if (!rpc.ok || !rpc.json) {
                return sendJson(res, 502, { ok: false, error: 'Failed to record click.' });
            }
            if (rpc.json.not_found) {
                return sendJson(res, 404, { ok: false, error: 'Automation not found.' });
            }
            return sendJson(res, 200, {
                ok: true,
                automation: rpc.json.automation
            });
        }

        return sendJson(res, 400, {
            ok: false,
            error: `Unknown ig-studio action: ${action}`
        });
    } catch (err) {
        return sendJson(res, 500, {
            ok: false,
            error: 'Internal ig-studio server error.',
            message: err && err.message ? err.message : String(err)
        });
    }
};
