import { BASE_ELO } from "./elo.js";
import { escapeHtml } from "./ui.js";

const LINE_COLORS = [
    "#37003c",
    "#00a86b",
    "#e11d48",
    "#2563eb",
    "#d97706",
    "#7c3aed",
    "#0891b2",
    "#65a30d",
    "#db2777",
];

function computeEloYAxis(values) {
    const rawMin = values.length > 0 ? Math.min(...values) : BASE_ELO - 50;
    const rawMax = values.length > 0 ? Math.max(...values) : BASE_ELO + 50;
    let minY = Math.floor((rawMin - 15) / 25) * 25;
    let maxY = Math.ceil((rawMax + 15) / 25) * 25;
    while (maxY - minY < 100) {
        minY -= 25;
        maxY += 25;
    }
    const yTicks = [0, 1, 2, 3, 4].map(i => Math.round(minY + (i * (maxY - minY)) / 4));
    return { minY, maxY, yTicks };
}

/**
 * Renderiza um gráfico SVG interativo da evolução do Elo ao longo das partidas.
 */
export function renderEvolutionChart(container, rankingHistory, currentRanking) {
    if (!container) return;

    const rankedPlayers = Object.values(currentRanking).sort((a, b) => a.position - b.position);

    if (rankingHistory.length < 2 || rankedPlayers.length === 0) {
        container.innerHTML = `
            <div class="chart-empty">
                <p>Jogue pelo menos 2 partidas na temporada selecionada para visualizar a evolução do Elo.</p>
            </div>
        `;
        return;
    }

    const activePlayers = new Set(rankedPlayers.slice(0, 6).map(p => p.name));
    const colorMap = new Map();
    rankedPlayers.forEach((p, idx) => {
        colorMap.set(p.name, LINE_COLORS[idx % LINE_COLORS.length]);
    });

    const allValues = [];
    for (const snap of rankingHistory) {
        for (const player of rankedPlayers) {
            const entry = snap.rank[player.name];
            if (entry && entry.matches > 0 && Number.isFinite(entry.roundedElo)) {
                allValues.push(entry.roundedElo);
            }
        }
    }

    const { minY, maxY, yTicks } = computeEloYAxis(allValues);

    function draw() {
        const width = 760;
        const height = 280;
        const pad = { top: 20, right: 24, bottom: 44, left: 50 };
        const plotW = width - pad.left - pad.right;
        const plotH = height - pad.top - pad.bottom;

        const xCount = rankingHistory.length;
        const xScale = idx => pad.left + (xCount > 1 ? (idx / (xCount - 1)) * plotW : plotW / 2);
        const yScale = elo => pad.top + plotH - ((elo - minY) / (maxY - minY)) * plotH;

        const gridLines = yTicks
            .map(tick => {
                const y = yScale(tick);
                return `
                    <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" class="chart-grid" />
                    <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" class="chart-axis-label">${tick}</text>
                `;
            })
            .join("");

        const baselineSvg =
            BASE_ELO >= minY && BASE_ELO <= maxY
                ? `<line x1="${pad.left}" y1="${yScale(BASE_ELO)}" x2="${width - pad.right}" y2="${yScale(BASE_ELO)}" class="chart-baseline" />`
                : "";

        const xLabelStep = Math.max(1, Math.ceil(xCount / 5));
        let lastLabelX = -Infinity;
        const xLabels = rankingHistory
            .map((snap, idx) => {
                const x = xScale(idx);
                const isLast = idx === xCount - 1;
                const isRegular = idx === 0 || idx % xLabelStep === 0;
                if (!isLast && !isRegular) return "";
                if (!isLast && xScale(xCount - 1) - x < 68) return "";
                if (x - lastLabelX < 62) return "";
                lastLabelX = x;
                const shortDate = snap.displayDate.slice(0, 5) + "/" + snap.displayDate.slice(8);
                return `<text x="${x}" y="${height - 12}" text-anchor="middle" class="chart-axis-label">${escapeHtml(shortDate)}</text>`;
            })
            .join("");

        const seriesSvg = rankedPlayers
            .filter(p => activePlayers.has(p.name))
            .map(player => {
                const color = colorMap.get(player.name);
                const points = [];

                rankingHistory.forEach((snap, idx) => {
                    const entry = snap.rank[player.name];
                    if (entry && entry.matches > 0) {
                        points.push({
                            x: xScale(idx),
                            y: yScale(entry.roundedElo),
                            elo: entry.roundedElo,
                            pos: entry.position,
                            date: snap.displayDate,
                        });
                    }
                });

                if (points.length === 0) return "";

                const pathD = points
                    .map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
                    .join(" ");

                const dots = points
                    .map(
                        pt => `
                        <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4" fill="${color}" class="chart-dot">
                            <title>${escapeHtml(player.name)} • ${pt.date}: ${pt.elo} Elo (${pt.pos}º lugar)</title>
                        </circle>`
                    )
                    .join("");

                return `
                    <path d="${pathD}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
                    ${dots}
                `;
            })
            .join("");

        const chipsHtml = rankedPlayers
            .map(player => {
                const color = colorMap.get(player.name);
                const isActive = activePlayers.has(player.name);
                return `
                    <button type="button"
                        class="chart-chip ${isActive ? "is-active" : ""}"
                        data-player="${escapeHtml(player.name)}"
                        aria-pressed="${isActive}"
                        style="--chip-color: ${color}">
                        <span class="chart-chip-dot" aria-hidden="true"></span>
                        ${escapeHtml(player.name)}
                    </button>
                `;
            })
            .join("");

        container.innerHTML = `
            <div class="chart-chips" role="group" aria-label="Filtrar jogadores no gráfico">
                ${chipsHtml}
            </div>
            <div class="chart-svg-wrap">
                <svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img" aria-label="Gráfico de evolução do Elo dos jogadores">
                    ${gridLines}
                    ${baselineSvg}
                    ${xLabels}
                    ${seriesSvg}
                </svg>
            </div>
        `;

        container.querySelectorAll(".chart-chip").forEach(btn => {
            btn.addEventListener("click", () => {
                const name = btn.dataset.player;
                if (activePlayers.has(name)) {
                    if (activePlayers.size > 1) activePlayers.delete(name);
                } else {
                    activePlayers.add(name);
                }
                draw();
            });
        });
    }

    draw();
}

