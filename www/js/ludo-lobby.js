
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
const MAX_PLAYERS = 4;
const MIN_PLAYERS = 2;

const COLORS = ["red", "green", "yellow", "blue"];

const COLOR_LABELS = {
    red: "RED",
    green: "GREEN",
    yellow: "YELLOW",
    blue: "BLUE"
};

const $ = (id) => document.getElementById(id);

const backButton = $("backButton");
const createRoomBtn = $("createRoomBtn");
const joinRoomBtn = $("joinRoomBtn");
const roomCodeInput = $("roomCodeInput");
const lobbyMessage = $("lobbyMessage");

const setupCard = $("setupCard");
const roomCard = $("roomCard");
const roomCodeDisplay = $("roomCodeDisplay");
const copyRoomCodeBtn = $("copyRoomCodeBtn");
const roomStatus = $("roomStatus");
const playerCount = $("playerCount");
const playersList = $("playersList");
const startGameBtn = $("startGameBtn");
const hostHint = $("hostHint");
const leaveRoomBtn = $("leaveRoomBtn");

let currentUser = null;
let currentUsername = "Player";
let currentRoomCode = null;
let currentRoom = null;
let roomUnsubscribe = null;
let busy = false;


// --------------------------------------------------
// GENERAL HELPERS
// --------------------------------------------------

function showMessage(msg, type = "error") {
    lobbyMessage.textContent = msg;
    lobbyMessage.className = `message ${type}`;
}

function hideMessage() {
    lobbyMessage.className = "message hidden";
}

function setBusy(value) {
    busy = value;
    createRoomBtn.disabled = value;
    joinRoomBtn.disabled = value;
    roomCodeInput.disabled = value;
}

function generateRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";

    for (let i = 0; i < 6; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
    }

    return code;
}

function isValidRoomCode(code) {
    return /^[A-HJ-NP-Z2-9]{6}$/.test(code);
}

function roomRef(code) {
    return ref(database, `${ROOM_PATH}/${code}`);
}

function stopRoomListener() {
    if (roomUnsubscribe) {
        roomUnsubscribe();
        roomUnsubscribe = null;
    }
}


// --------------------------------------------------
// AUTHENTICATION
// --------------------------------------------------

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }

    currentUser = user;

    startPresenceTracking(database, user.uid);

    try {
        const snap = await get(ref(database, `users/${user.uid}`));

        if (snap.exists()) {
            const p = snap.val();

            currentUsername =
                p.username ||
                p.displayName ||
                user.displayName ||
                "Player";
        } else {
            currentUsername = user.displayName || "Player";
        }
    } catch (err) {
        console.error("USERNAME LOAD ERROR:", err);
        currentUsername = user.displayName || "Player";
    }

    hideMessage();
});


// --------------------------------------------------
// BACK BUTTON
// --------------------------------------------------

backButton?.addEventListener("click", () => {
    if (currentRoom && currentRoom.status === "waiting") {
        if (!confirm("Leave the Ludo lobby and return to Dashboard?")) {
            return;
        }
    }

    stopRoomListener();
    window.location.href = "dashboard.html";
});


// --------------------------------------------------
// ROOM CODE INPUT
// --------------------------------------------------

roomCodeInput.addEventListener("input", () => {
    roomCodeInput.value = roomCodeInput.value
        .toUpperCase()
        .replace(/[^A-HJ-NP-Z2-9]/g, "")
        .slice(0, 6);
});

roomCodeInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
        joinRoom();
    }
});


// --------------------------------------------------
// CREATE ROOM
// --------------------------------------------------

