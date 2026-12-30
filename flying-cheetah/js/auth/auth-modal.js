/**
 * FLYING CHEETAH LABS - AUTHENTICATION MODAL & UI TEMPLATES MODULE
 * Dynamic Modal DOM Injection, Tab Switching & Form Controllers
 */

(function (window) {
    'use strict';

    let activeTab = 'trial'; // 'trial' | 'signin'
    let currentUser = null;
    let currentProfile = null;

    function updateSessionState() {
        currentUser = getCurrentUser();
        currentProfile = getCurrentProfile();
    }

    function getCurrentUser() {
        if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.getUser === 'function') {
            return window.FC_AUTH_CORE.getUser();
        }
        try {
            const raw = localStorage.getItem('fc_session_user');
            return raw ? JSON.parse(raw) : null;
        } catch (_) {
            return null;
        }
    }

    function getCurrentProfile() {
        if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.getProfile === 'function') {
            return window.FC_AUTH_CORE.getProfile();
        }
        try {
            const raw = localStorage.getItem('fc_session_profile');
            return raw ? JSON.parse(raw) : null;
        } catch (_) {
            return null;
        }
    }

    function getValidation() {
        return window.FC_AUTH_VALIDATION || {
            getSafeInitials: (n) => (n ? n.substring(0, 2).toUpperCase() : 'FC'),
            evaluatePassword: () => ({ isValid: true }),
            togglePasswordVisibility: () => {},
            sanitizePhone: (p) => p || '',
            validatePhone: () => true,
            formatPhoneDisplay: (p) => p || ''
        };
    }

    function getSafeInitials(name) {
        return getValidation().getSafeInitials(name);
    }
    function evaluatePassword(pwd) {
        return getValidation().evaluatePassword(pwd);
    }
    function togglePasswordVisibility(i, ic) {
        return getValidation().togglePasswordVisibility(i, ic);
    }
    function sanitizePhone(p) {
        return getValidation().sanitizePhone(p);
    }
    function validatePhone(p) {
        return getValidation().validatePhone(p);
    }
    function formatPhoneDisplay(p) {
        return getValidation().formatPhoneDisplay(p);
    }

    function getMerchantProfile() {
        if (window.FC_AUTH_PROFILE && typeof window.FC_AUTH_PROFILE.getMerchantProfile === 'function') {
            return window.FC_AUTH_PROFILE.getMerchantProfile();
        }
        return {};
    }
    function hasSavedMerchantProfile() {
        if (window.FC_AUTH_PROFILE && typeof window.FC_AUTH_PROFILE.hasSavedMerchantProfile === 'function') {
            return window.FC_AUTH_PROFILE.hasSavedMerchantProfile();
        }
        return false;
    }
    function saveMerchantProfile(data) {
        if (window.FC_AUTH_PROFILE && typeof window.FC_AUTH_PROFILE.saveMerchantProfile === 'function') {
            return window.FC_AUTH_PROFILE.saveMerchantProfile(data);
        }
        return Promise.resolve(data);
    }

    function showAuthToast(msg, type) {
        if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.showAuthToast === 'function') {
            window.FC_AUTH_CORE.showAuthToast(msg, type);
        } else if (window.FC_AUTH && typeof window.FC_AUTH.showAuthToast === 'function') {
            window.FC_AUTH.showAuthToast(msg, type);
        }
    }

    function checkMandatoryPhoneRequirement() {
        if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.checkMandatoryPhoneRequirement === 'function') {
            return window.FC_AUTH_CORE.checkMandatoryPhoneRequirement();
        }
        return false;
    }

    function completeGoogleEmailSignIn(email, phone) {
        if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.completeGoogleEmailSignIn === 'function') {
            return window.FC_AUTH_CORE.completeGoogleEmailSignIn(email, phone);
        }
        return Promise.reject(new Error('Auth core not loaded'));
    }

    const client = (window.FC_BACKEND && typeof window.FC_BACKEND.getClient === 'function')
        ? window.FC_BACKEND.getClient()
        : null;

    function getApiBase() {
        if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.getApiBase === 'function') {
            return window.FC_AUTH_CORE.getApiBase();
        }
        if (window.FC_API_BASE) return window.FC_API_BASE;
        if (window.location && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
            return window.location.port === '8000' ? '' : 'http://localhost:8000';
        }
        return '';
    }

    function signOut() {
        if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.signOut === 'function') {
            return window.FC_AUTH_CORE.signOut();
        }
        if (window.FC_AUTH && typeof window.FC_AUTH.signOut === 'function') {
            return window.FC_AUTH.signOut();
        }
        return Promise.resolve();
    }

    function signInWithGoogle(context) {
        if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.signInWithGoogle === 'function') {
            return window.FC_AUTH_CORE.signInWithGoogle(context);
        }
        if (window.FC_AUTH && typeof window.FC_AUTH.signInWithGoogle === 'function') {
            return window.FC_AUTH.signInWithGoogle(context);
        }
        return Promise.reject(new Error('Auth core not loaded'));
    }

    function signInWithMagicLink(email) {
        if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.signInWithMagicLink === 'function') {
            return window.FC_AUTH_CORE.signInWithMagicLink(email);
        }
        if (window.FC_AUTH && typeof window.FC_AUTH.signInWithMagicLink === 'function') {
            return window.FC_AUTH.signInWithMagicLink(email);
        }
        return Promise.reject(new Error('Auth core not loaded'));
    }

    function notifyAgencyOfLogin(user, eventType) {
        if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.notifyAgencyOfLogin === 'function') {
            return window.FC_AUTH_CORE.notifyAgencyOfLogin(user, eventType);
        }
    }

    function syncNavbarUI() {
        if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.syncNavbarUI === 'function') {
            return window.FC_AUTH_CORE.syncNavbarUI();
        }
        if (window.FC_AUTH && typeof window.FC_AUTH.syncNavbarUI === 'function') {
            return window.FC_AUTH.syncNavbarUI();
        }
    }

    function loadUserProfile(user) {
        if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.loadUserProfile === 'function') {
            return window.FC_AUTH_CORE.loadUserProfile(user);
        }
        return Promise.resolve(null);
    }

    function parseApiError(resp, data, fallbackMsg = 'Request failed. Please try again.') {
        let msg = '';
        if (data) {
            if (typeof data.error === 'string' && data.error.trim()) {
                msg = data.error.trim();
            } else if (typeof data.detail === 'string' && data.detail.trim()) {
                msg = data.detail.trim();
            } else if (Array.isArray(data.detail) && data.detail.length > 0) {
                msg = data.detail.map((d) => (d && d.msg) ? d.msg : String(d)).join('; ');
            } else if (typeof data.message === 'string' && data.message.trim()) {
                msg = data.message.trim();
            }
        }
        const status = resp ? resp.status : 0;
        const code = (data && data.code) ? String(data.code).toUpperCase() : '';
        if (!msg) {
            if (status === 409 || code === 'CONFLICT') {
                msg = 'An account with this email or phone number already exists. Please sign in instead.';
            } else if (status === 429 || code === 'RATE_LIMIT_EXCEEDED') {
                msg = 'Too many attempts. Please wait a minute before trying again.';
            } else if (status === 401 || code === 'UNAUTHORIZED') {
                msg = 'Invalid email, phone number, or password.';
            } else if (status === 403 || code === 'FORBIDDEN') {
                msg = 'Access denied for this account.';
            } else if (status === 400 || status === 422 || code === 'VALIDATION_ERROR' || code === 'BAD_REQUEST') {
                msg = 'Please check your input details and try again.';
            } else {
                msg = fallbackMsg;
            }
        } else if ((status === 429 || code === 'RATE_LIMIT_EXCEEDED') && !msg.toLowerCase().includes('too many') && !msg.toLowerCase().includes('wait')) {
            msg = `${msg} Please wait a moment before trying again.`;
        }
        return { message: msg, status, code };
    }

    function showInlineFeedback(elId, message, type = 'error') {
        const el = document.getElementById(elId);
        if (!el) return;
        if (!message) {
            el.className = 'hidden';
            el.textContent = '';
            return;
        }
        const palette = type === 'success'
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
            : (type === 'notice' || type === 'warning')
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-red-50 text-red-800 border-red-200';
        el.className = `p-2.5 rounded-xl text-xs font-semibold border text-left ${palette}`;
        el.setAttribute('role', 'alert');
        el.textContent = message;
    }

    // Modal implementation
    function injectAuthModal() {
        if (document.getElementById('fcAuthModal')) return;

        const modalHtml = `
        <div id="fcAuthModal" role="dialog" aria-modal="true" aria-label="Flying Cheetah Account Access" class="fixed inset-0 z-[220] hidden flex items-start sm:items-center justify-center bg-black/65 backdrop-blur-md opacity-0 pointer-events-none transition-all duration-300 p-3 sm:p-4 overflow-y-auto">
            <div id="fcAuthModalCard" class="relative w-full max-w-xl bg-white rounded-3xl border border-slate-200 p-4 sm:p-6 shadow-2xl transform scale-95 transition-all duration-300 my-auto max-h-[92dvh] overflow-y-auto">
                
                <!-- Close Button -->
                <button type="button" id="fcAuthCloseBtn" class="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 text-slate-500 hover:text-slate-800 w-9 h-9 rounded-full flex items-center justify-center hover:bg-slate-100 transition z-10 cursor-pointer" aria-label="Close modal">
                    <i class="fa-solid fa-xmark text-lg" aria-hidden="true"></i>
                </button>

                <!-- TAB SWITCHER -->
                <div class="flex p-1 rounded-2xl bg-slate-100 mb-3 mr-10 text-xs font-bold gap-1">
                    <button id="fcTabBtnTrial" type="button" class="flex-1 py-2 rounded-xl transition flex items-center justify-center gap-1.5 bg-white text-bikDark shadow-sm font-black">
                        <i class="fa-solid fa-sparkles text-bikOrange text-[11px]"></i>
                        <span>Free Trial</span>
                    </button>
                    <button id="fcTabBtnSignIn" type="button" class="flex-1 py-2 rounded-xl transition flex items-center justify-center gap-1.5 text-slate-500 hover:text-slate-800 font-bold">
                        <i class="fa-solid fa-arrow-right-to-bracket text-slate-400 text-[11px]"></i>
                        <span>Sign In</span>
                    </button>
                    <button id="fcTabBtnProfile" type="button" class="hidden flex-1 py-2 rounded-xl transition flex items-center justify-center gap-1.5 text-slate-500 hover:text-slate-800 font-bold">
                        <i class="fa-solid fa-store text-slate-400 text-[11px]"></i>
                        <span>Store Profile</span>
                    </button>
                    <button id="fcTabBtnSecurity" type="button" class="hidden flex-1 py-2 rounded-xl transition flex items-center justify-center gap-1.5 text-slate-500 hover:text-slate-800 font-bold">
                        <i class="fa-solid fa-shield-halved text-slate-400 text-[11px]"></i>
                        <span>Account & Security</span>
                    </button>
                </div>

                <!-- ========================================== -->
                <!-- VIEW 1: 14-DAY FREE TRIAL REGISTRATION      -->
                <!-- ========================================== -->
                <div id="fcViewTrial" class="space-y-2.5">
                    <!-- Trial Header -->
                    <div class="text-center">
                        <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-orange-50 border border-orange-200/80 text-bikOrange text-[10px] font-black uppercase tracking-wider mb-1">
                            <i class="fa-solid fa-bolt text-brandGold"></i> 14-Day Free Trial • Instant Activation
                        </div>
                        <h3 class="text-xl sm:text-2xl font-black text-bikDark font-display tracking-tight">
                            Start Your 14-Day Free Trial
                        </h3>
                        <p class="text-[11px] text-slate-500 mt-0.5 max-w-md mx-auto leading-snug">
                            Full access to Instagram DM Automation, WhatsApp Commerce &amp; AI Voice Agents. No card required.
                        </p>

                        <!-- Value Perks Pill Strip -->
                        <div class="grid grid-cols-3 gap-1.5 mt-2 text-[10px] font-bold text-slate-600 bg-slate-50 p-1.5 rounded-xl border border-slate-100">
                            <div class="flex items-center justify-center gap-1">
                                <i class="fa-solid fa-check text-emerald-500"></i>
                                <span>14 Days Full Suite</span>
                            </div>
                            <div class="flex items-center justify-center gap-1 border-x border-slate-200">
                                <i class="fa-solid fa-credit-card text-emerald-500"></i>
                                <span>No Card Required</span>
                            </div>
                            <div class="flex items-center justify-center gap-1">
                                <i class="fa-solid fa-shield-halved text-emerald-500"></i>
                                <span>Cancel Anytime</span>
                            </div>
                        </div>
                    </div>

                    <!-- 1-Click Google Sign Up -->
                    <div>
                        <button id="fcGoogleTrialBtn" type="button" class="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl border-2 border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-800 font-bold text-xs transition shadow-sm group cursor-pointer">
                            <svg class="w-4 h-4 group-hover:scale-110 transition shrink-0" viewBox="0 0 24 24">
                                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.05h3.9c2.28-2.1 3.64-5.2 3.64-9.15z"/>
                                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.9-3.05c-1.08.72-2.45 1.16-4.03 1.16-3.1 0-5.73-2.1-6.67-4.94H1.32v3.15C3.33 21.36 7.39 24 12 24z"/>
                                <path fill="#FBBC05" d="M5.33 14.26c-.24-.72-.38-1.49-.38-2.26s.14-1.54.38-2.26V6.59H1.32C.48 8.26 0 10.08 0 12s.48 3.74 1.32 5.41l4.01-3.15z"/>
                                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.39 0 3.33 2.64 1.32 6.59l4.01 3.15c.94-2.84 3.57-4.99 6.67-4.99z"/>
                            </svg>
                            <span>Sign up with Google (Instant Trial)</span>
                        </button>
                    </div>

                    <!-- Divider -->
                    <div class="relative my-1.5">
                        <div class="absolute inset-0 flex items-center"><div class="w-full border-t border-slate-200"></div></div>
                        <div class="relative flex justify-center text-[10px] uppercase font-bold tracking-wider text-slate-400 bg-white px-3">or register with work email</div>
                    </div>

                    <div id="fcTrialFeedback" class="hidden"></div>

                    <!-- Trial Registration Form -->
                    <form id="fcTrialRegisterForm" class="space-y-2 text-left">
                        <!-- Anti-spam Honeypot -->
                        <input type="text" name="_hp_security_code" style="display:none !important;" tabindex="-1" autocomplete="off">

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                                <label class="block text-xs font-bold text-slate-700 mb-0.5">Full Name</label>
                                <input type="text" id="fcTrialName" name="name" required placeholder="e.g. Yash Gaikwad" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange transition outline-none">
                            </div>
                            <div>
                                <label class="block text-xs font-bold text-slate-700 mb-0.5">Work / Brand Email</label>
                                <input type="email" id="fcTrialEmail" name="email" required placeholder="founder@yourbrand.com" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange transition outline-none">
                                <div id="fcTrialEmailHint" class="text-[10px] text-slate-400 mt-0.5 pl-1 truncate">Official work email identity</div>
                            </div>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                                <label class="block text-xs font-bold text-slate-700 mb-0.5">WhatsApp Number</label>
                                <input type="tel" id="fcTrialPhone" name="phone" required placeholder="+91 98765 43210" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange transition outline-none">
                                <div id="fcTrialPhoneHint" class="text-[10px] text-slate-400 mt-0.5 pl-1 truncate">Strict E.164 (+91) binding</div>
                            </div>
                            <div>
                                <label class="block text-xs font-bold text-slate-700 mb-0.5">Store URL <span class="text-slate-400 font-normal">(Optional)</span></label>
                                <input type="text" id="fcTrialStoreUrl" name="store_url" placeholder="yourbrand.myshopify.com" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange transition outline-none">
                            </div>
                        </div>

                        <!-- Password & Confirm Password in 2-col grid for zero vertical overflow at 1440x900 -->
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
                            <div class="space-y-1">
                                <div class="flex items-center justify-between">
                                    <label class="block text-xs font-bold text-slate-700">Create Password</label>
                                    <span id="fcPassStrengthLabel" class="text-[10px] font-bold text-slate-400">Min 8 chars</span>
                                </div>
                                <div class="relative">
                                    <input type="password" id="fcTrialPassword" name="password" required placeholder="Create password" class="w-full pl-3.5 pr-9 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange transition outline-none">
                                    <button type="button" id="fcToggleTrialPassBtn" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition p-1" aria-label="Toggle password visibility">
                                        <i id="fcToggleTrialPassIcon" class="fa-regular fa-eye text-xs"></i>
                                    </button>
                                </div>
                            </div>
                            <div class="space-y-1">
                                <div class="flex items-center justify-between">
                                    <label class="block text-xs font-bold text-slate-700">Confirm Password</label>
                                    <span id="fcPassMatchStatus" class="text-[10px] font-bold text-slate-400"></span>
                                </div>
                                <div class="relative">
                                    <input type="password" id="fcTrialConfirmPassword" name="confirm_password" required placeholder="Re-enter password" class="w-full pl-3.5 pr-9 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange transition outline-none">
                                    <button type="button" id="fcToggleTrialConfirmPassBtn" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition p-1" aria-label="Toggle password visibility">
                                        <i id="fcToggleTrialConfirmPassIcon" class="fa-regular fa-eye text-xs"></i>
                                    </button>
                                </div>
                            </div>
                        </div>

                        <!-- Live Password Strength Bar & Checklist -->
                        <div class="space-y-1">
                            <div class="grid grid-cols-3 gap-1.5">
                                <div id="fcStrengthBar1" class="h-1 rounded-full bg-slate-200 transition-colors duration-300"></div>
                                <div id="fcStrengthBar2" class="h-1 rounded-full bg-slate-200 transition-colors duration-300"></div>
                                <div id="fcStrengthBar3" class="h-1 rounded-full bg-slate-200 transition-colors duration-300"></div>
                            </div>
                            <div class="grid grid-cols-3 gap-1 text-[10px] text-slate-400">
                                <div id="fcRuleLength" class="flex items-center gap-1 transition-colors">
                                    <i class="fa-solid fa-circle text-[5px]"></i> <span>8+ chars</span>
                                </div>
                                <div id="fcRuleNumber" class="flex items-center gap-1 transition-colors">
                                    <i class="fa-solid fa-circle text-[5px]"></i> <span>1+ number</span>
                                </div>
                                <div id="fcRuleSpecial" class="flex items-center gap-1 transition-colors">
                                    <i class="fa-solid fa-circle text-[5px]"></i> <span>1+ upper/symbol</span>
                                </div>
                            </div>
                        </div>

                        <button type="submit" id="fcTrialSubmitBtn" class="w-full py-2.5 rounded-xl bg-bikOrange hover:bg-bikOrangeDark text-white font-bold text-xs uppercase tracking-wider transition shadow-lg shadow-orange-500/25 flex items-center justify-center gap-2 mt-1.5 cursor-pointer">
                            <i class="fa-solid fa-rocket text-xs"></i>
                            <span>Start 14-Day Free Trial ➔</span>
                        </button>
                    </form>

                    <div class="text-center pt-0.5">
                        <p class="text-[11px] text-slate-500">
                            Already have an account? 
                            <button type="button" id="fcSwitchToSignInLink" class="text-bikOrange font-bold hover:underline cursor-pointer">Sign In here</button>
                        </p>
                    </div>
                </div>

                <!-- ========================================== -->
                <!-- VIEW 2: RETURNING USER SIGN IN             -->
                <!-- ========================================== -->
                <div id="fcViewSignIn" class="space-y-4 hidden">
                    <div class="text-center">
                        <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-[11px] font-black uppercase tracking-wider mb-2">
                            <i class="fa-solid fa-shield-halved text-bikOrange"></i> Client & Team Access
                        </div>
                        <h3 class="text-2xl font-black text-bikDark font-display tracking-tight">
                            Welcome Back
                        </h3>
                        <p class="text-xs text-slate-500 mt-1 max-w-xs mx-auto leading-relaxed">
                            Sign in to access your Flying Cheetah operations portal, metrics, and agent configurations.
                        </p>
                    </div>

                    <!-- Prominent Signed-In Active Merchant Card (visible when signed in) -->
                    <div id="fcSignInActiveUserCard" class="hidden p-4 rounded-2xl bg-gradient-to-br from-orange-50/90 via-white to-amber-50/70 border border-orange-200 shadow-sm space-y-3">
                        <div class="flex items-center justify-between">
                            <div class="flex items-center gap-2.5 min-w-0 text-left">
                                <div id="fcSignInUserAvatar" class="w-10 h-10 rounded-2xl bg-orange-100 text-orange-800 border border-orange-200 font-black text-xs flex items-center justify-center shrink-0 shadow-sm">
                                    FC
                                </div>
                                <div class="min-w-0 text-left">
                                    <div class="flex items-center gap-1.5">
                                        <span id="fcSignInUserName" class="text-xs font-black text-bikDark truncate">Merchant</span>
                                        <span id="fcSignInRoleBadge" class="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">Signed In</span>
                                    </div>
                                    <div id="fcSignInUserEmail" class="text-[11px] text-slate-500 truncate"></div>
                                </div>
                            </div>
                            <button type="button" id="fcSignOutFromModalBtn" class="text-[11px] font-bold text-red-500 hover:text-red-700 transition px-2.5 py-1 rounded-lg hover:bg-red-50 shrink-0 cursor-pointer">
                                <i class="fa-solid fa-arrow-right-from-bracket mr-1 text-[10px]"></i>Sign Out
                            </button>
                        </div>

                        <!-- Direct Merchant Profile Overview & Manage Button -->
                        <div class="p-3 bg-white rounded-xl border border-orange-100/90 space-y-2 shadow-sm">
                            <div class="flex items-center justify-between gap-2">
                                <div class="min-w-0 text-left">
                                    <div class="flex items-center gap-1.5">
                                        <i class="fa-solid fa-store text-bikOrange text-xs shrink-0"></i>
                                        <span id="fcSignInActiveBrand" class="text-xs font-bold text-slate-800 truncate">My Store Profile</span>
                                    </div>
                                    <div id="fcSignInActiveCat" class="text-[10px] text-slate-500 pl-4 truncate">15 km Radius</div>
                                </div>
                                <button type="button" id="fcSwitchToProfileFromSignInBtn" class="shrink-0 px-3.5 py-2 rounded-xl bg-bikOrange hover:bg-bikOrangeDark text-white font-bold text-xs transition shadow-sm flex items-center gap-1.5 cursor-pointer">
                                    <i class="fa-solid fa-pen-to-square text-xs"></i>
                                    <span>Manage Merchant Profile</span>
                                </button>
                            </div>
                            <!-- Quick Merchant Summary Chips -->
                            <div id="fcSignInChipsRow" class="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 text-[10px] text-slate-600">
                                <span id="fcSignInChipPhone" class="inline-flex items-center gap-1 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-100 truncate"><i class="fa-brands fa-whatsapp text-emerald-500"></i> <span id="fcSignInActivePhoneTxt">Not set</span></span>
                                <span id="fcSignInChipGstin" class="inline-flex items-center gap-1 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-100 font-mono"><i class="fa-solid fa-file-invoice text-slate-400"></i> <span id="fcSignInActiveGstinTxt">Not set</span></span>
                                <span id="fcSignInChipUpi" class="inline-flex items-center gap-1 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-100 font-mono truncate"><i class="fa-solid fa-wallet text-indigo-500"></i> <span id="fcSignInActiveUpiTxt">Not set</span></span>
                            </div>
                        </div>

                        <!-- Direct Hub Actions -->
                        <div class="grid grid-cols-2 gap-2 pt-1">
                            <a href="admin.html" id="fcSignInAdminLink" class="py-2 px-3 rounded-xl bg-bikOrange hover:bg-bikOrangeDark text-white font-bold text-[11px] text-center transition flex items-center justify-center gap-1.5 shadow-sm">
                                <i class="fa-solid fa-gauge-high text-[10px] text-white"></i>
                                <span>Operations Portal</span>
                            </a>
                            <a href="store.html" class="py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] text-center transition flex items-center justify-center gap-1.5">
                                <i class="fa-solid fa-bag-shopping text-[10px] text-slate-500"></i>
                                <span>Browse Store</span>
                            </a>
                        </div>
                    </div>

                    <!-- Alternate Switch Account Option (visible when signed in) -->
                    <div id="fcSignInSwitchAccountRow" class="hidden text-center pt-1">
                        <button type="button" id="fcToggleAltSignInBtn" class="text-[11px] text-slate-500 hover:text-bikOrange font-bold transition inline-flex items-center gap-1 cursor-pointer">
                            <i class="fa-solid fa-repeat text-[10px]"></i>
                            <span>Sign into a different merchant account</span>
                        </button>
                    </div>

                    <!-- Unauthenticated Login Controls (hidden when user is already signed in) -->
                    <div id="fcSignInLoggedOutControls" class="space-y-4">
                        <!-- 1-Click Google Sign In -->
                        <div class="pt-2">
                            <button id="fcGoogleSignInBtn" type="button" class="w-full flex items-center justify-center gap-3 px-5 py-3 rounded-2xl border-2 border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-800 font-bold text-xs sm:text-sm transition shadow-sm group cursor-pointer">
                                <svg class="w-4 h-4 group-hover:scale-110 transition shrink-0" viewBox="0 0 24 24">
                                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.05h3.9c2.28-2.1 3.64-5.2 3.64-9.15z"/>
                                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.9-3.05c-1.08.72-2.45 1.16-4.03 1.16-3.1 0-5.73-2.1-6.67-4.94H1.32v3.15C3.33 21.36 7.39 24 12 24z"/>
                                    <path fill="#FBBC05" d="M5.33 14.26c-.24-.72-.38-1.49-.38-2.26s.14-1.54.38-2.26V6.59H1.32C.48 8.26 0 10.08 0 12s.48 3.74 1.32 5.41l4.01-3.15z"/>
                                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.39 0 3.33 2.64 1.32 6.59l4.01 3.15c.94-2.84 3.57-4.99 6.67-4.99z"/>
                                </svg>
                                <span>Continue with Google</span>
                            </button>
                        </div>

                        <!-- Divider -->
                        <div class="relative my-3">
                            <div class="absolute inset-0 flex items-center"><div class="w-full border-t border-slate-200"></div></div>
                            <div class="relative flex justify-center text-[10px] uppercase font-bold tracking-wider text-slate-400 bg-white px-3">or sign in with email</div>
                        </div>

                        <!-- Sign In Form (Email or Phone + Password or Magic Link) -->
                        <div id="fcSignInFeedback" class="hidden"></div>
                        <form id="fcSignInForm" class="space-y-3 text-left">
                            <div>
                                <label for="fcSignInEmail" class="block text-xs font-bold text-slate-700 mb-1">Work Email or WhatsApp Number</label>
                                <input type="text" inputmode="email" autocomplete="username" id="fcSignInEmail" required placeholder="you@company.com or +91 98765 43210" class="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange transition outline-none">
                            </div>
                            <div>
                                <div class="flex items-center justify-between mb-1">
                                    <label class="block text-xs font-bold text-slate-700">Password</label>
                                    <button type="button" id="fcForgotPasswordBtn" class="text-[11px] text-bikOrange font-bold hover:underline cursor-pointer">
                                        Forgot Password?
                                    </button>
                                </div>
                                <div class="relative">
                                    <input type="password" id="fcSignInPassword" required placeholder="Your account password" class="w-full pl-4 pr-10 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange transition outline-none">
                                    <button type="button" id="fcToggleSignInPassBtn" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition p-1" aria-label="Toggle password visibility">
                                        <i id="fcToggleSignInPassIcon" class="fa-regular fa-eye text-xs"></i>
                                    </button>
                                </div>
                            </div>

                            <div class="flex items-center justify-between text-[11px] pt-1">
                                <label class="flex items-center gap-1.5 text-slate-600 cursor-pointer">
                                    <input type="checkbox" id="fcRememberMeCheck" checked class="rounded border-slate-300 text-bikOrange focus:ring-bikOrange">
                                    <span>Remember me</span>
                                </label>
                                <button type="button" id="fcMagicLinkBtn" class="text-bikOrange font-bold hover:underline cursor-pointer">
                                    Send Magic Link instead
                                </button>
                            </div>

                            <button type="submit" id="fcSignInSubmitBtn" class="w-full py-3.5 rounded-xl bg-bikOrange hover:bg-bikOrangeDark text-white font-bold text-xs uppercase tracking-wider transition shadow-md flex items-center justify-center gap-2 mt-4 cursor-pointer">
                                <i class="fa-solid fa-arrow-right-to-bracket text-xs"></i>
                                <span>Sign In to Dashboard</span>
                            </button>
                        </form>

                        <div class="text-center pt-2">
                            <p class="text-[11px] text-slate-500">
                                Don't have an account yet? 
                                <button type="button" id="fcSwitchToTrialLink" class="text-bikOrange font-bold hover:underline cursor-pointer">Start 14-Day Free Trial ➔</button>
                            </p>
                        </div>
                    </div>
                </div>

                <!-- ========================================== -->
                <!-- VIEW 3: RICH MERCHANT PROFILE & SETTINGS  -->
                <!-- ========================================== -->
                <div id="fcViewProfile" class="space-y-4 hidden">
                    <div class="text-center">
                        <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 border border-orange-200/80 text-bikOrange text-[11px] font-black uppercase tracking-wider mb-2">
                            <i class="fa-solid fa-store text-brandGold"></i> Merchant Profile & Operations
                        </div>
                        <h3 class="text-2xl font-black text-bikDark font-display tracking-tight">
                            Merchant Store Profile
                        </h3>
                        <p class="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                            Configure your business identity, GSTIN, Borzo pickup address, and direct customer UPI checkouts.
                        </p>
                    </div>

                    <!-- Live Sync Indicator -->
                    <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                        <div class="flex items-center gap-2.5 min-w-0 text-left">
                            <div id="fcModalProfileAvatar" class="w-8 h-8 rounded-full bg-orange-100 text-orange-800 border border-orange-200 font-bold text-xs flex items-center justify-center shrink-0">
                                FC
                            </div>
                            <div class="truncate">
                                <span id="fcModalProfileUserTxt" class="font-bold text-slate-800 block truncate">Account Profile</span>
                                <span id="fcModalProfileEmailTxt" class="text-[10px] text-slate-500 block truncate"></span>
                            </div>
                        </div>
                        <span id="fcModalProfileSyncBadge" class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 flex items-center gap-1 shrink-0">
                            <i class="fa-solid fa-shield-check text-emerald-600"></i> Cloud Synced
                        </span>
                    </div>

                    <!-- Profile Form -->
                    <form id="fcModalProfileForm" class="space-y-3 text-left">
                        <!-- Row 1: Business Name & Category -->
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label class="block text-xs font-bold text-slate-700 mb-1">Business / Brand Name <span class="text-red-500">*</span></label>
                                <input type="text" id="fcModalProfileBusinessName" required minlength="2" placeholder="e.g. Suchali's Artisan Bakehouse" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange outline-none transition">
                            </div>
                            <div>
                                <label class="block text-xs font-bold text-slate-700 mb-1">Category / Niche</label>
                                <select id="fcModalProfileCategory" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange outline-none transition bg-white">
                                    <option value="Apparel & Fashion">👕 Apparel & Fashion</option>
                                    <option value="Electronics & Gadgets">🎧 Electronics & Gadgets</option>
                                    <option value="Jewelry & Luxury">💍 Jewelry & Luxury</option>
                                    <option value="Beauty & Personal Care">💄 Beauty & Personal Care</option>
                                    <option value="Gourmet Food & Beverage">🍵 Gourmet Food & Beverage</option>
                                    <option value="Home & Living">🏡 Home & Living</option>
                                    <option value="Health & Wellness">🌿 Health & Wellness</option>
                                    <option value="D2C General Retail">📦 D2C General Retail</option>
                                </select>
                            </div>
                        </div>

                        <!-- Row 2: Founder Name & GSTIN -->
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label class="block text-xs font-bold text-slate-700 mb-1">Founder / Owner Name</label>
                                <input type="text" id="fcModalProfileFullName" placeholder="Your Full Name" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange outline-none transition">
                            </div>
                            <div>
                                <label class="block text-xs font-bold text-slate-700 mb-1">GSTIN / Udyam Number</label>
                                <input type="text" id="fcModalProfileGstin" placeholder="e.g. 27AAACF1234M1Z5" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs uppercase font-mono focus:ring-2 focus:ring-bikOrange focus:border-bikOrange outline-none transition">
                            </div>
                        </div>

                        <!-- Row 3: WhatsApp Support & Store URL -->
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label class="block text-xs font-bold text-slate-700 mb-1">Support Phone / WhatsApp <span class="text-red-500">*</span></label>
                                <input type="tel" id="fcModalProfileWhatsApp" required placeholder="e.g. +91 98765 43210" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange outline-none transition">
                            </div>
                            <div>
                                <label class="block text-xs font-bold text-slate-700 mb-1">Store / Website URL</label>
                                <input type="text" id="fcModalProfileStoreUrl" placeholder="e.g. https://yourbrand.com" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange outline-none transition">
                            </div>
                        </div>

                        <!-- Row 4: Warehouse / Pickup Address -->
                        <div>
                            <label class="block text-xs font-bold text-slate-700 mb-1">Warehouse / Pickup Address (Borzo Dispatch) <span class="text-red-500">*</span></label>
                            <textarea id="fcModalProfilePickupAddress" rows="2" required placeholder="e.g. Shop 4, Ground Floor, Linking Road, Bandra West, Mumbai 400050" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange outline-none transition"></textarea>
                        </div>

                        <!-- Row 5: Merchant UPI ID & Delivery Radius -->
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label class="block text-xs font-bold text-slate-700 mb-1">Merchant UPI ID (Direct Checkouts)</label>
                                <input type="text" id="fcModalProfileUpiId" placeholder="e.g. yourbrand@okhdfcbank" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono focus:ring-2 focus:ring-bikOrange focus:border-bikOrange outline-none transition">
                            </div>
                            <div>
                                <label class="block text-xs font-bold text-slate-700 mb-1">Delivery Radius</label>
                                <select id="fcModalProfileRadius" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange outline-none transition bg-white">
                                    <option value="5">5 km (15-20 Min Hyperlocal)</option>
                                    <option value="10">10 km (Intra-Zone Quick Commerce)</option>
                                    <option value="15" selected>15 km (Standard Mumbai Central/Western)</option>
                                    <option value="25">25 km (Greater Mumbai Extended)</option>
                                    <option value="50">50 km (MMR Region / Thane / Navi Mumbai)</option>
                                </select>
                            </div>
                        </div>

                        <!-- Inline Feedback Alert -->
                        <div id="fcModalProfileFeedback" class="hidden p-2.5 rounded-xl text-xs font-bold text-center"></div>

                        <!-- Inline Edit & Save Actions -->
                        <div class="pt-2 flex items-center justify-between gap-3">
                            <button type="button" id="fcModalProfileSwitchSignInBtn" class="text-xs text-slate-500 hover:text-slate-800 transition font-semibold cursor-pointer">
                                <i class="fa-solid fa-arrow-left text-[10px] mr-1"></i> Back to Sign In
                            </button>
                            <button type="submit" id="fcModalSaveProfileBtn" class="px-6 py-3 rounded-xl bg-bikOrange hover:bg-bikOrangeDark text-white font-bold text-xs uppercase tracking-wider transition shadow-md shadow-orange-500/20 flex items-center gap-2 cursor-pointer">
                                <i class="fa-solid fa-floppy-disk text-xs"></i>
                                <span>Save Merchant Profile</span>
                            </button>
                        </div>
                    </form>
                </div>

                <!-- ========================================== -->
                <!-- VIEW 4: RICH ACCOUNT IDENTITY & SECURITY   -->
                <!-- ========================================== -->
                <div id="fcViewSecurity" class="space-y-4 hidden">
                    <div class="text-center">
                        <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 border border-orange-200/80 text-bikOrange text-[11px] font-black uppercase tracking-wider mb-2">
                            <i class="fa-solid fa-shield-check text-brandGold"></i> Identity & Security Management
                        </div>
                        <h3 class="text-2xl font-black text-bikDark font-display tracking-tight">
                            Account & Security
                        </h3>
                        <p class="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                            Verified 1-Account Identity Model (1 Email + 1 Phone), update credentials, and manage active device sessions.
                        </p>
                    </div>

                    <!-- 1-Account Identity Anchor Card -->
                    <div class="p-4 rounded-2xl bg-gradient-to-br from-slate-50 via-white to-orange-50/40 border border-slate-200 shadow-sm space-y-3">
                        <div class="flex items-center justify-between">
                            <div class="flex items-center gap-3 text-left">
                                <div id="fcSecAvatar" class="w-12 h-12 rounded-2xl bg-orange-100 text-orange-800 border border-orange-200 font-black text-sm flex items-center justify-center shadow-sm shrink-0">
                                    FC
                                </div>
                                <div class="min-w-0">
                                    <div class="flex items-center gap-2">
                                        <span id="fcSecFullName" class="text-sm font-black text-bikDark truncate">Merchant Founder</span>
                                        <span id="fcSecMembershipBadge" class="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 shrink-0">14d Free Trial</span>
                                    </div>
                                    <div id="fcSecAccountStatus" class="text-[11px] text-slate-500 truncate">1-Account Bound Identity • Active Merchant</div>
                                </div>
                            </div>
                            <span class="text-[10px] font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 hidden sm:inline-flex items-center shrink-0">
                                <i class="fa-solid fa-fingerprint mr-1"></i> SaaS Identity
                            </span>
                        </div>

                        <!-- Identity Anchor Credentials Grid -->
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-200/80 text-left">
                            <!-- Primary Email Anchor -->
                            <div class="p-3 rounded-xl bg-white border border-slate-200/80 space-y-1">
                                <div class="flex items-center justify-between">
                                    <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                                        <i class="fa-solid fa-envelope text-slate-400"></i> Primary Email
                                    </span>
                                    <span class="text-[9px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/60 px-2 py-0.5 rounded-full flex items-center gap-1">
                                        <i class="fa-solid fa-check text-[8px]"></i> Verified
                                    </span>
                                </div>
                                <div id="fcSecEmailTxt" class="font-bold text-slate-800 text-xs truncate">you@company.com</div>
                            </div>

                            <!-- Bound Phone Anchor -->
                            <div class="p-3 rounded-xl bg-white border border-slate-200/80 space-y-1">
                                <div class="flex items-center justify-between">
                                    <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                                        <i class="fa-brands fa-whatsapp text-emerald-500"></i> Linked Phone (E.164)
                                    </span>
                                    <button type="button" id="fcSecToggleEditPhoneBtn" class="text-[10px] font-bold text-bikOrange hover:underline cursor-pointer">
                                        Edit / Link
                                    </button>
                                </div>
                                <div id="fcSecPhoneTxt" class="font-mono font-bold text-slate-800 text-xs truncate">+91 98200 12345</div>
                            </div>
                        </div>

                        <!-- Inline Edit Phone Panel -->
                        <div id="fcSecPhoneEditPanel" class="hidden p-3 rounded-xl bg-orange-50/70 border border-orange-200 text-left space-y-2 mt-2">
                            <div class="flex items-center justify-between">
                                <span class="text-xs font-bold text-slate-800">Update Linked Phone Number</span>
                                <span class="text-[10px] text-slate-400">Strict 1-to-1 Uniqueness</span>
                            </div>
                            <p class="text-[11px] text-slate-500">Every merchant account strictly binds exactly one phone number. Duplicate numbers across different accounts are prevented.</p>
                            <div class="flex gap-2">
                                <input type="tel" id="fcSecNewPhoneInput" placeholder="+91 98200 12345" class="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange outline-none bg-white">
                                <button type="button" id="fcSecSavePhoneBtn" class="px-4 py-2 rounded-xl bg-bikOrange hover:bg-bikOrangeDark text-white font-bold text-xs shadow-sm cursor-pointer">Save</button>
                                <button type="button" id="fcSecCancelPhoneBtn" class="px-3 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs cursor-pointer">Cancel</button>
                            </div>
                            <div id="fcSecPhoneEditFeedback" class="hidden p-2 rounded-lg text-[11px] font-bold"></div>
                        </div>
                    </div>

                    <!-- Change Password Card -->
                    <div class="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-3 text-left">
                        <div class="flex items-center justify-between">
                            <div class="flex items-center gap-2">
                                <div class="w-7 h-7 rounded-lg bg-orange-50 text-bikOrange flex items-center justify-center text-xs">
                                    <i class="fa-solid fa-key"></i>
                                </div>
                                <div>
                                    <h4 class="text-xs font-black text-bikDark uppercase tracking-wider">Change Account Password</h4>
                                    <p class="text-[10px] text-slate-400">Secure 12-round bcrypt cryptographic hashing</p>
                                </div>
                            </div>
                        </div>

                        <form id="fcSecChangePasswordForm" class="space-y-3">
                            <div>
                                <label class="block text-xs font-bold text-slate-700 mb-1">Current Password <span class="text-slate-400 font-normal">(Leave blank if signed in via Google)</span></label>
                                <div class="relative">
                                    <input type="password" id="fcSecCurrentPass" placeholder="Enter current password" class="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange outline-none">
                                    <button type="button" id="fcToggleSecCurrentPassBtn" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1" aria-label="Toggle password">
                                        <i id="fcToggleSecCurrentPassIcon" class="fa-regular fa-eye text-xs"></i>
                                    </button>
                                </div>
                            </div>

                            <!-- Real Email OTP Option for Password Change -->
                            <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                                <div class="flex items-center justify-between mb-1.5">
                                    <label class="block text-xs font-bold text-slate-700">Email Verification OTP <span class="text-slate-400 font-normal">(or use Current Password above)</span></label>
                                    <button type="button" id="fcSecSendOtpBtn" class="text-[11px] text-bikOrange font-bold hover:underline cursor-pointer flex items-center gap-1">
                                        <i class="fa-solid fa-paper-plane text-[10px]"></i> <span>Send OTP to Email</span>
                                    </button>
                                </div>
                                <input type="text" id="fcSecOtpInput" maxlength="6" placeholder="Enter 6-digit code sent to your email" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono tracking-widest focus:ring-2 focus:ring-bikOrange focus:border-bikOrange outline-none bg-white">
                                <p id="fcSecOtpFeedback" class="hidden text-[10px] text-emerald-600 font-bold mt-1.5"></p>
                            </div>

                            <div>
                                <div class="flex items-center justify-between mb-1">
                                    <label class="block text-xs font-bold text-slate-700">New Password</label>
                                    <span id="fcSecNewPassStrengthLabel" class="text-[10px] font-bold text-slate-400">Min 8 characters</span>
                                </div>
                                <div class="relative">
                                    <input type="password" id="fcSecNewPass" required minlength="8" placeholder="Create strong new password" class="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange outline-none">
                                    <button type="button" id="fcToggleSecNewPassBtn" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1" aria-label="Toggle password">
                                        <i id="fcToggleSecNewPassIcon" class="fa-regular fa-eye text-xs"></i>
                                    </button>
                                </div>
                                <!-- Strength bar -->
                                <div class="grid grid-cols-3 gap-1.5 pt-1.5">
                                    <div id="fcSecStrengthBar1" class="h-1 rounded-full bg-slate-200 transition-colors"></div>
                                    <div id="fcSecStrengthBar2" class="h-1 rounded-full bg-slate-200 transition-colors"></div>
                                    <div id="fcSecStrengthBar3" class="h-1 rounded-full bg-slate-200 transition-colors"></div>
                                </div>
                            </div>

                            <div>
                                <div class="flex items-center justify-between mb-1">
                                    <label class="block text-xs font-bold text-slate-700">Confirm New Password</label>
                                    <span id="fcSecMatchStatus" class="text-[10px] font-bold text-slate-400"></span>
                                </div>
                                <div class="relative">
                                    <input type="password" id="fcSecConfirmPass" required minlength="8" placeholder="Confirm your new password" class="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange outline-none">
                                    <button type="button" id="fcToggleSecConfirmPassBtn" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1" aria-label="Toggle password">
                                        <i id="fcToggleSecConfirmPassIcon" class="fa-regular fa-eye text-xs"></i>
                                    </button>
                                </div>
                            </div>

                            <div id="fcSecPassFeedback" class="hidden p-2.5 rounded-xl text-xs font-bold text-center"></div>

                            <button type="submit" id="fcSecUpdatePassBtn" class="w-full py-3 rounded-xl bg-bikOrange hover:bg-bikOrangeDark text-white font-bold text-xs uppercase tracking-wider transition shadow-sm flex items-center justify-center gap-2 cursor-pointer">
                                <i class="fa-solid fa-lock text-xs"></i>
                                <span>Update Account Password</span>
                            </button>
                        </form>
                    </div>

                    <!-- Active Session & One-Click Sign Out -->
                    <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs text-left">
                        <div class="flex items-center gap-2.5 min-w-0">
                            <div class="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0"></div>
                            <div class="truncate">
                                <span class="font-bold text-slate-800 block truncate">Active Device Session</span>
                                <span class="text-[10px] text-slate-500 block truncate">256-Bit SSL Secured JWT • Authenticated</span>
                            </div>
                        </div>
                        <button type="button" id="fcSecSignOutBtn" class="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 font-bold text-xs transition border border-red-200 flex items-center gap-1.5 cursor-pointer shrink-0">
                            <i class="fa-solid fa-arrow-right-from-bracket text-xs"></i>
                            <span>Sign Out</span>
                        </button>
                    </div>
                </div>

                <!-- Footer Security Notice -->
                <div class="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-center gap-3 text-[10px] text-slate-400">
                    <span class="flex items-center gap-1"><i class="fa-solid fa-lock text-emerald-500"></i> SSL 256-Bit Encrypted</span>
                    <span>•</span>
                    <span class="flex items-center gap-1"><i class="fa-solid fa-shield-check text-emerald-500"></i> Enterprise Supabase Auth</span>
                </div>
            </div>
        </div>

        <!-- ======================================================== -->
        <!-- FORGOT PASSWORD & OTP RESET MODAL (MULTI-STEP)            -->
        <!-- ======================================================== -->
        <div id="fcForgotPasswordModal" role="dialog" aria-modal="true" aria-label="Reset Your Password" class="fixed inset-0 z-[225] hidden flex items-center justify-center bg-black/65 backdrop-blur-md opacity-0 pointer-events-none transition-all duration-300 p-4">
            <div id="fcForgotCard" class="relative max-w-md w-full bg-white rounded-3xl p-6 sm:p-7 shadow-2xl border border-slate-200 text-left transform scale-95 transition-all duration-300 max-h-[90vh] overflow-y-auto">
                <button type="button" id="fcCloseForgotModalBtn" class="absolute top-4 right-4 text-slate-400 hover:text-slate-700 w-8 h-8 rounded-full flex items-center justify-center hover:bg-slate-100 transition z-10 cursor-pointer" aria-label="Close modal">
                    <i class="fa-solid fa-xmark text-sm"></i>
                </button>
                
                <div class="flex items-center gap-3 mb-2 pr-8">
                    <div class="w-10 h-10 rounded-2xl bg-orange-50 text-bikOrange flex items-center justify-center text-lg shadow-inner shrink-0">
                        <i class="fa-solid fa-key"></i>
                    </div>
                    <div>
                        <span id="fcForgotStepBadge" class="inline-block whitespace-nowrap text-[10px] font-bold text-bikOrange uppercase tracking-wider bg-orange-50 px-2.5 py-0.5 rounded-full border border-orange-200">Step 1 of 2 • Request OTP</span>
                        <h3 id="fcForgotTitle" class="text-base sm:text-lg font-black text-bikDark font-display">Reset Your Password</h3>
                    </div>
                </div>

                <div id="fcForgotFeedback" class="hidden my-2"></div>

                <!-- OTP Notification Card (Clean Email Security Confirmation) -->
                <div id="fcForgotOtpBanner" class="hidden my-3 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 shadow-sm transition-all duration-300">
                    <div class="flex items-center justify-between text-xs font-bold text-emerald-900">
                        <div class="flex items-center gap-1.5">
                            <i class="fa-solid fa-envelope-circle-check text-emerald-600"></i>
                            <span>Verification OTP Sent to Email!</span>
                        </div>
                        <span class="text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">Valid 10 mins</span>
                    </div>
                    <p class="text-[11px] text-emerald-800 mt-1.5 leading-relaxed">We dispatched a 6-digit security verification code to your email inbox. Please check your inbox (and spam folder) and enter the code below.</p>
                </div>

                <!-- STEP 1: REQUEST OTP FORM -->
                <div id="fcForgotStageRequest" class="space-y-3">
                    <p class="text-xs text-slate-500 leading-relaxed">Enter your registered email address. We'll generate an interactive 6-digit OTP code to verify and reset your credentials.</p>
                    <form id="fcForgotPasswordForm" class="space-y-3">
                        <div>
                            <label class="block text-xs font-bold text-slate-700 mb-1">Registered Account Email</label>
                            <input type="email" id="fcForgotEmailInput" required placeholder="you@company.com" class="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange transition outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold text-slate-700 mb-1">WhatsApp Phone Number <span class="text-slate-400 font-normal">(Optional for instant alert)</span></label>
                            <input type="tel" id="fcForgotPhoneInput" placeholder="+91 99200 12345" class="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange transition outline-none">
                        </div>
                        <button type="submit" id="fcForgotSubmitBtn" class="w-full py-3 rounded-xl bg-bikOrange hover:bg-bikOrangeDark text-white font-bold text-xs uppercase tracking-wider transition shadow-md flex items-center justify-center gap-2 cursor-pointer mt-2">
                            <i class="fa-solid fa-paper-plane text-xs"></i>
                            <span>Send Verification OTP</span>
                        </button>
                    </form>
                    <div class="pt-2 text-center">
                        <button type="button" id="fcForgotBackToSignInBtn" class="text-xs text-slate-500 hover:text-slate-800 transition font-semibold">
                            <i class="fa-solid fa-arrow-left text-[10px] mr-1"></i> Back to Sign In
                        </button>
                    </div>
                </div>

                <!-- STEP 2: VERIFY OTP & SET NEW PASSWORD -->
                <div id="fcForgotStageReset" class="hidden space-y-3">
                    <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                        <div class="truncate">
                            <span class="text-slate-500 text-[11px]">Target Account:</span>
                            <span id="fcForgotTargetEmailTxt" class="font-bold text-slate-800 block truncate">you@company.com</span>
                        </div>
                        <button type="button" id="fcForgotBackToStep1Btn" class="text-[11px] text-bikOrange font-bold hover:underline shrink-0 ml-2">Change</button>
                    </div>

                    <form id="fcResetPasswordForm" class="space-y-3">
                        <div>
                            <div class="flex items-center justify-between mb-1">
                                <label class="block text-xs font-bold text-slate-700">Enter 6-Digit OTP Code</label>
                                <button type="button" id="fcForgotResendOtpBtn" class="text-[11px] text-bikOrange font-bold hover:underline cursor-pointer">Resend OTP</button>
                            </div>
                            <input type="text" id="fcForgotOtpInput" required maxlength="6" pattern="[0-9]{4,6}" placeholder="● ● ● ● ● ●" class="w-full px-4 py-2.5 text-center font-mono text-base font-black tracking-widest rounded-xl border border-slate-200 focus:ring-2 focus:ring-bikOrange focus:border-bikOrange transition outline-none">
                        </div>

                        <div>
                            <label class="block text-xs font-bold text-slate-700 mb-1">New Password</label>
                            <div class="relative">
                                <input type="password" id="fcForgotNewPassword" required minlength="8" placeholder="Create strong new password" class="w-full pl-4 pr-10 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange transition outline-none">
                                <button type="button" id="fcToggleForgotNewPassBtn" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition p-1" aria-label="Toggle password visibility">
                                    <i id="fcToggleForgotNewPassIcon" class="fa-regular fa-eye text-xs"></i>
                                </button>
                            </div>
                            <!-- Strength Indicator -->
                            <div class="flex gap-1.5 mt-1.5">
                                <div id="fcForgotStrengthBar1" class="h-1 flex-1 rounded-full bg-slate-200 transition-colors"></div>
                                <div id="fcForgotStrengthBar2" class="h-1 flex-1 rounded-full bg-slate-200 transition-colors"></div>
                                <div id="fcForgotStrengthBar3" class="h-1 flex-1 rounded-full bg-slate-200 transition-colors"></div>
                            </div>
                            <div id="fcForgotStrengthFeedback" class="text-[10px] text-slate-400 mt-0.5">Min 8 characters with numbers & uppercase/symbol</div>
                        </div>

                        <div>
                            <label class="block text-xs font-bold text-slate-700 mb-1">Confirm New Password</label>
                            <div class="relative">
                                <input type="password" id="fcForgotConfirmPassword" required minlength="8" placeholder="Confirm your new password" class="w-full pl-4 pr-10 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange transition outline-none">
                                <button type="button" id="fcToggleForgotConfirmPassBtn" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition p-1" aria-label="Toggle confirm password visibility">
                                    <i id="fcToggleForgotConfirmPassIcon" class="fa-regular fa-eye text-xs"></i>
                                </button>
                            </div>
                            <div id="fcForgotMatchIndicator" class="text-[10px] text-slate-400 mt-0.5">Passwords must match</div>
                        </div>

                        <button type="submit" id="fcResetPasswordSubmitBtn" class="w-full py-3.5 rounded-xl bg-bikOrange hover:bg-bikOrangeDark text-white font-bold text-xs uppercase tracking-wider transition shadow-md flex items-center justify-center gap-2 cursor-pointer mt-2">
                            <i class="fa-solid fa-lock text-xs"></i>
                            <span>Verify OTP & Set New Password</span>
                        </button>
                    </form>
                </div>

                <!-- STEP 3: SUCCESS STATE -->
                <div id="fcForgotStageSuccess" class="hidden text-center py-4 space-y-3">
                    <div class="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center text-2xl mx-auto shadow-inner">
                        <i class="fa-solid fa-check"></i>
                    </div>
                    <h3 class="text-lg font-black text-bikDark font-display">Password Updated!</h3>
                    <p class="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">Your account password has been updated securely. You are now logged in.</p>
                    <button type="button" id="fcForgotDoneBtn" class="w-full py-3 rounded-xl bg-bikOrange hover:bg-bikOrangeDark text-white font-bold text-xs uppercase tracking-wider transition shadow-md">
                        Continue to Dashboard
                    </button>
                </div>
            </div>
        </div>

        <!-- ======================================================== -->
        <!-- CLEAN GOOGLE EMAIL SIGN-IN MODAL (NO MOCK ACCOUNTS)       -->
        <!-- ======================================================== -->
        <div id="fcGoogleEmailModal" role="dialog" aria-modal="true" aria-label="Continue with Google" class="fixed inset-0 z-[225] hidden flex items-center justify-center bg-black/65 backdrop-blur-md opacity-0 pointer-events-none transition-all duration-300 p-4">
            <div id="fcGoogleEmailCard" class="relative max-w-sm w-full bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 text-center transform scale-95 transition-all duration-300">
                <button type="button" id="fcCloseGoogleEmailModalBtn" class="absolute top-4 right-4 text-slate-400 hover:text-slate-700 w-8 h-8 rounded-full flex items-center justify-center hover:bg-slate-100 transition">
                    <i class="fa-solid fa-xmark text-sm"></i>
                </button>
                <div class="flex items-center justify-center gap-2 mb-2">
                    <svg class="w-6 h-6" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.05h3.9c2.28-2.1 3.64-5.2 3.64-9.15z"/>
                        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.9-3.05c-1.08.72-2.45 1.16-4.03 1.16-3.1 0-5.73-2.1-6.67-4.94H1.32v3.15C3.33 21.36 7.39 24 12 24z"/>
                        <path fill="#FBBC05" d="M5.33 14.26c-.24-.72-.38-1.49-.38-2.26s.14-1.54.38-2.26V6.59H1.32C.48 8.26 0 10.08 0 12s.48 3.74 1.32 5.41l4.01-3.15z"/>
                        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.39 0 3.33 2.64 1.32 6.59l4.01 3.15c.94-2.84 3.57-4.99 6.67-4.99z"/>
                    </svg>
                    <span class="font-bold text-slate-800 text-sm">Google Authentication</span>
                </div>
                <h3 class="text-base font-black text-bikDark font-display">Continue with Google</h3>
                <p class="text-xs text-slate-500 mt-1 leading-relaxed">Enter your Google email and WhatsApp mobile number to access your account.</p>
                
                <div id="fcGoogleEmailFeedback" class="hidden mt-3"></div>
                <form id="fcGoogleEmailForm" class="mt-4 space-y-3 text-left">
                    <div>
                        <label class="block text-xs font-bold text-slate-700 mb-1">Your Google Email <span class="text-red-500">*</span></label>
                        <input type="email" id="fcGoogleEmailInput" required placeholder="you@gmail.com" class="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange transition outline-none">
                    </div>
                    <div>
                        <div class="flex items-center justify-between mb-1">
                            <label class="block text-xs font-bold text-slate-700">WhatsApp Mobile Number <span class="text-red-500">*</span></label>
                            <span class="text-[10px] text-emerald-600 font-bold bg-emerald-50 px-1.5 py-0.5 rounded">Mandatory</span>
                        </div>
                        <input type="tel" id="fcGooglePhoneInput" required placeholder="+91 98200 12345" inputmode="tel" autocomplete="tel" class="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange transition outline-none font-mono">
                        <div id="fcGooglePhoneHint" class="text-[10px] text-slate-400 mt-1 pl-1">Strict E.164 phone binding (+91). Required for WhatsApp store &amp; courier dispatch.</div>
                    </div>
                    <button type="submit" id="fcGoogleEmailSubmitBtn" class="w-full py-3 rounded-xl bg-bikOrange hover:bg-bikOrangeDark text-white font-bold text-xs uppercase tracking-wider transition shadow-md flex items-center justify-center gap-2 cursor-pointer">
                        <i class="fa-solid fa-arrow-right text-xs"></i>
                        <span>Continue to Dashboard</span>
                    </button>
                </form>
            </div>
        </div>

        <!-- ======================================================== -->
        <!-- MANDATORY PHONE BINDING MODAL (FOR GOOGLE OAUTH LOGINS)   -->
        <!-- ======================================================== -->
        <div id="fcMandatoryPhoneModal" role="dialog" aria-modal="true" aria-label="Link WhatsApp Phone Number" class="fixed inset-0 z-[230] hidden flex items-center justify-center bg-black/75 backdrop-blur-md opacity-0 pointer-events-none transition-all duration-300 p-4">
            <div id="fcMandatoryPhoneCard" class="relative max-w-sm w-full bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 text-center transform scale-95 transition-all duration-300">
                <div class="flex items-center justify-center gap-2 mb-2">
                    <span class="w-8 h-8 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white inline-flex items-center justify-center shadow-sm" aria-hidden="true">
                        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L3 14h7l-1 8 10-12h-7l1-8z"/></svg>
                    </span>
                    <svg class="w-5 h-5" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.05h3.9c2.28-2.1 3.64-5.2 3.64-9.15z"/>
                        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.9-3.05c-1.08.72-2.45 1.16-4.03 1.16-3.1 0-5.73-2.1-6.67-4.94H1.32v3.15C3.33 21.36 7.39 24 12 24z"/>
                        <path fill="#FBBC05" d="M5.33 14.26c-.24-.72-.38-1.49-.38-2.26s.14-1.54.38-2.26V6.59H1.32C.48 8.26 0 10.08 0 12s.48 3.74 1.32 5.41l4.01-3.15z"/>
                        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.39 0 3.33 2.64 1.32 6.59l4.01 3.15c.94-2.84 3.57-4.99 6.67-4.99z"/>
                    </svg>
                </div>
                <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold uppercase tracking-wider mb-2">
                    <i class="fa-solid fa-lock text-[9px]"></i> Phone Verification Required
                </div>
                <h3 class="text-base font-black text-bikDark font-display">One Last Step: Link Your Phone</h3>
                <p class="text-xs text-slate-500 mt-1 leading-relaxed">
                    Signed in with Google as <strong id="fcMandatoryUserEmail" class="text-slate-800">your email</strong>. Even with Google sign-in, Flying Cheetah strictly binds your WhatsApp mobile number to power your autonomous store &amp; Borzo delivery fleet.
                </p>

                <div id="fcMandatoryPhoneFeedback" class="hidden my-3 p-2.5 rounded-xl text-xs font-bold text-left"></div>

                <form id="fcMandatoryPhoneForm" class="mt-4 space-y-3 text-left">
                    <div>
                        <div class="flex items-center justify-between mb-1">
                            <label class="block text-xs font-bold text-slate-700">WhatsApp Mobile Number <span class="text-red-500">*</span></label>
                            <span class="text-[10px] text-emerald-600 font-bold bg-emerald-50 px-1.5 py-0.5 rounded">Mandatory</span>
                        </div>
                        <input type="tel" id="fcMandatoryPhoneInput" required placeholder="+91 98200 12345" inputmode="tel" autocomplete="tel" class="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-bikOrange focus:border-bikOrange transition outline-none font-mono">
                        <div id="fcMandatoryPhoneHint" class="text-[10px] text-slate-400 mt-1 pl-1">Strict E.164 (+91) binding. 1 account per phone number.</div>
                    </div>
                    <button type="submit" id="fcMandatoryPhoneSubmitBtn" class="w-full py-3 rounded-xl bg-bikOrange hover:bg-bikOrangeDark text-white font-bold text-xs uppercase tracking-wider transition shadow-md flex items-center justify-center gap-2 cursor-pointer">
                        <i class="fa-solid fa-shield-check text-xs"></i>
                        <span>Save Phone &amp; Unlock Account</span>
                    </button>
                    <div class="text-center pt-2">
                        <button type="button" id="fcMandatorySignOutBtn" class="text-[11px] text-slate-400 hover:text-red-600 transition underline cursor-pointer">
                            Sign out or switch Google account
                        </button>
                    </div>
                </form>
            </div>
        </div>`;

        document.body.insertAdjacentHTML('beforeend', modalHtml);

        // Bind Modal Event Listeners
        const modal = document.getElementById('fcAuthModal');
        const closeBtn = document.getElementById('fcAuthCloseBtn');
        const tabTrial = document.getElementById('fcTabBtnTrial');
        const tabSignIn = document.getElementById('fcTabBtnSignIn');
        const tabProfile = document.getElementById('fcTabBtnProfile');
        const tabSecurity = document.getElementById('fcTabBtnSecurity');
        const switchSignIn = document.getElementById('fcSwitchToSignInLink');
        const switchTrial = document.getElementById('fcSwitchToTrialLink');
        const switchProfileBtn = document.getElementById('fcSwitchToProfileFromSignInBtn');
        const modalProfileSwitchSignIn = document.getElementById('fcModalProfileSwitchSignInBtn');
        const modalSignOutBtn = document.getElementById('fcSignOutFromModalBtn');
        const modalProfileForm = document.getElementById('fcModalProfileForm');

        if (tabSecurity) tabSecurity.addEventListener('click', () => switchTab('security'));

        // Live validation hints on trial form
        const trialPhoneInput = document.getElementById('fcTrialPhone');
        const trialPhoneHint = document.getElementById('fcTrialPhoneHint');
        if (trialPhoneInput && trialPhoneHint) {
            trialPhoneInput.addEventListener('input', () => {
                const val = trialPhoneInput.value;
                const clean = sanitizePhone(val);
                const isValid = validatePhone(clean);
                if (!val.trim()) {
                    trialPhoneHint.textContent = 'Strict E.164 phone binding (+91). 1 account per phone.';
                    trialPhoneHint.className = 'text-[10px] text-slate-400 mt-1 pl-1';
                } else if (isValid) {
                    trialPhoneHint.innerHTML = `<span class="text-emerald-600 font-bold"><i class="fa-solid fa-check"></i> Formatted: ${formatPhoneDisplay(clean)} (E.164 Identity Standard)</span>`;
                    trialPhoneHint.className = 'text-[10px] mt-1 pl-1';
                } else {
                    trialPhoneHint.innerHTML = `<span class="text-amber-600 font-medium"><i class="fa-solid fa-circle-info"></i> Enter 10-digit mobile number with country code (e.g. +91 98200 12345)</span>`;
                    trialPhoneHint.className = 'text-[10px] mt-1 pl-1';
                }
            });
        }

        const trialEmailInput = document.getElementById('fcTrialEmail');
        const trialEmailHint = document.getElementById('fcTrialEmailHint');
        if (trialEmailInput && trialEmailHint) {
            trialEmailInput.addEventListener('input', () => {
                const val = trialEmailInput.value.trim();
                const isValid = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(val);
                if (!val) {
                    trialEmailHint.textContent = 'One account identity tied to your official work email.';
                    trialEmailHint.className = 'text-[10px] text-slate-400 mt-1 pl-1';
                } else if (isValid) {
                    trialEmailHint.innerHTML = `<span class="text-emerald-600 font-bold"><i class="fa-solid fa-check"></i> Valid email format (${val})</span>`;
                    trialEmailHint.className = 'text-[10px] mt-1 pl-1';
                } else {
                    trialEmailHint.innerHTML = `<span class="text-slate-400">e.g. founder@yourcompany.com</span>`;
                    trialEmailHint.className = 'text-[10px] text-slate-400 mt-1 pl-1';
                }
            });
        }

        // Security Tab: Password show/hide eye toggles
        const toggleSecCurrentPassBtn = document.getElementById('fcToggleSecCurrentPassBtn');
        const toggleSecNewPassBtn = document.getElementById('fcToggleSecNewPassBtn');
        const toggleSecConfirmPassBtn = document.getElementById('fcToggleSecConfirmPassBtn');

        if (toggleSecCurrentPassBtn) {
            toggleSecCurrentPassBtn.addEventListener('click', () => togglePasswordVisibility('fcSecCurrentPass', 'fcToggleSecCurrentPassIcon'));
        }
        if (toggleSecNewPassBtn) {
            toggleSecNewPassBtn.addEventListener('click', () => togglePasswordVisibility('fcSecNewPass', 'fcToggleSecNewPassIcon'));
        }
        if (toggleSecConfirmPassBtn) {
            toggleSecConfirmPassBtn.addEventListener('click', () => togglePasswordVisibility('fcSecConfirmPass', 'fcToggleSecConfirmPassIcon'));
        }

        // Security Tab: Password strength & match feedback
        const secNewPassInput = document.getElementById('fcSecNewPass');
        const secConfirmPassInput = document.getElementById('fcSecConfirmPass');
        const secStrengthLabel = document.getElementById('fcSecNewPassStrengthLabel');
        const secBar1 = document.getElementById('fcSecStrengthBar1');
        const secBar2 = document.getElementById('fcSecStrengthBar2');
        const secBar3 = document.getElementById('fcSecStrengthBar3');
        const secMatchStatus = document.getElementById('fcSecMatchStatus');

        function updateSecPasswordUI() {
            const pwd = secNewPassInput ? secNewPassInput.value : '';
            const confirmVal = secConfirmPassInput ? secConfirmPassInput.value : '';
            const evalResult = evaluatePassword(pwd);

            if (!pwd) {
                if (secStrengthLabel) {
                    secStrengthLabel.textContent = 'Min 8 characters';
                    secStrengthLabel.className = 'text-[10px] font-bold text-slate-400';
                }
                if (secBar1) secBar1.className = 'h-1 rounded-full bg-slate-200 transition-colors';
                if (secBar2) secBar2.className = 'h-1 rounded-full bg-slate-200 transition-colors';
                if (secBar3) secBar3.className = 'h-1 rounded-full bg-slate-200 transition-colors';
            } else if (evalResult.score <= 1) {
                if (secStrengthLabel) {
                    secStrengthLabel.textContent = 'Weak';
                    secStrengthLabel.className = 'text-[10px] font-bold text-red-500';
                }
                if (secBar1) secBar1.className = 'h-1 rounded-full bg-red-500 transition-colors';
                if (secBar2) secBar2.className = 'h-1 rounded-full bg-slate-200 transition-colors';
                if (secBar3) secBar3.className = 'h-1 rounded-full bg-slate-200 transition-colors';
            } else if (evalResult.score === 2) {
                if (secStrengthLabel) {
                    secStrengthLabel.textContent = 'Fair';
                    secStrengthLabel.className = 'text-[10px] font-bold text-amber-500';
                }
                if (secBar1) secBar1.className = 'h-1 rounded-full bg-amber-500 transition-colors';
                if (secBar2) secBar2.className = 'h-1 rounded-full bg-amber-500 transition-colors';
                if (secBar3) secBar3.className = 'h-1 rounded-full bg-slate-200 transition-colors';
            } else {
                if (secStrengthLabel) {
                    secStrengthLabel.textContent = 'Strong ✓';
                    secStrengthLabel.className = 'text-[10px] font-bold text-emerald-600';
                }
                if (secBar1) secBar1.className = 'h-1 rounded-full bg-emerald-500 transition-colors';
                if (secBar2) secBar2.className = 'h-1 rounded-full bg-emerald-500 transition-colors';
                if (secBar3) secBar3.className = 'h-1 rounded-full bg-emerald-500 transition-colors';
            }

            if (secMatchStatus) {
                if (!confirmVal) {
                    secMatchStatus.textContent = '';
                } else if (confirmVal === pwd) {
                    secMatchStatus.textContent = 'Passwords match ✓';
                    secMatchStatus.className = 'text-[10px] font-bold text-emerald-600';
                } else {
                    secMatchStatus.textContent = 'Passwords do not match';
                    secMatchStatus.className = 'text-[10px] font-bold text-red-500';
                }
            }
        }

        if (secNewPassInput) secNewPassInput.addEventListener('input', updateSecPasswordUI);
        if (secConfirmPassInput) secConfirmPassInput.addEventListener('input', updateSecPasswordUI);

        // Security Tab: Send Email OTP Button
        const secSendOtpBtn = document.getElementById('fcSecSendOtpBtn');
        if (secSendOtpBtn) {
            secSendOtpBtn.addEventListener('click', async () => {
                const otpFeedback = document.getElementById('fcSecOtpFeedback');
                const origHtml = secSendOtpBtn.innerHTML;
                secSendOtpBtn.disabled = true;
                secSendOtpBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin text-[10px]"></i> <span>Sending...</span>`;

                try {
                    const userEmail = (currentUser?.email || currentProfile?.email || document.getElementById('fcSecEmailTxt')?.textContent || '').trim().toLowerCase();
                    if (!userEmail || !userEmail.includes('@')) {
                        throw new Error('Could not determine your registered email address.');
                    }

                    let backendSent = false;
                    let emailDispatched = true;

                    try {
                        const apiBase = getApiBase();
                        const token = localStorage.getItem('fc_backend_token');
                        const resp = await fetch(`${apiBase}/api/v1/auth/request-change-password-otp`, {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                ...(token ? { 'Authorization': `Bearer ${token}` } : {})
                            },
                            body: JSON.stringify({ email: userEmail })
                        });
                        if (resp.ok) {
                            const resData = await resp.json().catch(() => ({}));
                            backendSent = true;
                            if (resData.dispatched === false) {
                                emailDispatched = false;
                            }
                        } else {
                            const errData = await resp.json().catch(() => ({}));
                            const parsed = parseApiError(resp, errData, 'Failed to request password change OTP.');
                            throw new Error(parsed.message);
                        }
                    } catch (err) {
                        secSendOtpBtn.disabled = false;
                        secSendOtpBtn.innerHTML = origHtml;
                        const errMsg = err.message || 'Failed to send OTP to email.';
                        showInlineFeedback('fcSecPassFeedback', errMsg, 'error');
                        showAuthToast(errMsg, 'error');
                        return;
                    }

                    if (emailDispatched) {
                        if (otpFeedback) {
                            otpFeedback.textContent = `Security code sent to ${userEmail}! Valid for 10 minutes.`;
                            otpFeedback.classList.remove('hidden');
                        }
                        showAuthToast(`📩 Verification OTP sent to ${userEmail}!`, 'success');
                    } else {
                        if (otpFeedback) {
                            otpFeedback.textContent = `Security code generated, but email service is unconfigured.`;
                            otpFeedback.classList.remove('hidden');
                        }
                        showAuthToast(`⚠️ OTP generated, but email delivery is unconfigured.`, 'notice');
                    }
                    let countdown = 60;
                    const timer = setInterval(() => {
                        countdown--;
                        if (countdown <= 0) {
                            clearInterval(timer);
                            secSendOtpBtn.disabled = false;
                            secSendOtpBtn.innerHTML = origHtml;
                        } else {
                            secSendOtpBtn.innerHTML = `<span>Resend (${countdown}s)</span>`;
                        }
                    }, 1000);
                } catch (err) {
                    secSendOtpBtn.disabled = false;
                    secSendOtpBtn.innerHTML = origHtml;
                    const errMsg = err.message || 'Failed to send OTP to email.';
                    showInlineFeedback('fcSecPassFeedback', errMsg, 'error');
                    showAuthToast(errMsg, 'error');
                }
            });
        }

        // Security Tab: Change Password Form Submission
        const secChangePassForm = document.getElementById('fcSecChangePasswordForm');
        if (secChangePassForm) {
            secChangePassForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const currPass = (document.getElementById('fcSecCurrentPass')?.value || '');
                const otpVal = (document.getElementById('fcSecOtpInput')?.value || '').trim();
                const newPass = (document.getElementById('fcSecNewPass')?.value || '');
                const confirmPass = (document.getElementById('fcSecConfirmPass')?.value || '');
                const feedback = document.getElementById('fcSecPassFeedback');
                const submitBtn = document.getElementById('fcSecUpdatePassBtn');

                const evalRes = evaluatePassword(newPass);
                if (!evalRes.isValid) {
                    if (feedback) {
                        feedback.className = 'p-2.5 rounded-xl text-xs font-bold text-center bg-red-50 text-red-800 border border-red-200 block';
                        feedback.textContent = 'New password must be at least 8 characters and include numbers and uppercase/special characters.';
                    }
                    return;
                }
                if (newPass !== confirmPass) {
                    if (feedback) {
                        feedback.className = 'p-2.5 rounded-xl text-xs font-bold text-center bg-red-50 text-red-800 border border-red-200 block';
                        feedback.textContent = 'New passwords do not match. Please verify confirmation.';
                    }
                    return;
                }

                submitBtn.disabled = true;
                const origHtml = submitBtn.innerHTML;
                submitBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin text-xs"></i> <span>Updating Password...</span>`;

                try {
                    let updatedViaBackend = false;
                    const userEmail = (currentUser?.email || currentProfile?.email || document.getElementById('fcSecEmailTxt')?.textContent || '').trim().toLowerCase();
                    try {
                        const apiBase = getApiBase();
                        const token = localStorage.getItem('fc_backend_token');
                        const resp = await fetch(`${apiBase}/api/v1/auth/change-password`, {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                ...(token ? { 'Authorization': `Bearer ${token}` } : {})
                            },
                            body: JSON.stringify({
                                email: userEmail,
                                current_password: currPass || undefined,
                                otp: otpVal || undefined,
                                new_password: newPass
                            })
                        });
                        const data = await resp.json().catch(() => ({}));
                        if (resp.ok) {
                            updatedViaBackend = true;
                        } else {
                            throw new Error(data.error || data.detail || 'Failed to update password.');
                        }
                    } catch (netErr) {
                        if (netErr.message && !netErr.message.includes('fetch') && !netErr.message.includes('Failed to fetch') && !netErr.message.includes('NetworkError')) {
                            throw netErr;
                        }
                    }

                    // Security Hardening: Password updates go strictly through server-side
                    // /api/v1/auth/change-password or authenticated Supabase session updateUser()
                    if (!updatedViaBackend) {
                        if (typeof client.auth.updateUser === 'function') {
                            const { error: updErr } = await client.auth.updateUser({ password: newPass });
                            if (updErr) throw updErr;
                        } else {
                            throw new Error('Unable to reach authentication server to update password.');
                        }
                    }

                    localStorage.removeItem('fc_active_change_pass_otp');

                    // Also sync active Supabase session if backend updated password
                    if (updatedViaBackend) {
                        try {
                            if (typeof client.auth.updateUser === 'function') {
                                await client.auth.updateUser({ password: newPass });
                            }
                        } catch (_) {}
                    }

                    if (feedback) {
                        feedback.className = 'p-2.5 rounded-xl text-xs font-bold text-center bg-emerald-50 text-emerald-800 border border-emerald-200 block';
                        feedback.innerHTML = `<i class="fa-solid fa-circle-check text-emerald-600 mr-1.5"></i> Password successfully updated!`;
                        setTimeout(() => { feedback.className = 'hidden'; }, 4000);
                    }
                    secChangePassForm.reset();
                    updateSecPasswordUI();
                    showAuthToast('🔒 Account password updated successfully!', 'success');
                } catch (err) {
                    if (feedback) {
                        feedback.className = 'p-2.5 rounded-xl text-xs font-bold text-center bg-red-50 text-red-800 border border-red-200 block';
                        feedback.innerHTML = `<i class="fa-solid fa-triangle-exclamation text-red-600 mr-1.5"></i> ${err.message || 'Failed to update password.'}`;
                    }
                } finally {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = origHtml;
                }
            });
        }

        // Security Tab: Edit Phone Panel
        const toggleEditPhoneBtn = document.getElementById('fcSecToggleEditPhoneBtn');
        const cancelPhoneBtn = document.getElementById('fcSecCancelPhoneBtn');
        const phoneEditPanel = document.getElementById('fcSecPhoneEditPanel');
        const newPhoneInput = document.getElementById('fcSecNewPhoneInput');
        const phoneFeedback = document.getElementById('fcSecPhoneEditFeedback');
        const savePhoneBtn = document.getElementById('fcSecSavePhoneBtn');

        if (toggleEditPhoneBtn && phoneEditPanel) {
            toggleEditPhoneBtn.addEventListener('click', () => {
                phoneEditPanel.classList.toggle('hidden');
                if (!phoneEditPanel.classList.contains('hidden') && newPhoneInput) {
                    newPhoneInput.value = currentProfile?.phone || currentProfile?.whatsapp_support || '';
                    newPhoneInput.focus();
                }
            });
        }
        if (cancelPhoneBtn && phoneEditPanel) {
            cancelPhoneBtn.addEventListener('click', () => {
                phoneEditPanel.classList.add('hidden');
            });
        }
        if (savePhoneBtn) {
            savePhoneBtn.addEventListener('click', async () => {
                const raw = (newPhoneInput?.value || '').trim();
                const clean = sanitizePhone(raw);
                if (!validatePhone(clean)) {
                    if (phoneFeedback) {
                        phoneFeedback.className = 'p-2 rounded-lg text-[11px] font-bold bg-red-50 text-red-700 block';
                        phoneFeedback.textContent = 'Please enter a valid phone number (e.g. +91 98200 12345).';
                    }
                    return;
                }
                savePhoneBtn.disabled = true;
                savePhoneBtn.textContent = 'Saving...';
                try {
                    await saveMerchantProfile({ phone: clean, whatsapp_support: clean });
                    if (phoneFeedback) {
                        phoneFeedback.className = 'p-2 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 block';
                        phoneFeedback.textContent = 'Phone number updated successfully!';
                        setTimeout(() => {
                            phoneEditPanel.classList.add('hidden');
                            phoneFeedback.className = 'hidden';
                        }, 2000);
                    }
                    populateSecurityView();
                } catch (err) {
                    if (phoneFeedback) {
                        phoneFeedback.className = 'p-2 rounded-lg text-[11px] font-bold bg-red-50 text-red-700 block';
                        phoneFeedback.textContent = err.message || 'Failed to update phone number.';
                    }
                } finally {
                    savePhoneBtn.disabled = false;
                    savePhoneBtn.textContent = 'Save';
                }
            });
        }

        // Security Tab: Sign Out
        const secSignOutBtn = document.getElementById('fcSecSignOutBtn');
        if (secSignOutBtn) {
            secSignOutBtn.addEventListener('click', signOut);
        }

        const googleTrialBtn = document.getElementById('fcGoogleTrialBtn');
        const googleSignInBtn = document.getElementById('fcGoogleSignInBtn');
        const trialForm = document.getElementById('fcTrialRegisterForm');
        const signInForm = document.getElementById('fcSignInForm');
        const magicLinkBtn = document.getElementById('fcMagicLinkBtn');

        // Forgot Password Elements
        const forgotPassBtn = document.getElementById('fcForgotPasswordBtn');
        const forgotModal = document.getElementById('fcForgotPasswordModal');
        const forgotCard = document.getElementById('fcForgotCard');
        const closeForgotBtn = document.getElementById('fcCloseForgotModalBtn');
        const forgotForm = document.getElementById('fcForgotPasswordForm');

        // Google Email Modal Elements
        const googleEmailModal = document.getElementById('fcGoogleEmailModal');
        const googleEmailCard = document.getElementById('fcGoogleEmailCard');
        const closeGoogleEmailBtn = document.getElementById('fcCloseGoogleEmailModalBtn');
        const googleEmailForm = document.getElementById('fcGoogleEmailForm');
        const googlePhoneInput = document.getElementById('fcGooglePhoneInput');
        const googlePhoneHint = document.getElementById('fcGooglePhoneHint');

        // Mandatory Phone Modal Elements
        const mandatoryPhoneModal = document.getElementById('fcMandatoryPhoneModal');
        const mandatoryPhoneCard = document.getElementById('fcMandatoryPhoneCard');
        const mandatoryPhoneForm = document.getElementById('fcMandatoryPhoneForm');
        const mandatoryPhoneInput = document.getElementById('fcMandatoryPhoneInput');
        const mandatoryPhoneHint = document.getElementById('fcMandatoryPhoneHint');
        const mandatoryPhoneFeedback = document.getElementById('fcMandatoryPhoneFeedback');
        const mandatorySignOutBtn = document.getElementById('fcMandatorySignOutBtn');

        function bindPhoneValidationHelper(inputEl, hintEl) {
            if (!inputEl) return;
            inputEl.addEventListener('input', () => {
                const val = inputEl.value;
                const clean = sanitizePhone(val);
                const isValid = validatePhone(clean);
                if (!hintEl) return;
                if (!val.trim()) {
                    hintEl.textContent = 'Strict E.164 phone binding (+91). Required for WhatsApp store & courier dispatch.';
                    hintEl.className = 'text-[10px] text-slate-400 mt-1 pl-1';
                } else if (isValid) {
                    hintEl.innerHTML = `<span class="text-emerald-600 font-bold"><i class="fa-solid fa-check"></i> Formatted: ${formatPhoneDisplay(clean)} (E.164 Standard)</span>`;
                    hintEl.className = 'text-[10px] mt-1 pl-1';
                } else {
                    hintEl.innerHTML = `<span class="text-amber-600 font-medium"><i class="fa-solid fa-circle-info"></i> Enter 10-digit mobile number with country code (e.g. +91 98200 12345)</span>`;
                    hintEl.className = 'text-[10px] mt-1 pl-1';
                }
            });
        }
        bindPhoneValidationHelper(googlePhoneInput, googlePhoneHint);
        bindPhoneValidationHelper(mandatoryPhoneInput, mandatoryPhoneHint);

        // Password Show/Hide Toggle Elements
        const toggleTrialPassBtn = document.getElementById('fcToggleTrialPassBtn');
        const toggleTrialConfirmPassBtn = document.getElementById('fcToggleTrialConfirmPassBtn');
        const toggleSignInPassBtn = document.getElementById('fcToggleSignInPassBtn');

        if (toggleTrialPassBtn) {
            toggleTrialPassBtn.addEventListener('click', () => togglePasswordVisibility('fcTrialPassword', 'fcToggleTrialPassIcon'));
        }
        if (toggleTrialConfirmPassBtn) {
            toggleTrialConfirmPassBtn.addEventListener('click', () => togglePasswordVisibility('fcTrialConfirmPassword', 'fcToggleTrialConfirmPassIcon'));
        }
        if (toggleSignInPassBtn) {
            toggleSignInPassBtn.addEventListener('click', () => togglePasswordVisibility('fcSignInPassword', 'fcToggleSignInPassIcon'));
        }

        // Live Password Strength Meter & Confirm Match Listeners
        const trialPassInput = document.getElementById('fcTrialPassword');
        const trialConfirmInput = document.getElementById('fcTrialConfirmPassword');
        const strengthLabel = document.getElementById('fcPassStrengthLabel');
        const bar1 = document.getElementById('fcStrengthBar1');
        const bar2 = document.getElementById('fcStrengthBar2');
        const bar3 = document.getElementById('fcStrengthBar3');
        const ruleLength = document.getElementById('fcRuleLength');
        const ruleNumber = document.getElementById('fcRuleNumber');
        const ruleSpecial = document.getElementById('fcRuleSpecial');
        const matchStatus = document.getElementById('fcPassMatchStatus');

        function updatePasswordUI() {
            const pwd = trialPassInput ? trialPassInput.value : '';
            const confirmVal = trialConfirmInput ? trialConfirmInput.value : '';
            const evalResult = evaluatePassword(pwd);

            // Update Checklist
            if (ruleLength) {
                ruleLength.className = evalResult.hasLength 
                    ? 'flex items-center gap-1 text-emerald-600 font-bold transition-colors' 
                    : 'flex items-center gap-1 text-slate-400 transition-colors';
                ruleLength.querySelector('i').className = evalResult.hasLength ? 'fa-solid fa-check text-[10px]' : 'fa-solid fa-circle text-[5px]';
            }
            if (ruleNumber) {
                ruleNumber.className = evalResult.hasNumber 
                    ? 'flex items-center gap-1 text-emerald-600 font-bold transition-colors' 
                    : 'flex items-center gap-1 text-slate-400 transition-colors';
                ruleNumber.querySelector('i').className = evalResult.hasNumber ? 'fa-solid fa-check text-[10px]' : 'fa-solid fa-circle text-[5px]';
            }
            if (ruleSpecial) {
                ruleSpecial.className = evalResult.hasUpperOrSpecial 
                    ? 'flex items-center gap-1 text-emerald-600 font-bold transition-colors' 
                    : 'flex items-center gap-1 text-slate-400 transition-colors';
                ruleSpecial.querySelector('i').className = evalResult.hasUpperOrSpecial ? 'fa-solid fa-check text-[10px]' : 'fa-solid fa-circle text-[5px]';
            }

            // Update Strength Bars & Label
            if (!pwd) {
                if (strengthLabel) {
                    strengthLabel.textContent = 'Min 8 characters';
                    strengthLabel.className = 'text-[10px] font-bold text-slate-400';
                }
                if (bar1) bar1.className = 'h-1 rounded-full bg-slate-200 transition-colors duration-300';
                if (bar2) bar2.className = 'h-1 rounded-full bg-slate-200 transition-colors duration-300';
                if (bar3) bar3.className = 'h-1 rounded-full bg-slate-200 transition-colors duration-300';
            } else if (evalResult.score <= 1) {
                if (strengthLabel) {
                    strengthLabel.textContent = 'Weak';
                    strengthLabel.className = 'text-[10px] font-bold text-red-500';
                }
                if (bar1) bar1.className = 'h-1 rounded-full bg-red-500 transition-colors duration-300';
                if (bar2) bar2.className = 'h-1 rounded-full bg-slate-200 transition-colors duration-300';
                if (bar3) bar3.className = 'h-1 rounded-full bg-slate-200 transition-colors duration-300';
            } else if (evalResult.score === 2) {
                if (strengthLabel) {
                    strengthLabel.textContent = 'Fair';
                    strengthLabel.className = 'text-[10px] font-bold text-amber-500';
                }
                if (bar1) bar1.className = 'h-1 rounded-full bg-amber-500 transition-colors duration-300';
                if (bar2) bar2.className = 'h-1 rounded-full bg-amber-500 transition-colors duration-300';
                if (bar3) bar3.className = 'h-1 rounded-full bg-slate-200 transition-colors duration-300';
            } else {
                if (strengthLabel) {
                    strengthLabel.textContent = 'Strong ✓';
                    strengthLabel.className = 'text-[10px] font-bold text-emerald-600';
                }
                if (bar1) bar1.className = 'h-1 rounded-full bg-emerald-500 transition-colors duration-300';
                if (bar2) bar2.className = 'h-1 rounded-full bg-emerald-500 transition-colors duration-300';
                if (bar3) bar3.className = 'h-1 rounded-full bg-emerald-500 transition-colors duration-300';
            }

            // Update Match Status
            if (matchStatus) {
                if (!confirmVal) {
                    matchStatus.textContent = '';
                } else if (confirmVal === pwd) {
                    matchStatus.textContent = 'Passwords match ✓';
                    matchStatus.className = 'text-[10px] font-bold text-emerald-600';
                } else {
                    matchStatus.textContent = 'Passwords do not match';
                    matchStatus.className = 'text-[10px] font-bold text-red-500';
                }
            }
        }

        if (trialPassInput) trialPassInput.addEventListener('input', updatePasswordUI);
        if (trialConfirmInput) trialConfirmInput.addEventListener('input', updatePasswordUI);

        // Modal Controls + WCAG 2.2 Escape Key Handling
        if (closeBtn) closeBtn.addEventListener('click', closeAuthModal);
        if (modal) {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) closeAuthModal();
            });
        }
        if (!window._fcAuthEscBound) {
            window._fcAuthEscBound = true;
            document.addEventListener('keydown', (e) => {
                if (e.key !== 'Escape') return;
                const fpModal = document.getElementById('fcForgotPasswordModal');
                if (fpModal && !fpModal.classList.contains('pointer-events-none')) {
                    closeForgotPasswordModal();
                    return;
                }
                const authM = document.getElementById('fcAuthModal');
                if (authM && !authM.classList.contains('pointer-events-none')) {
                    closeAuthModal();
                }
            });
        }

        if (tabTrial) tabTrial.addEventListener('click', () => switchTab('trial'));
        if (tabSignIn) tabSignIn.addEventListener('click', () => switchTab('signin'));
        if (tabProfile) tabProfile.addEventListener('click', () => switchTab('profile'));
        if (switchSignIn) switchSignIn.addEventListener('click', () => switchTab('signin'));
        if (switchTrial) switchTrial.addEventListener('click', () => switchTab('trial'));
        if (switchProfileBtn) switchProfileBtn.addEventListener('click', () => switchTab('profile'));
        if (modalProfileSwitchSignIn) {
            modalProfileSwitchSignIn.addEventListener('click', () => switchTab('signin'));
        }
        const toggleAltSignInBtn = document.getElementById('fcToggleAltSignInBtn');
        if (toggleAltSignInBtn) {
            toggleAltSignInBtn.addEventListener('click', () => {
                const loggedOutControls = document.getElementById('fcSignInLoggedOutControls');
                if (loggedOutControls) loggedOutControls.classList.toggle('hidden');
            });
        }

        if (modalSignOutBtn) {
            modalSignOutBtn.addEventListener('click', async () => {
                await signOut();
                syncSignInActiveCard();
                populateAuthModalProfileForm();
            });
        }

        syncModalTabVisibility();

        // Inline Merchant Profile Form Submit inside Auth Modal
        if (modalProfileForm) {
            modalProfileForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const saveBtn = document.getElementById('fcModalSaveProfileBtn');
                const feedback = document.getElementById('fcModalProfileFeedback');
                const origHtml = saveBtn ? saveBtn.innerHTML : '';

                if (saveBtn) {
                    saveBtn.disabled = true;
                    saveBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin text-xs"></i> <span>Saving Profile...</span>`;
                }

                try {
                    const profileData = {
                        full_name: (document.getElementById('fcModalProfileFullName')?.value || '').trim(),
                        business_name: (document.getElementById('fcModalProfileBusinessName')?.value || '').trim(),
                        category_niche: document.getElementById('fcModalProfileCategory')?.value || 'Apparel & Fashion',
                        gstin_udyam: (document.getElementById('fcModalProfileGstin')?.value || '').trim().toUpperCase(),
                        whatsapp_support: (document.getElementById('fcModalProfileWhatsApp')?.value || '').trim(),
                        store_url: (document.getElementById('fcModalProfileStoreUrl')?.value || '').trim(),
                        pickup_address: (document.getElementById('fcModalProfilePickupAddress')?.value || '').trim(),
                        merchant_upi_id: (document.getElementById('fcModalProfileUpiId')?.value || '').trim(),
                        delivery_radius_km: parseInt(document.getElementById('fcModalProfileRadius')?.value || '15', 10)
                    };

                    await saveMerchantProfile(profileData);

                    if (feedback) {
                        feedback.className = 'p-2.5 rounded-xl text-xs font-bold text-center bg-emerald-50 text-emerald-800 border border-emerald-200 block';
                        feedback.innerHTML = `<i class="fa-solid fa-circle-check text-emerald-600 mr-1.5"></i> Merchant profile successfully saved & synced!`;
                        setTimeout(() => {
                            feedback.className = 'hidden';
                        }, 4000);
                    }

                    populateAuthModalProfileForm();
                    syncSignInActiveCard();
                } catch (err) {
                    console.error('[Modal Profile Save Error]:', err);
                    const errMsg = err.message || 'Failed to save profile.';
                    if (feedback) {
                        feedback.className = 'p-2.5 rounded-xl text-xs font-bold text-center bg-red-50 text-red-800 border border-red-200 block';
                        feedback.innerHTML = `<i class="fa-solid fa-triangle-exclamation text-red-600 mr-1.5"></i> ${errMsg}`;
                    }
                    showAuthToast(errMsg, 'error');
                } finally {
                    if (saveBtn) {
                        saveBtn.disabled = false;
                        saveBtn.innerHTML = origHtml;
                    }
                }
            });
        }

        // Google Authentication Buttons
        if (googleTrialBtn) {
            googleTrialBtn.addEventListener('click', async () => {
                const orig = googleTrialBtn.innerHTML;
                googleTrialBtn.disabled = true;
                googleTrialBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin text-bikOrange text-base mr-2"></i> Connecting to Google...`;
                try {
                    await signInWithGoogle('trial');
                } finally {
                    googleTrialBtn.disabled = false;
                    googleTrialBtn.innerHTML = orig;
                }
            });
        }

        if (googleSignInBtn) {
            googleSignInBtn.addEventListener('click', async () => {
                const orig = googleSignInBtn.innerHTML;
                googleSignInBtn.disabled = true;
                googleSignInBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin text-bikOrange text-base mr-2"></i> Connecting to Google...`;
                try {
                    await signInWithGoogle('signin');
                } finally {
                    googleSignInBtn.disabled = false;
                    googleSignInBtn.innerHTML = orig;
                }
            });
        }

        // Magic Link Handler
        if (magicLinkBtn) {
            magicLinkBtn.addEventListener('click', async () => {
                const email = document.getElementById('fcSignInEmail').value.trim();
                showInlineFeedback('fcSignInFeedback', '');
                if (!email || !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
                    const msg = 'Please enter a valid work email above first.';
                    showInlineFeedback('fcSignInFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                    return;
                }
                magicLinkBtn.disabled = true;
                magicLinkBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Sending link...`;
                const { error } = await signInWithMagicLink(email);
                magicLinkBtn.disabled = false;
                magicLinkBtn.innerHTML = `Send Magic Link instead`;
                if (error) {
                    const msg = error.message || 'Failed to dispatch magic link.';
                    showInlineFeedback('fcSignInFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                } else {
                    showInlineFeedback('fcSignInFeedback', `Magic login link sent to ${email}. Check your inbox.`, 'success');
                    showAuthToast('✨ Magic login link sent to ' + email + '! Check your inbox.');
                }
            });
        }

        // Forgot Password Trigger & Modal Handlers
        if (forgotPassBtn) {
            forgotPassBtn.addEventListener('click', () => {
                const signInEmail = document.getElementById('fcSignInEmail');
                const forgotInput = document.getElementById('fcForgotEmailInput');
                if (signInEmail && forgotInput && signInEmail.value.trim()) {
                    forgotInput.value = signInEmail.value.trim();
                }
                openForgotPasswordModal();
            });
        }
        if (closeForgotBtn) closeForgotBtn.addEventListener('click', closeForgotPasswordModal);
        if (forgotModal) {
            forgotModal.addEventListener('click', (e) => {
                if (e.target === forgotModal) closeForgotPasswordModal();
            });
        }

        // ========================================================
        // FORGOT PASSWORD & OTP VERIFICATION HANDLERS
        // ========================================================
        const forgotOtpBanner = document.getElementById('fcForgotOtpBanner');
        const forgotOtpDisplayCode = document.getElementById('fcForgotOtpDisplayCode');
        const autoFillOtpBtn = document.getElementById('fcAutoFillOtpBtn');
        const forgotStageRequest = document.getElementById('fcForgotStageRequest');
        const forgotStageReset = document.getElementById('fcForgotStageReset');
        const forgotStageSuccess = document.getElementById('fcForgotStageSuccess');
        const resetPassForm = document.getElementById('fcResetPasswordForm');
        const resendOtpBtn = document.getElementById('fcForgotResendOtpBtn');
        const backToStep1Btn = document.getElementById('fcForgotBackToStep1Btn');
        const backToSignInBtn = document.getElementById('fcForgotBackToSignInBtn');
        const forgotDoneBtn = document.getElementById('fcForgotDoneBtn');

        const forgotNewPassInput = document.getElementById('fcForgotNewPassword');
        const forgotConfirmPassInput = document.getElementById('fcForgotConfirmPassword');
        const toggleForgotNewPassBtn = document.getElementById('fcToggleForgotNewPassBtn');
        const toggleForgotConfirmPassBtn = document.getElementById('fcToggleForgotConfirmPassBtn');

        if (toggleForgotNewPassBtn) {
            toggleForgotNewPassBtn.addEventListener('click', () => togglePasswordVisibility('fcForgotNewPassword', 'fcToggleForgotNewPassIcon'));
        }
        if (toggleForgotConfirmPassBtn) {
            toggleForgotConfirmPassBtn.addEventListener('click', () => togglePasswordVisibility('fcForgotConfirmPassword', 'fcToggleForgotConfirmPassIcon'));
        }

        // Live strength & match feedback for forgot password
        function updateForgotPassUI() {
            const val = forgotNewPassInput ? forgotNewPassInput.value : '';
            const confirmVal = forgotConfirmPassInput ? forgotConfirmPassInput.value : '';
            const evalResult = evaluatePassword(val);

            const b1 = document.getElementById('fcForgotStrengthBar1');
            const b2 = document.getElementById('fcForgotStrengthBar2');
            const b3 = document.getElementById('fcForgotStrengthBar3');
            const feedback = document.getElementById('fcForgotStrengthFeedback');
            const matchInd = document.getElementById('fcForgotMatchIndicator');

            if (b1 && b2 && b3) {
                if (evalResult.score === 0) {
                    b1.className = 'h-1 flex-1 rounded-full bg-slate-200';
                    b2.className = 'h-1 flex-1 rounded-full bg-slate-200';
                    b3.className = 'h-1 flex-1 rounded-full bg-slate-200';
                    if (feedback) feedback.textContent = 'Min 8 characters with numbers & uppercase/symbol';
                } else if (evalResult.score === 1) {
                    b1.className = 'h-1 flex-1 rounded-full bg-red-500';
                    b2.className = 'h-1 flex-1 rounded-full bg-slate-200';
                    b3.className = 'h-1 flex-1 rounded-full bg-slate-200';
                    if (feedback) feedback.textContent = 'Weak password';
                } else if (evalResult.score === 2) {
                    b1.className = 'h-1 flex-1 rounded-full bg-amber-500';
                    b2.className = 'h-1 flex-1 rounded-full bg-amber-500';
                    b3.className = 'h-1 flex-1 rounded-full bg-slate-200';
                    if (feedback) feedback.textContent = 'Medium strength';
                } else {
                    b1.className = 'h-1 flex-1 rounded-full bg-emerald-500';
                    b2.className = 'h-1 flex-1 rounded-full bg-emerald-500';
                    b3.className = 'h-1 flex-1 rounded-full bg-emerald-500';
                    if (feedback) feedback.textContent = 'Strong password ✓';
                }
            }

            if (matchInd) {
                if (!confirmVal) {
                    matchInd.textContent = 'Passwords must match';
                    matchInd.className = 'text-[10px] text-slate-400 mt-0.5';
                } else if (val === confirmVal) {
                    matchInd.textContent = 'Passwords match ✓';
                    matchInd.className = 'text-[10px] text-emerald-600 font-bold mt-0.5';
                } else {
                    matchInd.textContent = 'Passwords do not match';
                    matchInd.className = 'text-[10px] text-red-500 font-bold mt-0.5';
                }
            }
        }
        if (forgotNewPassInput) forgotNewPassInput.addEventListener('input', updateForgotPassUI);
        if (forgotConfirmPassInput) forgotConfirmPassInput.addEventListener('input', updateForgotPassUI);

        // Step 1: Request OTP Submission
        if (forgotForm) {
            forgotForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const emailInput = document.getElementById('fcForgotEmailInput');
                const phoneInput = document.getElementById('fcForgotPhoneInput');
                const submitBtn = document.getElementById('fcForgotSubmitBtn');
                const email = (emailInput ? emailInput.value : '').trim().toLowerCase();
                const phone = (phoneInput ? phoneInput.value : '').trim();

                showInlineFeedback('fcForgotFeedback', '');
                if (!email || !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
                    const msg = 'Please enter a valid account email.';
                    showInlineFeedback('fcForgotFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                    return;
                }

                submitBtn.disabled = true;
                submitBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin text-xs"></i> <span>Requesting OTP...</span>`;

                let backendDispatched = false;
                let emailDispatched = true;

                // 1. Request real OTP from backend API
                try {
                    const apiBase = getApiBase();
                    const resp = await fetch(`${apiBase}/api/v1/auth/forgot-password`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ email, phone: phone || undefined })
                    });
                    if (resp.ok) {
                        const data = await resp.json();
                        backendDispatched = true;
                        if (data.dispatched === false) {
                            emailDispatched = false;
                        }
                    } else {
                        const err = await resp.json().catch(() => ({}));
                        const parsed = parseApiError(resp, err, 'Failed to request password reset OTP.');
                        throw new Error(parsed.message);
                    }
                } catch (netErr) {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = `<i class="fa-solid fa-paper-plane text-xs"></i> <span>Send Verification OTP</span>`;
                    const msg = netErr.message || 'Failed to request password reset OTP.';
                    showInlineFeedback('fcForgotFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                    return;
                }

                // Persist reset session without inventing a fake OTP
                const activeReset = {
                    email,
                    phone,
                    expiresAt: Date.now() + 10 * 60 * 1000
                };
                localStorage.setItem('fc_active_password_reset', JSON.stringify(activeReset));

                // Reveal clean OTP confirmation banner
                if (forgotOtpBanner) forgotOtpBanner.classList.remove('hidden');

                // Switch UI to Step 2
                const targetEmailTxt = document.getElementById('fcForgotTargetEmailTxt');
                if (targetEmailTxt) targetEmailTxt.textContent = email;

                const stepBadge = document.getElementById('fcForgotStepBadge');
                if (stepBadge) stepBadge.textContent = 'Step 2 of 2 • Verify & Set Password';
                const titleEl = document.getElementById('fcForgotTitle');
                if (titleEl) titleEl.textContent = 'Create New Password';

                if (forgotStageRequest) forgotStageRequest.classList.add('hidden');
                if (forgotStageReset) forgotStageReset.classList.remove('hidden');

                const otpInput = document.getElementById('fcForgotOtpInput');
                if (otpInput) {
                    otpInput.value = '';
                    setTimeout(() => otpInput.focus(), 150);
                }

                submitBtn.disabled = false;
                submitBtn.innerHTML = `<i class="fa-solid fa-paper-plane text-xs"></i> <span>Send Verification OTP</span>`;

                if (emailDispatched) {
                    showAuthToast(`📩 6-digit verification code sent to ${email}! Check your inbox.`);
                } else {
                    // Fallback to Supabase Auth's built-in password recovery mailer so users can reset immediately
                    let sbRecoverySent = false;
                    try {
                        if (client && client.auth && typeof client.auth.resetPasswordForEmail === 'function') {
                            const { error: recErr } = await client.auth.resetPasswordForEmail(email, {
                                redirectTo: window.location.origin + '/'
                            });
                            if (!recErr) sbRecoverySent = true;
                        }
                    } catch (_) {}

                    if (sbRecoverySent) {
                        showAuthToast(`📩 Password recovery link sent to ${email}! Check your inbox and spam folder.`);
                        if (forgotOtpBanner) {
                            forgotOtpBanner.innerHTML = `<span class="text-emerald-800 font-semibold">✓ A secure password recovery link has been emailed to <b>${email}</b> via Supabase Auth. Click the link in your inbox to set your new password.</span>`;
                        }
                    } else {
                        showAuthToast(`⚠️ OTP generated, but email delivery is unconfigured.`, 'notice');
                        if (forgotOtpBanner) {
                            forgotOtpBanner.innerHTML = `<span class="text-amber-800 font-semibold">⚠️ Notice: Email delivery is currently unconfigured. Enter the security code generated on your server to proceed.</span>`;
                        }
                    }
                }
            });
        }

        // Resend OTP button
        if (resendOtpBtn) {
            resendOtpBtn.addEventListener('click', async () => {
                const resetData = JSON.parse(localStorage.getItem('fc_active_password_reset') || '{}');
                const email = resetData.email || (document.getElementById('fcForgotEmailInput')?.value || '').trim().toLowerCase();
                if (!email) return;

                resendOtpBtn.disabled = true;
                resendOtpBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin text-xs"></i> Resending...`;

                try {
                    const apiBase = getApiBase();
                    const resp = await fetch(`${apiBase}/api/v1/auth/forgot-password`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ email })
                    });
                    const data = await resp.json().catch(() => ({}));
                    if (resp.ok) {
                        localStorage.setItem('fc_active_password_reset', JSON.stringify({
                            email,
                            expiresAt: Date.now() + 10 * 60 * 1000
                        }));
                        showInlineFeedback('fcForgotFeedback', '');
                        if (data.dispatched === false) {
                            showAuthToast(`⚠️ Fresh OTP generated, but email delivery is unconfigured.`, 'notice');
                        } else {
                            showAuthToast(`🔄 Fresh 6-digit OTP sent to ${email}!`);
                        }
                    } else {
                        const parsed = parseApiError(resp, data, 'Failed to resend OTP.');
                        showInlineFeedback('fcForgotFeedback', parsed.message, 'error');
                        showAuthToast(parsed.message, 'error');
                    }
                } catch (e) {
                    const msg = 'Network error requesting OTP.';
                    showInlineFeedback('fcForgotFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                } finally {
                    resendOtpBtn.disabled = false;
                    resendOtpBtn.innerHTML = `<i class="fa-solid fa-rotate-right text-xs"></i> Resend Code`;
                }
            });
        }

        // Back to Step 1 Button
        if (backToStep1Btn) {
            backToStep1Btn.addEventListener('click', () => {
                if (forgotStageReset) forgotStageReset.classList.add('hidden');
                if (forgotStageRequest) forgotStageRequest.classList.remove('hidden');
                const stepBadge = document.getElementById('fcForgotStepBadge');
                if (stepBadge) stepBadge.textContent = 'Step 1 of 2 • Request OTP';
                const titleEl = document.getElementById('fcForgotTitle');
                if (titleEl) titleEl.textContent = 'Reset Your Password';
            });
        }

        // Back to Sign In
        if (backToSignInBtn) {
            backToSignInBtn.addEventListener('click', () => {
                closeForgotPasswordModal();
                openAuthModal('signin');
            });
        }

        // Step 2: Reset Password Form Submission
        if (resetPassForm) {
            resetPassForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const otpInput = document.getElementById('fcForgotOtpInput');
                const submitBtn = document.getElementById('fcResetPasswordSubmitBtn');

                const otp = (otpInput?.value || '').trim();
                const newPass = forgotNewPassInput?.value || '';
                const confirmPass = forgotConfirmPassInput?.value || '';
                const resetData = JSON.parse(localStorage.getItem('fc_active_password_reset') || '{}');
                const email = resetData.email || (document.getElementById('fcForgotEmailInput')?.value || '').trim().toLowerCase();

                const isSbRecovery = sessionStorage.getItem('fc_sb_recovery_mode') === '1' ||
                    (window.location.hash || '').includes('type=recovery') ||
                    (window.location.search || '').includes('type=recovery');

                showInlineFeedback('fcForgotFeedback', '');
                // Validation
                if (!isSbRecovery && (!otp || otp.length < 6)) {
                    const msg = 'Please enter the 6-digit OTP verification code sent to your email.';
                    showInlineFeedback('fcForgotFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                    return;
                }
                if (!isSbRecovery && resetData.expiresAt && Date.now() > resetData.expiresAt) {
                    const msg = 'Verification OTP has expired. Please click "Resend OTP".';
                    showInlineFeedback('fcForgotFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                    return;
                }

                const evalRes = evaluatePassword(newPass);
                if (!evalRes.isValid) {
                    const msg = 'Password must be at least 8 characters and include numbers and uppercase/special characters.';
                    showInlineFeedback('fcForgotFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                    return;
                }
                if (newPass !== confirmPass) {
                    const msg = 'New password and confirmation password do not match.';
                    showInlineFeedback('fcForgotFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                    return;
                }

                submitBtn.disabled = true;
                submitBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin text-xs"></i> <span>Updating password...</span>`;

                try {
                    // 1. Call Backend API for server-side OTP verification (skip when in Supabase email recovery link session without OTP)
                    let backendUpdated = false;
                    if (!isSbRecovery || otp) {
                        try {
                            const apiBase = getApiBase();
                            const bRes = await fetch(`${apiBase}/api/v1/auth/reset-password`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ email, otp, new_password: newPass })
                            });
                            if (bRes.ok) {
                                backendUpdated = true;
                            } else {
                                const errJson = await bRes.json().catch(() => ({}));
                                if (bRes.status < 500) {
                                    const parsed = parseApiError(bRes, errJson, 'Invalid or expired OTP code.');
                                    throw new Error(parsed.message);
                                }
                            }
                        } catch (bErr) {
                            if (bErr.message && !bErr.message.includes('fetch') && !bErr.message.includes('Failed to fetch') && !bErr.message.includes('NetworkError')) {
                                throw bErr;
                            }
                        }
                    }
                    sessionStorage.removeItem('fc_sb_recovery_mode');

                    // 2. If user arrived via Supabase recovery link (no backend OTP needed), update via active recovery session
                    if (!backendUpdated) {
                        if (typeof client.auth.updateUser === 'function') {
                            const { error: recUpdErr } = await client.auth.updateUser({ password: newPass });
                            if (recUpdErr) {
                                throw new Error(recUpdErr.message || 'Invalid or expired OTP code.');
                            }
                        } else {
                            throw new Error('Unable to verify OTP with authentication server.');
                        }
                    } else {
                        // 3. Sync Supabase session if logged in
                        try {
                            if (typeof client.auth.updateUser === 'function') {
                                await client.auth.updateUser({ password: newPass });
                            }
                        } catch (_) {}
                    }

                    // 3. Update localStorage mock profiles if present
                    const mockProfiles = JSON.parse(localStorage.getItem('fc_mock_profiles') || '[]');
                    const idx = mockProfiles.findIndex(p => p.email === email);
                    if (idx !== -1) {
                        mockProfiles[idx].updated_at = new Date().toISOString();
                        localStorage.setItem('fc_mock_profiles', JSON.stringify(mockProfiles));
                    }

                    // Clean up active reset
                    localStorage.removeItem('fc_active_password_reset');

                    // Show Success View
                    if (forgotStageReset) forgotStageReset.classList.add('hidden');
                    if (forgotOtpBanner) forgotOtpBanner.classList.add('hidden');
                    if (forgotStageSuccess) forgotStageSuccess.classList.remove('hidden');

                    showAuthToast('🎉 Password successfully updated! You can now access your dashboard.');

                    // Pre-fill password on Sign In tab
                    const signInPassInput = document.getElementById('fcSignInPassword');
                    const signInEmailInput = document.getElementById('fcSignInEmail');
                    if (signInPassInput) signInPassInput.value = newPass;
                    if (signInEmailInput && email) signInEmailInput.value = email;

                } catch (err) {
                    console.error('[Reset Password Error]:', err);
                    const msg = err.message || 'Failed to update password. Please try again.';
                    showInlineFeedback('fcForgotFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                } finally {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = `<i class="fa-solid fa-lock text-xs"></i> <span>Verify OTP & Set New Password</span>`;
                }
            });
        }

        // Done / Continue button
        if (forgotDoneBtn) {
            forgotDoneBtn.addEventListener('click', () => {
                closeForgotPasswordModal();
                if (!currentUser) {
                    openAuthModal('signin');
                }
            });
        }

        // Google Direct Email Modal Handlers
        if (closeGoogleEmailBtn) closeGoogleEmailBtn.addEventListener('click', closeGoogleEmailModal);
        if (googleEmailModal) {
            googleEmailModal.addEventListener('click', (e) => {
                if (e.target === googleEmailModal) closeGoogleEmailModal();
            });
        }

        if (googleEmailForm) {
            googleEmailForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const emailInput = document.getElementById('fcGoogleEmailInput');
                const phoneInput = document.getElementById('fcGooglePhoneInput');
                const submitBtn = document.getElementById('fcGoogleEmailSubmitBtn');
                const email = (emailInput ? emailInput.value : '').trim().toLowerCase();
                const rawPhone = (phoneInput ? phoneInput.value : '').trim();
                const phone = sanitizePhone(rawPhone);

                showInlineFeedback('fcGoogleEmailFeedback', '');

                if (!email || !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
                    const msg = 'Please enter a valid Google email address.';
                    showInlineFeedback('fcGoogleEmailFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                    if (emailInput) emailInput.focus();
                    return;
                }

                if (!phone || !validatePhone(phone)) {
                    const msg = 'Please enter a valid WhatsApp mobile number with country code (e.g. +91 98200 12345).';
                    showInlineFeedback('fcGoogleEmailFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                    if (phoneInput) phoneInput.focus();
                    return;
                }

                submitBtn.disabled = true;
                submitBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin text-sm"></i> Signing in...`;

                try {
                    await completeGoogleEmailSignIn(email, phone);
                } catch (err) {
                    console.error('[Google Email Error]:', err);
                    const msg = err.message || 'Failed to sign in. Please try again.';
                    showInlineFeedback('fcGoogleEmailFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                } finally {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = `<i class="fa-solid fa-arrow-right text-xs"></i> <span>Continue to Dashboard</span>`;
                }
            });
        }

        // Mandatory Phone Binding Form Listener (For Google OAuth Logins)
        if (mandatorySignOutBtn) {
            mandatorySignOutBtn.addEventListener('click', async () => {
                closeMandatoryPhoneModal();
                await signOut();
            });
        }

        if (mandatoryPhoneForm) {
            mandatoryPhoneForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const input = document.getElementById('fcMandatoryPhoneInput');
                const submitBtn = document.getElementById('fcMandatoryPhoneSubmitBtn');
                const feedback = document.getElementById('fcMandatoryPhoneFeedback');
                const rawVal = (input ? input.value : '').trim();
                const cleanPhone = sanitizePhone(rawVal);

                if (!cleanPhone || !validatePhone(cleanPhone)) {
                    if (feedback) {
                        feedback.className = 'my-3 p-2.5 rounded-xl text-xs font-bold bg-red-50 text-red-700 border border-red-200 block text-left';
                        feedback.textContent = 'Please enter a valid 10-digit WhatsApp phone number with country code (e.g. +91 98200 12345).';
                    }
                    if (input) input.focus();
                    return;
                }

                submitBtn.disabled = true;
                submitBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin text-xs"></i> <span>Linking Phone...</span>`;
                if (feedback) {
                    feedback.className = 'hidden';
                }

                try {
                    await saveMerchantProfile({
                        phone: cleanPhone,
                        whatsapp_support: cleanPhone
                    });

                    if (currentUser) {
                        currentUser.user_metadata = currentUser.user_metadata || {};
                        currentUser.user_metadata.phone = cleanPhone;
                        currentUser.user_metadata.whatsapp_support = cleanPhone;
                        localStorage.setItem('fc_session_user', JSON.stringify(currentUser));
                    }

                    try {
                        await client.from('leads_inquiries').insert([{
                            name: currentProfile?.full_name || currentUser?.email?.split('@')[0] || 'Merchant',
                            email: currentUser?.email,
                            phone: cleanPhone,
                            service: 'Google Account Phone Linked',
                            message: `User verified mandatory phone number: ${cleanPhone}`,
                            source_page: window.location.pathname.split('/').pop() || 'index.html',
                            status: 'qualified'
                        }]);
                    } catch (dbE) {}

                    closeMandatoryPhoneModal();
                    showAuthToast('🎉 WhatsApp phone number linked! Welcome to Flying Cheetah.');

                    window.dispatchEvent(new CustomEvent('fc:auth-state-changed', {
                        detail: { user: currentUser, profile: currentProfile }
                    }));
                } catch (err) {
                    console.error('[Mandatory Phone Error]:', err);
                    if (feedback) {
                        feedback.className = 'my-3 p-2.5 rounded-xl text-xs font-bold bg-red-50 text-red-700 border border-red-200 block text-left';
                        feedback.textContent = err.message || 'Failed to link phone number. Please check your number and try again.';
                    }
                } finally {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = `<i class="fa-solid fa-shield-check text-xs"></i> <span>Save Phone &amp; Unlock Account</span>`;
                }
            });
        }

        // 14-Day Free Trial Form Submit
        if (trialForm) {
            trialForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const submitBtn = document.getElementById('fcTrialSubmitBtn');
                const originalContent = submitBtn.innerHTML;

                const formData = new FormData(trialForm);
                const payload = Object.fromEntries(formData.entries());

                // Anti-bot honeypot
                if (payload._hp_security_code) {
                    console.warn('[Anti-Spam] Bot detected via honeypot.');
                    closeAuthModal();
                    return;
                }

                const name = (payload.name || '').trim();
                const email = (payload.email || '').trim().toLowerCase();
                const phone = sanitizePhone(payload.phone || '');
                const storeUrl = (payload.store_url || '').trim();
                const password = payload.password || '';
                const confirmPassword = payload.confirm_password || '';

                showInlineFeedback('fcTrialFeedback', '');

                if (name.length < 2) {
                    const msg = 'Please enter your full name.';
                    showInlineFeedback('fcTrialFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                    return;
                }
                if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
                    const msg = 'Please enter a valid work email address.';
                    showInlineFeedback('fcTrialFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                    return;
                }
                if (!validatePhone(phone)) {
                    const msg = 'Please enter a valid WhatsApp phone number (e.g. +91 98200 12345).';
                    showInlineFeedback('fcTrialFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                    return;
                }

                // Professional Password Validation
                const pwdEval = evaluatePassword(password);
                if (!pwdEval.isValid) {
                    const msg = 'Password must be at least 8 characters long, contain at least 1 number, and 1 uppercase letter or symbol.';
                    showInlineFeedback('fcTrialFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                    return;
                }
                if (password !== confirmPassword) {
                    const msg = 'Passwords do not match. Please verify your confirm password.';
                    showInlineFeedback('fcTrialFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                    return;
                }

                submitBtn.disabled = true;
                submitBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin text-sm"></i> <span>Activating 14-Day Trial...</span>`;

                try {
                    // 1. Call Backend API first to enforce 1-Account = 1-Email & 1-Phone uniqueness and create Supabase account
                    const apiBase = getApiBase();
                    let backendUserData = null;
                    let backendSbSession = null;
                    let backendRegistered = false;
                    try {
                        const bResp = await fetch(`${apiBase}/api/v1/auth/register-trial`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                name,
                                full_name: name,
                                email,
                                phone,
                                store_url: storeUrl,
                                password
                            })
                        });
                        const bData = await bResp.json().catch(() => ({}));
                        if (!bResp.ok) {
                            const parsed = parseApiError(bResp, bData, 'Registration failed. Please check your details.');
                            showInlineFeedback('fcTrialFeedback', parsed.message, 'error');
                            showAuthToast(parsed.message, 'error');
                            // Switch to Sign In tab only on 409 Conflict (duplicate account/phone)
                            if (bResp.status === 409 || parsed.code === 'CONFLICT' || parsed.message.toLowerCase().includes('already')) {
                                switchTab('signin');
                                showInlineFeedback('fcSignInFeedback', parsed.message, 'notice');
                                const signInEmail = document.getElementById('fcSignInEmail');
                                if (signInEmail) signInEmail.value = email;
                                const signInPwd = document.getElementById('fcSignInPassword');
                                if (signInPwd) signInPwd.focus();
                            }
                            submitBtn.disabled = false;
                            submitBtn.innerHTML = originalContent;
                            return;
                        }
                        backendRegistered = true;
                        if (bData.access_token) {
                            localStorage.setItem('fc_backend_token', bData.access_token);
                        }
                        if (bData.user) {
                            backendUserData = bData.user;
                        }
                        if (bData.sb_session && bData.sb_session.access_token && bData.sb_session.refresh_token) {
                            backendSbSession = bData.sb_session;
                        }
                    } catch (netErr) {
                        console.warn('[Backend Register Trial Network Notice]:', netErr);
                    }

                    let signUpUser = null;
                    // Hydrate live Supabase browser session without triggering a duplicate signUp collision
                    try {
                        if (backendSbSession && typeof client.auth.setSession === 'function') {
                            const { data: setSessData } = await client.auth.setSession({
                                access_token: backendSbSession.access_token,
                                refresh_token: backendSbSession.refresh_token
                            });
                            signUpUser = setSessData?.user || setSessData?.session?.user || null;
                        } else if (backendRegistered && typeof client.auth.signInWithPassword === 'function') {
                            const { data: signInData } = await client.auth.signInWithPassword({ email, password });
                            signUpUser = signInData?.user || null;
                        } else if (typeof client.auth.signUp === 'function') {
                            const { data, error } = await client.auth.signUp({
                                email,
                                password,
                                options: {
                                    data: {
                                        full_name: name,
                                        phone: phone,
                                        store_url: storeUrl,
                                        trial_active: true,
                                        trial_days_left: 14,
                                        trial_ends_at: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString()
                                    }
                                }
                            });
                            if (error) {
                                console.warn('[Supabase Auth SignUp Notice]:', error.message);
                            } else {
                                signUpUser = data?.user || null;
                            }
                        }
                    } catch (authErr) {
                        console.warn('[Auth Session Sync Notice]:', authErr);
                    }

                    const adminEmails = (window.FC_BACKEND.getConfig().ADMIN_EMAILS || []).map(e => e.toLowerCase());
                    const isAdm = adminEmails.includes(email.toLowerCase());

                    const userObj = signUpUser || {
                        id: backendUserData?.id || ('trial-' + Date.now()),
                        email,
                        user_metadata: {
                            full_name: name,
                            phone: phone,
                            store_url: storeUrl,
                            role: isAdm ? 'admin' : 'client',
                            trial_active: true,
                            trial_days_left: 14
                        },
                        app_metadata: { provider: '14-Day Free Pilot Registration' }
                    };

                    currentUser = userObj;
                    currentProfile = {
                        id: userObj.id,
                        email,
                        full_name: name,
                        phone: phone,
                        whatsapp_support: phone,
                        role: isAdm ? 'admin' : 'client',
                        trial_active: true,
                        trial_days_left: 14,
                        ...(backendUserData || {})
                    };

                    if (window.FC_AUTH_CORE) {
                        if (typeof window.FC_AUTH_CORE.setUser === 'function') window.FC_AUTH_CORE.setUser(currentUser);
                        if (typeof window.FC_AUTH_CORE.setProfile === 'function') window.FC_AUTH_CORE.setProfile(currentProfile);
                    }

                    localStorage.setItem('fc_session_user', JSON.stringify(userObj));
                    localStorage.setItem('fc_session_profile', JSON.stringify(currentProfile));
                    if (backendUserData) {
                        localStorage.setItem('fc_merchant_profile', JSON.stringify(backendUserData));
                    }

                    // 1. Save lead record to Supabase
                    try {
                        const trialLead = {
                            name,
                            email,
                            phone,
                            service: '14-Day Free Trial Sign-up',
                            message: `Store: ${storeUrl || 'Direct'} | Verified Password. Trial Active.`,
                            source_page: window.location.pathname.split('/').pop() || 'index.html',
                            status: 'new'
                        };
                        await client.from('leads_inquiries').insert([trialLead]);
                        console.log('[Trial DB Sync]: Lead recorded in Supabase.');
                    } catch (dbErr) {
                        console.log('[Trial DB Sync error]:', dbErr);
                    }

                    // 2. Dispatch to Google Sheet Webhook if available
                    if (window.FC_LEADS && typeof window.FC_LEADS.triggerN8nWebhook === 'function') {
                        window.FC_LEADS.triggerN8nWebhook({
                            name,
                            email,
                            phone,
                            service: '14-Day Free Trial Registration',
                            message: `Store: ${storeUrl || 'Direct'} | Verified Password. Trial Active.`,
                            source_page: window.location.pathname
                        });
                    }

                    // 3. Send instant email notification
                    sessionStorage.removeItem('fc_login_alert_sent_' + userObj.id);
                    sessionStorage.removeItem('fc_login_alert_sent_' + userObj.email);
                    notifyAgencyOfLogin(userObj, 'TRIAL_SIGNUP');

                    // 4. Update UI in place (no forced redirect to demo.html)
                    if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.setUser === 'function') {
                        window.FC_AUTH_CORE.setUser(currentUser);
                    }
                    if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.setProfile === 'function') {
                        window.FC_AUTH_CORE.setProfile(currentProfile);
                    }
                    syncNavbarUI();
                    trialForm.reset();
                    updatePasswordUI();
                    closeAuthModal();
                    showAuthToast(`🎉 Welcome ${name}! Your 14-day free trial is now active.`, 'success');

                    // Global event
                    window.dispatchEvent(new CustomEvent('fc:auth-state-changed', {
                        detail: { user: currentUser, profile: currentProfile }
                    }));

                } catch (err) {
                    console.error('[Trial Sign-up Error]:', err);
                    const msg = err.message || 'Failed to activate trial. Please try again.';
                    showInlineFeedback('fcTrialFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                } finally {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = originalContent;
                }
            });
        }

        // Sign In Form Submit
        if (signInForm) {
            signInForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const submitBtn = document.getElementById('fcSignInSubmitBtn');
                const originalContent = submitBtn.innerHTML;

                const email = document.getElementById('fcSignInEmail').value.trim();
                const password = document.getElementById('fcSignInPassword').value;

                showInlineFeedback('fcSignInFeedback', '');
                submitBtn.disabled = true;
                submitBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin text-sm"></i> <span>Signing In...</span>`;

                try {
                    let backendToken = null;
                    let backendUser = null;
                    let backendSbSession = null;

                    // 1. Authenticate with backend API first (supports email or WhatsApp phone number)
                    let backendErrorMsg = null;
                    let backendAuthRejected = false;
                    try {
                        const apiBase = getApiBase();
                        const bResp = await fetch(`${apiBase}/api/v1/auth/login`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ email, password })
                        });
                        const bData = await bResp.json().catch(() => ({}));
                        if (bResp.ok) {
                            if (bData.access_token) {
                                backendToken = bData.access_token;
                                localStorage.setItem('fc_backend_token', backendToken);
                            }
                            if (bData.user) {
                                backendUser = bData.user;
                            }
                            if (bData.sb_session && bData.sb_session.access_token && bData.sb_session.refresh_token) {
                                backendSbSession = bData.sb_session;
                            }
                        } else {
                            const parsed = parseApiError(bResp, bData, 'Invalid email, phone number, or password credentials.');
                            backendErrorMsg = parsed.message;
                            if (bResp.status === 400 || bResp.status === 401 || bResp.status === 403 || bResp.status === 422 || bResp.status === 429) {
                                backendAuthRejected = true;
                            }
                        }
                    } catch (_) {}

                    // Never fall through to MockSupabaseClient when FastAPI explicitly rejected credentials/rate-limit
                    if (backendAuthRejected) {
                        throw new Error(backendErrorMsg || 'Invalid email, phone number, or password credentials.');
                    }

                    // 2. Hydrate live Supabase browser session (via backend sb_session or direct password sign-in when backend offline)
                    let sbUser = null;
                    if (backendSbSession && typeof client.auth.setSession === 'function') {
                        try {
                            const { data: setSessData } = await client.auth.setSession({
                                access_token: backendSbSession.access_token,
                                refresh_token: backendSbSession.refresh_token
                            });
                            sbUser = setSessData?.user || setSessData?.session?.user || null;
                        } catch (_) {}
                    } else if (!backendToken && email.includes('@')) {
                        try {
                            let res;
                            if (typeof client.auth.signInWithPassword === 'function') {
                                res = await client.auth.signInWithPassword({ email, password });
                            } else {
                                res = await client.auth.signInWithOtp({ email });
                            }
                            if (res?.error) {
                                throw new Error(res.error.message || 'Invalid credentials.');
                            }
                            if (res?.data?.user) {
                                sbUser = res.data.user;
                                if (res.data.session?.access_token && !backendToken) {
                                    // Mint backend JWT from verified Supabase session
                                    try {
                                        const exResp = await fetch(`${getApiBase()}/api/v1/auth/supabase-session`, {
                                            method: 'POST',
                                            headers: {
                                                'Content-Type': 'application/json',
                                                'Authorization': `Bearer ${res.data.session.access_token}`
                                            },
                                            body: JSON.stringify({ access_token: res.data.session.access_token })
                                        });
                                        if (exResp.ok) {
                                            const exData = await exResp.json().catch(() => ({}));
                                            if (exData.access_token) {
                                                backendToken = exData.access_token;
                                                localStorage.setItem('fc_backend_token', backendToken);
                                            }
                                            if (exData.user) backendUser = exData.user;
                                        }
                                    } catch (_) {}
                                }
                            }
                        } catch (sbErr) {
                            console.warn('[Supabase Sign In Notice]:', sbErr);
                            if (sbErr && sbErr.message) {
                                backendErrorMsg = backendErrorMsg || sbErr.message;
                            }
                        }
                    }

                    if (!backendToken && !sbUser) {
                        throw new Error(backendErrorMsg || 'Invalid email, phone number, or password credentials.');
                    }

                    const resolvedEmail = backendUser?.email || sbUser?.email || email;
                    currentUser = sbUser || {
                        id: backendUser?.id || ('user-' + Date.now()),
                        email: resolvedEmail,
                        user_metadata: {
                            full_name: backendUser?.full_name || resolvedEmail.split('@')[0],
                            phone: backendUser?.phone || backendUser?.whatsapp_support || '',
                            role: backendUser?.role || 'client',
                            trial_active: true,
                            trial_days_left: 14
                        },
                        app_metadata: { provider: 'Flying Cheetah Backend Auth' }
                    };

                    if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.setUser === 'function') {
                        window.FC_AUTH_CORE.setUser(currentUser);
                    }

                    await loadUserProfile(currentUser);
                    if (backendUser) {
                        currentProfile = { ...(currentProfile || {}), ...backendUser };
                        if (window.FC_AUTH_CORE && typeof window.FC_AUTH_CORE.setProfile === 'function') {
                            window.FC_AUTH_CORE.setProfile(currentProfile);
                        }
                        if (backendUser.business_name || backendUser.pickup_address || backendUser.gstin_udyam || backendUser.merchant_upi_id) {
                            localStorage.setItem('fc_merchant_profile', JSON.stringify({ ...backendUser, _saved: true }));
                        }
                    }
                    localStorage.setItem('fc_session_user', JSON.stringify(currentUser));
                    if (currentProfile) {
                        localStorage.setItem('fc_session_profile', JSON.stringify(currentProfile));
                    }

                    syncNavbarUI();
                    window.dispatchEvent(new CustomEvent('fc:auth-state-changed', {
                        detail: { user: currentUser, profile: currentProfile }
                    }));

                    signInForm.reset();
                    closeAuthModal();
                    const userName = currentProfile?.full_name || currentUser?.user_metadata?.full_name || resolvedEmail.split('@')[0];
                    showAuthToast(`👋 Welcome back, ${userName}!`);
                } catch (err) {
                    console.error('[Sign In Error]:', err);
                    const msg = err.message || 'Sign in failed. Check your password or click Continue with Google.';
                    showInlineFeedback('fcSignInFeedback', msg, 'error');
                    showAuthToast(msg, 'error');
                    const pwdEl = document.getElementById('fcSignInPassword');
                    if (pwdEl) { pwdEl.focus(); pwdEl.select(); }
                } finally {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = originalContent;
                }
            });
        }
    }

    function syncModalTabVisibility() {
        updateSessionState();
        const tabTrial = document.getElementById('fcTabBtnTrial');
        const tabSignIn = document.getElementById('fcTabBtnSignIn');
        const tabProfile = document.getElementById('fcTabBtnProfile');
        const tabSecurity = document.getElementById('fcTabBtnSecurity');

        if (currentUser) {
            if (tabTrial) tabTrial.classList.add('hidden');
            if (tabSignIn) {
                tabSignIn.classList.remove('hidden');
                const label = tabSignIn.querySelector ? tabSignIn.querySelector('span') : null;
                if (label) label.textContent = 'Overview';
            }
            if (tabProfile) tabProfile.classList.remove('hidden');
            if (tabSecurity) tabSecurity.classList.remove('hidden');
        } else {
            if (tabTrial) tabTrial.classList.remove('hidden');
            if (tabSignIn) {
                tabSignIn.classList.remove('hidden');
                const label = tabSignIn.querySelector ? tabSignIn.querySelector('span') : null;
                if (label) label.textContent = 'Sign In';
            }
            if (tabProfile) tabProfile.classList.add('hidden');
            if (tabSecurity) tabSecurity.classList.add('hidden');
        }
    }

    // 2. SWITCH TAB
    function switchTab(tab) {
        updateSessionState();
        // If unauthenticated user attempts to view profile or security, prompt & redirect to Sign In
        if ((tab === 'profile' || tab === 'security') && !currentUser) {
            showAuthToast('Please sign in to access account settings & security.', 'notice');
            tab = 'signin';
        }

        activeTab = tab;
        const tabTrial = document.getElementById('fcTabBtnTrial');
        const tabSignIn = document.getElementById('fcTabBtnSignIn');
        const tabProfile = document.getElementById('fcTabBtnProfile');
        const tabSecurity = document.getElementById('fcTabBtnSecurity');
        const viewTrial = document.getElementById('fcViewTrial');
        const viewSignIn = document.getElementById('fcViewSignIn');
        const viewProfile = document.getElementById('fcViewProfile');
        const viewSecurity = document.getElementById('fcViewSecurity');

        if (!tabTrial || !viewTrial) return;

        const inactiveTabClass = 'flex-1 py-2.5 rounded-xl transition flex items-center justify-center gap-1.5 text-slate-500 hover:text-slate-800 font-bold';
        const activeTabClass = 'flex-1 py-2.5 rounded-xl transition flex items-center justify-center gap-1.5 bg-white text-bikDark shadow-sm font-black';

        if (tabTrial) tabTrial.className = inactiveTabClass;
        if (tabSignIn) tabSignIn.className = inactiveTabClass;
        if (tabProfile) tabProfile.className = inactiveTabClass + (!currentUser ? ' hidden' : '');
        if (tabSecurity) tabSecurity.className = inactiveTabClass + (!currentUser ? ' hidden' : '');

        if (viewTrial) viewTrial.classList.add('hidden');
        if (viewSignIn) viewSignIn.classList.add('hidden');
        if (viewProfile) viewProfile.classList.add('hidden');
        if (viewSecurity) viewSecurity.classList.add('hidden');

        if (tab === 'trial') {
            if (tabTrial) tabTrial.className = activeTabClass;
            if (viewTrial) viewTrial.classList.remove('hidden');
        } else if (tab === 'signin') {
            if (tabSignIn) tabSignIn.className = activeTabClass;
            if (viewSignIn) {
                viewSignIn.classList.remove('hidden');
                syncSignInActiveCard();
            }
        } else if (tab === 'profile') {
            if (currentUser) {
                if (tabProfile) tabProfile.className = activeTabClass;
                if (viewProfile) {
                    viewProfile.classList.remove('hidden');
                    populateAuthModalProfileForm();
                }
            } else {
                if (tabSignIn) tabSignIn.className = activeTabClass;
                if (viewSignIn) {
                    viewSignIn.classList.remove('hidden');
                    syncSignInActiveCard();
                }
            }
        } else if (tab === 'security') {
            if (currentUser) {
                if (tabSecurity) tabSecurity.className = activeTabClass;
                if (viewSecurity) {
                    viewSecurity.classList.remove('hidden');
                    populateSecurityView();
                }
            } else {
                if (tabSignIn) tabSignIn.className = activeTabClass;
                if (viewSignIn) {
                    viewSignIn.classList.remove('hidden');
                    syncSignInActiveCard();
                }
            }
        }

        syncModalTabVisibility();
    }

    function populateSecurityView() {
        updateSessionState();
        const prof = getMerchantProfile();
        const avatarEl = document.getElementById('fcSecAvatar');
        const fullNameEl = document.getElementById('fcSecFullName');
        const badgeEl = document.getElementById('fcSecMembershipBadge');
        const emailEl = document.getElementById('fcSecEmailTxt');
        const phoneEl = document.getElementById('fcSecPhoneTxt');
        const statusEl = document.getElementById('fcSecAccountStatus');

        const email = currentUser?.email || prof.email || 'you@company.com';
        const rawName = prof.full_name || currentProfile?.full_name || currentUser?.user_metadata?.full_name || email.split('@')[0];
        const isAdmin = (currentProfile?.role === 'admin') || (window.FC_BACKEND?.getConfig()?.ADMIN_EMAILS || []).includes(email.toLowerCase());
        const phone = currentProfile?.phone || currentProfile?.whatsapp_support || prof.whatsapp_support || prof.phone || '';

        if (avatarEl) avatarEl.textContent = getSafeInitials(rawName);
        if (fullNameEl) fullNameEl.textContent = rawName;
        if (emailEl) emailEl.textContent = email;
        if (phoneEl) {
            phoneEl.textContent = phone ? formatPhoneDisplay(phone) : 'No phone linked (Click Edit to bind)';
            phoneEl.className = phone ? 'font-mono font-bold text-slate-800 text-xs truncate' : 'font-sans italic text-slate-400 text-xs truncate';
        }
        if (badgeEl) {
            badgeEl.textContent = isAdmin ? 'Admin Privileges' : '14d Free Trial Active';
            badgeEl.className = `text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0 ${isAdmin ? 'bg-orange-100 text-bikOrange' : 'bg-emerald-100 text-emerald-800'}`;
        }
        if (statusEl) {
            statusEl.textContent = isAdmin ? 'Executive Platform Administrator' : 'Verified Single Merchant Account • Full AI Operations';
        }

        const editPanel = document.getElementById('fcSecPhoneEditPanel');
        if (editPanel) editPanel.classList.add('hidden');
    }

    function populateAuthModalProfileForm() {
        updateSessionState();
        const prof = getMerchantProfile();
        const busInput = document.getElementById('fcModalProfileBusinessName');
        const catInput = document.getElementById('fcModalProfileCategory');
        const nameInput = document.getElementById('fcModalProfileFullName');
        const gstinInput = document.getElementById('fcModalProfileGstin');
        const waInput = document.getElementById('fcModalProfileWhatsApp');
        const storeUrlInput = document.getElementById('fcModalProfileStoreUrl');
        const addrInput = document.getElementById('fcModalProfilePickupAddress');
        const upiInput = document.getElementById('fcModalProfileUpiId');
        const radInput = document.getElementById('fcModalProfileRadius');

        if (busInput) busInput.value = prof.business_name || '';
        if (catInput) catInput.value = prof.category_niche || 'Apparel & Fashion';
        if (nameInput) nameInput.value = prof.full_name || '';
        if (gstinInput) gstinInput.value = prof.gstin_udyam || '';
        if (waInput) waInput.value = prof.whatsapp_support || '';
        if (storeUrlInput) storeUrlInput.value = prof.store_url || '';
        if (addrInput) addrInput.value = prof.pickup_address || '';
        if (upiInput) upiInput.value = prof.merchant_upi_id || '';
        if (radInput) radInput.value = (prof.delivery_radius_km || 15).toString();

        // Update user status and sync pill in profile view
        const avatarEl = document.getElementById('fcModalProfileAvatar');
        const userTxt = document.getElementById('fcModalProfileUserTxt');
        const emailTxt = document.getElementById('fcModalProfileEmailTxt');
        const syncBadge = document.getElementById('fcModalProfileSyncBadge');

        if (currentUser) {
            const rawName = prof.full_name || currentProfile?.full_name || currentUser.user_metadata?.full_name || (currentUser.email ? currentUser.email.split('@')[0] : 'Merchant');
            if (userTxt) userTxt.textContent = rawName;
            if (emailTxt) emailTxt.textContent = currentUser.email || '';
            if (avatarEl) avatarEl.textContent = getSafeInitials(rawName);
            if (syncBadge) {
                if (hasSavedMerchantProfile()) {
                    syncBadge.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 flex items-center gap-1 shrink-0';
                    syncBadge.innerHTML = `<i class="fa-solid fa-shield-check text-emerald-600"></i> Cloud Synced`;
                } else {
                    syncBadge.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 flex items-center gap-1 shrink-0';
                    syncBadge.innerHTML = `<i class="fa-solid fa-clock text-amber-600"></i> Not Configured`;
                }
            }
        } else {
            if (userTxt) userTxt.textContent = 'Account Profile';
            if (emailTxt) emailTxt.textContent = 'Sign in to sync profile';
            if (avatarEl) avatarEl.textContent = 'FC';
            if (syncBadge) {
                syncBadge.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 flex items-center gap-1 shrink-0';
                syncBadge.innerHTML = `<i class="fa-solid fa-lock text-slate-400"></i> Sign In Required`;
            }
        }
    }

    function syncSignInActiveCard() {
        updateSessionState();
        const card = document.getElementById('fcSignInActiveUserCard');
        const loggedOutControls = document.getElementById('fcSignInLoggedOutControls');
        const altSignInRow = document.getElementById('fcSignInSwitchAccountRow');
        if (!card) return;

        if (!currentUser) {
            card.classList.add('hidden');
            if (loggedOutControls) loggedOutControls.classList.remove('hidden');
            if (altSignInRow) altSignInRow.classList.add('hidden');
            return;
        }

        card.classList.remove('hidden');
        if (loggedOutControls) loggedOutControls.classList.add('hidden');
        if (altSignInRow) altSignInRow.classList.remove('hidden');

        const prof = getMerchantProfile();
        const rawName = prof.full_name || currentProfile?.full_name || currentUser.user_metadata?.full_name || (currentUser.email ? currentUser.email.split('@')[0] : 'Merchant Founder');
        const userEmail = currentUser.email || '';

        const nameEl = document.getElementById('fcSignInUserName');
        const emailEl = document.getElementById('fcSignInUserEmail');
        const avatarEl = document.getElementById('fcSignInUserAvatar');
        const brandEl = document.getElementById('fcSignInActiveBrand');
        const catEl = document.getElementById('fcSignInActiveCat');
        const phoneTxt = document.getElementById('fcSignInActivePhoneTxt');
        const gstinTxt = document.getElementById('fcSignInActiveGstinTxt');
        const upiTxt = document.getElementById('fcSignInActiveUpiTxt');

        if (nameEl) nameEl.textContent = rawName;
        if (emailEl) emailEl.textContent = userEmail;
        if (avatarEl) avatarEl.textContent = getSafeInitials(rawName);
        if (brandEl) brandEl.textContent = prof.business_name || 'My Store Profile';
        if (catEl) catEl.textContent = `${prof.category_niche || 'Apparel & Fashion'} • ${prof.delivery_radius_km || 15} km Radius`;
        if (phoneTxt) phoneTxt.textContent = prof.whatsapp_support || 'Not set';
        if (gstinTxt) gstinTxt.textContent = prof.gstin_udyam || 'Not set';
        if (upiTxt) upiTxt.textContent = prof.merchant_upi_id || 'Not set';
    }

    // 3. OPEN / CLOSE MODAL
    function openAuthModal(defaultTab = 'signin') {
        injectAuthModal();
        updateSessionState();
        closeForgotPasswordModal();
        closeGoogleEmailModal();
        showInlineFeedback('fcTrialFeedback', '');
        showInlineFeedback('fcSignInFeedback', '');
        if (defaultTab === 'profile' && !currentUser) {
            showAuthToast('Please sign in to view and manage your profile.', 'notice');
            defaultTab = 'signin';
        }
        syncModalTabVisibility();
        switchTab(defaultTab);
        const modal = document.getElementById('fcAuthModal');
        const card = document.getElementById('fcAuthModalCard');
        if (!modal) return;
        modal.classList.remove('opacity-0', 'pointer-events-none', 'hidden');
        if (card) {
            card.classList.remove('scale-95');
            card.classList.add('scale-100');
        }
    }

    function openTrialModal() {
        updateSessionState();
        openAuthModal('trial');
    }

    function closeAuthModal(opts = {}) {
        const modal = document.getElementById('fcAuthModal');
        const card = document.getElementById('fcAuthModalCard');
        if (modal) {
            modal.classList.add('opacity-0', 'pointer-events-none', 'hidden');
        }
        if (card) {
            card.classList.remove('scale-100');
            card.classList.add('scale-95');
        }
        if (!opts || opts.keepSubModals !== true) {
            closeForgotPasswordModal();
            closeGoogleEmailModal();
        }
    }

    // Forgot Password Modal
    function openForgotPasswordModal() {
        injectAuthModal();
        closeAuthModal({ keepSubModals: true });
        showInlineFeedback('fcForgotFeedback', '');
        const modal = document.getElementById('fcForgotPasswordModal');
        const card = document.getElementById('fcForgotCard');
        if (!modal) return;
        modal.classList.remove('hidden', 'opacity-0', 'pointer-events-none');
        if (card) {
            card.classList.remove('scale-95');
            card.classList.add('scale-100');
        }
    }

    function closeForgotPasswordModal() {
        const modal = document.getElementById('fcForgotPasswordModal');
        const card = document.getElementById('fcForgotCard');
        if (!modal) return;
        modal.classList.add('opacity-0', 'pointer-events-none', 'hidden');
        if (card) {
            card.classList.remove('scale-100');
            card.classList.add('scale-95');
        }
    }

    // Google Email Modal - Redirect to email/password signin
    function openGoogleEmailModal() {
        injectAuthModal();
        closeGoogleEmailModal();
        showAuthToast('Google Sign-In is unavailable. Please sign in with email and password.', 'notice');
        openAuthModal('signin');
    }

    function closeGoogleEmailModal() {
        const modal = document.getElementById('fcGoogleEmailModal');
        const card = document.getElementById('fcGoogleEmailCard');
        if (!modal) return;
        modal.classList.add('opacity-0', 'pointer-events-none', 'hidden');
        if (card) {
            card.classList.remove('scale-100');
            card.classList.add('scale-95');
        }
    }

    // Mandatory Phone Modal (For Google OAuth Logins Without a Linked Phone)
    function openMandatoryPhoneModal() {
        injectAuthModal();
        updateSessionState();
        const modal = document.getElementById('fcMandatoryPhoneModal');
        const card = document.getElementById('fcMandatoryPhoneCard');
        const emailEl = document.getElementById('fcMandatoryUserEmail');
        const input = document.getElementById('fcMandatoryPhoneInput');
        const feedback = document.getElementById('fcMandatoryPhoneFeedback');

        if (!modal || !card) return;

        if (emailEl && currentUser?.email) {
            emailEl.textContent = currentUser.email;
        }
        if (feedback) {
            feedback.className = 'hidden';
            feedback.textContent = '';
        }
        if (input && !input.value) {
            input.value = '+91 ';
        }

        modal.classList.remove('hidden', 'opacity-0', 'pointer-events-none');
        modal.classList.add('opacity-100', 'pointer-events-auto');
        card.classList.remove('scale-95');
        card.classList.add('scale-100');

        setTimeout(() => {
            if (input) input.focus();
        }, 150);
    }

    function closeMandatoryPhoneModal() {
        const modal = document.getElementById('fcMandatoryPhoneModal');
        const card = document.getElementById('fcMandatoryPhoneCard');
        if (!modal || !card) return;

        modal.classList.remove('opacity-100', 'pointer-events-auto');
        modal.classList.add('opacity-0', 'pointer-events-none', 'hidden');
        card.classList.remove('scale-100');
        card.classList.add('scale-95');
    }


    function openProfileModal() {
        injectAuthModal();
        updateSessionState();
        if (!currentUser) {
            switchTab('signin');
            if (typeof showAuthToast === 'function') {
                showAuthToast('Please sign in to view your merchant account.', 'notice');
            }
        } else {
            switchTab('profile');
        }
        const modal = document.getElementById('fcAuthModal');
        const card = document.getElementById('fcAuthModalCard');
        if (modal) {
            modal.classList.remove('opacity-0', 'pointer-events-none', 'hidden');
        }
        if (card) {
            card.classList.remove('scale-95');
            card.classList.add('scale-100');
        }
    }

    function closeProfileModal() {
        closeAuthModal();
    }


    const modalApi = {
        injectAuthModal,
        syncModalTabVisibility,
        switchTab,
        populateSecurityView,
        populateAuthModalProfileForm,
        syncSignInActiveCard,
        openAuthModal,
        openTrialModal,
        closeAuthModal,
        openForgotPasswordModal,
        closeForgotPasswordModal,
        openGoogleEmailModal,
        closeGoogleEmailModal,
        openMandatoryPhoneModal,
        closeMandatoryPhoneModal,
        openProfileModal,
        closeProfileModal
    };

    window.FC_AUTH_MODAL = modalApi;

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = modalApi;
    }
})(typeof window !== 'undefined' ? window : globalThis);
