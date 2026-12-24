export const BASE_ELO = 1000;
export const ELO_K_FACTOR = 60;
export const ELO_SCALE = 400;
export const ELO_EXP_ALPHA = 1.5;

/**
 * Probabilidade esperada de vitória do jogador/equipe A sobre B.
 * @param {number} ratingA
 * @param {number} ratingB
 * @returns {number}
 */
export function expectedScore(ratingA, ratingB) {
    return 1 / (1 + 10 ** ((ratingB - ratingA) / ELO_SCALE));
}

/**
 * Calcula a pontuação real S de cada entrada usando curva exponencial soma-zero
 * (valorizando mais o topo da tabela). Em partidas de 2 entradas, equivale ao
 * Elo 1v1 clássico (1 para vitória, 0.5 para empate, 0 para derrota).
 * @param {Array<{ position: number }>} matchRanking
 * @param {number} alpha
 * @returns {number[]}
 */
export function computeMatchScores(matchRanking, alpha = ELO_EXP_ALPHA) {
    const N = matchRanking.length;
    if (N < 2) return [];

    const slotWeights = Array.from({ length: N }, (_, idx) =>
        alpha === 1 ? N - 1 - idx : alpha ** (N - 1 - idx) - 1
    );
    const totalWeight = slotWeights.reduce((acc, w) => acc + w, 0);

    const slotsByPos = {};
    matchRanking.forEach((entry, idx) => {
        if (!slotsByPos[entry.position]) slotsByPos[entry.position] = [];
        slotsByPos[entry.position].push(idx);
    });

    return matchRanking.map(entry => {
        const slots = slotsByPos[entry.position];
        const avgWeight = slots.reduce((acc, idx) => acc + slotWeights[idx], 0) / slots.length;
        return (avgWeight / totalWeight) * (N / 2);
    });
}

/**
 * Calcula a atualização de Elo de todos os jogadores de uma partida usando:
 * - pontuação exponencial soma-zero (alpha = 1.5), valorizando vitórias no topo;
 * - expectativa média todos-contra-todos entre as entradas;
 * - média pré-partida dos integrantes em entradas de equipe;
 * - Elo inicial na estreia baseado no desempenho vs. média dos oponentes.
 *
 * @param {Array<{ position: number, players: Array<{ name: string }> }>} matchRanking
 * @param {Record<string, number>} currentRatings
 * @param {Record<string, number>} matchCounts
 * @returns {Record<string, {
 *   eloBefore: number|null,
 *   eloAfter: number,
 *   roundedBefore: number|null,
 *   roundedAfter: number,
 *   delta: number,
 *   roundedDelta: number,
 *   avgOpponentElo: number,
 *   avgActual: number,
 *   avgExpected: number,
 *   isPlacement: boolean,
 * }>}
 */
export function calculateMatchElo(matchRanking, currentRatings = {}, matchCounts = {}) {
    const N = matchRanking.length;
    if (N < 2) return {};

    const preRatings = {};
    for (const entry of matchRanking) {
        for (const p of entry.players) {
            preRatings[p.name] = currentRatings[p.name] ?? BASE_ELO;
        }
    }

    const entryRatings = matchRanking.map(entry => {
        const sum = entry.players.reduce((acc, p) => acc + preRatings[p.name], 0);
        return sum / entry.players.length;
    });

    const matchScores = computeMatchScores(matchRanking);
    const results = {};

    for (let i = 0; i < N; i++) {
        let sumExpected = 0;
        let sumOppElo = 0;

        for (let j = 0; j < N; j++) {
            if (i === j) continue;
            sumExpected += expectedScore(entryRatings[i], entryRatings[j]);
            sumOppElo += entryRatings[j];
        }

        const avgActual = matchScores[i];
        const avgExpected = sumExpected / (N - 1);
        const avgOpponentElo = sumOppElo / (N - 1);
        const standardDelta = ELO_K_FACTOR * (avgActual - avgExpected);

        for (const p of matchRanking[i].players) {
            const isPlacement = (matchCounts[p.name] ?? 0) === 0;

            let eloBefore;
            let eloAfter;
            let roundedBefore;
            let roundedAfter;
            let delta;
            let roundedDelta;

            if (isPlacement) {
                eloBefore = null;
                eloAfter = avgOpponentElo + ELO_K_FACTOR * (avgActual - 0.5);
                roundedBefore = null;
                roundedAfter = Math.round(eloAfter);
                delta = eloAfter - avgOpponentElo;
                roundedDelta = roundedAfter - Math.round(avgOpponentElo);
            } else {
                eloBefore = preRatings[p.name];
                eloAfter = eloBefore + standardDelta;
                roundedBefore = Math.round(eloBefore);
                roundedAfter = Math.round(eloAfter);
                delta = standardDelta;
                roundedDelta = roundedAfter - roundedBefore;
            }

            results[p.name] = {
                eloBefore,
                eloAfter,
                roundedBefore,
                roundedAfter,
                delta,
                roundedDelta,
                avgOpponentElo,
                avgActual,
                avgExpected,
                isPlacement,
            };
        }
    }

    return results;
}