createRoomBtn.addEventListener("click", async () => {
    if (!currentUser || busy) return;

    setBusy(true);
    showMessage("Creating your Ludo room...", "success");

    try {
        let createdCode = null;

        for (let attempt = 0; attempt < 10; attempt++) {
            const code = generateRoomCode();

            const res = await runTransaction(
                roomRef(code),
                (room) => {
                    if (room !== null) return;

                    return {
                        host: currentUser.uid,
                        status: "waiting",
                        createdAt: Date.now(),

                        players: {
                            [currentUser.uid]: {
                                uid: currentUser.uid,
                                username: currentUsername,
                                color: "red",
                                seat: 0,
                                connected: true,
                                joinedAt: Date.now()
                            }
                        }
                    };
                },
                { applyLocally: false }
            );

            if (res.committed) {
                createdCode = code;
                break;
            }
        }

        if (!createdCode) {
            throw new Error(
                "Could not allocate a unique room code. Please try again."
            );
        }

        currentRoomCode = createdCode;

        showMessage(
            `Room ${createdCode} created! Share the code with up to 3 friends.`,
            "success"
        );

        listenToRoom(createdCode);

    } catch (err) {
        console.error("LUDO CREATE ERROR:", err);
        showMessage(err.message || "Failed to create room.");

    } finally {
        setBusy(false);
    }
});


// --------------------------------------------------
// JOIN ROOM
// --------------------------------------------------

joinRoomBtn.addEventListener("click", joinRoom);

async function joinRoom() {
    if (!currentUser || busy) return;

    const code = roomCodeInput.value.trim().toUpperCase();

    if (!isValidRoomCode(code)) {
        showMessage("Enter a valid 6-character room code.");
        return;
    }

    setBusy(true);
    showMessage("Joining room...", "success");

    try {
        // First fetch the existing room from Firebase.
        const roomSnapshot = await get(roomRef(code));

        if (!roomSnapshot.exists()) {
            throw new Error("Room not found. Check the code.");
        }

        const initialRoom = roomSnapshot.val();

        if (initialRoom.status !== "waiting") {
            throw new Error("This game has already started.");
        }

        if (!initialRoom.players) {
            throw new Error("Invalid room data. Players are missing.");
        }

        if (Object.keys(initialRoom.players).length >= MAX_PLAYERS &&
            !initialRoom.players[currentUser.uid]) {
            throw new Error("This room is full (4 / 4).");
        }

        let joinFailure = null;

        const res = await runTransaction(
            roomRef(code),

            (room) => {
                /*
                 * IMPORTANT:
                 * Firebase may initially provide null here even though
                 * the room was successfully fetched above.
                 *
                 * Use the fetched room as the initial transaction data.
                 */
                const baseRoom = room == null ? initialRoom : room;

                if (!baseRoom || baseRoom.status !== "waiting") {
                    joinFailure = "This game has already started.";
                    return;
                }

                if (!baseRoom.players) {
                    joinFailure = "Invalid room data. Players are missing.";
                    return;
                }

                // Copy the room and players before modifying them.
                const updatedRoom = {
                    ...baseRoom,
                    players: { ...baseRoom.players }
                };

                // Handle an existing player reconnecting.
                if (updatedRoom.players[currentUser.uid]) {
                    updatedRoom.players[currentUser.uid] = {
                        ...updatedRoom.players[currentUser.uid],
                        connected: true
                    };

                    joinFailure = null;
                    return updatedRoom;
                }

                const existing = Object.values(updatedRoom.players);

                if (existing.length >= MAX_PLAYERS) {
                    joinFailure = "This room is full (4 / 4).";
                    return;
                }

                const usedColors = new Set(
                    existing.map((player) => player.color)
                );

                const freeSeat = COLORS.findIndex(
                    (color) => !usedColors.has(color)
                );

                if (freeSeat === -1) {
                    joinFailure = "No available player color.";
                    return;
                }

                const selectedColor = COLORS[freeSeat];

                updatedRoom.players[currentUser.uid] = {
                    uid: currentUser.uid,
                    username: currentUsername,
                    color: selectedColor,
                    seat: freeSeat,
                    connected: true,
                    joinedAt: Date.now()
                };

                joinFailure = null;

                return updatedRoom;
            },

            { applyLocally: false }
        );

        if (!res.committed) {
            // Fetch the latest room to give a useful error.
            const latestSnapshot = await get(roomRef(code));

            if (!latestSnapshot.exists()) {
                throw new Error("Room no longer exists.");
            }

            const latest = latestSnapshot.val();

            if (latest.status !== "waiting") {
                throw new Error("This game has already started.");
            }

            if (
                Object.keys(latest.players || {}).length >= MAX_PLAYERS &&
                !latest.players?.[currentUser.uid]
            ) {
                throw new Error("This room is full (4 / 4).");
            }

            throw new Error(
                joinFailure || "Could not join the room. Please try again."
            );
        }

        currentRoomCode = code;

        showMessage("Joined the room!", "success");

        listenToRoom(code);

    } catch (err) {
        console.error("LUDO JOIN ERROR:", err);
        showMessage(err.message || "Unable to join room.");

    } finally {
        setBusy(false);
    }
}


