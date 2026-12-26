import {
    ref,
    get,
    update,
    runTransaction,
    onValue,
    onDisconnect
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

import {
    getAuth,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";

import { app, database } from "../firebase.js";

import { Chess } from
    "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm";


/* =====================================
   FIREBASE AND CONSTANTS
===================================== */

const auth = getAuth(app);

const ROOM_PATH = "chessRooms";

const MATCH_TIME = 10 * 60 * 1000;

const WINNER_CP_REWARD = 5000;
const LOSER_CP_PENALTY = 500;

const INITIAL_FEN =
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const PIECES = {
    w: {
        k: "♔",
        q: "♕",
        r: "♖",
        b: "♗",
        n: "♘",
        p: "♙"
    },
    b: {
        k: "♚",
        q: "♛",
        r: "♜",
        b: "♝",
        n: "♞",
        p: "♟"
    }
};


/* =====================================
   DOM ELEMENTS
===================================== */

const $ = (id) => document.getElementById(id);

const loadingCard = $("loadingCard");
const loadingText = $("loadingText");
const gameContent = $("gameContent");

const headerDashboardButton = $("headerDashboardButton");
const errorDashboardButton = $("errorDashboardButton");

const roomCodeDisplay = $("roomCodeDisplay");
const leaveButton = $("leaveButton");

const blackPlayerPanel = $("blackPlayerPanel");
const blackPlayerName = $("blackPlayerName");
const blackTimer = $("blackTimer");

const whitePlayerPanel = $("whitePlayerPanel");
const whitePlayerName = $("whitePlayerName");
const whiteTimer = $("whiteTimer");

const turnText = $("turnText");
const gameStatus = $("gameStatus");

const boardElement = $("board");

const playerColorLabel = $("playerColorLabel");
const yourColor = $("yourColor");

const moveCount = $("moveCount");
const moveHistory = $("moveHistory");

const offerDrawButton = $("offerDrawButton");
const resignButton = $("resignButton");
const dashboardButton = $("dashboardButton");

const resultCard = $("resultCard");
const resultIcon = $("resultIcon");
const resultTitle = $("resultTitle");
const resultMessage = $("resultMessage");
const resultCpBadge = $("resultCpBadge");
const resultCpNote = $("resultCpNote");
const resultDetails = $("resultDetails");
const viewLeaderboardButton = $("viewLeaderboardButton");
const playAgainButton = $("playAgainButton");
const resultDashboardButton = $("resultDashboardButton");


/* =====================================
   GAME STATE
===================================== */

let currentUser = null;
let currentUsername = "Player";

let roomCode = null;
let roomData = null;

let myColor = null;

let game = null;

let roomUnsubscribe = null;

let selectedSquare = null;
let legalMoves = [];

let lastMove = null;

let clockInterval = null;

let gameFinished = false;
let actionBusy = false;
let cpSettlementPromise = null;
let cpSettledResultShown = false;


/* =====================================
   URL PARAMETERS
===================================== */

const params = new URLSearchParams(
    window.location.search
);

roomCode = params.get("room");


/* =====================================
   HELPERS
===================================== */

function showLoading(message, isError = false) {

    loadingCard.classList.remove("hidden");

    gameContent.classList.add("hidden");

    resultCard.classList.add("hidden");

    loadingText.textContent = message;

    const loaderEl = loadingCard.querySelector(".loader");

    if (loaderEl) {

        loaderEl.classList.toggle("hidden", isError);

    }

    if (errorDashboardButton) {

        errorDashboardButton.classList.toggle("hidden", !isError);

    }

}

function hideLoading() {

    loadingCard.classList.add("hidden");

    gameContent.classList.remove("hidden");

    if (roomData?.status === "active" && !clockInterval && !gameFinished) {

        startClock();

    }

}

function showError(message) {

    showLoading(message, true);

}

function roomRef() {

    return ref(
        database,
        `${ROOM_PATH}/${roomCode}`
    );

}

function playerName(color) {

    const player = Object.values(
        roomData?.players || {}
    ).find(p => p.color === color);

    return player?.username || "Player";

}

function opponentColor() {

    return myColor === "white" ? "black" : "white";

}

function getTurnColor() {

    if (!game) return null;

    return game.turn() === "w" ? "white" : "black";

}

function colorToChess(color) {

    return color === "white" ? "w" : "b";

}

function formatTime(milliseconds) {

    const totalSeconds = Math.max(
        0,
        Math.ceil(milliseconds / 1000)
    );

    const minutes = Math.floor(totalSeconds / 60);

    const seconds = totalSeconds % 60;

    return (
        String(minutes).padStart(2, "0") +
        ":" +
        String(seconds).padStart(2, "0")
    );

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

        await loadProfile();

        await loadRoom();

    } catch (error) {

        console.error(
            "CHESS INITIALIZATION ERROR:",
            error.code,
            error.message,
            error
        );

        showError(
            error.message || "Unable to load the Chess game."
        );

    }

});


