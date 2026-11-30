/**
 * @name Titelschmiede
 * @author BeniB-aka-Rocky
 * @description Ersetzt den Text oben links in der Discord-Titelleiste (z.B. den Schriftzug eines Themes) durch deinen eigenen Text – mit Schriftart, Größe, Farbauswahl, Farbverlauf und Leuchten.
 * @version 1.3.1
 */

"use strict";

const PLUGIN = "Titelschmiede";
const MARK = "data-titelschmiede";

const DEFAULTS = {
    text: "⚒ Titelschmiede",
    useColor: false,     // false = Farbe vom Theme behalten
    color: "#23a55a",
    gradient: false,
    color2: "#5865f2",
    glow: false,
    uppercase: true,
    hidden: false,
    fullOpacity: true,   // Theme-Wasserzeichen ist sonst fast unsichtbar (nur beim Drüberfahren)
    font: "theme",       // Schriftart (siehe FONTS) oder "custom"
    customFont: "",
    fontSize: 12,        // px
    fontWeight: 700,
    letterSpacing: 6     // in 1/100 em
};

// Schriftarten: label, CSS-Wert, optional Google-Fonts-Name (wird online geladen)
const FONTS = [
    { id: "theme", label: "Theme-Schrift", css: "var(--font, inherit)" },
    { id: "gg", label: "gg sans (Discord)", css: "\"gg sans\", \"Noto Sans\", sans-serif" },
    { id: "arial", label: "Arial", css: "Arial, sans-serif" },
    { id: "segoe", label: "Segoe UI", css: "\"Segoe UI\", sans-serif" },
    { id: "verdana", label: "Verdana", css: "Verdana, sans-serif" },
    { id: "trebuchet", label: "Trebuchet MS", css: "\"Trebuchet MS\", sans-serif" },
    { id: "impact", label: "Impact", css: "Impact, sans-serif" },
    { id: "georgia", label: "Georgia", css: "Georgia, serif" },
    { id: "times", label: "Times New Roman", css: "\"Times New Roman\", serif" },
    { id: "consolas", label: "Consolas (Code)", css: "Consolas, \"Courier New\", monospace" },
    { id: "comic", label: "Comic Sans MS", css: "\"Comic Sans MS\", cursive" },
    { id: "orbitron", label: "Orbitron (online)", css: "Orbitron, sans-serif", google: "Orbitron:wght@400..900" },
    { id: "pressstart", label: "Press Start 2P – Pixel (online)", css: "\"Press Start 2P\", monospace", google: "Press+Start+2P" },
    { id: "bebas", label: "Bebas Neue (online)", css: "\"Bebas Neue\", sans-serif", google: "Bebas+Neue" },
    { id: "pacifico", label: "Pacifico – Schreibschrift (online)", css: "Pacifico, cursive", google: "Pacifico" },
    { id: "creepster", label: "Creepster – Horror (online)", css: "Creepster, cursive", google: "Creepster" },
    { id: "audiowide", label: "Audiowide (online)", css: "Audiowide, sans-serif", google: "Audiowide" },
    { id: "custom", label: "Eigene Schriftart…", css: "" }
];

const PRESETS = [
    "#ffffff", "#b5bac1", "#23a55a", "#57f287", "#00e5ff", "#5865f2",
    "#9b59b6", "#eb459e", "#ed4245", "#ff7a00", "#fee75c", "#000000"
];

