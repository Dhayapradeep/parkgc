import {
    ref,
    get,
    runTransaction,
    onValue,
    remove,
    update
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

import {
    getAuth,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";

import {
    app,
    database
} from "../firebase.js";


/* =====================================
   FIREBASE
===================================== */

const auth = getAuth(app);

const ROOM_PATH = "chessRooms";

const INITIAL_FEN =
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const MATCH_TIME = 10 * 60 * 1000;


/* =====================================
   DOM ELEMENTS
===================================== */

const $ = (id) => document.getElementById(id);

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
const leaveRoomBtn = $("leaveRoomBtn");
const backButton = $("backButton");


/* =====================================
   STATE
===================================== */

let currentUser = null;
let currentUsername = "Player";

let currentRoomCode = null;
let currentRoom = null;

let roomUnsubscribe = null;

let busy = false;


/* =====================================
   HELPERS
===================================== */

function showMessage(message, type = "error") {

    lobbyMessage.textContent = message;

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

        code += chars[
            Math.floor(Math.random() * chars.length)
        ];

    }

    return code;

}

function roomReference(code) {

    return ref(database, `${ROOM_PATH}/${code}`);

}

function getPlayerCount(room) {

    return Object.keys(room?.players || {}).length;

}

function isValidRoomCode(code) {

    return /^[A-HJ-NP-Z2-9]{6}$/.test(code);

}

function stopRoomListener() {

    if (roomUnsubscribe) {

        roomUnsubscribe();

        roomUnsubscribe = null;

    }

}


/* =====================================
   AUTHENTICATION
===================================== */

onAuthStateChanged(auth, async (user) => {

    if (!user) {

        window.location.href = "login.html";

        return;

    }

    currentUser = user;

    try {

        await loadUserProfile();

    } catch (error) {

        console.error("Profile loading error:", error);

        currentUsername = "Player";

    }

    hideMessage();

});


/* =====================================
   USER PROFILE
===================================== */

async function loadUserProfile() {

    const userRef = ref(
        database,
        `users/${currentUser.uid}`
    );

    const snapshot = await get(userRef);

    if (snapshot.exists()) {

        const profile = snapshot.val();

        currentUsername =
            profile.username ||
            profile.displayName ||
            currentUser.displayName ||
            "Player";

    } else {

        currentUsername =
            currentUser.displayName || "Player";

    }

}


/* =====================================
   CREATE ROOM
===================================== */

createRoomBtn.addEventListener("click", async () => {

    if (!currentUser || busy) return;

    setBusy(true);

    hideMessage();

    showMessage("Creating your Chess room...", "success");

    try {

        let createdCode = null;

        for (let attempt = 0; attempt < 10; attempt++) {

            const code = generateRoomCode();

            const roomRef = roomReference(code);

            const result = await runTransaction(
                roomRef,
                (room) => {

                    if (room !== null) {

                        return;

                    }

                    return {

                        host: currentUser.uid,

                        status: "waiting",

                        createdAt: Date.now(),

                        players: {

                            [currentUser.uid]: {

                                uid: currentUser.uid,

                                username: currentUsername,

                                color: "white",

                                connected: true,

                                joinedAt: Date.now()

                            }

                        }

                    };

                },
                { applyLocally: false }
            );

            if (result.committed) {

                createdCode = code;

                break;

            }

        }

        if (!createdCode) {

            throw new Error(
                "Unable to create a unique room after multiple attempts."
            );

        }

        currentRoomCode = createdCode;

        showMessage(
            `Room ${createdCode} created successfully.`,
            "success"
        );

        listenToRoom(createdCode);

    } catch (error) {

        console.error(
            "CREATE ROOM ERROR:",
            error.code,
            error.message,
            error
        );

        showMessage(
            `Room creation failed: ${error.message || "Unknown error"}`
        );

    } finally {

        setBusy(false);

    }

});


/* =====================================
   JOIN ROOM
===================================== */

joinRoomBtn.addEventListener("click", joinRoom);

roomCodeInput.addEventListener("keydown", (event) => {

    if (event.key === "Enter") {

        joinRoom();

    }

});


async function joinRoom() {

    if (!currentUser) {
        showMessage("Authentication is still loading. Please wait.");
        return;
    }

    if (busy) return;

    const code = roomCodeInput.value.trim().toUpperCase();

    if (!isValidRoomCode(code)) {
        showMessage("Enter a valid six-character room code.");
        return;
    }

    setBusy(true);
    hideMessage();
    showMessage("Checking room and joining...", "success");

    console.log("========== CHESS JOIN ==========");
    console.log("Room code:", code);
    console.log("User UID:", currentUser.uid);
    console.log("Username:", currentUsername);

    try {

        const roomRef = roomReference(code);

        // First, retrieve the existing room from Firebase.
        const roomSnapshot = await get(roomRef);

        if (!roomSnapshot.exists()) {
            throw new Error("Room not found. Check the code.");
        }

        const initialRoom = roomSnapshot.val();

        console.log("Room fetched successfully:", initialRoom);

        if (initialRoom.status !== "waiting") {
            throw new Error("This game has already started.");
        }

        let firstTransactionAttempt = true;

        const result = await runTransaction(
            roomRef,
            (room) => {

                console.log("Transaction received room:", room);

                // Firebase may initially supply null because
                // this location is not in the local cache.
                if (room === null && firstTransactionAttempt) {
                    room = initialRoom;
                }

                firstTransactionAttempt = false;

                // If the room is actually missing, abort.
                if (room === null) {
                    return;
                }

                if (room.status !== "waiting") {
                    return;
                }

                if (!room.host || !room.players) {
                    return;
                }

                const players = room.players;

                // Existing player reconnecting.
                if (players[currentUser.uid]) {

                    players[currentUser.uid].connected = true;

                    return room;
                }

                // Maximum two players.
                if (Object.keys(players).length >= 2) {
                    return;
                }

                // White player must already exist.
                const whiteExists = Object.values(players).some(
                    player => player.color === "white"
                );

                if (!whiteExists) {
                    return;
                }

                // Add Black player.
                room.players[currentUser.uid] = {
                    uid: currentUser.uid,
                    username: currentUsername,
                    color: "black",
                    connected: true,
                    joinedAt: Date.now()
                };

                return room;
            },
            { applyLocally: false }
        );

        console.log("Transaction committed:", result.committed);
        console.log("Transaction result:", result.snapshot.val());

        if (!result.committed) {

            const latestSnapshot = await get(roomRef);

            if (!latestSnapshot.exists()) {
                throw new Error("Room not found. Check the code.");
            }

            const latestRoom = latestSnapshot.val();
            const players = latestRoom.players || {};

            if (latestRoom.status !== "waiting") {
                throw new Error("This game has already started.");
            }

            if (players[currentUser.uid]) {
                throw new Error("You are already in this room. Please refresh.");
            }

            if (Object.keys(players).length >= 2) {
                throw new Error("This room is full.");
            }

            throw new Error(
                "Joining failed. Please check the room data and try again."
            );
        }

        currentRoomCode = code;

        showMessage("Successfully joined the room!", "success");

        listenToRoom(code);

    } catch (error) {

        console.error("JOIN ROOM ERROR:", error);

        showMessage(
            error.message || "Unable to join the room."
        );

    } finally {

        setBusy(false);

    }

}



/* =====================================
   LISTEN TO ROOM
===================================== */

function listenToRoom(code) {

    stopRoomListener();

    currentRoomCode = code;

    const roomRef = roomReference(code);

    roomUnsubscribe = onValue(
        roomRef,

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
                    `chess.html?room=${encodeURIComponent(code)}`;

            }

        },

        (error) => {

            console.error(
                "ROOM LISTENER ERROR:",
                error.code,
                error.message
            );

            showMessage(
                "Unable to receive room updates: " + error.message
            );

        }

    );

}