/* =====================================
   LOAD USER PROFILE
===================================== */

async function loadProfile() {

    const profileRef = ref(
        database,
        `users/${currentUser.uid}`
    );

    const snapshot = await get(profileRef);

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
   LOAD ROOM
===================================== */

async function loadRoom() {

    if (!roomCode || !/^[A-HJ-NP-Z2-9]{6}$/.test(roomCode)) {

        throw new Error("Invalid Chess room code.");

    }

    showLoading("Connecting to Chess room...");

    const snapshot = await get(roomRef());

    if (!snapshot.exists()) {

        throw new Error("This Chess room does not exist.");

    }

    const room = snapshot.val();

    const myPlayer = room.players?.[currentUser.uid];

    if (!myPlayer) {

        throw new Error(
            "You are not a player in this Chess room."
        );

    }

    myColor = myPlayer.color;

    if (myColor !== "white" && myColor !== "black") {

        throw new Error("Your player color is invalid.");

    }

    if (
        room.status !== "active" &&
        room.status !== "finished"
    ) {

        throw new Error(
            "The game has not started. Return to the lobby."
        );

    }

    roomCodeDisplay.textContent = roomCode;

    playerColorLabel.textContent = myColor.toUpperCase();

    yourColor.textContent = myColor.toUpperCase();

    const boardSection = document.querySelector(".board-section");

    if (boardSection) {

        boardSection.classList.toggle("flipped-perspective", myColor === "black");

    }

    setupConnection();

    listenToGame();

}


/* =====================================
   CONNECTION STATUS
===================================== */

async function setupConnection() {

    const connectedRef = ref(
        database,
        ".info/connected"
    );

    onValue(connectedRef, async (snapshot) => {

        if (snapshot.val() !== true) return;

        const playerConnectionRef = ref(
            database,
            `${ROOM_PATH}/${roomCode}/players/${currentUser.uid}/connected`
        );

        try {

            await onDisconnect(playerConnectionRef).set(false);

            await update(
                ref(
                    database,
                    `${ROOM_PATH}/${roomCode}/players/${currentUser.uid}`
                ),
                {
                    connected: true,
                    lastSeen: Date.now()
                }
            );

        } catch (error) {

            console.error(
                "CONNECTION SETUP ERROR:",
                error
            );

        }

    });

}


/* =====================================
   LISTEN TO GAME
===================================== */

function listenToGame() {

    if (roomUnsubscribe) {

        roomUnsubscribe();

    }

    roomUnsubscribe = onValue(
        roomRef(),

        (snapshot) => {

            if (!snapshot.exists()) {

                showError("This room has been deleted.");

                return;

            }

            roomData = snapshot.val();

            if (roomData.status === "waiting") {

                showLoading(
                    "Waiting for the host to start the game..."
                );

                return;

            }

            if (roomData.status === "finished") {

                if (roomData.game?.moves) {

                    rebuildGame(roomData.game);

                }

                showGameResult(roomData.game?.result);

                return;

            }

            if (roomData.status !== "active") {

                showError("Invalid game status.");

                return;

            }

            if (!roomData.game) {

                showError("Game data is missing.");

                return;

            }

            if (!rebuildGame(roomData.game)) {

                showError("Unable to reconstruct the Chess position.");

                return;

            }

            renderPlayers();

            renderBoard();

            renderHistory();

            renderGameInformation();

            updateClocks();

            hideLoading();

        },

        (error) => {

            console.error(
                "GAME LISTENER ERROR:",
                error.code,
                error.message
            );

            showError(
                "Unable to receive game updates: " + error.message
            );

        }

    );

}


/* =====================================
   REBUILD GAME FROM FIREBASE
===================================== */

function rebuildGame(gameData) {

    try {

        const rebuilt = new Chess(INITIAL_FEN);

        const moves = gameData.moves || [];

        for (const savedMove of moves) {

            const move = rebuilt.move({

                from: savedMove.from,

                to: savedMove.to,

                promotion: savedMove.promotion || "q"

            });

            if (!move) {

                throw new Error(
                    "Invalid saved move: " +
                    savedMove.from +
                    savedMove.to
                );

            }

        }

        game = rebuilt;

        lastMove = moves.length
            ? moves[moves.length - 1]
            : null;

        return true;

    } catch (error) {

        console.error(
            "GAME REBUILD ERROR:",
            error
        );

        return false;

    }

}


/* =====================================
   RENDER PLAYERS
===================================== */

function renderPlayers() {

    whitePlayerName.textContent =
        playerName("white");

    blackPlayerName.textContent =
        playerName("black");

}


/* =====================================
   RENDER BOARD
===================================== */

function renderBoard() {

    if (!game) return;

    boardElement.innerHTML = "";

    const position = game.board();

    const isWhite = myColor === "white";

    const ranks = isWhite
        ? [7, 6, 5, 4, 3, 2, 1, 0]
        : [0, 1, 2, 3, 4, 5, 6, 7];

    const files = isWhite
        ? [0, 1, 2, 3, 4, 5, 6, 7]
        : [7, 6, 5, 4, 3, 2, 1, 0];

    const filesText = "abcdefgh";

    for (const rank of ranks) {

        for (const file of files) {

            const squareName =
                filesText[file] + (rank + 1);

            const piece = position[7 - rank][file];

            const square = document.createElement("div");

            square.className =
                (rank + file) % 2 === 0
                    ? "square light"
                    : "square dark";

            square.dataset.square = squareName;

            if (selectedSquare === squareName) {

                square.classList.add("selected");

            }

            if (
                lastMove &&
                (
                    lastMove.from === squareName ||
                    lastMove.to === squareName
                )
            ) {

                square.classList.add("last-move");

            }

            const destinationMoves = legalMoves.filter(
                move => move.to === squareName
            );

            if (destinationMoves.length) {

                const hasCapture = destinationMoves.some(
                    move => move.captured
                );

                square.classList.add(
                    hasCapture
                        ? "legal-capture"
                        : "legal-target"
                );

            }

            if (piece) {

                const pieceElement = document.createElement("span");

                pieceElement.className =
                    `chess-piece ${
                        piece.color === "w"
                            ? "white-piece"
                            : "black-piece"
                    }`;

                pieceElement.textContent =
                    PIECES[piece.color][piece.type];

                square.appendChild(pieceElement);

            }

            if (file === files[0]) {

                const rankLabel = document.createElement("span");

                rankLabel.className = "coordinate rank";

                rankLabel.textContent = rank + 1;

                square.appendChild(rankLabel);

            }

            if (rank === ranks[7]) {

                const fileLabel = document.createElement("span");

                fileLabel.className = "coordinate file";

                fileLabel.textContent = filesText[file];

                square.appendChild(fileLabel);

            }

            square.addEventListener("click", () => {

                handleSquareClick(squareName);

            });

            boardElement.appendChild(square);

        }

    }

}


/* =====================================
   RENDER MOVE HISTORY
===================================== */

function renderHistory() {

    const moves = roomData?.game?.moves || [];

    moveHistory.innerHTML = "";

    moveCount.textContent = moves.length;

    if (!moves.length) {

        const empty = document.createElement("p");

        empty.className = "empty-history";

        empty.textContent = "No moves yet.";

        moveHistory.appendChild(empty);

        return;

    }

    for (let i = 0; i < moves.length; i += 2) {

        const row = document.createElement("div");

        row.className = "move-row";

        const number = document.createElement("span");

        number.className = "move-number";

        number.textContent = `${Math.floor(i / 2) + 1}.`;

        const white = document.createElement("span");

        white.className = "move-white";

        white.textContent = moves[i]?.san || "";

        const black = document.createElement("span");

        black.className = "move-black";

        black.textContent = moves[i + 1]?.san || "";

        row.append(number, white, black);

        moveHistory.appendChild(row);

    }

    moveHistory.scrollTop = moveHistory.scrollHeight;

}


/* =====================================
   RENDER GAME INFORMATION
===================================== */

function renderGameInformation() {

    if (!game || !roomData?.game) return;

    const turn = getTurnColor();

    const myTurn = turn === myColor;

    const check = game.isCheck();

    turnText.textContent = myTurn
        ? "YOUR TURN"
        : `${turn.toUpperCase()} TO MOVE`;

    gameStatus.textContent = check
        ? `${turn.toUpperCase()} IS IN CHECK!`
        : `${turn.toUpperCase()} TO MOVE`;

    whitePlayerPanel.classList.toggle("active-turn", turn === "white");
    blackPlayerPanel.classList.toggle("active-turn", turn === "black");

    const drawOffer = roomData.game.drawOffer;

    if (drawOffer) {

        if (drawOffer.from !== currentUser.uid) {

            gameStatus.textContent =
                "Your opponent has offered a draw.";

        } else {

            gameStatus.textContent =
                "Draw offer sent. Click below to withdraw it.";

        }

    }

    const inactive = gameFinished || roomData.status !== "active";

    offerDrawButton.disabled = inactive;

    offerDrawButton.textContent =
        drawOffer && drawOffer.from !== currentUser.uid
            ? "ACCEPT DRAW"
            : drawOffer
                ? "WITHDRAW DRAW OFFER"
                : "OFFER DRAW";

    resignButton.disabled = inactive;
    leaveButton.disabled = actionBusy;

}


/* =====================================
   SQUARE SELECTION
===================================== */

function handleSquareClick(square) {

    if (!game || gameFinished || roomData?.status !== "active") {
        return;
    }

    if (game.turn() !== colorToChess(myColor)) {
        return;
    }

    const piece = game.get(square);

    // Select a piece belonging to the current player.
    if (piece && piece.color === colorToChess(myColor)) {

        selectedSquare =
            selectedSquare === square ? null : square;

        legalMoves = selectedSquare
            ? game.moves({
                square: selectedSquare,
                verbose: true
            })
            : [];

        renderBoard();

        return;

    }

    // A destination must belong to the selected piece.
    if (!selectedSquare) return;

    const possibleMove = legalMoves.find(
        move => move.to === square
    );

    if (!possibleMove) return;

    handleMove(selectedSquare, square);

}



/* =====================================
   HANDLE MOVE
===================================== */

async function handleMove(from, to) {

    if (actionBusy || gameFinished) return;

    const movingPiece = game.get(from);

    if (!movingPiece) return;

    let promotion = "q";

    if (
        movingPiece.type === "p" &&
        (
            (movingPiece.color === "w" && to.endsWith("8")) ||
            (movingPiece.color === "b" && to.endsWith("1"))
        )
    ) {

        const choice = prompt(
            "Promote your pawn to:\nQ = Queen\nR = Rook\nB = Bishop\nN = Knight",
            "Q"
        );

        if (choice === null) return;

        promotion = choice.toLowerCase();

        if (!["q", "r", "b", "n"].includes(promotion)) {

            alert("Invalid promotion choice. Please use Q, R, B or N.");

            return;

        }

    }

    actionBusy = true;

    try {

        const roomReference = roomRef();

        const result = await runTransaction(
            roomReference,
            (room) => {

                if (!room || room.status !== "active") return;

                const player = room.players?.[currentUser.uid];

                if (!player || player.color !== myColor) return;

                const gameData = room.game;

                if (!gameData || gameData.result) return;

                const moves = gameData.moves || [];

                const rebuilt = new Chess(INITIAL_FEN);

                // Rebuild the authoritative position.
                for (const savedMove of moves) {

                    const applied = rebuilt.move({

                        from: savedMove.from,

                        to: savedMove.to,

                        promotion: savedMove.promotion || "q"

                    });

                    if (!applied) return;

                }

                const expectedTurn =
                    rebuilt.turn() === "w" ? "white" : "black";

                if (expectedTurn !== myColor) return;

                const now = Date.now();

                const clocks = {
                    white: Number(gameData.clocks?.white ?? MATCH_TIME),
                    black: Number(gameData.clocks?.black ?? MATCH_TIME)
                };

                const elapsed = Math.max(
                    0,
                    now - Number(gameData.lastMoveAt || now)
                );

                clocks[myColor] -= elapsed;

                // Time expired before the move could be made.
                if (clocks[myColor] <= 0) {

                    clocks[myColor] = 0;

                    room.status = "finished";

                    gameData.clocks = clocks;

                    gameData.result = {

                        winner: opponentColor(),

                        reason: "timeout",

                        message: `${myColor} ran out of time.`,

                        finishedAt: now

                    };

                    room.game = gameData;

                    return room;

                }

                let playedMove;

                try {

                    playedMove = rebuilt.move({

                        from,

                        to,

                        promotion

                    });

                } catch {

                    return;

                }

                if (!playedMove) return;

                moves.push({

                    from: playedMove.from,

                    to: playedMove.to,

                    promotion: playedMove.promotion || null,

                    san: playedMove.san,

                    color: myColor,

                    at: now

                });

                gameData.moves = moves;

                gameData.clocks = clocks;

                gameData.lastMoveAt = now;

                gameData.turn =
                    rebuilt.turn() === "w" ? "white" : "black";

                gameData.drawOffer = null;

                const resultInfo = getPositionResult(rebuilt);

                if (resultInfo) {

                    room.status = "finished";

                    gameData.result = {

                        ...resultInfo,

                        finishedAt: now

                    };

                }

                room.game = gameData;

                return room;

            },
            { applyLocally: false }
        );

        if (!result.committed) {

            // Refresh the latest room data to show the actual position.
            const snapshot = await get(roomReference);

            if (snapshot.exists()) {

                roomData = snapshot.val();

                if (roomData.game) {

                    rebuildGame(roomData.game);

                    renderBoard();

                    renderHistory();

                    renderGameInformation();

                }

            }

            return;

        }

        // Firebase listener will render the committed position.

    } catch (error) {

        console.error(
            "CHESS MOVE ERROR:",
            error.code,
            error.message,
            error
        );

        alert("Unable to make your move. Please try again.");

    } finally {

        actionBusy = false;

        selectedSquare = null;

        legalMoves = [];

        if (game && !gameFinished) {

            renderBoard();

        }

    }

}


/* =====================================
   POSITION RESULT
===================================== */

function getPositionResult(chessGame) {

    if (chessGame.isCheckmate()) {

        const winner =
            chessGame.turn() === "w" ? "black" : "white";

        return {

            winner,

            reason: "checkmate",

            message: `Checkmate! ${winner.toUpperCase()} wins.`

        };

    }

    if (chessGame.isStalemate()) {

        return {

            winner: null,

            reason: "stalemate",

            message: "Draw by stalemate."

        };

    }

    if (chessGame.isInsufficientMaterial()) {

        return {

            winner: null,

            reason: "insufficient-material",

            message: "Draw by insufficient material."

        };

    }

    if (chessGame.isThreefoldRepetition()) {

        return {

            winner: null,

            reason: "threefold-repetition",

            message: "Draw by threefold repetition."

        };

    }

    if (chessGame.isDraw()) {

        return {

            winner: null,

            reason: "draw",

            message: "The game ended in a draw."

        };

    }

    return null;

}


/* =====================================
   UPDATE BOARD AFTER ROOM REFRESH
===================================== */

function refreshGameDisplay() {

    if (!game || !roomData) return;

    renderPlayers();

    renderBoard();

    renderHistory();

    renderGameInformation();

    updateClocks();

}



/* =====================================
   CLOCK SYSTEM
===================================== */

function startClock() {

    if (clockInterval) {

        clearInterval(clockInterval);

    }

    clockInterval = setInterval(() => {

        updateClocks();

    }, 250);

}


function updateClocks() {

    if (
        !roomData?.game ||
        roomData.status !== "active" ||
        gameFinished
    ) {

        return;

    }

    const gameData = roomData.game;

    const clocks = gameData.clocks || {};

    let whiteRemaining = Number(
        clocks.white ?? MATCH_TIME
    );

    let blackRemaining = Number(
        clocks.black ?? MATCH_TIME
    );

    const turn = gameData.turn;

    const elapsed = Math.max(
        0,
        Date.now() - Number(gameData.lastMoveAt || Date.now())
    );

    if (turn === "white") {

        whiteRemaining -= elapsed;

    } else {

        blackRemaining -= elapsed;

    }

    whiteTimer.textContent =
        formatTime(whiteRemaining);

    blackTimer.textContent =
        formatTime(blackRemaining);

    whiteTimer.classList.toggle(
        "active",
        turn === "white"
    );

    blackTimer.classList.toggle(
        "active",
        turn === "black"
    );

    whiteTimer.classList.toggle(
        "low-time",
        whiteRemaining <= 30000
    );

    blackTimer.classList.toggle(
        "low-time",
        blackRemaining <= 30000
    );

    if (whiteRemaining <= 0 || blackRemaining <= 0) {

        finishTimeout();

    }

}


/* =====================================
   HANDLE TIMEOUT
===================================== */

let timeoutChecking = false;

async function finishTimeout() {

    if (timeoutChecking || gameFinished) return;

    timeoutChecking = true;

    try {

        const result = await runTransaction(
            roomRef(),
            (room) => {

                if (!room || room.status !== "active") return;

                const gameData = room.game;

                if (!gameData || gameData.result) return;

                const turn = gameData.turn;

                const clocks = {

                    white: Number(
                        gameData.clocks?.white ?? MATCH_TIME
                    ),

                    black: Number(
                        gameData.clocks?.black ?? MATCH_TIME
                    )

                };

                const elapsed = Math.max(
                    0,
                    Date.now() -
                    Number(gameData.lastMoveAt || Date.now())
                );

                clocks[turn] -= elapsed;

                if (clocks[turn] > 0) return;

                clocks[turn] = 0;

                const losingColor = turn;

                const winningColor =
                    losingColor === "white" ? "black" : "white";

                room.status = "finished";

                gameData.clocks = clocks;

                gameData.result = {

                    winner: winningColor,

                    reason: "timeout",

                    message:
                        `${losingColor.toUpperCase()} ran out of time.`,

                    finishedAt: Date.now()

                };

                room.game = gameData;

                return room;

            },
            { applyLocally: false }
        );

        if (result.committed) {

            console.log("Chess timeout recorded.");

        }

    } catch (error) {

        console.error(
            "TIMEOUT ERROR:",
            error.code,
            error.message
        );

    } finally {

        timeoutChecking = false;

    }

}


/* =====================================
   OFFER OR ACCEPT DRAW
===================================== */

offerDrawButton.addEventListener("click", async () => {

    if (
        !currentUser ||
        !roomData ||
        roomData.status !== "active" ||
        actionBusy ||
        gameFinished
    ) {

        return;

    }

    actionBusy = true;

    offerDrawButton.disabled = true;

    try {

        const result = await runTransaction(
            roomRef(),
            (room) => {

                if (!room || room.status !== "active") return;

                const gameData = room.game;

                if (!gameData || gameData.result) return;

                const existingOffer = gameData.drawOffer;

                // Accept the opponent's draw offer.
                if (
                    existingOffer &&
                    existingOffer.from !== currentUser.uid
                ) {

                    room.status = "finished";

                    gameData.result = {

                        winner: null,

                        reason: "agreement",

                        message: "The players agreed to a draw.",

                        finishedAt: Date.now()

                    };

                    gameData.drawOffer = null;

                    room.game = gameData;

                    return room;

                }

                // Withdraw my own pending draw offer.
                if (
                    existingOffer &&
                    existingOffer.from === currentUser.uid
                ) {

                    gameData.drawOffer = null;

                    room.game = gameData;

                    return room;

                }

                gameData.drawOffer = {

                    from: currentUser.uid,

                    username: currentUsername,

                    createdAt: Date.now()

                };

                room.game = gameData;

                return room;

            },
            { applyLocally: false }
        );

        if (!result.committed) {

            console.log("Draw offer transaction was not committed.");

        }

    } catch (error) {

        console.error(
            "DRAW OFFER ERROR:",
            error.code,
            error.message
        );

        alert("Unable to process the draw offer.");

    } finally {

        actionBusy = false;

        renderGameInformation();

    }

});


/* =====================================
   RESIGNATION
===================================== */

resignButton.addEventListener("click", () => {

    resignGame();

});

async function resignGame({
    skipConfirm = false,
    reason = "resignation",
    messageSuffix = "resigned."
} = {}) {

    if (
        !currentUser ||
        !roomData ||
        roomData.status !== "active" ||
        actionBusy ||
        gameFinished
    ) {

        return null;

    }

    if (!skipConfirm) {

        const confirmed = confirm(
            `Are you sure you want to resign? Your opponent will win (+${WINNER_CP_REWARD.toLocaleString()} CP) and you will lose ${LOSER_CP_PENALTY.toLocaleString()} CP.`
        );

        if (!confirmed) return null;

    }

    actionBusy = true;

    resignButton.disabled = true;
    leaveButton.disabled = true;
    offerDrawButton.disabled = true;

    try {

        const resultPayload = {

            winner: opponentColor(),

            reason,

            message: `${myColor.toUpperCase()} ${messageSuffix}`,

            finishedAt: Date.now()

        };

        const result = await runTransaction(
            roomRef(),
            (room) => {

                if (!room || room.status !== "active") return;

                if (room.game?.result) return;

                const player = room.players?.[currentUser.uid];

                if (!player || player.color !== myColor) return;

                room.status = "finished";

                room.game.result = resultPayload;

                room.game.drawOffer = null;

                return room;

            },
            { applyLocally: false }
        );

        if (!result.committed) {

            throw new Error(
                "Unable to resign. The game may already have ended."
            );

        }

        return result.snapshot.val()?.game?.result || resultPayload;

    } catch (error) {

        console.error(
            "RESIGN ERROR:",
            error.code,
            error.message,
            error
        );

        alert(error.message || "Unable to resign.");

        resignButton.disabled = false;
        leaveButton.disabled = false;
        offerDrawButton.disabled = false;

        return null;

    } finally {

        actionBusy = false;

    }

}


/* =====================================
   CHAOS POINTS & LEADERBOARD SETTLEMENT
===================================== */

async function settleChaosPoints(result) {

    if (!currentUser || !roomCode || !result) {

        return { delta: 0, status: "skipped" };

    }

    if (!result.winner) {

        return { delta: 0, status: "draw" };

    }

    const isWinner = result.winner === myColor;
    const delta = isWinner ? WINNER_CP_REWARD : -LOSER_CP_PENALTY;

    if (cpSettlementPromise) {

        return cpSettlementPromise;

    }

    cpSettlementPromise = (async () => {

        try {

            const rewardFlagRef = ref(
                database,
                `${ROOM_PATH}/${roomCode}/game/rewards/${currentUser.uid}`
            );

            const claimResult = await runTransaction(
                rewardFlagRef,
                (existing) => {

                    if (existing && existing.applied === true) {

                        return;

                    }

                    return {

                        applied: true,

                        delta,

                        role: isWinner ? "winner" : "loser",

                        at: Date.now()

                    };

                },
                { applyLocally: false }
            );

            if (!claimResult.committed) {

                return { delta, status: "already-applied" };

            }

            const userPointsRef = ref(
                database,
                `users/${currentUser.uid}/chaosPoints`
            );

            await runTransaction(
                userPointsRef,
                (currentPoints) => {

                    const current = Number(currentPoints) || 0;

                    return Math.max(0, current + delta);

                }
            );

            return { delta, status: "applied" };

        } catch (error) {

            console.error(
                "CHESS CHAOS POINTS ERROR:",
                error.code,
                error.message,
                error
            );

            cpSettlementPromise = null;

            return { delta, status: "error" };

        }

    })();

    return cpSettlementPromise;

}


/* =====================================
   SHOW GAME RESULT
===================================== */

function showGameResult(result) {

    if (!result) {

        result = {

            winner: null,

            reason: "unknown",

            message: "The match has ended."

        };

    }

    gameFinished = true;

    if (clockInterval) {

        clearInterval(clockInterval);

        clockInterval = null;

    }

    loadingCard.classList.add("hidden");

    gameContent.classList.add("hidden");

    resultCard.classList.remove("hidden");

    resultCpBadge.classList.remove("win", "lose", "draw");

    if (result.winner === myColor) {

        resultIcon.textContent = "🏆";

        resultTitle.textContent = "YOU WIN!";

        resultCpBadge.textContent =
            `+${WINNER_CP_REWARD.toLocaleString()} CP`;

        resultCpBadge.classList.add("win");

        resultCpNote.textContent =
            "Updating your Hall of Shame leaderboard balance...";

    } else if (result.winner) {

        resultIcon.textContent = "♚";

        resultTitle.textContent = "YOU LOSE";

        resultCpBadge.textContent =
            `-${LOSER_CP_PENALTY.toLocaleString()} CP`;

        resultCpBadge.classList.add("lose");

        resultCpNote.textContent =
            "Updating your Hall of Shame leaderboard balance...";

    } else {

        resultIcon.textContent = "🤝";

        resultTitle.textContent = "DRAW";

        resultCpBadge.textContent = "0 CP";

        resultCpBadge.classList.add("draw");

        resultCpNote.textContent =
            "No Chaos Points gained or lost.";

    }

    resultMessage.textContent =
        result.message || "The match has ended.";

    resultDetails.textContent =
        result.reason
            ? `Result: ${result.reason.replaceAll("-", " ")}`
            : "";

    if (!cpSettledResultShown && result.winner) {

        cpSettledResultShown = true;

        settleChaosPoints(result).then((outcome) => {

            if (outcome.status === "applied") {

                resultCpNote.textContent =
                    result.winner === myColor
                        ? `+${WINNER_CP_REWARD.toLocaleString()} Chaos Points added to your leaderboard score!`
                        : `${LOSER_CP_PENALTY.toLocaleString()} Chaos Points deducted from your leaderboard score.`;

            } else if (outcome.status === "already-applied") {

                resultCpNote.textContent =
                    "Chaos Points already updated for this match.";

            } else if (outcome.status === "error") {

                cpSettledResultShown = false;

                resultCpNote.textContent =
                    "Could not sync Chaos Points right now. Refresh to retry.";

            }

        });

    }

}


/* =====================================
   DASHBOARD & RESULT NAVIGATION
===================================== */

function goToDashboard() {

    if (roomUnsubscribe) {

        roomUnsubscribe();

        roomUnsubscribe = null;

    }

    if (clockInterval) {

        clearInterval(clockInterval);

        clockInterval = null;

    }

    window.location.href = "dashboard.html";

}

function handleDashboardClick() {

    if (roomData?.status === "active" && !gameFinished) {

        const confirmed = confirm(
            "Return to Dashboard? Your match stays active until you resign, leave, or time runs out."
        );

        if (!confirmed) return;

    }

    goToDashboard();

}

if (headerDashboardButton) {

    headerDashboardButton.addEventListener("click", handleDashboardClick);

}

if (errorDashboardButton) {

    errorDashboardButton.addEventListener("click", goToDashboard);

}

if (dashboardButton) {

    dashboardButton.addEventListener("click", handleDashboardClick);

}

if (resultDashboardButton) {

    resultDashboardButton.addEventListener("click", goToDashboard);

}

if (viewLeaderboardButton) {

    viewLeaderboardButton.addEventListener("click", () => {

        window.location.href = "hos.html";

    });

}

if (playAgainButton) {

    playAgainButton.addEventListener("click", () => {

        window.location.href = "chess-lobby.html";

    });

}


/* =====================================
   LEAVE BUTTON
===================================== */

leaveButton.addEventListener("click", async () => {

    if (!roomData) {

        goToDashboard();

        return;

    }

    if (roomData.status === "active" && !gameFinished) {

        const confirmed = confirm(
            `Leaving an active match counts as a resignation (-${LOSER_CP_PENALTY.toLocaleString()} CP). Leave and return to Dashboard?`
        );

        if (!confirmed) return;

        const matchResult = await resignGame({
            skipConfirm: true,
            reason: "forfeit",
            messageSuffix: "left the match and forfeited."
        });

        if (matchResult) {

            await settleChaosPoints(matchResult);

            goToDashboard();

        }

        return;

    }

    goToDashboard();

});


/* =====================================
   INITIAL BUTTON STATE
===================================== */

offerDrawButton.disabled = true;

resignButton.disabled = true;