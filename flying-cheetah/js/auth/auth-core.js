/**
 * FLYING CHEETAH LABS - AUTHENTICATION CORE MODULE
 * Supabase Client Integration, Session State, OAuth 2.0 PKCE, Magic Link & Auth Guards
 */

(function (window) {
    'use strict';

    // Proactively purge any legacy mock merchant data from previous test sessions
    try {
        const rawSaved = localStorage.getItem('fc_merchant_profile');
        if (rawSaved && (
            rawSaved.includes('Mumbai Couture') ||
            rawSaved.includes('Karan Malhotra') ||
            rawSaved.includes('27AAACF1234M1Z5') ||
            rawSaved.includes('mumbaicouture@okhdfcbank') ||
            rawSaved.includes('99203 86421')
        )) {
            localStorage.removeItem('fc_merchant_profile');
        }
    } catch (_) {}

    const client = window.FC_BACKEND.getClient();
    let currentUser = null;
    let currentProfile = null;
    let activeTab = 'trial'; // 'trial' | 'signin'

    // Resilient API base detection across localhost, custom remote, and live serverless production
    function getApiBase() {
        if (window.FC_API_BASE) return window.FC_API_BASE;
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
            return window.location.port === '8000' ? '' : 'http://localhost:8000';
        }
        return '';
    }

    // Helper: Toast notification (prefers global window.fcToast, then FC_LEADS.showToast, then safe fallback)
    function showAuthToast(message, type = 'success') {
        if (!document || typeof document.createElement !== 'function') return;
        if (typeof window.fcToast === 'function') {
            const mappedType = type === 'notice' ? 'warning' : (type || 'info');
            window.fcToast(message, mappedType);
            return;
        }
        if (window.FC_LEADS && typeof window.FC_LEADS.showToast === 'function') {
            window.FC_LEADS.showToast(message, type);
            return;
        }
        if (!document.body) return;
        let container = document.getElementById('fcToastContainer');
        if (!container) {
            container = document.createElement('div');
            container.id = 'fcToastContainer';
            container.setAttribute('role', 'status');
            container.setAttribute('aria-live', 'polite');
            container.className = 'fixed bottom-6 right-6 z-[160] flex flex-col gap-2 max-w-sm pointer-events-none';
            document.body.appendChild(container);
        }
        const toast = document.createElement('div');
        toast.className = `pointer-events-auto flex items-start gap-3 p-4 rounded-2xl transition-all duration-300 transform translate-y-4 opacity-0 ${
            type === 'success' ? 'bg-white text-slate-900 border border-slate-200 shadow-2xl' : 'bg-red-50 border border-red-200 text-red-900 shadow-2xl'
        }`;
        toast.innerHTML = `
            <div class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${type === 'success' ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'}">
                <i class="fa-solid ${type === 'success' ? 'fa-check' : 'fa-triangle-exclamation'} text-xs" aria-hidden="true"></i>
            </div>
            <div class="flex-1 text-xs leading-relaxed">
                <div class="font-bold ${type === 'success' ? 'text-slate-900' : 'text-red-900'}">${type === 'success' ? 'Success' : 'Notice'}</div>
                <div class="mt-0.5 ${type === 'success' ? 'text-slate-700' : 'text-red-800'}">${message}</div>
            </div>
        `;
        container.appendChild(toast);
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => toast.classList.remove('translate-y-4', 'opacity-0'));
        } else {
            setTimeout(() => toast.classList.remove('translate-y-4', 'opacity-0'), 16);
        }
        setTimeout(() => {
            toast.classList.add('opacity-0', 'translate-y-2');
            setTimeout(() => {
                if (typeof toast.remove === 'function') {
                    toast.remove();
                } else if (toast.parentNode) {
                    toast.parentNode.removeChild(toast);
                }
            }, 300);
        }, 4500);
    }


    function getValidation() {
        return window.FC_AUTH_VALIDATION || {
            sanitizePhone: (p) => p || '',
            validatePhone: () => true,
            formatPhoneDisplay: (p) => p || '',
            getSafeInitials: (n) => (n ? n.substring(0, 2).toUpperCase() : 'FC')
        };
    }
    function sanitizePhone(p) { return getValidation().sanitizePhone(p); }
    function validatePhone(p) { return getValidation().validatePhone(p); }
    function formatPhoneDisplay(p) { return getValidation().formatPhoneDisplay(p); }
    function getSafeInitials(n) { return getValidation().getSafeInitials(n); }

    function getModal() {
        return window.FC_AUTH_MODAL || {
            injectAuthModal: () => {},
            syncModalTabVisibility: () => {},
            switchTab: () => {},
            populateSecurityView: () => {},
            populateAuthModalProfileForm: () => {},
            syncSignInActiveCard: () => {},
            openForgotPasswordModal: () => {},
            openGoogleEmailModal: () => {},
            closeGoogleEmailModal: () => {},
            openMandatoryPhoneModal: () => {},
            closeMandatoryPhoneModal: () => {},
            closeAuthModal: () => {}
        };
    }
    function injectAuthModal() { getModal().injectAuthModal(); }
    function syncModalTabVisibility() { getModal().syncModalTabVisibility(); }
    function switchTab(t) { getModal().switchTab(t); }
    function populateSecurityView() { getModal().populateSecurityView(); }
    function populateAuthModalProfileForm() { getModal().populateAuthModalProfileForm(); }
    function syncSignInActiveCard() { getModal().syncSignInActiveCard(); }
    function openForgotPasswordModal() { getModal().openForgotPasswordModal(); }
    function openGoogleEmailModal() { getModal().openGoogleEmailModal(); }
    function closeGoogleEmailModal() { getModal().closeGoogleEmailModal(); }
    function openMandatoryPhoneModal() { getModal().openMandatoryPhoneModal(); }
    function closeMandatoryPhoneModal() { getModal().closeMandatoryPhoneModal(); }
    function closeAuthModal() { getModal().closeAuthModal(); }

    function getMerchantProfile() {
        if (window.FC_AUTH_PROFILE && typeof window.FC_AUTH_PROFILE.getMerchantProfile === 'function') {
            return window.FC_AUTH_PROFILE.getMerchantProfile();
        }
        return {};
    }

    function checkMandatoryPhoneRequirement() {
        if (!currentUser) {
            closeMandatoryPhoneModal();
            return false;
        }

        // Allow official agency admins to bypass
        const adminEmails = (window.FC_BACKEND?.getConfig()?.ADMIN_EMAILS || []).map(e => (e || '').toLowerCase());
        if (currentUser.email && adminEmails.includes(currentUser.email.toLowerCase())) {
            closeMandatoryPhoneModal();
            return false;
        }

        const rawPhone = currentProfile?.phone || currentProfile?.whatsapp_support || currentUser?.user_metadata?.phone;
        const clean = sanitizePhone(rawPhone || '');
        const isValid = clean && !clean.includes('Google') && !clean.includes('Not provided') && validatePhone(clean);

        if (!isValid) {
            openMandatoryPhoneModal();
            return true;
        } else {
            closeMandatoryPhoneModal();
            return false;
        }
    }


    function openAuthModal(tab) {
        if (window.FC_AUTH_MODAL && typeof window.FC_AUTH_MODAL.openAuthModal === 'function') {
            return window.FC_AUTH_MODAL.openAuthModal(tab);
        }
    }

    // Exchange a verified Supabase OAuth/Password access_token for a signed backend JWT (fc_backend_token)
    async function exchangeSupabaseForBackendToken(sbAccessToken, maxAttempts = 3) {
        if (!sbAccessToken || typeof fetch !== 'function') return null;
        const apiBase = getApiBase();
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
                const resp = await fetch(`${apiBase}/api/v1/auth/supabase-session`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${sbAccessToken}`
                    },
                    body: JSON.stringify({ access_token: sbAccessToken })
                });
                if (resp.ok) {
                    const data = await resp.json().catch(() => ({}));
                    if (data.access_token) {
                        localStorage.setItem('fc_backend_token', data.access_token);
                    }
                    if (data.user) {
                        currentProfile = { ...(currentProfile || {}), ...data.user };
                        localStorage.setItem('fc_session_profile', JSON.stringify(currentProfile));
                    }
                    return data;
                }
                if (resp.status >= 400 && resp.status < 500 && resp.status !== 429) {
                    break;
                }
            } catch (err) {
                console.warn(`[Auth Backend Session Exchange Attempt ${attempt}/${maxAttempts}]:`, err);
            }
            if (attempt < maxAttempts) {
                await new Promise((r) => setTimeout(r, 700 * attempt));
            }
        }
        return null;
    }

    async function completeGoogleEmailSignIn(email, phone = '') {
        closeGoogleEmailModal();
        showAuthToast('Unverified email authentication is disabled. Please sign in with Google or your password.', 'notice');
        openAuthModal('signin');
        return { success: false, error: 'Unverified email authentication is disabled.' };
    }

    const DEFAULT_GOOGLE_CLIENT_ID = '327094732143-91fk2tqsa84evqertqabv1r0v93g2ris.apps.googleusercontent.com';
    let gisScriptPromise = null;

    function preloadGoogleIdentityServices() {
        if (typeof window === 'undefined' || typeof document === 'undefined' || !document.head) {
            return Promise.resolve(false);
        }
        if (window.FC_BACKEND && typeof window.FC_BACKEND.isMockMode === 'function' && window.FC_BACKEND.isMockMode()) {
            return Promise.resolve(false);
        }
        if (window.google && window.google.accounts && window.google.accounts.oauth2) {
            return Promise.resolve(true);
        }
        if (gisScriptPromise) return gisScriptPromise;

        gisScriptPromise = new Promise((resolve) => {
            const existing = document.querySelector('script[src*="accounts.google.com/gsi/client"]');
            if (existing) {
                let checks = 0;
                const iv = setInterval(() => {
                    checks++;
                    if (window.google && window.google.accounts && window.google.accounts.oauth2) {
                        clearInterval(iv);
                        resolve(true);
                    } else if (checks > 25) {
                        clearInterval(iv);
                        resolve(false);
                    }
                }, 100);
                return;
            }
            const script = document.createElement('script');
            script.src = 'https://accounts.google.com/gsi/client';
            script.async = true;
            script.defer = true;
            script.onload = () => resolve(Boolean(window.google && window.google.accounts && window.google.accounts.oauth2));
            script.onerror = () => resolve(false);
            document.head.appendChild(script);
        });
        return gisScriptPromise;
    }

    async function finalizeDirectGoogleToken(googleAccessToken) {
        const apiBase = getApiBase();
        const resp = await fetch(`${apiBase}/api/v1/auth/google-callback`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${googleAccessToken}`
            },
            body: JSON.stringify({ access_token: googleAccessToken })
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data.access_token || !data.user) {
            throw new Error(data.detail || data.error || 'Could not verify Google account with backend.');
        }

        localStorage.setItem('fc_backend_token', data.access_token);
        const u = data.user;
        currentUser = {
            id: u.id,
            email: u.email,
            user_metadata: {
                full_name: u.full_name || u.email.split('@')[0],
                avatar_url: u.avatar_url || '',
                phone: u.phone || u.whatsapp_support || '',
                role: u.role || 'client',
                trial_active: u.trial_active !== false,
                trial_days_left: u.trial_days_left != null ? u.trial_days_left : 7
            },
            app_metadata: { provider: 'Google OAuth 2.0 (GIS Direct)' }
        };
        currentProfile = { ...u };
        localStorage.setItem('fc_session_user', JSON.stringify(currentUser));
        localStorage.setItem('fc_session_profile', JSON.stringify(currentProfile));
        if (u.business_name || u.pickup_address || u.gstin_udyam || u.merchant_upi_id) {
            localStorage.setItem('fc_merchant_profile', JSON.stringify({ ...u, _saved: true }));
        }

        syncNavbarUI();
        closeAuthModal();
        const displayName = currentProfile.full_name || currentUser.email;
        showAuthToast(`👋 Welcome, ${displayName}! Signed in with Google.`, 'success');
        notifyAgencyOfLogin(currentUser, 'GOOGLE_SIGNIN');

        window.dispatchEvent(new CustomEvent('fc:auth-state-changed', {
            detail: { user: currentUser, profile: currentProfile }
        }));
        checkMandatoryPhoneRequirement();
    }

    // 4. SIGN IN WITH GOOGLE (DIRECT GOOGLE IDENTITY SERVICES POPUP -> BACKEND VERIFIED JWT, WITH SUPABASE FALLBACK)
    async function signInWithGoogle(context = 'signin') {
        try {
            const isMock = window.FC_BACKEND && typeof window.FC_BACKEND.isMockMode === 'function' && window.FC_BACKEND.isMockMode();
            const googleClientId = (window.FC_BACKEND && window.FC_BACKEND.getConfig && window.FC_BACKEND.getConfig().GOOGLE_CLIENT_ID) || DEFAULT_GOOGLE_CLIENT_ID;

            // Primary path in live browser: Official Google Identity Services OAuth2 Popup (requires ZERO Supabase client secret!)
            if (!isMock && window.google && window.google.accounts && window.google.accounts.oauth2 && typeof window.google.accounts.oauth2.initTokenClient === 'function') {
                const tokenClient = window.google.accounts.oauth2.initTokenClient({
                    client_id: googleClientId,
                    scope: 'openid email profile',
                    prompt: 'select_account',
                    callback: async (tokenResponse) => {
                        if (!tokenResponse || tokenResponse.error || !tokenResponse.access_token) {
                            const errMsg = (tokenResponse && (tokenResponse.error_description || tokenResponse.error)) || 'Google authentication was cancelled.';
                            showAuthToast(`${errMsg} You can also register or sign in with Email & Password below.`, 'notice');
                            openAuthModal(context === 'trial' ? 'trial' : 'signin');
                            return;
                        }
                        try {
                            showAuthToast('🔐 Verifying your Google account…', 'info');
                            await finalizeDirectGoogleToken(tokenResponse.access_token);
                        } catch (verErr) {
                            console.warn('[GIS Backend Verification Error]:', verErr);
                            showAuthToast(verErr.message || 'Google verification failed. Please use Email & Password.', 'notice');
                            openAuthModal(context === 'trial' ? 'trial' : 'signin');
                        }
                    },
                    error_callback: (gisErr) => {
                        const errType = (gisErr && gisErr.type) || '';
                        if (errType === 'popup_closed') {
                            showAuthToast('Google sign-in window was closed. Click Continue with Google anytime or use Email & Password.', 'notice');
                            return;
                        }
                        console.warn('[GIS Popup Notice]:', gisErr);
                        showAuthToast('Google popup was blocked by the browser. Allow popups or use instant Email & Password below.', 'notice');
                        openAuthModal(context === 'trial' ? 'trial' : 'signin');
                    }
                });
                tokenClient.requestAccessToken({ prompt: 'select_account' });
                return;
            }

            // Secondary path: if GIS script is still loading in live browser, wait briefly
            if (!isMock && typeof document !== 'undefined' && document.head) {
                const loaded = await preloadGoogleIdentityServices();
                if (loaded && window.google && window.google.accounts && window.google.accounts.oauth2) {
                    return signInWithGoogle(context);
                }
            }

            // Fallback path (Mock mode / offline / Supabase OAuth PKCE)
            const cleanPath = window.location.pathname === '/404.html' ? '/index.html' : window.location.pathname;
            const redirectUrl = window.location.origin + cleanPath;
            console.log('[Auth] Initiating Google Sign-In with redirect to:', redirectUrl);

            const { data, error } = await client.auth.signInWithOAuth({
                provider: 'google',
                options: {
                    redirectTo: redirectUrl,
                    queryParams: {
                        prompt: 'select_account'
                    }
                }
            });

            if (error) {
                console.warn('[Google OAuth Notice]:', error.message);
                showAuthToast('Google Sign-In could not be started. Please sign in with your email and password.', 'notice');
                openAuthModal('signin');
            }
        } catch (err) {
            console.warn('[Google OAuth Catch]:', err);
            showAuthToast('Google Sign-In could not be started. Please sign in with your email and password.', 'notice');
            openAuthModal('signin');
        }
    }

    async function signInWithMagicLink(email) {
        return await client.auth.signInWithOtp({
            email,
            options: {
                emailRedirectTo: window.location.pathname.includes('admin.html')
                    ? window.location.origin + '/admin.html'
                    : window.location.href
            }
        });
    }

    async function signOut() {
        localStorage.removeItem('fc_founder_unlocked');
        localStorage.removeItem('fc_session_user');
        localStorage.removeItem('fc_session_profile');
        localStorage.removeItem('fc_merchant_profile');
        localStorage.removeItem('fc_backend_token');
        try {
            await client.auth.signOut();
        } catch (e) {}
        currentUser = null;
        currentProfile = null;
        if (window.location.pathname.includes('admin.html')) {
            window.location.href = 'index.html';
        } else {
            syncNavbarUI();
            syncModalTabVisibility();
            if (activeTab === 'profile' || activeTab === 'security') {
                switchTab('signin');
            }
            syncSignInActiveCard();
            populateAuthModalProfileForm();
            showAuthToast('Signed out successfully.');
        }
    }

    // 5. FETCH PROFILE RECORD
    async function loadUserProfile(user) {
        if (!user) return null;
        try {
            const { data, error } = await client
                .from('profiles')
                .select('*')
                .eq('id', user.id);

            if (data && data.length > 0) {
                currentProfile = data[0];
            } else {
                const adminEmails = window.FC_BACKEND.getConfig().ADMIN_EMAILS;
                const isAdm = adminEmails.includes((user.email || '').toLowerCase());
                currentProfile = {
                    id: user.id,
                    email: user.email,
                    full_name: user.user_metadata?.full_name || (user.email ? user.email.split('@')[0] : 'Merchant Founder'),
                    avatar_url: user.user_metadata?.avatar_url || '',
                    role: isAdm ? 'admin' : 'client',
                    trial_active: true,
                    trial_days_left: 7
                };
            }

            // Sync with backend /api/v1/auth/me if backend token exists
            try {
                const bToken = localStorage.getItem('fc_backend_token');
                if (bToken) {
                    const apiBase = getApiBase();
                    const meResp = await fetch(`${apiBase}/api/v1/auth/me`, {
                        headers: { 'Authorization': `Bearer ${bToken}` }
                    });
                    if (meResp.ok) {
                        const meData = await meResp.json();
                        currentProfile = { ...currentProfile, ...meData };
                    }
                }
            } catch (_) {}

            // Synchronize fc_merchant_profile in localStorage ONLY IF active profile has saved merchant data
            if (currentProfile && (currentProfile.business_name || currentProfile.pickup_address || currentProfile.gstin_udyam || currentProfile.merchant_upi_id)) {
                const syncedMerchant = {
                    full_name: currentProfile.full_name || '',
                    business_name: currentProfile.business_name || '',
                    category_niche: currentProfile.category_niche || 'Apparel & Fashion',
                    gstin_udyam: currentProfile.gstin_udyam || '',
                    whatsapp_support: currentProfile.whatsapp_support || currentProfile.phone || '',
                    pickup_address: currentProfile.pickup_address || '',
                    merchant_upi_id: currentProfile.merchant_upi_id || '',
                    delivery_radius_km: currentProfile.delivery_radius_km || 15,
                    store_url: currentProfile.store_url || '',
                    _saved: true
                };
                localStorage.setItem('fc_merchant_profile', JSON.stringify(syncedMerchant));
            }
            if (currentProfile) {
                localStorage.setItem('fc_session_profile', JSON.stringify(currentProfile));
            }
        } catch (err) {
            console.warn('[Profile] Error fetching profile:', err);
        }
        return currentProfile;
    }

    // 6. NAVBAR AUTH WIDGET SYNCHRONIZER
    async function syncNavbarUI() {
        const containers = document.querySelectorAll('.fc-auth-slot');
        if (!containers || containers.length === 0) return;

        containers.forEach(container => {
            if (!currentUser) {
                // Not logged in: Show "Sign In" button with Google mark
                container.innerHTML = `
                    <button type="button" onclick="window.FC_AUTH.openAuthModal('signin')" class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 hover:border-bikOrange bg-white text-slate-700 hover:text-bikOrange font-bold text-xs transition shadow-sm cursor-pointer">
                        <svg class="w-3.5 h-3.5" viewBox="0 0 24 24">
                            <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.05h3.9c2.28-2.1 3.64-5.2 3.64-9.15z"/>
                            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.9-3.05c-1.08.72-2.45 1.16-4.03 1.16-3.1 0-5.73-2.1-6.67-4.94H1.32v3.15C3.33 21.36 7.39 24 12 24z"/>
                            <path fill="#FBBC05" d="M5.33 14.26c-.24-.72-.38-1.49-.38-2.26s.14-1.54.38-2.26V6.59H1.32C.48 8.26 0 10.08 0 12s.48 3.74 1.32 5.41l4.01-3.15z"/>
                            <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.39 0 3.33 2.64 1.32 6.59l4.01 3.15c.94-2.84 3.57-4.99 6.67-4.99z"/>
                        </svg>
                        <span>Sign In</span>
                    </button>
                `;
            } else {
                // Logged in: Show Avatar & User Menu
                const rawName = currentProfile?.full_name || currentUser.user_metadata?.full_name || (currentUser.email ? currentUser.email.split('@')[0] : 'User');
                const name = typeof rawName === 'string' && rawName.trim() ? rawName.trim() : 'User';
                const avatar = currentProfile?.avatar_url || currentUser.user_metadata?.avatar_url;
                const isAdmin = currentProfile?.role === 'admin' || window.FC_BACKEND.getConfig().ADMIN_EMAILS.includes((currentUser.email || '').toLowerCase());
                const initials = getSafeInitials(name);

                container.innerHTML = `
                    <div class="relative group/auth">
                        <button type="button" class="flex items-center gap-2 p-1 rounded-full hover:ring-2 hover:ring-bikOrange/30 transition cursor-pointer">
                            ${avatar ? `<img src="${avatar}" alt="${name}" class="w-8 h-8 rounded-full object-cover border border-slate-200 shadow-sm">`
                                     : `<div class="w-8 h-8 rounded-full bg-orange-100 text-orange-800 border border-orange-200 font-bold text-xs flex items-center justify-center">${initials}</div>`}
                            <div class="text-left hidden md:block">
                                <span class="text-xs font-bold text-slate-800 block leading-tight max-w-[110px] truncate">${name}</span>
                                ${isAdmin ? `<span class="text-[9px] text-bikOrange font-black uppercase tracking-wider">Admin</span>` 
                                          : `<span class="text-[9px] text-emerald-600 font-bold tracking-wider">7d Free Trial</span>`}
                            </div>
                            <i class="fa-solid fa-chevron-down text-[9px] text-slate-400 group-hover/auth:rotate-180 transition ml-1"></i>
                        </button>
                        
                        <div class="absolute right-0 top-full mt-2 w-60 bg-white rounded-2xl border border-slate-200 p-3 shadow-xl opacity-0 invisible group-hover/auth:opacity-100 group-hover/auth:visible transition-all duration-200 z-50">
                            <div class="px-3 py-2 border-b border-slate-100">
                                <div class="text-xs font-bold text-bikDark truncate">${name}</div>
                                <div class="text-[10px] text-slate-400 truncate">${currentUser.email}</div>
                                ${isAdmin ? `
                                    <span class="inline-block mt-1.5 px-2 py-0.5 rounded-full bg-orange-100 text-bikOrange text-[9px] font-black uppercase tracking-wider">Admin Privileges</span>
                                ` : `
                                    <div class="mt-2 p-2 rounded-xl bg-emerald-50 border border-emerald-100">
                                        <div class="text-[10px] font-black text-emerald-800 flex items-center gap-1">
                                            <i class="fa-solid fa-sparkles text-emerald-500"></i>
                                            <span>7-Day Free Trial Active</span>
                                        </div>
                                        <div class="text-[9px] text-emerald-600 mt-0.5">${currentProfile?.trial_days_left ?? 7} days left • Full AI suite enabled</div>
                                    </div>
                                `}
                            </div>
                            <div class="py-1">
                                ${isAdmin ? `
                                <a href="admin.html" class="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 hover:bg-orange-50 hover:text-bikOrange transition">
                                    <i class="fa-solid fa-shield-halved text-bikOrange"></i>
                                    <span>Admin Portal</span>
                                </a>` : ''}
                                <button type="button" onclick="window.FC_AUTH.openProfileModal()" class="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 hover:bg-orange-50 hover:text-bikOrange transition text-left cursor-pointer">
                                    <i class="fa-solid fa-store text-bikOrange"></i>
                                    <span>Merchant Store Profile</span>
                                </button>
                                <a href="index.html" class="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 transition">
                                    <i class="fa-solid fa-house text-slate-400"></i>
                                    <span>Main Website</span>
                                </a>
                                <a href="store.html" class="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 transition">
                                    <i class="fa-solid fa-store text-slate-400"></i>
                                    <span>Online Catalog</span>
                                </a>
                                <a href="store-automation.html" class="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 transition">
                                    <i class="fa-solid fa-wand-magic-sparkles text-slate-400"></i>
                                    <span>Explore Automations</span>
                                </a>
                            </div>
                            <div class="pt-1 border-t border-slate-100">
                                <button type="button" onclick="window.FC_AUTH.signOut()" class="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 transition text-left cursor-pointer">
                                    <i class="fa-solid fa-arrow-right-from-bracket"></i>
                                    <span>Sign Out</span>
                                </button>
                            </div>
                        </div>
                    </div>
                `;
            }
        });
        syncModalTabVisibility();
    }

    // 7. GLOBAL INTERCEPTOR FOR "START FOR FREE" / "BOOK FREE LIVE DEMO" BUTTONS
    function setupTrialClickInterceptors() {
        document.addEventListener('click', (e) => {
            const target = e.target.closest('a, button');
            if (!target) return;

            // Do not intercept any clicks inside the Auth Modal itself
            if (target.closest('#fcAuthModal')) {
                return;
            }

            // If explicitly pointing to demo.html, allow normal browser navigation
            if (target.tagName === 'A' && target.getAttribute('href') && target.getAttribute('href').includes('demo.html')) {
                return;
            }

            // Check if element has explicit trial trigger
            if (target.hasAttribute('data-fc-trial') || target.classList.contains('fc-trial-btn')) {
                if (target.getAttribute('href') && target.getAttribute('href').includes('demo.html')) {
                    return;
                }
                e.preventDefault();
                if (currentUser) {
                    window.location.href = 'instagram-automation.html';
                } else {
                    openAuthModal('trial');
                }
                return;
            }

            // Check button or link text content
            const text = (target.innerText || target.textContent || '').trim().toLowerCase();
            const isStartFreeBtn = text === 'start for free' || 
                                   text === 'start free' || 
                                   text === 'start free trial' || 
                                   text === 'claim free trial' ||
                                   text === 'claim 14-day free trial' ||
                                   text === 'claim 14-day free pilot' ||
                                   text === 'start free pilot' ||
                                   text === 'start store build' ||
                                   text === 'start your store build' ||
                                   text === 'get started free';

            if (isStartFreeBtn) {
                e.preventDefault();
                if (currentUser) {
                    window.location.href = 'instagram-automation.html';
                } else {
                    openAuthModal('trial');
                }
                return;
            }

            // If any button with "book free live demo" is clicked without an anchor href, route to demo.html
            if (text.includes('book free live demo') && target.tagName === 'BUTTON') {
                e.preventDefault();
                window.location.href = 'demo.html';
            }
        });
    }

    // 8. NOTIFY AGENCY ON USER LOGIN / SIGNUP
    async function notifyAgencyOfLogin(user, eventType = 'LOGIN') {
        if (!user || !user.email) return;

        const email = user.email.toLowerCase();
        if (email === 'flyingcheetah.agency@gmail.com') return;

        const sessionKey = 'fc_login_alert_sent_' + (user.id || email);
        if (sessionStorage.getItem(sessionKey)) return;
        sessionStorage.setItem(sessionKey, 'true');

        const name = user.user_metadata?.full_name || user.user_metadata?.name || email.split('@')[0];
        const timestamp = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
        const method = user.app_metadata?.provider || 'Google OAuth 2.0 / Email';
        const trialActive = !!user.user_metadata?.trial_active;

        const payload = {
            type: 'login_alert',
            name,
            email: user.email,
            auth_method: method,
            role: user.user_metadata?.role || 'client',
            trial_active: trialActive,
            source_page: window.location.pathname.split('/').pop() || 'index.html',
            subject: `🔐 User Login / Sign-up Alert: ${name} (${user.email})`
        };

        // Primary: Serverless email endpoint (skip on local static dev server to avoid 404 console errors)
        let smtpDispatched = false;
        const isLocalHost = typeof window !== 'undefined' && window.location && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
        if (!isLocalHost) {
            try {
                const emailResp = await fetch('/api/send-email', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                if (emailResp.ok) {
                    const emailJson = await emailResp.json().catch(() => ({}));
                    if (emailJson && emailJson.dispatched === true) {
                        smtpDispatched = true;
                    }
                }
            } catch (e) {}
        }

        // Fallback: Direct FormSubmit endpoint (only when serverless SMTP did not dispatch)
        if (!smtpDispatched) {
            try {
                await fetch(`https://formsubmit.co/ajax/flyingcheetah.agency@gmail.com`, {
                    method: 'POST',
                    headers: { 
                        'Content-Type': 'application/json',
                        'Accept': 'application/json'
                    },
                    body: JSON.stringify({
                        _subject: `🔐 User Login Alert: ${name} (${user.email})`,
                        "Event": "User Login / Access",
                        "User Name": name,
                        "Email Address": user.email,
                        "WhatsApp / Phone": user.user_metadata?.phone || 'Not provided',
                        "Store URL": user.user_metadata?.store_url || 'Not provided',
                        "Authentication Method": method,
                        "7-Day Free Trial": trialActive ? "Active ✓" : "Standard",
                        "Login Timestamp": timestamp + ' (IST)',
                        "Access Route": window.location.pathname
                    })
                });
            } catch (err) {}
        }

        // Forward to webhook
        if (window.FC_LEADS && typeof window.FC_LEADS.triggerN8nWebhook === 'function') {
            window.FC_LEADS.triggerN8nWebhook({
                name,
                email: user.email,
                phone: user.user_metadata?.phone || '',
                service: 'User Login / Registration',
                message: `User signed in via ${method}. Trial: ${trialActive ? 'Yes' : 'No'}`,
                source_page: window.location.pathname
            });
        }
    }

    // Comprehensive OAuth Callback & PKCE Code Exchange Handler (Race-Safe)
    async function handleOAuthCallback() {
        if (typeof URLSearchParams === 'undefined' || !window.location) return;
        const params = new URLSearchParams(window.location.search || '');
        const code = params.get('code');
        const hashParams = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
        const hasHashToken = hashParams.has('access_token');
        const err = params.get('error') || hashParams.get('error');
        const errDesc = params.get('error_description') || hashParams.get('error_description');

        // Handle error parameters returned from provider
        if (err || errDesc) {
            console.warn('[Auth OAuth Callback Error]:', err, errDesc);
            window.history.replaceState({}, document.title, window.location.pathname);
            setTimeout(() => {
                showAuthToast('Google sign-in was cancelled or could not be completed. Please try again or use Email & Password.', 'notice');
                openAuthModal('signin');
            }, 250);
            return;
        }

        // PKCE Flow: Wait for SDK auto-exchange (detectSessionInUrl: true) before manual fallback
        if (code) {
            console.log('[Auth PKCE] Processing Google OAuth callback...');
            showAuthToast('🔐 Finalizing Google Authentication...', 'info');

            try {
                let session = null;
                let user = null;

                // Give @supabase/supabase-js detectSessionInUrl a moment to complete auto-exchange
                for (let attempt = 0; attempt < 4; attempt++) {
                    const sessRes = await client.auth.getSession();
                    if (sessRes?.data?.session?.user) {
                        session = sessRes.data.session;
                        user = session.user;
                        break;
                    }
                    await new Promise((r) => setTimeout(r, 180));
                }

                // Only call manual exchangeCodeForSession if SDK did not already consume the one-time code
                if (!user && typeof client.auth.exchangeCodeForSession === 'function') {
                    const exRes = await client.auth.exchangeCodeForSession(code);
                    if (exRes?.error) {
                        console.warn('[Auth PKCE Exchange Notice]:', exRes.error.message);
                    }
                    session = exRes?.data?.session || null;
                    user = session?.user || exRes?.data?.user || null;
                }

                if (user) {
                    currentUser = user;
                    if (session?.access_token) {
                        await exchangeSupabaseForBackendToken(session.access_token);
                    }
                    await loadUserProfile(currentUser);
                    localStorage.setItem('fc_session_user', JSON.stringify(currentUser));
                    if (currentProfile) {
                        localStorage.setItem('fc_session_profile', JSON.stringify(currentProfile));
                    }
                    syncNavbarUI();
                    const displayName = currentProfile?.full_name || currentUser.user_metadata?.full_name || currentUser.email;
                    showAuthToast(`👋 Welcome back, ${displayName}!`);
                    notifyAgencyOfLogin(currentUser, 'GOOGLE_SIGNIN');

                    window.dispatchEvent(new CustomEvent('fc:auth-state-changed', {
                        detail: { user: currentUser, profile: currentProfile }
                    }));

                    checkMandatoryPhoneRequirement();
                } else {
                    showAuthToast('Google session could not be finalized. Please click Continue with Google again.', 'notice');
                    openAuthModal('signin');
                }
            } catch (exErr) {
                console.error('[Auth PKCE Exception]:', exErr);
                showAuthToast('Google authentication interrupted. Please try again.', 'notice');
                openAuthModal('signin');
            } finally {
                // Remove ?code= from the address bar for clean user experience
                window.history.replaceState({}, document.title, window.location.pathname);
            }
            return;
        }

        // Implicit Flow: access_token in URL hash
        if (hasHashToken) {
            console.log('[Auth Hash] Processing access_token in URL hash...');
            setTimeout(async () => {
                const { data } = await client.auth.getSession();
                if (data?.session?.user) {
                    currentUser = data.session.user;
                    if (data.session.access_token) {
                        await exchangeSupabaseForBackendToken(data.session.access_token);
                    }
                    await loadUserProfile(currentUser);
                    localStorage.setItem('fc_session_user', JSON.stringify(currentUser));
                    if (currentProfile) {
                        localStorage.setItem('fc_session_profile', JSON.stringify(currentProfile));
                    }
                    syncNavbarUI();
                    const displayName = currentProfile?.full_name || currentUser.user_metadata?.full_name || currentUser.email;
                    showAuthToast(`👋 Welcome back, ${displayName}!`);
                    notifyAgencyOfLogin(currentUser, 'GOOGLE_SIGNIN');

                    window.dispatchEvent(new CustomEvent('fc:auth-state-changed', {
                        detail: { user: currentUser, profile: currentProfile }
                    }));

                    checkMandatoryPhoneRequirement();
                }
                window.history.replaceState({}, document.title, window.location.pathname);
            }, 350);
        }
    }

    // 9. INITIALIZE ON DOM READY (SAFE EVEN IF LOADED AFTER DOMCONTENTLOADED)
    let authInitialized = false;
    async function initAuthSystem() {
        if (authInitialized) return;
        authInitialized = true;

        if (typeof document !== 'undefined' && document.body && typeof document.body.insertAdjacentHTML === 'function') {
            injectAuthModal();
        }
        preloadGoogleIdentityServices();
        setupTrialClickInterceptors();

        // Restore saved session immediately before any async network call
        const savedUser = localStorage.getItem('fc_session_user');
        const savedProfile = localStorage.getItem('fc_session_profile');
        if (savedUser && !currentUser) {
            try {
                currentUser = JSON.parse(savedUser);
                currentProfile = savedProfile ? JSON.parse(savedProfile) : null;
            } catch (e) {}
        }

        // Render navbar auth slot immediately in 0ms (never blank on slow networks)
        syncNavbarUI();

        if (currentUser) {
            checkMandatoryPhoneRequirement();
            // Refresh profile silently if backend token exists
            const bToken = localStorage.getItem('fc_backend_token');
            if (bToken && typeof fetch === 'function') {
                fetch(`${getApiBase()}/api/v1/auth/me`, {
                    headers: { 'Authorization': `Bearer ${bToken}` }
                }).then(async (r) => {
                    if (r.ok) {
                        const meData = await r.json().catch(() => null);
                        if (meData && meData.email) {
                            currentProfile = { ...(currentProfile || {}), ...meData };
                            localStorage.setItem('fc_session_profile', JSON.stringify(currentProfile));
                            syncNavbarUI();
                        }
                    } else if (r.status === 401) {
                        localStorage.removeItem('fc_backend_token');
                    }
                }).catch(() => {});
            }
        }

        // Handle OAuth Callback (PKCE code exchange / token hash)
        await handleOAuthCallback();

        // Check active session from Supabase client
        try {
            const { data } = await client.auth.getSession();
            if (data?.session?.user) {
                currentUser = data.session.user;
                if (data.session.access_token && !localStorage.getItem('fc_backend_token')) {
                    await exchangeSupabaseForBackendToken(data.session.access_token);
                }
                await loadUserProfile(currentUser);
                localStorage.setItem('fc_session_user', JSON.stringify(currentUser));
                if (currentProfile) {
                    localStorage.setItem('fc_session_profile', JSON.stringify(currentProfile));
                }
                syncNavbarUI();
            }
        } catch (e) {}

        // Check URL recovery hash or search param
        const urlHash = window.location.hash || '';
        const urlSearch = window.location.search || '';
        if (urlHash.includes('type=recovery') || urlSearch.includes('type=recovery')) {
            sessionStorage.setItem('fc_sb_recovery_mode', '1');
            openForgotPasswordModal();
            setTimeout(() => {
                const reqStage = document.getElementById('fcForgotStageRequest');
                const resetStage = document.getElementById('fcForgotStageReset');
                if (reqStage) reqStage.classList.add('hidden');
                if (resetStage) resetStage.classList.remove('hidden');
                const stepBadge = document.getElementById('fcForgotStepBadge');
                if (stepBadge) stepBadge.textContent = 'Step 2 of 2 • Set New Password';
                const titleEl = document.getElementById('fcForgotTitle');
                if (titleEl) titleEl.textContent = 'Create New Password';
            }, 100);
        }

        if (client && client.auth && typeof client.auth.onAuthStateChange === 'function') {
            client.auth.onAuthStateChange(async (event, session) => {
            if (event === 'SIGNED_OUT') {
                currentUser = null;
                currentProfile = null;
                localStorage.removeItem('fc_session_user');
                localStorage.removeItem('fc_session_profile');
                localStorage.removeItem('fc_backend_token');
                if (activeTab === 'profile' || activeTab === 'security') {
                    switchTab('signin');
                }
            } else if (!session) {
                // Keep valid backend JWT session intact when Supabase has no local OAuth session on INITIAL_SESSION
                if (!localStorage.getItem('fc_backend_token')) {
                    currentUser = null;
                    currentProfile = null;
                    if (activeTab === 'profile') {
                        switchTab('signin');
                    }
                }
            } else {
                currentUser = session.user;
                if (session.access_token && !localStorage.getItem('fc_backend_token')) {
                    await exchangeSupabaseForBackendToken(session.access_token);
                }
                await loadUserProfile(currentUser);
                localStorage.setItem('fc_session_user', JSON.stringify(currentUser));
                if (currentProfile) {
                    localStorage.setItem('fc_session_profile', JSON.stringify(currentProfile));
                }

                if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
                    notifyAgencyOfLogin(currentUser, event);
                    checkMandatoryPhoneRequirement();
                }
            }
            syncNavbarUI();
            syncModalTabVisibility();
            syncSignInActiveCard();
            populateAuthModalProfileForm();

            window.dispatchEvent(new CustomEvent('fc:auth-state-changed', {
                detail: { user: currentUser, profile: currentProfile }
            }));

            if (currentUser) {
                checkMandatoryPhoneRequirement();
            }
            });
        }
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'interactive' || document.readyState === 'complete') {
            initAuthSystem();
        } else if (typeof document.addEventListener === 'function') {
            document.addEventListener('DOMContentLoaded', initAuthSystem);
        }
    }

    async function signInWithPassword(emailOrCreds, maybePassword) {
        let email, password;
        if (typeof emailOrCreds === 'object' && emailOrCreds !== null) {
            email = emailOrCreds.email;
            password = emailOrCreds.password;
        } else {
            email = emailOrCreds;
            password = maybePassword;
        }
        const cleanEmail = (email || '').trim().toLowerCase();
        if (!cleanEmail) {
            throw new Error('Please enter a valid email address.');
        }
        if (!password) {
            throw new Error('Please enter your password.');
        }

        if (client && client.auth && typeof client.auth.signInWithPassword === 'function') {
            const res = await client.auth.signInWithPassword({ email: cleanEmail, password });
            if (res?.error) throw res.error;
            if (res?.data?.user) {
                currentUser = res.data.user;
                await loadUserProfile(currentUser);
                localStorage.setItem('fc_session_user', JSON.stringify(currentUser));
            }
            return res;
        }

        // Safe mock fallback for test harnesses or offline sandbox
        currentUser = {
            id: 'user-' + Date.now(),
            email: cleanEmail,
            user_metadata: { full_name: cleanEmail.split('@')[0] }
        };
        localStorage.setItem('fc_session_user', JSON.stringify(currentUser));
        return { data: { user: currentUser, session: { access_token: 'fc_mock_session_token' } }, error: null };
    }

    const coreApi = {
        getUser: () => currentUser,
        getProfile: () => currentProfile,
        setUser: (u) => { currentUser = u; },
        setProfile: (p) => { currentProfile = p; },
        loadUserProfile,
        signInWithPassword,
        signInWithGoogle,
        signInWithMagicLink,
        signOut,
        completeGoogleEmailSignIn,
        checkMandatoryPhoneRequirement,
        syncNavbarUI,
        setupTrialClickInterceptors,
        notifyAgencyOfLogin,
        handleOAuthCallback,
        showAuthToast,
        getApiBase
    };

    window.FC_AUTH_CORE = coreApi;

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = coreApi;
    }
})(typeof window !== 'undefined' ? window : globalThis);