/* =====================================
   RENDER ROOM
===================================== */

function renderRoom() {

    if (!currentRoom || !currentUser) return;

    setupCard.classList.add("hidden");
    roomCard.classList.remove("hidden");

    roomCodeDisplay.textContent = currentRoomCode;

    const players = Object.values(
        currentRoom.players || {}
    );

    const count = players.length;

    playerCount.textContent = `${count} / 2`;

    const whitePlayer = players.find(
        player => player.color === "white"
    );

    const blackPlayer = players.find(
        player => player.color === "black"
    );

    playersList.innerHTML = "";
    renderPlayer(whitePlayer, "white", "WHITE");
    renderPlayer(blackPlayer, "black", "BLACK");

    const host = currentRoom.host === currentUser.uid;

    if (count < 2) {

        roomStatus.textContent = "Waiting for the Black player...";

    } else {

        roomStatus.textContent = "Both players have joined!";

    }

    startGameBtn.disabled = !host || count !== 2 ||
        currentRoom.status !== "waiting";

    startGameBtn.textContent = host
        ? "START GAME"
        : "WAITING FOR HOST";

}


/* =====================================
   RENDER PLAYER
===================================== */

function renderPlayer(player, color, label) {

    const item = document.createElement("div");

    item.className = "player";

    const left = document.createElement("div");

    left.className = "player-left";

    const disc = document.createElement("div");

    disc.className = `player-disc ${color}`;

    const name = document.createElement("span");

    name.textContent = player
        ? `${label} — ${player.username || "Player"}`
        : `${label} — Waiting...`;

    left.appendChild(disc);
    left.appendChild(name);

    item.appendChild(left);

    if (player && player.uid === currentRoom.host) {

        const badge = document.createElement("span");

        badge.className = "host-badge";

        badge.textContent = "HOST";

        item.appendChild(badge);

    }

    playersList.appendChild(item);

}


/* =====================================
   START GAME
===================================== */

startGameBtn.addEventListener("click", startGame);

