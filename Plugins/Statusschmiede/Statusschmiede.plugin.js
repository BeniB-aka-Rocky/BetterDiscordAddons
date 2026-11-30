/**
 * @name Statusschmiede
 * @author BeniB-aka-Rocky
 * @description Schmiede dir deine eigene Aktivität: Name, Texte, Bilder, Zeit und Buttons – direkt in Discord, ohne externes Programm. Öffnen über das Amboss-Icon in der Chat-Leiste.
 * @version 2.0.1
 * @source https://github.com/BeniB-aka-Rocky/Statusschmiede
 * @website https://github.com/BeniB-aka-Rocky/Statusschmiede
 */

"use strict";

const PLUGIN = "Statusschmiede";
const SOCKET_ID = "Statusschmiede-BD";
const DEFAULT_APP_ID = "896771305108553788"; // Standard-ID, wenn keine eigene eingetragen ist

const DEFAULTS = {
    enabled: true,
    id: "",                 // Application ID aus dem Discord Developer Portal
    name: "",               // Name der Aktivität (leer = Name der Anwendung)
    type: 0,                // 0 Spielt, 2 Hört, 3 Schaut, 5 Tritt an
    display: 0,             // Was in der Mitgliederliste steht: 0 Name, 1 State, 2 Details
    details: "",
    detailsURL: "",
    state: "",
    stateURL: "",
    partySize: 0,
    partyMax: 0,
    timestamps: "none",     // none | start | local | custom
    customTimestamp: "",    // JJJJ-MM-TT HH:MM
    customTimestampEndEnabled: false,
    customTimestampEnd: "",
    largeKey: "",           // Asset-Name ODER Bild-URL (https://…)
    largeText: "",
    largeURL: "",
    smallKey: "",
    smallText: "",
    smallURL: "",
    button1Text: "",
    button1URL: "",
    button2Text: "",
    button2URL: ""
};

