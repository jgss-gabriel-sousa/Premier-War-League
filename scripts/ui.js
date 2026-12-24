import { ARMY_COLORS, getFallbackAvatarDataUri, getPlayerPhotos } from "../data/players.js";

export function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

export function getPrimaryAvatar(name) {
    const photos = getPlayerPhotos(name);
    return photos[0] ?? getFallbackAvatarDataUri(name);
}

export function renderArmyColorBadge(colorName) {
    const color = ARMY_COLORS[colorName];
    if (!color) {
        return `<span class="color-badge">${escapeHtml(colorName)}</span>`;
    }
    return `<span class="color-badge"><span class="color-dot" style="background:${color.hex};border-color:${color.border}" aria-hidden="true"></span>${escapeHtml(colorName)}</span>`;
}

export function formatEloDelta(delta, isPlacement = false, avgOpponentElo = null) {
    if (isPlacement) {
        const title =
            avgOpponentElo !== null
                ? `Elo inicial definido na estreia (média dos oponentes: ${avgOpponentElo})`
                : "Elo inicial definido na estreia";
        return `<span class="elo-delta elo-delta--init" title="${escapeHtml(title)}">estreia</span>`;
    }
    if (delta > 0) {
        return `<span class="elo-delta elo-delta--pos">+${delta}</span>`;
    }
    if (delta < 0) {
        return `<span class="elo-delta elo-delta--neg">${delta}</span>`;
    }
    return `<span class="elo-delta elo-delta--neutral">0</span>`;
}

export function renderFormBadges(recentForm = []) {
    const lastFive = recentForm.slice(-5);
    if (lastFive.length === 0) return `<span class="muted">—</span>`;

    const labels = {
        W: { text: "V", title: "Vitória", cls: "form-win" },
        P: { text: "P", title: "Pódio (2º/3º)", cls: "form-podium" },
        L: { text: "D", title: "Fora do pódio", cls: "form-loss" },
    };

    return `<div class="form-badges" aria-label="Forma recente">${lastFive
        .map(code => {
            const info = labels[code] ?? labels.L;
            return `<span class="form-badge ${info.cls}" title="${info.title}">${info.text}</span>`;
        })
        .join("")}</div>`;
}

let dialogEl = null;

function ensureDialog() {
    if (dialogEl) return dialogEl;
    dialogEl = document.querySelector("#app-modal");
    if (!dialogEl) {
        dialogEl = document.createElement("dialog");
        dialogEl.id = "app-modal";
        dialogEl.className = "app-modal";
        document.body.appendChild(dialogEl);
    }

    dialogEl.addEventListener("click", event => {
        if (event.target === dialogEl) {
            dialogEl.close();
        }
    });

    return dialogEl;
}

export function openModal({ title, bodyHtml, size = "md", onRender, onBack = null, backLabel = "Voltar" }) {
    const dialog = ensureDialog();
    const backBtnHtml =
        typeof onBack === "function"
            ? `<button type="button" class="modal-back" aria-label="Voltar para ${escapeHtml(backLabel)}" title="Voltar para ${escapeHtml(backLabel)}">&#8592; ${escapeHtml(backLabel)}</button>`
            : "";

    dialog.className = `app-modal app-modal--${size}`;
    dialog.innerHTML = `
        <div class="modal-surface">
            <header class="modal-header">
                <div class="modal-header-left">
                    ${backBtnHtml}
                    <h2 class="modal-title">${escapeHtml(title)}</h2>
                </div>
                <button type="button" class="modal-close" aria-label="Fechar janela">&times;</button>
            </header>
            <div class="modal-body">${bodyHtml}</div>
        </div>
    `;

    dialog.querySelector(".modal-close").addEventListener("click", () => dialog.close());
    if (typeof onBack === "function") {
        dialog.querySelector(".modal-back").addEventListener("click", onBack);
    }

    if (!dialog.open) {
        dialog.showModal();
    }

    if (typeof onRender === "function") {
        onRender(dialog);
    }
}

export function closeModal() {
    if (dialogEl && dialogEl.open) {
        dialogEl.close();
    }
}

let lightboxEl = null;

function ensureLightboxDialog() {
    if (lightboxEl) return lightboxEl;
    lightboxEl = document.querySelector("#photo-lightbox");
    if (!lightboxEl) {
        lightboxEl = document.createElement("dialog");
        lightboxEl.id = "photo-lightbox";
        lightboxEl.className = "photo-lightbox";
        document.body.appendChild(lightboxEl);
    }

    lightboxEl.addEventListener("click", event => {
        if (event.target === lightboxEl || event.target.classList.contains("lightbox-stage")) {
            lightboxEl.close();
        }
    });

    return lightboxEl;
}

/**
 * Abre uma imagem (ou galeria) ampliada em um lightbox nativo (<dialog>).
 * @param {{ images?: string[], startIndex?: number, title?: string }} options
 */
export function openImageLightbox({ images = [], startIndex = 0, title = "" } = {}) {
    if (!images || images.length === 0) return;

    const lightbox = ensureLightboxDialog();
    let currentIndex = Math.max(0, Math.min(startIndex, images.length - 1));
    const hasMany = images.length > 1;

    const getCaption = idx => (hasMany ? `${title} • ${idx + 1} / ${images.length}` : title);

    lightbox.setAttribute("aria-label", title ? `Foto ampliada de ${title}` : "Foto ampliada");
    lightbox.innerHTML = `
        <div class="lightbox-stage">
            <button type="button" class="lightbox-close" aria-label="Fechar imagem ampliada">&times;</button>
            ${hasMany ? '<button type="button" class="lightbox-nav prev" aria-label="Foto anterior">&#8249;</button>' : ""}
            <figure class="lightbox-figure">
                <img class="lightbox-img" src="${escapeHtml(images[currentIndex])}" alt="${escapeHtml(getCaption(currentIndex))}">
                ${title ? `<figcaption class="lightbox-caption">${escapeHtml(getCaption(currentIndex))}</figcaption>` : ""}
            </figure>
            ${hasMany ? '<button type="button" class="lightbox-nav next" aria-label="Próxima foto">&#8250;</button>' : ""}
        </div>
    `;

    const imgEl = lightbox.querySelector(".lightbox-img");
    const captionEl = lightbox.querySelector(".lightbox-caption");

    const update = () => {
        const caption = getCaption(currentIndex);
        imgEl.src = images[currentIndex];
        imgEl.alt = caption;
        if (captionEl) captionEl.textContent = caption;
    };

    const goPrev = () => {
        currentIndex = (currentIndex - 1 + images.length) % images.length;
        update();
    };

    const goNext = () => {
        currentIndex = (currentIndex + 1) % images.length;
        update();
    };

    lightbox.querySelector(".lightbox-close").addEventListener("click", () => lightbox.close());

    if (hasMany) {
        lightbox.querySelector(".lightbox-nav.prev").addEventListener("click", goPrev);
        lightbox.querySelector(".lightbox-nav.next").addEventListener("click", goNext);
    }

    lightbox.onkeydown = event => {
        if (!hasMany) return;
        if (event.key === "ArrowLeft") {
            event.preventDefault();
            goPrev();
        } else if (event.key === "ArrowRight") {
            event.preventDefault();
            goNext();
        }
    };

    if (!lightbox.open) {
        lightbox.showModal();
    }
}
