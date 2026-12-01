/**
 * FLYING CHEETAH LABS - INSTAGRAM AUTOMATION STUDIO ENGINE HELPER
 * Helper module (_-prefixed: excluded from Vercel Hobby 12-function cap).
 * CommonJS strictly enforced.
 */

const VALID_CATEGORIES = new Set(['my_automation', 'basic', 'sequence']);
const VALID_FOLDERS = new Set([
    'Reels & Comments',
    'Stories',
    'DM Funnels',
    'Basic',
    'Sequences',
    'Trash'
]);
const VALID_STATUSES = new Set(['LIVE', 'STOPPED']);
const VALID_TRIGGER_TYPES = new Set([
    'reel_comment',
    'post_comment',
    'story_reply',
    'story_mention',
    'dm_keyword',
    'direct_dm',
    'follow_gate',
    'default_reply',
    'conversation_starter',
    'main_menu',
    'sequence'
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(val) {
    return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

/**
 * Strict SSRF guard for outbound webhook URLs on cloud runtimes.
 * Allows only public HTTPS origins (blocks http:, file:, credentials, loopback,
 * RFC1918 private, link-local/cloud metadata 169.254.0.0/16, CGNAT, and IPv6 local).
 */
function isSafePublicHttpsUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    let parsed;
    try {
        parsed = new URL(rawUrl.trim());
    } catch (_) {
        return false;
    }
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;

    const host = (parsed.hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
    if (!host) return false;
    if (
        host === 'localhost' ||
        host.endsWith('.localhost') ||
        host.endsWith('.local') ||
        host.endsWith('.internal') ||
        host === '::1' ||
        host === '0.0.0.0' ||
        host.startsWith('fe80:') ||
        host.startsWith('fc') ||
        host.startsWith('fd')
    ) {
        return false;
    }

    const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4Match) {
        const octets = ipv4Match.slice(1, 5).map(Number);
        if (octets.some((o) => o < 0 || o > 255)) return false;
        const [a, b] = octets;
        if (a === 0 || a === 10 || a === 127) return false;
        if (a === 169 && b === 254) return false;
        if (a === 172 && b >= 16 && b <= 31) return false;
        if (a === 192 && b === 168) return false;
        if (a === 100 && b >= 64 && b <= 127) return false;
        if (a >= 224) return false;
    }

    return true;
}

function validateFlowAndTriggerLimits(payload, isPartial) {
    if (!isPartial || Object.prototype.hasOwnProperty.call(payload, 'name')) {
        const name = typeof payload.name === 'string' ? payload.name.trim() : '';
        if (!name || name.length > 200) {
            return 'Automation name is required and must be between 1 and 200 characters.';
        }
    }

    if (Object.prototype.hasOwnProperty.call(payload, 'category') && payload.category !== undefined) {
        if (!VALID_CATEGORIES.has(String(payload.category))) {
            return 'Invalid category. Expected my_automation, basic, or sequence.';
        }
    }

    if (Object.prototype.hasOwnProperty.call(payload, 'folder') && payload.folder !== undefined) {
        if (!VALID_FOLDERS.has(String(payload.folder))) {
            return 'Invalid folder name.';
        }
    }

    if (Object.prototype.hasOwnProperty.call(payload, 'status') && payload.status !== undefined) {
        if (!VALID_STATUSES.has(String(payload.status))) {
            return 'Invalid status enum. Expected LIVE or STOPPED.';
        }
    }

    if (!isPartial || Object.prototype.hasOwnProperty.call(payload, 'trigger_type')) {
        const tt = String(payload.trigger_type || (isPartial ? '' : 'reel_comment'));
        if (!VALID_TRIGGER_TYPES.has(tt)) {
            return 'Invalid trigger_type.';
        }
    }

    if (payload.trigger_config && typeof payload.trigger_config === 'object') {
        const starters = payload.trigger_config.starters;
        if (Array.isArray(starters) && starters.length > 4) {
            return 'Meta Instagram API allows at most 4 Conversation Starters.';
        }
        const menuItems = payload.trigger_config.menu_items;
        if (Array.isArray(menuItems) && menuItems.length > 20) {
            return 'Main Menu supports at most 20 items.';
        }
    }

    if (Object.prototype.hasOwnProperty.call(payload, 'flow_steps') && payload.flow_steps !== undefined) {
        if (!Array.isArray(payload.flow_steps)) {
            return 'flow_steps must be an array.';
        }
        if (payload.flow_steps.length > 25) {
            return 'flow_steps cannot exceed 25 steps.';
        }
        for (let i = 0; i < payload.flow_steps.length; i++) {
            const step = payload.flow_steps[i];
            if (!step || typeof step !== 'object') {
                return `flow_steps[${i}] must be an object.`;
            }
            const text = typeof step.text === 'string' ? step.text : '';
            const buttons = Array.isArray(step.buttons) ? step.buttons : [];
            const quickReplies = Array.isArray(step.quick_replies) ? step.quick_replies : [];
            const cards = Array.isArray(step.cards) ? step.cards : [];

            if (buttons.length > 3) {
                return `Step ${i + 1}: Meta Instagram DM allows at most 3 buttons per message.`;
            }
            for (let b = 0; b < buttons.length; b++) {
                const label = String((buttons[b] && buttons[b].label) || '').trim();
                if (!label || label.length > 20) {
                    return `Step ${i + 1}: Button label must be 1-20 characters.`;
                }
            }

            if (quickReplies.length > 11) {
                return `Step ${i + 1}: Meta Instagram DM allows at most 11 Quick Replies.`;
            }
            for (let q = 0; q < quickReplies.length; q++) {
                const qLabel = typeof quickReplies[q] === 'string'
                    ? quickReplies[q].trim()
                    : String((quickReplies[q] && quickReplies[q].label) || '').trim();
                if (!qLabel || qLabel.length > 20) {
                    return `Step ${i + 1}: Quick Reply label must be 1-20 characters.`;
                }
            }

            if (cards.length > 10) {
                return `Step ${i + 1}: Gallery carousel supports at most 10 cards.`;
            }

            if (buttons.length > 0 && text.length > 640) {
                return `Step ${i + 1}: DM text with buttons cannot exceed 640 characters (got ${text.length}).`;
            }
            if (text.length > 1000) {
                return `Step ${i + 1}: DM text cannot exceed 1000 characters (got ${text.length}).`;
            }
        }
    }

    return null;
}

function buildHumanStudioResponse(payload, matchedAutomation) {
    const rawTrigger = String(payload.trigger_type || 'reel_comment').toLowerCase();
    const rawUser = String(payload.username || '@shopper').trim();
    const cleanHandle = rawUser.replace(/^@+/, '') || 'shopper';
    const handleWithAt = '@' + cleanHandle;
    const rawName = String(payload.name || cleanHandle.split(/[._-]/)[0] || 'Friend').trim();
    const firstName = rawName ? (rawName.charAt(0).toUpperCase() + rawName.slice(1).split(' ')[0]) : 'Friend';
    const userText = String(payload.text || '').trim();
    const lowerText = userText.toLowerCase();
    const isFollower = payload.is_follower !== undefined ? Boolean(payload.is_follower) : true;
    const preferredTone = String(payload.tone || 'auto').toLowerCase();
    const reelTopic = String(payload.reel_topic || (matchedAutomation && matchedAutomation.name) || 'Festive Silk Co-ord Set');

    const isHinglish = preferredTone === 'hinglish' || (
        preferredTone === 'auto' &&
        /\b(kya|hai|kitne|ka|kab|mil|milega|bhai|yaar|acha|sahi|batao|bhejo|chahiye|kurta|kapda|kam karo|discount|mehenga|thoda)\b/i.test(lowerText)
    );

    const step0 = matchedAutomation && Array.isArray(matchedAutomation.flow_steps) && matchedAutomation.flow_steps[0]
        ? matchedAutomation.flow_steps[0]
        : null;

    let detectedIntent = 'catalog_price_link';
    let routeBranch = 'reel_comment';
    let publicCommentReply = null;
    let dmBubble1 = '';
    let dmBubble2 = '';
    let interactiveCard = null;
    let quickReplies = [];

    if (!isFollower || rawTrigger === 'follow_gate') {
        detectedIntent = 'follow_gate_lock';
        routeBranch = 'reel_comment';
        publicCommentReply = `Hey ${handleWithAt}! Follow @flyingcheetah.labs so Instagram lets me DM you the secret link!`;
        dmBubble1 = isHinglish
            ? `Hey ${firstName}! Aapka comment dekha maine Reel par!`
            : `Hey ${firstName}! Saw your comment on our Reel just now!`;
        dmBubble2 = isHinglish
            ? `Instagram privacy filter ki wajah se main sirf followers ko secret 15% link bhej sakta hoon. Quickly Follow @flyingcheetah.labs aur niche 'Followed' tap kar do!`
            : `Because of Instagram's DM filter, I can only unlock the secret 15% link for followers. Follow @flyingcheetah.labs and tap 'Followed' below to unlock!`;
        interactiveCard = {
            badge: 'FOLLOW GATE ACTIVE',
            title: 'Follower-Only Secret Link & 15% Perk',
            subtitle: 'Follow @flyingcheetah.labs and tap below to unlock instant access',
            buttons: [
                { label: 'Followed - Unlock', url: 'https://flying-cheetah.vercel.app/store.html' },
                { label: 'View Official Site', url: 'https://flying-cheetah.vercel.app/demo.html' }
            ]
        };
        quickReplies = ['Followed', 'Price details?', 'Talk to Founder'];
    } else if (rawTrigger === 'story_mention' || rawTrigger === 'story_reply') {
        detectedIntent = 'story_gratitude_ugc';
        routeBranch = 'story_mention';
        dmBubble1 = isHinglish
            ? `Omg ${firstName}!! Thank you SO much for replying/tagging us in your Story!`
            : `Omg ${firstName}!! Thank you SO much for the Story love — our whole team just saw it!`;
        dmBubble2 = (step0 && step0.text) || (
            isHinglish
                ? `Maine aapke liye Rs 300 VIP store credit code (*STORY300*) activate kar diya hai!`
                : `As a thank-you, I just activated a Rs 300 VIP credit code (*STORY300*) for your order!`
        );
        interactiveCard = {
            badge: 'VIP STORY PERK',
            title: 'Rs 300 Story Reward Unlocked (Code: STORY300)',
            subtitle: 'Valid across all Website & Instagram DM orders',
            buttons: (step0 && Array.isArray(step0.buttons) && step0.buttons.length > 0)
                ? step0.buttons
                : [{ label: 'Redeem Rs 300 Now', url: 'https://flying-cheetah.vercel.app/store.html?coupon=STORY300' }]
        };
        quickReplies = ['Claim Rs 300 Credit', 'Show new arrivals', 'Book Demo'];
    } else if (/track|where is my order|order id|kab aayega|fc-/i.test(lowerText) || rawTrigger === 'order_tracking') {
        detectedIntent = 'order_tracking';
        routeBranch = 'order_tracking';
        dmBubble1 = isHinglish
            ? `Hey ${firstName}! Abhi check karta hoon aapka order — ek second dena bas.`
            : `Hey ${firstName}! Pulling up your live courier GPS right now.`;
        dmBubble2 = isHinglish
            ? `Mil gaya! Aapka parcel Borzo Express rider *Ramesh Shinde* (+91 98200 11998) ke paas hai aur *18 minutes* me pahunch raha hai!`
            : `Found it! Your order is out for delivery with Borzo Express rider *Ramesh Shinde* and arrives in *18 minutes*!`;
        interactiveCard = {
            badge: 'BORZO EXPRESS LIVE',
            title: 'Live Rider GPS: Order #FC-MUM-7721',
            subtitle: 'Status: Out for Delivery • Rider: Ramesh Shinde • ETA: 18 Mins',
            buttons: [{ label: 'Track Live Rider', url: 'https://flying-cheetah.vercel.app/delivery.html' }]
        };
        quickReplies = ['Thank you!', 'Show new arrivals', 'Book Demo'];
    } else if (/\b(discount|offer|coupon|expensive|mehenga|kam karo|bargain|sasta|thoda)\b/i.test(lowerText)) {
        detectedIntent = 'human_negotiation_discount';
        routeBranch = 'direct_dm';
        dmBubble1 = isHinglish
            ? `Haha ${firstName}, aapke liye kuch special kar dete hain!`
            : `Haha ${firstName}, let me hook you up with our founder insider deal!`;
        dmBubble2 = isHinglish
            ? `Aapne DM par personally pucha hai toh mera insider code *VIP15* use kar lo — seedha *Rs 350 flat off* + *Free Express Shipping* mil jayegi!`
            : `Use my personal insider code *VIP15* for *Rs 350 flat off* + *Free Express Delivery* — auto-applied in the link below!`;
        interactiveCard = {
            badge: 'FOUNDER INSIDER DEAL',
            title: 'Secret DM Perk: Flat Rs 350 Off + Free Express',
            subtitle: 'Auto-Applied Code: VIP15 • Net Price: Rs 1,849 (was Rs 2,199)',
            buttons: [{ label: 'Claim VIP15 Deal', url: 'https://flying-cheetah.vercel.app/store.html?coupon=VIP15' }]
        };
        quickReplies = ['Claim VIP15 Deal', 'Is COD available?', 'Thanks!'];
    } else if (/size|xl|medium|small|large|fit|stock|available/i.test(lowerText)) {
        detectedIntent = 'sizing_and_stock';
        routeBranch = 'direct_dm';
        dmBubble1 = isHinglish
            ? `Hey ${firstName}! Maine abhi live warehouse stock check kiya — Size M me 3 pieces ready hain!`
            : `Hey ${firstName}! Just checked live warehouse inventory — Size M is in stock (3 pieces left)!`;
        dmBubble2 = (step0 && step0.text) || (
            isHinglish
                ? `${reelTopic} Rs 2,199 (15% Off) me ready hai aur Mumbai me 30-min Borzo delivery active hai!`
                : `${reelTopic} is ready for immediate dispatch at Rs 2,199 (15% Off) with 30-min Mumbai express delivery!`
        );
        interactiveCard = {
            badge: 'IN STOCK • LIVE',
            title: `${reelTopic} — Rs 2,199 (15% Off)`,
            subtitle: 'Available: XS, S, M, L, XL • 1-Tap UPI & 18-Min Mumbai Dispatch',
            buttons: [
                { label: '1-Tap UPI Checkout', url: 'https://flying-cheetah.vercel.app/store.html' },
                { label: 'Book Live Demo', url: 'https://flying-cheetah.vercel.app/demo.html' }
            ]
        };
        quickReplies = ['Buy Size M Now', 'Is COD available?', 'Any extra discount?'];
    } else {
        const isCommentTrigger = rawTrigger === 'reel_comment' || rawTrigger === 'post_comment';
        routeBranch = isCommentTrigger ? 'reel_comment' : 'direct_dm';
        detectedIntent = 'catalog_price_link';
        if (isCommentTrigger) {
            const pubPool = (matchedAutomation && matchedAutomation.trigger_config && Array.isArray(matchedAutomation.trigger_config.public_replies) && matchedAutomation.trigger_config.public_replies.length > 0)
                ? matchedAutomation.trigger_config.public_replies
                : [
                    `Hey ${handleWithAt}! Just sent the direct link + 15% secret code into your DMs!`,
                    `Abhi aapke DM me direct link + sizing details bhej di hain ${handleWithAt}!`,
                    `Done ${handleWithAt}! Check your message requests for your exclusive link.`
                ];
            publicCommentReply = pubPool[userText.length % pubPool.length];
        }
        dmBubble1 = isHinglish
            ? `Hey ${firstName}! Thanks so much for reaching out! Jaisa aapne manga tha, ye rahi exact details:`
            : `Hey ${firstName}! Thank you for reaching out — here are the exact details & link:`;
        dmBubble2 = (step0 && step0.text) || (
            isHinglish
                ? `*${reelTopic}* abhi ready stock me hai (Rs 2,199 with 15% Reel Exclusive Off). Sabhi sizes (XS to XL) available hain!`
                : `Our *${reelTopic}* is in stock at Rs 2,199 (15% Reel Exclusive Off) across XS-XL with instant dispatch!`
        );
        interactiveCard = {
            badge: isCommentTrigger ? 'VIRAL REEL EXCLUSIVE' : 'INSTANT DM CONCIERGE',
            title: `${reelTopic} — Rs 2,199 (15% Off)`,
            subtitle: 'In Stock: XS, S, M, L, XL • 1-Tap UPI & Express Delivery',
            buttons: (step0 && Array.isArray(step0.buttons) && step0.buttons.length > 0)
                ? step0.buttons
                : [
                    { label: '1-Tap UPI Checkout', url: 'https://flying-cheetah.vercel.app/store.html' },
                    { label: 'Try Live Demo', url: 'https://flying-cheetah.vercel.app/demo.html' }
                ]
        };
        quickReplies = ['Size M available?', 'Yaar thoda discount karo', 'Where is my order?', 'Book Demo'];
    }

    return {
        status: 'valid_event',
        trigger_channel: rawTrigger,
        route_branch: routeBranch,
        detected_intent: detectedIntent,
        detected_language: isHinglish ? 'Hinglish (Natural Conversational)' : 'English (Warm Conversational)',
        lead_score: 91,
        instagram_response: {
            public_comment_reply: publicCommentReply,
            dm_bubble_1: dmBubble1,
            dm_bubble_2: dmBubble2,
            combined_dm_text: `${dmBubble1}\n\n${dmBubble2}`,
            interactive_card: interactiveCard,
            quick_replies: quickReplies
        },
        human_simulation: {
            persona_name: 'Aanya (Flying Cheetah Styling & Growth Concierge)',
            total_human_cadence_ms: 3420
        },
        automation_telemetry: {
            automation_id: matchedAutomation ? matchedAutomation.id : (payload.automation_id || null),
            automation_name: matchedAutomation ? matchedAutomation.name : null,
            workflow_engine: 'Flying Cheetah Instagram Studio Engine + n8n R0bBl2WdNu5o8kAS',
            executed_at: new Date().toISOString()
        }
    };
}

async function callStudioRpc(sbCfg, fnName, args) {
    const rpcUrl = `${sbCfg.url.replace(/\/+$/, '')}/rest/v1/rpc/${fnName}`;
    const res = await fetch(rpcUrl, {
        method: 'POST',
        headers: {
            'apikey': sbCfg.serverKey,
            'Authorization': `Bearer ${sbCfg.serverKey}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(args)
    });
    const text = await res.text();
    let json = null;
    try {
        json = text ? JSON.parse(text) : null;
    } catch (_) {
        json = null;
    }
    return { ok: res.ok, status: res.status, json, text };
}

function filterAutomations(automations, query) {
    const q = String(query.q || '').trim().toLowerCase();
    const triggerType = String(query.trigger_type || '').trim().toLowerCase();
    const status = String(query.status || '').trim().toUpperCase();
    const category = String(query.category || '').trim().toLowerCase();
    const folder = String(query.folder || '').trim();

    return (Array.isArray(automations) ? automations : []).filter((row) => {
        if (!row) return false;
        if (folder) {
            if (folder.toLowerCase() !== 'all' && String(row.folder || '') !== folder) return false;
        } else {
            // Exclude Trash by default unless explicitly querying folder=Trash or searching directly?
            // Note: T1-F5-05 & CleanupTracker search by q without specifying folder; keep non-Trash unless folder=Trash
            if (String(row.folder || '') === 'Trash') return false;
        }
        if (category && String(row.category || '').toLowerCase() !== category) return false;
        if (status && status !== 'ALL' && String(row.status || '').toUpperCase() !== status) return false;
        if (triggerType && triggerType !== 'all' && String(row.trigger_type || '').toLowerCase() !== triggerType) return false;
        if (q) {
            const nameMatch = String(row.name || '').toLowerCase().includes(q);
            const kws = Array.isArray(row.trigger_config && row.trigger_config.keywords)
                ? row.trigger_config.keywords.join(' ').toLowerCase()
                : '';
            if (!nameMatch && !kws.includes(q)) return false;
        }
        return true;
    });
}

module.exports = {
    VALID_CATEGORIES,
    VALID_FOLDERS,
    VALID_STATUSES,
    VALID_TRIGGER_TYPES,
    isValidUuid,
    isSafePublicHttpsUrl,
    validateFlowAndTriggerLimits,
    buildHumanStudioResponse,
    callStudioRpc,
    filterAutomations
};
