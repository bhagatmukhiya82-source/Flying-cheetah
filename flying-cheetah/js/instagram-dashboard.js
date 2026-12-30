/**
 * FLYING CHEETAH — SELF-SERVE MULTI-TENANT INSTAGRAM AUTOMATION DASHBOARD
 * Handles 1-Click Instagram OAuth Connect, Visual Reel Picker, Trigger Keyword &
 * 2-Bubble Human DM + Checkout Link Rule Builder, Live Phone Preview, Instant
 * ON/OFF Toggles, Live Multi-Tenant Webhook Simulation, and Execution Logs.
 */
(function (window, document) {
    'use strict';

    const state = {
        token: null,
        user: null,
        account: null,
        oauthMode: 'fallback',
        media: [],
        rules: [],
        logs: [],
        selectedMediaId: 'ALL',
        selectedMediaCaption: 'All Reels & Posts (Wildcard)',
        editingRuleId: null,
        loading: false,
    };

    function getApiBase() {
        if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.getApiBase === 'function') {
            return window.FC_AUTH_CORE.getApiBase();
        }
        if (window.FC_API_BASE) return window.FC_API_BASE;
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
            return window.location.port === '8000' ? '' : 'http://localhost:8000';
        }
        return '';
    }

    function esc(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function toast(msg, type) {
        if (typeof window.fcToast === 'function') {
            window.fcToast(msg, type || 'info');
            return;
        }
        if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.showAuthToast === 'function') {
            window.FC_AUTH_CORE.showAuthToast(msg, type === 'error' ? 'error' : 'success');
            return;
        }
        const statusEl = document.getElementById('igDashToastBar');
        if (statusEl) {
            statusEl.textContent = msg;
            statusEl.classList.remove('hidden');
            setTimeout(function () { statusEl.classList.add('hidden'); }, 4500);
        }
    }

    function getAuthToken() {
        try {
            return localStorage.getItem('fc_backend_token') || null;
        } catch (_) {
            return null;
        }
    }

    function getSessionUser() {
        try {
            const raw = localStorage.getItem('fc_session_profile') || localStorage.getItem('fc_session_user');
            return raw ? JSON.parse(raw) : null;
        } catch (_) {
            return null;
        }
    }

    async function apiFetch(path, options) {
        const token = getAuthToken();
        const headers = Object.assign(
            { 'Content-Type': 'application/json', Accept: 'application/json' },
            (options && options.headers) || {}
        );
        if (token) {
            headers.Authorization = 'Bearer ' + token;
        }
        const resp = await fetch(getApiBase() + path, Object.assign({}, options || {}, { headers }));
        let body = null;
        try {
            body = await resp.json();
        } catch (_) {
            body = null;
        }
        if (!resp.ok) {
            const detail = (body && (body.detail || body.error)) || ('Request failed (HTTP ' + resp.status + ')');
            const err = new Error(detail);
            err.status = resp.status;
            err.body = body;
            throw err;
        }
        return body;
    }

    function handleOAuthReturnParams() {
        const params = new URLSearchParams(window.location.search);
        const connected = params.get('ig_connected');
        const handle = params.get('handle');
        const igError = params.get('ig_error');
        if (connected === '1') {
            toast('Connected Instagram @' + (handle || 'account') + ' successfully! Ready to launch automations.', 'success');
        } else if (igError) {
            toast('Instagram connection cancelled: ' + igError, 'error');
        }
        if (connected || igError) {
            params.delete('ig_connected');
            params.delete('handle');
            params.delete('mode');
            params.delete('ig_error');
            const cleanUrl = window.location.pathname + (params.toString() ? '?' + params.toString() : '') + window.location.hash;
            window.history.replaceState({}, document.title, cleanUrl);
        }
    }

    function renderAuthVisibility() {
        const authGuard = document.getElementById('igDashAuthGuard');
        const workspace = document.getElementById('igDashWorkspace');
        if (!authGuard || !workspace) return;

        state.token = getAuthToken();
        state.user = getSessionUser();

        if (!state.token) {
            authGuard.classList.remove('hidden');
            workspace.classList.add('hidden');
            return;
        }
        authGuard.classList.add('hidden');
        workspace.classList.remove('hidden');

        const userLabel = document.getElementById('igDashUserLabel');
        if (userLabel && state.user) {
            const label = state.user.full_name || state.user.business_name || state.user.email || 'Workspace Member';
            userLabel.textContent = label;
        }
    }

    function renderAccountCard() {
        const container = document.getElementById('igDashAccountCard');
        if (!container) return;

        if (!state.account) {
            const modeBadge = state.oauthMode === 'live'
                ? '<span class="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">META LIVE OAUTH</span>'
                : '<span class="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">SANDBOX OAUTH READY</span>';
            container.innerHTML = `
                <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div class="space-y-1.5">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="text-sm font-extrabold text-bikDark">Step 1: Connect Your Instagram Business Account</span>
                            ${modeBadge}
                        </div>
                        <p class="text-xs text-slate-600 max-w-xl">
                            1-click official Instagram OAuth with automatic 60-day token refresh. No password sharing—auto-subscribes Reels, Story mentions &amp; DMs.
                        </p>
                    </div>
                    <div class="flex items-center gap-2.5 shrink-0">
                        <input id="igDashConnectHandle" type="text" placeholder="@yourbrand (optional in sandbox)" class="px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono text-slate-800 w-52 focus:ring-2 focus:ring-pink-500 outline-none">
                        <button type="button" id="btnConnectInstagramOAuth" class="px-5 py-2.5 rounded-xl bg-gradient-to-r from-orange-600 via-pink-700 to-purple-700 hover:from-orange-700 hover:via-pink-800 hover:to-purple-800 text-white font-bold text-xs shadow-md transition flex items-center gap-2 cursor-pointer whitespace-nowrap">
                            <i class="fa-brands fa-instagram text-sm" aria-hidden="true"></i>
                            <span>Connect with Instagram</span>
                        </button>
                    </div>
                </div>
            `;
            const btn = document.getElementById('btnConnectInstagramOAuth');
            if (btn) btn.addEventListener('click', startInstagramConnect);
            return;
        }

        const expText = state.account.token_expires_at
            ? new Date(state.account.token_expires_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
            : '60 days';

        container.innerHTML = `
            <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div class="flex items-center gap-3.5">
                    <div class="w-12 h-12 rounded-2xl p-0.5 bg-gradient-to-tr from-amber-400 via-pink-600 to-purple-600 shrink-0">
                        <img src="${esc(state.account.profile_picture_url || 'images/flying_cheetah_logo_one_tail.png')}" alt="@${esc(state.account.username)}" class="w-full h-full rounded-[14px] object-cover bg-white">
                    </div>
                    <div>
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="text-sm font-black text-bikDark">@${esc(state.account.username)}</span>
                            <span class="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">● CONNECTED (${esc(state.account.account_type || 'BUSINESS')})</span>
                            <span class="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-mono">ID: ${esc(state.account.ig_user_id)}</span>
                        </div>
                        <div class="text-[11px] text-slate-600 mt-0.5">
                            60-Day Long-Lived Token valid until <strong>${esc(expText)}</strong> • Mode: <span class="font-mono font-bold text-pink-700">${esc(state.account.mode || 'fallback')}</span>
                        </div>
                    </div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                    <button type="button" id="btnRefreshIgToken" class="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 font-bold text-xs transition cursor-pointer">
                        <i class="fa-solid fa-rotate mr-1 text-pink-700" aria-hidden="true"></i>Refresh Token
                    </button>
                    <button type="button" id="btnDisconnectIg" class="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 font-bold text-xs transition cursor-pointer">
                        Disconnect
                    </button>
                </div>
            </div>
        `;
        const refBtn = document.getElementById('btnRefreshIgToken');
        if (refBtn) refBtn.addEventListener('click', refreshInstagramToken);
        const disBtn = document.getElementById('btnDisconnectIg');
        if (disBtn) disBtn.addEventListener('click', disconnectInstagramAccount);
    }

    function renderMediaPicker() {
        const grid = document.getElementById('igDashMediaGrid');
        if (!grid) return;

        const allActive = state.selectedMediaId === 'ALL';
        const wildcardCard = `
            <button type="button" data-media-id="ALL" data-media-caption="All Reels & Posts (Wildcard)" class="ig-media-card text-left p-3 rounded-2xl border transition cursor-pointer ${
                allActive ? 'border-pink-600 bg-pink-50/70 ring-2 ring-pink-500/30 shadow-sm' : 'border-slate-200 bg-white hover:border-pink-300'
            }">
                <div class="h-20 rounded-xl bg-gradient-to-br from-orange-500 via-pink-600 to-purple-700 text-white flex flex-col items-center justify-center p-2 text-center">
                    <i class="fa-solid fa-infinity text-lg mb-1" aria-hidden="true"></i>
                    <span class="text-[10px] font-black uppercase tracking-wider">All Reels &amp; Posts</span>
                </div>
                <div class="mt-2 text-xs font-bold text-bikDark truncate">Any Reel / Post</div>
                <div class="text-[10px] text-slate-600 truncate">Triggers across entire profile</div>
            </button>
        `;

        const itemCards = (state.media || []).map(function (m) {
            const active = state.selectedMediaId === m.id;
            return `
                <button type="button" data-media-id="${esc(m.id)}" data-media-caption="${esc(m.caption)}" class="ig-media-card text-left p-3 rounded-2xl border transition cursor-pointer ${
                    active ? 'border-pink-600 bg-pink-50/70 ring-2 ring-pink-500/30 shadow-sm' : 'border-slate-200 bg-white hover:border-pink-300'
                }">
                    <div class="relative h-20 rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
                        <img src="${esc(m.thumbnail_url || 'images/fly_video_poster.jpg')}" alt="${esc(m.media_type)}" class="w-full h-full object-cover" loading="lazy">
                        <span class="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-900/80 text-white text-[9px] font-bold">${esc(m.media_type)}</span>
                    </div>
                    <div class="mt-2 text-xs font-bold text-bikDark truncate">${esc(m.caption)}</div>
                    <div class="text-[10px] text-slate-600 font-mono mt-0.5">${Number(m.comments_count || 0).toLocaleString('en-IN')} comments</div>
                </button>
            `;
        }).join('');

        grid.innerHTML = wildcardCard + itemCards;
        grid.querySelectorAll('.ig-media-card').forEach(function (btn) {
            btn.addEventListener('click', function () {
                state.selectedMediaId = btn.getAttribute('data-media-id') || 'ALL';
                state.selectedMediaCaption = btn.getAttribute('data-media-caption') || 'All Reels & Posts';
                renderMediaPicker();
                updateLivePreview();
            });
        });
    }

    function updateLivePreview() {
        const b1 = (document.getElementById('igRuleBubble1') || {}).value || '';
        const b2 = (document.getElementById('igRuleBubble2') || {}).value || '';
        const cta = (document.getElementById('igRuleCtaLabel') || {}).value || '';
        const url = (document.getElementById('igRuleCheckoutUrl') || {}).value || '';
        const pubEnabled = Boolean((document.getElementById('igRulePublicReplyEnabled') || {}).checked);
        const pubText = (document.getElementById('igRulePublicReplyText') || {}).value || '';
        const maxLen = url.trim() ? 640 : 1000;

        const b1Count = document.getElementById('igRuleB1Count');
        const b2Count = document.getElementById('igRuleB2Count');
        const ctaCount = document.getElementById('igRuleCtaCount');
        if (b1Count) {
            b1Count.textContent = b1.length + ' / ' + maxLen;
            b1Count.className = b1.length > maxLen ? 'text-[10px] font-mono font-bold text-red-600' : 'text-[10px] font-mono text-slate-500';
        }
        if (b2Count) {
            b2Count.textContent = b2.length + ' / ' + maxLen;
            b2Count.className = b2.length > maxLen ? 'text-[10px] font-mono font-bold text-red-600' : 'text-[10px] font-mono text-slate-500';
        }
        if (ctaCount) {
            ctaCount.textContent = cta.length + ' / 20';
            ctaCount.className = cta.length > 20 ? 'text-[10px] font-mono font-bold text-red-600' : 'text-[10px] font-mono text-slate-500';
        }

        const prevPub = document.getElementById('igPrevPublicReply');
        if (prevPub) {
            if (pubEnabled) {
                prevPub.classList.remove('hidden');
                prevPub.textContent = pubText.trim() || 'Hey @shopper! Just slid the link into your DMs ✨';
            } else {
                prevPub.classList.add('hidden');
            }
        }
        const prevB1 = document.getElementById('igPrevBubble1');
        if (prevB1) prevB1.textContent = b1.trim() || 'Hey! Thanks for commenting on our Reel—here is your link:';
        const prevB2 = document.getElementById('igPrevBubble2');
        if (prevB2) {
            if (b2.trim()) {
                prevB2.classList.remove('hidden');
                prevB2.textContent = b2.trim();
            } else {
                prevB2.classList.add('hidden');
            }
        }
        const prevCta = document.getElementById('igPrevCtaBtn');
        if (prevCta) {
            if (url.trim()) {
                prevCta.classList.remove('hidden');
                prevCta.textContent = (cta.trim() || 'Open Checkout') + ' ➔';
            } else {
                prevCta.classList.add('hidden');
            }
        }
        const prevMedia = document.getElementById('igPrevSelectedMedia');
        if (prevMedia) prevMedia.textContent = state.selectedMediaCaption;
    }

    function renderRulesList() {
        const list = document.getElementById('igDashRulesList');
        const countBadge = document.getElementById('igDashRulesCount');
        if (countBadge) countBadge.textContent = String((state.rules || []).length);
        if (!list) return;

        if (!state.rules || state.rules.length === 0) {
            list.innerHTML = `
                <div class="p-6 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 text-center text-xs text-slate-600">
                    No automation rules yet. Create your first Reel/DM trigger rule above and toggle it live!
                </div>
            `;
            return;
        }

        list.innerHTML = state.rules.map(function (r) {
            const kws = (r.keywords || []).map(function (k) {
                return `<span class="px-2 py-0.5 rounded-md bg-pink-50 border border-pink-200 text-pink-700 text-[10px] font-mono font-bold">${esc(k)}</span>`;
            }).join(' ');
            const statusPill = r.is_active
                ? '<span class="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">● ACTIVE</span>'
                : '<span class="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-[10px] font-bold">PAUSED</span>';
            return `
                <div class="p-4 rounded-2xl border border-slate-200 bg-white shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4" data-rule-id="${esc(r.id)}">
                    <div class="space-y-1.5 min-w-0">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="font-bold text-sm text-bikDark">${esc(r.name)}</span>
                            ${statusPill}
                            <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-mono">${esc(r.trigger_type)}</span>
                            <span class="text-[10px] font-mono text-slate-500">Runs: <strong>${Number(r.trigger_count || 0)}</strong></span>
                        </div>
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="text-[10px] text-slate-500">Keywords:</span>
                            ${r.match_any ? '<span class="px-2 py-0.5 rounded bg-purple-50 text-purple-700 text-[10px] font-bold">ANY MESSAGE</span>' : (kws || '<span class="text-[10px] text-slate-400">None</span>')}
                            ${r.follow_gate_enabled ? '<span class="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">🔒 Follow Gate</span>' : ''}
                        </div>
                        <div class="text-xs text-slate-600 truncate">${esc(r.dm_bubble_1)}</div>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                        <button type="button" data-action="test" data-id="${esc(r.id)}" class="px-3 py-1.5 rounded-xl bg-pink-50 hover:bg-pink-100 border border-pink-200 text-pink-700 font-bold text-[11px] transition cursor-pointer" title="Fire live webhook against this rule">
                            <i class="fa-solid fa-bolt mr-1" aria-hidden="true"></i>Test
                        </button>
                        <button type="button" data-action="toggle" data-id="${esc(r.id)}" data-active="${r.is_active ? '1' : '0'}" class="px-3 py-1.5 rounded-xl border font-bold text-[11px] transition cursor-pointer ${
                            r.is_active ? 'bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white' : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-700'
                        }">
                            ${r.is_active ? 'ON' : 'OFF'}
                        </button>
                        <button type="button" data-action="delete" data-id="${esc(r.id)}" class="px-2.5 py-1.5 rounded-xl bg-white hover:bg-red-50 border border-slate-200 hover:border-red-200 text-slate-500 hover:text-red-700 text-[11px] transition cursor-pointer" aria-label="Delete rule">
                            <i class="fa-solid fa-trash" aria-hidden="true"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');

        list.querySelectorAll('button[data-action]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const action = btn.getAttribute('data-action');
                const id = btn.getAttribute('data-id');
                if (action === 'toggle') {
                    const nextActive = btn.getAttribute('data-active') !== '1';
                    toggleRule(id, nextActive);
                } else if (action === 'delete') {
                    deleteRule(id);
                } else if (action === 'test') {
                    simulateWebhookForRule(id);
                }
            });
        });
    }

    function renderLogsList() {
        const container = document.getElementById('igDashLogsList');
        if (!container) return;
        if (!state.logs || state.logs.length === 0) {
            container.innerHTML = '<div class="text-xs text-slate-500 py-4 text-center">No webhook executions logged yet. Click <strong>Test</strong> on any active rule to verify live multi-tenant routing!</div>';
            return;
        }
        container.innerHTML = state.logs.slice(0, 10).map(function (l) {
            const ts = l.created_at ? new Date(l.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
            return `
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-xs">
                    <div class="min-w-0">
                        <div class="font-bold text-bikDark truncate">@${esc(l.sender_username || 'shopper')}: &quot;${esc(l.incoming_text || '')}&quot;</div>
                        <div class="text-[10px] text-slate-600 font-mono mt-0.5">${esc(l.trigger_type || 'event')} • ${esc(l.execution_mode)} • ${Number(l.latency_ms || 0)}ms</div>
                    </div>
                    <div class="text-right shrink-0">
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${l.status === 'processed' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'}">${esc(l.status)}</span>
                        <div class="text-[10px] text-slate-400 font-mono mt-0.5">${esc(ts)}</div>
                    </div>
                </div>
            `;
        }).join('');
    }

    async function loadDashboardData() {
        renderAuthVisibility();
        if (!state.token) return;
        try {
            const [acctRes, mediaRes, rulesRes, logsRes] = await Promise.all([
                apiFetch('/api/v1/instagram/account'),
                apiFetch('/api/v1/instagram/media'),
                apiFetch('/api/v1/instagram/rules'),
                apiFetch('/api/v1/instagram/logs'),
            ]);
            state.account = acctRes.connected ? acctRes.account : null;
            state.oauthMode = acctRes.oauth_mode || 'fallback';
            state.media = (mediaRes && mediaRes.items) || [];
            state.rules = Array.isArray(rulesRes) ? rulesRes : [];
            state.logs = Array.isArray(logsRes) ? logsRes : [];
            renderAccountCard();
            renderMediaPicker();
            renderRulesList();
            renderLogsList();
            updateLivePreview();
        } catch (err) {
            if (err && err.status === 401) {
                try { localStorage.removeItem('fc_backend_token'); } catch (_) {}
                renderAuthVisibility();
            } else {
                toast((err && err.message) || 'Could not reach FastAPI backend', 'error');
            }
        }
    }

    async function startInstagramConnect() {
        const handleInput = document.getElementById('igDashConnectHandle');
        const customHandle = handleInput ? handleInput.value.trim().replace(/^@+/, '') : '';
        const q = new URLSearchParams({ mode: 'json' });
        if (customHandle) q.set('handle', customHandle);
        try {
            const res = await apiFetch('/api/v1/auth/instagram/login?' + q.toString());
            if (res && res.mode === 'fallback' && res.state) {
                // Complete fallback callback smoothly via API so SPA doesn't lose scroll context
                const cbParams = new URLSearchParams({
                    code: 'local_test_code',
                    state: res.state,
                    format: 'json',
                });
                if (customHandle) cbParams.set('handle', customHandle);
                const cbRes = await apiFetch('/api/v1/auth/instagram/callback?' + cbParams.toString());
                state.account = cbRes.account;
                toast('Connected Instagram @' + cbRes.account.username + ' (60-day token active)!', 'success');
                await loadDashboardData();
            } else if (res && res.auth_url) {
                window.location.href = res.auth_url;
            }
        } catch (err) {
            toast((err && err.message) || 'Instagram OAuth launch failed', 'error');
        }
    }

    async function refreshInstagramToken() {
        try {
            await apiFetch('/api/v1/auth/instagram/refresh?force=true', { method: 'POST' });
            toast('60-day Instagram token refreshed!', 'success');
            await loadDashboardData();
        } catch (err) {
            toast((err && err.message) || 'Token refresh failed', 'error');
        }
    }

    async function disconnectInstagramAccount() {
        try {
            await apiFetch('/api/v1/instagram/account', { method: 'DELETE' });
            state.account = null;
            toast('Instagram account disconnected.', 'info');
            await loadDashboardData();
        } catch (err) {
            toast((err && err.message) || 'Disconnect failed', 'error');
        }
    }

    async function handleRuleFormSubmit(e) {
        e.preventDefault();
        const name = (document.getElementById('igRuleName') || {}).value || '';
        const triggerType = (document.getElementById('igRuleTriggerType') || {}).value || 'reel_comment';
        const kwRaw = (document.getElementById('igRuleKeywords') || {}).value || '';
        const matchAny = Boolean((document.getElementById('igRuleMatchAny') || {}).checked);
        const pubEnabled = Boolean((document.getElementById('igRulePublicReplyEnabled') || {}).checked);
        const pubText = (document.getElementById('igRulePublicReplyText') || {}).value || '';
        const followGate = Boolean((document.getElementById('igRuleFollowGate') || {}).checked);
        const bubble1 = (document.getElementById('igRuleBubble1') || {}).value || '';
        const bubble2 = (document.getElementById('igRuleBubble2') || {}).value || '';
        const ctaLabel = (document.getElementById('igRuleCtaLabel') || {}).value || '';
        const checkoutUrl = (document.getElementById('igRuleCheckoutUrl') || {}).value || '';

        const keywords = kwRaw.split(',').map(function (k) { return k.trim(); }).filter(Boolean);
        const payload = {
            name: name.trim(),
            trigger_type: triggerType,
            media_id: state.selectedMediaId || 'ALL',
            media_caption: state.selectedMediaCaption || null,
            keywords: keywords,
            match_any: matchAny || (keywords.length === 0),
            public_reply_enabled: pubEnabled,
            public_reply_text: pubText.trim() || null,
            follow_gate_enabled: followGate,
            dm_bubble_1: bubble1.trim(),
            dm_bubble_2: bubble2.trim() || null,
            cta_label: ctaLabel.trim() || null,
            checkout_url: checkoutUrl.trim() || null,
            is_active: true,
        };

        try {
            await apiFetch('/api/v1/instagram/rules', {
                method: 'POST',
                body: JSON.stringify(payload),
            });
            toast('Automation rule "' + payload.name + '" saved & activated!', 'success');
            await loadDashboardData();
        } catch (err) {
            toast((err && err.message) || 'Failed to save rule', 'error');
        }
    }

    async function toggleRule(ruleId, isActive) {
        try {
            await apiFetch('/api/v1/instagram/rules/' + encodeURIComponent(ruleId), {
                method: 'PATCH',
                body: JSON.stringify({ is_active: isActive }),
            });
            toast('Rule turned ' + (isActive ? 'ON' : 'OFF'), 'success');
            await loadDashboardData();
        } catch (err) {
            toast((err && err.message) || 'Failed to toggle rule', 'error');
        }
    }

    async function deleteRule(ruleId) {
        try {
            await apiFetch('/api/v1/instagram/rules/' + encodeURIComponent(ruleId), { method: 'DELETE' });
            toast('Automation rule deleted.', 'info');
            await loadDashboardData();
        } catch (err) {
            toast((err && err.message) || 'Delete failed', 'error');
        }
    }

    async function simulateWebhookForRule(ruleId) {
        const rule = (state.rules || []).find(function (r) { return r.id === ruleId; });
        if (!rule) return;
        if (!state.account) {
            toast('Connect your Instagram account in Step 1 first to simulate multi-tenant webhook routing.', 'error');
            return;
        }
        const kw = (rule.keywords && rule.keywords[0]) || 'price';
        const webhookPayload = {
            object: 'instagram',
            entry: [
                {
                    id: state.account.ig_user_id,
                    time: Math.floor(Date.now() / 1000),
                    changes: [
                        {
                            field: 'comments',
                            value: {
                                id: 'sim_comment_' + Date.now(),
                                text: 'Hey! ' + kw + ' please?',
                                from: { id: 'sim_shopper_01', username: 'priya_mumbai' },
                                media: { id: rule.media_id || 'ALL' },
                            },
                        },
                    ],
                },
            ],
        };
        try {
            const res = await apiFetch('/api/v1/webhooks/instagram', {
                method: 'POST',
                body: JSON.stringify(webhookPayload),
            });
            if (res && res.matched) {
                toast('Live Webhook Matched "' + rule.name + '" via ' + res.execution_mode + '! Logged below.', 'success');
            } else {
                toast('Webhook received (rule is paused or keyword did not match).', 'info');
            }
            await loadDashboardData();
        } catch (err) {
            toast((err && err.message) || 'Webhook test failed', 'error');
        }
    }

    function bindEvents() {
        const form = document.getElementById('igDashRuleForm');
        if (form) form.addEventListener('submit', handleRuleFormSubmit);

        ['igRuleBubble1', 'igRuleBubble2', 'igRuleCtaLabel', 'igRuleCheckoutUrl', 'igRulePublicReplyText'].forEach(function (id) {
            const el = document.getElementById(id);
            if (el) el.addEventListener('input', updateLivePreview);
        });
        const pubChk = document.getElementById('igRulePublicReplyEnabled');
        if (pubChk) pubChk.addEventListener('change', updateLivePreview);

        window.addEventListener('fc:auth-state-changed', function () {
            loadDashboardData();
        });
        window.addEventListener('storage', function (ev) {
            if (ev.key === 'fc_backend_token') loadDashboardData();
        });
    }

    function init() {
        if (!document.getElementById('ig-self-serve-dashboard')) return;
        handleOAuthReturnParams();
        bindEvents();
        loadDashboardData();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    window.FC_IG_DASHBOARD = {
        reload: loadDashboardData,
        connect: startInstagramConnect,
        getState: function () { return state; },
    };
})(window, document);