// --------------------------------------------------
// LISTEN TO ROOM UPDATES
// --------------------------------------------------

function listenToRoom(code) {
    stopRoomListener();

    currentRoomCode = code;

    roomUnsubscribe = onValue(
        roomRef(code),

        (snapshot) => {
            if (!snapshot.exists()) {
                stopRoomListener();

                currentRoom = null;
                currentRoomCode = null;

                roomCard.classList.add("hidden");
                setupCard.classList.remove("hidden");

                showMessage("This room no longer exists.");

                return;
            }

            currentRoom = snapshot.val();

            renderRoom();

            if (currentRoom.status === "active") {
                window.location.href =
                    `ludo.html?room=${encodeURIComponent(code)}`;
            }
        },

        (err) => {
            console.error("LUDO ROOM LISTENER ERROR:", err);

            showMessage(
                "Unable to receive room updates: " + err.message
            );
        }
    );
}


// --------------------------------------------------
// RENDER ROOM
// --------------------------------------------------

function renderRoom() {
    if (!currentRoom || !currentUser) return;

    setupCard.classList.add("hidden");
    roomCard.classList.remove("hidden");

    roomCodeDisplay.textContent = currentRoomCode;

    const players = Object.values(currentRoom.players || {});

    playerCount.textContent = `${players.length} / ${MAX_PLAYERS}`;

    playersList.innerHTML = "";

    COLORS.forEach((color) => {
        const player = players.find((p) => p.color === color);

        const item = document.createElement("div");
        item.className = "player";

        const left = document.createElement("div");
        left.className = "player-left";

        const dot = document.createElement("div");
        dot.className = `color-dot ${color}`;

        const label = document.createElement("span");

        label.textContent = player
            ? `${COLOR_LABELS[color]} — ${player.username || "Player"}`
            : `${COLOR_LABELS[color]} — Waiting...`;

        left.append(dot, label);
        item.appendChild(left);

        if (player && player.uid === currentRoom.host) {
            const badge = document.createElement("span");

            badge.className = "host-badge";
            badge.textContent = "HOST";

            item.appendChild(badge);
        }

        playersList.appendChild(item);
    });

    const isHost = currentRoom.host === currentUser.uid;

    const canStart =
        isHost &&
        players.length >= MIN_PLAYERS &&
        currentRoom.status === "waiting";

    roomStatus.textContent =
        players.length < MIN_PLAYERS
            ? "Waiting for more players..."
            : players.length < MAX_PLAYERS
                ? `${players.length} players ready! More can join or start now.`
                : "Room full (4 / 4)! Ready to start!";

    startGameBtn.disabled = !canStart;

    startGameBtn.textContent = isHost
        ? "START GAME"
        : "WAITING FOR HOST";

    hostHint.textContent = isHost
        ? "Minimum 2 players required (up to 4 players)."
        : "The host will start the game when everyone is ready.";
}


// --------------------------------------------------
// START GAME
// --------------------------------------------------

