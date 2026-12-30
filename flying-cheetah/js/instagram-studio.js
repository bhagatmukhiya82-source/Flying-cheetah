/**
 * FLYING CHEETAH LABS - INSTAGRAM AUTOMATION STUDIO CONTROLLER
 * Powers instagram-studio.html with live Supabase persistence & n8n R0bBl2WdNu5o8kAS bridge.
 */
(function () {
    'use strict';

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatRelativeTime(iso) {
        if (!iso) return 'Just now';
        const diffMs = Date.now() - new Date(iso).getTime();
        if (!Number.isFinite(diffMs) || diffMs < 60000) return 'Just now';
        const mins = Math.floor(diffMs / 60000);
        if (mins < 60) return mins + 'm ago';
        const hrs = Math.floor(mins / 60);
        if (hrs < 24) return hrs + 'h ago';
        const days = Math.floor(hrs / 24);
        return days + 'd ago';
    }

    const TRIGGER_LABELS = {
        reel_comment: 'Instagram Reel Comment',
        post_comment: 'Instagram Post Comment',
        story_reply: 'Story Reply',
        story_mention: 'Story @Mention',
        dm_keyword: 'DM Keyword',
        direct_dm: 'Direct DM',
        follow_gate: 'Follow-Before-Link Gate',
        default_reply: 'Default Reply (24h)',
        conversation_starter: 'Conversation Starters',
        main_menu: 'Persistent Main Menu',
        sequence: 'Multi-Step Drip Sequence'
    };

    const STATIC_FALLBACK_STATE = {
        workspace: {
            id: '00000000-0000-4000-8000-000000000101',
            slug: 'flying-cheetah-main',
            name: 'Flying Cheetah Labs',
            ig_handle: '@flyingcheetah.labs',
            plan_tier: 'PRO',
            contacts_count: 1482,
            net_contacts_7d: 214
        },
        workspaces: [
            {
                id: '00000000-0000-4000-8000-000000000101',
                slug: 'flying-cheetah-main',
                name: 'Flying Cheetah Labs',
                ig_handle: '@flyingcheetah.labs',
                plan_tier: 'PRO'
            }
        ],
        templates: [
            {
                id: 'tpl_auto_dm_comments',
                title: 'Auto-DM links from comments',
                category: 'my_automation',
                trigger_type: 'reel_comment',
                default_folder: 'Reels & Comments',
                trigger_config: { keywords: ['LINK', 'PRICE', 'DEMO'] },
                flow_steps: [{ type: 'dm', text: 'Hey! Thanks for commenting on our Reel. Tap below to unlock your exclusive 15% link:', buttons: [{ label: 'Claim 15% Link', url: 'https://flying-cheetah.vercel.app/store.html' }] }]
            },
            {
                id: 'tpl_story_leads',
                title: 'Generate leads with stories',
                category: 'my_automation',
                trigger_type: 'story_reply',
                default_folder: 'Stories',
                trigger_config: { keywords: ['GUIDE', 'VIP'] },
                flow_steps: [{ type: 'dm', text: 'Thank you for replying to our Story! Here is your VIP Story perk:', buttons: [{ label: 'Unlock Story Perk', url: 'https://flying-cheetah.vercel.app/store.html?coupon=STORY300' }] }]
            },
            {
                id: 'tpl_respond_all_dms',
                title: 'Respond to all your DMs',
                category: 'my_automation',
                trigger_type: 'dm_keyword',
                default_folder: 'DM Funnels',
                trigger_config: { keywords: ['PRICE', 'SIZE', 'ORDER'] },
                flow_steps: [{ type: 'dm', text: 'Hey! Ask anything about sizing, discounts, or live courier GPS:', buttons: [{ label: 'Shop Collection', url: 'https://flying-cheetah.vercel.app/store.html' }] }]
            },
            {
                id: 'tpl_follow_gate',
                title: 'Grow followers from comments (Follow Gate)',
                category: 'my_automation',
                trigger_type: 'follow_gate',
                default_folder: 'Reels & Comments',
                trigger_config: { keywords: ['SECRET', 'LINK'] },
                flow_steps: [{ type: 'dm', text: 'Follow @flyingcheetah.labs first and tap Followed below to unlock!', buttons: [{ label: 'Followed - Unlock', url: 'https://flying-cheetah.vercel.app/demo.html' }] }]
            }
        ],
        onboarding: [
            { step_key: 'send_affiliate_links', title: 'Send affiliate product links', completed: false },
            { step_key: 'grow_followers_comments', title: 'Grow followers from comments', completed: false },
            { step_key: 'setup_default_reply', title: 'Set up default reply', completed: true }
        ],
        automations: [
            {
                id: '00000000-0000-4000-8000-000000000201',
                name: 'Festive Silk Co-ord Reel — Hinglish Price & Link Auto-DM',
                category: 'my_automation',
                folder: 'Reels & Comments',
                status: 'LIVE',
                trigger_type: 'reel_comment',
                trigger_config: { keywords: ['PRICE', 'LINK', 'DEMO'] },
                flow_steps: [{ type: 'dm', text: 'Festive Silk Co-ord Set is ready in stock at Rs 2,199!' }],
                runs: 184,
                clicks: 68,
                ctr: 36.96,
                leads_collected: 52,
                modified_at: new Date().toISOString()
            }
        ],
        analytics_7d: {
            total_runs: 539,
            avg_ctr: 40.82,
            time_saved_minutes: 1078,
            leads_collected: 169,
            engagement_winners: { name: 'Festive Silk Co-ord Reel — Hinglish Price & Link Auto-DM', runs: 184, ctr: 36.96 },
            top_lead_collector: { name: 'Festive Silk Co-ord Reel — Hinglish Price & Link Auto-DM', leads_collected: 52, ctr: 36.96 },
            daily_series: []
        },
        recent_runs: []
    };

    const state = {
        workspaceSlug: 'flying-cheetah-main',
        workspace: STATIC_FALLBACK_STATE.workspace,
        workspaces: STATIC_FALLBACK_STATE.workspaces,
        templates: STATIC_FALLBACK_STATE.templates,
        onboarding: STATIC_FALLBACK_STATE.onboarding,
        automations: STATIC_FALLBACK_STATE.automations,
        analytics7d: STATIC_FALLBACK_STATE.analytics_7d,
        recentRuns: STATIC_FALLBACK_STATE.recent_runs,
        activeView: 'home',
        activeSubtab: 'my_automation',
        activeFolder: 'All',
        searchQuery: '',
        triggerFilter: '',
        statusFilter: '',
        viewMode: 'list',
        sidebarCollapsed: false,
        mobileDrawerOpen: false,
        carouselOffset: 0,
        mutationEpoch: 0,
        localCreatedById: {}
    };

    function isStaticFileProtocol() {
        return window.location.protocol === 'file:';
    }

    function getStudioApiBase() {
        if (window.FC_API_BASE) return window.FC_API_BASE;
        if (window.location && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
            return window.location.port === '8000' ? '' : 'http://localhost:8000';
        }
        return '';
    }

    function resolveStudioEndpoint(pathAndQuery) {
        const base = getStudioApiBase();
        if (base && pathAndQuery.startsWith('/api/ig-studio')) {
            return base + pathAndQuery.replace('/api/ig-studio', '/api/v1/ig-studio');
        }
        return pathAndQuery;
    }

    async function apiFetch(pathAndQuery, opts) {
        if (isStaticFileProtocol()) {
            return { ok: false, status: 0, json: null };
        }
        const options = opts || {};
        const url = resolveStudioEndpoint(pathAndQuery);
        try {
            const res = await fetch(url, {
                method: options.method || 'GET',
                headers: Object.assign(
                    options.body ? { 'Content-Type': 'application/json' } : {},
                    options.headers || {}
                ),
                body: options.body ? JSON.stringify(options.body) : undefined
            });
            let json = null;
            try {
                json = await res.json();
            } catch (_) {
                json = null;
            }
            return { ok: res.ok, status: res.status, json };
        } catch (_) {
            return { ok: false, status: 0, json: { error: 'Studio backend API unreachable.' } };
        }
    }

    async function loadBootstrap(slug) {
        const wsSlug = slug || state.workspaceSlug || 'flying-cheetah-main';
        if (isStaticFileProtocol()) {
            renderAll();
            return;
        }
        const startEpoch = state.mutationEpoch;
        try {
            const res = await apiFetch('/api/ig-studio?action=bootstrap&workspace=' + encodeURIComponent(wsSlug));
            if (res.ok && res.json && res.json.ok) {
                state.workspace = res.json.workspace || state.workspace;
                state.workspaceSlug = (state.workspace && state.workspace.slug) || wsSlug;
                state.workspaces = Array.isArray(res.json.workspaces) ? res.json.workspaces : state.workspaces;
                const serverAutos = Array.isArray(res.json.automations) ? res.json.automations : [];
                if (state.mutationEpoch === startEpoch) {
                    state.automations = serverAutos;
                    state.onboarding = Array.isArray(res.json.onboarding) ? res.json.onboarding : state.onboarding;
                } else {
                    // Merge any locally created/updated automations on top of older in-flight snapshot
                    const byId = new Map();
                    Object.values(state.localCreatedById).forEach(function (item) {
                        if (item && item.id) byId.set(item.id, item);
                    });
                    serverAutos.forEach(function (item) {
                        if (item && item.id && !byId.has(item.id)) byId.set(item.id, item);
                    });
                    state.automations = Array.from(byId.values());
                }
                state.templates = Array.isArray(res.json.templates) && res.json.templates.length > 0 ? res.json.templates : state.templates;
                state.analytics7d = res.json.analytics_7d || state.analytics7d;
                state.recentRuns = Array.isArray(res.json.recent_runs) ? res.json.recent_runs : [];
            }
        } catch (_) {
            // Keep resilient fallback state without throwing uncaught page errors
        }
        renderAll();
    }

    function isStudioAuthenticated() {
        try {
            return Boolean(window.FC_AUTH && typeof window.FC_AUTH.getUser === 'function' && window.FC_AUTH.getUser());
        } catch (_) {
            return false;
        }
    }

    function syncGreetingFromAuth() {
        const greetingEl = document.getElementById('studioGreeting');
        let firstName = 'Creator';
        let authed = false;
        try {
            if (window.FC_AUTH && typeof window.FC_AUTH.getUser === 'function') {
                const u = window.FC_AUTH.getUser();
                if (u) {
                    authed = true;
                    if (u.name || u.full_name || u.email || (u.user_metadata && u.user_metadata.full_name)) {
                        const raw = String(u.name || u.full_name || (u.user_metadata && u.user_metadata.full_name) || u.email.split('@')[0]).trim();
                        if (raw) firstName = raw.split(/\s+/)[0];
                    }
                }
            }
        } catch (_) {}
        if (greetingEl) {
            greetingEl.textContent = 'Hello, ' + firstName + '!';
        }
        const badge = document.getElementById('studioEngineBadge');
        const label = document.getElementById('studioEngineLabel');
        if (badge) badge.classList.toggle('hidden', !authed);
        if (label) label.classList.toggle('hidden', authed);
        document.querySelectorAll('.fc-studio-workflow-id').forEach(function (el) {
            el.classList.toggle('hidden', !authed);
        });
        document.querySelectorAll('.fc-studio-workflow-mask').forEach(function (el) {
            el.classList.toggle('hidden', authed);
        });
    }

    function renderWorkspaceShell() {
        const ws = state.workspace || {};
        const nameEl = document.getElementById('wsCurrentName');
        const handleEl = document.getElementById('wsCurrentHandle');
        const tierEl = document.getElementById('wsCurrentTier');
        const headerHandle = document.getElementById('headerHandleText');
        const homeHandle = document.getElementById('homeConnectedHandle');
        const sidebarContacts = document.getElementById('sidebarContactsBadge');
        const settingsName = document.getElementById('settingsWsName');
        const settingsHandle = document.getElementById('settingsWsHandle');

        if (nameEl) nameEl.textContent = ws.name || 'Flying Cheetah Labs';
        if (handleEl) handleEl.textContent = ws.ig_handle || '@flyingcheetah.labs';
        if (tierEl) tierEl.textContent = ws.plan_tier || 'PRO';
        if (headerHandle) headerHandle.textContent = (ws.ig_handle || '@flyingcheetah.labs') + ' • Connected';
        if (homeHandle) homeHandle.textContent = ws.ig_handle || '@flyingcheetah.labs';
        if (sidebarContacts) sidebarContacts.textContent = Number(ws.contacts_count || 0).toLocaleString('en-IN') + ' / ∞';
        if (settingsName) settingsName.textContent = ws.name || 'Flying Cheetah Labs';
        if (settingsHandle) settingsHandle.textContent = ws.ig_handle || '@flyingcheetah.labs';

        const popList = document.getElementById('workspacePopoverList');
        if (popList) {
            popList.innerHTML = (state.workspaces || []).map(function (w) {
                const isCurrent = w.slug === state.workspaceSlug;
                return (
                    '<button type="button" role="menuitem" data-ws-slug="' + escapeHtml(w.slug) + '" class="w-full flex items-center justify-between gap-2 p-2.5 rounded-xl ' +
                    (isCurrent ? 'bg-pink-50 border border-pink-200 text-pink-900' : 'hover:bg-slate-50 border border-transparent text-slate-800') +
                    ' text-left text-xs transition cursor-pointer">' +
                    '<span class="min-w-0">' +
                    '<span class="block font-bold truncate">' + escapeHtml(w.name) + '</span>' +
                    '<span class="block text-[11px] font-mono text-slate-600 truncate">' + escapeHtml(w.ig_handle) + ' • Instagram</span>' +
                    '</span>' +
                    '<span class="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold">' + escapeHtml(w.plan_tier || 'PRO') + '</span>' +
                    '</button>'
                );
            }).join('');

            popList.querySelectorAll('[data-ws-slug]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    const nextSlug = btn.getAttribute('data-ws-slug');
                    closeWorkspacePopover();
                    if (nextSlug && nextSlug !== state.workspaceSlug) {
                        state.workspaceSlug = nextSlug;
                        loadBootstrap(nextSlug);
                    }
                });
            });
        }
    }

    function renderHomeDashboard() {
        syncGreetingFromAuth();
        const ws = state.workspace || {};
        const a7 = state.analytics7d || {};
        const nonTrash = (state.automations || []).filter(function (a) { return a.folder !== 'Trash'; });
        const liveCount = nonTrash.filter(function (a) { return a.status === 'LIVE'; }).length;
        const totalRuns = Number.isFinite(Number(a7.total_runs))
            ? Number(a7.total_runs)
            : nonTrash.reduce(function (acc, r) { return acc + Number(r.runs || 0); }, 0);
        const avgCtr = Number.isFinite(Number(a7.avg_ctr)) ? Number(a7.avg_ctr) : 0;
        const leadsCollected = Number.isFinite(Number(a7.leads_collected))
            ? Number(a7.leads_collected)
            : nonTrash.reduce(function (acc, r) { return acc + Number(r.leads_collected || 0); }, 0);
        const timeSaved = Number.isFinite(Number(a7.time_saved_minutes)) ? Number(a7.time_saved_minutes) : (totalRuns * 2);

        const setTxt = function (id, val) {
            const el = document.getElementById(id);
            if (el) el.textContent = val;
        };

        setTxt('homeStatContacts', Number(ws.contacts_count || 0).toLocaleString('en-IN'));
        setTxt('homeStatNet7d', '+' + Number(ws.net_contacts_7d || 0).toLocaleString('en-IN') + ' in last 7d');
        setTxt('homeStatLiveCount', String(liveCount));
        setTxt('homeStatTotalRuns', totalRuns.toLocaleString('en-IN'));
        setTxt('homeStatAvgCtr', avgCtr.toFixed(2) + '% avg CTR');

        const winner = a7.engagement_winners && a7.engagement_winners.name
            ? a7.engagement_winners
            : (nonTrash[0] || { name: 'Auto-DM links from comments', runs: 0, ctr: 0 });
        const topLead = a7.top_lead_collector && a7.top_lead_collector.name
            ? a7.top_lead_collector
            : (nonTrash[0] || { name: 'Auto-DM links from comments', leads_collected: 0, ctr: 0 });

        setTxt('kpiWinnerName', winner.name || 'Auto-DM links from comments');
        setTxt('kpiWinnerStats', Number(winner.runs || 0).toLocaleString('en-IN') + ' runs • ' + Number(winner.ctr || 0).toFixed(2) + '% CTR');
        setTxt('kpiTimeSaved', timeSaved.toLocaleString('en-IN') + ' min');
        setTxt('kpiLeadsCollected', leadsCollected.toLocaleString('en-IN'));
        setTxt('kpiTopLeadName', topLead.name || 'Auto-DM links from comments');
        setTxt('kpiTopLeadStats', Number(topLead.leads_collected || 0).toLocaleString('en-IN') + ' leads • ' + Number(topLead.ctr || 0).toFixed(2) + '% CTR');

        // Analytics view mirrors
        setTxt('anWinnerTitle', winner.name || 'Auto-DM links from comments');
        setTxt('anWinnerSub', Number(winner.runs || 0).toLocaleString('en-IN') + ' Runs • ' + Number(winner.ctr || 0).toFixed(2) + '% CTR');
        setTxt('anLeadsCount', leadsCollected.toLocaleString('en-IN'));
        setTxt('anAvgCtr', avgCtr.toFixed(2) + '%');
        setTxt('anTimeSaved', timeSaved.toLocaleString('en-IN') + ' min');

        // Sync onboarding checkboxes
        const listEl = document.getElementById('onboardingList');
        if (listEl && Array.isArray(state.onboarding) && state.onboarding.length > 0) {
            const doneCount = state.onboarding.filter(function (s) { return Boolean(s.completed); }).length;
            setTxt('onboardingProgressText', doneCount + ' of ' + state.onboarding.length + ' completed');

            state.onboarding.forEach(function (item) {
                const chk = listEl.querySelector('input[type="checkbox"][data-step-key="' + item.step_key + '"]');
                if (chk) {
                    chk.checked = Boolean(item.completed);
                }
            });
        }

        // Render recent runs in Analytics view
        const runsBody = document.getElementById('recentRunsBody');
        if (runsBody) {
            if (!state.recentRuns || state.recentRuns.length === 0) {
                runsBody.innerHTML = '<tr><td colspan="5" class="py-4 text-center text-slate-500">No recent runs recorded yet.</td></tr>';
            } else {
                runsBody.innerHTML = state.recentRuns.map(function (r) {
                    const isLive = r.n8n_execution_status === 'live' || r.n8n_execution_status === 'n8n_live';
                    return (
                        '<tr>' +
                        '<td class="py-2.5 pr-3 font-mono font-semibold text-pink-700">' + escapeHtml(r.ig_username || '@shopper') + '</td>' +
                        '<td class="py-2.5 px-3 text-slate-700">' + escapeHtml(r.trigger_channel || 'reel_comment') + '</td>' +
                        '<td class="py-2.5 px-3"><span class="px-2 py-0.5 rounded-full text-[11px] font-bold ' + (isLive ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-700 border border-slate-200') + '">' + escapeHtml(r.n8n_execution_status || 'fallback') + '</span></td>' +
                        '<td class="py-2.5 px-3 font-mono text-slate-600">' + Number(r.latency_ms || 0) + ' ms</td>' +
                        '<td class="py-2.5 pl-3 text-slate-500">' + escapeHtml(formatRelativeTime(r.created_at)) + '</td>' +
                        '</tr>'
                    );
                }).join('');
            }
        }
    }

    function getFilteredAutomations() {
        const q = state.searchQuery.trim().toLowerCase();
        return (state.automations || []).filter(function (row) {
            if (!row) return false;

            if (state.activeFolder === 'Trash') {
                if (row.folder !== 'Trash') return false;
            } else {
                if (row.folder === 'Trash') return false;
                if (state.activeFolder && state.activeFolder !== 'All') {
                    if (row.folder !== state.activeFolder) return false;
                } else if (!q) {
                    // Filter by active subtab when browsing All without an explicit global search
                    if (state.activeSubtab === 'basic' && row.category !== 'basic') return false;
                    if (state.activeSubtab === 'sequence' && row.category !== 'sequence') return false;
                } else {
                    if (state.activeSubtab === 'basic' && row.category !== 'basic') return false;
                    if (state.activeSubtab === 'sequence' && row.category !== 'sequence') return false;
                }
            }

            if (state.triggerFilter && String(row.trigger_type || '') !== state.triggerFilter) {
                return false;
            }
            if (state.statusFilter && String(row.status || '') !== state.statusFilter) {
                return false;
            }
            if (q) {
                const inName = String(row.name || '').toLowerCase().includes(q);
                const kws = (row.trigger_config && Array.isArray(row.trigger_config.keywords))
                    ? row.trigger_config.keywords.join(' ').toLowerCase()
                    : '';
                if (!inName && !kws.includes(q)) return false;
            }
            return true;
        });
    }

    function renderAutomationManager() {
        // Subtabs active styling
        document.querySelectorAll('[data-subtab]').forEach(function (btn) {
            const isSel = btn.getAttribute('data-subtab') === state.activeSubtab;
            btn.setAttribute('aria-selected', isSel ? 'true' : 'false');
            btn.className = isSel
                ? 'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-pink-700 text-white shadow-sm cursor-pointer'
                : 'px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer';
        });

        const basicBanner = document.getElementById('basicContextBanner');
        const seqBanner = document.getElementById('sequenceContextBanner');
        if (basicBanner) basicBanner.hidden = state.activeSubtab !== 'basic';
        if (seqBanner) seqBanner.hidden = state.activeSubtab !== 'sequence';

        // Folder chips styling
        document.querySelectorAll('[data-folder-chip]').forEach(function (chip) {
            const active = chip.getAttribute('data-folder-chip') === state.activeFolder;
            chip.className = active
                ? 'px-3 py-1.5 rounded-full bg-pink-700 text-white text-xs font-bold cursor-pointer'
                : 'px-3 py-1.5 rounded-full bg-slate-100 hover:bg-pink-50 text-slate-700 text-xs font-semibold cursor-pointer';
        });

        // View mode buttons
        const listBtn = document.getElementById('btnViewList');
        const gridBtn = document.getElementById('btnViewGrid');
        if (listBtn && gridBtn) {
            listBtn.className = state.viewMode === 'list'
                ? 'px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer'
                : 'px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer';
            gridBtn.className = state.viewMode === 'grid'
                ? 'px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer'
                : 'px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer';
        }

        const rows = getFilteredAutomations();
        const tableWrap = document.getElementById('automationsTableWrap');
        const gridWrap = document.getElementById('automationsGridWrap');
        const emptyState = document.getElementById('automationsEmptyState');
        const tbody = document.getElementById('automationsTableBody');

        if (rows.length === 0) {
            if (tableWrap) tableWrap.hidden = true;
            if (gridWrap) gridWrap.hidden = true;
            if (emptyState) emptyState.hidden = false;
            if (tbody) tbody.innerHTML = '';
            if (gridWrap) gridWrap.innerHTML = '';
            return;
        }

        if (emptyState) emptyState.hidden = true;
        if (tableWrap) tableWrap.hidden = state.viewMode !== 'list';
        if (gridWrap) gridWrap.hidden = state.viewMode !== 'grid';

        if (tbody) {
            if (state.viewMode !== 'list') {
                tbody.innerHTML = '';
            } else {
                tbody.innerHTML = rows.map(function (r) {
                const isLive = r.status === 'LIVE';
                const kws = (r.trigger_config && Array.isArray(r.trigger_config.keywords)) ? r.trigger_config.keywords : [];
                const starters = (r.trigger_config && Array.isArray(r.trigger_config.starters)) ? r.trigger_config.starters : [];
                const steps = Array.isArray(r.flow_steps) ? r.flow_steps : [];
                const trigLabel = TRIGGER_LABELS[r.trigger_type] || r.trigger_type;
                const ctrStr = Number(r.ctr || 0).toFixed(2) + '%';
                const subMeta = r.category === 'sequence'
                    ? (steps.length + ' drip steps')
                    : starters.length > 0
                        ? (starters.length + ' starters')
                        : kws.length > 0
                            ? ('Keywords: ' + kws.slice(0, 4).join(', '))
                            : 'All matching events';

                return (
                    '<tr data-testid="automation-row" data-automation-id="' + escapeHtml(r.id) + '" class="hover:bg-slate-50/80 transition">\n' +
                    '  <td class="py-3.5 pr-3 whitespace-nowrap"> ' +
                    '<button type="button" role="switch" aria-checked="' + (isLive ? 'true' : 'false') + '" data-row-action="toggle" data-id="' + escapeHtml(r.id) + '" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer ' +
                    (isLive ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-200') + '">' +
                    '<span class="w-1.5 h-1.5 rounded-full ' + (isLive ? 'bg-emerald-500' : 'bg-slate-400') + '"></span>' +
                    '<span>' + (isLive ? 'LIVE' : 'STOPPED') + '</span>' +
                    '</button> </td>\n' +
                    '  <td class="py-3.5 px-3 max-w-xs"> ' +
                    '<div class="font-bold text-slate-900 break-words">' + escapeHtml(r.name) + '</div> ' +
                    '<div class="text-[11px] text-slate-500 mt-0.5">' + escapeHtml(r.folder) + '</div> </td>\n' +
                    '  <td class="py-3.5 px-3"> ' +
                    '<div class="font-semibold text-slate-800">' + escapeHtml(trigLabel) + '</div> ' +
                    '<div class="text-[11px] font-mono text-pink-700 truncate max-w-[210px]">' + escapeHtml(subMeta) + '</div> </td>\n' +
                    '  <td class="py-3.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900"> ' + Number(r.runs || 0).toLocaleString('en-IN') + ' </td>\n' +
                    '  <td class="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700"> ' + escapeHtml(ctrStr) + ' </td>\n' +
                    '  <td class="py-3.5 px-3 text-xs text-slate-500 whitespace-nowrap" title="' + escapeHtml(r.modified_at || '') + '"> ' + escapeHtml(formatRelativeTime(r.modified_at)) + ' </td>\n' +
                    '  <td class="py-3.5 pl-3 text-right whitespace-nowrap space-x-1"> ' +
                    '<button type="button" data-row-action="test" data-id="' + escapeHtml(r.id) + '" class="px-2.5 py-1 rounded-lg border border-pink-200 bg-pink-50 hover:bg-pink-100 text-pink-800 text-[11px] font-bold cursor-pointer">Test</button> ' +
                    '<button type="button" data-row-action="duplicate" data-id="' + escapeHtml(r.id) + '" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold cursor-pointer">Duplicate</button> ' +
                    (r.folder === 'Trash'
                        ? '<button type="button" data-row-action="restore" data-id="' + escapeHtml(r.id) + '" class="px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-[11px] font-bold cursor-pointer">Restore</button>'
                        : '<button type="button" data-row-action="delete" data-id="' + escapeHtml(r.id) + '" class="px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer">Delete</button>'
                    ) +
                    ' </td>\n' +
                    '</tr>'
                );
                }).join('');
            }
        }

        if (gridWrap) {
            if (state.viewMode !== 'grid') {
                gridWrap.innerHTML = '';
            } else {
                gridWrap.innerHTML = rows.map(function (r) {
                const isLive = r.status === 'LIVE';
                const trigLabel = TRIGGER_LABELS[r.trigger_type] || r.trigger_type;
                const ctrStr = Number(r.ctr || 0).toFixed(2) + '%';
                return (
                    '<article data-testid="automation-card" data-automation-id="' + escapeHtml(r.id) + '" class="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">' +
                    '<div class="flex items-center justify-between gap-2">' +
                    '<span class="text-[11px] font-semibold text-slate-600">' + escapeHtml(r.folder) + '</span>' +
                    '<button type="button" role="switch" aria-checked="' + (isLive ? 'true' : 'false') + '" data-row-action="toggle" data-id="' + escapeHtml(r.id) + '" class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border cursor-pointer ' +
                    (isLive ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-white text-slate-600 border-slate-200') + '">' +
                    (isLive ? 'LIVE' : 'STOPPED') +
                    '</button>' +
                    '</div>' +
                    '<h3 class="text-sm font-bold text-slate-900 break-words">' + escapeHtml(r.name) + '</h3>' +
                    '<div class="text-xs text-pink-700 font-medium">' + escapeHtml(trigLabel) + '</div>' +
                    '<div class="pt-2 border-t border-slate-200 flex items-center justify-between text-xs font-mono">' +
                    '<span>Runs: <strong>' + Number(r.runs || 0) + '</strong></span>' +
                    '<span>CTR: <strong>' + escapeHtml(ctrStr) + '</strong></span>' +
                    '</div>' +
                    '</article>'
                );
                    }).join('');
            }
        }

        bindRowActionButtons();
    }

    function bindRowActionButtons() {
        document.querySelectorAll('[data-row-action]').forEach(function (btn) {
            btn.onclick = async function (e) {
                e.stopPropagation();
                const action = btn.getAttribute('data-row-action');
                const id = btn.getAttribute('data-id');
                const row = (state.automations || []).find(function (a) { return a.id === id; });
                if (!row) return;

                if (action === 'toggle') {
                    const nextStatus = row.status === 'LIVE' ? 'STOPPED' : 'LIVE';
                    row.status = nextStatus;
                    renderAutomationManager();
                    renderHomeDashboard();
                    const res = await apiFetch('/api/ig-studio?action=update', {
                        method: 'PATCH',
                        body: { id: id, status: nextStatus }
                    });
                    if (res.ok && res.json && res.json.automation) {
                        Object.assign(row, res.json.automation);
                        renderAll();
                    }
                } else if (action === 'duplicate') {
                    const res = await apiFetch('/api/ig-studio?action=duplicate', {
                        method: 'POST',
                        body: { id: id }
                    });
                    if (res.ok && res.json && res.json.automation) {
                        state.automations.unshift(res.json.automation);
                        renderAll();
                    }
                } else if (action === 'delete') {
                    const res = await apiFetch('/api/ig-studio?action=delete&id=' + encodeURIComponent(id) + '&hard=false', {
                        method: 'DELETE'
                    });
                    if (res.ok) {
                        row.folder = 'Trash';
                        row.status = 'STOPPED';
                        renderAll();
                    }
                } else if (action === 'restore') {
                    const res = await apiFetch('/api/ig-studio?action=update', {
                        method: 'PATCH',
                        body: { id: id, folder: 'Reels & Comments' }
                    });
                    if (res.ok && res.json && res.json.automation) {
                        Object.assign(row, res.json.automation);
                        renderAll();
                    }
                } else if (action === 'test') {
                    openTriggerModal(row);
                }
            };
        });
    }

    function switchView(viewName) {
        const validViews = ['home', 'automations', 'sequences', 'analytics', 'settings'];
        let normalized = String(viewName || 'home').toLowerCase();
        if (!validViews.includes(normalized)) normalized = 'home';

        if (normalized === 'sequences') {
            state.activeView = 'automations';
            state.activeSubtab = 'sequence';
            state.activeFolder = 'All';
        } else {
            state.activeView = normalized;
            if (normalized === 'automations' && state.activeSubtab === 'sequence') {
                state.activeSubtab = 'my_automation';
            }
        }

        ['home', 'automations', 'analytics', 'settings'].forEach(function (v) {
            const sec = document.getElementById('view-' + v);
            if (sec) sec.hidden = (v !== state.activeView);
        });

        document.querySelectorAll('[data-nav-view]').forEach(function (btn) {
            const btnView = btn.getAttribute('data-nav-view');
            const isSelected = (normalized === 'sequences' && btnView === 'sequences') ||
                (normalized !== 'sequences' && btnView === state.activeView);
            btn.className = isSelected
                ? 'sidebar-item-btn w-full flex items-center gap-3 px-3 py-2.5 rounded-xl bg-pink-50 text-pink-800 font-bold text-xs sm:text-sm transition cursor-pointer'
                : 'sidebar-item-btn w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-slate-700 hover:bg-slate-100 font-semibold text-xs sm:text-sm transition cursor-pointer';
        });

        closeMobileDrawer();
        renderAll();
    }

    function openBasicSubtab() {
        state.activeView = 'automations';
        state.activeSubtab = 'basic';
        state.activeFolder = 'All';
        switchView('automations');
        state.activeSubtab = 'basic';
        renderAutomationManager();
    }

    function toggleSidebar() {
        const sidebar = document.getElementById('studioSidebar');
        const btn = document.getElementById('btnToggleSidebar');
        const backdrop = document.getElementById('sidebarBackdrop');
        if (!sidebar) return;

        if (window.innerWidth < 1024) {
            state.mobileDrawerOpen = !state.mobileDrawerOpen;
            if (state.mobileDrawerOpen) {
                sidebar.classList.remove('-translate-x-full');
                sidebar.classList.add('translate-x-0');
                if (backdrop) backdrop.classList.remove('hidden');
            } else {
                sidebar.classList.add('-translate-x-full');
                sidebar.classList.remove('translate-x-0');
                if (backdrop) backdrop.classList.add('hidden');
            }
            if (btn) btn.setAttribute('aria-expanded', state.mobileDrawerOpen ? 'true' : 'false');
        } else {
            state.sidebarCollapsed = !state.sidebarCollapsed;
            sidebar.setAttribute('data-collapsed', state.sidebarCollapsed ? 'true' : 'false');
            sidebar.style.width = state.sidebarCollapsed ? '68px' : '240px';
            if (btn) btn.setAttribute('aria-expanded', state.sidebarCollapsed ? 'false' : 'true');
        }
    }

    function closeMobileDrawer() {
        const sidebar = document.getElementById('studioSidebar');
        const backdrop = document.getElementById('sidebarBackdrop');
        state.mobileDrawerOpen = false;
        if (sidebar && window.innerWidth < 1024) {
            sidebar.classList.add('-translate-x-full');
            sidebar.classList.remove('translate-x-0');
        }
        if (backdrop) backdrop.classList.add('hidden');
    }

    function closeWorkspacePopover() {
        const pop = document.getElementById('workspacePopover');
        const btn = document.getElementById('btnWorkspaceSwitcher');
        if (pop) pop.classList.add('hidden');
        if (btn) btn.setAttribute('aria-expanded', 'false');
    }

    function updateDmCharCounter() {
        const dmInput = document.getElementById('formDmText');
        const counter = document.getElementById('formDmCharCount');
        const btnLabel = document.getElementById('formBtnLabel');
        if (!dmInput || !counter) return;
        const hasBtn = Boolean(btnLabel && btnLabel.value.trim());
        const limit = hasBtn ? 640 : 1000;
        const len = dmInput.value.length;
        counter.textContent = len + ' / ' + limit + ' chars';
        counter.className = len > limit
            ? 'text-[11px] font-mono font-bold text-rose-700'
            : 'text-[11px] font-mono text-slate-500';
    }

    function fillScratchDefaults() {
        document.getElementById('formEditId').value = '';
        document.getElementById('formAutoName').value = '';
        document.getElementById('formTriggerType').value = 'reel_comment';
        document.getElementById('formFolder').value = 'Reels & Comments';
        document.getElementById('formStatus').value = 'LIVE';
        document.getElementById('formKeywords').value = 'LINK,PRICE';
        document.getElementById('formDmText').value = 'Hey! Here is your exclusive Flying Cheetah link & 15% code.';
        document.getElementById('formBtnLabel').value = 'Claim 15% Link';
        document.getElementById('formBtnUrl').value = 'https://flying-cheetah.vercel.app/store.html';
        const err = document.getElementById('formErrorBox');
        if (err) err.hidden = true;
        updateDmCharCounter();
    }

    function applyTemplateToForm(templateId) {
        const tpl = (state.templates || []).find(function (t) { return t.id === templateId; });
        if (!tpl) {
            fillScratchDefaults();
            return;
        }
        document.getElementById('formEditId').value = '';
        document.getElementById('formAutoName').value = tpl.title + ' — Custom';
        document.getElementById('formTriggerType').value = tpl.trigger_type || 'reel_comment';
        document.getElementById('formFolder').value = tpl.default_folder || 'Reels & Comments';
        document.getElementById('formStatus').value = 'LIVE';
        const kws = (tpl.trigger_config && Array.isArray(tpl.trigger_config.keywords))
            ? tpl.trigger_config.keywords.join(',')
            : 'LINK,PRICE';
        document.getElementById('formKeywords').value = kws;
        const step0 = Array.isArray(tpl.flow_steps) && tpl.flow_steps[0] ? tpl.flow_steps[0] : {};
        document.getElementById('formDmText').value = step0.text || 'Hey! Here is your exclusive link:';
        const btn0 = Array.isArray(step0.buttons) && step0.buttons[0] ? step0.buttons[0] : null;
        document.getElementById('formBtnLabel').value = btn0 ? btn0.label : 'Open Link';
        document.getElementById('formBtnUrl').value = btn0 ? btn0.url : 'https://flying-cheetah.vercel.app/store.html';
        const err = document.getElementById('formErrorBox');
        if (err) err.hidden = true;
        updateDmCharCounter();
    }

    function openCreateModal() {
        fillScratchDefaults();
        const backdrop = document.getElementById('automationModalBackdrop');
        if (backdrop) {
            backdrop.hidden = false;
            backdrop.classList.remove('hidden');
        }
        const nameInput = document.getElementById('formAutoName');
        if (nameInput) nameInput.focus();
    }

    function openCreateFromTemplate(templateId) {
        applyTemplateToForm(templateId);
        const backdrop = document.getElementById('automationModalBackdrop');
        if (backdrop) {
            backdrop.hidden = false;
            backdrop.classList.remove('hidden');
        }
        const nameInput = document.getElementById('formAutoName');
        if (nameInput) nameInput.focus();
    }

    function closeCreateModal() {
        const backdrop = document.getElementById('automationModalBackdrop');
        if (backdrop) {
            backdrop.hidden = true;
            backdrop.classList.add('hidden');
        }
    }

    function openTriggerModal(autoRow) {
        const backdrop = document.getElementById('triggerModalBackdrop');
        const out = document.getElementById('testTriggerOutput');
        document.getElementById('testAutoId').value = autoRow ? autoRow.id : '';
        document.getElementById('triggerModalTitle').textContent = 'Test Trigger: ' + (autoRow ? autoRow.name : 'Instagram Flow');
        if (out) {
            out.hidden = true;
            out.innerHTML = '';
        }
        if (backdrop) {
            backdrop.hidden = false;
            backdrop.classList.remove('hidden');
        }
    }

    function closeTriggerModal() {
        const backdrop = document.getElementById('triggerModalBackdrop');
        if (backdrop) {
            backdrop.hidden = true;
            backdrop.classList.add('hidden');
        }
    }

    async function executeTestTrigger() {
        const id = document.getElementById('testAutoId').value;
        const username = document.getElementById('testUsername').value || '@riya.kapoor';
        const isFollower = document.getElementById('testFollower').value !== 'false';
        const text = document.getElementById('testInputText').value || 'Link please!';
        const row = (state.automations || []).find(function (a) { return a.id === id; });
        const out = document.getElementById('testTriggerOutput');
        const btn = document.getElementById('btnExecuteTestTrigger');

        if (btn) btn.disabled = true;
        try {
            const res = await apiFetch('/api/ig-studio?action=trigger', {
                method: 'POST',
                body: {
                    automation_id: id || undefined,
                    trigger_type: row ? row.trigger_type : 'reel_comment',
                    username: username,
                    is_follower: isFollower,
                    text: text
                }
            });
            if (res.ok && res.json && res.json.response) {
                const ig = res.json.response.instagram_response || {};
                const runId = res.json.run ? res.json.run.id : '';
                if (res.json.automation && row) {
                    Object.assign(row, res.json.automation);
                }
                renderAll();
                if (out) {
                    out.hidden = false;
                    const workflowLabel = isStudioAuthenticated() ? 'Workflow: R0bBl2WdNu5o8kAS' : 'Cloud Automation Bridge';
                    out.innerHTML =
                        '<div class="text-[11px] font-mono text-emerald-700 font-bold">Status: ' + escapeHtml(res.json.n8n_execution_status || 'executed') + ' • ' + workflowLabel + '</div>' +
                        (ig.public_comment_reply ? '<div class="text-xs text-slate-700"><strong>Public Reply:</strong> ' + escapeHtml(ig.public_comment_reply) + '</div>' : '') +
                        '<div class="p-2.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-800">' + escapeHtml(ig.dm_bubble_1 || '') + '<br><br>' + escapeHtml(ig.dm_bubble_2 || '') + '</div>' +
                        (id ? '<button type="button" id="btnSimulateCtrClick" class="px-3 py-1.5 rounded-lg bg-pink-700 text-white text-xs font-bold cursor-pointer">Simulate Shopper Link Click (+CTR)</button>' : '');
                    const clkBtn = document.getElementById('btnSimulateCtrClick');
                    if (clkBtn) {
                        clkBtn.onclick = async function () {
                            const cRes = await apiFetch('/api/ig-studio?action=click', {
                                method: 'POST',
                                body: { automation_id: id, run_id: runId || undefined }
                            });
                            if (cRes.ok && cRes.json && cRes.json.automation && row) {
                                Object.assign(row, cRes.json.automation);
                                clkBtn.textContent = 'Click Recorded! CTR: ' + Number(row.ctr || 0).toFixed(2) + '%';
                                clkBtn.disabled = true;
                                renderAll();
                            }
                        };
                    }
                }
            } else if (out) {
                out.hidden = false;
                const statusText = res.status ? ('HTTP ' + res.status) : 'Backend API Offline';
                const errDetail = (res.json && (res.json.error || res.json.detail)) || 'Start the FastAPI backend (:8000) to execute live webhook triggers.';
                out.innerHTML =
                    '<div class="text-[11px] font-mono text-rose-700 font-bold">Trigger Not Executed (' + escapeHtml(statusText) + ')</div>' +
                    '<div class="text-xs text-slate-700">' + escapeHtml(errDetail) + '</div>';
            }
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    function resetFilters() {
        state.searchQuery = '';
        state.triggerFilter = '';
        state.statusFilter = '';
        state.activeFolder = 'All';
        const s = document.getElementById('studioSearchInput');
        const t = document.getElementById('studioTriggerFilter');
        const st = document.getElementById('studioStatusFilter');
        if (s) s.value = '';
        if (t) t.value = '';
        if (st) st.value = '';
        renderAutomationManager();
    }

    function renderAll() {
        renderWorkspaceShell();
        renderHomeDashboard();
        renderAutomationManager();
    }

    function initEvents() {
        const sidebarBtn = document.getElementById('btnToggleSidebar');
        if (sidebarBtn) sidebarBtn.addEventListener('click', toggleSidebar);

        const backdrop = document.getElementById('sidebarBackdrop');
        if (backdrop) backdrop.addEventListener('click', closeMobileDrawer);

        const wsBtn = document.getElementById('btnWorkspaceSwitcher');
        const wsPop = document.getElementById('workspacePopover');
        if (wsBtn && wsPop) {
            wsBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                const willOpen = wsPop.classList.contains('hidden');
                wsPop.classList.toggle('hidden', !willOpen);
                wsBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
            });
        }

        document.addEventListener('click', function (e) {
            if (wsPop && !wsPop.classList.contains('hidden')) {
                if (!e.target.closest('#workspacePopover') && !e.target.closest('#btnWorkspaceSwitcher')) {
                    closeWorkspacePopover();
                }
            }
        });

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') {
                closeWorkspacePopover();
                closeCreateModal();
                closeTriggerModal();
                closeMobileDrawer();
            }
        });

        // Sidebar Nav
        document.querySelectorAll('[data-nav-view]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                switchView(btn.getAttribute('data-nav-view'));
            });
        });

        // Subtabs
        document.querySelectorAll('[data-subtab]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                state.activeSubtab = btn.getAttribute('data-subtab') || 'my_automation';
                state.activeFolder = 'All';
                renderAutomationManager();
            });
        });

        // Folder chips
        document.querySelectorAll('[data-folder-chip]').forEach(function (chip) {
            chip.addEventListener('click', function () {
                state.activeFolder = chip.getAttribute('data-folder-chip') || 'All';
                renderAutomationManager();
            });
        });

        // Search & Filters
        const searchEl = document.getElementById('studioSearchInput');
        if (searchEl) {
            searchEl.addEventListener('input', function () {
                state.searchQuery = searchEl.value || '';
                renderAutomationManager();
            });
        }
        const trigEl = document.getElementById('studioTriggerFilter');
        if (trigEl) {
            trigEl.addEventListener('change', function () {
                state.triggerFilter = trigEl.value || '';
                renderAutomationManager();
            });
        }
        const statusEl = document.getElementById('studioStatusFilter');
        if (statusEl) {
            statusEl.addEventListener('change', function () {
                state.statusFilter = statusEl.value || '';
                renderAutomationManager();
            });
        }

        // View toggles
        const listBtn = document.getElementById('btnViewList');
        const gridBtn = document.getElementById('btnViewGrid');
        if (listBtn) {
            listBtn.addEventListener('click', function () {
                state.viewMode = 'list';
                renderAutomationManager();
            });
        }
        if (gridBtn) {
            gridBtn.addEventListener('click', function () {
                state.viewMode = 'grid';
                renderAutomationManager();
            });
        }

        // + New Automation button
        const newBtn = document.getElementById('btnNewAutomation');
        if (newBtn) newBtn.addEventListener('click', openCreateModal);

        // Onboarding checkboxes
        document.querySelectorAll('#onboardingList input[type="checkbox"][data-step-key]').forEach(function (chk) {
            chk.addEventListener('change', async function () {
                state.mutationEpoch++;
                const stepKey = chk.getAttribute('data-step-key');
                const completed = Boolean(chk.checked);
                const item = (state.onboarding || []).find(function (s) { return s.step_key === stepKey; });
                if (item) item.completed = completed;
                renderHomeDashboard();

                const wsId = (state.workspace && state.workspace.id && state.workspace.id !== '00000000-0000-4000-8000-000000000101')
                    ? state.workspace.id
                    : null;
                const res = await apiFetch('/api/ig-studio?action=checklist', {
                    method: 'PATCH',
                    body: {
                        workspace_id: wsId,
                        step_key: stepKey,
                        completed: completed
                    }
                });
                if (res.ok && res.json && Array.isArray(res.json.onboarding)) {
                    state.onboarding = res.json.onboarding;
                    renderHomeDashboard();
                }
            });
        });

        // Analytics carousel controls
        const prevBtn = document.getElementById('btnCarouselPrev');
        const nextBtn = document.getElementById('btnCarouselNext');
        const track = document.getElementById('analyticsCardsTrack');
        const cycleHighlight = function (dir) {
            if (!track) return;
            const cards = Array.from(track.querySelectorAll('article'));
            if (!cards.length) return;
            state.carouselOffset = (state.carouselOffset + dir + cards.length) % cards.length;
            cards.forEach(function (c, idx) {
                c.classList.toggle('ring-2', idx === state.carouselOffset);
                c.classList.toggle('ring-pink-300', idx === state.carouselOffset);
            });
        };
        if (prevBtn) prevBtn.addEventListener('click', function () { cycleHighlight(-1); });
        if (nextBtn) nextBtn.addEventListener('click', function () { cycleHighlight(1); });

        // Create / Edit Form submit
        const form = document.getElementById('automationForm');
        const dmInput = document.getElementById('formDmText');
        const btnLabelInput = document.getElementById('formBtnLabel');
        if (dmInput) dmInput.addEventListener('input', updateDmCharCounter);
        if (btnLabelInput) btnLabelInput.addEventListener('input', updateDmCharCounter);

        if (form) {
            form.addEventListener('submit', async function (e) {
                e.preventDefault();
                const errBox = document.getElementById('formErrorBox');
                if (errBox) errBox.hidden = true;

                const name = (document.getElementById('formAutoName').value || '').trim();
                const triggerType = document.getElementById('formTriggerType').value || 'reel_comment';
                const folder = document.getElementById('formFolder').value || 'Reels & Comments';
                const status = document.getElementById('formStatus').value || 'LIVE';
                const kwRaw = document.getElementById('formKeywords').value || '';
                const dmText = document.getElementById('formDmText').value || '';
                const btnLabel = (document.getElementById('formBtnLabel').value || '').trim();
                const btnUrl = (document.getElementById('formBtnUrl').value || '').trim();

                let category = 'my_automation';
                if (triggerType === 'default_reply' || triggerType === 'conversation_starter' || triggerType === 'main_menu' || folder === 'Basic') {
                    category = 'basic';
                } else if (triggerType === 'sequence' || folder === 'Sequences') {
                    category = 'sequence';
                }

                const keywords = kwRaw.split(',').map(function (k) { return k.trim(); }).filter(Boolean);
                const buttons = btnLabel ? [{ label: btnLabel.slice(0, 20), url: btnUrl || 'https://flying-cheetah.vercel.app/store.html' }] : [];

                if (buttons.length > 0 && dmText.length > 640) {
                    if (errBox) {
                        errBox.textContent = 'DM text with buttons cannot exceed 640 characters.';
                        errBox.hidden = false;
                    }
                    return;
                }

                const wsId = (state.workspace && state.workspace.id && state.workspace.id !== '00000000-0000-4000-8000-000000000101')
                    ? state.workspace.id
                    : undefined;

                const payload = {
                    workspace_id: wsId,
                    workspace_slug: state.workspaceSlug,
                    name: name,
                    category: category,
                    folder: folder,
                    status: status,
                    trigger_type: triggerType,
                    trigger_config: { keywords: keywords, scope: 'all' },
                    flow_steps: [{ type: 'dm', text: dmText, buttons: buttons }]
                };

                const saveBtn = document.getElementById('btnSaveAutomation');
                if (saveBtn) saveBtn.disabled = true;
                try {
                    state.mutationEpoch++;
                    const res = await apiFetch('/api/ig-studio?action=create', {
                        method: 'POST',
                        body: payload
                    });
                    if (!res.ok || !res.json || !res.json.automation) {
                        if (errBox) {
                            errBox.textContent = (res.json && res.json.error) || 'Failed to save automation.';
                            errBox.hidden = false;
                        }
                        return;
                    }
                    const created = res.json.automation;
                    state.mutationEpoch++;
                    state.localCreatedById[created.id] = created;
                    state.automations = [created].concat((state.automations || []).filter(function (a) { return a.id !== created.id; }));
                    state.activeSubtab = category;
                    state.activeFolder = 'All';
                    state.searchQuery = '';
                    state.triggerFilter = '';
                    state.statusFilter = '';
                    const sIn = document.getElementById('studioSearchInput');
                    if (sIn) sIn.value = '';
                    closeCreateModal();
                    renderAll();
                } finally {
                    if (saveBtn) saveBtn.disabled = false;
                }
            });
        }

        window.addEventListener('fc:auth-state-changed', syncGreetingFromAuth);

        // Deep-link view query param (?view=...)
        try {
            const sp = new URLSearchParams(window.location.search);
            const qView = sp.get('view');
            if (qView) switchView(qView);
        } catch (_) {}
    }

    window.FC_IG_STUDIO = {
        state: state,
        loadBootstrap: loadBootstrap,
        switchView: switchView,
        openBasicSubtab: openBasicSubtab,
        openCreateModal: openCreateModal,
        openCreateFromTemplate: openCreateFromTemplate,
        closeCreateModal: closeCreateModal,
        fillScratchDefaults: fillScratchDefaults,
        applyTemplateToForm: applyTemplateToForm,
        openTriggerModal: openTriggerModal,
        closeTriggerModal: closeTriggerModal,
        executeTestTrigger: executeTestTrigger,
        resetFilters: resetFilters
    };

    document.addEventListener('DOMContentLoaded', function () {
        initEvents();
        renderAll();
        loadBootstrap('flying-cheetah-main');
    });
})();
