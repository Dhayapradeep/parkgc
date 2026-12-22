import {
    ref,
    get,
    runTransaction,
    onValue
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

import {
    getAuth,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";

import { app, database } from "../firebase.js";
import { startPresenceTracking } from "./presence.js";

const auth = getAuth(app);
const ROOM_PATH = "ludoRooms";

// CP Rewards matching user specification:
// 1st: +3000, 2nd: +2000, 3rd: +1000, 4th: -500
const PLACEMENT_CP = [3000, 2000, 1000, -500];
const FORFEIT_CP = -500;

const COLOR_LABELS = {
    red: "RED",
    green: "GREEN",
    yellow: "YELLOW",
    blue: "BLUE"
};

const DICE_GLYPHS = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];

// Standard 52-square clockwise outer track ([row, col] on 15x15 grid)
const OUTER_TRACK = [
    [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],       // 0..4   (Red entry at 0)
    [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6], // 5..10
    [0, 7], [0, 8],                               // 11..12
    [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],       // 13..17 (Green entry at 13)
    [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14], // 18..23
    [7, 14], [8, 14],                             // 24..25
    [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],   // 26..30 (Yellow entry at 26)
    [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8], // 31..36
    [14, 7], [14, 6],                             // 37..38
    [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],   // 39..43 (Blue entry at 39)
    [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0], // 44..49
    [7, 0], [6, 0]                                // 50..51
];

const START_INDEX = {
    red: 0,
    green: 13,
    yellow: 26,
    blue: 39
};

const SAFE_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

const HOME_COLUMNS = {
    red:    [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
    green:  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
    yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
    blue:   [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]]
};

const HOME_PATH_COORDS = new Map();
Object.entries(HOME_COLUMNS).forEach(([color, coords]) => {
    coords.forEach(([r, c]) => {
        HOME_PATH_COORDS.set(`${r},${c}`, color);
    });
});

const TRACK_INDEX_BY_COORD = new Map();
OUTER_TRACK.forEach(([r, c], idx) => {
    TRACK_INDEX_BY_COORD.set(`${r},${c}`, idx);
});

const $ = (id) => document.getElementById(id);

const loadingCard = $("loadingCard");
const loadingText = $("loadingText");
const errorDashboardButton = $("errorDashboardButton");
const gameContent = $("gameContent");
const roomCodeDisplay = $("roomCodeDisplay");
const headerDashboardButton = $("headerDashboardButton");
const turnBanner = $("turnBanner");
const ludoBoard = $("ludoBoard");
const eventBanner = $("eventBanner");
const diceFace = $("diceFace");
const rollDiceButton = $("rollDiceButton");
const diceHint = $("diceHint");
const playersStatus = $("playersStatus");
const leaveButton = $("leaveButton");
const dashboardButton = $("dashboardButton");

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
let roomData = null;
let roomUnsubscribe = null;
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
    return Object.values(roomData?.players || {}).find((p) => p.color === color) || null;
}

function getActiveTurnColor(game) {
    const order = game?.turnOrder || [];
    if (!order.length) return null;
    return order[game.turnIndex % order.length];
}

function getNextTurnIndex(game, fromIndex) {
    const order = game.turnOrder || [];
    const finishSet = new Set(game.finishOrder || []);
    for (let i = 1; i <= order.length; i++) {
        const idx = (fromIndex + i) % order.length;
        const c = order[idx];
        const p = getPlayerByColorFromRoom(roomData, c);
        if (p && !finishSet.has(p.uid)) {
            return idx;
        }
    }
    return fromIndex;
}

function getPlayerByColorFromRoom(room, color) {
    return Object.values(room?.players || {}).find((p) => p.color === color) || null;
}

function getLegalTokenIndices(color, dice, tokensByColor) {
    const arr = tokensByColor?.[color] || [-1, -1, -1, -1];
    const legal = [];
    for (let i = 0; i < 4; i++) {
        const step = Number(arr[i]);
        if (step === 56) continue;
        if (step === -1) {
            if (dice === 6) legal.push(i);
        } else if (step + dice <= 56) {
            legal.push(i);
        }
    }
    return legal;
}