startGameBtn.addEventListener("click", async () => {
    if (!currentUser || !currentRoomCode || !currentRoom) return;

    if (currentRoom.host !== currentUser.uid) return;

    startGameBtn.disabled = true;

    try {
        const res = await runTransaction(
            roomRef(currentRoomCode),

            (room) => {
                if (
                    !room ||
                    room.status !== "waiting" ||
                    room.host !== currentUser.uid
                ) {
                    return;
                }

                const players = Object.values(room.players || {});

                if (players.length < MIN_PLAYERS) return;

                // Sort by seat order: red, green, yellow, blue.
                const orderedColors = COLORS.filter(
                    (color) => players.some((p) => p.color === color)
                );

                const tokens = {};

                orderedColors.forEach((color) => {
                    tokens[color] = [-1, -1, -1, -1];
                });

                room.status = "active";

                room.game = {
                    turnOrder: orderedColors,
                    turnIndex: 0,
                    phase: "roll",
                    dice: null,
                    consecutiveSixes: 0,
                    tokens,
                    finishOrder: [],
                    forfeited: {},
                    lastEvent: `${COLOR_LABELS[orderedColors[0]]} rolls first!`,
                    startedAt: Date.now(),
                    updatedAt: Date.now()
                };

                room.rewards = {};

                return room;
            },

            { applyLocally: false }
        );

        if (!res.committed) {
            throw new Error(
                "Game could not start. Make sure at least 2 players are in the room."
            );
        }

        window.location.href =
            `ludo.html?room=${encodeURIComponent(currentRoomCode)}`;

    } catch (err) {
        console.error("LUDO START ERROR:", err);

        showMessage(err.message || "Unable to start game.");

        startGameBtn.disabled = false;
    }
});


// --------------------------------------------------
// COPY ROOM CODE
// --------------------------------------------------

copyRoomCodeBtn.addEventListener("click", async () => {
    if (!currentRoomCode) return;

    const done = () => {
        copyRoomCodeBtn.textContent = "✓ COPIED";

        setTimeout(() => {
            copyRoomCodeBtn.textContent = "📋 COPY";
        }, 1500);
    };

    try {
        await navigator.clipboard.writeText(currentRoomCode);
        done();

    } catch {
        let temp = null;

        try {
            temp = document.createElement("textarea");

            temp.value = currentRoomCode;
            temp.style.position = "fixed";
            temp.style.opacity = "0";

            document.body.appendChild(temp);

            temp.select();

            if (document.execCommand("copy")) {
                done();
            } else {
                showMessage("Copy failed. Please copy the room code manually.");
            }

        } catch {
            showMessage("Copy failed. Please copy the room code manually.");

        } finally {
            temp?.remove();
        }
    }
});


// --------------------------------------------------
// LEAVE ROOM
// --------------------------------------------------

leaveRoomBtn.addEventListener("click", async () => {
    if (busy) return;

    if (!currentUser || !currentRoomCode) {
        window.location.href = "dashboard.html";
        return;
    }

    if (!confirm("Are you sure you want to leave this Ludo room?")) {
        return;
    }

    leaveRoomBtn.disabled = true;

    try {
        const res = await runTransaction(
            roomRef(currentRoomCode),

            (room) => {
                if (!room) return;

                if (room.status === "active") return;

                if (
                    room.host === currentUser.uid &&
                    room.status === "waiting"
                ) {
                    return null;
                }

                if (room.players) {
                    delete room.players[currentUser.uid];
                }

                return room;
            },

            { applyLocally: false }
        );

        if (!res.committed) {
            const latest = await get(roomRef(currentRoomCode));

            if (
                latest.exists() &&
                latest.val()?.status === "active"
            ) {
                window.location.href =
                    `ludo.html?room=${encodeURIComponent(currentRoomCode)}`;

                return;
            }
        }

        stopRoomListener();

        window.location.href = "dashboard.html";

    } catch (err) {
        console.error("LUDO LEAVE ERROR:", err);

        showMessage(err.message || "Unable to leave room.");

        leaveRoomBtn.disabled = false;
    }
});


// --------------------------------------------------
// INITIAL STATE
// --------------------------------------------------

startGameBtn.disabled = true;
roomCard.classList.add("hidden");
hideMessage();
