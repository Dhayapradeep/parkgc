
import {
    ref,
    get,
    runTransaction,
    onValue,
    remove
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

import {
    getAuth,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";

import {
    app,
    database
} from "../firebase.js";


/* =========================
   FIREBASE
========================= */

const auth = getAuth(app);


/* =========================
   ELEMENTS
========================= */

const createRoomBtn =
    document.getElementById("createRoomBtn");

const joinRoomBtn =
    document.getElementById("joinRoomBtn");

const roomCodeInput =
    document.getElementById("roomCodeInput");

const lobbyMessage =
    document.getElementById("lobbyMessage");

const setupCard =
    document.getElementById("setupCard");

const roomCard =
    document.getElementById("roomCard");

const roomCodeDisplay =
    document.getElementById("roomCodeDisplay");

const copyRoomCodeBtn =
    document.getElementById("copyRoomCodeBtn");

const roomStatus =
    document.getElementById("roomStatus");

const playerCount =
    document.getElementById("playerCount");

const playersList =
    document.getElementById("playersList");

const startGameBtn =
    document.getElementById("startGameBtn");

const leaveRoomBtn =
    document.getElementById("leaveRoomBtn");


/* =========================
   VARIABLES
========================= */

let currentUser = null;
let currentUsername = "Player";
let currentRoomCode = null;
let currentRoom = null;
let isHost = false;
let roomListener = null;


/* =========================
   CONSTANTS
========================= */

const ROOM_PATH = "chessRooms";

const INITIAL_FEN =
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const MATCH_TIME = 600000;


/* =========================
   AUTHENTICATION
========================= */

onAuthStateChanged(auth, async (user) => {

    if (!user) {
        window.location.href = "login.html";
        return;
    }

    currentUser = user;

    await loadUserProfile();

});


/* =========================
   LOAD USER PROFILE
========================= */

async function loadUserProfile() {

    try {

        const userRef = ref(
            database,
            `users/${currentUser.uid}`
        );

        const snapshot = await get(userRef);

        if (snapshot.exists()) {

            currentUsername =
                snapshot.val().username || "Player";

        }

    } catch (error) {

        console.error("Profile loading error:", error);

        showMessage("Unable to load your profile.");

    }

}


/* =========================
   MESSAGE
========================= */

function showMessage(message) {

    lobbyMessage.textContent = message;

    lobbyMessage.classList.remove("hidden");

}


/* =========================
   GENERATE ROOM CODE
========================= */

function generateRoomCode() {

    const characters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    let code = "";

    for (let i = 0; i < 6; i++) {

        code += characters[
            Math.floor(Math.random() * characters.length)
        ];

    }

    return code;

}


/* =========================
   CREATE ROOM
========================= */

createRoomBtn.addEventListener("click", async () => {

    if (!currentUser) return;

    createRoomBtn.disabled = true;

    showMessage("Creating your room...");

    try {

        let created = false;

        for (let attempt = 0; attempt < 5; attempt++) {

            const code = generateRoomCode();

            const roomRef = ref(
                database,
                `${ROOM_PATH}/${code}`
            );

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

                                connected: true

                            }

                        }

                    };

                },
                { applyLocally: false }
            );

            if (result.committed) {

                currentRoomCode = code;

                isHost = true;

                created = true;

                listenToRoom();

                break;

            }

        }

        if (!created) {
            throw new Error("Could not generate a unique room code.");
        }

    } catch (error) {

        console.error("Room creation error:", error);

        showMessage("Unable to create room. Please try again.");

    } finally {

        createRoomBtn.disabled = false;

    }

});


/* =========================
   JOIN ROOM
========================= */

joinRoomBtn.addEventListener("click", async () => {

    if (!currentUser) {
        showMessage("Please wait. Authentication is loading.");
        return;
    }

    const code = roomCodeInput.value.trim().toUpperCase();

    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
        showMessage("Enter a valid 6-character room code.");
        return;
    }

    joinRoomBtn.disabled = true;
    showMessage("Checking room...");

    try {

        const roomRef = ref(
            database,
            `${ROOM_PATH}/${code}`
        );

        const result = await runTransaction(
            roomRef,
            (room) => {

                // Room does not exist.
                if (room === null) {
                    return;
                }

                // Game has already started.
                if (room.status !== "waiting") {
                    return;
                }

                const players = room.players || {};

                // Player is already in this room.
                // Allow them to reconnect.
                if (players[currentUser.uid]) {

                    players[currentUser.uid].connected = true;

                    room.players = players;

                    return room;
                }

                // Do not allow more than two players.
                if (Object.keys(players).length >= 2) {
                    return;
                }

                // Only allow Black to join an existing White player.
                const whitePlayerExists = Object.values(players)
                    .some(player => player.color === "white");

                if (!whitePlayerExists) {
                    return;
                }

                players[currentUser.uid] = {

                    uid: currentUser.uid,

                    username: currentUsername,

                    color: "black",

                    connected: true

                };

                room.players = players;

                return room;

            },
            { applyLocally: false }
        );

        if (!result.committed) {

            // Read the latest room data to identify the reason.
            const latestSnapshot = await get(roomRef);

            if (!latestSnapshot.exists()) {
                showMessage("Room not found. Check the room code.");
            } else {

                const latestRoom = latestSnapshot.val();
                const players = latestRoom.players || {};

                if (latestRoom.status !== "waiting") {
                    showMessage("This game has already started.");
                } else if (players[currentUser.uid]) {
                    // This should normally have committed.
                    showMessage("Unable to reconnect. Please try again.");
                } else if (Object.keys(players).length >= 2) {
                    showMessage("This room is full.");
                } else {
                    showMessage("Unable to join this room. Please try again.");
                }
            }

            return;
        }

        currentRoomCode = code;
        isHost = result.snapshot.val().host === currentUser.uid;

        listenToRoom();

    } catch (error) {

        console.error("Join room error:", error);

        showMessage("Unable to join room. Check your connection and try again.");

    } finally {

        joinRoomBtn.disabled = false;

    }

});



