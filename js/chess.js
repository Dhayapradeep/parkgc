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

import {
    app,
    database
} from "../firebase.js";

import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm";


/* =========================
   FIREBASE
========================= */

const auth = getAuth(app);


/* =========================
   GAME SETTINGS
========================= */

const ROOM_PATH = "chessRooms";

const MATCH_TIME = 10 * 60 * 1000; // 10 minutes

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


/* =========================
   ELEMENTS
========================= */

const loadingCard =
    document.getElementById("loadingCard");

const loadingText =
    document.getElementById("loadingText");

const gameContent =
    document.getElementById("gameContent");

const roomCodeDisplay =
    document.getElementById("roomCodeDisplay");

const leaveButton =
    document.getElementById("leaveButton");

const blackPlayerName =
    document.getElementById("blackPlayerName");

const whitePlayerName =
    document.getElementById("whitePlayerName");

const blackTimer =
    document.getElementById("blackTimer");

const whiteTimer =
    document.getElementById("whiteTimer");

const blackPlayerPanel =
    document.getElementById("blackPlayerPanel");

const whitePlayerPanel =
    document.getElementById("whitePlayerPanel");

const turnText =
    document.getElementById("turnText");

const gameStatus =
    document.getElementById("gameStatus");

const boardElement =
    document.getElementById("board");

const playerColorLabel =
    document.getElementById("playerColorLabel");

const yourColor =
    document.getElementById("yourColor");

const moveCount =
    document.getElementById("moveCount");

const moveHistory =
    document.getElementById("moveHistory");

const offerDrawButton =
    document.getElementById("offerDrawButton");

const resignButton =
    document.getElementById("resignButton");

const dashboardButton =
    document.getElementById("dashboardButton");

const resultCard =
    document.getElementById("resultCard");

const resultTitle =
    document.getElementById("resultTitle");

const resultMessage =
    document.getElementById("resultMessage");

const resultDetails =
    document.getElementById("resultDetails");

const resultDashboardButton =
    document.getElementById("resultDashboardButton");


/* =========================
   VARIABLES
========================= */

let currentUser = null;

let currentUsername = "Player";

let currentRoomCode = null;

let currentRoom = null;

let currentPlayerColor = null;

let selectedSquare = null;

let legalMoves = [];

let roomListenerStarted = false;

let connectionSetup = false;

let clockInterval = null;

let timeoutCheckRunning = false;

let resultDisplayed = false;


/* =========================
   ROOM CODE
========================= */

const urlParams =
    new URLSearchParams(window.location.search);

currentRoomCode =
    urlParams.get("room");


/* =========================
   AUTHENTICATION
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

        if (!currentRoomCode) {

            showError(
                "NO ROOM CODE PROVIDED."
            );

            return;

        }

        roomCodeDisplay.textContent =
            currentRoomCode;

        listenToGame();

    }
);


/* =========================
   LOAD USER PROFILE
========================= */

async function loadUserProfile() {

    try {

        const userRef = ref(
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
                data.name ||
                "Player";

        }

    }
    catch (error) {

        console.error(
            "Unable to load profile:",
            error
        );

    }

}


/* =========================
   SHOW ERROR
========================= */

function showError(message) {

    if (loadingText) {
        loadingText.textContent = message;
    }

    if (gameContent) {
        gameContent.classList.add("hidden");
    }

}


/* =========================
   GAME LISTENER
========================= */

function listenToGame() {

    if (roomListenerStarted) {
        return;
    }

    roomListenerStarted = true;

    const roomRef = ref(
        database,
        `${ROOM_PATH}/${currentRoomCode}`
    );

    onValue(
        roomRef,
        async function (snapshot) {

            if (!snapshot.exists()) {

                showError(
                    "ROOM NO LONGER EXISTS."
                );

                return;

            }

            currentRoom =
                snapshot.val();

            determinePlayerColor();

            if (!currentPlayerColor) {

                showError(
                    "YOU ARE NOT PART OF THIS GAME."
                );

                return;

            }

            if (currentRoom.status === "waiting") {

                showError(
                    "WAITING FOR THE HOST TO START THE GAME."
                );

                return;

            }

            await setupConnection();

            if (loadingCard) {
                loadingCard.classList.add("hidden");
            }

            if (gameContent) {
                gameContent.classList.remove("hidden");
            }

            renderGame();

            checkOpponentConnection();

            checkTimeout();

        }
    );

}


