import { renderEvolutionChart } from "./scripts/chart.js";
import { openMatchModal, renderMatchesList } from "./scripts/lastResults.js";
import { sortRankingList } from "./scripts/orderRanking.js";
import { processMatches } from "./scripts/processMatches.js";
import { openPlayerProfile } from "./scripts/profiles.js";
import { computeRanking } from "./scripts/ranking.js";
import { escapeHtml, getPrimaryAvatar, openModal, renderFormBadges } from "./scripts/ui.js";

const processedMatches = processMatches();

const state = {
    season: "all",
    sortBy: "position",
    sortDir: "asc",
    currentRanking: {},
    matchEloById: {},
};

const elements = {
    table: document.querySelector("#main-table > table"),
    rankingHeading: document.querySelector("#ranking-heading"),
    results: document.querySelector("#results"),
    evolutionChart: document.querySelector("#evolution-chart"),
    seasonFilter: document.querySelector("#season-filter"),
    helpPoints: document.querySelector("#help-points"),
    leagueSummary: document.querySelector("#league-summary"),
};

function populateSeasons() {
    const seasons = [...new Set(processedMatches.map(m => m.season))].sort((a, b) => b.localeCompare(a));
    for (const season of seasons) {
        const option = document.createElement("option");
        option.value = season;
        option.textContent = `Temporada ${season}`;
        elements.seasonFilter.appendChild(option);
    }
}

function getMedalClass(position) {
    if (position === 1) return "medal-badge gold-medal";
    if (position === 2) return "medal-badge silver-medal";
    if (position === 3) return "medal-badge bronze-medal";
    return "medal-badge";
}

function renderSortIndicator(colKey) {
    if (state.sortBy !== colKey) return '<span class="sort-icon" aria-hidden="true">⇅</span>';
    return state.sortDir === "asc"
        ? '<span class="sort-icon is-active" aria-hidden="true">▲</span>'
        : '<span class="sort-icon is-active" aria-hidden="true">▼</span>';
}

function renderTable(rankingObj) {
    const rows = sortRankingList(rankingObj, state.sortBy, state.sortDir);

    if (rows.length === 0) {
        elements.table.innerHTML = `<tbody><tr><td class="empty-state">Nenhuma partida encontrada para esta temporada.</td></tr></tbody>`;
        return;
    }

    const columns = [
        { key: "position", label: "Pos", defaultDir: "asc" },
        { key: "name", label: "Jogador", defaultDir: "asc", colspan: 2 },
        { key: "elo", label: "Elo", defaultDir: "desc" },
        { key: "victories", label: "Vitórias", defaultDir: "desc" },
        { key: "podiums", label: "Pódios", defaultDir: "desc" },
        { key: "matches", label: "Partidas", defaultDir: "desc" },
        { key: null, label: "Forma" },
    ];

    const thead = `
        <thead>
            <tr>
                ${columns
                    .map(col => {
                        const span = col.colspan ? ` colspan="${col.colspan}"` : "";
                        if (!col.key) return `<th${span}>${col.label}</th>`;
                        const ariaSort =
                            state.sortBy === col.key
                                ? state.sortDir === "asc"
                                    ? "ascending"
                                    : "descending"
                                : "none";
                        return `
                            <th${span} aria-sort="${ariaSort}">
                                <button type="button" class="th-sort-btn" data-sort="${col.key}" data-default-dir="${col.defaultDir}">
                                    ${col.label} ${renderSortIndicator(col.key)}
                                </button>
                            </th>
                        `;
                    })
                    .join("")}
            </tr>
        </thead>
    `;

    const tbody = `
        <tbody>
            ${rows
                .map(player => {
                    const avatar = getPrimaryAvatar(player.name);
                    const eloCell = player.lastMatchIsPlacement
                        ? `<strong title="Elo inicial na estreia (média dos oponentes: ${player.lastAvgOpponentElo})">${player.roundedElo}</strong>`
                        : `<strong>${player.roundedElo}</strong>`;

                    return `
                        <tr class="player-row" data-player="${escapeHtml(player.name)}" tabindex="0" role="button" aria-label="Abrir perfil de ${escapeHtml(player.name)}">
                            <td><span class="${getMedalClass(player.position)}">${player.position}º</span></td>
                            <td class="avatar-cell">
                                <img class="ranking-profile-photo" src="${escapeHtml(avatar)}" alt="Foto de ${escapeHtml(player.name)}" width="44" height="44" loading="lazy">
                            </td>
                            <td class="player-name-cell">
                                ${escapeHtml(player.name)}
                                ${player.isActualLeader ? '<span class="crown-badge" title="Líder atual">★</span>' : ""}
                            </td>
                            <td>${eloCell}</td>
                            <td>${player.victories}</td>
                            <td>${player.podiums}</td>
                            <td>${player.matches}</td>
                            <td class="form-cell">${renderFormBadges(player.recentForm)}</td>
                        </tr>
                    `;
                })
                .join("")}
        </tbody>
    `;

    elements.table.innerHTML = thead + tbody;
}

