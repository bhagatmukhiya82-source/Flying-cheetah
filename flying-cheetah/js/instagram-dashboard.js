/**
 * FLYING CHEETAH — UNIFIED INSTAGRAM AUTOMATION STUDIO & CHECKOUT CONTROLLER
 * Combines:
 *  - Seamless Google OAuth & Email/Password backend JWT auto-sync
 *  - 1-Click Official Instagram Business Login + Instant Sandbox Connect + Meta Dev-Mode Diagnostics
 *  - 4-Tab Unified Studio (Overview & 6 Viral Templates | Visual Automation Builder | Active Rules & Tester | Live Logs & Pipeline)
 *  - Visual Reel Picker, Quick Keyword Chips, 2-Bubble Human DM + Checkout Link Editor, Synchronized iPhone Preview
 *  - 2-Plan Subscription Engine (Normal ₹499 & Pro ₹1,499 + 7-Day Free Trial + Direct Bank UPI & Razorpay Checkout)
 */
(function (window, document) {
    'use strict';

    const state = {
        token: null,
        user: null,
        account: null,
        oauthMode: 'live',
        media: [],
        rules: [],
        logs: [],
        templates: [],
        analytics: null,
        subscription: null,
        plansMeta: null,
        activeTab: 'overview',
        selectedMediaId: 'ALL',
        selectedMediaCaption: 'All Reels & Posts (Wildcard)',
        editingRuleId: null,
        rulesSearchQuery: '',
        rulesFilterStatus: 'all',
        checkoutPlanId: 'pro',
        checkoutOrder: null,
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
        const statusEl = document.getElementById('igDashToastBar');
        if (statusEl) {
            statusEl.textContent = msg;
            statusEl.className = type === 'error'
                ? 'p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-900 text-xs font-bold flex items-center justify-between gap-2'
                : 'p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center justify-between gap-2';
            statusEl.classList.remove('hidden');
            clearTimeout(statusEl._t);
            statusEl._t = setTimeout(function () { statusEl.classList.add('hidden'); }, 6000);
        }
        if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.showAuthToast === 'function') {
            window.FC_AUTH_CORE.showAuthToast(msg, type === 'error' ? 'error' : 'success');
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

    async function ensureBackendTokenFromSupabase() {
        if (getAuthToken()) return getAuthToken();
        try {
            const sbClient = window.FC_BACKEND && window.FC_BACKEND.getClient ? window.FC_BACKEND.getClient() : null;
            if (!sbClient || !sbClient.auth || typeof sbClient.auth.getSession !== 'function') return null;
            const { data } = await sbClient.auth.getSession();
            const sbToken = data && data.session && data.session.access_token;
            if (sbToken && window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.exchangeSupabaseForBackendToken === 'function') {
                await window.FC_AUTH_CORE.exchangeSupabaseForBackendToken(sbToken, 3);
                return getAuthToken();
            }
        } catch (_) {}
        return getAuthToken();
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
            const errMsg = (body && (body.detail || body.message || body.error)) || ('HTTP ' + resp.status);
            const err = new Error(errMsg);
            err.status = resp.status;
            err.body = body;
            throw err;
        }
        return body;
    }

    // -------------------------------------------------------------------------
    // 1. Unified 4-Tab Navigation inside Studio Hub
    // -------------------------------------------------------------------------
    function switchStudioTab(tabName) {
        const valid = ['overview', 'builder', 'rules', 'logs'];
        const target = valid.includes(tabName) ? tabName : 'overview';
        state.activeTab = target;

        valid.forEach(function (t) {
            const panel = document.getElementById('igStudioPanel_' + t);
            const btn = document.getElementById('igStudioTab_' + t);
            if (panel) {
                if (t === target) {
                    panel.classList.remove('hidden');
                    panel.classList.add('fc-tab-fade');
                } else {
                    panel.classList.add('hidden');
                }
            }
            if (btn) {
                btn.setAttribute('aria-selected', t === target ? 'true' : 'false');
                btn.className = t === target
                    ? 'px-4 py-2.5 rounded-xl bg-gradient-to-r from-orange-600 via-pink-700 to-purple-700 text-white font-bold text-xs shadow-md transition flex items-center gap-2 cursor-pointer whitespace-nowrap'
                    : 'px-4 py-2.5 rounded-xl bg-white hover:bg-pink-50 border border-slate-200 text-slate-700 hover:text-pink-700 font-bold text-xs transition flex items-center gap-2 cursor-pointer whitespace-nowrap';
            }
        });
    }

    // -------------------------------------------------------------------------
    // 2. Render Auth Guard vs Unified Workspace
    // -------------------------------------------------------------------------
    function renderAuthState() {
        const guard = document.getElementById('igDashAuthGuard');
        const workspace = document.getElementById('igDashWorkspace');
        const userLabel = document.getElementById('igDashUserLabel');
        const planBadge = document.getElementById('igDashPlanBadge');
        if (!guard || !workspace) return;

        const hasToken = Boolean(state.token);
        guard.classList.toggle('hidden', hasToken);
        workspace.classList.toggle('hidden', !hasToken);

        if (hasToken && userLabel) {
            const displayName = (state.user && (state.user.full_name || state.user.name || state.user.email)) || 'Workspace';
            userLabel.textContent = displayName;
        }
        if (hasToken && planBadge) {
            const sub = state.subscription;
            const tier = (sub && sub.plan_tier) || (state.user && state.user.plan_tier) || 'trial_7d';
            const daysLeft = (sub && typeof sub.trial_days_left === 'number') ? sub.trial_days_left : 7;
            if (tier === 'pro') {
                planBadge.textContent = 'PRO PLAN ACTIVE';
                planBadge.className = 'px-2.5 py-1 rounded-full bg-purple-100 border border-purple-200 text-purple-800 text-[10px] font-black uppercase';
            } else if (tier === 'normal') {
                planBadge.textContent = 'NORMAL PLAN ACTIVE';
                planBadge.className = 'px-2.5 py-1 rounded-full bg-emerald-100 border border-emerald-200 text-emerald-800 text-[10px] font-black uppercase';
            } else {
                planBadge.textContent = '7-DAY FREE TRIAL (' + daysLeft + 'd left)';
                planBadge.className = 'px-2.5 py-1 rounded-full bg-pink-100 border border-pink-200 text-pink-800 text-[10px] font-black uppercase';
            }
        }
    }

    function showMetaErrorDiagnostic(errCode, errReason, errDesc) {
        const box = document.getElementById('igMetaErrorBox');
        if (!box) return;
        const combined = [errCode, errReason, errDesc].filter(Boolean).join(' — ');
        box.innerHTML =
            '<div class="flex flex-col sm:flex-row sm:items-start justify-between gap-4">' +
                '<div class="space-y-1.5 text-xs">' +
                    '<div class="font-extrabold text-amber-900 flex items-center gap-2">' +
                        '<i class="fa-solid fa-triangle-exclamation text-amber-600"></i>' +
                        '<span>Meta Instagram Login Notice: App is in Developer / Tester Mode</span>' +
                    '</div>' +
                    '<p class="text-amber-900/90 leading-relaxed">' +
                        'Meta returned: <code class="px-1.5 py-0.5 rounded bg-amber-100 font-mono text-[11px]">' + esc(combined || 'App in development') + '</code>. ' +
                        'While a Meta App is in <strong>Development Mode</strong>, Meta only allows Instagram accounts that are (1) switched to a free <strong>Creator or Business</strong> account AND (2) added as an <strong>Instagram Tester</strong> &amp; accepted at <a href="https://www.instagram.com/accounts/manage_access/" target="_blank" rel="noopener noreferrer" class="underline font-bold">instagram.com/accounts/manage_access</a>.' +
                    '</p>' +
                '</div>' +
                '<div class="flex flex-wrap gap-2 shrink-0">' +
                    '<button type="button" id="btnMetaErrSandbox" class="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-sm transition cursor-pointer">Instant Sandbox Connect ⚡</button>' +
                    '<button type="button" id="btnMetaErrClose" class="px-3 py-2 rounded-xl bg-white border border-amber-300 text-amber-900 font-bold text-xs cursor-pointer">Dismiss</button>' +
                '</div>' +
            '</div>';
        box.classList.remove('hidden');
        const sbBtn = document.getElementById('btnMetaErrSandbox');
        if (sbBtn) sbBtn.addEventListener('click', function () { handleSandboxConnect(); });
        const clBtn = document.getElementById('btnMetaErrClose');
        if (clBtn) clBtn.addEventListener('click', function () { box.classList.add('hidden'); });
    }

    function renderAccountCard() {
        const container = document.getElementById('igDashAccountCard');
        if (!container) return;

        if (!state.account) {
            container.innerHTML =
                '<div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">' +
                    '<div class="space-y-1.5">' +
                        '<div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-pink-50 border border-pink-200 text-pink-700 text-[11px] font-bold">' +
                            '<i class="fa-brands fa-instagram"></i>' +
                            '<span>Step 1 • Connect Your Instagram Business or Creator Account</span>' +
                        '</div>' +
                        '<h3 class="text-lg font-extrabold text-bikDark font-display">Connect with Instagram in 1 Click</h3>' +
                        '<p class="text-xs text-slate-600 max-w-xl leading-relaxed">Official Meta Instagram Business Login (60-day auto-refresh token, 0% DM commission). If your Meta App is still in Development Mode for non-testers, click <strong>Instant Sandbox Connect</strong> to build &amp; test automations immediately!</p>' +
                    '</div>' +
                    '<div class="flex flex-wrap items-center gap-2.5">' +
                        '<button type="button" id="btnIgOAuthConnect" class="px-5 py-3 rounded-xl bg-gradient-to-r from-orange-600 via-pink-700 to-purple-700 hover:from-orange-700 hover:via-pink-800 hover:to-purple-800 text-white font-bold text-xs sm:text-sm shadow-lg shadow-pink-500/20 flex items-center gap-2 transition cursor-pointer">' +
                            '<i class="fa-brands fa-instagram text-base"></i>' +
                            '<span>Connect Real Instagram</span>' +
                        '</button>' +
                        '<button type="button" id="btnIgSandboxConnect" class="px-4 py-3 rounded-xl bg-white hover:bg-pink-50 border border-pink-300 text-pink-800 font-bold text-xs flex items-center gap-2 transition cursor-pointer">' +
                            '<i class="fa-solid fa-bolt"></i>' +
                            '<span>Instant Sandbox Connect</span>' +
                        '</button>' +
                        '<button type="button" id="btnToggleMetaHelp" aria-label="Show Meta App in Development setup help" class="px-3.5 py-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer" title="Seeing App in Development?">' +
                            '<i class="fa-solid fa-circle-question" aria-hidden="true"></i>' +
                        '</button>' +
                    '</div>' +
                '</div>' +
                '<div id="igMetaHelpDrawer" class="hidden mt-4 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2">' +
                    '<div class="font-extrabold text-bikDark flex items-center gap-2"><i class="fa-brands fa-meta text-blue-600"></i><span>Why did Instagram say "App is in development"? (2-Minute Fix)</span></div>' +
                    '<ol class="list-decimal pl-5 space-y-1 leading-relaxed">' +
                        '<li>Make sure your Instagram account is a free <strong>Professional (Creator or Business)</strong> account (IG Settings ➔ Account type and tools ➔ Switch to professional account).</li>' +
                        '<li>While your Meta App is unpublished, add your IG username under <strong>Meta Developers ➔ App Roles ➔ Instagram Testers</strong>, then click <strong>Accept</strong> at <a href="https://www.instagram.com/accounts/manage_access/" target="_blank" rel="noopener noreferrer" class="text-pink-700 underline font-bold">instagram.com/accounts/manage_access</a>.</li>' +
                        '<li>To let <em>any</em> public customer connect without adding them as a tester, complete Meta App Review &amp; click <strong>Publish</strong> in your Meta App Dashboard.</li>' +
                    '</ol>' +
                '</div>';

            const btnLive = document.getElementById('btnIgOAuthConnect');
            if (btnLive) btnLive.addEventListener('click', handleOAuthConnect);
            const btnSb = document.getElementById('btnIgSandboxConnect');
            if (btnSb) btnSb.addEventListener('click', function () { handleSandboxConnect(); });
            const btnHelp = document.getElementById('btnToggleMetaHelp');
            if (btnHelp) {
                btnHelp.addEventListener('click', function () {
                    const d = document.getElementById('igMetaHelpDrawer');
                    if (d) d.classList.toggle('hidden');
                });
            }
            return;
        }

        const acct = state.account;
        const expiryStr = acct.token_expires_at ? new Date(acct.token_expires_at).toLocaleDateString('en-IN') : '60 days';
        const modeBadge = acct.is_mock
            ? '<span class="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">SANDBOX MODE</span>'
            : '<span class="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">● META LIVE CONNECTED</span>';

        container.innerHTML =
            '<div class="flex flex-col md:flex-row md:items-center justify-between gap-4">' +
                '<div class="flex items-center gap-3.5">' +
                    '<img src="' + esc(acct.profile_picture_url || 'images/flying_cheetah_logo_one_tail.png') + '" alt="Connected Instagram avatar" class="w-12 h-12 rounded-full object-cover border-2 border-pink-500 p-0.5 bg-white">' +
                    '<div>' +
                        '<div class="flex flex-wrap items-center gap-2">' +
                            '<span class="font-extrabold text-base text-bikDark">@' + esc(acct.username) + '</span>' +
                            modeBadge +
                            '<span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-mono font-bold">' + esc(acct.account_type || 'BUSINESS') + '</span>' +
                        '</div>' +
                        '<div class="text-[11px] text-slate-600 mt-0.5">IG ID: <code class="font-mono text-pink-700">' + esc(acct.ig_user_id) + '</code> • Token valid until <strong>' + esc(expiryStr) + '</strong></div>' +
                    '</div>' +
                '</div>' +
                '<div class="flex flex-wrap items-center gap-2">' +
                    (acct.is_mock
                        ? '<button type="button" id="btnIgUpgradeReal" class="px-3.5 py-2 rounded-xl bg-gradient-to-r from-pink-700 to-purple-700 text-white text-xs font-bold shadow-sm transition cursor-pointer"><i class="fa-brands fa-instagram mr-1"></i>Connect Real IG</button>'
                        : '') +
                    '<button type="button" id="btnIgRefreshToken" class="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-bold transition cursor-pointer"><i class="fa-solid fa-rotate mr-1 text-pink-700"></i>Refresh Token</button>' +
                    '<button type="button" id="btnIgDisconnect" class="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-bold transition cursor-pointer"><i class="fa-solid fa-link-slash mr-1"></i>Disconnect</button>' +
                '</div>' +
            '</div>';

        const upg = document.getElementById('btnIgUpgradeReal');
        if (upg) upg.addEventListener('click', handleOAuthConnect);
        const btnRefresh = document.getElementById('btnIgRefreshToken');
        if (btnRefresh) btnRefresh.addEventListener('click', handleRefreshToken);
        const btnDisc = document.getElementById('btnIgDisconnect');
        if (btnDisc) btnDisc.addEventListener('click', handleDisconnect);
    }

    function renderOverviewKPIs() {
        const a = state.analytics || {};
        const setTxt = function (id, val) {
            const el = document.getElementById(id);
            if (el) el.textContent = val;
        };
        setTxt('igKpiActiveRules', String(a.active_rules != null ? a.active_rules : state.rules.filter(function (r) { return r.is_active; }).length));
        setTxt('igKpiTotalTriggers', String(a.total_triggers != null ? a.total_triggers : state.logs.length));
        setTxt('igKpiContacts', String(a.unique_contacts != null ? a.unique_contacts : 0));
        setTxt('igKpiLatency', (a.avg_latency_ms ? a.avg_latency_ms + 'ms' : '< 1.4s'));
    }

    function renderTemplatesGrid() {
        const grid = document.getElementById('igDashTemplatesGrid');
        if (!grid) return;
        const list = state.templates || [];
        if (!list.length) {
            grid.innerHTML = '<div class="col-span-full text-xs text-slate-500 p-4 text-center">Loading 1-click automation templates...</div>';
            return;
        }
        grid.innerHTML = list.map(function (tpl) {
            return (
                '<div class="rounded-2xl border border-slate-200 hover:border-pink-400 bg-white p-4 shadow-sm hover:shadow-md transition flex flex-col justify-between gap-3 group">' +
                    '<div class="space-y-2">' +
                        '<div class="flex items-center justify-between gap-2">' +
                            '<span class="px-2 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-pink-700 text-[10px] font-black uppercase">' + esc(tpl.badge || tpl.category) + '</span>' +
                            '<span class="text-[10px] font-mono text-slate-500">' + esc(tpl.trigger_type) + '</span>' +
                        '</div>' +
                        '<h4 class="font-extrabold text-sm text-bikDark leading-snug group-hover:text-pink-700 transition">' + esc(tpl.name) + '</h4>' +
                        '<p class="text-[11px] text-slate-600 line-clamp-2">' + esc(tpl.dm_bubble_1) + '</p>' +
                        '<div class="flex flex-wrap gap-1 pt-0.5">' +
                            (tpl.keywords || []).slice(0, 4).map(function (k) {
                                return '<span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">' + esc(k.toUpperCase()) + '</span>';
                            }).join('') +
                        '</div>' +
                    '</div>' +
                    '<button type="button" data-use-tpl="' + esc(tpl.id) + '" class="w-full py-2.5 rounded-xl bg-pink-50 hover:bg-pink-700 text-pink-800 hover:text-white border border-pink-200 font-bold text-xs transition cursor-pointer">' +
                        '<i class="fa-solid fa-wand-magic-sparkles mr-1.5"></i>Use Template in Builder ➔' +
                    '</button>' +
                '</div>'
            );
        }).join('');

        grid.querySelectorAll('[data-use-tpl]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const tplId = btn.getAttribute('data-use-tpl');
                const tpl = state.templates.find(function (t) { return t.id === tplId; });
                if (!tpl) return;
                applyTemplateToBuilder(tpl);
            });
        });
    }

    function applyTemplateToBuilder(tpl) {
        const setVal = function (id, val) { const el = document.getElementById(id); if (el) el.value = val; };
        const setChk = function (id, val) { const el = document.getElementById(id); if (el) el.checked = Boolean(val); };

        setVal('igRuleName', tpl.name || '');
        setVal('igRuleTriggerType', tpl.trigger_type || 'reel_comment');
        setVal('igRuleKeywords', (tpl.keywords || []).map(function (k) { return k.toUpperCase(); }).join(', '));
        setChk('igRuleMatchAny', false);
        setChk('igRuleFollowGate', Boolean(tpl.follow_gate_enabled));
        setChk('igRulePublicReplyEnabled', Boolean(tpl.public_reply_enabled));
        setVal('igRulePublicReplyText', tpl.public_reply_text || '');
        setVal('igRuleBubble1', tpl.dm_bubble_1 || '');
        setVal('igRuleBubble2', tpl.dm_bubble_2 || '');
        setVal('igRuleCtaLabel', tpl.cta_label || 'Shop Now');
        setVal('igRuleCheckoutUrl', tpl.checkout_url || 'https://flying-cheetah.vercel.app/store');

        updatePreview();
        switchStudioTab('builder');
        toast('Template "' + tpl.name + '" loaded! Customize & click Save & Activate.', 'success');
    }

    function renderMediaPicker() {
        const grid = document.getElementById('igDashMediaGrid');
        if (!grid) return;

        const allCard = {
            id: 'ALL',
            media_type: 'WILDCARD',
            caption: 'Trigger on ALL Reels, Posts & Future Uploads (Recommended)',
            thumbnail_url: 'images/instagram_reel_to_dm_flow_light.png',
            likes_count: null,
            comments_count: null,
        };
        const items = [allCard].concat(state.media || []);

        grid.innerHTML = items.map(function (m) {
            const selected = state.selectedMediaId === m.id;
            const ring = selected
                ? 'border-2 border-pink-600 bg-pink-50/60 shadow-md ring-2 ring-pink-200'
                : 'border border-slate-200 bg-white hover:border-pink-300';
            const stats = m.likes_count != null
                ? '<div class="text-[10px] text-slate-500 font-mono mt-1">♥ ' + Number(m.likes_count).toLocaleString('en-IN') + ' • 💬 ' + Number(m.comments_count || 0).toLocaleString('en-IN') + '</div>'
                : '<div class="text-[10px] text-pink-700 font-bold mt-1">Applies globally</div>';

            return (
                '<button type="button" data-media-id="' + esc(m.id) + '" data-media-caption="' + esc(m.caption || m.id) + '" class="ig-media-card text-left p-2.5 rounded-2xl transition cursor-pointer flex flex-col justify-between ' + ring + '">' +
                    '<div class="relative overflow-hidden rounded-xl aspect-video bg-slate-100 mb-2">' +
                        '<img src="' + esc(m.thumbnail_url || m.media_url || 'images/instagram_automation_dashboard.jpg') + '" alt="Reel thumbnail" class="w-full h-full object-cover" loading="lazy">' +
                        '<span class="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md bg-slate-900/80 text-white text-[9px] font-bold uppercase">' + esc(m.media_type || 'REEL') + '</span>' +
                        (selected ? '<span class="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-pink-600 text-white flex items-center justify-center text-[10px]"><i class="fa-solid fa-check"></i></span>' : '') +
                    '</div>' +
                    '<div class="text-[11px] font-bold text-slate-800 line-clamp-2">' + esc(m.caption || m.id) + '</div>' +
                    stats +
                '</button>'
            );
        }).join('');

        grid.querySelectorAll('.ig-media-card').forEach(function (btn) {
            btn.addEventListener('click', function () {
                state.selectedMediaId = btn.getAttribute('data-media-id') || 'ALL';
                state.selectedMediaCaption = btn.getAttribute('data-media-caption') || 'All Reels & Posts';
                renderMediaPicker();
                updatePreview();
            });
        });
    }

    function renderRulesList() {
        const list = document.getElementById('igDashRulesList');
        const countEl = document.getElementById('igDashRulesCount');
        const tabCountEl = document.getElementById('igStudioTabRulesBadge');
        if (countEl) countEl.textContent = String(state.rules.length);
        if (tabCountEl) tabCountEl.textContent = String(state.rules.length);
        if (!list) return;

        if (!state.rules.length) {
            list.innerHTML =
                '<div class="p-6 rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-center text-xs text-slate-600 space-y-2">' +
                    '<div class="font-bold text-slate-800">No automation rules created yet.</div>' +
                    '<p>Pick a 1-click template or build your first Reel Comment-to-DM rule in under 30 seconds.</p>' +
                    '<button type="button" id="btnEmptyCreateRule" class="px-4 py-2 rounded-xl bg-pink-700 text-white font-bold text-xs cursor-pointer">Open Automation Builder ➔</button>' +
                '</div>';
            const emptyBtn = document.getElementById('btnEmptyCreateRule');
            if (emptyBtn) emptyBtn.addEventListener('click', function () { switchStudioTab('builder'); });
            return;
        }

        const q = (state.rulesSearchQuery || '').trim().toLowerCase();
        const f = state.rulesFilterStatus || 'all';
        const filteredRules = state.rules.filter(function (r) {
            if (f === 'active' && !r.is_active) return false;
            if (f === 'paused' && r.is_active) return false;
            if (!q) return true;
            const hay = [r.name, r.trigger_type, r.dm_bubble_1, (r.keywords || []).join(' ')].join(' ').toLowerCase();
            return hay.includes(q);
        });

        if (!filteredRules.length) {
            list.innerHTML =
                '<div class="p-5 rounded-2xl border border-dashed border-slate-200 bg-slate-50 text-center text-xs text-slate-500">' +
                    'No rules match your current filter. Clear search or switch filter to <strong>All</strong>.' +
                '</div>';
            return;
        }

        list.innerHTML = filteredRules.map(function (r) {
            const kwHtml = r.match_any
                ? '<span class="px-2 py-0.5 rounded-md bg-purple-100 text-purple-800 font-mono text-[10px] font-bold">ANY COMMENT</span>'
                : (r.keywords || []).map(function (k) {
                    return '<span class="px-2 py-0.5 rounded-md bg-pink-50 border border-pink-200 text-pink-800 font-mono text-[10px] font-bold">' + esc(k) + '</span>';
                }).join(' ');
            const toggleCls = r.is_active
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-slate-200 text-slate-700 border-slate-300';

            return (
                '<div class="p-4 rounded-2xl border border-slate-200 bg-white shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-rule-id="' + esc(r.id) + '">' +
                    '<div class="space-y-1.5 min-w-0">' +
                        '<div class="flex flex-wrap items-center gap-2">' +
                            '<span class="font-extrabold text-sm text-bikDark">' + esc(r.name) + '</span>' +
                            '<span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-mono uppercase">' + esc(r.trigger_type) + '</span>' +
                            (r.follow_gate_enabled ? '<span class="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">Follow Gate</span>' : '') +
                        '</div>' +
                        '<div class="flex flex-wrap items-center gap-1.5">' + kwHtml + '</div>' +
                        '<div class="text-[11px] text-slate-600 truncate"><strong>DM:</strong> ' + esc(r.dm_bubble_1) + '</div>' +
                        '<div class="text-[10px] text-slate-500 font-mono fc-tabular">Media: ' + esc(r.media_id || 'ALL') + ' • Triggered: <strong>' + Number(r.trigger_count || 0) + '×</strong></div>' +
                    '</div>' +
                    '<div class="flex flex-wrap items-center gap-2 shrink-0">' +
                        '<button type="button" data-action="test" data-id="' + esc(r.id) + '" class="px-3 py-1.5 rounded-lg bg-pink-50 hover:bg-pink-100 border border-pink-200 text-pink-800 text-[11px] font-bold cursor-pointer"><i class="fa-solid fa-bolt mr-1" aria-hidden="true"></i>Test Live</button>' +
                        '<button type="button" data-action="edit" data-id="' + esc(r.id) + '" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer"><i class="fa-solid fa-pen mr-1" aria-hidden="true"></i>Edit</button>' +
                        '<button type="button" data-action="toggle" data-id="' + esc(r.id) + '" data-active="' + (r.is_active ? '1' : '0') + '" class="px-3 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition ' + toggleCls + '">' + (r.is_active ? '● ON' : '○ OFF') + '</button>' +
                        '<button type="button" data-action="delete" data-id="' + esc(r.id) + '" aria-label="Delete automation rule" class="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-[11px] font-bold cursor-pointer" title="Delete rule"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>' +
                    '</div>' +
                '</div>'
            );
        }).join('');

        list.querySelectorAll('button[data-action]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const action = btn.getAttribute('data-action');
                const id = btn.getAttribute('data-id');
                if (action === 'toggle') {
                    handleToggleRule(id, btn.getAttribute('data-active') !== '1');
                } else if (action === 'edit') {
                    startEditRule(id);
                } else if (action === 'delete') {
                    handleDeleteRule(id);
                } else if (action === 'test') {
                    handleTestRuleWebhook(id);
                }
            });
        });
    }

    function renderLogsList() {
        const list = document.getElementById('igDashLogsList');
        const tabBadge = document.getElementById('igStudioTabLogsBadge');
        if (tabBadge) tabBadge.textContent = String(state.logs.length);
        if (!list) return;

        if (!state.logs.length) {
            list.innerHTML =
                '<div class="p-6 rounded-2xl border border-dashed border-slate-200 bg-slate-50 text-center text-xs text-slate-500">' +
                    'No webhook executions yet. Click <strong>Test Live</strong> on any rule to see live Render FastAPI + 24/7 Cloud n8n traces here.' +
                '</div>';
            return;
        }

        list.innerHTML = state.logs.slice(0, 20).map(function (log) {
            const ts = log.created_at ? new Date(log.created_at).toLocaleTimeString('en-IN') : '';
            return (
                '<div class="p-3.5 rounded-xl border border-slate-200 bg-white text-xs space-y-1 shadow-xs">' +
                    '<div class="flex flex-wrap items-center justify-between gap-2">' +
                        '<span class="font-bold text-bikDark">' + esc(log.sender_username || log.sender_id || '@ig_shopper') + ' <span class="font-normal text-slate-500">(' + esc(log.trigger_type || 'webhook') + ')</span></span>' +
                        '<span class="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-mono text-[10px] font-bold">' + esc(log.status || 'processed') + ' • ' + Number(log.latency_ms || 0) + 'ms</span>' +
                    '</div>' +
                    '<div class="text-slate-700">&ldquo;' + esc(log.incoming_text || '') + '&rdquo;</div>' +
                    '<div class="text-[10px] text-slate-500 font-mono">Intent: ' + esc(log.detected_intent || 'matched_rule') + ' • Engine: ' + esc(log.execution_mode || 'cloud_n8n') + ' • ' + esc(ts) + '</div>' +
                '</div>'
            );
        }).join('');
    }

    function updatePreview() {
        const b1 = (document.getElementById('igRuleBubble1') || {}).value || '';
        const b2 = (document.getElementById('igRuleBubble2') || {}).value || '';
        const pub = (document.getElementById('igRulePublicReplyText') || {}).value || '';
        const pubOn = Boolean((document.getElementById('igRulePublicReplyEnabled') || {}).checked);
        const cta = (document.getElementById('igRuleCtaLabel') || {}).value || '1-Tap UPI Checkout';
        const kw = (document.getElementById('igRuleKeywords') || {}).value || 'PRICE';
        const firstKw = kw.split(',')[0].trim() || 'PRICE';

        const prevB1 = document.getElementById('igPrevBubble1');
        const prevB2 = document.getElementById('igPrevBubble2');
        const prevPub = document.getElementById('igPrevPublicReply');
        const prevCta = document.getElementById('igPrevCtaBtn');
        const prevMedia = document.getElementById('igPrevSelectedMedia');
        const prevShopper = document.getElementById('igPrevShopperComment');

        if (prevB1) prevB1.textContent = b1 || 'Hey! Thanks for commenting—here is your direct link:';
        if (prevB2) {
            prevB2.textContent = b2;
            prevB2.classList.toggle('hidden', !b2.trim());
        }
        if (prevPub) {
            prevPub.textContent = pub || 'Just DMed you the link! ✨';
            prevPub.classList.toggle('hidden', !pubOn);
        }
        if (prevCta) prevCta.textContent = cta + ' ➔';
        if (prevMedia) prevMedia.textContent = state.selectedMediaCaption;
        if (prevShopper) prevShopper.textContent = firstKw + ' please! 🔥';

        const b1Count = document.getElementById('igRuleB1Count');
        const b2Count = document.getElementById('igRuleB2Count');
        const ctaCount = document.getElementById('igRuleCtaCount');
        if (b1Count) {
            b1Count.textContent = b1.length + ' / 640';
            b1Count.className = b1.length > 640 ? 'text-[10px] font-mono font-bold text-red-600' : 'text-[10px] font-mono text-slate-500';
        }
        if (b2Count) {
            b2Count.textContent = b2.length + ' / 640';
            b2Count.className = b2.length > 640 ? 'text-[10px] font-mono font-bold text-red-600' : 'text-[10px] font-mono text-slate-500';
        }
        if (ctaCount) {
            ctaCount.textContent = cta.length + ' / 20';
            ctaCount.className = cta.length > 20 ? 'text-[10px] font-mono font-bold text-red-600' : 'text-[10px] font-mono text-slate-500';
        }
    }

    // -------------------------------------------------------------------------
    // 3. Actions (Real IG OAuth, Sandbox Connect, Rules CRUD, Live Webhook Test)
    // -------------------------------------------------------------------------
    async function handleOAuthConnect() {
        if (!state.token) {
            if (window.FC_AUTH && window.FC_AUTH.openAuthModal) window.FC_AUTH.openAuthModal('trial');
            return;
        }
        try {
            const returnUrl = window.location.origin + window.location.pathname;
            const res = await apiFetch('/api/v1/auth/instagram/login?mode=json&return_url=' + encodeURIComponent(returnUrl));
            if (res && res.auth_url) {
                if (res.mode === 'live') {
                    window.location.href = res.auth_url;
                } else {
                    const cbUrl = res.auth_url + (res.auth_url.includes('?') ? '&' : '?') + 'format=json';
                    const cbResp = await fetch(cbUrl, { headers: { Accept: 'application/json' } });
                    const cbData = await cbResp.json().catch(function () { return null; });
                    if (cbResp.ok && cbData && cbData.account) {
                        state.account = cbData.account;
                        toast('Connected @' + cbData.account.username + ' successfully!', 'success');
                        await refreshWorkspaceData();
                    } else {
                        throw new Error((cbData && cbData.detail) || 'Instagram OAuth connection failed');
                    }
                }
            }
        } catch (err) {
            toast('Could not start Instagram OAuth: ' + err.message, 'error');
        }
    }

    async function handleSandboxConnect(customHandle) {
        if (!state.token) {
            if (window.FC_AUTH && window.FC_AUTH.openAuthModal) window.FC_AUTH.openAuthModal('trial');
            return;
        }
        try {
            const handle = customHandle || (state.user && state.user.email ? state.user.email.split('@')[0].replace(/[^a-zA-Z0-9._]/g, '') : 'flyingcheetah_shop');
            const res = await apiFetch('/api/v1/instagram/connect-sandbox', {
                method: 'POST',
                body: JSON.stringify({ username: handle }),
            });
            if (res && res.account) {
                state.account = res.account;
                const errBox = document.getElementById('igMetaErrorBox');
                if (errBox) errBox.classList.add('hidden');
                toast(res.message || ('Connected @' + res.account.username + ' in Instant Sandbox Mode!'), 'success');
                await refreshWorkspaceData();
            }
        } catch (err) {
            toast('Sandbox connect failed: ' + err.message, 'error');
        }
    }

    async function handleRefreshToken() {
        try {
            const res = await apiFetch('/api/v1/auth/instagram/refresh', { method: 'POST' });
            if (res && res.account) {
                state.account = res.account;
                renderAccountCard();
                toast('Instagram 60-day token refreshed!', 'success');
            }
        } catch (err) {
            toast('Token refresh failed: ' + err.message, 'error');
        }
    }

    async function handleDisconnect() {
        try {
            await apiFetch('/api/v1/instagram/account', { method: 'DELETE' });
            state.account = null;
            renderAccountCard();
            toast('Instagram account disconnected.', 'info');
        } catch (err) {
            toast('Disconnect failed: ' + err.message, 'error');
        }
    }

    function startEditRule(ruleId) {
        const rule = state.rules.find(function (r) { return r.id === ruleId; });
        if (!rule) return;
        state.editingRuleId = rule.id;
        state.selectedMediaId = rule.media_id || 'ALL';
        state.selectedMediaCaption = rule.media_caption || (rule.media_id === 'ALL' ? 'All Reels & Posts' : rule.media_id);

        const setVal = function (id, val) { const el = document.getElementById(id); if (el) el.value = val; };
        const setChk = function (id, val) { const el = document.getElementById(id); if (el) el.checked = Boolean(val); };

        setVal('igRuleName', rule.name || '');
        setVal('igRuleTriggerType', rule.trigger_type || 'reel_comment');
        setVal('igRuleKeywords', (rule.keywords || []).map(function (k) { return String(k).toUpperCase(); }).join(', '));
        setChk('igRuleMatchAny', Boolean(rule.match_any));
        setChk('igRuleFollowGate', Boolean(rule.follow_gate_enabled));
        setChk('igRulePublicReplyEnabled', Boolean(rule.public_reply_enabled));
        setVal('igRulePublicReplyText', rule.public_reply_text || '');
        setVal('igRuleBubble1', rule.dm_bubble_1 || '');
        setVal('igRuleBubble2', rule.dm_bubble_2 || '');
        setVal('igRuleCtaLabel', rule.cta_label || '1-Tap UPI Checkout');
        setVal('igRuleCheckoutUrl', rule.checkout_url || 'https://flying-cheetah.vercel.app/store');

        const banner = document.getElementById('igRuleEditBanner');
        const bannerName = document.getElementById('igRuleEditBannerName');
        const saveBtn = document.getElementById('btnSaveIgRule');
        if (bannerName) bannerName.textContent = rule.name;
        if (banner) banner.classList.remove('hidden');
        if (saveBtn) saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk mr-1.5" aria-hidden="true"></i>Update Automation Rule';

        renderMediaPicker();
        updatePreview();
        switchStudioTab('builder');
        toast('Editing "' + rule.name + '" — update any field and click Update Automation Rule.', 'info');
    }

    function cancelEditRule() {
        state.editingRuleId = null;
        const banner = document.getElementById('igRuleEditBanner');
        const saveBtn = document.getElementById('btnSaveIgRule');
        if (banner) banner.classList.add('hidden');
        if (saveBtn) saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk mr-1.5" aria-hidden="true"></i>Save &amp; Activate Automation Rule';
    }

    async function handleCreateRule(ev) {
        ev.preventDefault();
        if (!state.token) {
            if (window.FC_AUTH && window.FC_AUTH.openAuthModal) window.FC_AUTH.openAuthModal('trial');
            return;
        }
        const btn = document.getElementById('btnSaveIgRule');
        const name = ((document.getElementById('igRuleName') || {}).value || '').trim();
        const triggerType = (document.getElementById('igRuleTriggerType') || {}).value || 'reel_comment';
        const kwRaw = ((document.getElementById('igRuleKeywords') || {}).value || '').trim();
        const keywords = kwRaw ? kwRaw.split(',').map(function (k) { return k.trim(); }).filter(Boolean) : [];
        const matchAny = Boolean((document.getElementById('igRuleMatchAny') || {}).checked);
        const pubEnabled = Boolean((document.getElementById('igRulePublicReplyEnabled') || {}).checked);
        const pubText = ((document.getElementById('igRulePublicReplyText') || {}).value || '').trim();
        const followGate = Boolean((document.getElementById('igRuleFollowGate') || {}).checked);
        const bubble1 = ((document.getElementById('igRuleBubble1') || {}).value || '').trim();
        const bubble2 = ((document.getElementById('igRuleBubble2') || {}).value || '').trim();
        const ctaLabel = ((document.getElementById('igRuleCtaLabel') || {}).value || '').trim();
        const checkoutUrl = ((document.getElementById('igRuleCheckoutUrl') || {}).value || '').trim();

        if (!name || !bubble1) {
            toast('Please provide a rule name and DM Bubble 1 message.', 'error');
            return;
        }
        if (bubble1.length > 640 || bubble2.length > 640) {
            toast('Each DM bubble must stay within 640 characters for Meta Graph API compliance.', 'error');
            return;
        }
        if (ctaLabel.length > 20) {
            toast('Meta CTA button label must be 20 characters or fewer.', 'error');
            return;
        }
        if (checkoutUrl && !checkoutUrl.startsWith('https://')) {
            toast('Checkout URL must start with https://', 'error');
            return;
        }

        const isEditing = Boolean(state.editingRuleId);
        if (btn) {
            btn.disabled = true;
            btn.textContent = isEditing ? 'Updating Rule…' : 'Saving & Activating…';
        }
        const rulePayload = {
            name: name,
            trigger_type: triggerType,
            media_id: state.selectedMediaId || 'ALL',
            media_caption: state.selectedMediaCaption,
            keywords: keywords,
            match_any: matchAny,
            public_reply_enabled: pubEnabled,
            public_reply_text: pubText || null,
            follow_gate_enabled: followGate,
            dm_bubble_1: bubble1,
            dm_bubble_2: bubble2 || null,
            cta_label: ctaLabel || null,
            checkout_url: checkoutUrl || null,
        };
        try {
            if (isEditing) {
                const editId = state.editingRuleId;
                const updated = await apiFetch('/api/v1/instagram/rules/' + encodeURIComponent(editId), {
                    method: 'PATCH',
                    body: JSON.stringify(rulePayload),
                });
                state.rules = state.rules.map(function (r) { return r.id === editId ? updated : r; });
                cancelEditRule();
                renderRulesList();
                renderOverviewKPIs();
                switchStudioTab('rules');
                toast('Rule "' + updated.name + '" updated & synced live!', 'success');
            } else {
                rulePayload.is_active = true;
                const created = await apiFetch('/api/v1/instagram/rules', {
                    method: 'POST',
                    body: JSON.stringify(rulePayload),
                });
                state.rules.unshift(created);
                renderRulesList();
                renderOverviewKPIs();
                switchStudioTab('rules');
                toast('Rule "' + created.name + '" is now LIVE 24/7!', 'success');
            }
        } catch (err) {
            toast('Could not save rule: ' + err.message, 'error');
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = state.editingRuleId
                    ? '<i class="fa-solid fa-floppy-disk mr-1.5" aria-hidden="true"></i>Update Automation Rule'
                    : '<i class="fa-solid fa-floppy-disk mr-1.5" aria-hidden="true"></i>Save &amp; Activate Automation Rule';
            }
        }
    }

    async function handleToggleRule(ruleId, nextActive) {
        try {
            const updated = await apiFetch('/api/v1/instagram/rules/' + encodeURIComponent(ruleId), {
                method: 'PATCH',
                body: JSON.stringify({ is_active: nextActive }),
            });
            state.rules = state.rules.map(function (r) { return r.id === ruleId ? updated : r; });
            renderRulesList();
            renderOverviewKPIs();
            toast('Rule "' + updated.name + '" turned ' + (nextActive ? 'ON' : 'OFF') + '.', 'success');
        } catch (err) {
            toast('Could not toggle rule: ' + err.message, 'error');
        }
    }

    async function handleDeleteRule(ruleId) {
        try {
            await apiFetch('/api/v1/instagram/rules/' + encodeURIComponent(ruleId), { method: 'DELETE' });
            state.rules = state.rules.filter(function (r) { return r.id !== ruleId; });
            renderRulesList();
            renderOverviewKPIs();
            toast('Rule deleted.', 'info');
        } catch (err) {
            toast('Could not delete rule: ' + err.message, 'error');
        }
    }

    async function handleTestRuleWebhook(ruleId) {
        const rule = state.rules.find(function (r) { return r.id === ruleId; });
        if (!rule) return;
        const sampleKw = (rule.keywords && rule.keywords[0]) || 'PRICE';
        const sampleText = sampleKw + ' please! Send details';
        const igAccountId = (state.account && state.account.ig_user_id) || 'demo_ig_acct';

        toast('Testing "' + rule.name + '" live against Render FastAPI + Cloud n8n...', 'info');
        try {
            const res = await apiFetch('/api/v1/ig-studio?action=trigger', {
                method: 'POST',
                body: JSON.stringify({
                    automation_id: rule.id,
                    rule_id: rule.id,
                    ig_account_id: igAccountId,
                    trigger_type: rule.trigger_type,
                    username: '@mumbai_live_tester',
                    name: 'Live Test Shopper',
                    text: sampleText,
                    is_follower: true,
                    source: 'unified_studio_test',
                }),
            });
            toast('LIVE TEST PASSED (' + (res.execution_mode || '200 OK') + ')! DM: "' + (res.private_dm_bubble_1 || rule.dm_bubble_1).slice(0, 75) + '..."', 'success');
            await refreshWorkspaceData();
            switchStudioTab('logs');
        } catch (err) {
            toast('Webhook test failed: ' + err.message, 'error');
        }
    }

    async function testLiveCloudN8n(target, scenario) {
        if (!state.token) {
            if (window.FC_AUTH && window.FC_AUTH.openAuthModal) window.FC_AUTH.openAuthModal('trial');
            return;
        }
        const outBox = document.getElementById('igCloudN8nTestResult');
        if (outBox) {
            outBox.classList.remove('hidden');
            outBox.textContent = '⚡ Firing live Cloud n8n (' + target + ' → ' + scenario + ') + syncing Supabase Mumbai CRM…';
        }
        try {
            const res = await apiFetch('/api/v1/instagram/test-cloud-n8n', {
                method: 'POST',
                body: JSON.stringify({ target: target, scenario: scenario }),
            });
            const n8n = res.n8n_response || {};
            const summaryLines = [
                '✅ LIVE 24/7 CLOUD N8N EXECUTED (' + res.latency_ms + 'ms • ' + (n8n.supabase_crm_status || 'synced_live_supabase') + ')',
                'Workflow: ' + (n8n.workflow || target),
                'Intent / Badge: ' + (n8n.detected_intent || n8n.priority_badge || scenario),
            ];
            if (n8n.public_comment_reply) {
                summaryLines.push('Public Reel Reply: "' + n8n.public_comment_reply + '"');
            }
            if (n8n.dm_bubble_1) {
                summaryLines.push('DM Bubble 1: "' + n8n.dm_bubble_1 + '"');
            }
            if (n8n.dm_bubble_2) {
                summaryLines.push('DM Bubble 2: "' + n8n.dm_bubble_2.replace(/\n/g, ' ') + '"');
            }
            if (n8n.auto_response) {
                summaryLines.push('Website Auto-Response: "' + n8n.auto_response + '"');
            }
            if (outBox) {
                outBox.innerHTML = summaryLines.map(function (line, i) {
                    return '<div class="' + (i === 0 ? 'text-emerald-400 font-bold' : 'text-slate-200') + '">' + esc(line) + '</div>';
                }).join('');
            }
            toast('Cloud n8n (' + scenario + ') executed in ' + res.latency_ms + 'ms & synced to Supabase Mumbai!', 'success');
            await refreshWorkspaceData();
        } catch (err) {
            if (outBox) {
                outBox.textContent = '❌ Cloud n8n test error: ' + err.message;
            }
            toast('Cloud n8n test error: ' + err.message, 'error');
        }
    }

    // -------------------------------------------------------------------------
    // 4. 2-Plan Subscription & UPI / Razorpay Checkout Modal
    // -------------------------------------------------------------------------
    function getBillingSelection() {
        const st = window.IG_PRICING_STATE || { billing: 'monthly', currency: 'INR' };
        return { billing: st.billing || 'monthly', currency: st.currency || 'INR' };
    }

    function openPlanCheckoutModal(planId, preferTrial) {
        const modal = document.getElementById('igCheckoutModal');
        if (!modal) return;
        state.checkoutPlanId = planId === 'normal' ? 'normal' : 'pro';
        state.checkoutOrder = null;

        if (!state.token) {
            toast('Sign in (or continue with Google) to activate your 7-Day Free Trial or upgrade!', 'info');
            if (window.FC_AUTH && window.FC_AUTH.openAuthModal) {
                window.FC_AUTH.openAuthModal('trial');
            }
            return;
        }

        const sel = getBillingSelection();
        const isNormal = state.checkoutPlanId === 'normal';
        const priceInr = isNormal
            ? (sel.billing === 'annual' ? 4788 : 499)
            : (sel.billing === 'annual' ? 14388 : 1499);
        const monthlyLabel = isNormal
            ? (sel.billing === 'annual' ? '₹399/mo (billed ₹4,788/yr)' : '₹499/month')
            : (sel.billing === 'annual' ? '₹1,199/mo (billed ₹14,388/yr)' : '₹1,499/month');

        const titleEl = document.getElementById('igCheckoutTitle');
        const priceEl = document.getElementById('igCheckoutPriceLabel');
        const upiBox = document.getElementById('igCheckoutUpiArea');
        const statusEl = document.getElementById('igCheckoutStatus');

        if (titleEl) titleEl.textContent = (isNormal ? 'Normal Plan' : 'Pro Plan') + ' — 7-Day Free Trial or Instant UPI';
        if (priceEl) priceEl.textContent = monthlyLabel + ' • Total if paying today: ₹' + priceInr.toLocaleString('en-IN');
        if (upiBox) upiBox.classList.add('hidden');
        if (statusEl) {
            statusEl.classList.add('hidden');
            statusEl.textContent = '';
        }

        modal.classList.remove('hidden');
        modal.classList.add('flex');

        if (!preferTrial) {
            generateCheckoutOrder();
        }
    }

    function closePlanCheckoutModal() {
        const modal = document.getElementById('igCheckoutModal');
        if (modal) {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }
    }

    async function activateSevenDayTrialFromModal() {
        const statusEl = document.getElementById('igCheckoutStatus');
        try {
            const res = await apiFetch('/api/v1/payments/start-trial', {
                method: 'POST',
                body: JSON.stringify({ plan_id: state.checkoutPlanId }),
            });
            toast(res.message || '7-Day Free Trial Activated!', 'success');
            if (statusEl) {
                statusEl.textContent = '✅ ' + (res.message || '7-Day Free Trial Activated!');
                statusEl.className = 'p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold';
                statusEl.classList.remove('hidden');
            }
            await refreshWorkspaceData();
            setTimeout(closePlanCheckoutModal, 1400);
        } catch (err) {
            toast('Could not start trial: ' + err.message, 'error');
        }
    }

    async function generateCheckoutOrder() {
        const sel = getBillingSelection();
        const upiBox = document.getElementById('igCheckoutUpiArea');
        const statusEl = document.getElementById('igCheckoutStatus');
        try {
            const order = await apiFetch('/api/v1/payments/create-order', {
                method: 'POST',
                body: JSON.stringify({
                    plan_id: state.checkoutPlanId,
                    billing_cycle: sel.billing,
                    currency: 'INR',
                    payment_method: 'upi',
                }),
            });
            state.checkoutOrder = order;

            // If live Razorpay is configured and SDK is loaded, offer 1-click Razorpay popup
            const rzpBtn = document.getElementById('btnPayRazorpayLive');
            if (rzpBtn) {
                if (order.gateway_mode === 'razorpay_live' && order.razorpay_order_id && order.razorpay_key_id) {
                    rzpBtn.classList.remove('hidden');
                } else {
                    rzpBtn.classList.add('hidden');
                }
            }

            if (upiBox && order.upi) {
                const qrImg = document.getElementById('igCheckoutUpiQr');
                const upiIdEl = document.getElementById('igCheckoutUpiId');
                const deepLink = document.getElementById('igCheckoutUpiDeepLink');
                const refEl = document.getElementById('igCheckoutOrderRef');

                if (qrImg) {
                    qrImg.src = 'https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=' + encodeURIComponent(order.upi.upi_intent_url);
                }
                if (upiIdEl) upiIdEl.textContent = order.upi.upi_id;
                if (deepLink) deepLink.href = order.upi.upi_intent_url;
                if (refEl) refEl.textContent = order.order_ref;
                upiBox.classList.remove('hidden');
            }
        } catch (err) {
            if (statusEl) {
                statusEl.textContent = 'Error creating order: ' + err.message;
                statusEl.className = 'p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold';
                statusEl.classList.remove('hidden');
            }
        }
    }

    function launchRazorpayPopup() {
        const order = state.checkoutOrder;
        if (!order || !window.Razorpay || !order.razorpay_key_id) {
            toast('Razorpay live keys are not active yet — use Direct UPI QR below or start your 7-Day Free Trial!', 'info');
            return;
        }
        const rzp = new window.Razorpay({
            key: order.razorpay_key_id,
            amount: order.amount_paise,
            currency: 'INR',
            name: 'Flying Cheetah Automation',
            description: order.plan_name + ' (' + order.billing_cycle + ')',
            order_id: order.razorpay_order_id,
            prefill: order.customer || {},
            theme: { color: '#be185d' },
            handler: async function (response) {
                try {
                    const ver = await apiFetch('/api/v1/payments/verify', {
                        method: 'POST',
                        body: JSON.stringify({
                            order_ref: order.order_ref,
                            plan_id: order.plan_id,
                            billing_cycle: order.billing_cycle,
                            razorpay_order_id: response.razorpay_order_id,
                            razorpay_payment_id: response.razorpay_payment_id,
                            razorpay_signature: response.razorpay_signature,
                        }),
                    });
                    toast(ver.message || 'Payment verified! Plan upgraded!', 'success');
                    await refreshWorkspaceData();
                    closePlanCheckoutModal();
                } catch (err) {
                    toast('Verification failed: ' + err.message, 'error');
                }
            },
        });
        rzp.open();
    }

    async function submitUpiUtrVerification() {
        const order = state.checkoutOrder;
        const utrInput = document.getElementById('igCheckoutUtrInput');
        const utr = ((utrInput && utrInput.value) || '').trim();
        if (!order) {
            await generateCheckoutOrder();
        }
        if (utr.length < 8) {
            toast('Please enter your 12-digit UPI UTR / Reference number from GPay / PhonePe / Paytm.', 'error');
            return;
        }
        try {
            const ver = await apiFetch('/api/v1/payments/verify', {
                method: 'POST',
                body: JSON.stringify({
                    order_ref: state.checkoutOrder.order_ref,
                    plan_id: state.checkoutOrder.plan_id,
                    billing_cycle: state.checkoutOrder.billing_cycle,
                    upi_utr: utr,
                }),
            });
            toast(ver.message || 'UPI payment logged & plan activated!', 'success');
            if (utrInput) utrInput.value = '';
            await refreshWorkspaceData();
            closePlanCheckoutModal();
        } catch (err) {
            toast('UTR verification error: ' + err.message, 'error');
        }
    }

    // -------------------------------------------------------------------------
    // 5. Data Sync & Bootstrap
    // -------------------------------------------------------------------------
    async function refreshWorkspaceData() {
        if (!state.token) return;
        try {
            const results = await Promise.allSettled([
                apiFetch('/api/v1/instagram/account'),
                apiFetch('/api/v1/instagram/media'),
                apiFetch('/api/v1/instagram/rules'),
                apiFetch('/api/v1/instagram/logs?limit=25'),
                apiFetch('/api/v1/instagram/templates'),
                apiFetch('/api/v1/instagram/analytics'),
                apiFetch('/api/v1/payments/subscription'),
            ]);
            if (results[0].status === 'fulfilled' && results[0].value) {
                state.account = results[0].value.account || null;
                state.oauthMode = results[0].value.oauth_mode || 'live';
            }
            if (results[1].status === 'fulfilled' && results[1].value) {
                state.media = results[1].value.media || [];
            }
            if (results[2].status === 'fulfilled' && Array.isArray(results[2].value)) {
                state.rules = results[2].value;
            }
            if (results[3].status === 'fulfilled' && Array.isArray(results[3].value)) {
                state.logs = results[3].value;
            }
            if (results[4].status === 'fulfilled' && results[4].value) {
                state.templates = results[4].value.templates || [];
            }
            if (results[5].status === 'fulfilled' && results[5].value) {
                state.analytics = results[5].value;
            }
            if (results[6].status === 'fulfilled' && results[6].value) {
                state.subscription = results[6].value;
            }
        } catch (err) {
            if (err && err.status === 401) {
                localStorage.removeItem('fc_backend_token');
                state.token = null;
            }
        }
        renderAuthState();
        renderAccountCard();
        renderOverviewKPIs();
        renderTemplatesGrid();
        renderMediaPicker();
        renderRulesList();
        renderLogsList();
        updatePreview();
    }

    async function bootstrap() {
        await ensureBackendTokenFromSupabase();
        state.token = getAuthToken();
        state.user = getSessionUser();
        renderAuthState();

        // Check OAuth callback query flags (?ig_connected=1 or ?ig_error=...)
        const qs = new URLSearchParams(window.location.search);
        if (qs.get('ig_connected') === '1') {
            toast('Instagram account @' + (qs.get('ig_user') || 'business') + ' connected live! Ready to automate.', 'success');
            if (window.history && window.history.replaceState) {
                window.history.replaceState({}, document.title, window.location.pathname + '#ig-self-serve-dashboard');
            }
        } else if (qs.get('ig_error')) {
            const errCode = qs.get('ig_error');
            const errReason = qs.get('ig_reason') || '';
            const errDesc = qs.get('ig_desc') || '';
            showMetaErrorDiagnostic(errCode, errReason, errDesc);
            toast('Instagram returned "' + errCode + '" — see the yellow guide box below or use Instant Sandbox Connect!', 'error');
            if (window.history && window.history.replaceState) {
                window.history.replaceState({}, document.title, window.location.pathname + '#ig-self-serve-dashboard');
            }
        }

        // Bind Studio tabs
        ['overview', 'builder', 'rules', 'logs'].forEach(function (t) {
            const btn = document.getElementById('igStudioTab_' + t);
            if (btn && !btn.dataset.bound) {
                btn.dataset.bound = '1';
                btn.addEventListener('click', function () { switchStudioTab(t); });
            }
        });

        // Bind Quick Keyword Chips
        document.querySelectorAll('[data-kw-chip]').forEach(function (chip) {
            if (!chip.dataset.bound) {
                chip.dataset.bound = '1';
                chip.addEventListener('click', function () {
                    const input = document.getElementById('igRuleKeywords');
                    if (!input) return;
                    const kw = chip.getAttribute('data-kw-chip');
                    const parts = input.value.split(',').map(function (s) { return s.trim().toUpperCase(); }).filter(Boolean);
                    if (!parts.includes(kw)) {
                        parts.push(kw);
                        input.value = parts.join(', ');
                    }
                    updatePreview();
                });
            }
        });

        // Bind form inputs for real-time phone preview
        const form = document.getElementById('igDashRuleForm');
        if (form && !form.dataset.bound) {
            form.dataset.bound = '1';
            form.addEventListener('submit', handleCreateRule);
            ['igRuleBubble1', 'igRuleBubble2', 'igRulePublicReplyText', 'igRulePublicReplyEnabled', 'igRuleCtaLabel', 'igRuleKeywords'].forEach(function (id) {
                const el = document.getElementById(id);
                if (el) {
                    el.addEventListener('input', updatePreview);
                    el.addEventListener('change', updatePreview);
                }
            });
        }

        const btnCancelEdit = document.getElementById('btnCancelEditIgRule');
        if (btnCancelEdit && !btnCancelEdit.dataset.bound) {
            btnCancelEdit.dataset.bound = '1';
            btnCancelEdit.addEventListener('click', cancelEditRule);
        }

        const searchInput = document.getElementById('igRulesSearchInput');
        if (searchInput && !searchInput.dataset.bound) {
            searchInput.dataset.bound = '1';
            searchInput.addEventListener('input', function () {
                state.rulesSearchQuery = searchInput.value || '';
                renderRulesList();
            });
        }

        document.querySelectorAll('[data-rule-filter]').forEach(function (fBtn) {
            if (!fBtn.dataset.bound) {
                fBtn.dataset.bound = '1';
                fBtn.addEventListener('click', function () {
                    state.rulesFilterStatus = fBtn.getAttribute('data-rule-filter') || 'all';
                    document.querySelectorAll('[data-rule-filter]').forEach(function (b) {
                        const active = (b.getAttribute('data-rule-filter') || 'all') === state.rulesFilterStatus;
                        b.className = active
                            ? 'px-3 py-1.5 rounded-lg bg-pink-700 text-white transition cursor-pointer'
                            : 'px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-pink-50 text-slate-700 transition cursor-pointer';
                    });
                    renderRulesList();
                });
            }
        });

        document.querySelectorAll('[data-copy-webhook]').forEach(function (cBtn) {
            if (!cBtn.dataset.bound) {
                cBtn.dataset.bound = '1';
                cBtn.addEventListener('click', function () {
                    const url = cBtn.getAttribute('data-copy-webhook');
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(url).then(function () {
                            toast('Copied live Cloud n8n Webhook URL to clipboard!', 'success');
                        }).catch(function () {
                            toast('Webhook URL: ' + url, 'info');
                        });
                    } else {
                        toast('Webhook URL: ' + url, 'info');
                    }
                });
            }
        });

        document.querySelectorAll('[data-n8n-test-target]').forEach(function (tBtn) {
            if (!tBtn.dataset.bound) {
                tBtn.dataset.bound = '1';
                tBtn.addEventListener('click', function () {
                    testLiveCloudN8n(
                        tBtn.getAttribute('data-n8n-test-target'),
                        tBtn.getAttribute('data-n8n-test-scenario')
                    );
                });
            }
        });

        // Bind Checkout Modal controls
        const btnTrialModal = document.getElementById('btnCheckoutStartTrial');
        if (btnTrialModal && !btnTrialModal.dataset.bound) {
            btnTrialModal.dataset.bound = '1';
            btnTrialModal.addEventListener('click', activateSevenDayTrialFromModal);
        }
        const btnGenUpi = document.getElementById('btnCheckoutShowUpi');
        if (btnGenUpi && !btnGenUpi.dataset.bound) {
            btnGenUpi.dataset.bound = '1';
            btnGenUpi.addEventListener('click', generateCheckoutOrder);
        }
        const btnRzp = document.getElementById('btnPayRazorpayLive');
        if (btnRzp && !btnRzp.dataset.bound) {
            btnRzp.dataset.bound = '1';
            btnRzp.addEventListener('click', launchRazorpayPopup);
        }
        const btnUtr = document.getElementById('btnCheckoutVerifyUtr');
        if (btnUtr && !btnUtr.dataset.bound) {
            btnUtr.dataset.bound = '1';
            btnUtr.addEventListener('click', submitUpiUtrVerification);
        }

        if (state.token) {
            await refreshWorkspaceData();
        }
        switchStudioTab(state.activeTab);
    }

    window.addEventListener('fc:auth-state-changed', function () {
        bootstrap();
    });
    window.addEventListener('storage', function (ev) {
        if (ev.key === 'fc_backend_token' || ev.key === 'fc_session_user' || ev.key === 'fc_session_profile') {
            bootstrap();
        }
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootstrap);
    } else {
        bootstrap();
    }

    window.FC_IG_DASHBOARD = {
        refresh: refreshWorkspaceData,
        bootstrap: bootstrap,
        connect: handleOAuthConnect,
        connectSandbox: handleSandboxConnect,
        switchTab: switchStudioTab,
        openCheckout: openPlanCheckoutModal,
        closeCheckout: closePlanCheckoutModal,
        getState: function () { return state; },
    };
})(window, document);