/* =========================
   DETERMINE PLAYER COLOR
========================= */

function determinePlayerColor() {

    if (
        !currentRoom ||
        !currentRoom.players ||
        !currentUser
    ) {

        currentPlayerColor = null;

        return;

    }

    const player =
        currentRoom.players[currentUser.uid];

    if (!player) {

        currentPlayerColor = null;

        return;

    }

    currentPlayerColor =
        player.color || null;

}


/* =========================
   CONNECTION SETUP
========================= */

async function setupConnection() {

    if (
        connectionSetup ||
        !currentUser ||
        !currentRoom
    ) {

        return;

    }

    const player =
        currentRoom.players?.[currentUser.uid];

    if (!player) {
        return;
    }

    connectionSetup = true;

    const playerRef = ref(
        database,
        `${ROOM_PATH}/${currentRoomCode}/players/${currentUser.uid}`
    );

    try {

        await update(
            playerRef,
            {
                connected: true
            }
        );

        await onDisconnect(playerRef).update({
            connected: false
        });

    }
    catch (error) {

        console.error(
            "Connection setup error:",
            error
        );

        connectionSetup = false;

    }

}

/* =========================
   RENDER GAME
========================= */

function renderGame() {

    if (!currentRoom || !currentRoom.game) {
        return;
    }

    renderPlayers();

    renderBoard();

    renderMoveHistory();

    updateTurnUI();

    updateGameStatus();

    updateDrawButton();

    renderClocks();

    if (
        currentRoom.game.result ||
        currentRoom.status === "finished"
    ) {

        showResult();

    }

}


/* =========================
   RENDER PLAYERS
========================= */

function renderPlayers() {

    const players =
        currentRoom.players || {};

    let blackPlayer = null;

    let whitePlayer = null;

    Object.values(players).forEach(
        function (player) {

            if (player.color === "black") {
                blackPlayer = player;
            }

            if (player.color === "white") {
                whitePlayer = player;
            }

        }
    );

    blackPlayerName.textContent =
        blackPlayer?.username ||
        blackPlayer?.name ||
        "Black Player";

    whitePlayerName.textContent =
        whitePlayer?.username ||
        whitePlayer?.name ||
        "White Player";

    if (playerColorLabel) {

        playerColorLabel.textContent =
            currentPlayerColor.toUpperCase();

    }

    if (yourColor) {

        yourColor.textContent =
            currentPlayerColor.toUpperCase();

    }

}


/* =========================
   GET CHESS INSTANCE
========================= */

function getChessInstance() {

    try {

        const fen =
            currentRoom?.game?.fen;

        if (!fen) {
            return new Chess();
        }

        return new Chess(fen);

    }
    catch (error) {

        console.error(
            "Invalid chess position:",
            error
        );

        return new Chess();

    }

}


/* =========================
   RENDER BOARD
========================= */