function updateSummaryBar(matchCount, rankingObj) {
    const playersCount = Object.keys(rankingObj).length;
    const leader = Object.values(rankingObj).find(p => p.position === 1);
    const seasonLabel = state.season === "all" ? "Todas as temporadas" : `Temporada ${state.season}`;

    elements.leagueSummary.textContent = leader
        ? `${seasonLabel} • ${matchCount} partidas • ${playersCount} jogadores • Líder: ${leader.name}`
        : `${seasonLabel} • ${matchCount} partidas`;
}

function renderAll() {
    const { ranking, rankingHistory, matchCount, matchEloById } = computeRanking(processedMatches, {
        season: state.season,
    });
    state.currentRanking = ranking;
    state.matchEloById = matchEloById;

    elements.rankingHeading.textContent =
        state.season === "all" ? "Classificação Geral" : `Classificação — Temporada ${state.season}`;

    renderTable(ranking);
    renderEvolutionChart(elements.evolutionChart, rankingHistory, ranking);
    renderMatchesList(elements.results, processedMatches, {
        season: state.season,
        matchEloById,
    });
    updateSummaryBar(matchCount, ranking);
}

function openHelpModal() {
    const html = `
        <div class="help-content">
            <p>A classificação é determinada pelo <strong>Rating Elo</strong> de cada jogador (base de referência <strong>1000</strong>, fator <strong>K = 60</strong>, escala <strong>400</strong> e curva exponencial <strong>&alpha; = 1,5</strong> soma zero).</p>
            <div class="formula-box">
                <p><strong>S</strong> = Pontuação normalizada pela posição na curva exponencial (&alpha; = 1,5), valorizando mais o 1º lugar sem inflação de pontos</p>
                <p><strong>E</strong> = Expectativa média de vitória pré-partida (todos-contra-todos)</p>
                <p class="formula-highlight">Estreia: Elo Inicial = Média dos Oponentes + K &times; (S &minus; 0,5)</p>
                <p class="formula-highlight">Partidas seguintes: &Delta;Elo = K &times; (S &minus; E)</p>
            </div>
            <ul class="rules-list">
                <li><strong>Curva exponencial soma zero (&alpha; = 1,5):</strong> recompensar o topo da tabela tem mais peso do que diferenças nas posições inferiores; em jogos de 2 equipes equivale ao Elo 1v1 clássico.</li>
                <li><strong>Partidas em equipe:</strong> em Duplas e Trios, a força da equipe é a <strong>média do Elo</strong> pré-partida dos integrantes.</li>
                <li><strong>Desempate:</strong> Elo arredondado &rarr; Vitórias &rarr; Pódios &rarr; Número de Partidas &rarr; Nome.</li>
            </ul>
            <p>Todos os jogadores entram diretamente na classificação desde a estreia. Nas visualizações por <strong>temporada (ano)</strong>, o Elo reinicia de forma independente a cada ano.</p>
        </div>
    `;

    openModal({
        title: "Explicação do Sistema Elo",
        bodyHtml: html,
        size: "md",
    });
}

function bindEvents() {
    elements.seasonFilter.addEventListener("change", e => {
        state.season = e.target.value;
        state.sortBy = "position";
        state.sortDir = "asc";
        renderAll();
    });

    elements.helpPoints.addEventListener("click", openHelpModal);

    elements.table.addEventListener("click", event => {
        const sortBtn = event.target.closest(".th-sort-btn");
        if (sortBtn) {
            const key = sortBtn.dataset.sort;
            if (state.sortBy === key) {
                state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
            } else {
                state.sortBy = key;
                state.sortDir = sortBtn.dataset.defaultDir || "desc";
            }
            renderTable(state.currentRanking);
            return;
        }

        const playerRow = event.target.closest(".player-row");
        if (playerRow) {
            const name = playerRow.dataset.player;
            openPlayerProfile(state.currentRanking[name], {
                onOpenMatch: matchId => {
                    const match = processedMatches.find(m => m.id === matchId);
                    openMatchModal(match, state.matchEloById[matchId]);
                },
            });
        }
    });

    elements.table.addEventListener("keydown", event => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const playerRow = event.target.closest(".player-row");
        if (playerRow) {
            event.preventDefault();
            const name = playerRow.dataset.player;
            openPlayerProfile(state.currentRanking[name], {
                onOpenMatch: matchId => {
                    const match = processedMatches.find(m => m.id === matchId);
                    openMatchModal(match, state.matchEloById[matchId]);
                },
            });
        }
    });
}

populateSeasons();
bindEvents();
renderAll();