/* =========================
   LISTEN TO ROOM
========================= */

function listenToRoom() {

    if (roomListener) return;

    const roomRef = ref(
        database,
        `${ROOM_PATH}/${currentRoomCode}`
    );

    roomListener = onValue(roomRef, (snapshot) => {

        if (!snapshot.exists()) {

            showMessage("This room no longer exists.");

            setupCard.classList.remove("hidden");

            roomCard.classList.add("hidden");

            roomListener();

            roomListener = null;

            currentRoomCode = null;

            return;

        }

        currentRoom = snapshot.val();

        renderRoom();

        // If another player already started the match,
        // take this player to the game page.
        if (currentRoom.status === "active") {

            window.location.href =
                `chess.html?room=${currentRoomCode}`;

        }

    }, (error) => {

        console.error("Room listener error:", error);

        showMessage("Unable to listen to room updates.");

    });

}


/* =========================
   RENDER ROOM
========================= */

function renderRoom() {

    if (!currentRoom) return;

    setupCard.classList.add("hidden");

    roomCard.classList.remove("hidden");

    roomCodeDisplay.textContent = currentRoomCode;

    const players = currentRoom.players || {};

    const playerArray = Object.values(players);

    const count = playerArray.length;

    playerCount.textContent = `${count} / 2`;

    // Host is determined by the room data.
    isHost = currentRoom.host === currentUser.uid;

    renderPlayers(playerArray);

    if (count < 2) {

        roomStatus.textContent = "Waiting for Black player...";

    } else {

        roomStatus.textContent = "Both players joined. Ready to play!";

    }

    startGameBtn.disabled = !isHost || count !== 2;

    if (!isHost) {

        startGameBtn.textContent = "WAITING FOR HOST";

    } else {

        startGameBtn.textContent = "START GAME";

    }

}


/* =========================
   RENDER PLAYERS
========================= */

function renderPlayers(players) {

    playersList.innerHTML = "";

    const whitePlayer = players.find(
        player => player.color === "white"
    );

    const blackPlayer = players.find(
        player => player.color === "black"
    );

    addPlayerToList(whitePlayer, "white", "WHITE");

    addPlayerToList(blackPlayer, "black", "BLACK");

}


function addPlayerToList(player, color, label) {

    const item = document.createElement("div");

    item.className = "player";

    if (player && player.uid === currentRoom.host) {
        item.classList.add("host");
    }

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


/* =========================
   START GAME
========================= */

startGameBtn.addEventListener("click", async () => {

    if (!currentUser || !currentRoomCode || !currentRoom) {
        return;
    }

    startGameBtn.disabled = true;

    try {

        const roomRef = ref(
            database,
            `${ROOM_PATH}/${currentRoomCode}`
        );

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

                room.status = "active";

                room.game = {

                    fen: INITIAL_FEN,

                    turn: "white",

                    moves: [],

                    clocks: {

                        white: MATCH_TIME,

                        black: MATCH_TIME

                    },

                    startedAt: Date.now(),

                    lastMoveAt: Date.now(),

                    result: null

                };

                return room;

            },
            { applyLocally: false }
        );

        if (!result.committed) {

            showMessage("Unable to start. Check that both players are present.");

            startGameBtn.disabled = false;

            return;

        }

        window.location.href =
            `chess.html?room=${currentRoomCode}`;

    } catch (error) {

        console.error("Start game error:", error);

        showMessage("Unable to start the game.");

        startGameBtn.disabled = false;

    }

});


/* =========================
   COPY ROOM CODE
========================= */

copyRoomCodeBtn.addEventListener("click", async () => {

    if (!currentRoomCode) return;

    try {

        await navigator.clipboard.writeText(currentRoomCode);

        copyRoomCodeBtn.textContent = "COPIED!";

        setTimeout(() => {

            copyRoomCodeBtn.textContent = "COPY CODE";

        }, 1500);

    } catch (error) {

        console.error("Copy error:", error);

        showMessage("Unable to copy room code.");

    }

});


/* =========================
   LEAVE ROOM
========================= */

leaveRoomBtn.addEventListener("click", async () => {

    if (!currentUser || !currentRoomCode) return;

    const confirmed = confirm("Are you sure you want to leave this room?");

    if (!confirmed) return;

    leaveRoomBtn.disabled = true;

    try {

        const roomRef = ref(
            database,
            `${ROOM_PATH}/${currentRoomCode}`
        );

        const result = await runTransaction(
            roomRef,
            (room) => {

                if (!room) return;

                const players = room.players || {};

                if (!players[currentUser.uid]) return room;

                // If host leaves, remove the entire waiting room.
                if (room.host === currentUser.uid) {
                    return null;
                }

                delete players[currentUser.uid];

                room.players = players;

                return room;

            },
            { applyLocally: false }
        );

        if (!result.committed) {
            showMessage("Unable to leave the room.");
            leaveRoomBtn.disabled = false;
            return;
        }

        window.location.href = "dashboard.html";

    } catch (error) {

        console.error("Leave room error:", error);

        showMessage("Unable to leave the room.");

        leaveRoomBtn.disabled = false;

    }

});


/* =========================
   INPUT FORMATTING
========================= */

roomCodeInput.addEventListener("input", () => {

    roomCodeInput.value =
        roomCodeInput.value
            .toUpperCase()
            .replace(/[^A-HJ-NP-Z2-9]/g, "")
            .slice(0, 6);

});


/* =========================
   INITIAL STATE
========================= */

startGameBtn.disabled = true;