module.exports = class Titelschmiede {
    constructor(meta) {
        this.meta = meta;
        this.settings = { ...DEFAULTS };
        this.found = null;
    }

    /* ---------------------------------------------------------------- */
    /* Lifecycle                                                        */
    /* ---------------------------------------------------------------- */

    start() {
        this.settings = { ...DEFAULTS, ...(BdApi.Data.load(PLUGIN, "settings") || {}) };
        if (this.settings.color === "") this.settings.color = DEFAULTS.color; // alte Version
        delete this.settings.maxWidth; // gibt es nicht mehr

        this.styleEl = document.createElement("style");
        this.styleEl.id = "titelschmiede-style";
        this.writeStyle();
        this.keepStyleLast();

        this.scan(true);
        let queued = false;
        this.observer = new MutationObserver(() => {
            if (queued) return;
            queued = true;
            setTimeout(() => { queued = false; this.scan(); this.keepStyleLast(); }, 400);
        });
        this.observer.observe(document.documentElement, { childList: true, subtree: true });
        this.interval = setInterval(() => this.scan(), 4000);
    }

    stop() {
        this.observer?.disconnect();
        clearInterval(this.interval);
        this.styleEl?.remove();
        this.unmarkAll();
    }

    save() {
        BdApi.Data.save(PLUGIN, "settings", this.settings);
    }

    // Unser Style muss NACH den Theme-Styles stehen, damit er gewinnt
    keepStyleLast() {
        if (!this.styleEl) return;
        if (document.documentElement.lastElementChild !== this.styleEl)
            document.documentElement.appendChild(this.styleEl);
    }

    unmarkAll() {
        document.querySelectorAll(`[${MARK}]`).forEach(el => el.removeAttribute(MARK));
    }

    /* ---------------------------------------------------------------- */
    /* Schriftzug finden                                                */
    /* ---------------------------------------------------------------- */

    pseudoText(el, which) {
        try {
            const cs = getComputedStyle(el, which);
            const c = cs.content;
            if (!c || c === "none" || c === "normal") return "";
            if (cs.display === "none" || cs.visibility === "hidden") return "";
            return c.replace(/^["']|["']$/g, "").replace(/\\"/g, '"');
        } catch { return ""; }
    }

    // Durchsucht alle Elemente, die oben im Fenster liegen, nach ::before/::after mit Text
    scan(force = false) {
        const marked = document.querySelectorAll(`[${MARK}]`);
        if (!force && marked.length) return;
        // Wenn nichts gefunden wurde, nur alle 15 Sekunden erneut komplett suchen
        if (!force && !marked.length && Date.now() - (this.lastScan || 0) < 15000) return;
        this.lastScan = Date.now();
        this.unmarkAll();

        // 1) Wasserzeichen in der Titelleiste (z.B. BasicBackground: ::after mit SVG-Maske statt Text)
        const titleEls = document.querySelectorAll('[class^="bar_"] > [class*="title_"], [class*=" bar_"] > [class*="title_"], [class*="titleBar"] [class*="title_"], [class*="wordmark"]');
        for (const el of titleEls) {
            if (el.getBoundingClientRect().top > 60) continue;
            for (const which of ["::after", "::before"]) {
                let cs;
                try { cs = getComputedStyle(el, which); } catch { continue; }
                const mask = cs.webkitMaskImage || cs.maskImage || "none";
                const hasContent = cs.content && cs.content !== "none" && cs.content !== "normal";
                if (hasContent && (mask !== "none" || /[A-Za-z]{3,}/.test(cs.content))) {
                    el.setAttribute(MARK, which === "::before" ? "before" : "after");
                    this.found = mask !== "none" ? "Theme-Wasserzeichen (Bild)" : cs.content.replace(/^["']|["']$/g, "");
                    this.updateStatus?.();
                    return;
                }
            }
        }

        // 2) Allgemeine Suche nach Text in ::before/::after oben im Fenster
        const hits = [];
        const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT, {
            acceptNode: el => {
                if (el === this.styleEl || el.tagName === "STYLE" || el.tagName === "SCRIPT" || el.tagName === "svg") return NodeFilter.FILTER_REJECT;
                if (el.closest?.(".titelschmiede-panel")) return NodeFilter.FILTER_REJECT;
                const r = el.getBoundingClientRect();
                // Elemente weit unten samt Inhalt überspringen (schneller)
                if (r.top > 250 && r.height < window.innerHeight - 50) return NodeFilter.FILTER_REJECT;
                return NodeFilter.FILTER_ACCEPT;
            }
        });

        let count = 0;
        while (walker.nextNode() && count < 8000) {
            count++;
            const el = walker.currentNode;
            for (const which of ["::before", "::after"]) {
                const t = this.pseudoText(el, which);
                if (!/[A-Za-zÄÖÜäöü]{3,}/.test(t)) continue;
                if (/^(attr|counter|url)\(/.test(t)) continue;
                hits.push({ el, which, text: t });
            }
        }

        // Wahrscheinlichster Kandidat: enthält "by"/Theme-Wörter, sonst der längste
        hits.sort((a, b) => {
            const score = h => (/\bby\b|theme|background|discord/i.test(h.text) ? 1000 : 0) + h.text.length;
            return score(b) - score(a);
        });
        const best = hits[0];
        this.found = best ? best.text : null;
        if (best) best.el.setAttribute(MARK, best.which === "::before" ? "before" : "after");
        this.updateStatus?.();
    }

    /* ---------------------------------------------------------------- */
    /* CSS                                                              */
    /* ---------------------------------------------------------------- */

    cssString(str) {
        return '"' + String(str).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\A ") + '"';
    }

    textCss() {
        const s = this.settings;
        const parts = [];
        parts.push(s.hidden ? `content: "" !important; display: none !important;` : `content: ${this.cssString(s.text)} !important;`);
        // Bild-Masken vom Theme entfernen, damit echter Text sichtbar wird
        parts.push("-webkit-mask: none !important; mask: none !important; -webkit-mask-image: none !important; mask-image: none !important;");
        parts.push("width: auto !important; height: auto !important; min-width: 0 !important; white-space: nowrap !important; overflow: visible !important;");
        parts.push(`font-size: ${Number(s.fontSize) || 12}px !important; font-weight: ${Number(s.fontWeight) || 700} !important; letter-spacing: ${(Number(s.letterSpacing) || 0) / 100}em !important; line-height: 1.2 !important; font-family: ${this.fontCss()} !important;`);
        // Breite richtet sich automatisch nach dem Text
        parts.push("max-width: none !important; text-overflow: clip !important;");
        if (s.fullOpacity) parts.push("opacity: 1 !important;");
        if (!s.useColor) parts.push("background: none !important; color: rgb(var(--textbrightest, 255, 255, 255)) !important; -webkit-text-fill-color: currentColor !important;");
        if (!s.uppercase) parts.push("text-transform: none !important;");
        if (s.useColor) {
            if (s.gradient) {
                parts.push(`background: linear-gradient(90deg, ${s.color}, ${s.color2}) !important;`);
                parts.push("-webkit-background-clip: text !important; background-clip: text !important;");
                parts.push("-webkit-text-fill-color: transparent !important; color: transparent !important;");
            } else {
                parts.push(`color: ${s.color} !important; -webkit-text-fill-color: ${s.color} !important;`);
                parts.push("background: none !important;");
            }
        }
        if (s.glow) {
            const g = s.useColor ? s.color : "currentColor";
            parts.push(s.gradient && s.useColor
                ? `filter: drop-shadow(0 0 4px ${s.color}) !important;`
                : `text-shadow: 0 0 6px ${g}, 0 0 12px ${g} !important;`);
        }
        return parts.join(" ");
    }

    fontCss() {
        const s = this.settings;
        if (s.font === "custom") {
            const f = (s.customFont || "").trim().replace(/[;{}]/g, "");
            return f ? `"${f.replace(/"/g, "")}", var(--font, inherit)` : "var(--font, inherit)";
        }
        return (FONTS.find(f => f.id === s.font) || FONTS[0]).css;
    }

    fontImport() {
        const f = FONTS.find(f => f.id === this.settings.font);
        return f?.google ? `@import url("https://fonts.googleapis.com/css2?family=${f.google}&display=swap");\n` : "";
    }

    writeStyle() {
        if (!this.styleEl) return;
        // :not(#id)-Ketten erhöhen die Spezifität stark → schlägt auch !important-Regeln vom Theme
        const boost = ":not(#ts-x1):not(#ts-x2):not(#ts-x3)";
        const sel = w => `html body [${MARK}="${w}"]${boost}::${w}, html[${MARK}="${w}"]${boost}::${w}, body[${MARK}="${w}"]${boost}::${w}`;
        this.styleEl.textContent = `${this.fontImport()}
${sel("before")}, ${sel("after")} { ${this.textCss()} }
/* Das Element selbst darf den Text nicht abschneiden */
html body [${MARK}]${boost} { overflow: visible !important; }
html body [${MARK}]${boost}:hover::before, html body [${MARK}]${boost}:hover::after { opacity: 1 !important; }

/* Einstellungsfenster nicht durchsichtig */
[role="dialog"]:has(.titelschmiede-panel), .bd-addon-modal:has(.titelschmiede-panel),
[role="dialog"]:has(.titelschmiede-panel) > *, .bd-addon-modal:has(.titelschmiede-panel) > * {
    background: #1e1f22 !important; background-image: none !important; backdrop-filter: none !important;
}

.titelschmiede-panel { color: #dbdee1; font-size: 14px; display: flex; flex-direction: column; gap: 18px; padding-bottom: 8px; }
.titelschmiede-panel .ts-row { display: flex; flex-direction: column; gap: 6px; }
.titelschmiede-panel .ts-label { font-weight: 600; font-size: 15px; color: #f2f3f5; }
.titelschmiede-panel .ts-note { font-size: 12.5px; color: #949ba4; }
.titelschmiede-panel input[type="text"] {
    background: #2b2d31 !important; color: #f2f3f5; border: 1px solid #3f4147; border-radius: 8px;
    padding: 9px 11px; font-size: 14px; outline: none; font-family: inherit;
}
.titelschmiede-panel input[type="text"]:focus { border-color: #5865f2; }
.titelschmiede-panel .ts-switch { display: flex; align-items: center; justify-content: space-between; gap: 12px; cursor: pointer; }
.titelschmiede-panel .ts-toggle { position: relative; width: 42px; height: 24px; flex-shrink: 0; border-radius: 12px; background: #4e5058; transition: background .15s; }
.titelschmiede-panel .ts-toggle::after { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; transition: left .15s; }
.titelschmiede-panel .ts-switch.on .ts-toggle { background: #23a55a; }
.titelschmiede-panel .ts-switch.on .ts-toggle::after { left: 21px; }
.titelschmiede-panel .ts-colors { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.titelschmiede-panel .ts-swatches { display: grid; grid-template-columns: repeat(12, 22px); gap: 6px; }
.titelschmiede-panel .ts-swatch { width: 22px; height: 22px; border-radius: 6px; cursor: pointer; border: 2px solid #3f4147; box-sizing: border-box; transition: transform .1s; }
.titelschmiede-panel .ts-swatch:hover { transform: scale(1.15); }
.titelschmiede-panel .ts-swatch.sel { border-color: #fff; }
.titelschmiede-panel input[type="color"] { width: 44px; height: 32px; border: none; border-radius: 8px; padding: 0; background: none; cursor: pointer; }
.titelschmiede-panel input[type="color"]::-webkit-color-swatch-wrapper { padding: 0; }
.titelschmiede-panel input[type="color"]::-webkit-color-swatch { border: 2px solid #3f4147; border-radius: 8px; }
.titelschmiede-panel .ts-hex { width: 90px; font-family: monospace !important; }
.titelschmiede-panel select {
    background: #2b2d31; color: #f2f3f5; border: 1px solid #3f4147; border-radius: 8px;
    padding: 9px 11px; font-size: 14px; outline: none; font-family: inherit; cursor: pointer;
}
.titelschmiede-panel select option { background: #2b2d31; color: #f2f3f5; }
.titelschmiede-panel .ts-range { display: flex; align-items: center; gap: 12px; }
.titelschmiede-panel .ts-range input[type="range"] { flex: 1; accent-color: #5865f2; cursor: pointer; }
.titelschmiede-panel .ts-range .ts-val { min-width: 74px; text-align: right; font-family: monospace; color: #b5bac1; font-size: 13px; }
.titelschmiede-panel .ts-preview {
    background: #111214; border: 1px solid #3f4147; border-radius: 10px; padding: 14px 16px;
    font-size: 13px; font-weight: 700; letter-spacing: .06em; min-height: 18px;
}
.titelschmiede-panel .ts-sub { display: flex; flex-direction: column; gap: 14px; padding-left: 12px; border-left: 2px solid #3f4147; }
.titelschmiede-panel .ts-sub.off { opacity: .45; pointer-events: none; }
.titelschmiede-panel .ts-status { display: flex; align-items: center; justify-content: space-between; gap: 10px; background: #2b2d31; border-radius: 8px; padding: 10px 12px; font-size: 12.5px; }
.titelschmiede-panel .ts-btn { background: #5865f2; color: #fff; border: none; border-radius: 6px; padding: 7px 12px; cursor: pointer; font-family: inherit; font-size: 13px; font-weight: 500; white-space: nowrap; }
.titelschmiede-panel .ts-btn:hover { background: #4752c4; }
.titelschmiede-panel hr { border: none; border-top: 1px solid #3f4147; margin: 0; }
`;
    }

    apply() {
        this.save();
        this.writeStyle();
        this.keepStyleLast();
        this.updatePreview?.();
    }

    /* ---------------------------------------------------------------- */
    /* Einstellungen (eigenes Panel mit Farbauswahl)                    */
    /* ---------------------------------------------------------------- */

    getSettingsPanel() {
        const s = this.settings;
        const h = (tag, props = {}, ...kids) => {
            const el = document.createElement(tag);
            for (const [k, v] of Object.entries(props)) {
                if (k === "class") el.className = v;
                else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
                else el.setAttribute(k, v);
            }
            for (const kid of kids.flat()) if (kid != null) el.append(kid);
            return el;
        };

        const sw = (key, label, note, after) => {
            const row = h("div", { class: "ts-switch" + (s[key] ? " on" : "") },
                h("div", { class: "ts-row" }, h("div", { class: "ts-label" }, label), note ? h("div", { class: "ts-note" }, note) : null),
                h("div", { class: "ts-toggle" }));
            row.addEventListener("click", () => {
                s[key] = !s[key];
                row.classList.toggle("on", s[key]);
                after?.();
                this.apply();
            });
            return row;
        };

        const colorPicker = (key, label) => {
            const picker = h("input", { type: "color", value: s[key] });
            const hex = h("input", { type: "text", class: "ts-hex", value: s[key], maxlength: "7" });
            const swatches = h("div", { class: "ts-swatches" });
            const set = (val, from) => {
                if (!/^#[0-9a-f]{6}$/i.test(val)) return;
                s[key] = val.toLowerCase();
                if (from !== "picker") picker.value = s[key];
                if (from !== "hex") hex.value = s[key];
                swatches.querySelectorAll(".ts-swatch").forEach(x => x.classList.toggle("sel", x.dataset.c === s[key]));
                this.apply();
            };
            for (const c of PRESETS) {
                const b = h("div", { class: "ts-swatch" + (c === s[key] ? " sel" : ""), title: c });
                b.dataset.c = c;
                b.style.background = c;
                b.addEventListener("click", () => set(c));
                swatches.append(b);
            }
            picker.addEventListener("input", () => set(picker.value, "picker"));
            hex.addEventListener("input", () => {
                let v = hex.value.trim();
                if (!v.startsWith("#")) v = "#" + v;
                set(v, "hex");
            });
            return h("div", { class: "ts-row" },
                h("div", { class: "ts-label" }, label),
                h("div", { class: "ts-colors" }, picker, hex),
                swatches);
        };

        // Vorschau
        const preview = h("div", { class: "ts-preview" });
        this.updatePreview = () => {
            preview.textContent = s.hidden ? "(ausgeblendet)" : s.text;
            preview.style.cssText = "";
            preview.style.textTransform = s.uppercase ? "uppercase" : "none";
            preview.style.fontFamily = this.fontCss();
            preview.style.fontSize = (Number(s.fontSize) || 12) + "px";
            preview.style.fontWeight = Number(s.fontWeight) || 700;
            preview.style.letterSpacing = (Number(s.letterSpacing) || 0) / 100 + "em";
            preview.style.whiteSpace = "nowrap";

            if (s.useColor && s.gradient) {
                preview.style.background = `#111214`;
                preview.style.backgroundImage = `linear-gradient(90deg, ${s.color}, ${s.color2})`;
                preview.style.webkitBackgroundClip = "text";
                preview.style.backgroundClip = "text";
                preview.style.webkitTextFillColor = "transparent";
            } else {
                preview.style.color = s.useColor ? s.color : "#b5bac1";
            }
            if (s.glow) {
                const g = s.useColor ? s.color : "#b5bac1";
                if (s.useColor && s.gradient) preview.style.filter = `drop-shadow(0 0 4px ${g})`;
                else preview.style.textShadow = `0 0 6px ${g}, 0 0 12px ${g}`;
            }
        };
        const previewWrap = h("div", { style: "background:#111214;border-radius:10px" }, preview);

        // Status
        const statusText = h("span");
        this.updateStatus = () => {
            statusText.textContent = this.found
                ? `✅ Gefunden: „${this.found.length > 40 ? this.found.slice(0, 40) + "…" : this.found}“`
                : "⚠️ Kein Theme-Schriftzug gefunden";
        };
        this.updateStatus();

        // Text-Feld
        const range = (key, label, note, min, max, step, fmt) => {
            const input = h("input", { type: "range", min, max, step, value: s[key] });
            const val = h("span", { class: "ts-val" }, fmt(s[key]));
            input.addEventListener("input", () => {
                s[key] = Number(input.value);
                val.textContent = fmt(s[key]);
                this.apply();
            });
            return h("div", { class: "ts-row" },
                h("div", { class: "ts-label" }, label),
                note ? h("div", { class: "ts-note" }, note) : null,
                h("div", { class: "ts-range" }, input, val));
        };

        // Schriftart-Auswahl
        const fontSelect = h("select");
        for (const f of FONTS) {
            const o = h("option", { value: f.id }, f.label);
            if (f.css) o.style.fontFamily = f.css;
            if (f.id === s.font) o.selected = true;
            fontSelect.append(o);
        }
        const customFontInput = h("input", { type: "text", value: s.customFont, placeholder: "z.B. Bahnschrift, Calibri, Lucida Console" });
        const customFontRow = h("div", { class: "ts-row", style: s.font === "custom" ? "" : "display:none" },
            h("div", { class: "ts-note" }, "Name einer Schriftart, die auf deinem PC installiert ist"), customFontInput);
        fontSelect.addEventListener("change", () => {
            s.font = fontSelect.value;
            customFontRow.style.display = s.font === "custom" ? "" : "none";
            this.apply();
        });
        customFontInput.addEventListener("input", () => { s.customFont = customFontInput.value; this.apply(); });

        const fontBox = h("div", { class: "ts-row" },
            h("div", { class: "ts-label" }, "Schriftart"),
            h("div", { class: "ts-note" }, "„online“ = wird aus dem Internet geladen"),
            fontSelect, customFontRow);

        const weightNames = { 300: "Dünn", 400: "Normal", 500: "Mittel", 600: "Halbfett", 700: "Fett", 800: "Extrafett", 900: "Schwarz" };

        const textInput = h("input", { type: "text", value: s.text, placeholder: "Mein Discord" });
        textInput.addEventListener("input", () => { s.text = textInput.value; this.apply(); });

        // Farb-Bereich
        const color2Box = h("div", { class: "ts-sub" + (s.gradient ? "" : " off") }, colorPicker("color2", "Zweite Farbe (Verlauf)"));
        const colorBox = h("div", { class: "ts-sub" + (s.useColor ? "" : " off") },
            colorPicker("color", "Farbe"),
            sw("gradient", "Farbverlauf", "Von der ersten zur zweiten Farbe", () => color2Box.classList.toggle("off", !s.gradient)),
            color2Box);

        const panel = h("div", { class: "titelschmiede-panel" },
            h("div", { class: "ts-status" }, statusText,
                h("button", { class: "ts-btn", onclick: () => { this.scan(true); this.apply(); } }, "Neu suchen")),
            h("div", { class: "ts-row" }, h("div", { class: "ts-label" }, "Vorschau"), previewWrap),
            h("div", { class: "ts-row" }, h("div", { class: "ts-label" }, "Text"), h("div", { class: "ts-note" }, "Was oben links stehen soll"), textInput),
            sw("uppercase", "Großbuchstaben", "Alles groß schreiben, wie im Theme"),
            sw("hidden", "Ausblenden", "Text oben links komplett entfernen"),
            sw("fullOpacity", "Immer gut sichtbar", "Aus = blass wie beim Theme, erst beim Drüberfahren hell"),
            h("hr"),
            fontBox,
            range("fontSize", "Schriftgröße", null, 8, 28, 1, v => v + " px"),
            range("fontWeight", "Schriftdicke", null, 300, 900, 100, v => weightNames[v] || v),
            range("letterSpacing", "Buchstabenabstand", null, -10, 50, 1, v => (v / 100).toFixed(2) + " em"),

            h("hr"),
            sw("useColor", "Eigene Farbe", "Aus = Farbe vom Theme behalten", () => colorBox.classList.toggle("off", !s.useColor)),
            colorBox,
            sw("glow", "Leuchten", "Leuchteffekt um den Text")
        );
        this.updatePreview();
        return panel;
    }
};