function stepToTrackIndex(color, step) {
    if (step < 0 || step > 50) return -1;
    return (START_INDEX[color] + step) % 52;
}

function getCoordForToken(color, step) {
    if (step >= 0 && step <= 50) {
        return OUTER_TRACK[stepToTrackIndex(color, step)];
    }
    if (step >= 51 && step <= 55) {
        return HOME_COLUMNS[color][step - 51];
    }
    return null;
}

function getPlacementDelta(uid, finishOrder, forfeitedMap) {
    if (forfeitedMap && forfeitedMap[uid]) return FORFEIT_CP;
    const idx = finishOrder.indexOf(uid);
    if (idx === -1) return 0;
    return PLACEMENT_CP[idx] ?? 0;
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
        roomCodeDisplay.textContent = roomCode;
        listenToRoom();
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
   RENDER GAME & BOARD
========================================================= */

function renderGame() {
    const game = roomData.game;
    const turnColor = getActiveTurnColor(game);
    const isMyTurn = turnColor === myColor && roomData.status === "active";
    const turnPlayer = getPlayerByColor(turnColor);
    const turnName = turnPlayer?.username || COLOR_LABELS[turnColor] || "Player";

    turnBanner.classList.toggle("my-turn", isMyTurn);
    turnBanner.textContent = isMyTurn
        ? (game.phase === "roll" ? "YOUR TURN — ROLL THE DICE!" : `YOUR TURN — MOVE A TOKEN (${game.dice})`)
        : `${COLOR_LABELS[turnColor]} • ${turnName}'s TURN`;

    eventBanner.textContent = game.lastEvent || "";

    diceFace.classList.remove("rolling");
    diceFace.textContent = game.dice ? DICE_GLYPHS[game.dice] : "🎲";

    rollDiceButton.disabled = !(isMyTurn && game.phase === "roll" && !busy);
    if (isMyTurn && game.phase === "roll") {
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

        const homeCount = (game.tokens?.[color] || []).filter((s) => Number(s) === 56).length;
        const finishIdx = p ? finishOrder.indexOf(p.uid) : -1;
        const meta = document.createElement("span");
        meta.className = "p-meta";
        if (p && game.forfeited?.[p.uid]) {
            meta.textContent = "LEFT";
        } else if (finishIdx !== -1) {
            meta.textContent = ["1ST", "2ND", "3RD", "4TH"][finishIdx] || "DONE";
        } else {
            meta.textContent = `${homeCount}/4 HOME`;
        }

        row.append(left, meta);
        playersStatus.appendChild(row);
    });

    const movableSet = new Set();
    if (isMyTurn && game.phase === "move" && game.dice) {
        getLegalTokenIndices(myColor, game.dice, game.tokens).forEach((idx) => {
            movableSet.add(`${myColor}-${idx}`);
        });
    }

    renderBoard(game, movableSet);

    // Clear stale auto-pass timer
    if (autoPassTimer) {
        clearTimeout(autoPassTimer);
        autoPassTimer = null;
    }
    if (isMyTurn && game.phase === "move" && movableSet.size === 0 && !busy) {
        autoPassTimer = setTimeout(() => passTurn(), 900);
    }
}