async function startGame() {

    if (!currentUser || !currentRoomCode || !currentRoom) {

        return;

    }

    if (currentRoom.host !== currentUser.uid) {

        showMessage("Only the host can start the game.");

        return;

    }

    startGameBtn.disabled = true;

    try {

        const roomRef = roomReference(currentRoomCode);

        const result = await runTransaction(
            roomRef,
            (room) => {

                if (!room) return;

                if (room.host !== currentUser.uid) return;

                if (room.status !== "waiting") return;

                const players = Object.values(room.players || {});

                if (players.length !== 2) return;

                const hasWhite = players.some(
                    player => player.color === "white"
                );

                const hasBlack = players.some(
                    player => player.color === "black"
                );

                if (!hasWhite || !hasBlack) return;

                const now = Date.now();

                room.status = "active";

                room.game = {

                    fen: INITIAL_FEN,

                    turn: "white",

                    moves: [],

                    clocks: {

                        white: MATCH_TIME,

                        black: MATCH_TIME

                    },

                    startedAt: now,

                    lastMoveAt: now,

                    result: null,

                    drawOffer: null

                };

                return room;

            },
            { applyLocally: false }
        );

        if (!result.committed) {

            throw new Error(
                "Game could not start. Confirm that both players are present."
            );

        }

        window.location.href =
            `chess.html?room=${encodeURIComponent(currentRoomCode)}`;

    } catch (error) {

        console.error(
            "START GAME ERROR:",
            error.code,
            error.message,
            error
        );

        showMessage(error.message || "Unable to start the game.");

        startGameBtn.disabled = false;

    }

}


/* =====================================
   DASHBOARD BACK BUTTON
===================================== */

if (backButton) {

    backButton.addEventListener("click", () => {

        if (currentRoom && currentRoom.status === "waiting") {

            const confirmed = confirm(
                "Leave the lobby and return to Dashboard?"
            );

            if (!confirmed) return;

        }

        stopRoomListener();

        window.location.href = "dashboard.html";

    });

}


/* =====================================
   COPY ROOM CODE
===================================== */

copyRoomCodeBtn.addEventListener("click", async () => {

    if (!currentRoomCode) return;

    const showCopied = () => {

        copyRoomCodeBtn.textContent = "✓ COPIED";

        setTimeout(() => {

            copyRoomCodeBtn.textContent = "📋 COPY";

        }, 1500);

    };

    try {

        await navigator.clipboard.writeText(currentRoomCode);

        showCopied();

    } catch {

        try {

            const temp = document.createElement("textarea");

            temp.value = currentRoomCode;

            temp.setAttribute("readonly", "");

            temp.style.position = "fixed";

            temp.style.opacity = "0";

            document.body.appendChild(temp);

            temp.select();

            const copied = document.execCommand("copy");

            document.body.removeChild(temp);

            if (copied) {

                showCopied();

                return;

            }

        } catch (fallbackError) {

            console.error("COPY FALLBACK ERROR:", fallbackError);

        }

        showMessage(
            "Copy failed. Please select and copy the room code manually."
        );

    }

});


/* =====================================
   LEAVE ROOM
===================================== */

leaveRoomBtn.addEventListener("click", async () => {

    if (busy) return;

    if (!currentUser || !currentRoomCode) {

        window.location.href = "dashboard.html";

        return;

    }

    const confirmed = confirm(
        "Are you sure you want to leave this Chess room?"
    );

    if (!confirmed) return;

    leaveRoomBtn.disabled = true;

    try {

        const roomRef = roomReference(currentRoomCode);

        const result = await runTransaction(
            roomRef,
            (room) => {

                if (!room) return;

                const players = room.players || {};

                if (!players[currentUser.uid]) return room;

                // Host leaving deletes a waiting room.
                if (
                    room.host === currentUser.uid &&
                    room.status === "waiting"
                ) {

                    return null;

                }

                // A player leaving an active game is handled
                // by the game module.
                if (room.status === "active") {

                    return;

                }

                delete room.players[currentUser.uid];

                return room;

            },
            { applyLocally: false }
        );

        if (!result.committed) {

            const latest = await get(roomRef);

            if (latest.exists() && latest.val()?.status === "active") {

                window.location.href =
                    `chess.html?room=${encodeURIComponent(currentRoomCode)}`;

                return;

            }

            if (latest.exists()) {

                throw new Error(
                    "Unable to leave. Please try again."
                );

            }

        }

        stopRoomListener();

        window.location.href = "dashboard.html";

    } catch (error) {

        console.error(
            "LEAVE ROOM ERROR:",
            error.code,
            error.message,
            error
        );

        showMessage(error.message || "Unable to leave the room.");

        leaveRoomBtn.disabled = false;

    }

});


/* =====================================
   INPUT FORMATTING
===================================== */

roomCodeInput.addEventListener("input", () => {

    roomCodeInput.value = roomCodeInput.value
        .toUpperCase()
        .replace(/[^A-HJ-NP-Z2-9]/g, "")
        .slice(0, 6);

});


/* =====================================
   INITIAL STATE
===================================== */

startGameBtn.disabled = true;

roomCard.classList.add("hidden");

hideMessage();