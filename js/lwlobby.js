import {
    ref,
    set,
    get,
    update,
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

import {
    questions
} from "./lwq.js";


/* =========================
   FIREBASE
========================= */

const auth = getAuth(app);


/* =========================
   GAME SETTINGS
========================= */

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 15;
const TOTAL_ROUNDS = 30;
const ROUND_DURATION = 15 * 1000;


/* =========================
   ELEMENTS
========================= */

const backButton =
    document.getElementById("backButton");

const createRoomButton =
    document.getElementById("createRoomButton");

const joinRoomButton =
    document.getElementById("joinRoomButton");

const roomCodeInput =
    document.getElementById("roomCodeInput");

const setupCard =
    document.getElementById("setupCard");

const roomCard =
    document.getElementById("roomCard");

const setupStatus =
    document.getElementById("setupStatus");

const roomCodeDisplay =
    document.getElementById("roomCodeDisplay");

const copyRoomButton =
    document.getElementById("copyRoomButton");

const roomStatus =
    document.getElementById("roomStatus");

const roomStatusText =
    document.getElementById("roomStatusText");

const playersList =
    document.getElementById("playersList");

const playerCount =
    document.getElementById("playerCount");

const hostControls =
    document.getElementById("hostControls");

const startGameButton =
    document.getElementById("startGameButton");

const leaveRoomButton =
    document.getElementById("leaveRoomButton");


/* =========================
   VARIABLES
========================= */

let currentUser = null;

let currentUsername = "Player";

let currentRoomCode = null;

let currentRoomData = null;

let roomListenerStarted = false;


/* =========================
   AUTH
========================= */

onAuthStateChanged(
    auth,
    async function (user) {

        if (!user) {

            window.location.href =
                "login.html";

            return;
        }

        currentUser = user;

        await loadUserProfile();

        /*
            IMPORTANT:

            We intentionally DO NOT check
            localStorage for an old room.

            Every time the player opens
            Last Word, they start fresh.
        */

    }
);


/* =========================
   LOAD USER PROFILE
========================= */

async function loadUserProfile() {

    try {

        const userRef =
            ref(
                database,
                `users/${currentUser.uid}`
            );

        const snapshot =
            await get(userRef);

        if (snapshot.exists()) {

            const data =
                snapshot.val();

            currentUsername =
                data.username ||
                "Player";

        }

    }

    catch (error) {

        console.error(
            "Unable to load user:",
            error
        );

    }

}


/* =========================
   BACK BUTTON
========================= */

if (backButton) {

    backButton.addEventListener(
        "click",
        async function () {

            if (currentRoomCode) {

                await leaveRoom();

            }

            else {

                window.location.href =
                    "dashboard.html";

            }

        }
    );

}


/* =========================
   CREATE ROOM
========================= */

if (createRoomButton) {

    createRoomButton.addEventListener(
        "click",
        createRoom
    );

}


async function createRoom() {

    if (!currentUser) {

        setupStatus.textContent =
            "PLEASE WAIT FOR LOGIN.";

        return;
    }


    createRoomButton.disabled =
        true;

    setupStatus.textContent =
        "CREATING ROOM...";


    try {

        let roomCode;

        let exists = true;


        /*
            Generate a unique room code.
        */

        while (exists) {

            roomCode =
                generateRoomCode();

            const roomCheckRef =
                ref(
                    database,
                    `lastWordRooms/${roomCode}`
                );

            const snapshot =
                await get(
                    roomCheckRef
                );

            exists =
                snapshot.exists();

        }


        const roomRef =
            ref(
                database,
                `lastWordRooms/${roomCode}`
            );

        const now =
            Date.now();


        /*
            Create the room.
        */

        await set(
            roomRef,
            {

                hostUid:
                    currentUser.uid,

                status:
                    "waiting",

                createdAt:
                    now,

                gameStartAt:
                    null,

                currentRound:
                    0,

                roundStartAt:
                    null,

                roundDuration:
                    ROUND_DURATION,

                totalRounds:
                    TOTAL_ROUNDS,

                questions:
                    [],

                currentQuestion:
                    null,

                usedAnswers:
                    {},

                roundResultAt:
                    null,

                finishedAt:
                    null,

                rewardsCalculated:
                    false,

                rewardsDistributed:
                    false,

                players: {

                    [currentUser.uid]: {

                        username:
                            currentUsername,

                        joinedAt:
                            now,

                        isHost:
                            true,

                        leftGame:
                            false,

                        score:
                            0,

                        lastAnsweredRound:
                            null,

                        lastAnswer:
                            null,

                        finalRank:
                            null,

                        finalReward:
                            0

                    }

                }

            }
        );


        currentRoomCode =
            roomCode;


        /*
            IMPORTANT:

            We do NOT save the room code
            in localStorage.
        */


        setupCard.classList.add(
            "hidden"
        );

        roomCard.classList.remove(
            "hidden"
        );

        listenToRoom();

    }

    catch (error) {

        console.error(
            "CREATE ROOM ERROR:",
            error
        );

        setupStatus.textContent =
            "FAILED TO CREATE ROOM.";

        createRoomButton.disabled =
            false;

    }

}


/* =========================
   JOIN ROOM
========================= */

if (joinRoomButton) {

    joinRoomButton.addEventListener(
        "click",
        joinRoom
    );

}


async function joinRoom() {

    if (!currentUser) {

        setupStatus.textContent =
            "PLEASE WAIT FOR LOGIN.";

        return;
    }


    const roomCode =
        roomCodeInput.value
            .trim()
            .toUpperCase();


    if (!roomCode) {

        setupStatus.textContent =
            "ENTER A ROOM CODE.";

        return;
    }


    joinRoomButton.disabled =
        true;

    setupStatus.textContent =
        "JOINING ROOM...";


    try {

        const roomRef =
            ref(
                database,
                `lastWordRooms/${roomCode}`
            );

        const snapshot =
            await get(roomRef);


        if (!snapshot.exists()) {

            setupStatus.textContent =
                "ROOM DOES NOT EXIST.";

            return;
        }


        const room =
            snapshot.val();

        const players =
            room.players || {};


        /*
            ==================================
            EXISTING PLAYER
            ==================================

            This only happens when the player
            explicitly enters a room code.

            There is NO automatic restoration.
        */

        const existingPlayer =
            players[
                currentUser.uid
            ];


        if (existingPlayer) {

            /*
                GAME FINISHED
            */

            if (
                room.status ===
                "finished"
            ) {

                setupStatus.textContent =
                    "GAME HAS ALREADY FINISHED.";

                return;

            }


            const playerRef =
                ref(
                    database,
                    `lastWordRooms/${roomCode}/players/${currentUser.uid}`
                );


            /*
                The player deliberately entered
                this room code, so allow them
                back into the room.
            */

            await update(
                playerRef,
                {
                    leftGame: false
                }
            );


            currentRoomCode =
                roomCode;


            /*
                If the game is already running,
                continue the existing game.
            */

            if (
                room.status === "playing" ||
                room.status === "roundResult"
            ) {

                window.location.href =
                    `lw.html?room=${encodeURIComponent(roomCode)}`;

                return;

            }


            /*
                Waiting lobby.
            */

            setupCard.classList.add(
                "hidden"
            );

            roomCard.classList.remove(
                "hidden"
            );

            listenToRoom();

            return;

        }


        /*
            ==================================
            NEW PLAYER
            ==================================
        */

        if (
            room.status !==
            "waiting"
        ) {

            setupStatus.textContent =
                "GAME HAS ALREADY STARTED. THIS ROOM IS NOT ACCEPTING NEW PLAYERS.";

            return;

        }


        if (
            Object.keys(players).length >=
            MAX_PLAYERS
        ) {

            setupStatus.textContent =
                "ROOM IS FULL.";

            return;

        }


        const now =
            Date.now();


        const playerRef =
            ref(
                database,
                `lastWordRooms/${roomCode}/players/${currentUser.uid}`
            );


        await set(
            playerRef,
            {

                username:
                    currentUsername,

                joinedAt:
                    now,

                isHost:
                    false,

                leftGame:
                    false,

                score:
                    0,

                lastAnsweredRound:
                    null,

                lastAnswer:
                    null,

                finalRank:
                    null,

                finalReward:
                    0

            }
        );


        currentRoomCode =
            roomCode;


        setupCard.classList.add(
            "hidden"
        );

        roomCard.classList.remove(
            "hidden"
        );

        listenToRoom();

    }

    catch (error) {

        console.error(
            "JOIN ROOM ERROR:",
            error
        );

        setupStatus.textContent =
            "FAILED TO JOIN ROOM.";

    }

    finally {

        joinRoomButton.disabled =
            false;

    }

}


/* =========================
   ROOM LISTENER
========================= */

function listenToRoom() {

    if (
        !currentRoomCode ||
        roomListenerStarted
    ) {

        return;
    }


    roomListenerStarted =
        true;


    const roomRef =
        ref(
            database,
            `lastWordRooms/${currentRoomCode}`
        );


    onValue(
        roomRef,
        function (snapshot) {

            /*
                Room has been deleted.
            */

            if (!snapshot.exists()) {

                currentRoomData =
                    null;

                currentRoomCode =
                    null;

                roomListenerStarted =
                    false;

                roomStatusText.textContent =
                    "ROOM NO LONGER EXISTS.";

                setupCard.classList.remove(
                    "hidden"
                );

                roomCard.classList.add(
                    "hidden"
                );

                return;
            }


            currentRoomData =
                snapshot.val();


            /*
                Make sure this player still
                exists in the room.
            */

            const player =
                currentRoomData.players?.[
                    currentUser.uid
                ];


            if (!player) {

                currentRoomCode =
                    null;

                currentRoomData =
                    null;

                roomListenerStarted =
                    false;

                setupCard.classList.remove(
                    "hidden"
                );

                roomCard.classList.add(
                    "hidden"
                );

                return;
            }


            renderRoom(
                currentRoomData
            );


            /*
                If the game has started,
                go to the game page.
            */

            if (
                currentRoomData.status ===
                "playing" ||

                currentRoomData.status ===
                "roundResult"
            ) {

                window.location.href =
                    `lw.html?room=${encodeURIComponent(currentRoomCode)}`;

            }

        }
    );

}


/* =========================
   RENDER ROOM
========================= */

function renderRoom(room) {

    const players =
        room.players || {};


    /*
        Hide players who are marked
        as having left.
    */

    const playerEntries =
        Object.entries(players)
            .filter(
                function ([, player]) {

                    return !player.leftGame;

                }
            );


    roomCodeDisplay.textContent =
        currentRoomCode;


    playerCount.textContent =
        playerEntries.length;


    if (
        room.status === "waiting"
    ) {

        roomStatus.textContent =
            "WAITING FOR PLAYERS";

        roomStatusText.textContent =
            "WAITING FOR PLAYERS";

    }

    else {

        roomStatus.textContent =
            "GAME IN PROGRESS";

        roomStatusText.textContent =
            "GAME IN PROGRESS...";

    }


    playersList.innerHTML =
        "";


    playerEntries.forEach(
        function ([uid, player]) {

            const playerElement =
                document.createElement(
                    "div"
                );

            playerElement.className =
                "player";


            const name =
                document.createElement(
                    "span"
                );


            name.textContent =
                player.username ||
                "Player";


            playerElement.appendChild(
                name
            );


            if (
                uid === room.hostUid
            ) {

                const hostBadge =
                    document.createElement(
                        "span"
                    );

                hostBadge.className =
                    "host-badge";

                hostBadge.textContent =
                    "👑 HOST";

                playerElement.appendChild(
                    hostBadge
                );

            }


            playersList.appendChild(
                playerElement
            );

        }
    );


    /*
        HOST CONTROLS
    */

    if (
        currentUser &&
        room.hostUid === currentUser.uid
    ) {

        hostControls.classList.remove(
            "hidden"
        );


        if (
            room.status !== "waiting"
        ) {

            startGameButton.disabled =
                true;

            startGameButton.textContent =
                "GAME IN PROGRESS";

            return;

        }


        if (
            playerEntries.length <
            MIN_PLAYERS
        ) {

            const needed =
                MIN_PLAYERS -
                playerEntries.length;


            startGameButton.disabled =
                true;

            startGameButton.textContent =
                `📝 NEED ${needed} MORE PLAYER${needed === 1 ? "" : "S"}`;

        }

        else {

            startGameButton.disabled =
                false;

            startGameButton.textContent =
                "📝 START GAME";

        }

    }

    else {

        hostControls.classList.add(
            "hidden"
        );

    }

}


/* =========================
   START GAME
========================= */

if (startGameButton) {

    startGameButton.addEventListener(
        "click",
        startGame
    );

}


async function startGame() {

    if (
        !currentUser ||
        !currentRoomCode ||
        !currentRoomData
    ) {

        return;
    }


    if (
        currentRoomData.hostUid !==
        currentUser.uid
    ) {

        return;
    }


    /*
        Never start another game if
        one is already in progress.
    */

    if (
        currentRoomData.status !==
        "waiting"
    ) {

        return;
    }


    const players =
        currentRoomData.players || {};


    const playerIds =
        Object.entries(players)

            .filter(
                function ([, player]) {

                    return !player.leftGame;

                }
            )

            .map(
                function ([uid]) {

                    return uid;

                }
            );


    if (
        playerIds.length <
        MIN_PLAYERS
    ) {

        return;

    }


    if (
        questions.length <
        TOTAL_ROUNDS
    ) {

        roomStatusText.textContent =
            "NOT ENOUGH QUESTIONS.";

        return;

    }


    startGameButton.disabled =
        true;

    roomStatusText.textContent =
        "STARTING GAME...";


    try {

        /*
            PICK 30 COMPLETELY UNIQUE QUESTIONS
            - Fisher-Yates shuffle (unbiased)
            - Strictly deduplicate by category + letter
            - Avoid repeating recently played (category + letter) pairs across games
              (389 unique prompts = up to ~12 full games without repeating a prompt!)
            - Max 1 per category until every category is used once
            - Avoid repeating same category back-to-back
        */

        const RECENT_QUESTIONS_KEY = "lastWordRecentQuestions";
        const MAX_RECENT_HISTORY = 1080;

        let recentKeys = [];
        try {
            const saved = JSON.parse(localStorage.getItem(RECENT_QUESTIONS_KEY) || "[]");
            if (Array.isArray(saved)) recentKeys = saved;
        } catch {
            recentKeys = [];
        }
        const recentSet = new Set(recentKeys);

        function fisherYatesShuffle(arr) {
            const copy = [...arr];
            for (let i = copy.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [copy[i], copy[j]] = [copy[j], copy[i]];
            }
            return copy;
        }

        function questionKey(q) {
            return `${String(q.category || "").trim().toLowerCase()}|${String(q.letter || "").trim().toUpperCase()}`;
        }

        const uniqueMap = new Map();
        for (const q of questions) {
            const cat = String(q.category || "").trim();
            const letter = String(q.letter || "").trim().toUpperCase();
            if (!cat || !letter) continue;
            const key = questionKey(q);
            if (!uniqueMap.has(key)) {
                uniqueMap.set(key, q);
            }
        }

        const byCategory = new Map();
        for (const q of uniqueMap.values()) {
            const catKey = q.category.trim().toLowerCase();
            if (!byCategory.has(catKey)) byCategory.set(catKey, []);
            byCategory.get(catKey).push(q);
        }

        // Put NOT-recently-played questions first inside each category bucket
        // so fresh prompts are always prioritized across games.
        const categoryBuckets = fisherYatesShuffle(
            [...byCategory.values()].map((bucket) => {
                const fresh = fisherYatesShuffle(bucket.filter((q) => !recentSet.has(questionKey(q))));
                const old = fisherYatesShuffle(bucket.filter((q) => recentSet.has(questionKey(q))));
                return [...fresh, ...old];
            })
        );

        const picked = [];
        const pickedKeys = new Set();
        let pass = 0;

        while (picked.length < TOTAL_ROUNDS && pass < 20) {
            const roundOrder = fisherYatesShuffle(categoryBuckets);
            let addedInPass = false;

            for (const bucket of roundOrder) {
                if (picked.length >= TOTAL_ROUNDS) break;
                const q = bucket[pass];
                if (!q) continue;
                const key = questionKey(q);
                if (pickedKeys.has(key)) continue;
                pickedKeys.add(key);
                picked.push(q);
                addedInPass = true;
            }

            if (!addedInPass) break;
            pass++;
        }

        // Lightly reorder so consecutive rounds don't share a category
        const selectedQuestions = fisherYatesShuffle(picked);
        for (let i = 1; i < selectedQuestions.length; i++) {
            const prevCat = selectedQuestions[i - 1].category.trim().toLowerCase();
            if (selectedQuestions[i].category.trim().toLowerCase() === prevCat) {
                const swapIdx = selectedQuestions.findIndex(
                    (cand, idx) => idx > i && cand.category.trim().toLowerCase() !== prevCat
                );
                if (swapIdx !== -1) {
                    [selectedQuestions[i], selectedQuestions[swapIdx]] = [selectedQuestions[swapIdx], selectedQuestions[i]];
                }
            }
        }

        // Save newly chosen keys so the next games avoid repeating them
        try {
            const updatedRecent = [
                ...recentKeys.filter((k) => !pickedKeys.has(k)),
                ...pickedKeys
            ].slice(-MAX_RECENT_HISTORY);
            localStorage.setItem(RECENT_QUESTIONS_KEY, JSON.stringify(updatedRecent));
        } catch {
            // Ignore storage errors (e.g. private browsing quota)
        }


        const updates = {};


        playerIds.forEach(
            function (uid) {

                /*
                    Reset game data only when
                    starting a brand-new game.
                */

                updates[
                    `players/${uid}/score`
                ] = 0;


                updates[
                    `players/${uid}/lastAnsweredRound`
                ] = null;


                updates[
                    `players/${uid}/lastAnswer`
                ] = null;


                updates[
                    `players/${uid}/finalRank`
                ] = null;


                updates[
                    `players/${uid}/finalReward`
                ] = 0;


                updates[
                    `players/${uid}/leftGame`
                ] = false;

            }
        );


        const now =
            Date.now();


        const roomRef =
            ref(
                database,
                `lastWordRooms/${currentRoomCode}`
            );


        /*
            Save everything before
            the game starts.
        */

        await update(
            roomRef,
            {

                ...updates,

                status:
                    "playing",

                gameStartAt:
                    now,

                currentRound:
                    0,

                roundStartAt:
                    now,

                roundDuration:
                    ROUND_DURATION,

                totalRounds:
                    TOTAL_ROUNDS,

                questions:
                    selectedQuestions,

                currentQuestion:
                    selectedQuestions[0],

                usedAnswers:
                    {},

                roundResultAt:
                    null,

                finishedAt:
                    null,

                rewardsCalculated:
                    false,

                rewardsDistributed:
                    false

            }
        );

    }

    catch (error) {

        console.error(
            "START GAME ERROR:",
            error
        );

        roomStatusText.textContent =
            "FAILED TO START GAME.";

        startGameButton.disabled =
            false;

    }

}


/* =========================
   COPY ROOM CODE
========================= */

if (copyRoomButton) {

    copyRoomButton.addEventListener(
        "click",
        async function () {

            if (!currentRoomCode) {

                return;

            }


            try {

                await navigator.clipboard.writeText(
                    currentRoomCode
                );


                copyRoomButton.textContent =
                    "✓ COPIED";


                setTimeout(
                    function () {

                        copyRoomButton.textContent =
                            "📋 COPY";

                    },
                    1500
                );

            }

            catch (error) {

                console.error(
                    "COPY ERROR:",
                    error
                );

            }

        }
    );

}


/* =========================
   LEAVE ROOM
========================= */

if (leaveRoomButton) {

    leaveRoomButton.addEventListener(
        "click",
        leaveRoom
    );

}


async function leaveRoom() {

    if (
        !currentUser ||
        !currentRoomCode
    ) {

        currentRoomCode =
            null;

        currentRoomData =
            null;

        window.location.href =
            "dashboard.html";

        return;
    }


    try {

        const roomRef =
            ref(
                database,
                `lastWordRooms/${currentRoomCode}`
            );


        const playerRef =
            ref(
                database,
                `lastWordRooms/${currentRoomCode}/players/${currentUser.uid}`
            );


        const snapshot =
            await get(roomRef);


        if (!snapshot.exists()) {

            currentRoomCode =
                null;

            currentRoomData =
                null;

            window.location.href =
                "dashboard.html";

            return;

        }


        const room =
            snapshot.val();


        /*
            =====================================
            WAITING LOBBY
            =====================================

            If the game has NOT started,
            completely remove the player.
        */

        if (
            room.status === "waiting"
        ) {

            await remove(
                playerRef
            );


            /*
                Check whether anyone remains.
            */

            const updatedSnapshot =
                await get(roomRef);


            if (updatedSnapshot.exists()) {

                const updatedRoom =
                    updatedSnapshot.val();

                const updatedPlayers =
                    updatedRoom.players || {};


                /*
                    If nobody remains,
                    delete the entire room.
                */

                if (
                    Object.keys(updatedPlayers)
                        .length === 0
                ) {

                    await remove(
                        roomRef
                    );

                }

            }

        }


        /*
            =====================================
            GAME ALREADY STARTED
            =====================================

            Preserve the player's game data,
            but mark them as having left.

            IMPORTANT:

            We DO NOT save the room code.

            Therefore, opening Last Word again
            will NOT automatically restore them.
        */

        else if (
            room.status === "playing" ||
            room.status === "roundResult"
        ) {

            await update(
                playerRef,
                {
                    leftGame: true
                }
            );

        }


        /*
            =====================================
            FINISHED GAME
            =====================================
        */

        else if (
            room.status === "finished"
        ) {

            await remove(
                playerRef
            );


            const updatedSnapshot =
                await get(roomRef);


            if (updatedSnapshot.exists()) {

                const updatedRoom =
                    updatedSnapshot.val();

                const updatedPlayers =
                    updatedRoom.players || {};


                if (
                    Object.keys(updatedPlayers)
                        .length === 0
                ) {

                    await remove(
                        roomRef
                    );

                }

            }

        }


        /*
            Clear current session state.
        */

        currentRoomCode =
            null;

        currentRoomData =
            null;

        roomListenerStarted =
            false;


        /*
            NO LOCAL STORAGE.

            The player will NOT be returned
            to this room when they open
            Last Word again.
        */

        window.location.href =
            "dashboard.html";

    }

    catch (error) {

        console.error(
            "LEAVE ROOM ERROR:",
            error
        );

    }

}


/* =========================
   GENERATE ROOM CODE
========================= */

function generateRoomCode() {

    const characters =
        "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";


    let code = "";


    for (
        let i = 0;
        i < 6;
        i++
    ) {

        code +=
            characters[
                Math.floor(
                    Math.random() *
                    characters.length
                )
            ];

    }


    return code;

}