/**
 * Gera o HTML do gráfico SVG individual da evolução do Elo para o perfil do jogador.
 * @param {object} player
 * @returns {string}
 */
export function buildPlayerEvolutionChartHtml(player) {
    const matchLog = player?.matchLog ?? [];

    if (matchLog.length < 2) {
        return `
            <div class="chart-empty chart-empty--compact">
                <p>Jogue pelo menos 2 partidas para visualizar a evolução do Elo.</p>
            </div>
        `;
    }

    const { minY, maxY, yTicks } = computeEloYAxis(matchLog.map(m => m.roundedAfter));

    const width = 720;
    const height = 220;
    const pad = { top: 18, right: 24, bottom: 38, left: 48 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const bottomY = pad.top + plotH;

    const xCount = matchLog.length;
    const xScale = idx => pad.left + (idx / (xCount - 1)) * plotW;
    const yScale = elo => pad.top + plotH - ((elo - minY) / (maxY - minY)) * plotH;

    const gridLines = yTicks
        .map(tick => {
            const y = yScale(tick);
            return `
                <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" class="chart-grid" />
                <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" class="chart-axis-label">${tick}</text>
            `;
        })
        .join("");

    const baselineSvg =
        BASE_ELO >= minY && BASE_ELO <= maxY
            ? `<line x1="${pad.left}" y1="${yScale(BASE_ELO)}" x2="${width - pad.right}" y2="${yScale(BASE_ELO)}" class="chart-baseline" />`
            : "";

    const xLabelStep = Math.max(1, Math.ceil(xCount / 5));
    let lastLabelX = -Infinity;
    const xLabels = matchLog
        .map((m, idx) => {
            const x = xScale(idx);
            const isLast = idx === xCount - 1;
            const isRegular = idx === 0 || idx % xLabelStep === 0;
            if (!isLast && !isRegular) return "";
            if (!isLast && xScale(xCount - 1) - x < 68) return "";
            if (x - lastLabelX < 62) return "";
            lastLabelX = x;
            const shortDate = m.date.slice(0, 5) + "/" + m.date.slice(8);
            return `<text x="${x}" y="${height - 10}" text-anchor="middle" class="chart-axis-label">${escapeHtml(shortDate)}</text>`;
        })
        .join("");

    const points = matchLog.map((m, idx) => ({
        x: xScale(idx),
        y: yScale(m.roundedAfter),
        match: m,
    }));

    const linePathD = points
        .map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
        .join(" ");

    const areaPathD = `${linePathD} L${points[points.length - 1].x.toFixed(1)},${bottomY.toFixed(1)} L${points[0].x.toFixed(1)},${bottomY.toFixed(1)} Z`;

    const dots = points
        .map(pt => {
            const m = pt.match;
            const deltaLabel = m.isPlacement
                ? "estreia"
                : m.roundedDelta > 0
                  ? `+${m.roundedDelta}`
                  : `${m.roundedDelta}`;
            const label = `${m.date}: ${m.roundedAfter} Elo (${deltaLabel}) • ${m.position}º lugar`;
            return `
                <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4.5"
                    fill="#37003c" stroke="#ffffff" stroke-width="1.5"
                    class="chart-dot"
                    data-open-match="${m.matchId}"
                    tabindex="0" role="button"
                    aria-label="Abrir partida de ${escapeHtml(label)}">
                    <title>${escapeHtml(label)}</title>
                </circle>
            `;
        })
        .join("");

    return `
        <div class="chart-svg-wrap">
            <svg viewBox="0 0 ${width} ${height}" class="chart-svg profile-chart-svg" role="img" aria-label="Gráfico de evolução do Elo de ${escapeHtml(player.name)}">
                <defs>
                    <linearGradient id="profile-elo-grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#37003c" stop-opacity="0.18" />
                        <stop offset="100%" stop-color="#37003c" stop-opacity="0.01" />
                    </linearGradient>
                </defs>
                ${gridLines}
                ${baselineSvg}
                ${xLabels}
                <path d="${areaPathD}" fill="url(#profile-elo-grad)" />
                <path d="${linePathD}" fill="none" stroke="#37003c" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
                ${dots}
            </svg>
        </div>
    `;
}