function renderBoard() {

    if (!boardElement || !currentRoom?.game) {
        return;
    }

    const chess =
        getChessInstance();

    const board =
        chess.board();

    const gameTurn =
        chess.turn();

    const isMyTurn =
        (
            currentPlayerColor === "white" &&
            gameTurn === "w"
        ) ||
        (
            currentPlayerColor === "black" &&
            gameTurn === "b"
        );

    boardElement.innerHTML = "";

    legalMoves = [];

    if (selectedSquare && isMyTurn) {

        legalMoves =
            chess.moves({
                square: selectedSquare,
                verbose: true
            });

    }

    /*
     * White sees rank 8 at the top.
     * Black sees rank 1 at the top.
     */

    const reverseBoard =
        currentPlayerColor === "black";

    for (let displayRow = 0; displayRow < 8; displayRow++) {

        for (let displayCol = 0; displayCol < 8; displayCol++) {

            const row =
                reverseBoard
                    ? 7 - displayRow
                    : displayRow;

            const col =
                reverseBoard
                    ? 7 - displayCol
                    : displayCol;

            const file =
                "abcdefgh"[col];

            const rank =
                8 - row;

            const squareName =
                file + rank;

            const piece =
                board[row][col];

            const square =
                document.createElement("div");

            square.className =
                "square " +
                (
                    (row + col) % 2 === 0
                        ? "light"
                        : "dark"
                );

            square.dataset.square =
                squareName;

            if (piece) {

                const pieceElement =
                    document.createElement("span");

                pieceElement.className =
                    "chess-piece " +
                    (
                        piece.color === "w"
                            ? "white-piece"
                            : "black-piece"
                    );

                pieceElement.textContent =
                    PIECES[piece.color][piece.type];

                square.appendChild(
                    pieceElement
                );

            }

            if (selectedSquare === squareName) {

                square.classList.add(
                    "selected"
                );

            }

            const isLastMove =
                currentRoom.game.moves?.[
                    currentRoom.game.moves.length - 1
                ];

            if (
                isLastMove &&
                (
                    isLastMove.from === squareName ||
                    isLastMove.to === squareName
                )
            ) {

                square.classList.add(
                    "last-move"
                );

            }

            const legalMove =
                legalMoves.find(
                    move => move.to === squareName
                );

            if (legalMove) {

                square.classList.add(
                    legalMove.captured
                        ? "legal-capture"
                        : "legal-target"
                );

            }

            /*
             * Show board coordinates.
             */

            if (
                displayCol === 0 ||
                displayRow === 7
            ) {

                const coordinate =
                    document.createElement("span");

                coordinate.className =
                    "coordinate";

                if (displayCol === 0) {

                    coordinate.textContent =
                        rank;

                }
                else {

                    coordinate.textContent =
                        file;

                }

                square.appendChild(
                    coordinate
                );

            }

            square.addEventListener(
                "click",
                function () {

                    handleSquareClick(
                        squareName
                    );

                }
            );

            boardElement.appendChild(square);

        }

    }

}


/* =========================
   HANDLE SQUARE CLICK
========================= */

function handleSquareClick(squareName) {

    if (
        !currentRoom ||
        currentRoom.status !== "active" ||
        currentRoom.game?.result
    ) {

        return;

    }

    const chess =
        getChessInstance();

    const turn =
        chess.turn();

    const isMyTurn =
        (
            currentPlayerColor === "white" &&
            turn === "w"
        ) ||
        (
            currentPlayerColor === "black" &&
            turn === "b"
        );

    if (!isMyTurn) {
        return;
    }

    const clickedPiece =
        chess.get(squareName);

    /*
     * If a piece is already selected,
     * check whether this is a legal destination.
     */

    if (selectedSquare) {

        const selectedMove =
            legalMoves.find(
                move => move.to === squareName
            );

        if (selectedMove) {

            makeMove(
                selectedSquare,
                squareName
            );

            return;

        }

    }

    /*
     * Select your own piece.
     */

    if (
        clickedPiece &&
        (
            (
                currentPlayerColor === "white" &&
                clickedPiece.color === "w"
            ) ||
            (
                currentPlayerColor === "black" &&
                clickedPiece.color === "b"
            )
        )
    ) {

        selectedSquare =
            squareName;

        renderBoard();

        return;

    }

    selectedSquare = null;

    legalMoves = [];

    renderBoard();

}


/* =========================
   PROMOTION CHOICE
========================= */

