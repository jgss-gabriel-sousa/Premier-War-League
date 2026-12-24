import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { matches } from "../data/matches.js";
import { ARMY_COLORS, BANNED_PLAYERS, PLAYER_PHOTOS } from "../data/players.js";
import { orderRanking } from "./orderRanking.js";
import { BASE_ELO, calculateMatchElo, computeMatchScores, ELO_EXP_ALPHA, ELO_K_FACTOR, expectedScore } from "./elo.js";
import { processMatches } from "./processMatches.js";
import { computeRanking } from "./ranking.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

console.log("Validando dados e regras da Premier War League...");

// 1. Validação dos dados brutos de partidas
assert.ok(Array.isArray(matches) && matches.length > 0, "matches deve ser um array não vazio");

for (const [idx, match] of matches.entries()) {
    assert.match(match.date, /^\d{4}-\d{2}-\d{2}$/, `Partida #${idx} com data fora do padrão ISO: ${match.date}`);
    assert.ok(match.victory && match.victory.length > 0, `Partida #${idx} sem condição de vitória`);
    assert.ok(match.location && match.location.length > 0, `Partida #${idx} sem local`);
    assert.ok(Array.isArray(match.ranking) && match.ranking.length >= 2, `Partida #${idx} precisa de ao menos 2 entradas`);

    const winners = match.ranking.filter(r => r.winner);
    assert.equal(winners.length, 1, `Partida ${match.date} deve ter exatamente 1 vencedor`);

    // Verifica se a foto existe quando informada
    if (match.img) {
        const imgPath = path.join(rootDir, "data", "img", "matches", `${match.img}.webp`);
        assert.ok(fs.existsSync(imgPath), `Imagem da partida não encontrada: ${imgPath}`);
    }

    // Verifica cores válidas e ausência de cores duplicadas em partidas solo
    const seenSoloColors = new Set();
    const isSolo = match.ranking.every(entry => entry.players.length === 1);
    for (const entry of match.ranking) {
        assert.ok(Array.isArray(entry.players) && entry.players.length > 0, `Entrada sem players em ${match.date}`);
        for (const player of entry.players) {
            assert.ok(player.name && player.name.trim().length > 0, `Jogador sem nome em ${match.date}`);
            assert.ok(ARMY_COLORS[player.color], `Cor inválida "${player.color}" em ${match.date}`);
            if (isSolo) {
                assert.ok(
                    !seenSoloColors.has(player.color),
                    `Cor duplicada "${player.color}" na partida solo ${match.date}`
                );
                seenSoloColors.add(player.color);
            }
        }
    }
}

// 2. Validação das fotos de jogadores registradas em PLAYER_PHOTOS
for (const [player, files] of Object.entries(PLAYER_PHOTOS)) {
    for (const file of files) {
        const photoPath = path.join(rootDir, "data", "img", "players", file);
        assert.ok(fs.existsSync(photoPath), `Foto do jogador ${player} não encontrada: ${photoPath}`);
    }
}

// 3. Testes unitários do sistema Elo (curva exponencial soma-zero alpha = 1.5)
assert.equal(ELO_EXP_ALPHA, 1.5);
assert.equal(expectedScore(BASE_ELO, BASE_ELO), 0.5);
assert.ok(Math.abs(expectedScore(1200, 1000) + expectedScore(1000, 1200) - 1) < 1e-9);
assert.deepEqual(computeMatchScores([{ position: 1 }, { position: 2 }]), [1, 0]);
assert.deepEqual(computeMatchScores([{ position: 1 }, { position: 1 }]), [0.5, 0.5]);

for (const n of [2, 3, 4, 5, 6]) {
    const mockEntries = Array.from({ length: n }, (_, idx) => ({ position: idx + 1 }));
    const scores = computeMatchScores(mockEntries);
    const total = scores.reduce((acc, s) => acc + s, 0);
    assert.ok(Math.abs(total - n / 2) < 1e-9, `Soma dos scores para N=${n} deve ser ${n / 2}`);
    if (n === 4 || n === 6) {
        assert.ok(
            scores[0] - scores[1] > scores[n - 2] - scores[n - 1],
            `Para N=${n}, diferença entre 1º e 2º deve superar a diferença entre os dois últimos`
        );
    }
}

const tiedScores = computeMatchScores([{ position: 1 }, { position: 2 }, { position: 2 }, { position: 4 }]);
assert.equal(tiedScores[1], tiedScores[2], "Entradas empatadas devem receber a mesma pontuação S");
assert.ok(Math.abs(tiedScores.reduce((acc, s) => acc + s, 0) - 2) < 1e-9, "Soma com empate deve permanecer N / 2");

