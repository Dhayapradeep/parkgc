import {
    ref,
    get,
    update,
    onValue,
    runTransaction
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
   SETTINGS
========================= */

const TOTAL_ROUNDS =
    30;

const ROUND_DURATION =
    15 * 1000;

const RESULT_DURATION =
    3 * 1000;


/*
   CP REWARDS
*/

const FIRST_REWARD =
    1000;

const SECOND_REWARD =
    500;

const THIRD_REWARD =
    250;


/* =========================
   LOCAL STORAGE
========================= */

const SAVED_ROOM_KEY =
    "lastWordRoomCode";


/* =========================
   AUTH
========================= */

const auth =
    getAuth(app);


/* =========================
   ROOM CODE
========================= */

const params =
    new URLSearchParams(
        window.location.search
    );


const roomCode =
    params.get("room");


if (!roomCode) {

    window.location.href =
        "lwlobby.html";

}


/*
   Remember this room.

   This is useful if the player
   accidentally leaves and returns.
*/

localStorage.setItem(
    SAVED_ROOM_KEY,
    roomCode
);


/* =========================
   ELEMENTS
========================= */

const loadingCard =
    document.getElementById(
        "loadingCard"
    );

const loadingText =
    document.getElementById(
        "loadingText"
    );

const gameContent =
    document.getElementById(
        "gameContent"
    );

const roomDisplay =
    document.getElementById(
        "roomDisplay"
    );

const roundNumber =
    document.getElementById(
        "roundNumber"
    );

const roundTimer =
    document.getElementById(
        "roundTimer"
    );

const playerScore =
    document.getElementById(
        "playerScore"
    );

const categoryText =
    document.getElementById(
        "categoryText"
    );

const letterDisplay =
    document.getElementById(
        "letterDisplay"
    );

const answerInput =
    document.getElementById(
        "answerInput"
    );

const submitAnswerButton =
    document.getElementById(
        "submitAnswerButton"
    );

const answerStatus =
    document.getElementById(
        "answerStatus"
    );

const usedWords =
    document.getElementById(
        "usedWords"
    );

const usedWordCount =
    document.getElementById(
        "usedWordCount"
    );

const scoreboard =
    document.getElementById(
        "scoreboard"
    );

const roundResult =
    document.getElementById(
        "roundResult"
    );

const roundResultSmall =
    document.getElementById(
        "roundResultSmall"
    );

const roundResultTitle =
    document.getElementById(
        "roundResultTitle"
    );

const roundResultDescription =
    document.getElementById(
        "roundResultDescription"
    );

const nextRoundTimer =
    document.getElementById(
        "nextRoundTimer"
    );

const finalResult =
    document.getElementById(
        "finalResult"
    );

const finalIcon =
    document.getElementById(
        "finalIcon"
    );

const finalSmallTitle =
    document.getElementById(
        "finalSmallTitle"
    );

const finalTitle =
    document.getElementById(
        "finalTitle"
    );

const finalDescription =
    document.getElementById(
        "finalDescription"
    );

const finalLeaderboard =
    document.getElementById(
        "finalLeaderboard"
    );

const rewardAmount =
    document.getElementById(
        "rewardAmount"
    );

const backToLobbyButton =
    document.getElementById(
        "backToLobbyButton"
    );


/* =========================
   VARIABLES
========================= */

let currentUser =
    null;

let currentRoom =
    null;

let currentPlayer =
    null;

let timerInterval =
    null;

let roomListenerStarted =
    false;

let lastRoundIndex =
    null;

let submittedRound =
    null;

let transitionStarted =
    false;

let resultTransitionStarted =
    false;

let finalResultsStarted =
    false;


/* =========================
   AUTH STATE
========================= */

onAuthStateChanged(
    auth,
    async function (user) {

        if (!user) {

            window.location.href =
                "login.html";

            return;

        }


        currentUser =
            user;


        await loadGame();

    }
);


/* =========================
   LOAD GAME
========================= */

async function loadGame() {

    try {

        loadingText.textContent =
            "CONNECTING TO GAME...";


        const roomRef =
            ref(
                database,
                `lastWordRooms/${roomCode}`
            );


        const snapshot =
            await get(
                roomRef
            );


        if (!snapshot.exists()) {

            loadingText.textContent =
                "ROOM DOES NOT EXIST.";

            localStorage.removeItem(
                SAVED_ROOM_KEY
            );

            return;

        }


        currentRoom =
            snapshot.val();


        const players =
            currentRoom.players ||
            {};


        currentPlayer =
            players[
                currentUser.uid
            ];


        /*
           ==================================
           PLAYER WAS REMOVED COMPLETELY
           ==================================
        */

        if (!currentPlayer) {

            loadingText.textContent =
                "YOU ARE NOT PART OF THIS GAME.";

            return;

        }


        /*
           ==================================
           RECONNECTING PLAYER
           ==================================

           Restore their active state.

           IMPORTANT:
           We only change leftGame.

           We DO NOT reset:
           - score
           - round
           - answer
           - rank
           - reward
        */

        if (
            currentPlayer.leftGame === true
        ) {

            const playerRef =
                ref(
                    database,
                    `lastWordRooms/${roomCode}/players/${currentUser.uid}`
                );


            await update(
                playerRef,
                {
                    leftGame: false
                }
            );


            /*
               Refresh local player data.
            */

            currentPlayer =
                {
                    ...currentPlayer,
                    leftGame: false
                };

        }


        /*
           ==================================
           FINISHED GAME
           ==================================
        */

        if (
            currentRoom.status ===
            "finished"
        ) {

            roomDisplay.textContent =
                `ROOM ${roomCode}`;


            setupEvents();


            startRoomListener();


            loadingCard.classList.add(
                "hidden"
            );

            gameContent.classList.remove(
                "hidden"
            );


            updateGame();

            return;

        }


        roomDisplay.textContent =
            `ROOM ${roomCode}`;


        setupEvents();


        startRoomListener();


        loadingCard.classList.add(
            "hidden"
        );

        gameContent.classList.remove(
            "hidden"
        );


        /*
           ==================================
           CRITICAL:
           USE EXISTING FIREBASE STATE
           ==================================

           We DO NOT create a question.
           We DO NOT reset round.
           We DO NOT reset score.
        */

        updateGame();

    }

    catch (error) {

        console.error(
            "LOAD GAME ERROR:",
            error
        );


        loadingText.textContent =
            "FAILED TO LOAD GAME.";

    }

}


/* =========================
   ROOM LISTENER
========================= */

function startRoomListener() {

    if (
        roomListenerStarted
    ) {

        return;

    }


    roomListenerStarted =
        true;


    const roomRef =
        ref(
            database,
            `lastWordRooms/${roomCode}`
        );


    onValue(
        roomRef,
        function (snapshot) {

            if (!snapshot.exists()) {

                showDisconnected();

                return;

            }


            currentRoom =
                snapshot.val();


            const players =
                currentRoom.players ||
                {};


            currentPlayer =
                players[
                    currentUser.uid
                ];


            /*
               If player was completely removed,
               they cannot continue.
            */

            if (!currentPlayer) {

                showDisconnected();

                return;

            }


            /*
               If they were temporarily marked
               as left, don't destroy game state.
            */

            updateGame();

        }
    );

}


/* =========================
   SETUP EVENTS
========================= */

function setupEvents() {

    submitAnswerButton.addEventListener(
        "click",
        submitAnswer
    );


    answerInput.addEventListener(
        "keydown",
        function (event) {

            if (
                event.key === "Enter"
            ) {

                event.preventDefault();

                submitAnswer();

            }

        }
    );


    /*
       IMPORTANT:

       This button only takes the player
       back to the lobby page.

       It does NOT reset the Firebase game.
    */

    backToLobbyButton.addEventListener(
        "click",
        function () {

            window.location.href =
                "lwlobby.html";

        }
    );

}


/* =========================
   UPDATE GAME
========================= */

function updateGame() {

    if (!currentRoom) {

        return;

    }


    renderScoreboard();


    const status =
        currentRoom.status;


    if (
        status === "starting" ||
        status === "playing"
    ) {

        finalResult.classList.add(
            "hidden"
        );


        roundResult.classList.add(
            "hidden"
        );


        showRound();

        return;

    }


    if (
        status === "roundResult"
    ) {

        showRoundResult();

        return;

    }


    if (
        status === "finished"
    ) {

        showFinalResult();

    }

}


/* =========================
   SHOW ROUND
========================= */

function showRound() {

    const roundIndex =
        Number(
            currentRoom.currentRound ||
            0
        );


    const gameQuestions =
        currentRoom.questions ||
        [];


    /*
       ==================================
       USE QUESTION FROM FIREBASE
       ==================================

       This is what makes reconnecting
       safe.

       We NEVER select a new question.
    */

    const question =
        gameQuestions[
            roundIndex
        ];


    if (!question) {

        return;

    }


    /*
       Only reset UI when the actual
       round changes.

       Reconnecting to the same round
       does NOT clear the input state
       unnecessarily.
    */

    if (
        lastRoundIndex !==
        roundIndex
    ) {

        lastRoundIndex =
            roundIndex;


        submittedRound =
            null;


        answerInput.value =
            "";

        answerStatus.textContent =
            "";


        answerInput.disabled =
            false;

        submitAnswerButton.disabled =
            false;

    }


    roundNumber.textContent =
        `${roundIndex + 1} / ${TOTAL_ROUNDS}`;


    categoryText.textContent =
        question.category ||
        "UNKNOWN";


    letterDisplay.textContent =
        question.letter ||
        "?";


    playerScore.textContent =
        Number(
            currentPlayer.score ||
            0
        );


    /*
       If this player already answered
       this round before disconnecting,
       keep the answer controls disabled.
    */

    if (
        Number(
            currentPlayer.lastAnsweredRound
        ) === roundIndex
    ) {

        submittedRound =
            roundIndex;


        answerInput.disabled =
            true;

        submitAnswerButton.disabled =
            true;


        if (
            !answerStatus.textContent
        ) {

            answerStatus.textContent =
                "✓ ALREADY ANSWERED";

        }

    }


    renderUsedWords();

    startTimer();

}


/* =========================
   TIMER
========================= */

function startTimer() {

    if (
        timerInterval
    ) {

        updateTimer();

        return;

    }


    updateTimer();


    timerInterval =
        setInterval(
            updateTimer,
            250
        );

}


/* =========================
   UPDATE TIMER
========================= */

function updateTimer() {

    if (!currentRoom) {

        return;

    }


    if (
        currentRoom.status !== "playing" &&
        currentRoom.status !== "starting"
    ) {

        return;

    }


    const roundStartAt =
        Number(
            currentRoom.roundStartAt
        );


    if (!roundStartAt) {

        return;

    }


    /*
       ==================================
       FIREBASE IS THE TIMER SOURCE
       ==================================

       If the host reconnects after 8
       seconds, the timer will show the
       remaining ~7 seconds.

       It will NOT restart at 15.
    */

    const elapsed =
        Date.now() -
        roundStartAt;


    const remaining =
        Math.max(
            0,
            ROUND_DURATION -
            elapsed
        );


    const seconds =
        Math.ceil(
            remaining / 1000
        );


    roundTimer.textContent =
        seconds;


    if (
        remaining <= 0
    ) {

        roundTimer.textContent =
            "0";


        answerInput.disabled =
            true;

        submitAnswerButton.disabled =
            true;


        transitionToRoundResult();

    }

}


/* =========================
   ANSWER NORMALIZATION &
   HYBRID VALIDATION
========================= */

const VALIDATE_AI_URL =
    "https://abusement-park.netlify.app/.netlify/functions/validate-answer";

const CATEGORY_KEYWORDS = {
    "animals": [
        "animal", "mammal", "bird", "fish", "reptile", "amphibian", "insect",
        "arachnid", "rodent", "primate", "feline", "canine", "marsupial",
        "species", "genus", "wildlife", "creature", "fauna", "dog", "cat",
        "breed", "beetle", "spider", "butterfly", "moth", "ant", "bee",
        "shark", "whale", "dolphin", "snake", "lizard", "turtle", "frog",
        "deer", "bear", "wolf", "fox", "bat", "monkey", "ape", "horse",
        "cattle", "sheep", "goat", "pig", "crab", "lobster", "shrimp",
        "octopus", "squid", "snail", "worm", "mollusc", "mollusk",
        "crustacean", "invertebrate", "vertebrate", "predator", "herbivore",
        "carnivore", "omnivore", "dinosaur", "extinct"
    ],
    "sea creatures": [
        "marine", "ocean", "sea", "fish", "whale", "dolphin", "shark",
        "seal", "walrus", "otter", "crab", "lobster", "shrimp", "krill",
        "octopus", "squid", "jellyfish", "coral", "starfish", "urchin",
        "mollusc", "mollusk", "clam", "oyster", "mussel", "snail", "sponge",
        "ray", "eel", "turtle", "plankton", "aquatic", "deep-sea",
        "cephalopod", "crustacean", "cetacean", "pinniped", "reef"
    ],
    "fruits": [
        "fruit", "berry", "citrus", "melon", "edible", "sweet", "orchard",
        "drupe", "pome", "tropical", "apple", "pear", "plum", "peach",
        "grape", "mango", "banana", "orange", "lemon", "lime", "cherry",
        "cultivar", "tree", "plant"
    ],
    "vegetables": [
        "vegetable", "edible", "root", "tuber", "leaf", "stem", "bulb",
        "legume", "bean", "pea", "cabbage", "squash", "gourd", "culinary",
        "herb", "plant", "crop", "salad", "cooked", "produce", "brassica"
    ],
    "food": [
        "food", "dish", "cuisine", "meal", "snack", "dessert", "cake",
        "bread", "pastry", "soup", "stew", "salad", "sauce", "cheese",
        "meat", "pasta", "noodle", "rice", "curry", "pizza", "sandwich",
        "drink", "beverage", "edible", "sweet", "savory", "baked", "fried",
        "breakfast", "lunch", "dinner", "recipe", "culinary", "candy",
        "chocolate", "confection", "cookie", "biscuit", "pie", "tart"
    ],
    "flowers": [
        "flower", "floral", "blossom", "bloom", "plant", "flowering",
        "perennial", "annual", "shrub", "petal", "botanical", "garden",
        "ornamental", "species", "genus", "lily", "rose", "orchid", "daisy"
    ],
    "nature": [
        "nature", "natural", "river", "mountain", "forest", "desert",
        "ocean", "sea", "lake", "waterfall", "volcano", "glacier", "canyon",
        "island", "valley", "meadow", "plant", "tree", "rock", "mineral",
        "weather", "storm", "rain", "wind", "cloud", "sun", "moon", "star",
        "ecosystem", "landscape", "biome", "habitat", "earth", "geology"
    ],
    "countries": [
        "country", "sovereign", "nation", "republic", "kingdom", "state in",
        "territory", "federation", "principality", "emirate", "sultanate"
    ],
    "cities": [
        "city", "capital", "municipality", "metropolis", "town", "urban",
        "populated place", "prefecture", "borough", "county seat", "port"
    ],
    "actors": [
        "actor", "actress", "performer", "film", "television", "movie",
        "cinema", "stage", "broadway", "starring", "acted", "screen"
    ],
    "famous people": [
        "born", "actor", "actress", "singer", "musician", "athlete",
        "politician", "scientist", "author", "writer", "artist", "director",
        "entrepreneur", "celebrity", "president", "leader", "inventor",
        "player", "rapper", "composer", "painter", "activist", "billionaire"
    ],
    "historical figures": [
        "born", "died", "emperor", "king", "queen", "leader", "general",
        "philosopher", "scientist", "inventor", "explorer", "president",
        "monarch", "politician", "revolutionary", "statesman", "pharaoh",
        "warrior", "conqueror", "ruler", "century", "ancient", "historical"
    ],
    "brands": [
        "brand", "company", "corporation", "manufacturer", "retailer",
        "multinational", "fashion", "luxury", "apparel", "consumer",
        "trademark", "founded", "label", "electronics", "clothing", "shoe"
    ],
    "car brands": [
        "automobile", "automotive", "car", "vehicle", "motor", "marque",
        "manufacturer", "automaker", "suv", "sedan", "motors", "cars",
        "motorcycle", "truck", "motorsport"
    ],
    "food brands": [
        "brand", "food", "snack", "beverage", "drink", "restaurant",
        "fast food", "chain", "cereal", "chocolate", "candy", "soda",
        "coffee", "tea", "cookie", "chips", "dairy", "ice cream", "company"
    ],
    "cartoon characters": [
        "character", "cartoon", "animated", "animation", "series", "comic",
        "fictional", "tv show", "television", "anime", "manga", "mascots",
        "created by", "voiced by"
    ],
    "disney characters": [
        "disney", "pixar", "character", "animated", "fictional", "princess",
        "film", "movie", "cartoon", "voiced by", "created by"
    ],
    "mythological characters": [
        "mythology", "myth", "god", "goddess", "deity", "titan", "hero",
        "demigod", "nymph", "monster", "legend", "folklore", "epic",
        "greek", "roman", "norse", "egyptian", "hindu", "japanese", "celtic"
    ],
    "hollywood movies": [
        "film", "movie", "directed by", "american", "hollywood", "cinema",
        "thriller", "comedy", "drama", "action", "horror", "sci-fi",
        "fantasy", "adventure", "animation", "released", "starring", "sequel"
    ],
    "tv shows": [
        "television", "tv", "series", "sitcom", "drama", "show", "animated",
        "broadcast", "netflix", "hbo", "disney", "season", "episode", "aired"
    ],
    "video games": [
        "video game", "game", "developed by", "published by", "console",
        "nintendo", "playstation", "xbox", "pc", "action", "adventure",
        "rpg", "shooter", "platformer", "multiplayer", "indie", "arcade"
    ],
    "pokemon": [
        "pokémon", "pokemon", "nintendo", "game freak", "pokedex", "pokédex",
        "type", "evolution", "evolves", "starter", "legendary", "species"
    ],
    "languages": [
        "language", "spoken", "dialect", "tongue", "linguistic", "speakers",
        "alphabet", "script", "official language", "family"
    ],
    "professions": [
        "profession", "occupation", "job", "career", "worker", "specialist",
        "person who", "trained", "licensed", "practices", "works", "expert",
        "engineer", "doctor", "teacher", "artist", "driver", "chef", "pilot"
    ],
    "science": [
        "science", "scientific", "physics", "chemistry", "biology",
        "astronomy", "element", "atom", "molecule", "cell", "energy",
        "force", "theory", "law", "planet", "gene", "dna", "quantum",
        "reaction", "compound", "particle", "gravity", "evolution",
        "chemical", "biological", "physical", "geology", "ecology",
        "mathematics", "measurement", "phenomenon", "organism"
    ],
    "sports": [
        "sport", "game", "athletic", "olympic", "team", "ball", "match",
        "race", "racing", "championship", "players", "tournament", "court",
        "field", "track", "martial art", "swimming", "gymnastics", "cycling"
    ],
    "vehicles": [
        "vehicle", "transport", "transportation", "car", "truck", "bus",
        "train", "ship", "boat", "aircraft", "airplane", "helicopter",
        "bicycle", "motorcycle", "scooter", "rocket", "submarine", "cart",
        "wagon", "wheeled", "motorized", "vessel", "craft", "machine"
    ],
    "household items": [
        "household", "home", "kitchen", "furniture", "appliance", "tool",
        "device", "utensil", "cleaning", "container", "lamp", "chair",
        "table", "bed", "soap", "brush", "broom", "cup", "plate", "bowl",
        "bottle", "mirror", "clock", "towel", "pillow", "blanket", "used in"
    ],
    "objects": [
        "object", "item", "tool", "device", "instrument", "implement",
        "machine", "container", "furniture", "equipment", "material",
        "physical", "thing", "used for", "used to", "made of", "handheld"
    ],
    "wearables": [
        "clothing", "garment", "wear", "worn", "apparel", "fashion",
        "accessory", "footwear", "shoe", "boot", "hat", "cap", "shirt",
        "pants", "dress", "jacket", "coat", "scarf", "glove", "sock",
        "belt", "watch", "jewelry", "jewellery", "glasses", "ring", "necklace"
    ]
};

const DICTIONARY_PREFERRED_CATEGORIES = new Set([
    "animals", "sea creatures", "fruits", "vegetables", "food",
    "flowers", "nature", "professions", "science", "sports",
    "vehicles", "household items", "objects", "wearables", "languages"
]);

function normalizeAnswerText(value) {
    return String(value || "")
        .trim()
        .toLowerCase()
        .replace(/['’]/g, "'")
        .replace(/[^a-z0-9\s'-]/g, "")
        .replace(/\s+/g, " ")
        .trim();
}

function getWordVariants(word) {
    const clean = normalizeAnswerText(word);
    const variants = new Set([clean]);

    // Space / hyphen variants
    variants.add(clean.replace(/[-\s]+/g, " "));
    variants.add(clean.replace(/[-\s]+/g, "-"));
    variants.add(clean.replace(/[-\s]+/g, ""));

    // Simple singular / plural variants
    if (clean.endsWith("ies") && clean.length > 4) {
        variants.add(clean.slice(0, -3) + "y");
    } else if (clean.endsWith("es") && clean.length > 3) {
        variants.add(clean.slice(0, -2));
        variants.add(clean.slice(0, -1));
    } else if (clean.endsWith("s") && clean.length > 3 && !clean.endsWith("ss")) {
        variants.add(clean.slice(0, -1));
    } else if (clean.length > 2) {
        variants.add(clean + "s");
        if (clean.endsWith("y") && !/[aeiou]y$/.test(clean)) {
            variants.add(clean.slice(0, -1) + "ies");
        }
    }

    return variants;
}

function isBankMatch(answer, bankAnswers) {
    const playerVariants = getWordVariants(answer);

    for (const item of bankAnswers || []) {
        const bankNorm = normalizeAnswerText(item);
        if (!bankNorm) continue;

        if (playerVariants.has(bankNorm)) return true;

        const bankNoSep = bankNorm.replace(/[-\s]+/g, "");
        const playerNoSep = normalizeAnswerText(answer).replace(/[-\s]+/g, "");
        if (bankNoSep && bankNoSep === playerNoSep) return true;

        const bankVariants = getWordVariants(bankNorm);
        for (const v of playerVariants) {
            if (bankVariants.has(v)) return true;
        }
    }

    return false;
}

function sanitizeFirebaseKey(key) {
    return normalizeAnswerText(key).replace(/[.#$[\]/]/g, "_");
}

function isPlausibleAnswer(answer, requiredLetter) {
    const clean = normalizeAnswerText(answer);
    if (!clean || clean.length < 2) return false;
    if (!clean.startsWith(requiredLetter)) return false;
    if (!/[a-z]/.test(clean)) return false;
    // Reject repeated single characters like "aaaa" or "zzzzz"
    if (/^([a-z])\1+$/.test(clean.replace(/\s+/g, ""))) return false;
    return true;
}

function textMatchesCategory(text, categoryKey) {
    const lower = String(text || "").toLowerCase();
    const keywords = CATEGORY_KEYWORDS[categoryKey];

    if (!keywords || !keywords.length) {
        return lower.length > 0;
    }

    return keywords.some((kw) => lower.includes(kw));
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 3500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetch(url, {
            ...options,
            signal: controller.signal
        });

        if (!response.ok) {
            return { ok: false, status: response.status, data: null };
        }

        const data = await response.json();
        return { ok: true, status: response.status, data };
    } catch (error) {
        return { ok: false, status: 0, error };
    } finally {
        clearTimeout(timer);
    }
}

async function checkDictionaryFallback(answer, categoryKey) {
    const encoded = encodeURIComponent(answer);
    const result = await fetchJsonWithTimeout(
        `https://api.dictionaryapi.dev/api/v2/entries/en/${encoded}`,
        {},
        3200
    );

    if (result.status === 404) {
        return { matched: false, networkOk: true };
    }

    if (!result.ok || !Array.isArray(result.data)) {
        return { matched: false, networkOk: false };
    }

    const definitions = [];
    for (const entry of result.data) {
        for (const meaning of entry?.meanings || []) {
            for (const def of meaning?.definitions || []) {
                if (def?.definition) definitions.push(def.definition);
            }
        }
    }

    const combined = definitions.join(" ");
    if (!combined) return { matched: false, networkOk: true };

    return {
        matched: textMatchesCategory(combined, categoryKey),
        networkOk: true
    };
}

async function checkWikipediaFallback(answer, category, categoryKey) {
    const encodedTitle = encodeURIComponent(answer.replace(/\s+/g, "_"));
    let networkOk = false;

    // 1. Direct summary lookup
    const summaryRes = await fetchJsonWithTimeout(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodedTitle}`,
        {},
        3200
    );

    if (summaryRes.ok && summaryRes.data) {
        networkOk = true;
        const page = summaryRes.data;
        if (page.type !== "disambiguation") {
            const titleText = normalizeAnswerText(page.title || "").replace(/[-\s]+/g, "");
            const ansNorm = normalizeAnswerText(answer).replace(/[-\s]+/g, "");
            const combined = `${page.title || ""} ${page.description || ""} ${page.extract || ""}`;

            if (
                (titleText.startsWith(ansNorm) || ansNorm.startsWith(titleText.slice(0, Math.min(4, titleText.length)))) &&
                textMatchesCategory(combined, categoryKey)
            ) {
                return { matched: true, networkOk: true };
            }
        }
    } else if (summaryRes.status === 404) {
        networkOk = true;
    }

    // 2. Category-scoped search lookup (handles disambiguation & variants)
    const searchQuery = encodeURIComponent(`${answer} ${category}`);
    const searchRes = await fetchJsonWithTimeout(
        `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${searchQuery}&srlimit=3&format=json&origin=*`,
        {},
        3200
    );

    if (searchRes.ok && searchRes.data?.query?.search) {
        networkOk = true;
        const ansNorm = normalizeAnswerText(answer).replace(/[-\s]+/g, "");

        for (const item of searchRes.data.query.search) {
            const titleNorm = normalizeAnswerText(item.title || "").replace(/[-\s]+/g, "");
            const snippet = String(item.snippet || "").replace(/<[^>]+>/g, " ");
            const combined = `${item.title || ""} ${snippet}`;

            const titleRelated =
                titleNorm === ansNorm ||
                titleNorm.includes(ansNorm) ||
                ansNorm.includes(titleNorm);

            if (titleRelated && textMatchesCategory(combined, categoryKey)) {
                return { matched: true, networkOk: true };
            }
        }
    }

    return { matched: false, networkOk };
}

async function validateAnswerOnline(category, requiredLetter, answer) {
    const categoryKey = normalizeAnswerText(category);

    // Tier 2: Try Netlify AI validator first (with CORS + short timeout).
    const aiRes = await fetchJsonWithTimeout(
        VALIDATE_AI_URL,
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                category,
                requiredLetter,
                playerAnswer: answer
            })
        },
        3500
    );

    if (aiRes.ok && typeof aiRes.data?.correct === "boolean") {
        return {
            status: aiRes.data.correct ? "valid" : "invalid",
            source: "ai"
        };
    }

    // Tier 3: Free CORS-enabled Dictionary + Wikipedia fallback
    let anyNetworkOk = false;

    if (DICTIONARY_PREFERRED_CATEGORIES.has(categoryKey) && !answer.includes(" ")) {
        const dictCheck = await checkDictionaryFallback(answer, categoryKey);
        if (dictCheck.networkOk) anyNetworkOk = true;
        if (dictCheck.matched) {
            return { status: "valid", source: "dictionary" };
        }
    }

    const wikiCheck = await checkWikipediaFallback(answer, category, categoryKey);
    if (wikiCheck.networkOk) anyNetworkOk = true;
    if (wikiCheck.matched) {
        return { status: "valid", source: "wikipedia" };
    }

    // Final dictionary attempt for non-preferred single-word categories
    if (!DICTIONARY_PREFERRED_CATEGORIES.has(categoryKey) && !answer.includes(" ")) {
        const dictCheck = await checkDictionaryFallback(answer, categoryKey);
        if (dictCheck.networkOk) anyNetworkOk = true;
        if (dictCheck.matched) {
            return { status: "valid", source: "dictionary" };
        }
    }

    if (!anyNetworkOk) {
        return { status: "unavailable", source: "none" };
    }

    return { status: "invalid", source: "fallback" };
}


/* =========================
   SUBMIT ANSWER
========================= */

async function submitAnswer() {

    if (
        !currentUser ||
        !currentRoom ||
        !currentPlayer
    ) {

        return;

    }


    if (
        submittedRound ===
        currentRoom.currentRound
    ) {

        return;

    }


    if (
        currentRoom.status !==
        "playing"
    ) {

        return;

    }


    const answer =
        normalizeAnswerText(
            answerInput.value
        );


    if (!answer) {

        answerStatus.textContent =
            "ENTER AN ANSWER.";

        return;

    }


    const answerKey =
        sanitizeFirebaseKey(answer);


    const roundIndex =
        Number(
            currentRoom.currentRound
        );


    const question =
        currentRoom.questions?.[
            roundIndex
        ];


    if (!question) {

        return;

    }


    /*
       CHECK FIRST LETTER
    */

    const requiredLetter =
        String(
            question.letter ||
            ""
        )
        .trim()
        .toLowerCase();


    if (
        !answer.startsWith(
            requiredLetter
        )
    ) {

        answerStatus.textContent =
            `ANSWER MUST START WITH "${question.letter}".`;

        return;

    }


    if (
        !isPlausibleAnswer(answer, requiredLetter)
    ) {

        answerStatus.textContent =
            "ENTER A VALID WORD.";

        return;

    }


    /*
       CHECK IF ALREADY USED BEFORE HITTING API
    */

    const existingRoundAnswers =
        currentRoom.usedAnswers?.[roundIndex] || {};

    if (
        existingRoundAnswers[answerKey] ||
        existingRoundAnswers[answer]
    ) {

        answerStatus.textContent =
            "WORD ALREADY USED. TRY ANOTHER.";

        return;

    }


    /*
       TIER 1: CHECK QUESTION BANK (lwq.js)
    */

    const isKnownAnswer =
        isBankMatch(
            answer,
            question.answers || []
        );


    submitAnswerButton.disabled =
        true;

    answerInput.disabled =
        true;

    answerStatus.textContent = isKnownAnswer
        ? "CHECKING ANSWER..."
        : "VERIFYING ANSWER...";


    try {

        /*
           TIER 2 & 3: AI + DICTIONARY/WIKIPEDIA VALIDATION
           FOR VALID ANSWERS NOT IN lwq.js
        */

        if (!isKnownAnswer) {

            const validation =
                await validateAnswerOnline(
                    question.category,
                    question.letter,
                    answer
                );

            if (validation.status === "unavailable") {

                answerInput.disabled = false;
                submitAnswerButton.disabled = false;

                answerStatus.textContent =
                    "COULD NOT VERIFY RIGHT NOW. TRY AGAIN.";

                return;

            }

            if (validation.status !== "valid") {

                answerInput.disabled = false;
                submitAnswerButton.disabled = false;

                answerStatus.textContent =
                    "INVALID ANSWER FOR THIS CATEGORY.";

                return;

            }

        }


        const roomRef =
            ref(
                database,
                `lastWordRooms/${roomCode}`
            );


        const result =
            await runTransaction(
                roomRef,
                function (room) {

                    if (!room) {

                        return room;

                    }


                    if (
                        room.status !==
                        "playing"
                    ) {

                        return room;

                    }


                    const now =
                        Date.now();


                    const startTime =
                        Number(
                            room.roundStartAt
                        );


                    /*
                       TIME EXPIRED
                    */

                    if (
                        now >=
                        startTime +
                        ROUND_DURATION
                    ) {

                        return room;

                    }


                    const activeRound =
                        Number(
                            room.currentRound
                        );


                    if (
                        activeRound !==
                        roundIndex
                    ) {

                        return room;

                    }


                    const usedAnswers =
                        room.usedAnswers ||
                        {};


                    const roundAnswers =
                        usedAnswers[
                            activeRound
                        ] ||
                        {};


                    /*
                       ANSWER ALREADY USED
                    */

                    if (
                        roundAnswers[
                            answerKey
                        ] ||
                        roundAnswers[
                            answer
                        ]
                    ) {

                        return room;

                    }


                    /*
                       CHECK PLAYER
                    */

                    const player =
                        room.players?.[
                            currentUser.uid
                        ];


                    if (!player) {

                        return room;

                    }


                    /*
                       PLAYER TEMPORARILY LEFT?

                       Don't reject them just because
                       the UI was disconnected.

                       The player record remains.
                    */

                    if (
                        Number(
                            player.lastAnsweredRound
                        ) ===
                        activeRound
                    ) {

                        return room;

                    }


                    /*
                       ACCEPT ANSWER
                    */

                    if (!room.usedAnswers) {

                        room.usedAnswers =
                            {};

                    }


                    if (
                        !room.usedAnswers[
                            activeRound
                        ]
                    ) {

                        room.usedAnswers[
                            activeRound
                        ] =
                            {};

                    }


                    room.usedAnswers[
                        activeRound
                    ][
                        answerKey
                    ] =
                    {
                        uid:
                            currentUser.uid,

                        username:
                            player.username ||
                            "Player",

                        word: answer,

                        timestamp:
                            now

                    };


                    player.score =
                        (
                            Number(
                                player.score
                            ) ||
                            0
                        ) +
                        1;


                    player.lastAnsweredRound =
                        activeRound;


                    player.lastAnswer =
                        answer;


                    player.leftGame =
                        false;


                    return room;

                }
            );


        if (
            !result.committed
        ) {

            answerInput.disabled =
                false;

            submitAnswerButton.disabled =
                false;


            answerStatus.textContent =
                "FAILED. TRY AGAIN.";

            return;

        }


        const updatedRoom =
            result.snapshot.val();


        const updatedPlayer =
            updatedRoom.players?.[
                currentUser.uid
            ];


        const accepted =
            Number(
                updatedPlayer?.lastAnsweredRound
            ) ===
            roundIndex;


        if (accepted) {

            submittedRound =
                roundIndex;


            answerStatus.textContent = isKnownAnswer
                ? "✓ CORRECT! +1 POINT"
                : "✓ VERIFIED! +1 POINT";


            answerInput.disabled =
                true;

            submitAnswerButton.disabled =
                true;

        }

        else {

            answerInput.disabled =
                false;

            submitAnswerButton.disabled =
                false;


            const used =
                updatedRoom.usedAnswers?.[
                    roundIndex
                ]?.[
                    answerKey
                ] ||
                updatedRoom.usedAnswers?.[
                    roundIndex
                ]?.[
                    answer
                ];


            if (used) {

                answerStatus.textContent =
                    "WORD ALREADY USED. TRY ANOTHER.";

            }

            else {

                answerStatus.textContent =
                    "ROUND ENDED.";

            }

        }

    }

    catch (error) {

        console.error(
            "ANSWER ERROR:",
            error
        );


        answerInput.disabled =
            false;

        submitAnswerButton.disabled =
            false;


        answerStatus.textContent =
            "ERROR. TRY AGAIN.";

    }

}


/* =========================
   USED WORDS
========================= */

function renderUsedWords() {

    if (!currentRoom) {

        return;

    }


    const roundIndex =
        Number(
            currentRoom.currentRound ||
            0
        );


    const answers =
        currentRoom.usedAnswers?.[
            roundIndex
        ] ||
        {};


    const entries =
        Object.entries(
            answers
        );


    usedWordCount.textContent =
        entries.length;


    usedWords.innerHTML =
        "";


    if (
        entries.length === 0
    ) {

        const empty =
            document.createElement(
                "div"
            );


        empty.className =
            "empty-words";


        empty.textContent =
            "No words submitted yet.";


        usedWords.appendChild(
            empty
        );

        return;

    }


    entries
        .sort(
            function (
                a,
                b
            ) {

                return (
                    Number(
                        a[1].timestamp
                    ) -
                    Number(
                        b[1].timestamp
                    )
                );

            }
        )
        .forEach(
            function ([word, data]) {

                const element =
                    document.createElement(
                        "div"
                    );


                element.className =
                    "used-word";


                element.textContent =
                    data?.word || word;


                usedWords.appendChild(
                    element
                );

            }
        );

}


/* =========================
   SCOREBOARD
========================= */

function renderScoreboard() {

    if (!currentRoom) {

        return;

    }


    const players =
        currentRoom.players ||
        {};


    const entries =
        Object.entries(
            players
        )
        .filter(
            function ([, player]) {

                return !player.leftGame;

            }
        )
        .sort(
            function (a, b) {

                const scoreA =
                    Number(
                        a[1].score ||
                        0
                    );


                const scoreB =
                    Number(
                        b[1].score ||
                        0
                    );


                return (
                    scoreB -
                    scoreA
                );

            }
        );


    scoreboard.innerHTML =
        "";


    entries.forEach(
        function (
            [uid, player],
            index
        ) {

            const playerElement =
                document.createElement(
                    "div"
                );


            playerElement.className =
                "scoreboard-player";


            if (
                uid ===
                currentUser.uid
            ) {

                playerElement.classList.add(
                    "you"
                );

            }


            const name =
                document.createElement(
                    "span"
                );


            name.className =
                "scoreboard-name";


            name.textContent =
                `${index + 1}. ${
                    player.username ||
                    "Player"
                }${
                    uid === currentUser.uid
                        ? " (YOU)"
                        : ""
                }`;


            const score =
                document.createElement(
                    "span"
                );


            score.className =
                "scoreboard-score";


            score.textContent =
                `${Number(
                    player.score ||
                    0
                )} PTS`;


            playerElement.appendChild(
                name
            );


            playerElement.appendChild(
                score
            );


            scoreboard.appendChild(
                playerElement
            );

        }
    );

}


/* =========================
   ROUND TRANSITION
========================= */

async function transitionToRoundResult() {

    if (
        transitionStarted
    ) {

        return;

    }


    transitionStarted =
        true;


    try {

        const roomRef =
            ref(
                database,
                `lastWordRooms/${roomCode}`
            );


        await runTransaction(
            roomRef,
            function (room) {

                if (!room) {

                    return room;

                }


                if (
                    room.status !==
                    "playing"
                ) {

                    return room;

                }


                const now =
                    Date.now();


                const startTime =
                    Number(
                        room.roundStartAt
                    );


                if (
                    now <
                    startTime +
                    ROUND_DURATION
                ) {

                    return room;

                }


                room.status =
                    "roundResult";


                room.roundResultAt =
                    now;


                return room;

            }
        );

    }

    catch (error) {

        console.error(
            "ROUND TRANSITION ERROR:",
            error
        );

    }

}


/* =========================
   SHOW ROUND RESULT
========================= */

function showRoundResult() {

    if (timerInterval) {

        clearInterval(
            timerInterval
        );


        timerInterval =
            null;

    }


    answerInput.disabled =
        true;


    submitAnswerButton.disabled =
        true;


    roundResult.classList.remove(
        "hidden"
    );


    roundResultSmall.textContent =
        `ROUND ${
            Number(
                currentRoom.currentRound
            ) + 1
        } COMPLETE`;


    roundResultTitle.textContent =
        "TIME'S UP!";


    roundResultDescription.textContent =
        "Get ready for the next category.";


    updateResultCountdown();

}


/* =========================
   RESULT COUNTDOWN
========================= */

function updateResultCountdown() {

    if (
        !currentRoom ||
        currentRoom.status !==
        "roundResult"
    ) {

        return;

    }


    const resultStart =
        Number(
            currentRoom.roundResultAt
        );


    const elapsed =
        Date.now() -
        resultStart;


    const remaining =
        Math.max(
            0,
            RESULT_DURATION -
            elapsed
        );


    const seconds =
        Math.ceil(
            remaining / 1000
        );


    nextRoundTimer.textContent =
        seconds;


    if (
        remaining <= 0
    ) {

        moveToNextRound();

    }

    else {

        requestAnimationFrame(
            updateResultCountdown
        );

    }

}


/* =========================
   NEXT ROUND
========================= */

async function moveToNextRound() {

    if (
        resultTransitionStarted
    ) {

        return;

    }


    resultTransitionStarted =
        true;


    try {

        const roomRef =
            ref(
                database,
                `lastWordRooms/${roomCode}`
            );


        await runTransaction(
            roomRef,
            function (room) {

                if (!room) {

                    return room;

                }


                if (
                    room.status !==
                    "roundResult"
                ) {

                    return room;

                }


                const now =
                    Date.now();


                if (
                    now <
                    Number(
                        room.roundResultAt
                    ) +
                    RESULT_DURATION
                ) {

                    return room;

                }


                const currentRound =
                    Number(
                        room.currentRound
                    );


                /*
                   GAME FINISHED
                */

                if (
                    currentRound >=
                    TOTAL_ROUNDS - 1
                ) {

                    room.status =
                        "finished";


                    room.finishedAt =
                        now;


                    return room;

                }


                /*
                   NEXT ROUND
                */

                room.currentRound =
                    currentRound + 1;


                room.status =
                    "playing";


                room.roundStartAt =
                    now;


                /*
                   Update currentQuestion
                   for easier Firebase inspection.

                   The actual game still reads
                   questions[currentRound].
                */

                if (
                    room.questions &&
                    room.questions[
                        currentRound + 1
                    ]
                ) {

                    room.currentQuestion =
                        room.questions[
                            currentRound + 1
                        ];

                }


                return room;

            }
        );

    }

    catch (error) {

        console.error(
            "NEXT ROUND ERROR:",
            error
        );

    }

    finally {

        resultTransitionStarted =
            false;

        transitionStarted =
            false;

    }

}


/* =========================
   FINAL RESULT
========================= */

function showFinalResult() {

    if (timerInterval) {

        clearInterval(
            timerInterval
        );


        timerInterval =
            null;

    }


    roundResult.classList.add(
        "hidden"
    );


    finalResult.classList.remove(
        "hidden"
    );


    calculateFinalResults();

}


/* =========================
   CALCULATE FINAL RESULTS
========================= */

async function calculateFinalResults() {

    if (
        finalResultsStarted
    ) {

        renderFinalLeaderboard();

        return;

    }


    finalResultsStarted =
        true;


    try {

        const roomRef =
            ref(
                database,
                `lastWordRooms/${roomCode}`
            );


        const result =
            await runTransaction(
                roomRef,
                function (room) {

                    if (!room) {

                        return room;

                    }


                    if (
                        room.rewardsCalculated
                    ) {

                        return room;

                    }


                    const players =
                        room.players ||
                        {};


                    const entries =
                        Object.entries(
                            players
                        )
                        .filter(
                            function ([, player]) {

                                return !player.leftGame;

                            }
                        )
                        .map(
                            function ([uid, player]) {

                                return {

                                    uid,

                                    score:
                                        Number(
                                            player.score ||
                                            0
                                        )

                                };

                            }
                        )
                        .sort(
                            function (a, b) {

                                return (
                                    b.score -
                                    a.score
                                );

                            }
                        );


                    /*
                       COUNT SAME SCORES
                    */

                    const scoreCount =
                        {};


                    entries.forEach(
                        function (player) {

                            scoreCount[
                                player.score
                            ] =
                                (
                                    scoreCount[
                                        player.score
                                    ] ||
                                    0
                                ) + 1;

                        }
                    );


                    /*
                       UNIQUE SCORES RECEIVE CP
                    */

                    entries.forEach(
                        function (
                            player,
                            index
                        ) {

                            const isTied =
                                scoreCount[
                                    player.score
                                ] > 1;


                            let reward =
                                0;


                            if (!isTied) {

                                if (
                                    index === 0
                                ) {

                                    reward =
                                        FIRST_REWARD;

                                }

                                else if (
                                    index === 1
                                ) {

                                    reward =
                                        SECOND_REWARD;

                                }

                                else if (
                                    index === 2
                                ) {

                                    reward =
                                        THIRD_REWARD;

                                }

                            }


                            players[
                                player.uid
                            ].finalRank =
                                index + 1;


                            players[
                                player.uid
                            ].finalReward =
                                reward;

                        }
                    );


                    room.rewardsCalculated =
                        true;


                    return room;

                }
            );


        /*
           Whether this browser is the first
           one to calculate results or not,
           refresh currentRoom afterward.
        */

        if (
            result.snapshot
        ) {

            currentRoom =
                result.snapshot.val();

        }


        if (
            result.committed
        ) {

            await distributeRewards();

        }

    }

    catch (error) {

        console.error(
            "FINAL RESULT ERROR:",
            error
        );

    }


    /*
       Refresh Firebase state so this
       browser sees finalRank/finalReward.
    */

    try {

        const roomRef =
            ref(
                database,
                `lastWordRooms/${roomCode}`
            );


        const snapshot =
            await get(roomRef);


        if (snapshot.exists()) {

            currentRoom =
                snapshot.val();


            currentPlayer =
                currentRoom.players?.[
                    currentUser.uid
                ];

        }

    }

    catch (error) {

        console.error(
            "FINAL REFRESH ERROR:",
            error
        );

    }


    renderFinalLeaderboard();

}


/* =========================
   DISTRIBUTE REWARDS
========================= */

async function distributeRewards() {

    try {

        const roomRef =
            ref(
                database,
                `lastWordRooms/${roomCode}`
            );


        const snapshot =
            await get(
                roomRef
            );


        if (!snapshot.exists()) {

            return;

        }


        const room =
            snapshot.val();


        if (
            room.rewardsDistributed
        ) {

            return;

        }


        /*
           Claim distribution lock.
        */

        const transaction =
            await runTransaction(
                roomRef,
                function (latestRoom) {

                    if (!latestRoom) {

                        return latestRoom;

                    }


                    if (
                        latestRoom.rewardsDistributed
                    ) {

                        return latestRoom;

                    }


                    latestRoom.rewardsDistributed =
                        true;


                    return latestRoom;

                }
            );


        if (
            !transaction.committed
        ) {

            return;

        }


        const players =
            room.players ||
            {};


        for (
            const [uid, player]
            of Object.entries(
                players
            )
        ) {

            const reward =
                Number(
                    player.finalReward ||
                    0
                );


            if (
                reward <= 0
            ) {

                continue;

            }


            const pointsRef =
                ref(
                    database,
                    `users/${uid}/chaosPoints`
                );


            await runTransaction(
                pointsRef,
                function (points) {

                    return (
                        Number(
                            points
                        ) ||
                        0
                    ) +
                    reward;

                }
            );

        }

    }

    catch (error) {

        console.error(
            "REWARD ERROR:",
            error
        );

    }

}


/* =========================
   FINAL LEADERBOARD
========================= */

function renderFinalLeaderboard() {

    if (!currentRoom) {

        return;

    }


    const players =
        currentRoom.players ||
        {};


    const entries =
        Object.entries(
            players
        )
        .filter(
            function ([, player]) {

                return !player.leftGame;

            }
        )
        .sort(
            function (a, b) {

                return (
                    Number(
                        a[1].finalRank
                    ) -
                    Number(
                        b[1].finalRank
                    )
                );

            }
        );


    finalLeaderboard.innerHTML =
        "";


    entries.forEach(
        function ([uid, player]) {

            const row =
                document.createElement(
                    "div"
                );


            row.className =
                "final-player";


            const rank =
                document.createElement(
                    "span"
                );


            rank.className =
                "final-rank";


            rank.textContent =
                `#${player.finalRank}`;


            const name =
                document.createElement(
                    "span"
                );


            name.className =
                "final-name";


            name.textContent =
                `${player.username || "Player"}${
                    uid === currentUser.uid
                        ? " (YOU)"
                        : ""
                }`;


            const score =
                document.createElement(
                    "span"
                );


            score.className =
                "final-score";


            score.textContent =
                `${Number(
                    player.score ||
                    0
                )} PTS`;


            row.appendChild(
                rank
            );


            row.appendChild(
                name
            );


            row.appendChild(
                score
            );


            finalLeaderboard.appendChild(
                row
            );

        }
    );


    /*
       Refresh our player reference
       from current Firebase state.
    */

    currentPlayer =
        currentRoom.players?.[
            currentUser.uid
        ];


    const myReward =
        Number(
            currentPlayer?.finalReward ||
            0
        );


    rewardAmount.textContent =
        `+${myReward} CP`;


    if (
        myReward > 0
    ) {

        finalIcon.textContent =
            "🏆";


        finalSmallTitle.textContent =
            "YOU WON CHAOS POINTS";


        finalTitle.textContent =
            "CONGRATULATIONS!";


        finalDescription.textContent =
            `You finished with ${
                currentPlayer.score ||
                0
            } points and earned ${
                myReward
            } CP.`;

    }

    else {

        finalIcon.textContent =
            "🎮";


        finalSmallTitle.textContent =
            "GAME COMPLETE";


        finalTitle.textContent =
            "BETTER LUCK NEXT TIME";


        finalDescription.textContent =
            `You finished with ${
                currentPlayer.score ||
                0
            } points.`;

    }

}


/* =========================
   DISCONNECTED
========================= */

function showDisconnected() {

    if (timerInterval) {

        clearInterval(
            timerInterval
        );


        timerInterval =
            null;

    }


    loadingCard.classList.remove(
        "hidden"
    );


    gameContent.classList.add(
        "hidden"
    );


    loadingText.textContent =
        "YOU ARE NO LONGER PART OF THIS GAME.";

}