function getPromotionChoice(
    from,
    to
) {

    const chess =
        getChessInstance();

    const piece =
        chess.get(from);

    if (
        !piece ||
        piece.type !== "p"
    ) {

        return "q";

    }

    const promotionRank =
        piece.color === "w"
            ? "8"
            : "1";

    if (to[1] !== promotionRank) {
        return "q";
    }

    const answer =
        prompt(
            "Promote your pawn to:\n\nQ = Queen\nR = Rook\nB = Bishop\nN = Knight",
            "q"
        );

    const choice =
        (answer || "q").toLowerCase();

    if (
        ["q", "r", "b", "n"].includes(choice)
    ) {

        return choice;

    }

    return "q";

}


/* =========================
   RENDER MOVE HISTORY
========================= */

function renderMoveHistory() {

    if (!moveHistory || !currentRoom?.game) {
        return;
    }

    const moves =
        currentRoom.game.moves || [];

    moveCount.textContent =
        moves.length;

    moveHistory.innerHTML = "";

    if (moves.length === 0) {

        moveHistory.innerHTML =
            '<div class="empty-history">No moves yet.</div>';

        return;

    }

    /*
     * Group White and Black moves
     * into numbered rows.
     */

    for (
        let i = 0;
        i < moves.length;
        i += 2
    ) {

        const row =
            document.createElement("div");

        row.className =
            "move-row";

        const number =
            document.createElement("span");

        number.className =
            "move-number";

        number.textContent =
            `${Math.floor(i / 2) + 1}.`;

        const whiteMove =
            document.createElement("span");

        whiteMove.textContent =
            moves[i].san || "";

        const blackMove =
            document.createElement("span");

        blackMove.textContent =
            moves[i + 1]?.san || "";

        row.appendChild(number);
        row.appendChild(whiteMove);
        row.appendChild(blackMove);

        moveHistory.appendChild(row);

    }

}


/* =========================
   TURN UI
========================= */

function updateTurnUI() {

    if (!currentRoom?.game) {
        return;
    }

    const chess =
        getChessInstance();

    const turn =
        chess.turn();

    const turnColor =
        turn === "w"
            ? "white"
            : "black";

    if (turnText) {

        turnText.textContent =
            turnColor.toUpperCase();

    }

    blackPlayerPanel?.classList.toggle(
        "active",
        turnColor === "black" &&
        !currentRoom.game.result
    );

    whitePlayerPanel?.classList.toggle(
        "active",
        turnColor === "white" &&
        !currentRoom.game.result
    );

}


/* =========================
   GAME STATUS
========================= */

function updateGameStatus() {

    if (!currentRoom?.game) {
        return;
    }

    const chess =
        getChessInstance();

    if (currentRoom.game.result) {
        return;
    }

    const turnColor =
        chess.turn() === "w"
            ? "white"
            : "black";

    if (chess.isCheck()) {

        gameStatus.textContent =
            turnColor === currentPlayerColor
                ? "CHECK! YOUR KING IS UNDER ATTACK."
                : `${turnColor.toUpperCase()} IS IN CHECK.`;

        return;

    }

    if (turnColor === currentPlayerColor) {

        gameStatus.textContent =
            "YOUR TURN — MAKE YOUR MOVE.";

    }
    else {

        gameStatus.textContent =
            `${turnColor.toUpperCase()} PLAYER'S TURN.`;

    }

}

/* =========================
   MAKE MOVE
========================= */