function renderBoard(game, movableSet) {
    ludoBoard.innerHTML = "";

    // Gather tokens by cell coordinate & yard
    const cellTokens = new Map();
    const yardTokens = { red: [], green: [], yellow: [], blue: [] };

    (game.turnOrder || []).forEach((color) => {
        const arr = game.tokens?.[color] || [];
        arr.forEach((stepRaw, tokenIdx) => {
            const step = Number(stepRaw);
            if (step === -1) {
                yardTokens[color].push({ color, tokenIdx });
            } else if (step >= 0 && step <= 55) {
                const coord = getCoordForToken(color, step);
                if (coord) {
                    const key = `${coord[0]},${coord[1]}`;
                    if (!cellTokens.has(key)) cellTokens.set(key, []);
                    cellTokens.get(key).push({ color, tokenIdx });
                }
            }
        });
    });

    // Helper to check if cell belongs to a yard or center
    function inYard(r, c) {
        if (r < 6 && c < 6) return true;
        if (r < 6 && c > 8) return true;
        if (r > 8 && c > 8) return true;
        if (r > 8 && c < 6) return true;
        if (r >= 6 && r <= 8 && c >= 6 && c <= 8) return true;
        return false;
    }

    // 4 Home Yards
    ["red", "green", "yellow", "blue"].forEach((color) => {
        const yard = document.createElement("div");
        yard.className = `home-yard ${color}`;

        const inner = document.createElement("div");
        inner.className = "yard-inner";

        for (let slotIdx = 0; slotIdx < 4; slotIdx++) {
            const slot = document.createElement("div");
            slot.className = "yard-slot";
            const tokenStep = Number(game.tokens?.[color]?.[slotIdx] ?? 56);
            if ((game.turnOrder || []).includes(color) && tokenStep === -1) {
                const tokenEl = createTokenElement(color, slotIdx, false, movableSet.has(`${color}-${slotIdx}`));
                slot.appendChild(tokenEl);
            }
            inner.appendChild(slot);
        }

        yard.appendChild(inner);
        ludoBoard.appendChild(yard);
    });

    // Center finish triangle
    const center = document.createElement("div");
    center.className = "center-home";
    center.innerHTML = `<span class="center-crown">👑</span>`;
    ludoBoard.appendChild(center);

    // Individual track & home column cells
    for (let r = 0; r < 15; r++) {
        for (let c = 0; c < 15; c++) {
            if (inYard(r, c)) continue;

            const cell = document.createElement("div");
            cell.className = "cell";
            cell.style.gridRow = String(r + 1);
            cell.style.gridColumn = String(c + 1);

            const key = `${r},${c}`;
            const trackIdx = TRACK_INDEX_BY_COORD.get(key);
            if (trackIdx !== undefined) {
                if (SAFE_INDICES.has(trackIdx)) cell.classList.add("safe-star");
                if (trackIdx === START_INDEX.red) cell.classList.add("path-red");
                if (trackIdx === START_INDEX.green) cell.classList.add("path-green");
                if (trackIdx === START_INDEX.yellow) cell.classList.add("path-yellow");
                if (trackIdx === START_INDEX.blue) cell.classList.add("path-blue");
            }

            const homeColor = HOME_PATH_COORDS.get(key);
            if (homeColor) cell.classList.add(`path-${homeColor}`);

            const occupants = cellTokens.get(key);
            if (occupants && occupants.length) {
                const stack = document.createElement("div");
                stack.className = "token-stack";
                const compact = occupants.length > 1;
                occupants.forEach((occ) => {
                    const tokEl = createTokenElement(
                        occ.color,
                        occ.tokenIdx,
                        compact,
                        movableSet.has(`${occ.color}-${occ.tokenIdx}`)
                    );
                    stack.appendChild(tokEl);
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
   DICE ROLL
========================================================= */

rollDiceButton.addEventListener("click", async () => {
    if (busy || gameFinished || !roomData || roomData.status !== "active") return;
    const game = roomData.game;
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
                const turnColor = g.turnOrder[g.turnIndex % g.turnOrder.length];
                if (turnColor !== myColor || g.phase !== "roll") return;

                const myName = room.players?.[currentUser.uid]?.username || COLOR_LABELS[myColor];
                const nextSixes = rolled === 6 ? Number(g.consecutiveSixes || 0) + 1 : 0;

                // Standard rule: 3 consecutive sixes forfeits the turn
                if (nextSixes >= 3) {
                    g.dice = rolled;
                    g.consecutiveSixes = 0;
                    g.phase = "roll";
                    g.turnIndex = findNextActiveIndex(room, g.turnIndex);
                    g.lastEvent = `${myName} rolled three 6s in a row — turn skipped!`;
                    g.updatedAt = Date.now();
                    return room;
                }

                const legal = getLegalTokenIndices(myColor, rolled, g.tokens);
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

function findNextActiveIndex(room, fromIndex) {
    const g = room.game;
    const order = g.turnOrder || [];
    const finishSet = new Set(g.finishOrder || []);
    for (let i = 1; i <= order.length; i++) {
        const idx = (fromIndex + i) % order.length;
        const color = order[idx];
        const p = getPlayerByColorFromRoom(room, color);
        if (p && !finishSet.has(p.uid)) return idx;
    }
    return fromIndex;
}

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
   MOVE TOKEN
========================================================= */

async function moveToken(tokenIdx) {
    if (busy || gameFinished || !roomData || roomData.status !== "active") return;
    const game = roomData.game;
    if (getActiveTurnColor(game) !== myColor || game.phase !== "move" || !game.dice) return;

    busy = true;

    try {
        await runTransaction(
            roomRef(),
            (room) => {
                if (!room || room.status !== "active" || !room.game) return;
                const g = room.game;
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
                    if (curStep + dice > 56) return;
                    nextStep = curStep + dice;
                }

                tokens[tokenIdx] = nextStep;
                const myName = room.players?.[currentUser.uid]?.username || COLOR_LABELS[myColor];
                let bonusTurn = dice === 6;
                let eventMsg = curStep === -1
                    ? `${myName} unlocked a token!`
                    : `${myName} moved ${dice} space${dice > 1 ? "s" : ""}.`;

                // Capture check on non-safe outer track squares
                if (nextStep >= 0 && nextStep <= 50) {
                    const destTrackIdx = stepToTrackIndex(myColor, nextStep);
                    if (!SAFE_INDICES.has(destTrackIdx)) {
                        let captured = 0;
                        g.turnOrder.forEach((otherColor) => {
                            if (otherColor === myColor) return;
                            const otherTokens = g.tokens[otherColor] || [];
                            for (let j = 0; j < 4; j++) {
                                const oStep = Number(otherTokens[j]);
                                if (oStep >= 0 && oStep <= 50 && stepToTrackIndex(otherColor, oStep) === destTrackIdx) {
                                    otherTokens[j] = -1;
                                    captured++;
                                }
                            }
                        });
                        if (captured > 0) {
                            bonusTurn = true;
                            eventMsg = `${myName} knocked a rival back to base! Bonus roll!`;
                        }
                    }
                }

                if (nextStep === 56) {
                    bonusTurn = true;
                    eventMsg = `${myName} brought a token home!`;
                }

                // Check if this player finished all 4 tokens
                if (!g.finishOrder) g.finishOrder = [];
                if (!g.forfeited) g.forfeited = {};
                const allHome = tokens.every((s) => Number(s) === 56);
                if (allHome && !g.finishOrder.includes(currentUser.uid)) {
                    // Insert before any forfeited players so winners always rank ahead of forfeits
                    const firstForfeitIdx = g.finishOrder.findIndex((id) => g.forfeited[id]);
                    if (firstForfeitIdx === -1) {
                        g.finishOrder.push(currentUser.uid);
                    } else {
                        g.finishOrder.splice(firstForfeitIdx, 0, currentUser.uid);
                    }
                    const actualRank = g.finishOrder.indexOf(currentUser.uid);
                    const place = ["1ST", "2ND", "3RD", "4TH"][actualRank] || "DONE";
                    eventMsg = `🏁 ${myName} finished ${place}!`;
                    bonusTurn = false;
                }

                // Check if match is complete (only 1 unfinished player remains)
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
    const myRank = finishOrder.indexOf(currentUser.uid);
    const myDelta = getPlacementDelta(currentUser.uid, finishOrder, forfeitedMap);

    const medals = ["🥇", "🥈", "🥉", "4️⃣"];
    const rankText = ["1ST PLACE", "2ND PLACE", "3RD PLACE", "4TH PLACE"];

    resultIcon.textContent = myRank === 0 ? "🏆" : (myRank === 1 ? "🥈" : (myRank === 2 ? "🥉" : "🎲"));
    resultTitle.textContent = myRank !== -1 ? rankText[myRank] || "FINISHED" : "GAME OVER";
    resultSubtitle.textContent = forfeitedMap[currentUser.uid]
        ? "You forfeited the match."
        : "Final Ludo Standings";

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
        left.textContent = `${medals[idx] || `#${idx + 1}`} ${p?.username || "Player"} (${colorTag})${forfeitedMap[uid] ? " — Forfeited" : ""}`;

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
                resultCpNote.textContent = "Chaos Points already updated for this match.";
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