// Estreia (placement): vencer oponentes mais fortes gera Elo inicial maior
const debutVsStrong = calculateMatchElo(
    [
        { position: 1, players: [{ name: "Novato" }] },
        { position: 2, players: [{ name: "VetA" }] },
        { position: 3, players: [{ name: "VetB" }] },
    ],
    { VetA: 1200, VetB: 1200 },
    { VetA: 5, VetB: 5 }
);
const debutVsWeak = calculateMatchElo(
    [
        { position: 1, players: [{ name: "Novato" }] },
        { position: 2, players: [{ name: "VetA" }] },
        { position: 3, players: [{ name: "VetB" }] },
    ],
    { VetA: 900, VetB: 900 },
    { VetA: 5, VetB: 5 }
);
assert.equal(debutVsStrong.Novato.isPlacement, true);
assert.equal(debutVsStrong.Novato.eloBefore, null);
assert.ok(debutVsStrong.Novato.eloAfter > debutVsWeak.Novato.eloAfter, "Vitória na estreia contra oponentes fortes deve dar Elo inicial maior");

// Estreia com empate 1v1 (S = 0.5) deve resultar exatamente no Elo do oponente
const debutMid = calculateMatchElo(
    [
        { position: 1, players: [{ name: "Novato" }] },
        { position: 1, players: [{ name: "VetA" }] },
    ],
    { VetA: 1000 },
    { VetA: 5 }
);
assert.equal(debutMid.Novato.eloAfter, 1000);

// Partida em equipe: usa média pré-partida do time e aplica mesmo delta aos veteranos do mesmo time
const teamElo = calculateMatchElo(
    [
        { position: 1, players: [{ name: "A1" }, { name: "A2" }] },
        { position: 2, players: [{ name: "B1" }, { name: "B2" }] },
    ],
    { A1: 1100, A2: 900, B1: 1000, B2: 1000 },
    { A1: 3, A2: 3, B1: 3, B2: 3 }
);
assert.ok(Math.abs(teamElo.A1.delta - teamElo.A2.delta) < 1e-9, "Colegas de equipe estabelecidos devem receber o mesmo delta");
assert.ok(Math.abs(teamElo.A1.delta - ELO_K_FACTOR * 0.5) < 1e-9, "Médias iguais (1000 vs 1000) com vitória devem gerar K * 0.5");

// 4. Testes do processamento de partidas (incluindo 4 Duplas)
const processed = processMatches(matches);
assert.equal(processed.length, matches.length);

const fourPairsMatch = processed.find(m => m.date === "2025-12-27");
assert.ok(fourPairsMatch, "Partida 2025-12-27 deve existir");
assert.equal(fourPairsMatch.inTeam, true, "Partida 2025-12-27 deve ser marcada como inTeam");
assert.equal(fourPairsMatch.inTeamType, "4 Duplas", "Partida 2025-12-27 deve ter tipo '4 Duplas'");
assert.equal(fourPairsMatch.numberOfPlayers, 8, "Partida 2025-12-27 deve ter 8 jogadores");

// 5. Teste de ordenação por Elo com 0 pódios (regressão do bug falsy) e sem mínimo de partidas
const mockRank = {
    A: { name: "A", roundedElo: 1020, victories: 1, podiums: 0, matches: 4 },
    B: { name: "B", roundedElo: 1020, victories: 1, podiums: 2, matches: 4 },
    C: { name: "C", roundedElo: 1080, victories: 2, podiums: 2, matches: 2 },
};
const orderedMock = orderRanking(mockRank);
assert.deepEqual(Object.keys(orderedMock), ["C", "B", "A"]);
assert.equal(orderedMock.C.position, 1);
assert.equal(orderedMock.B.position, 2);
assert.equal(orderedMock.A.position, 3);