async function makeMove(from, to) {

    if (
        !currentRoom ||
        !currentUser ||
        !currentPlayerColor
    ) {

        return;

    }

    if (
        currentRoom.status !== "active" ||
        currentRoom.game?.result
    ) {

        return;

    }

    const promotion =
        getPromotionChoice(from, to);

    const roomRef = ref(
        database,
        `${ROOM_PATH}/${currentRoomCode}`
    );

    try {

        await runTransaction(
            roomRef,
            function (room) {

                if (!room || !room.game) {
                    return;
                }

                if (
                    room.status !== "active" ||
                    room.game.result
                ) {

                    return;

                }

                const player =
                    room.players?.[currentUser.uid];

                if (
                    !player ||
                    player.color !== currentPlayerColor
                ) {

                    return;

                }

                const chess =
                    new Chess(room.game.fen);

                const turnColor =
                    chess.turn() === "w"
                        ? "white"
                        : "black";

                if (turnColor !== player.color) {
                    return;
                }

                const now =
                    Date.now();

                const clocks =
                    room.game.clocks || {
                        white: MATCH_TIME,
                        black: MATCH_TIME
                    };

                const elapsed =
                    Math.max(
                        0,
                        now - (room.game.lastMoveAt || now)
                    );

                const remaining =
                    Math.max(
                        0,
                        clocks[turnColor] - elapsed
                    );

                /*
                 * Check whether the player
                 * ran out of time.
                 */

                if (remaining <= 0) {

                    room.game.clocks[turnColor] = 0;

                    room.game.result = {
                        type: "timeout",
                        winner: turnColor === "white"
                            ? "black"
                            : "white",
                        reason: "Time ran out."
                    };

                    room.status = "finished";

                    room.game.turn = null;

                    return room;

                }

                /*
                 * Revalidate the move using
                 * the latest Firebase position.
                 */

                let move;

                try {

                    move = chess.move({
                        from,
                        to,
                        promotion
                    });

                }
                catch (error) {

                    return;

                }

                if (!move) {
                    return;
                }

                /*
                 * Save the updated clock.
                 */

                clocks[turnColor] =
                    remaining;

                /*
                 * Save the move.
                 */

                const moves =
                    room.game.moves || [];

                moves.push({

                    color: turnColor,

                    from: move.from,

                    to: move.to,

                    san: move.san,

                    promotion: move.promotion || null,

                    at: now

                });

                room.game.moves =
                    moves;

                room.game.fen =
                    chess.fen();

                room.game.clocks =
                    clocks;

                room.game.lastMoveAt =
                    now;

                room.game.drawOffer =
                    null;

                /*
                 * Check for game-ending conditions.
                 */

                const result =
                    getGameResult(chess, turnColor);

                if (result) {

                    room.game.result =
                        result;

                    room.game.turn =
                        null;

                    room.status =
                        "finished";

                }
                else {

                    room.game.turn =
                        chess.turn() === "w"
                            ? "white"
                            : "black";

                }

                return room;

            },
            {
                applyLocally: false
            }
        );

    }
    catch (error) {

        console.error(
            "Move error:",
            error
        );

        gameStatus.textContent =
            "UNABLE TO MAKE MOVE. PLEASE TRY AGAIN.";

    }

    selectedSquare = null;

    legalMoves = [];

}


/* =========================
   GAME RESULT CHECK
========================= */

function getGameResult(chess, lastMover) {

    /*
     * Checkmate.
     */

    if (chess.isCheckmate()) {

        return {

            type: "checkmate",

            winner: lastMover,

            reason: "Checkmate!"

        };

    }

    /*
     * Stalemate.
     */

    if (chess.isStalemate()) {

        return {

            type: "draw",

            winner: null,

            reason: "Stalemate."

        };

    }

    /*
     * Insufficient material.
     */

    if (chess.isInsufficientMaterial()) {

        return {

            type: "draw",

            winner: null,

            reason: "Insufficient material."

        };

    }

    /*
     * Threefold repetition.
     */

    if (chess.isThreefoldRepetition()) {

        return {

            type: "draw",

            winner: null,

            reason: "Threefold repetition."

        };

    }

    /*
     * Fifty-move rule.
     */

    if (chess.isDraw()) {

        return {

            type: "draw",

            winner: null,

            reason: "Draw by chess rules."

        };

    }

    return null;

}


/* =========================
   CLOCK CALCULATION
========================= */

