import { BANNED_PLAYERS } from "../data/players.js";
import { orderRanking } from "./orderRanking.js";
import { BASE_ELO, calculateMatchElo } from "./elo.js";

const DAY_MS = 1000 * 60 * 60 * 24;

function createBasePlayer(name) {
    return {
        name,
        elo: BASE_ELO,
        roundedElo: BASE_ELO,
        initialElo: null,
        peakElo: -Infinity,
        lowestElo: Infinity,
        lastDelta: 0,
        lastMatchIsPlacement: false,
        lastAvgOpponentElo: BASE_ELO,
        victories: 0,
        podiums: 0,
        matches: 0,
        positionsHistory: [],
        colorsHistory: [],
        recentForm: [], // "W" | "P" | "L"
        matchLog: [],
        totalTerritories: 0,
        totalTroops: 0,
        teammates: {},
        headToHead: {}, // { [opponent]: { wins: number, losses: number, ties: number } }
        currentWinStreak: 0,
        bestWinStreak: 0,
        leaderTime: 0,
        isActualLeader: false,
    };
}

function snapshotForHistory(ranking) {
    const snap = {};
    for (const [name, p] of Object.entries(ranking)) {
        snap[name] = {
            name: p.name,
            elo: p.elo,
            roundedElo: p.roundedElo,
            victories: p.victories,
            podiums: p.podiums,
            matches: p.matches,
        };
    }
    return snap;
}

function computeLeaderTime(rankingHistory, nowTimestamp = Date.now()) {
    const leaderMs = {};
    let currentLeaders = [];
    let lastTimestamp = null;

    for (const snapshot of rankingHistory) {
        if (lastTimestamp !== null && currentLeaders.length > 0) {
            const delta = Math.max(0, snapshot.time - lastTimestamp);
            for (const leaderName of currentLeaders) {
                leaderMs[leaderName] = (leaderMs[leaderName] ?? 0) + delta;
            }
        }

        const ordered = orderRanking(snapshot.rank);
        const pool = Object.values(ordered);
        const topPosition = pool.length > 0 ? Math.min(...pool.map(p => p.position)) : null;

        currentLeaders = topPosition !== null
            ? pool.filter(p => p.position === topPosition).map(p => p.name)
            : [];

        lastTimestamp = snapshot.time;
    }

    if (lastTimestamp !== null && currentLeaders.length > 0 && nowTimestamp > lastTimestamp) {
        const delta = nowTimestamp - lastTimestamp;
        for (const leaderName of currentLeaders) {
            leaderMs[leaderName] = (leaderMs[leaderName] ?? 0) + delta;
        }
    }

    const leaderDays = {};
    for (const [name, ms] of Object.entries(leaderMs)) {
        leaderDays[name] = Math.round(ms / DAY_MS);
    }

    return { leaderDays, currentLeaders };
}

/**
 * Calcula o ranking geral (ou da temporada) por Elo e o histórico de evolução.
 * @param {Array} processedMatches
 * @param {{ season?: string, nowTimestamp?: number }} options
 */