module.exports = class Statusschmiede {
    constructor(meta) {
        this.meta = meta;
        this.settings = { ...DEFAULTS };
        this.startTime = Date.now();
        this.assetCache = new Map();   // "appId:key" -> resolved asset string
        this.updateTimer = null;
        this.refreshInterval = null;
    }

    /* ---------------------------------------------------------------- */
    /* Lifecycle                                                        */
    /* ---------------------------------------------------------------- */

    start() {
        this.settings = { ...DEFAULTS, ...(BdApi.Data.load(PLUGIN, "settings") || {}) };
        this.startTime = Date.now();

        const W = BdApi.Webpack;
        this.Dispatcher =
            W.getByKeys?.("dispatch", "subscribe", "register") ||
            W.getModule(m => m?.dispatch && m?.subscribe && m?.register, { searchExports: true });
        this.HTTP =
            W.getByKeys?.("getAPIBaseURL", "get", "post") ||
            W.getModule(m => typeof m?.get === "function" && typeof m?.post === "function" && m?.getAPIBaseURL, { searchExports: true }) ||
            W.getModule(m => typeof m?.get === "function" && typeof m?.post === "function" && typeof m?.patch === "function" && typeof m?.del === "function", { searchExports: true });

        // Icon + Styles zuerst, damit sie auch erscheinen, falls ein Discord-Modul fehlt
        this.injectStyles();
        this.startChatButton();
        setTimeout(() => {
            if (!document.querySelector(".schmiede-chatbtn"))
                console.warn(`[${PLUGIN}] Chat-Leiste nicht gefunden.`);
        }, 5000);

        if (!this.Dispatcher) {
            BdApi.UI.showToast("Statusschmiede: Discord-Modul nicht gefunden – Plugin evtl. veraltet.", { type: "error" });
            return;
        }

        this.updateActivity();
        // Discord vergisst lokale Aktivitäten manchmal (z.B. nach Reconnect) → regelmäßig neu setzen
        this.refreshInterval = setInterval(() => this.updateActivity(), 60 * 1000);
    }

    stop() {
        clearInterval(this.refreshInterval);
        clearTimeout(this.updateTimer);
        this.setActivity(null);
        this.observer?.disconnect();
        clearTimeout(this.selfScanTimer);
        document.querySelectorAll(".schmiede-chatbtn, .schmiede-selfbtns").forEach(el => el.remove());
        BdApi.DOM.removeStyle(PLUGIN);
    }

    /* ---------------------------------------------------------------- */
    /* Styles (fester Hintergrund für Einstellungen + Chat-Icon)        */
    /* ---------------------------------------------------------------- */

    injectStyles() {
        BdApi.DOM.addStyle(PLUGIN, `
/* Einstellungsfenster: nicht durchsichtig, auch mit transparenten Themes */
[role="dialog"]:has(.schmiede-panel),
.bd-addon-modal:has(.schmiede-panel),
.bd-modal-root:has(.schmiede-panel) {
    background: #1e1f22 !important;
    background-image: none !important;
    backdrop-filter: none !important;
    opacity: 1 !important;
}
[role="dialog"]:has(.schmiede-panel) > *,
.bd-addon-modal:has(.schmiede-panel) > * {
    background-color: #1e1f22 !important;
    background-image: none !important;
    backdrop-filter: none !important;
}
.schmiede-panel input,
.schmiede-panel [class*="select"] {
    background-color: #2b2d31 !important;
}

/* Chat-Leisten-Icon */
.schmiede-chatbtn {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    min-height: 32px;
    padding: 0 6px;
    cursor: pointer;
    color: var(--interactive-normal, #b5bac1);
    transition: color .15s ease, transform .15s ease;
}
.schmiede-chatbtn:hover {
    color: var(--interactive-hover, #dbdee1);
    transform: scale(1.12);
}
.schmiede-chatbtn.schmiede-on svg { color: #23a55a; }
.schmiede-chatbtn.schmiede-on:hover svg { color: #2dc770; }

/* Buttons in der eigenen Aktivitätskarte */
.schmiede-selfbtns {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 8px;
    width: 100%;
}
.schmiede-selfbtn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-height: 32px;
    padding: 2px 16px;
    box-sizing: border-box;
    border: none;
    border-radius: 8px;
    background: var(--button-secondary-background, rgba(255,255,255,.08));
    color: var(--text-normal, #dbdee1);
    font-size: 14px;
    font-weight: 500;
    font-family: inherit;
    cursor: pointer;
    transition: background .15s ease;
}
.schmiede-selfbtn:hover {
    background: var(--button-secondary-background-hover, rgba(255,255,255,.14));
}
`);
    }

    /* ---------------------------------------------------------------- */
    /* Chat-Leisten-Icon                                                */
    /* ---------------------------------------------------------------- */

    startChatButton() {
        let queued = false;
        const run = () => {
            queued = false;
            this.addChatButtons();
            const now = Date.now();
            if (now - (this.lastSelfScan || 0) > 400) { this.lastSelfScan = now; this.addSelfButtons(); }
            else { clearTimeout(this.selfScanTimer); this.selfScanTimer = setTimeout(() => this.addSelfButtons(), 450); }
        };
        this.observer = new MutationObserver(() => {
            if (!queued) { queued = true; requestAnimationFrame(run); }
        });
        this.observer.observe(document.body, { childList: true, subtree: true });
        this.addChatButtons();
    }

    findButtonBars() {
        const bars = new Set();

        // 1) Stabile Discord-Klasse an GIF/Sticker/Emoji-Buttons
        document.querySelectorAll(".expression-picker-chat-input-button").forEach(el => {
            if (el.parentElement) bars.add(el.parentElement);
        });

        // 2) Gehashte Klassen ("buttons_xxxx", "emojiButton_xxxx", …)
        if (!bars.size) {
            document.querySelectorAll('[class*="emojiButton"], [class*="stickerButton"], [class*="gifButton"]').forEach(el => {
                const bar = this.climbToBar(el);
                if (bar) bars.add(bar);
            });
        }

        // 3) Über die Beschriftung der Buttons (Deutsch/Englisch)
        if (!bars.size) {
            document.querySelectorAll('form button[aria-label], [role="textbox"] ~ * button[aria-label]').forEach(el => {
                if (/emoji|gif|sticker/i.test(el.getAttribute("aria-label") || "")) {
                    const bar = this.climbToBar(el);
                    if (bar) bars.add(bar);
                }
            });
        }
        return [...bars];
    }

    // Vom Button so weit nach oben gehen, bis ein Element mit mehreren Buttons erreicht ist
    climbToBar(el) {
        let cur = el;
        for (let i = 0; i < 5 && cur?.parentElement; i++) {
            const parent = cur.parentElement;
            const btnChildren = [...parent.children].filter(c => c.querySelector?.("button, [role='button']") || c.matches?.("button, [role='button']"));
            if (btnChildren.length >= 3) return parent;
            cur = parent;
        }
        return null;
    }

    addChatButtons() {
        for (const bar of this.findButtonBars()) {
            if (bar.querySelector(":scope > .schmiede-chatbtn")) continue;
            bar.prepend(this.createChatButton());
        }
    }

    createChatButton() {
        const btn = document.createElement("div");
        btn.className = "schmiede-chatbtn" + (this.settings.enabled ? " schmiede-on" : "");
        btn.setAttribute("role", "button");
        btn.setAttribute("tabindex", "0");
        btn.setAttribute("aria-label", "Statusschmiede");
        btn.title = "Statusschmiede – Klick: Einstellungen · Rechtsklick: an/aus";
        btn.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
<path d="M3 6h11.5a1 1 0 0 1 1 1v1.2c0 .3.2.5.5.6l5.3 1.3a1 1 0 0 1 .7 1.2A4.2 4.2 0 0 1 18 14.5h-1.6l1.5 3.3a1 1 0 0 1-.9 1.4H7a1 1 0 0 1-.9-1.4l1.5-3.3A5.5 5.5 0 0 1 3 9.1V7a1 1 0 0 1 1-1Z"/>
</svg>`;
        const open = e => { e.preventDefault(); e.stopPropagation(); this.openSettingsModal(); };
        btn.addEventListener("click", open);
        btn.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") open(e); });
        btn.addEventListener("contextmenu", e => {
            e.preventDefault(); e.stopPropagation();
            this.settings.enabled = !this.settings.enabled;
            this.save();
            this.updateActivity();
            this.refreshChatButtons();
            BdApi.UI.showToast(`Statusschmiede ${this.settings.enabled ? "an" : "aus"}`, { type: this.settings.enabled ? "success" : "info" });
        });
        return btn;
    }

    refreshChatButtons() {
        document.querySelectorAll(".schmiede-chatbtn")
            .forEach(el => el.classList.toggle("schmiede-on", !!this.settings.enabled));
    }

    openSettingsModal() {
        BdApi.UI.showConfirmationModal("⚒ Statusschmiede", this.getSettingsPanel(), {
            confirmText: "Fertig",
            cancelText: null
        });
    }

    save() {
        BdApi.Data.save(PLUGIN, "settings", this.settings);
    }

    scheduleUpdate() {
        clearTimeout(this.updateTimer);
        this.updateTimer = setTimeout(() => this.updateActivity(), 600);
    }

    /* ---------------------------------------------------------------- */
    /* Activity                                                         */
    /* ---------------------------------------------------------------- */

    setActivity(activity) {
        try {
            this.Dispatcher?.dispatch({
                type: "LOCAL_ACTIVITY_UPDATE",
                activity,
                socketId: SOCKET_ID
            });
        } catch (e) {
            console.error(`[${PLUGIN}]`, e);
        }
    }

    parseDate(str) {
        if (!str) return null;
        const s = String(str).trim();
        // akzeptiert "2025-03-03 17:30", "03.03.2025 17:30", "17:30" (heute)
        let m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
        if (m) {
            const d = new Date();
            d.setHours(+m[1], +m[2], +(m[3] || 0), 0);
            return d.getTime();
        }
        m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
        if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)).getTime();
        const t = new Date(s.replace(" ", "T")).getTime();
        return isNaN(t) ? null : t;
    }

    buildTimestamps() {
        const s = this.settings;
        switch (s.timestamps) {
            case "start":
                return { start: this.startTime };
            case "local": {
                const d = new Date();
                d.setHours(0, 0, 0, 0);
                return { start: d.getTime() };
            }
            case "custom": {
                const ts = {};
                const start = this.parseDate(s.customTimestamp);
                if (start) ts.start = start;
                if (s.customTimestampEndEnabled) {
                    const end = this.parseDate(s.customTimestampEnd);
                    if (end) ts.end = end;
                }
                return Object.keys(ts).length ? ts : undefined;
            }
            default:
                return undefined;
        }
    }

    async resolveAsset(appId, key) {
        key = (key || "").trim();
        if (!key) return undefined;
        if (key.startsWith("mp:")) return key;

        const cacheKey = `${appId}:${key}`;
        if (this.assetCache.has(cacheKey)) return this.assetCache.get(cacheKey);

        let result;
        try {
            if (/^https?:\/\//i.test(key)) {
                // Externe Bild-URL über Discords Media-Proxy registrieren
                const res = await this.HTTP.post({
                    url: `/applications/${appId}/external-assets`,
                    body: { urls: [key] }
                });
                const path = res?.body?.[0]?.external_asset_path;
                if (path) result = `mp:${path}`;
            } else {
                // Asset-Name aus der Anwendung (Rich Presence → Art Assets)
                const res = await this.HTTP.get({ url: `/oauth2/applications/${appId}/assets` });
                const found = (res?.body || []).find(a => a.name?.toLowerCase() === key.toLowerCase());
                result = found ? found.id : key;
            }
        } catch (e) {
            console.warn(`[${PLUGIN}] Asset konnte nicht geladen werden:`, key, e);
        }
        if (result) this.assetCache.set(cacheKey, result);
        return result;
    }

    async updateActivity() {
        const s = this.settings;
        if (!s.enabled) {
            this.setActivity(null);
            return;
        }
        const appId = s.id.trim() || DEFAULT_APP_ID;

        const activity = {
            application_id: appId,
            name: s.name.trim() || "Statusschmiede",
            type: Number(s.type) || 0,
            flags: 1
        };
        if ([0, 1, 2].includes(Number(s.display))) activity.status_display_type = Number(s.display);

        if (s.details.trim()) activity.details = s.details.trim();
        if (s.detailsURL.trim()) activity.details_url = s.detailsURL.trim();
        if (s.state.trim()) activity.state = s.state.trim();
        if (s.stateURL.trim()) activity.state_url = s.stateURL.trim();

        const ts = this.buildTimestamps();
        if (ts) activity.timestamps = ts;

        const size = Number(s.partySize) || 0;
        const max = Number(s.partyMax) || 0;
        if (size > 0 && max >= size) activity.party = { id: SOCKET_ID, size: [size, max] };

        const assets = {};
        if (this.HTTP) {
            const [large, small] = await Promise.all([
                this.resolveAsset(appId, s.largeKey),
                this.resolveAsset(appId, s.smallKey)
            ]);
            if (large) assets.large_image = large;
            if (small) assets.small_image = small;
        }
        if (assets.large_image && s.largeText.trim()) assets.large_text = s.largeText.trim();
        if (assets.large_image && s.largeURL.trim()) assets.large_url = s.largeURL.trim();
        if (assets.small_image && s.smallText.trim()) assets.small_text = s.smallText.trim();
        if (assets.small_image && s.smallURL.trim()) assets.small_url = s.smallURL.trim();
        if (Object.keys(assets).length) activity.assets = assets;

        const buttons = [];
        const urls = [];
        for (const [t, u] of [[s.button1Text, s.button1URL], [s.button2Text, s.button2URL]]) {
            if (t.trim() && /^https?:\/\//i.test(u.trim())) {
                buttons.push(t.trim().slice(0, 32));
                urls.push(u.trim());
            }
        }
        if (buttons.length) {
            activity.buttons = buttons;
            activity.metadata = { button_urls: urls };
        }

        this.setActivity(activity);
        this.currentActivity = activity;
        this.currentButtons = buttons.map((label, i) => ({ label, url: urls[i] }));
        this.refreshSelfButtons();
    }

    /* ---------------------------------------------------------------- */
    /* Buttons in der eigenen Aktivität anzeigen                        */
    /* (Discord blendet sie bei einem selbst aus)                       */
    /* ---------------------------------------------------------------- */

    refreshSelfButtons() {
        document.querySelectorAll(".schmiede-selfbtns").forEach(el => el.remove());
        this.addSelfButtons();
    }

    addSelfButtons() {
        const act = this.currentActivity;
        const btns = this.currentButtons;
        if (!this.settings.enabled || !act || !btns?.length) {
            document.querySelectorAll(".schmiede-selfbtns").forEach(el => el.remove());
            return;
        }
        const name = act.name;
        const lines = [act.details, act.state].filter(Boolean);
        if (!lines.length) return; // ohne Details/State lässt sich die Karte nicht sicher erkennen

        // Alle Elemente suchen, deren Text genau dem Aktivitätsnamen entspricht
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
            acceptNode: n => n.nodeValue.trim() === name ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
        });
        const nameEls = [];
        while (walker.nextNode()) {
            const el = walker.currentNode.parentElement;
            if (el && !el.closest(".schmiede-selfbtns, [contenteditable='true'], [class*='messageContent'], [class*='markup']")) nameEls.push(el);
        }

        for (const nameEl of nameEls) {
            // Nach oben gehen, bis das Element auch Details/State enthält → Textspalte der Karte
            let col = nameEl.parentElement;
            for (let i = 0; i < 5 && col; i++) {
                const t = col.textContent;
                if (lines.every(l => t.includes(l))) break;
                col = col.parentElement;
            }
            if (!col || !lines.every(l => col.textContent.includes(l))) continue;
            if (col.textContent.length > 300) continue; // zu groß → nicht die Karte
            if (col.querySelector(".schmiede-selfbtns")) continue;
            // Discord zeigt die Buttons schon an (z.B. Vorschau) → nichts tun
            const existing = [...col.querySelectorAll("button")].map(b => b.textContent.trim());
            if (btns.every(b => existing.includes(b.label))) continue;

            const wrap = document.createElement("div");
            wrap.className = "schmiede-selfbtns";
            for (const b of btns) {
                const el = document.createElement("button");
                el.className = "schmiede-selfbtn";
                el.type = "button";
                el.textContent = b.label;
                el.title = b.url;
                el.addEventListener("click", e => {
                    e.preventDefault(); e.stopPropagation();
                    window.open(b.url, "_blank");
                });
                wrap.appendChild(el);
            }
            col.appendChild(wrap);
        }
    }

    /* ---------------------------------------------------------------- */
    /* Settings                                                         */
    /* ---------------------------------------------------------------- */

    getSettingsPanel() {
        const s = this.settings;
        const text = (id, name, note, placeholder = "") => ({ type: "text", id, name, note, value: s[id], placeholder });

        const panel = BdApi.UI.buildSettingsPanel({
            settings: [
                { type: "switch", id: "enabled", name: "Aktiv", note: "Rich Presence anzeigen", value: s.enabled },
                text("id", "Application ID", "Optional. Leer lassen = Standard-ID. Eigene ID nur nötig für eigene Bild-Assets.", DEFAULT_APP_ID),
                text("name", "Name", "Überschrift der Aktivität (z.B. Spielname). Leer = \"Statusschmiede\"."),
                {
                    type: "dropdown", id: "type", name: "Aktivitätstyp", value: Number(s.type),
                    options: [
                        { label: "Spielt", value: 0 },
                        { label: "Hört", value: 2 },
                        { label: "Schaut", value: 3 },
                        { label: "Tritt an in", value: 5 }
                    ]
                },
                {
                    type: "dropdown", id: "display", name: "Anzeige in der Mitgliederliste", value: Number(s.display),
                    options: [
                        { label: "Name", value: 0 },
                        { label: "State", value: 1 },
                        { label: "Details", value: 2 }
                    ]
                },
                {
                    type: "category", id: "text", name: "Texte", collapsible: true, shown: true,
                    settings: [
                        text("details", "Details", "Erste Zeile"),
                        text("detailsURL", "Details-Link", "Optional, https://…"),
                        text("state", "State", "Zweite Zeile"),
                        text("stateURL", "State-Link", "Optional, https://…"),
                        { type: "number", id: "partySize", name: "Party: aktuell", note: "z.B. 1 (0 = aus)", value: Number(s.partySize), min: 0 },
                        { type: "number", id: "partyMax", name: "Party: maximal", note: "z.B. 4", value: Number(s.partyMax), min: 0 }
                    ]
                },
                {
                    type: "category", id: "time", name: "Zeitstempel", collapsible: true, shown: false,
                    settings: [
                        {
                            type: "dropdown", id: "timestamps", name: "Zeitstempel", value: s.timestamps,
                            options: [
                                { label: "Keiner", value: "none" },
                                { label: "Seit Plugin-Start", value: "start" },
                                { label: "Lokale Uhrzeit (seit Mitternacht)", value: "local" },
                                { label: "Eigener", value: "custom" }
                            ]
                        },
                        text("customTimestamp", "Eigener Start", "Nur bei \"Eigener\". Format: 03.03.2025 17:30, 2025-03-03 17:30 oder 17:30"),
                        { type: "switch", id: "customTimestampEndEnabled", name: "Endzeit verwenden", note: "Zeigt einen Countdown statt verstrichener Zeit", value: s.customTimestampEndEnabled },
                        text("customTimestampEnd", "Eigenes Ende", "Gleiches Format wie oben")
                    ]
                },
                {
                    type: "category", id: "images", name: "Bilder", collapsible: true, shown: false,
                    settings: [
                        text("largeKey", "Großes Bild", "Asset-Name aus deiner App ODER direkte Bild-URL (https://…)"),
                        text("largeText", "Großes Bild: Tooltip", ""),
                        text("largeURL", "Großes Bild: Link", "Optional, https://…"),
                        text("smallKey", "Kleines Bild", "Asset-Name ODER Bild-URL"),
                        text("smallText", "Kleines Bild: Tooltip", ""),
                        text("smallURL", "Kleines Bild: Link", "Optional, https://…")
                    ]
                },
                {
                    type: "category", id: "buttons", name: "Buttons", collapsible: true, shown: false,
                    settings: [
                        text("button1Text", "Button 1: Text", "Max. 32 Zeichen"),
                        text("button1URL", "Button 1: Link", "https://…"),
                        text("button2Text", "Button 2: Text", "Max. 32 Zeichen"),
                        text("button2URL", "Button 2: Link", "https://…")
                    ]
                }
            ],
            onChange: (category, id, value) => {
                // ältere BD-Versionen rufen onChange(id, value) auf
                if (value === undefined) { value = id; id = category; }
                if (!(id in DEFAULTS)) return;
                this.settings[id] = value;
                if (["largeKey", "smallKey", "id"].includes(id)) this.assetCache.clear();
                if (id === "timestamps" && value === "start") this.startTime = Date.now();
                this.save();
                if (id === "enabled") this.refreshChatButtons();
                this.scheduleUpdate();
            }
        });
        return BdApi.React.createElement("div", { className: "schmiede-panel" }, panel);
    }
};