function getRemainingTime(color) {

    if (!currentRoom?.game) {
        return MATCH_TIME;
    }

    const clocks =
        currentRoom.game.clocks || {};

    let remaining =
        clocks[color] ?? MATCH_TIME;

    if (
        !currentRoom.game.result &&
        currentRoom.status === "active" &&
        currentRoom.game.turn === color
    ) {

        const lastMoveAt =
            currentRoom.game.lastMoveAt || Date.now();

        const elapsed =
            Math.max(
                0,
                Date.now() - lastMoveAt
            );

        remaining -= elapsed;

    }

    return Math.max(0, remaining);

}


/* =========================
   FORMAT CLOCK
========================= */

function formatTime(milliseconds) {

    const totalSeconds =
        Math.ceil(milliseconds / 1000);

    const minutes =
        Math.floor(totalSeconds / 60);

    const seconds =
        totalSeconds % 60;

    return (
        String(minutes).padStart(2, "0") +
        ":" +
        String(seconds).padStart(2, "0")
    );

}


/* =========================
   RENDER CLOCKS
========================= */

function renderClocks() {

    if (!currentRoom?.game) {
        return;
    }

    const blackRemaining =
        getRemainingTime("black");

    const whiteRemaining =
        getRemainingTime("white");

    if (blackTimer) {

        blackTimer.textContent =
            formatTime(blackRemaining);

    }

    if (whiteTimer) {

        whiteTimer.textContent =
            formatTime(whiteRemaining);

    }

    blackTimer?.classList.toggle(
        "low-time",
        blackRemaining <= 60000
    );

    whiteTimer?.classList.toggle(
        "low-time",
        whiteRemaining <= 60000
    );

}


/* =========================
   CLOCK INTERVAL
========================= */

if (clockInterval) {
    clearInterval(clockInterval);
}

clockInterval = setInterval(
    function () {

        if (
            !currentRoom ||
            !currentRoom.game
        ) {

            return;

        }

        renderClocks();

        checkTimeout();

    },
    500
);


/* =========================
   CHECK TIMEOUT
========================= */

async function checkTimeout() {

    if (
        timeoutCheckRunning ||
        !currentRoom?.game ||
        currentRoom.status !== "active" ||
        currentRoom.game.result
    ) {

        return;

    }

    const turnColor =
        currentRoom.game.turn;

    if (
        turnColor !== "white" &&
        turnColor !== "black"
    ) {

        return;

    }

    if (getRemainingTime(turnColor) > 0) {
        return;
    }

    timeoutCheckRunning = true;

    const roomRef = ref(
        database,
        `${ROOM_PATH}/${currentRoomCode}`
    );

    try {

        await runTransaction(
            roomRef,
            function (room) {

                if (
                    !room ||
                    !room.game ||
                    room.status !== "active" ||
                    room.game.result
                ) {

                    return;

                }

                const chess =
                    new Chess(room.game.fen);

                const activeColor =
                    chess.turn() === "w"
                        ? "white"
                        : "black";

                const now =
                    Date.now();

                const clocks =
                    room.game.clocks || {
                        white: MATCH_TIME,
                        black: MATCH_TIME
                    };

                const elapsed =
                    Math.max(
                        0,
                        now - (room.game.lastMoveAt || now)
                    );

                const remaining =
                    clocks[activeColor] - elapsed;

                if (remaining > 0) {
                    return;
                }

                clocks[activeColor] = 0;

                room.game.clocks =
                    clocks;

                room.game.result = {

                    type: "timeout",

                    winner: activeColor === "white"
                        ? "black"
                        : "white",

                    reason: "Time ran out."

                };

                room.game.turn = null;

                room.status = "finished";

                return room;

            },
            {
                applyLocally: false
            }
        );

    }
    catch (error) {

        console.error(
            "Timeout error:",
            error
        );

    }
    finally {

        timeoutCheckRunning = false;

    }

}


/* =========================
   SHOW RESULT
========================= */