export function computeRanking(processedMatches, { season = "all", nowTimestamp = Date.now() } = {}) {
    const ranking = {};
    const rankingHistory = [];
    const matchEloById = {};
    const allRatings = {};
    const allMatchCounts = {};

    const filteredMatches = processedMatches.filter(match => {
        if (season !== "all" && match.season !== season) return false;
        return true;
    });

    for (const match of filteredMatches) {
        const entryPointsMap = new Map();
        const matchElo = calculateMatchElo(match.ranking, allRatings, allMatchCounts);

        // Atualiza ratings internos de todos os jogadores (incluindo BANNED_PLAYERS)
        // para preservar médias de equipe e força dos oponentes sem expô-los na UI.
        matchEloById[match.id] = {};
        for (const [name, info] of Object.entries(matchElo)) {
            allRatings[name] = info.eloAfter;
            allMatchCounts[name] = (allMatchCounts[name] ?? 0) + 1;
            if (!BANNED_PLAYERS.includes(name)) {
                matchEloById[match.id][name] = info;
            }
        }

        for (const entry of match.ranking) {
            const isWin = entry.position === 1;
            const isPodium = entry.position <= 3 && !match.inTeam && match.ranking.length >= 3;

            const activePlayers = entry.players.filter(p => !BANNED_PLAYERS.includes(p.name));

            for (const pInfo of activePlayers) {
                if (!ranking[pInfo.name]) {
                    ranking[pInfo.name] = createBasePlayer(pInfo.name);
                }

                const player = ranking[pInfo.name];
                const eloInfo = matchElo[pInfo.name];

                player.elo = eloInfo.eloAfter;
                player.roundedElo = eloInfo.roundedAfter;
                if (player.initialElo === null) {
                    player.initialElo = eloInfo.roundedAfter;
                }
                player.peakElo = Math.max(player.peakElo, eloInfo.roundedAfter);
                player.lowestElo = Math.min(player.lowestElo, eloInfo.roundedAfter);
                player.lastDelta = eloInfo.roundedDelta;
                player.lastMatchIsPlacement = eloInfo.isPlacement;
                player.lastAvgOpponentElo = Math.round(eloInfo.avgOpponentElo);
                player.matches += 1;
                player.positionsHistory.push(entry.position);
                player.colorsHistory.push(pInfo.color);
                player.totalTerritories += entry.territories;
                player.totalTroops += Math.round(entry.troops);

                if (isWin) {
                    player.victories += 1;
                    player.currentWinStreak += 1;
                    if (player.currentWinStreak > player.bestWinStreak) {
                        player.bestWinStreak = player.currentWinStreak;
                    }
                } else {
                    player.currentWinStreak = 0;
                }

                if (isPodium) {
                    player.podiums += 1;
                }

                const formCode = isWin ? "W" : isPodium ? "P" : "L";
                player.recentForm.push(formCode);

                player.matchLog.push({
                    matchId: match.id,
                    title: match.title,
                    date: match.displayDate,
                    position: entry.position,
                    eloBefore: eloInfo.eloBefore,
                    eloAfter: eloInfo.eloAfter,
                    roundedBefore: eloInfo.roundedBefore,
                    roundedAfter: eloInfo.roundedAfter,
                    roundedDelta: eloInfo.roundedDelta,
                    isPlacement: eloInfo.isPlacement,
                    avgOpponentElo: Math.round(eloInfo.avgOpponentElo),
                    color: pInfo.color,
                    territories: entry.territories,
                    troops: Math.round(entry.troops),
                    inTeam: match.inTeam,
                    inTeamType: match.inTeamType,
                });

                // Parceiros de equipe
                if (activePlayers.length > 1) {
                    for (const mate of activePlayers) {
                        if (mate.name !== pInfo.name) {
                            player.teammates[mate.name] = (player.teammates[mate.name] ?? 0) + 1;
                        }
                    }
                }

                entryPointsMap.set(pInfo.name, entry.position);
            }
        }

        // Confronto direto (Head-to-Head) entre jogadores em entradas distintas
        for (let i = 0; i < match.ranking.length; i++) {
            const entryA = match.ranking[i];
            const playersA = entryA.players.filter(p => !BANNED_PLAYERS.includes(p.name));

            for (let j = i + 1; j < match.ranking.length; j++) {
                const entryB = match.ranking[j];
                const playersB = entryB.players.filter(p => !BANNED_PLAYERS.includes(p.name));

                for (const pA of playersA) {
                    for (const pB of playersB) {
                        const h2hA = ranking[pA.name].headToHead[pB.name] ?? { wins: 0, losses: 0, ties: 0 };
                        const h2hB = ranking[pB.name].headToHead[pA.name] ?? { wins: 0, losses: 0, ties: 0 };

                        if (entryA.position < entryB.position) {
                            h2hA.wins += 1;
                            h2hB.losses += 1;
                        } else if (entryA.position > entryB.position) {
                            h2hA.losses += 1;
                            h2hB.wins += 1;
                        } else {
                            h2hA.ties += 1;
                            h2hB.ties += 1;
                        }

                        ranking[pA.name].headToHead[pB.name] = h2hA;
                        ranking[pB.name].headToHead[pA.name] = h2hB;
                    }
                }
            }
        }

        const snapRank = snapshotForHistory(ranking);
        const orderedSnap = orderRanking(snapRank);

        rankingHistory.push({
            matchId: match.id,
            date: match.date,
            displayDate: match.displayDate,
            time: match.timestamp,
            rank: orderedSnap,
        });
    }

    // Só calcula leaderTime para o ranking geral completo (todas as temporadas)
    if (season === "all") {
        const { leaderDays, currentLeaders } = computeLeaderTime(rankingHistory, nowTimestamp);
        for (const [name, days] of Object.entries(leaderDays)) {
            if (ranking[name]) {
                ranking[name].leaderTime = days;
                ranking[name].isActualLeader = currentLeaders.includes(name);
            }
        }
    }

    const orderedRanking = orderRanking(ranking);

    return {
        ranking: orderedRanking,
        rankingHistory,
        matchCount: filteredMatches.length,
        matchEloById,
    };
}