// 6. Testes do ranking geral completo e garantia de BANNED_PLAYERS ocultos
const { ranking, rankingHistory, matchEloById } = computeRanking(processed, {
    nowTimestamp: new Date("2026-11-24T00:00:00Z").getTime(),
});
assert.ok(Object.keys(ranking).length > 0, "Ranking geral não pode estar vazio");
for (const banned of BANNED_PLAYERS) {
    assert.equal(ranking[banned], undefined, `Jogador banido (${banned}) não deve aparecer no ranking`);
    for (const player of Object.values(ranking)) {
        assert.equal(player.headToHead[banned], undefined, `Jogador banido (${banned}) não deve aparecer em headToHead`);
        assert.equal(player.teammates[banned], undefined, `Jogador banido (${banned}) não deve aparecer em teammates`);
    }
    for (const [mId, eloMap] of Object.entries(matchEloById)) {
        assert.equal(eloMap[banned], undefined, `Jogador banido (${banned}) não deve aparecer em matchEloById[${mId}]`);
    }
}
assert.ok(rankingHistory.length > 0, "Histórico do ranking deve ser gerado");
assert.equal(ranking.Bruno.position, 1, "No ranking geral Elo, Bruno deve estar em 1º");
assert.equal(ranking.Bruno.roundedElo, 1110, "No ranking geral Elo, Bruno deve ter 1110");
assert.equal(ranking.Bilu.position, 2, "No ranking geral Elo, Bilu deve estar em 2º");
assert.equal(ranking.Bilu.roundedElo, 1107, "No ranking geral Elo, Bilu deve ter 1107");
assert.equal(ranking.Coxinha.position, 3, "No ranking geral Elo, Coxinha deve estar em 3º");
assert.equal(ranking.Coxinha.roundedElo, 1086, "No ranking geral Elo, Coxinha deve ter 1086");
assert.equal(ranking.Mateus.position, 4, "No ranking geral Elo, Mateus (2 partidas) deve estar em 4º");
assert.equal(ranking.Mateus.roundedElo, 1063, "No ranking geral Elo, Mateus deve ter 1063");

// 7. Garante ordenação estrita por Elo no geral e nas temporadas anuais (reinício independente)
const allOrdered = Object.values(ranking);
for (let i = 1; i < allOrdered.length; i++) {
    assert.ok(
        allOrdered[i - 1].roundedElo >= allOrdered[i].roundedElo,
        `No ranking geral, ${allOrdered[i - 1].name} deve ter Elo >= ${allOrdered[i].name}`
    );
}

for (const year of ["2023", "2024", "2025", "2026"]) {
    const { ranking: seasonRanking } = computeRanking(processed, { season: year });
    const seasonPlayers = Object.values(seasonRanking);
    assert.ok(seasonPlayers.length > 0, `Temporada ${year} deve ter jogadores`);
    for (let i = 1; i < seasonPlayers.length; i++) {
        assert.ok(
            seasonPlayers[i - 1].roundedElo >= seasonPlayers[i].roundedElo,
            `Na temporada ${year}, ${seasonPlayers[i - 1].name} deve ter Elo >= ${seasonPlayers[i].name}`
        );
    }
    if (year === "2023") {
        assert.equal(seasonRanking.Coxinha?.position, 1, "Em 2023, Coxinha deve estar em 1º");
        assert.equal(seasonRanking.Coxinha.roundedElo, 1020, "Em 2023, Coxinha deve ter 1020 Elo");
        assert.equal(seasonRanking.Bilu?.position, 2, "Em 2023, Bilu deve estar em 2º");
        assert.equal(seasonRanking.Bilu.roundedElo, 1018, "Em 2023, Bilu deve ter 1018 Elo");
    }
    if (year === "2024") {
        assert.equal(seasonRanking.Itonga?.position, 1, "Em 2024, Itonga deve estar em 1º");
        assert.equal(seasonRanking.Itonga.roundedElo, 1067, "Em 2024, Itonga deve ter 1067 Elo");
        assert.equal(seasonRanking.Bruno?.position, 2, "Em 2024, Bruno deve estar em 2º");
        assert.equal(seasonRanking.Bruno.roundedElo, 1066, "Em 2024, Bruno deve ter 1066 Elo");
    }
    if (year === "2025") {
        assert.equal(seasonRanking.Bruno?.position, 1, "Em 2025, Bruno deve estar em 1º");
        assert.equal(seasonRanking.Bruno.roundedElo, 1038, "Em 2025, Bruno deve ter 1038 Elo");
        assert.equal(seasonRanking.Bilu?.position, 2, "Em 2025, Bilu deve estar em 2º");
        assert.equal(seasonRanking.Bilu.roundedElo, 1025, "Em 2025, Bilu deve ter 1025 Elo");
    }
    if (year === "2026") {
        assert.equal(seasonRanking.Mateus?.position, 1, "Em 2026, Mateus deve estar em 1º");
        assert.equal(seasonRanking.Mateus.roundedElo, 1055, "Em 2026, Mateus deve ter 1055 Elo");
        assert.equal(seasonRanking.Bilu?.position, 2, "Em 2026, Bilu deve estar em 2º");
        assert.equal(seasonRanking.Bilu.roundedElo, 1037, "Em 2026, Bilu deve ter 1037 Elo");
    }
}

console.log(`Sucesso! ${processed.length} partidas e ${Object.keys(ranking).length} jogadores validados.`);