function showResult() {

    if (
        resultDisplayed ||
        !currentRoom?.game?.result
    ) {

        return;

    }

    resultDisplayed = true;

    const result =
        currentRoom.game.result;

    const winner =
        result.winner;

    if (winner === currentPlayerColor) {

        resultTitle.textContent =
            "YOU WIN!";

    }
    else if (winner) {

        resultTitle.textContent =
            "YOU LOSE";

    }
    else {

        resultTitle.textContent =
            "DRAW";

    }

    resultMessage.textContent =
        result.reason || "Game finished.";

    if (resultDetails) {

        const players =
            currentRoom.players || {};

        const winnerEntry =
            Object.values(players).find(
                player => player.color === winner
            );

        if (winner) {

            resultDetails.textContent =
                `${winnerEntry?.username || winnerEntry?.name || winner} wins.`;

        }
        else {

            resultDetails.textContent =
                "The match ended without a winner.";

        }

    }

    resultCard?.classList.remove("hidden");

    gameStatus.textContent =
        "GAME FINISHED.";

    offerDrawButton?.classList.add("hidden");

    resignButton?.classList.add("hidden");

    blackPlayerPanel?.classList.remove("active");

    whitePlayerPanel?.classList.remove("active");

}

/* =========================
   DRAW BUTTON UI
========================= */

function updateDrawButton() {

    if (
        !offerDrawButton ||
        !currentRoom?.game
    ) {

        return;

    }

    if (
        currentRoom.game.result ||
        currentRoom.status !== "active"
    ) {

        offerDrawButton.disabled = true;

        return;

    }

    const drawOffer =
        currentRoom.game.drawOffer;

    if (!drawOffer) {

        offerDrawButton.textContent =
            "Offer Draw";

        offerDrawButton.disabled =
            false;

    }

    else if (
        drawOffer === currentUser?.uid
    ) {

        offerDrawButton.textContent =
            "Cancel Draw Offer";

        offerDrawButton.disabled =
            false;

    }

    else {

        offerDrawButton.textContent =
            "Accept Draw";

        offerDrawButton.disabled =
            false;

    }

}


/* =========================
   OFFER / ACCEPT DRAW
========================= */

if (offerDrawButton) {

    offerDrawButton.addEventListener(
        "click",
        handleDrawOffer
    );

}


async function handleDrawOffer() {

    if (
        !currentRoom ||
        !currentUser ||
        currentRoom.status !== "active"
    ) {

        return;

    }

    const roomRef = ref(
        database,
        `${ROOM_PATH}/${currentRoomCode}`
    );

    try {

        await runTransaction(
            roomRef,
            function (room) {

                if (
                    !room ||
                    !room.game ||
                    room.status !== "active" ||
                    room.game.result
                ) {

                    return;

                }

                const player =
                    room.players?.[currentUser.uid];

                if (!player) {
                    return;
                }

                const existingOffer =
                    room.game.drawOffer;

                /*
                 * Accept the opponent's offer.
                 */

                if (
                    existingOffer &&
                    existingOffer !== currentUser.uid
                ) {

                    room.game.result = {

                        type: "draw",

                        winner: null,

                        reason: "Draw agreed by both players."

                    };

                    room.game.turn = null;

                    room.status = "finished";

                    room.game.drawOffer = null;

                    return room;

                }

                /*
                 * Cancel your own offer.
                 */

                if (
                    existingOffer === currentUser.uid
                ) {

                    room.game.drawOffer = null;

                    return room;

                }

                /*
                 * Create a new draw offer.
                 */

                room.game.drawOffer =
                    currentUser.uid;

                return room;

            },
            {
                applyLocally: false
            }
        );

    }
    catch (error) {

        console.error(
            "Draw offer error:",
            error
        );

    }

}


/* =========================
   RESIGN BUTTON
========================= */

if (resignButton) {

    resignButton.addEventListener(
        "click",
        resignGame
    );

}


