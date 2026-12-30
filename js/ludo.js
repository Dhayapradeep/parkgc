import {
    ref,
    get,
    push,
    query,
    limitToLast,
    runTransaction,
    onValue,
    onChildAdded
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

import {
    getAuth,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";

import { app, database } from "../firebase.js";
import { startPresenceTracking } from "./presence.js";

const auth = getAuth(app);
const ROOM_PATH = "ludoRooms";
const SVG_NS = "http://www.w3.org/2000/svg";

// CP Rewards:
// 1st: +3000, 2nd: +2000, 3rd: +1000, 4th–6th: -500, forfeit / vote-kick: -500
const PLACEMENT_CP = [3000, 2000, 1000, -500, -500, -500];
const FORFEIT_CP = -500;

const ALL_COLORS = ["red", "green", "yellow", "blue", "purple", "orange"];
const CLASSIC_COLORS = ["red", "green", "yellow", "blue"];

const COLOR_LABELS = {
    red: "RED",
    green: "GREEN",
    yellow: "YELLOW",
    blue: "BLUE",
    purple: "PURPLE",
    orange: "ORANGE"
};

const HEX_PALETTE = {
    red:    { tile: "#ef5350", yard: "#c62828", rim: "#2b0000", grad: ["#e53935", "#8e0000", "#5c0000"] },
    green:  { tile: "#66bb6a", yard: "#2e7d32", rim: "#072109", grad: ["#43a047", "#1b5e20", "#0a2e0d"] },
    yellow: { tile: "#ffca28", yard: "#f59e0b", rim: "#2d1202", grad: ["#d97706", "#92400e", "#5c2706"] },
    blue:   { tile: "#42a5f5", yard: "#1565c0", rim: "#041533", grad: ["#1e88e5", "#0d47a1", "#06214d"] },
    purple: { tile: "#ab47bc", yard: "#6a1b9a", rim: "#190333", grad: ["#9c27b0", "#4a148c", "#2a0754"] },
    orange: { tile: "#ffa726", yard: "#e65100", rim: "#3a1002", grad: ["#fb8c00", "#bf360c", "#6d1f05"] }
};

const DICE_GLYPHS = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
const RANK_SHORT = ["1ST", "2ND", "3RD", "4TH", "5TH", "6TH"];
const RANK_FULL = ["1ST PLACE", "2ND PLACE", "3RD PLACE", "4TH PLACE", "5TH PLACE", "6TH PLACE"];
const RANK_MEDALS = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣", "6️⃣"];

/* =========================================================
   CLASSIC 4-PLAYER BOARD (15x15 Grid, 52 outer squares)
========================================================= */

const CLASSIC_OUTER_TRACK = [
    [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
    [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
    [0, 7], [0, 8],
    [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
    [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
    [7, 14], [8, 14],
    [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
    [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
    [14, 7], [14, 6],
    [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
    [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
    [7, 0], [6, 0]
];

const CLASSIC_START_INDEX = {
    red: 0,
    green: 13,
    yellow: 26,
    blue: 39
};

const CLASSIC_SAFE_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

const CLASSIC_HOME_COLUMNS = {
    red:    [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
    green:  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
    yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
    blue:   [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]]
};

const CLASSIC_HOME_PATH_COORDS = new Map();
Object.entries(CLASSIC_HOME_COLUMNS).forEach(([color, coords]) => {
    coords.forEach(([r, c]) => CLASSIC_HOME_PATH_COORDS.set(`${r},${c}`, color));
});

const CLASSIC_TRACK_INDEX_BY_COORD = new Map();
CLASSIC_OUTER_TRACK.forEach(([r, c], idx) => {
    CLASSIC_TRACK_INDEX_BY_COORD.set(`${r},${c}`, idx);
});

/* =========================================================
   HEX 6-ARM BOARD (5–6 Players, 66 outer squares, SVG 700x700)
   Each arm has 5 rows x 3 columns = 11 outer squares + 4 home cells.
========================================================= */

const HEX_CX = 350;
const HEX_CY = 350;
const HEX_CELL = 40;
const HEX_APOTHEM = 1.5 * HEX_CELL * Math.sqrt(3); // ~103.923
const HEX_ROWS = 5;
const HEX_ARMS = 6;
const HEX_OUTER_PER_ARM = 11;
const HEX_OUTER_LEN = HEX_ARMS * HEX_OUTER_PER_ARM; // 66
const HEX_OUTER_MAX_STEP = 64;
const HEX_HOME_START = 65;
const HEX_HOME_END = 68;
const HEX_FINISH_STEP = 69;

const HEX_START_INDEX = {
    red: 7,
    green: 18,
    yellow: 29,
    blue: 40,
    purple: 51,
    orange: 62
};

const HEX_SAFE_INDICES = new Set([2, 7, 13, 18, 24, 29, 35, 40, 46, 51, 57, 62]);

function getHexArmAxes(armIdx) {
    const angleRad = ((-90 + armIdx * 60) * Math.PI) / 180;
    return {
        angleDeg: -90 + armIdx * 60,
        eR: { x: Math.cos(angleRad), y: Math.sin(angleRad) },
        eU: { x: -Math.sin(angleRad), y: Math.cos(angleRad) }
    };
}

function getHexCellCenter(armIdx, col, row) {
    const { eR, eU, angleDeg } = getHexArmAxes(armIdx);
    const u = col * HEX_CELL;
    const r = HEX_APOTHEM + (row + 0.5) * HEX_CELL;
    return {
        x: HEX_CX + r * eR.x + u * eU.x,
        y: HEX_CY + r * eR.y + u * eU.y,
        angleDeg,
        armIdx,
        col,
        row
    };
}

const HEX_OUTER_TRACK = [];
for (let k = 0; k < HEX_ARMS; k++) {
    const color = ALL_COLORS[k];
    // Clockwise order around arm k: left side outward, tip middle, right side inward
    const seq = [
        [-1, 0], [-1, 1], [-1, 2], [-1, 3], [-1, 4],
        [0, 4],
        [1, 4], [1, 3], [1, 2], [1, 1], [1, 0]
    ];
    seq.forEach(([col, row], localIdx) => {
        const trackIdx = k * HEX_OUTER_PER_ARM + localIdx;
        const pos = getHexCellCenter(k, col, row);
        HEX_OUTER_TRACK.push({
            ...pos,
            trackIdx,
            isSafe: HEX_SAFE_INDICES.has(trackIdx),
            startColor: localIdx === 7 ? color : null
        });
    });
}

const HEX_HOME_COLUMNS = {};
ALL_COLORS.forEach((color, k) => {
    HEX_HOME_COLUMNS[color] = [3, 2, 1, 0].map((row) => getHexCellCenter(k, 0, row));
});

function getHexYardInfo(armIdx) {
    // Wedge between arm k and arm (k + 1) % 6
    const angleDeg = -60 + armIdx * 60;
    const angleRad = (angleDeg * Math.PI) / 180;
    const eR = { x: Math.cos(angleRad), y: Math.sin(angleRad) };
    const eU = { x: -Math.sin(angleRad), y: Math.cos(angleRad) };
    const yardR = 236;
    const cx = HEX_CX + yardR * eR.x;
    const cy = HEX_CY + yardR * eR.y;
    const d = 19;
    const slots = [
        { x: cx - d * eU.x - d * eR.x, y: cy - d * eU.y - d * eR.y },
        { x: cx + d * eU.x - d * eR.x, y: cy + d * eU.y - d * eR.y },
        { x: cx - d * eU.x + d * eR.x, y: cy - d * eU.y + d * eR.y },
        { x: cx + d * eU.x + d * eR.x, y: cy + d * eU.y + d * eR.y }
    ];
    return { cx, cy, radius: 52, slots };
}

function getBoardConfig(room) {
    const isHex = room?.boardType === "hex6"
        || room?.game?.boardType === "hex6"
        || Number(room?.maxPlayers) > 4
        || Number(room?.game?.maxPlayers) > 4
        || (room?.game?.turnOrder || []).length > 4;

    if (isHex) {
        return {
            type: "hex6",
            colors: ALL_COLORS,
            outerLen: HEX_OUTER_LEN,
            outerMaxStep: HEX_OUTER_MAX_STEP,
            homeColStart: HEX_HOME_START,
            homeColEnd: HEX_HOME_END,
            finishStep: HEX_FINISH_STEP,
            startIndex: HEX_START_INDEX,
            safeIndices: HEX_SAFE_INDICES
        };
    }

    return {
        type: "classic4",
        colors: CLASSIC_COLORS,
        outerLen: 52,
        outerMaxStep: 50,
        homeColStart: 51,
        homeColEnd: 55,
        finishStep: 56,
        startIndex: CLASSIC_START_INDEX,
        safeIndices: CLASSIC_SAFE_INDICES
    };
}

function stepToTrackIndex(color, step, cfg) {
    if (step < 0 || step > cfg.outerMaxStep) return -1;
    return (cfg.startIndex[color] + step) % cfg.outerLen;
}

function getClassicCoordForToken(color, step) {
    if (step >= 0 && step <= 50) {
        return CLASSIC_OUTER_TRACK[(CLASSIC_START_INDEX[color] + step) % 52];
    }
    if (step >= 51 && step <= 55) {
        return CLASSIC_HOME_COLUMNS[color][step - 51];
    }
    return null;
}

function getRoomModeMaxPlayers(room) {
    const val = Number(room?.maxPlayers || room?.game?.maxPlayers);
    if (val === 6) return 6;
    if (val === 5) return 5;
    if ((room?.game?.turnOrder || []).length >= 6) return 6;
    if ((room?.game?.turnOrder || []).length === 5) return 5;
    return 4;
}

function getVoteKickRequired(room, eligibleVoterCount) {
    // Exact thresholds according to game mode:
    // 4p mode -> 2 votes and above
    // 5p mode -> 3 votes and above
    // 6p mode -> 4 votes and above
    // Capped at remaining eligible voters only if fewer are still active
    // so a match can never deadlock after players leave or finish.
    const modeSize = getRoomModeMaxPlayers(room);
    const modeThreshold = modeSize >= 6 ? 4 : (modeSize === 5 ? 3 : 2);
    if (eligibleVoterCount <= 0) return modeThreshold;
    return Math.min(modeThreshold, eligibleVoterCount);
}

function getModeKickThreshold(room) {
    const modeSize = getRoomModeMaxPlayers(room);
    return modeSize >= 6 ? 4 : (modeSize === 5 ? 3 : 2);
}

function clearVotesForUid(game, uid) {
    if (!game?.kickVotes || typeof game.kickVotes !== "object") return;
    delete game.kickVotes[uid];
    Object.keys(game.kickVotes).forEach((tUid) => {
        if (game.kickVotes[tUid]) {
            delete game.kickVotes[tUid][uid];
            if (Object.keys(game.kickVotes[tUid]).length === 0) {
                delete game.kickVotes[tUid];
            }
        }
    });
}

function getActivePlayersFromRoom(room) {
    const g = room?.game;
    if (!g) return [];
    const finishSet = new Set(g.finishOrder || []);
    const forfeited = g.forfeited || {};
    return (g.turnOrder || [])
        .map((c) => getPlayerByColorFromRoom(room, c))
        .filter((p) => p && !finishSet.has(p.uid) && !forfeited[p.uid]);
}

function getEligibleKickVoters(room, targetUid) {
    return getActivePlayersFromRoom(room).filter((p) => p.uid !== targetUid);
}

/* =========================================================
   DOM REFERENCES
========================================================= */

const $ = (id) => document.getElementById(id);

const loadingCard = $("loadingCard");
const loadingText = $("loadingText");
const errorDashboardButton = $("errorDashboardButton");
const gameContent = $("gameContent");
const boardEyebrow = $("boardEyebrow");
const roomCodeDisplay = $("roomCodeDisplay");
const headerDashboardButton = $("headerDashboardButton");
const turnBanner = $("turnBanner");
const kickedBanner = $("kickedBanner");
const ludoBoard = $("ludoBoard");
const eventBanner = $("eventBanner");
const diceFace = $("diceFace");
const rollDiceButton = $("rollDiceButton");
const diceHint = $("diceHint");
const playersStatus = $("playersStatus");
const leaveButton = $("leaveButton");
const dashboardButton = $("dashboardButton");

const chatCard = $("chatCard");
const chatMessages = $("chatMessages");
const chatForm = $("chatForm");
const chatInput = $("chatInput");
const sendChatBtn = $("sendChatBtn");

const voteKickCard = $("voteKickCard");
const voteKickRuleHint = $("voteKickRuleHint");
const voteKickList = $("voteKickList");

const resultCard = $("resultCard");
const resultIcon = $("resultIcon");
const resultTitle = $("resultTitle");
const resultSubtitle = $("resultSubtitle");
const resultCpBadge = $("resultCpBadge");
const resultCpNote = $("resultCpNote");
const standingsList = $("standingsList");
const viewLeaderboardButton = $("viewLeaderboardButton");
const playAgainButton = $("playAgainButton");
const resultDashboardButton = $("resultDashboardButton");

const roomCode = new URLSearchParams(window.location.search).get("room")?.trim().toUpperCase();

let currentUser = null;
let myColor = null;
let myUsername = "Player";
let roomData = null;
let roomUnsubscribe = null;
let chatUnsubscribe = null;
const seenChatKeys = new Set();
let lastChatSentAt = 0;
let busy = false;
let gameFinished = false;
let cpSettled = false;
let autoPassTimer = null;

function roomRef() {
    return ref(database, `${ROOM_PATH}/${roomCode}`);
}

function showLoading(msg, isError = false) {
    loadingCard.classList.remove("hidden");
    gameContent.classList.add("hidden");
    resultCard.classList.add("hidden");
    loadingText.textContent = msg;
    const loader = loadingCard.querySelector(".loader");
    if (loader) loader.classList.toggle("hidden", isError);
    errorDashboardButton.classList.toggle("hidden", !isError);
}

function getPlayerByColor(color) {
    return getPlayerByColorFromRoom(roomData, color);
}

function getPlayerByColorFromRoom(room, color) {
    return Object.values(room?.players || {}).find((p) => p.color === color) || null;
}

function getActiveTurnColor(game) {
    const order = game?.turnOrder || [];
    if (!order.length) return null;
    return order[game.turnIndex % order.length];
}

function findNextActiveIndex(room, fromIndex) {
    const g = room.game;
    const order = g.turnOrder || [];
    const finishSet = new Set(g.finishOrder || []);
    const forfeited = g.forfeited || {};
    for (let i = 1; i <= order.length; i++) {
        const idx = (fromIndex + i) % order.length;
        const color = order[idx];
        const p = getPlayerByColorFromRoom(room, color);
        if (p && !finishSet.has(p.uid) && !forfeited[p.uid]) return idx;
    }
    return fromIndex;
}

function getLegalTokenIndices(color, dice, tokensByColor, cfg) {
    const arr = tokensByColor?.[color] || [-1, -1, -1, -1];
    const legal = [];
    for (let i = 0; i < 4; i++) {
        const step = Number(arr[i]);
        if (step === cfg.finishStep) continue;
        if (step === -1) {
            if (dice === 6) legal.push(i);
        } else if (step + dice <= cfg.finishStep) {
            legal.push(i);
        }
    }
    return legal;
}

function getPlacementDelta(uid, finishOrder, forfeitedMap) {
    if (forfeitedMap && forfeitedMap[uid]) return FORFEIT_CP;
    const idx = finishOrder.indexOf(uid);
    if (idx === -1) return 0;
    return PLACEMENT_CP[idx] ?? -500;
}

function hasProtectedStack(occupants) {
    const counts = {};
    occupants.forEach((o) => {
        counts[o.color] = (counts[o.color] || 0) + 1;
    });
    return Object.values(counts).some((c) => c >= 2);
}

/* =========================================================
   AUTH & ROOM LOADING
========================================================= */

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }
    currentUser = user;
    startPresenceTracking(database, user.uid);

    if (!roomCode || !/^[A-HJ-NP-Z2-9]{6}$/.test(roomCode)) {
        showLoading("Invalid Ludo room code.", true);
        return;
    }

    try {
        const snap = await get(roomRef());
        if (!snap.exists()) {
            showLoading("This Ludo room does not exist.", true);
            return;
        }
        const room = snap.val();
        const me = room.players?.[user.uid];
        if (!me) {
            showLoading("You are not a player in this Ludo room.", true);
            return;
        }
        myColor = me.color;
        myUsername = me.username || user.displayName || "Player";
        roomCodeDisplay.textContent = roomCode;
        listenToRoom();
        listenToChat();
    } catch (err) {
        console.error("LUDO INIT ERROR:", err);
        showLoading(err.message || "Unable to load Ludo.", true);
    }
});

function listenToRoom() {
    if (roomUnsubscribe) roomUnsubscribe();
    roomUnsubscribe = onValue(
        roomRef(),
        (snap) => {
            if (!snap.exists()) {
                showLoading("This Ludo room has been deleted.", true);
                return;
            }
            roomData = snap.val();
            if (roomData.status === "waiting") {
                showLoading("Waiting for host to start the match...");
                return;
            }
            if (roomData.status === "finished") {
                showResults();
                return;
            }
            if (!roomData.game) {
                showLoading("Game data is missing.", true);
                return;
            }
            loadingCard.classList.add("hidden");
            resultCard.classList.add("hidden");
            gameContent.classList.remove("hidden");
            renderGame();
        },
        (err) => {
            console.error("LUDO LISTENER ERROR:", err);
            showLoading("Connection error: " + err.message, true);
        }
    );
}

/* =========================================================
   RENDER GAME & VOTE-KICK UI
========================================================= */

function renderGame() {
    const game = roomData.game;
    const cfg = getBoardConfig(roomData);
    const turnColor = getActiveTurnColor(game);
    const amForfeited = Boolean(game.forfeited?.[currentUser.uid]);
    const amKicked = Boolean(game.kicked?.[currentUser.uid]);
    const amFinished = (game.finishOrder || []).includes(currentUser.uid);
    const isMyTurn = !amForfeited && !amFinished && turnColor === myColor && roomData.status === "active";
    const turnPlayer = getPlayerByColor(turnColor);
    const turnName = turnPlayer?.username || COLOR_LABELS[turnColor] || "Player";

    if (boardEyebrow) {
        boardEyebrow.textContent = cfg.type === "hex6"
            ? `HEX BOARD • ${(game.turnOrder || []).length} PLAYERS`
            : "CLASSIC BOARD";
    }

    if (kickedBanner) {
        kickedBanner.classList.toggle("hidden", !amKicked);
    }

    turnBanner.classList.toggle("my-turn", isMyTurn);
    if (amKicked) {
        turnBanner.textContent = "YOU WERE KICKED — SPECTATING";
    } else if (amForfeited) {
        turnBanner.textContent = "YOU FORFEITED — SPECTATING";
    } else if (isMyTurn) {
        turnBanner.textContent = game.phase === "roll"
            ? "YOUR TURN — ROLL THE DICE!"
            : `YOUR TURN — MOVE A TOKEN (${game.dice})`;
    } else {
        turnBanner.textContent = `${COLOR_LABELS[turnColor]} • ${turnName}'s TURN`;
    }

    eventBanner.textContent = game.lastEvent || "";

    diceFace.classList.remove("rolling");
    diceFace.textContent = game.dice ? DICE_GLYPHS[game.dice] : "🎲";

    rollDiceButton.disabled = !(isMyTurn && game.phase === "roll" && !busy);
    if (amKicked || amForfeited) {
        diceHint.textContent = "You are out of this match.";
    } else if (isMyTurn && game.phase === "roll") {
        diceHint.textContent = "Tap ROLL DICE to make your move.";
    } else if (isMyTurn && game.phase === "move") {
        diceHint.textContent = `You rolled ${game.dice}! Tap a glowing token to move it.`;
    } else {
        diceHint.textContent = `Waiting for ${turnName} (${COLOR_LABELS[turnColor]})...`;
    }

    // Players list
    playersStatus.innerHTML = "";
    const finishOrder = game.finishOrder || [];
    (game.turnOrder || []).forEach((color) => {
        const p = getPlayerByColor(color);
        const row = document.createElement("div");
        row.className = `p-row${color === turnColor ? " active" : ""}`;

        const left = document.createElement("div");
        left.className = "p-left";

        const dot = document.createElement("span");
        dot.className = `p-dot ${color}`;

        const name = document.createElement("span");
        name.className = "p-name";
        name.textContent = `${p?.username || COLOR_LABELS[color]}${p?.uid === currentUser.uid ? " (You)" : ""}`;

        left.append(dot, name);

        const homeCount = (game.tokens?.[color] || []).filter((s) => Number(s) === cfg.finishStep).length;
        const finishIdx = p ? finishOrder.indexOf(p.uid) : -1;
        const meta = document.createElement("span");
        meta.className = "p-meta";
        if (p && game.kicked?.[p.uid]) {
            meta.textContent = "KICKED";
        } else if (p && game.forfeited?.[p.uid]) {
            meta.textContent = "LEFT";
        } else if (finishIdx !== -1) {
            meta.textContent = RANK_SHORT[finishIdx] || "DONE";
        } else {
            meta.textContent = `${homeCount}/4 HOME`;
        }

        row.append(left, meta);
        playersStatus.appendChild(row);
    });

    renderVoteKick(game);

    const movableSet = new Set();
    if (isMyTurn && game.phase === "move" && game.dice) {
        getLegalTokenIndices(myColor, game.dice, game.tokens, cfg).forEach((idx) => {
            movableSet.add(`${myColor}-${idx}`);
        });
    }

    if (cfg.type === "hex6") {
        renderHexBoard(game, cfg, movableSet);
    } else {
        renderClassicBoard(game, cfg, movableSet);
    }

    // Clear stale auto-pass timer
    if (autoPassTimer) {
        clearTimeout(autoPassTimer);
        autoPassTimer = null;
    }
    if (isMyTurn && game.phase === "move" && movableSet.size === 0 && !busy) {
        autoPassTimer = setTimeout(() => passTurn(), 900);
    }
}

function renderVoteKick(game) {
    if (!voteKickCard || !voteKickList) return;
    const activePlayers = getActivePlayersFromRoom(roomData);
    const activeSet = new Set(activePlayers.map((p) => p.uid));
    const amActive = activeSet.has(currentUser.uid);
    const modeSize = getRoomModeMaxPlayers(roomData);
    const modeThreshold = getModeKickThreshold(roomData);
    const kickVotes = game.kickVotes || {};

    if (voteKickRuleHint) {
        voteKickRuleHint.innerHTML = "";
        voteKickRuleHint.append(
            document.createTextNode("Anyone can vote to kick any player (even the host) — "),
        );
        const strong = document.createElement("strong");
        strong.textContent = `${modeThreshold}+ votes (${modeSize}p mode)`;
        voteKickRuleHint.append(strong, document.createTextNode(" removes them instantly (-500 CP)."));
    }

    voteKickList.innerHTML = "";
    if (activePlayers.length <= 1) {
        const empty = document.createElement("p");
        empty.className = "vk-empty";
        empty.textContent = "Not enough active players to vote.";
        voteKickList.appendChild(empty);
        return;
    }

    activePlayers.forEach((p) => {
        const isSelf = p.uid === currentUser.uid;
        const isHost = p.uid === roomData.host;
        const eligible = getEligibleKickVoters(roomData, p.uid);
        const eligibleSet = new Set(eligible.map((v) => v.uid));
        const votesForTarget = kickVotes[p.uid] || {};
        const voteCount = Object.keys(votesForTarget).filter((uid) => eligibleSet.has(uid) && votesForTarget[uid]).length;
        const required = getVoteKickRequired(roomData, eligible.length);
        const myVoteCast = Boolean(votesForTarget[currentUser.uid]);
        const pct = Math.min(100, Math.round((voteCount / Math.max(1, required)) * 100));

        const row = document.createElement("div");
        row.className = `vk-row${voteCount > 0 ? " has-votes" : ""}`;

        const top = document.createElement("div");
        top.className = "vk-top";

        const playerWrap = document.createElement("div");
        playerWrap.className = "vk-player";

        const dot = document.createElement("span");
        dot.className = `p-dot ${p.color}`;

        const name = document.createElement("span");
        name.className = "vk-name";
        name.textContent = `${p.username || COLOR_LABELS[p.color]}${isSelf ? " (You)" : ""}`;

        playerWrap.append(dot, name);
        if (isHost) {
            const hTag = document.createElement("span");
            hTag.className = "vk-host-tag";
            hTag.textContent = "HOST";
            playerWrap.appendChild(hTag);
        }

        top.appendChild(playerWrap);

        if (isSelf) {
            const tag = document.createElement("span");
            tag.className = "vk-self-tag";
            tag.textContent = voteCount > 0 ? `${voteCount}/${required} ON YOU` : "YOU";
            top.appendChild(tag);
        } else if (amActive) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `vk-vote-btn${myVoteCast ? " voted" : ""}`;
            btn.disabled = busy;
            btn.textContent = myVoteCast ? "UNVOTE" : "VOTE KICK";
            btn.addEventListener("click", () => toggleKickVote(p.uid, p.username || COLOR_LABELS[p.color], myVoteCast));
            top.appendChild(btn);
        } else {
            const tag = document.createElement("span");
            tag.className = "vk-self-tag";
            tag.textContent = "SPECTATING";
            top.appendChild(tag);
        }

        const bottom = document.createElement("div");
        bottom.className = "vk-bottom";

        const barWrap = document.createElement("div");
        barWrap.className = "vote-progress-wrap";
        const bar = document.createElement("div");
        bar.className = "vote-progress-bar";
        bar.style.width = `${pct}%`;
        barWrap.appendChild(bar);

        const countEl = document.createElement("span");
        countEl.className = "vk-count";
        countEl.textContent = `${voteCount} / ${required}`;

        bottom.append(barWrap, countEl);
        row.append(top, bottom);
        voteKickList.appendChild(row);
    });
}

/* =========================================================
   CLASSIC 4-PLAYER BOARD RENDERER
========================================================= */

function renderClassicBoard(game, cfg, movableSet) {
    ludoBoard.classList.remove("hex-mode");
    ludoBoard.innerHTML = "";

    const cellTokens = new Map();

    (game.turnOrder || []).forEach((color) => {
        const arr = game.tokens?.[color] || [];
        arr.forEach((stepRaw, tokenIdx) => {
            const step = Number(stepRaw);
            if (step >= 0 && step <= cfg.homeColEnd) {
                const coord = getClassicCoordForToken(color, step);
                if (coord) {
                    const key = `${coord[0]},${coord[1]}`;
                    if (!cellTokens.has(key)) cellTokens.set(key, []);
                    cellTokens.get(key).push({ color, tokenIdx });
                }
            }
        });
    });

    function inYard(r, c) {
        if (r < 6 && c < 6) return true;
        if (r < 6 && c > 8) return true;
        if (r > 8 && c > 8) return true;
        if (r > 8 && c < 6) return true;
        if (r >= 6 && r <= 8 && c >= 6 && c <= 8) return true;
        return false;
    }

    CLASSIC_COLORS.forEach((color) => {
        const yard = document.createElement("div");
        yard.className = `home-yard ${color}`;

        const inner = document.createElement("div");
        inner.className = "yard-inner";

        for (let slotIdx = 0; slotIdx < 4; slotIdx++) {
            const slot = document.createElement("div");
            slot.className = "yard-slot";
            const tokenStep = Number(game.tokens?.[color]?.[slotIdx] ?? cfg.finishStep);
            if ((game.turnOrder || []).includes(color) && tokenStep === -1) {
                slot.appendChild(createTokenElement(color, slotIdx, false, movableSet.has(`${color}-${slotIdx}`)));
            }
            inner.appendChild(slot);
        }

        yard.appendChild(inner);
        ludoBoard.appendChild(yard);
    });

    const center = document.createElement("div");
    center.className = "center-home";
    center.innerHTML = `<span class="center-crown">👑</span>`;
    ludoBoard.appendChild(center);

    for (let r = 0; r < 15; r++) {
        for (let c = 0; c < 15; c++) {
            if (inYard(r, c)) continue;

            const cell = document.createElement("div");
            cell.className = "cell";
            cell.style.gridRow = String(r + 1);
            cell.style.gridColumn = String(c + 1);

            const key = `${r},${c}`;
            const trackIdx = CLASSIC_TRACK_INDEX_BY_COORD.get(key);
            if (trackIdx !== undefined) {
                if (CLASSIC_SAFE_INDICES.has(trackIdx)) cell.classList.add("safe-star");
                if (trackIdx === CLASSIC_START_INDEX.red) cell.classList.add("path-red");
                if (trackIdx === CLASSIC_START_INDEX.green) cell.classList.add("path-green");
                if (trackIdx === CLASSIC_START_INDEX.yellow) cell.classList.add("path-yellow");
                if (trackIdx === CLASSIC_START_INDEX.blue) cell.classList.add("path-blue");
            }

            const homeColor = CLASSIC_HOME_PATH_COORDS.get(key);
            if (homeColor) cell.classList.add(`path-${homeColor}`);

            const occupants = cellTokens.get(key);
            if (occupants && occupants.length) {
                if (trackIdx !== undefined && !CLASSIC_SAFE_INDICES.has(trackIdx) && hasProtectedStack(occupants)) {
                    const shield = document.createElement("div");
                    shield.className = "stack-shield";
                    shield.title = "Protected stack — opponents share this square";
                    cell.appendChild(shield);
                }

                const stack = document.createElement("div");
                stack.className = "token-stack";
                const compact = occupants.length > 1;
                occupants.forEach((occ) => {
                    stack.appendChild(
                        createTokenElement(
                            occ.color,
                            occ.tokenIdx,
                            compact,
                            movableSet.has(`${occ.color}-${occ.tokenIdx}`)
                        )
                    );
                });
                cell.appendChild(stack);
            }

            ludoBoard.appendChild(cell);
        }
    }
}

function createTokenElement(color, tokenIdx, compact, movable) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = `token ${color}${compact ? " compact" : ""}${movable ? " movable" : ""}`;
    el.title = `${COLOR_LABELS[color]} token ${tokenIdx + 1}`;
    el.setAttribute("aria-label", `${COLOR_LABELS[color]} token ${tokenIdx + 1}`);
    if (movable) {
        el.addEventListener("click", (e) => {
            e.stopPropagation();
            moveToken(tokenIdx);
        });
    } else {
        el.disabled = true;
    }
    return el;
}

/* =========================================================
   HEX 6-ARM SVG BOARD RENDERER (5 & 6 PLAYERS)
========================================================= */

function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    return el;
}

function renderHexBoard(game, cfg, movableSet) {
    ludoBoard.classList.add("hex-mode");
    ludoBoard.innerHTML = "";

    const svg = svgEl("svg", {
        viewBox: "0 0 700 700",
        class: "ludo-hex-svg",
        role: "img",
        "aria-label": "6-player Hexagonal Ludo Board"
    });

    // Coin gradients for crisp high-contrast tokens
    const defs = svgEl("defs");
    ALL_COLORS.forEach((color) => {
        const g = svgEl("radialGradient", { id: `hexTok-${color}`, cx: "35%", cy: "30%", r: "70%" });
        const [c1, c2, c3] = HEX_PALETTE[color].grad;
        g.appendChild(svgEl("stop", { offset: "0%", "stop-color": c1 }));
        g.appendChild(svgEl("stop", { offset: "70%", "stop-color": c2 }));
        g.appendChild(svgEl("stop", { offset: "100%", "stop-color": c3 }));
        defs.appendChild(g);
    });
    svg.appendChild(defs);

    const activeSet = new Set(game.turnOrder || []);

    // Decorative outer ring
    svg.appendChild(svgEl("circle", {
        cx: HEX_CX,
        cy: HEX_CY,
        r: 334,
        fill: "#171822",
        stroke: "rgba(216, 173, 75, 0.35)",
        "stroke-width": 2.5
    }));

    // Home yards placed symmetrically in the 6 wedges between arms
    ALL_COLORS.forEach((color, k) => {
        const yard = getHexYardInfo(k);
        const pal = HEX_PALETTE[color];
        const isActiveColor = activeSet.has(color);
        const yGroup = svgEl("g", { opacity: isActiveColor ? "1" : "0.34" });

        yGroup.appendChild(svgEl("circle", {
            cx: yard.cx.toFixed(1),
            cy: yard.cy.toFixed(1),
            r: yard.radius,
            fill: pal.yard,
            stroke: isActiveColor ? "rgba(255,255,255,0.45)" : "rgba(255,255,255,0.2)",
            "stroke-width": 2.5
        }));
        yGroup.appendChild(svgEl("circle", {
            cx: yard.cx.toFixed(1),
            cy: yard.cy.toFixed(1),
            r: yard.radius - 9,
            fill: "#f7f3e9",
            stroke: "rgba(0,0,0,0.18)",
            "stroke-width": 1.5
        }));

        yard.slots.forEach((slot) => {
            yGroup.appendChild(svgEl("circle", {
                cx: slot.x.toFixed(1),
                cy: slot.y.toFixed(1),
                r: 12,
                fill: "rgba(0,0,0,0.06)",
                stroke: pal.yard,
                "stroke-width": 1.8,
                "stroke-opacity": "0.55"
            }));
        });

        if (!isActiveColor) {
            const emptyLbl = svgEl("text", {
                x: yard.cx.toFixed(1),
                y: (yard.cy + 4).toFixed(1),
                "text-anchor": "middle",
                fill: "#333",
                "font-size": 10,
                "font-weight": 800,
                "letter-spacing": 1
            });
            emptyLbl.textContent = "EMPTY";
            yGroup.appendChild(emptyLbl);
        }

        svg.appendChild(yGroup);
    });

    // Gather tokens occupying outer track & home columns
    const outerOccupants = new Map();
    const homeOccupants = new Map();
    const yardOccupants = [];

    (game.turnOrder || []).forEach((color) => {
        const arr = game.tokens?.[color] || [];
        arr.forEach((stepRaw, tokenIdx) => {
            const step = Number(stepRaw);
            if (step === -1) {
                yardOccupants.push({ color, tokenIdx });
            } else if (step >= 0 && step <= cfg.outerMaxStep) {
                const trackIdx = stepToTrackIndex(color, step, cfg);
                if (!outerOccupants.has(trackIdx)) outerOccupants.set(trackIdx, []);
                outerOccupants.get(trackIdx).push({ color, tokenIdx });
            } else if (step >= cfg.homeColStart && step <= cfg.homeColEnd) {
                const key = `${color}:${step - cfg.homeColStart}`;
                if (!homeOccupants.has(key)) homeOccupants.set(key, []);
                homeOccupants.get(key).push({ color, tokenIdx });
            }
        });
    });

    // Outer track cells
    const squareSize = HEX_CELL - 2;
    const half = squareSize / 2;

    HEX_OUTER_TRACK.forEach((cell) => {
        const fill = cell.startColor ? HEX_PALETTE[cell.startColor].tile : "#f5f1e6";
        const g = svgEl("g", {
            transform: `translate(${cell.x.toFixed(2)}, ${cell.y.toFixed(2)}) rotate(${cell.angleDeg})`
        });

        g.appendChild(svgEl("rect", {
            x: -half,
            y: -half,
            width: squareSize,
            height: squareSize,
            rx: 4,
            fill,
            stroke: "rgba(0,0,0,0.3)",
            "stroke-width": 1.2
        }));

        if (cell.isSafe) {
            const star = svgEl("text", {
                x: 0,
                y: 6,
                "text-anchor": "middle",
                fill: cell.startColor ? "rgba(255,255,255,0.85)" : "rgba(70,58,36,0.58)",
                "font-size": 17,
                "pointer-events": "none"
            });
            star.textContent = "★";
            g.appendChild(star);
        }

        const occ = outerOccupants.get(cell.trackIdx) || [];
        if (!cell.isSafe && hasProtectedStack(occ)) {
            g.appendChild(svgEl("rect", {
                x: -half + 1.5,
                y: -half + 1.5,
                width: squareSize - 3,
                height: squareSize - 3,
                rx: 3,
                fill: "none",
                stroke: "#d8ad4b",
                "stroke-width": 2.6,
                "pointer-events": "none"
            }));
        }

        svg.appendChild(g);
    });

    // Home column cells (4 colored squares per arm leading to center hexagon)
    ALL_COLORS.forEach((color) => {
        const cells = HEX_HOME_COLUMNS[color];
        const fill = activeSet.has(color) ? HEX_PALETTE[color].tile : "#dcd6c8";
        cells.forEach((cell) => {
            const g = svgEl("g", {
                transform: `translate(${cell.x.toFixed(2)}, ${cell.y.toFixed(2)}) rotate(${cell.angleDeg})`
            });
            g.appendChild(svgEl("rect", {
                x: -half,
                y: -half,
                width: squareSize,
                height: squareSize,
                rx: 4,
                fill,
                stroke: "rgba(0,0,0,0.28)",
                "stroke-width": 1.2
            }));
            svg.appendChild(g);
        });
    });

    // Center finish hexagon divided into 6 colored triangles
    const hexR = 3 * HEX_CELL;
    const verts = [];
    for (let k = 0; k < 6; k++) {
        const ang = ((-120 + k * 60) * Math.PI) / 180;
        verts.push({
            x: HEX_CX + hexR * Math.cos(ang),
            y: HEX_CY + hexR * Math.sin(ang)
        });
    }
    for (let k = 0; k < 6; k++) {
        const color = ALL_COLORS[k];
        const v1 = verts[k];
        const v2 = verts[(k + 1) % 6];
        svg.appendChild(svgEl("polygon", {
            points: `${HEX_CX},${HEX_CY} ${v1.x.toFixed(1)},${v1.y.toFixed(1)} ${v2.x.toFixed(1)},${v2.y.toFixed(1)}`,
            fill: activeSet.has(color) ? HEX_PALETTE[color].yard : "#3a3a44",
            stroke: "rgba(0,0,0,0.45)",
            "stroke-width": 1.6
        }));
    }
    svg.appendChild(svgEl("circle", {
        cx: HEX_CX,
        cy: HEX_CY,
        r: 22,
        fill: "rgba(12,12,16,0.72)",
        stroke: "#d8ad4b",
        "stroke-width": 2
    }));
    const crown = svgEl("text", {
        x: HEX_CX,
        y: HEX_CY + 9,
        "text-anchor": "middle",
        "font-size": 24,
        "pointer-events": "none"
    });
    crown.textContent = "👑";
    svg.appendChild(crown);

    // Draw tokens on top so they are never obscured
    const tokenLayer = svgEl("g");

    function drawHexToken(x, y, color, tokenIdx, radius, movable) {
        const pal = HEX_PALETTE[color];
        const g = svgEl("g", {
            class: `hex-token${movable ? " movable" : ""}`,
            role: movable ? "button" : "presentation",
            "aria-label": `${COLOR_LABELS[color]} token ${tokenIdx + 1}`
        });

        if (movable) {
            g.appendChild(svgEl("circle", {
                cx: x.toFixed(1),
                cy: y.toFixed(1),
                r: (radius + 4.5).toFixed(1),
                fill: "none",
                stroke: "#ffffff",
                "stroke-width": 3,
                opacity: "0.95"
            }));
        }

        g.appendChild(svgEl("circle", {
            cx: x.toFixed(1),
            cy: y.toFixed(1),
            r: radius.toFixed(1),
            fill: `url(#hexTok-${color})`,
            stroke: movable ? "#ffffff" : pal.rim,
            "stroke-width": movable ? 2.4 : 2.2
        }));

        g.appendChild(svgEl("circle", {
            cx: x.toFixed(1),
            cy: y.toFixed(1),
            r: (radius * 0.34).toFixed(1),
            fill: "rgba(255,255,255,0.88)",
            "pointer-events": "none"
        }));

        if (movable) {
            g.addEventListener("click", (e) => {
                e.stopPropagation();
                moveToken(tokenIdx);
            });
        }

        tokenLayer.appendChild(g);
    }

    function drawTokenCluster(cx, cy, occ) {
        const n = occ.length;
        if (n === 1) {
            drawHexToken(cx, cy, occ[0].color, occ[0].tokenIdx, 13.5, movableSet.has(`${occ[0].color}-${occ[0].tokenIdx}`));
            return;
        }
        const radius = n <= 2 ? 10 : (n <= 4 ? 8.8 : 7.5);
        const orbit = n <= 2 ? 8.5 : (n <= 4 ? 9.5 : 10.5);
        occ.forEach((o, i) => {
            const ang = (i * 2 * Math.PI) / n - Math.PI / 4;
            drawHexToken(
                cx + orbit * Math.cos(ang),
                cy + orbit * Math.sin(ang),
                o.color,
                o.tokenIdx,
                radius,
                movableSet.has(`${o.color}-${o.tokenIdx}`)
            );
        });
    }

    // Yard tokens
    yardOccupants.forEach(({ color, tokenIdx }) => {
        const k = ALL_COLORS.indexOf(color);
        if (k === -1) return;
        const yard = getHexYardInfo(k);
        const slot = yard.slots[tokenIdx];
        drawHexToken(slot.x, slot.y, color, tokenIdx, 12, movableSet.has(`${color}-${tokenIdx}`));
    });

    // Outer track tokens
    outerOccupants.forEach((occ, trackIdx) => {
        const cell = HEX_OUTER_TRACK[trackIdx];
        if (!cell) return;
        drawTokenCluster(cell.x, cell.y, occ);
    });

    // Home column tokens
    homeOccupants.forEach((occ, key) => {
        const [color, idxStr] = key.split(":");
        const cell = HEX_HOME_COLUMNS[color]?.[Number(idxStr)];
        if (!cell) return;
        drawTokenCluster(cell.x, cell.y, occ);
    });

    svg.appendChild(tokenLayer);
    ludoBoard.appendChild(svg);
}

/* =========================================================
   DICE ROLL
========================================================= */

rollDiceButton.addEventListener("click", async () => {
    if (busy || gameFinished || !roomData || roomData.status !== "active") return;
    const game = roomData.game;
    if (game.forfeited?.[currentUser.uid]) return;
    if (getActiveTurnColor(game) !== myColor || game.phase !== "roll") return;

    busy = true;
    rollDiceButton.disabled = true;
    diceFace.classList.add("rolling");

    const rolled = 1 + Math.floor(Math.random() * 6);

    try {
        await new Promise((resolve) => setTimeout(resolve, 350));

        await runTransaction(
            roomRef(),
            (room) => {
                if (!room || room.status !== "active" || !room.game) return;
                const g = room.game;
                const cfg = getBoardConfig(room);
                if (g.forfeited?.[currentUser.uid]) return;
                const turnColor = g.turnOrder[g.turnIndex % g.turnOrder.length];
                if (turnColor !== myColor || g.phase !== "roll") return;

                const myName = room.players?.[currentUser.uid]?.username || COLOR_LABELS[myColor];
                const nextSixes = rolled === 6 ? Number(g.consecutiveSixes || 0) + 1 : 0;

                if (nextSixes >= 3) {
                    g.dice = rolled;
                    g.consecutiveSixes = 0;
                    g.phase = "roll";
                    g.turnIndex = findNextActiveIndex(room, g.turnIndex);
                    g.lastEvent = `${myName} rolled three 6s in a row — turn skipped!`;
                    g.updatedAt = Date.now();
                    return room;
                }

                const legal = getLegalTokenIndices(myColor, rolled, g.tokens, cfg);
                g.dice = rolled;
                g.consecutiveSixes = nextSixes;

                if (legal.length === 0) {
                    g.phase = "roll";
                    g.turnIndex = findNextActiveIndex(room, g.turnIndex);
                    g.lastEvent = `${myName} rolled ${rolled} — no legal moves.`;
                } else {
                    g.phase = "move";
                    g.lastEvent = `${myName} rolled ${rolled}! Choose a token to move.`;
                }

                g.updatedAt = Date.now();
                return room;
            },
            { applyLocally: false }
        );
    } catch (err) {
        console.error("LUDO ROLL ERROR:", err);
        alert("Unable to roll the dice. Please try again.");
    } finally {
        diceFace.classList.remove("rolling");
        busy = false;
        if (roomData && roomData.status === "active") renderGame();
    }
});

async function passTurn() {
    if (busy || gameFinished) return;
    busy = true;
    try {
        await runTransaction(
            roomRef(),
            (room) => {
                if (!room || room.status !== "active" || !room.game) return;
                const g = room.game;
                const turnColor = g.turnOrder[g.turnIndex % g.turnOrder.length];
                if (turnColor !== myColor || g.phase !== "move") return;
                g.phase = "roll";
                g.dice = null;
                g.consecutiveSixes = 0;
                g.turnIndex = findNextActiveIndex(room, g.turnIndex);
                g.updatedAt = Date.now();
                return room;
            },
            { applyLocally: false }
        );
    } catch (err) {
        console.error("LUDO PASS ERROR:", err);
    } finally {
        busy = false;
    }
}

/* =========================================================
   MOVE TOKEN (WITH DOUBLE-STACK SAFE/SHARE RULE)
========================================================= */

async function moveToken(tokenIdx) {
    if (busy || gameFinished || !roomData || roomData.status !== "active") return;
    const game = roomData.game;
    if (game.forfeited?.[currentUser.uid]) return;
    if (getActiveTurnColor(game) !== myColor || game.phase !== "move" || !game.dice) return;

    busy = true;

    try {
        await runTransaction(
            roomRef(),
            (room) => {
                if (!room || room.status !== "active" || !room.game) return;
                const g = room.game;
                const cfg = getBoardConfig(room);
                if (g.forfeited?.[currentUser.uid]) return;
                const turnColor = g.turnOrder[g.turnIndex % g.turnOrder.length];
                if (turnColor !== myColor || g.phase !== "move") return;

                const dice = Number(g.dice);
                const tokens = g.tokens[myColor];
                const curStep = Number(tokens[tokenIdx]);

                let nextStep;
                if (curStep === -1) {
                    if (dice !== 6) return;
                    nextStep = 0;
                } else {
                    if (curStep + dice > cfg.finishStep) return;
                    nextStep = curStep + dice;
                }

                tokens[tokenIdx] = nextStep;
                const myName = room.players?.[currentUser.uid]?.username || COLOR_LABELS[myColor];
                let bonusTurn = dice === 6;
                let eventMsg = curStep === -1
                    ? `${myName} unlocked a token!`
                    : `${myName} moved ${dice} space${dice > 1 ? "s" : ""}.`;

                // Capture check on non-safe outer track squares:
                // - 2+ coins of the SAME opponent color form a SAFE STACK (opponent must SHARE the square!)
                // - A single exposed opponent coin can be captured back to base.
                if (nextStep >= 0 && nextStep <= cfg.outerMaxStep) {
                    const destTrackIdx = stepToTrackIndex(myColor, nextStep, cfg);
                    if (!cfg.safeIndices.has(destTrackIdx)) {
                        let captured = 0;
                        const blockedColors = [];

                        g.turnOrder.forEach((otherColor) => {
                            if (otherColor === myColor) return;
                            const otherTokens = g.tokens[otherColor] || [];
                            const matchingIndices = [];
                            for (let j = 0; j < 4; j++) {
                                const oStep = Number(otherTokens[j]);
                                if (oStep >= 0 && oStep <= cfg.outerMaxStep && stepToTrackIndex(otherColor, oStep, cfg) === destTrackIdx) {
                                    matchingIndices.push(j);
                                }
                            }
                            if (matchingIndices.length >= 2) {
                                blockedColors.push(COLOR_LABELS[otherColor]);
                            } else if (matchingIndices.length === 1) {
                                otherTokens[matchingIndices[0]] = -1;
                                captured++;
                            }
                        });

                        if (captured > 0 && blockedColors.length > 0) {
                            bonusTurn = true;
                            eventMsg = `${myName} captured a rival and shared ${blockedColors.join("/")}'s stack! Bonus roll!`;
                        } else if (captured > 0) {
                            bonusTurn = true;
                            eventMsg = `${myName} knocked a rival back to base! Bonus roll!`;
                        } else if (blockedColors.length > 0) {
                            eventMsg = `${myName} shared the square with ${blockedColors.join("/")}'s stack (protected)!`;
                        }
                    }
                }

                if (nextStep === cfg.finishStep) {
                    bonusTurn = true;
                    eventMsg = `${myName} brought a token home!`;
                }

                if (!g.finishOrder) g.finishOrder = [];
                if (!g.forfeited) g.forfeited = {};
                const allHome = tokens.every((s) => Number(s) === cfg.finishStep);
                if (allHome && !g.finishOrder.includes(currentUser.uid)) {
                    const firstForfeitIdx = g.finishOrder.findIndex((id) => g.forfeited[id]);
                    if (firstForfeitIdx === -1) {
                        g.finishOrder.push(currentUser.uid);
                    } else {
                        g.finishOrder.splice(firstForfeitIdx, 0, currentUser.uid);
                    }
                    const actualRank = g.finishOrder.indexOf(currentUser.uid);
                    const place = RANK_SHORT[actualRank] || "DONE";
                    eventMsg = `🏁 ${myName} finished ${place}!`;
                    bonusTurn = false;
                    clearVotesForUid(g, currentUser.uid);
                }

                const unfinished = g.turnOrder
                    .map((c) => getPlayerByColorFromRoom(room, c))
                    .filter((p) => p && !g.finishOrder.includes(p.uid));

                if (unfinished.length <= 1) {
                    if (unfinished.length === 1) {
                        const firstForfeitIdx = g.finishOrder.findIndex((id) => g.forfeited[id]);
                        if (firstForfeitIdx === -1) {
                            g.finishOrder.push(unfinished[0].uid);
                        } else {
                            g.finishOrder.splice(firstForfeitIdx, 0, unfinished[0].uid);
                        }
                    }
                    room.status = "finished";
                    g.phase = "done";
                    g.kickVotes = null;
                    g.voteKick = null;
                    g.lastEvent = eventMsg;
                    g.finishedAt = Date.now();
                    return room;
                }

                g.phase = "roll";
                if (!bonusTurn) {
                    g.consecutiveSixes = 0;
                    g.turnIndex = findNextActiveIndex(room, g.turnIndex);
                } else {
                    eventMsg += " Roll again!";
                }
                g.lastEvent = eventMsg;
                g.updatedAt = Date.now();
                return room;
            },
            { applyLocally: false }
        );
    } catch (err) {
        console.error("LUDO MOVE ERROR:", err);
        alert("Unable to move token. Please try again.");
    } finally {
        busy = false;
        if (roomData && roomData.status === "active") renderGame();
    }
}

/* =========================================================
   IN-GAME CHAT
========================================================= */

function listenToChat() {
    if (!chatMessages || chatUnsubscribe) return;
    const chatQuery = query(ref(database, `${ROOM_PATH}/${roomCode}/chat`), limitToLast(80));
    chatUnsubscribe = onChildAdded(
        chatQuery,
        (snap) => {
            if (!snap.exists() || seenChatKeys.has(snap.key)) return;
            seenChatKeys.add(snap.key);
            appendChatMessage(snap.val());
        },
        (err) => {
            console.error("LUDO CHAT ERROR:", err);
        }
    );
}

function appendChatMessage(msg) {
    if (!chatMessages || !msg || !msg.text) return;

    const entry = document.createElement("div");
    const isMine = msg.uid === currentUser?.uid;
    entry.className = `chat-entry${isMine ? " mine" : ""}`;

    const head = document.createElement("div");
    head.className = "chat-entry-head";

    const sender = document.createElement("span");
    sender.className = "chat-sender";

    if (msg.color && ALL_COLORS.includes(msg.color)) {
        const dot = document.createElement("span");
        dot.className = `p-dot ${msg.color}`;
        dot.style.width = "10px";
        dot.style.height = "10px";
        sender.appendChild(dot);
    }

    const name = document.createElement("span");
    name.className = "chat-sender-name";
    name.textContent = `${msg.username || "Player"}${isMine ? " (You)" : ""}`;
    sender.appendChild(name);

    const time = document.createElement("span");
    time.className = "chat-time";
    const dt = msg.createdAt ? new Date(msg.createdAt) : new Date();
    time.textContent = `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;

    head.append(sender, time);

    const body = document.createElement("div");
    body.className = "chat-text";
    body.textContent = String(msg.text);

    entry.append(head, body);
    chatMessages.appendChild(entry);

    while (chatMessages.children.length > 85) {
        chatMessages.removeChild(chatMessages.firstChild);
    }
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

chatForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!currentUser || !roomCode || !chatInput) return;

    const text = chatInput.value.trim().slice(0, 200);
    if (!text) return;

    const now = Date.now();
    if (now - lastChatSentAt < 400) return;
    lastChatSentAt = now;

    chatInput.value = "";
    sendChatBtn.disabled = true;

    try {
        await push(ref(database, `${ROOM_PATH}/${roomCode}/chat`), {
            uid: currentUser.uid,
            username: roomData?.players?.[currentUser.uid]?.username || myUsername || "Player",
            color: myColor || "",
            text,
            createdAt: Date.now()
        });
    } catch (err) {
        console.error("LUDO SEND CHAT ERROR:", err);
        chatInput.value = text;
    } finally {
        sendChatBtn.disabled = false;
        chatInput.focus();
    }
});

/* =========================================================
   VOTE TO KICK (ANYONE CAN VOTE ANYONE, -500 CP INSTANTLY)
   4p mode: 2+ votes • 5p mode: 3+ votes • 6p mode: 4+ votes
========================================================= */

function finalizeKickInRoom(room, targetUid, targetName) {
    const g = room.game;
    if (!g.finishOrder) g.finishOrder = [];
    if (!g.forfeited) g.forfeited = {};
    if (!g.kicked) g.kicked = {};

    g.forfeited[targetUid] = true;
    g.kicked[targetUid] = true;
    if (!g.finishOrder.includes(targetUid)) {
        g.finishOrder.push(targetUid);
    }
    clearVotesForUid(g, targetUid);
    g.voteKick = null;

    const remaining = g.turnOrder
        .map((c) => getPlayerByColorFromRoom(room, c))
        .filter((p) => p && !g.finishOrder.includes(p.uid));

    if (remaining.length <= 1) {
        if (remaining.length === 1) {
            const firstForfeitIdx = g.finishOrder.findIndex((id) => g.forfeited[id]);
            if (firstForfeitIdx === -1) {
                g.finishOrder.push(remaining[0].uid);
            } else {
                g.finishOrder.splice(firstForfeitIdx, 0, remaining[0].uid);
            }
        }
        room.status = "finished";
        g.phase = "done";
        g.kickVotes = null;
        g.finishedAt = Date.now();
    } else {
        const turnColor = g.turnOrder[g.turnIndex % g.turnOrder.length];
        const targetColor = room.players?.[targetUid]?.color;
        if (turnColor === targetColor) {
            g.phase = "roll";
            g.dice = null;
            g.consecutiveSixes = 0;
            g.turnIndex = findNextActiveIndex(room, g.turnIndex);
        }
    }

    g.lastEvent = `🚫 ${targetName} was vote-kicked (-500 CP instantly)!`;
    g.updatedAt = Date.now();
}

async function applyInstantKickPenalty(targetUid) {
    if (!targetUid || !roomCode) return;
    try {
        const flagRef = ref(database, `${ROOM_PATH}/${roomCode}/rewards/${targetUid}`);
        const claim = await runTransaction(
            flagRef,
            (existing) => {
                if (existing && existing.applied === true) return;
                return { applied: true, delta: FORFEIT_CP, reason: "vote-kick", at: Date.now() };
            },
            { applyLocally: false }
        );

        if (!claim.committed) return;

        const cpRef = ref(database, `users/${targetUid}/chaosPoints`);
        await runTransaction(cpRef, (val) => Math.max(0, (Number(val) || 0) + FORFEIT_CP));
    } catch (err) {
        console.error("LUDO INSTANT KICK CP ERROR:", err);
    }
}

async function toggleKickVote(targetUid, targetName, currentlyVoted) {
    if (busy || gameFinished || !roomData || roomData.status !== "active") return;
    if (!targetUid || targetUid === currentUser.uid) return;

    if (!currentlyVoted) {
        const modeSize = getRoomModeMaxPlayers(roomData);
        const eligible = getEligibleKickVoters(roomData, targetUid);
        const required = getVoteKickRequired(roomData, eligible.length);
        if (!confirm(`Vote to kick ${targetName}? (${required}+ votes in ${modeSize}p mode removes them instantly with -500 CP.)`)) {
            return;
        }
    }

    busy = true;
    let kickedUid = null;

    try {
        const res = await runTransaction(
            roomRef(),
            (room) => {
                if (!room || room.status !== "active" || !room.game) return;
                const g = room.game;
                const activePlayers = getActivePlayersFromRoom(room);
                if (!activePlayers.some((p) => p.uid === currentUser.uid)) return;
                if (!activePlayers.some((p) => p.uid === targetUid)) return;

                if (!g.kickVotes) g.kickVotes = {};
                if (!g.kickVotes[targetUid]) g.kickVotes[targetUid] = {};

                const myName = room.players?.[currentUser.uid]?.username || "Player";
                const tName = room.players?.[targetUid]?.username || targetName || "Player";

                if (g.kickVotes[targetUid][currentUser.uid]) {
                    delete g.kickVotes[targetUid][currentUser.uid];
                    if (Object.keys(g.kickVotes[targetUid]).length === 0) {
                        delete g.kickVotes[targetUid];
                    }
                    g.lastEvent = `🗳️ ${myName} removed their kick vote on ${tName}.`;
                    g.updatedAt = Date.now();
                    return room;
                }

                g.kickVotes[targetUid][currentUser.uid] = true;

                const eligible = getEligibleKickVoters(room, targetUid);
                const eligibleSet = new Set(eligible.map((p) => p.uid));
                const voteCount = Object.keys(g.kickVotes[targetUid]).filter((uid) => eligibleSet.has(uid) && g.kickVotes[targetUid][uid]).length;
                const required = getVoteKickRequired(room, eligible.length);

                if (voteCount >= required) {
                    finalizeKickInRoom(room, targetUid, tName);
                    kickedUid = targetUid;
                } else {
                    g.lastEvent = `🗳️ ${myName} voted to kick ${tName} (${voteCount}/${required}).`;
                    g.updatedAt = Date.now();
                }
                return room;
            },
            { applyLocally: false }
        );

        if (res.committed && kickedUid) {
            await applyInstantKickPenalty(kickedUid);
        }
    } catch (err) {
        console.error("LUDO VOTE-KICK ERROR:", err);
        alert("Unable to update your vote right now.");
    } finally {
        busy = false;
        if (roomData && roomData.status === "active") renderGame();
    }
}

/* =========================================================
   RESULTS & LEADERBOARD CHAOS POINTS SETTLEMENT
========================================================= */

async function settleChaosPoints(finishOrder, forfeitedMap) {
    if (!currentUser || !roomCode) return { status: "skipped", delta: 0 };
    const delta = getPlacementDelta(currentUser.uid, finishOrder, forfeitedMap);
    if (delta === 0) return { status: "none", delta: 0 };

    try {
        const flagRef = ref(database, `${ROOM_PATH}/${roomCode}/rewards/${currentUser.uid}`);
        const claim = await runTransaction(
            flagRef,
            (existing) => {
                if (existing && existing.applied === true) return;
                return { applied: true, delta, at: Date.now() };
            },
            { applyLocally: false }
        );

        if (!claim.committed) {
            return { status: "already-applied", delta };
        }

        const cpRef = ref(database, `users/${currentUser.uid}/chaosPoints`);
        await runTransaction(cpRef, (val) => Math.max(0, (Number(val) || 0) + delta));

        return { status: "applied", delta };
    } catch (err) {
        console.error("LUDO CP ERROR:", err);
        return { status: "error", delta };
    }
}

function showResults() {
    gameFinished = true;
    if (autoPassTimer) {
        clearTimeout(autoPassTimer);
        autoPassTimer = null;
    }

    loadingCard.classList.add("hidden");
    gameContent.classList.add("hidden");
    resultCard.classList.remove("hidden");

    const game = roomData.game || {};
    const finishOrder = game.finishOrder || [];
    const forfeitedMap = game.forfeited || {};
    const kickedMap = game.kicked || {};
    const myRank = finishOrder.indexOf(currentUser.uid);
    const myDelta = getPlacementDelta(currentUser.uid, finishOrder, forfeitedMap);

    resultIcon.textContent = kickedMap[currentUser.uid]
        ? "🚫"
        : (myRank === 0 ? "🏆" : (myRank === 1 ? "🥈" : (myRank === 2 ? "🥉" : "🎲")));
    resultTitle.textContent = kickedMap[currentUser.uid]
        ? "VOTE-KICKED"
        : (myRank !== -1 ? RANK_FULL[myRank] || "FINISHED" : "GAME OVER");
    resultSubtitle.textContent = kickedMap[currentUser.uid]
        ? "You were kicked by majority vote (-500 CP)."
        : (forfeitedMap[currentUser.uid] ? "You forfeited the match." : "Final Ludo Standings");

    resultCpBadge.classList.remove("win", "lose");
    if (myDelta > 0) {
        resultCpBadge.textContent = `+${myDelta.toLocaleString()} CP`;
        resultCpBadge.classList.add("win");
    } else if (myDelta < 0) {
        resultCpBadge.textContent = `${myDelta.toLocaleString()} CP`;
        resultCpBadge.classList.add("lose");
    } else {
        resultCpBadge.textContent = "0 CP";
    }

    standingsList.innerHTML = "";
    finishOrder.forEach((uid, idx) => {
        const p = roomData.players?.[uid];
        const delta = getPlacementDelta(uid, finishOrder, forfeitedMap);
        const row = document.createElement("div");
        row.className = "standing-row";

        const left = document.createElement("span");
        const colorTag = p?.color ? COLOR_LABELS[p.color] : "";
        const statusTag = kickedMap[uid] ? " — Vote-Kicked" : (forfeitedMap[uid] ? " — Forfeited" : "");
        left.textContent = `${RANK_MEDALS[idx] || `#${idx + 1}`} ${p?.username || "Player"} (${colorTag})${statusTag}`;

        const right = document.createElement("span");
        right.className = `s-cp${delta < 0 ? " neg" : ""}`;
        right.textContent = delta > 0 ? `+${delta.toLocaleString()} CP` : `${delta.toLocaleString()} CP`;

        row.append(left, right);
        standingsList.appendChild(row);
    });

    if (!cpSettled) {
        cpSettled = true;
        resultCpNote.textContent = "Updating your Hall of Shame leaderboard balance...";
        settleChaosPoints(finishOrder, forfeitedMap).then((outcome) => {
            if (outcome.status === "applied") {
                resultCpNote.textContent = outcome.delta >= 0
                    ? `+${outcome.delta.toLocaleString()} Chaos Points added to your leaderboard score!`
                    : `${Math.abs(outcome.delta).toLocaleString()} Chaos Points deducted from your leaderboard score.`;
            } else if (outcome.status === "already-applied") {
                resultCpNote.textContent = kickedMap[currentUser.uid]
                    ? "500 Chaos Points were already deducted when you were kicked."
                    : "Chaos Points already updated for this match.";
            } else if (outcome.status === "error") {
                cpSettled = false;
                resultCpNote.textContent = "Could not sync Chaos Points right now. Refresh to retry.";
            } else {
                resultCpNote.textContent = "No Chaos Points changed.";
            }
        });
    }
}

/* =========================================================
   NAVIGATION & FORFEIT
========================================================= */

function leaveTo(url) {
    if (roomUnsubscribe) {
        roomUnsubscribe();
        roomUnsubscribe = null;
    }
    if (chatUnsubscribe) {
        chatUnsubscribe();
        chatUnsubscribe = null;
    }
    if (autoPassTimer) {
        clearTimeout(autoPassTimer);
        autoPassTimer = null;
    }
    window.location.href = url;
}

function handleDashboard() {
    if (roomData?.status === "active" && !gameFinished) {
        if (!confirm("Return to Dashboard? Your match remains active until you forfeit or it finishes.")) return;
    }
    leaveTo("dashboard.html");
}

headerDashboardButton?.addEventListener("click", handleDashboard);
dashboardButton?.addEventListener("click", handleDashboard);
errorDashboardButton?.addEventListener("click", () => leaveTo("dashboard.html"));
resultDashboardButton?.addEventListener("click", () => leaveTo("dashboard.html"));
viewLeaderboardButton?.addEventListener("click", () => leaveTo("hos.html"));
playAgainButton?.addEventListener("click", () => leaveTo("ludo-lobby.html"));

leaveButton?.addEventListener("click", async () => {
    if (!roomData || gameFinished || roomData.status !== "active") {
        leaveTo("dashboard.html");
        return;
    }
    if (roomData.game?.forfeited?.[currentUser.uid]) {
        leaveTo("dashboard.html");
        return;
    }
    if (!confirm("Leaving an active Ludo game counts as a forfeit (-500 CP). Continue?")) return;

    leaveButton.disabled = true;
    try {
        const res = await runTransaction(
            roomRef(),
            (room) => {
                if (!room || room.status !== "active" || !room.game) return;
                const g = room.game;
                if (!g.finishOrder) g.finishOrder = [];
                if (!g.forfeited) g.forfeited = {};
                if (!g.finishOrder.includes(currentUser.uid)) {
                    g.forfeited[currentUser.uid] = true;
                    g.finishOrder.push(currentUser.uid);
                }

                if (g.voteKick && g.voteKick.targetUid === currentUser.uid) {
                    g.voteKick = null;
                }
                clearVotesForUid(g, currentUser.uid);

                const remaining = g.turnOrder
                    .map((c) => getPlayerByColorFromRoom(room, c))
                    .filter((p) => p && !g.finishOrder.includes(p.uid));

                if (remaining.length <= 1) {
                    if (remaining.length === 1) {
                        const firstForfeitIdx = g.finishOrder.findIndex((id) => g.forfeited[id]);
                        if (firstForfeitIdx === -1) {
                            g.finishOrder.push(remaining[0].uid);
                        } else {
                            g.finishOrder.splice(firstForfeitIdx, 0, remaining[0].uid);
                        }
                    }
                    room.status = "finished";
                    g.phase = "done";
                    g.kickVotes = null;
                    g.voteKick = null;
                    g.finishedAt = Date.now();
                } else {
                    const turnColor = g.turnOrder[g.turnIndex % g.turnOrder.length];
                    if (turnColor === myColor) {
                        g.phase = "roll";
                        g.dice = null;
                        g.consecutiveSixes = 0;
                        g.turnIndex = findNextActiveIndex(room, g.turnIndex);
                    }
                }
                g.lastEvent = `${room.players?.[currentUser.uid]?.username || COLOR_LABELS[myColor]} forfeited.`;
                return room;
            },
            { applyLocally: false }
        );

        if (res.committed) {
            const latest = res.snapshot.val();
            await settleChaosPoints(latest.game?.finishOrder || [currentUser.uid], latest.game?.forfeited || { [currentUser.uid]: true });
        }
        leaveTo("dashboard.html");
    } catch (err) {
        console.error("LUDO FORFEIT ERROR:", err);
        leaveButton.disabled = false;
        alert("Unable to forfeit right now.");
    }
});