async function resignGame() {

    if (
        !currentRoom ||
        !currentUser ||
        currentRoom.status !== "active"
    ) {

        return;

    }

    const confirmed =
        confirm(
            "Are you sure you want to resign? Your opponent will win."
        );

    if (!confirmed) {
        return;
    }

    const roomRef = ref(
        database,
        `${ROOM_PATH}/${currentRoomCode}`
    );

    try {

        await runTransaction(
            roomRef,
            function (room) {

                if (
                    !room ||
                    !room.game ||
                    room.status !== "active" ||
                    room.game.result
                ) {

                    return;

                }

                const player =
                    room.players?.[currentUser.uid];

                if (!player) {
                    return;
                }

                const winner =
                    player.color === "white"
                        ? "black"
                        : "white";

                room.game.result = {

                    type: "resignation",

                    winner: winner,

                    reason: `${player.username || player.name || player.color} resigned.`

                };

                room.game.turn = null;

                room.game.drawOffer = null;

                room.status = "finished";

                return room;

            },
            {
                applyLocally: false
            }
        );

    }
    catch (error) {

        console.error(
            "Resignation error:",
            error
        );

    }

}


/* =========================
   OPPONENT CONNECTION
========================= */

async function checkOpponentConnection() {

    if (
        !currentRoom ||
        !currentRoom.players ||
        !currentUser ||
        currentRoom.status !== "active"
    ) {

        return;

    }

    const players =
        Object.entries(currentRoom.players);

    const opponent =
        players.find(
            function ([uid]) {

                return uid !== currentUser.uid;

            }
        );

    if (!opponent) {
        return;
    }

    const opponentUid =
        opponent[0];

    const opponentData =
        opponent[1];

    if (
        opponentData.connected !== false
    ) {

        return;

    }

    const roomRef = ref(
        database,
        `${ROOM_PATH}/${currentRoomCode}`
    );

    try {

        await runTransaction(
            roomRef,
            function (room) {

                if (
                    !room ||
                    !room.game ||
                    room.status !== "active" ||
                    room.game.result
                ) {

                    return;

                }

                const stillDisconnected =
                    room.players?.[opponentUid];

                if (
                    !stillDisconnected ||
                    stillDisconnected.connected !== false
                ) {

                    return;

                }

                const currentPlayer =
                    room.players?.[currentUser.uid];

                if (!currentPlayer) {
                    return;
                }

                room.game.result = {

                    type: "disconnect",

                    winner: currentPlayer.color,

                    reason: "Your opponent disconnected."

                };

                room.game.turn = null;

                room.game.drawOffer = null;

                room.status = "finished";

                room.finishedByDisconnect = true;

                room.winnerUid =
                    currentUser.uid;

                return room;

            },
            {
                applyLocally: false
            }
        );

    }
    catch (error) {

        console.error(
            "Opponent connection error:",
            error
        );

    }

}


/* =========================
   DASHBOARD BUTTONS
========================= */

function goToDashboard() {

    window.location.href =
        "dashboard.html";

}

if (dashboardButton) {

    dashboardButton.addEventListener(
        "click",
        goToDashboard
    );

}

if (resultDashboardButton) {

    resultDashboardButton.addEventListener(
        "click",
        goToDashboard
    );

}


/* =========================
   LEAVE GAME
========================= */

if (leaveButton) {

    leaveButton.addEventListener(
        "click",
        async function () {

            const confirmed =
                confirm(
                    "Leave this Chess game?"
                );

            if (!confirmed) {
                return;
            }

            if (
                !currentUser ||
                !currentRoomCode
            ) {

                goToDashboard();

                return;

            }

            try {

                /*
                 * Keep the player in the room
                 * so they can still be identified.
                 *
                 * Mark them disconnected instead.
                 */

                const playerRef = ref(
                    database,
                    `${ROOM_PATH}/${currentRoomCode}/players/${currentUser.uid}`
                );

                await update(
                    playerRef,
                    {
                        connected: false
                    }
                );

                goToDashboard();

            }
            catch (error) {

                console.error(
                    "Leave game error:",
                    error
                );

                goToDashboard();

            }

        }
    );

}


/* =========================
   CLEANUP
========================= */

window.addEventListener(
    "beforeunload",
    function () {

        if (clockInterval) {

            clearInterval(clockInterval);

        }

    }
);