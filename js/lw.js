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

const CATEGORY_STRICT_PATTERNS = {
    "animals": /\b(animal|mammal|bird|fish|reptile|amphibian|insect|arachnid|rodent|primate|feline|canine|marsupial|species of|genus of|wildlife|vertebrate|invertebrate|carnivore|herbivore|omnivore|dinosaur|beetle|spider|butterfly|shark|whale|dolphin|snake|lizard|turtle|frog|breed of dog|breed of cat)\b/i,
    "sea creatures": /\b(marine|ocean|sea\s+(?:animal|creature|mammal|snail|slug|urchin|cucumber|horse|star|lion|turtle|snake|otter|sponge)|species of\s+(?:fish|shark|ray|crab|lobster|shrimp|whale|dolphin|octopus|squid|jellyfish|coral|seal)|cephalopod|crustacean|cetacean|pinniped|bivalve|mollus[ck]|reef fish)\b/i,
    "fruits": /\b(edible fruit|species of fruit|citrus fruit|berry|tropical fruit|stone fruit|drupe|pome|melon|fruit of|cultivar of|edible berry)\b/i,
    "vegetables": /\b(vegetable|root vegetable|leafy vegetable|edible root|edible tuber|edible stem|edible bulb|culinary vegetable|gourd|squash|brassica|legume|cultivar of cabbage)\b/i,
    "food": /\b(dish|cuisine|meal|snack|dessert|cake|bread|pastry|soup|stew|salad|sauce|cheese|pasta|noodle|rice dish|curry|pizza|sandwich|confection|candy|chocolate|cookie|biscuit|pie|tart|meat|sausage|seafood|edible|beverage|drink|bread|porridge|flatbread)\b/i,
    "flowers": /\b(flowering plant|species of flowering|flower|blossom|ornamental plant|perennial plant|genus of flowering|lily|rose|orchid|daisy|herbaceous perennial)\b/i,
    "nature": /\b(natural phenomenon|river|mountain|forest|desert|ocean|sea|lake|waterfall|volcano|glacier|canyon|island|valley|meadow|tree|plant|mineral|rock|weather|storm|ecosystem|biome|geolog|meteorolog|landscape|landform)\b/i,
    "countries": /\b(country in|sovereign state|nation in|republic in|kingdom in|island country|landlocked country|principality|emirate|sultanate|federation in)\b/i,
    "cities": /\b(capital and largest city|capital of|city in|major city|municipality in|metropolis|largest city of|port city|coastal city|urban area)\b/i,
    "actors": /\b(actor|actress|film actor|television actor|stage actor|comedian)\b/i,
    "famous people": /\b(actor|actress|singer|musician|rapper|songwriter|athlete|footballer|cricketer|basketball player|tennis player|politician|president|prime minister|scientist|physicist|inventor|author|writer|artist|painter|director|entrepreneur|billionaire|activist|monarch|philosopher)\b/i,
    "historical figures": /\b(emperor|king of|queen of|pharaoh|sultan|czar|tsar|monarch|general|commander|statesman|revolutionary|philosopher|scientist|inventor|explorer|president|ancient|century|ruler|conqueror|reformer|warrior|playwright|historian)\b/i,
    "brands": /\b(brand|company|corporation|manufacturer|retailer|multinational|fashion house|clothing company|consumer electronics|trademark|footwear company|luxury goods|sportswear|automotive manufacturer)\b/i,
    "car brands": /\b(automobile|automotive|car manufacturer|automaker|vehicle manufacturer|marque|motor company|sports car manufacturer|electric vehicle|motorcycle manufacturer)\b/i,
    "food brands": /\b(food company|snack|beverage|soft drink|fast food|restaurant chain|coffeehouse|confectionery|chocolate|cereal|brewery|dairy|ice cream|bakery|food brand|condiment)\b/i,
    "cartoon characters": /\b(fictional character|animated|cartoon|comic strip|comic book character|tv series character|television character|anime character|manga character|mascot)\b/i,
    "disney characters": /\b(disney|pixar|walt disney)\b/i,
    "mythological characters": /\b(mytholog|deity|god of|goddess of|titan|demigod|nymph|mythical creature|legendary figure|folklore|greek god|roman god|norse god|egyptian god|hindu deity|epic hero)\b/i,
    "hollywood movies": /\b(film|movie)\b/i,
    "tv shows": /\b(television series|tv series|sitcom|animated series|television drama|television show|web series|miniseries|soap opera|reality television|anime series)\b/i,
    "video games": /\b(video game|arcade game|action game|role-playing game|rpg|platform game|shooter game|fighting game|strategy game|survival game|racing game|puzzle game|simulation game|sandbox game|multiplayer online)\b/i,
    "languages": /\b(language|dialect|constructed language|sign language|official language|programming language|language family|mother tongue|spoken in)\b/i,
    "professions": /\b(profession|occupation|job|career|person who|skilled worker|licensed|practitioner|specialist who|tradesperson|craftsperson|engineer|physician|doctor|nurse|teacher|lawyer|chef|pilot|architect|accountant|artist)\b/i,
    "science": /\b(scientific|physics|chemistry|biology|astronomy|geology|chemical element|atomic|molecule|subatomic|biological|physical quantity|law of|theory of|unit of|organelle|cell|dna|rna|planet|galaxy|star|mineral|ecosystem|reaction|force)\b/i,
    "sports": /\b(sport|athletic|olympic sport|team sport|ball game|combat sport|martial art|racquet sport|water sport|winter sport|track and field|racing sport|indoor game|bat-and-ball)\b/i,
    "vehicles": /\b(vehicle|aircraft|airplane|watercraft|vessel|ship|boat|automobile|truck|bus|train|locomotive|motorcycle|bicycle|scooter|helicopter|submarine|spacecraft|rocket|wheeled|motorized transport|conveyance)\b/i,
    "household items": /\b(household|kitchen utensil|home appliance|piece of furniture|cleaning tool|tableware|cookware|bedding|domestic|fixture|container used|utensil|lamp|furniture|cutlery)\b/i,
    "objects": /\b(object|tool|device|instrument|implement|container|furniture|artifact|machine|hardware|apparatus|utensil|weapon|equipment|physical object)\b/i,
    "wearables": /\b(clothing|garment|apparel|footwear|headgear|headwear|accessory|jewelry|jewellery|worn on|outerwear|underwear|shoe|boot|hat|shirt|trousers|dress|jacket|coat|watch)\b/i,
    "musical instruments": /\b(musical instrument|string instrument|woodwind|brass instrument|percussion instrument|keyboard instrument|wind instrument|instrument played|plucked|bowed)\b/i,
    "superheroes": /\b(superhero|superheroine|marvel comics|dc comics|avengers|justice league|x-men|comic book character|fictional superhero)\b/i,
    "anime": /\b(anime|manga|japanese animated|japanese television series|shōnen|shonen|seinen|studio ghibli|animated film|light novel)\b/i,
    "drinks": /\b(drink|beverage|liquid|cocktail|mocktail|juice|tea|coffee|soft drink|soda|milkshake|smoothie|brewed|fermented|refreshment|alcoholic)\b/i,
    "desserts": /\b(dessert|sweet|pastry|cake|pie|tart|pudding|ice cream|confection|custard|cookie|mousse|candy|sweet dish|baked good|frozen dessert)\b/i,
    "birds": /\b(bird|avian|species of bird|passerine|raptor|waterfowl|seabird|songbird|flightless bird|owl|eagle|duck|parrot|penguin|flamingo)\b/i,
    "trees": /\b(tree|deciduous|evergreen|conifer|species of tree|hardwood|palm tree|flowering tree|genus of trees|woody plant|forest tree)\b/i,
    "board games": /\b(board game|tabletop game|strategy game|dice game|tile-based|abstract strategy|party game|family game|classic game)\b/i,
    "school subjects": /\b(academic discipline|branch of|study of|field of study|subject|science of|mathematics|social science|humanities|language|curriculum)\b/i,
    "body parts": /\b(anatomical|anatomy|body part|organ|limb|bone|joint|muscle|tissue|part of the body|human body|skeletal|sensory)\b/i,
    "colors": /\b(color|colour|shade of|hue|tint|pigment|visible spectrum|primary color|secondary color|web color|color between)\b/i,
    "books": /\b(novel|book|novella|written by|authored by|literary work|fantasy series|memoir|biography|poem|epic|children's book|bestseller)\b/i,
    "capitals": /\b(capital and largest city|capital of|capital city|administrative capital|seat of government|national capital)\b/i,
    "rivers": /\b(river|major river|longest river|tributary|flows through|waterway|drainage basin|estuary)\b/i,
    "mountains": /\b(mountain|mountain range|highest peak|volcano|stratovolcano|summit|elevation|peak in|massif|mount\s)\b/i,
    "spices and herbs": /\b(spice|herb|culinary herb|seasoning|flavoring|flavouring|aromatic|condiment|dried seed|bark|rhizome|pepper)\b/i,
    "apps and websites": /\b(app|application|mobile app|website|web platform|social media|software|messaging service|streaming service|online platform|search engine|browser|marketplace|e-commerce)\b/i,
    "programming languages": /\b(programming language|scripting language|markup language|query language|stylesheet language|compiled language|interpreted language|general-purpose programming|object-oriented|functional programming)\b/i,
    "tech companies": /\b(technology company|software company|semiconductor|electronics company|multinational technology|internet company|hardware|telecommunications|cloud computing|computer company)\b/i,
    "furniture": /\b(furniture|piece of furniture|seating|chair|table|bed|cabinet|sofa|desk|storage|wardrobe|stool|bench|upholstered)\b/i,
    "kitchen items": /\b(kitchen|cookware|bakeware|utensil|cutlery|appliance|tableware|cooking|food preparation|kettle|pan|pot|knife|spoon|bowl|blender)\b/i,
    "tools": /\b(tool|hand tool|power tool|cutting tool|carpentry|blacksmithing|gardening tool|measuring|fastener|wrench|hammer|saw|drill|pliers)\b/i,
    "sports teams": /\b(football club|soccer club|basketball team|cricket team|franchise|baseball team|professional club|sports club|athletic club|premier league|nba|ipl|nfl|la liga)\b/i,
    "cricketers": /\b(cricketer|cricket player|former cricketer|indian cricketer|australian cricketer|english cricketer|batsman|bowler|all-rounder|wicket-keeper)\b/i,
    "footballers": /\b(footballer|soccer player|association football|forward|midfielder|defender|goalkeeper|striker|winger)\b/i,
    "singers": /\b(singer|vocalist|songwriter|musician|rapper|recording artist|composer|pop star|playback singer|band)\b/i,
    "festivals": /\b(festival|holiday|celebration|religious festival|cultural festival|observance|feast day|new year|harvest festival)\b/i,
    "weather": /\b(weather|meteorolog|atmospheric|storm|precipitation|wind|cloud|cyclone|hurricane|tornado|rain|snow|fog|frost|climate)\b/i,
    "planets and space": /\b(planet|dwarf planet|moon of|natural satellite|galaxy|star|nebula|asteroid|comet|constellation|astronomical|celestial|black hole|solar system|exoplanet|quasar|pulsar)\b/i,
    "chemical elements": /\b(chemical element|atomic number|periodic table|noble gas|alkali metal|transition metal|halogen|metalloid|lanthanide|actinide|nonmetal|metal with)\b/i,
    "dinosaurs": /\b(dinosaur|theropod|sauropod|ceratopsian|ornithischian|extinct genus|mesozoic|jurassic|cretaceous|pterosaur|triassic|fossil)\b/i,
    "insects": /\b(insect|species of|beetle|butterfly|moth|ant|bee|wasp|fly|mosquito|grasshopper|cricket|cockroach|dragonfly|termite|bug|arthropod)\b/i,
    "gemstones": /\b(gemstone|mineral|precious stone|semi-precious|crystal|variety of quartz|variety of corundum|variety of beryl|organic gem|diamond|ruby|emerald|sapphire|pearl)\b/i,
    "currencies": /\b(currency|official currency|monetary unit|legal tender|banknote|iso 4217|coin|currency of)\b/i,
    "snacks": /\b(snack|finger food|savory snack|sweet snack|crisps|chips|cracker|biscuit|cookie|popcorn|candy|nut|fried snack|confection)\b/i,
    "fast food": /\b(fast food|sandwich|burger|pizza|taco|burrito|fried|wrap|kebab|nuggets|fries|hot dog|street food|takeaway|dish)\b/i,
    "breakfast foods": /\b(breakfast|morning meal|cereal|pastry|pancake|waffle|bread|egg|porridge|flatbread|south indian|dish|baked)\b/i,
    "accessories": /\b(accessory|fashion accessory|jewelry|jewellery|worn on|handbag|bag|wallet|watch|glasses|belt|scarf|hat|tie|ring|necklace|bracelet)\b/i,
    "shoes and footwear": /\b(footwear|shoe|boot|sandal|slipper|sneaker|athletic shoe|heel|loafer|clog|trainer|worn on the foot)\b/i,
    "modes of transport": /\b(vehicle|transport|transportation|aircraft|watercraft|vessel|rail|train|bus|car|ship|boat|bicycle|motorcycle|rocket|helicopter|transit)\b/i,
    "toys": /\b(toy|plaything|doll|game|action figure|construction toy|building block|board game|puzzle|spinning|children's toy)\b/i,
    "hobbies": /\b(hobby|pastime|recreational|craft|activity|sport|art form|leisure|practice of|collecting|gardening|cooking|baking|drawing|painting|writing)\b/i,
    "emotions": /\b(emotion|feeling|mood|emotional state|mental state|state of mind|affect|sentiment)\b/i,
    "villains": /\b(villain|supervillain|antagonist|fictional character|nemesis|evil|arch-enemy|dark lord|monster)\b/i,
    "places in a city": /\b(building|facility|institution|place|public|store|shop|venue|establishment|center|centre|structure|park|market|station)\b/i,
    "office supplies": /\b(stationery|office supply|office equipment|writing implement|paper|fastener|binder|folder|desk|cutting tool|adhesive|stapler|clip|pen|pencil)\b/i,
    "candy and chocolates": /\b(candy|chocolate|confection|confectionery|sweet|bar|brand of chocolate|sugar|gummy|lollipop|caramel|chewing gum|snack)\b/i,
    "cheese types": /\b(cheese|dairy|soft cheese|hard cheese|blue cheese|semi-soft|semi-hard|fresh cheese|aged cheese|milk|curd)\b/i,
    "farm animals": /\b(livestock|domesticated|farm|mammal|poultry|bird|bovine|equine|porcine|ovine|caprine|breed of|animal)\b/i,
    "indian foods": /\b(indian|dish|cuisine|bread|curry|flatbread|snack|sweet|dessert|street food|south indian|north indian|lentil|rice|fried|pastry|stew)\b/i
};

const BLOCKED_GENERIC_ANSWERS = new Set([
    "sex", "porn", "porno", "pornography", "nsfw", "xxx", "nude", "nudes",
    "boob", "boobs", "dick", "cock", "pussy", "ass", "fuck", "shit", "bitch",
    "game", "games", "video game", "video games", "movie", "movies", "film",
    "show", "shows", "tv show", "animal", "animals", "fruit", "fruits",
    "vegetable", "vegetables", "food", "foods", "brand", "brands", "car",
    "cars", "city", "cities", "country", "countries", "actor", "actors",
    "flower", "flowers", "nature", "object", "objects", "science", "sport",
    "sports", "vehicle", "vehicles", "language", "languages", "person",
    "people", "famous", "character", "cartoon", "disney", "item", "items",
    "thing", "stuff", "something", "nothing", "test", "hello", "yes", "no",
    "name", "word", "letter", "answer", "none", "idk", "ok", "okay"
]);

const DICTIONARY_PREFERRED_CATEGORIES = new Set([
    "animals", "sea creatures", "fruits", "vegetables", "food",
    "flowers", "professions", "sports", "vehicles", "household items",
    "objects", "wearables", "languages", "musical instruments", "drinks",
    "desserts", "birds", "trees", "body parts", "colors", "furniture",
    "kitchen items", "tools", "weather", "insects", "gemstones",
    "currencies", "snacks", "accessories", "shoes and footwear",
    "modes of transport", "toys", "hobbies", "emotions", "places in a city",
    "office supplies", "farm animals", "spices and herbs", "chemical elements"
]);

const PROTECTED_S_ENDINGS = new Set([
    "bus", "gas", "glass", "grass", "chess", "tennis", "paris", "mars",
    "venus", "iris", "lotus", "cactus", "octopus", "platypus", "albatross",
    "walrus", "hippopotamus", "cosmos", "chaos", "atlas", "texas", "canvas",
    "compass", "dress", "mattress", "hummus", "lapis", "ibis", "oasis",
    "cypress", "moss", "bass", "swiss", "loss", "boss", "cross", "class",
    "brass", "pass", "kiss", "miss", "mess", "less", "princess", "express",
    "fitness", "happiness", "witness", "bonus", "focus", "virus", "radius",
    "genius", "circus", "campus", "chorus", "citrus", "asparagus", "hibiscus",
    "eucalyptus", "pegasus", "zeus", "aries", "pisces", "aquarius",
    "shorts", "pants", "scissors", "glasses", "sunglasses", "headphones",
    "binoculars", "jeans", "trousers", "pajamas", "leggings", "tights",
    "earrings", "cufflinks", "bagpipes", "billiards", "darts", "aerobics",
    "athletics", "gymnastics", "physics", "mathematics", "economics",
    "ethics", "civics", "statistics", "electronics", "news", "series",
    "species", "lens", "walrus", "rhinos"
]);

function getCanonicalStem(value) {
    let s = normalizeAnswerText(value).replace(/[-\s]+/g, "");
    if (!s || s.length <= 2) return s;

    // Strip any bogus repeated plural endings iteratively (e.g., kiwises -> kiwis -> kiwi, kiwiss -> kiwi)
    for (let pass = 0; pass < 3; pass++) {
        if (s.length <= 3 || PROTECTED_S_ENDINGS.has(s)) break;

        if (s.endsWith("ies") && s.length > 4 && !/[aeiou]ies$/.test(s)) {
            s = s.slice(0, -3) + "y";
            continue;
        }
        if (s.endsWith("sses") && s.length > 5) {
            s = s.slice(0, -2);
            continue;
        }
        if (/(ches|shes|xes|zes)$/.test(s) && s.length > 5) {
            s = s.slice(0, -2);
            continue;
        }
        if (s.endsWith("ses") && s.length > 4) {
            const minusEs = s.slice(0, -2);
            if (PROTECTED_S_ENDINGS.has(minusEs) || minusEs.endsWith("ss")) {
                s = minusEs;
            } else if (s.length > 5) {
                // Blocks fake "-ses" plurals like "kiwises" -> "kiwi", "catses" -> "cat", "mangoses" -> "mango"
                s = s.slice(0, -3);
            } else {
                s = s.slice(0, -1);
            }
            continue;
        }
        if (s.endsWith("oes") && s.length > 4) {
            s = s.slice(0, -2);
            continue;
        }
        if (s.endsWith("ss") && s.length > 3 && !PROTECTED_S_ENDINGS.has(s)) {
            // Blocks "kiwiss" -> "kiwi" while preserving "glass", "dress", "chess", etc.
            s = s.slice(0, -1);
            continue;
        }
        if (s.endsWith("s") && s.length > 3 && !/(ss|us|is|os)$/.test(s)) {
            s = s.slice(0, -1);
            continue;
        }
        break;
    }

    return s;
}

function isSameWordDuplicate(candidate, existingWord) {
    const a = normalizeAnswerText(candidate).replace(/[-\s]+/g, "");
    const b = normalizeAnswerText(existingWord).replace(/[-\s]+/g, "");
    if (!a || !b) return false;
    if (a === b) return true;

    const stemA = getCanonicalStem(a);
    const stemB = getCanonicalStem(b);
    if (stemA && stemB && stemA === stemB) return true;

    // Direct fake-plural suffix check: catches kiwi / kiwis / kiwises / kiwiss / kiwies / kiwiseses
    const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
    if (shorter.length >= 3 && longer.startsWith(shorter)) {
        const tail = longer.slice(shorter.length);
        if (/^(?:s+|e?s+|(?:e?s){1,3})$/.test(tail)) {
            return true;
        }
    }

    return false;
}

function findDuplicateInRound(roundAnswers, candidateAnswer, candidateKey) {
    if (!roundAnswers || typeof roundAnswers !== "object") return null;

    if (roundAnswers[candidateKey] || roundAnswers[candidateAnswer]) {
        return roundAnswers[candidateKey] || roundAnswers[candidateAnswer];
    }

    const candidateStem = getCanonicalStem(candidateAnswer);

    for (const [key, entry] of Object.entries(roundAnswers)) {
        if (!entry) continue;
        const usedWord = typeof entry === "object" ? (entry.word || key) : key;
        const usedStem = typeof entry === "object" && entry.stem ? entry.stem : getCanonicalStem(usedWord);

        if (candidateStem && usedStem && candidateStem === usedStem) {
            return entry;
        }

        if (isSameWordDuplicate(candidateAnswer, usedWord) || isSameWordDuplicate(candidateAnswer, key)) {
            return entry;
        }
    }

    return null;
}

function hasFakePluralSuffix(answer, bankAnswers) {
    const ansNoSep = normalizeAnswerText(answer).replace(/[-\s]+/g, "");
    if (!ansNoSep || ansNoSep.length < 4) return false;

    for (const item of bankAnswers || []) {
        const bankNoSep = normalizeAnswerText(item).replace(/[-\s]+/g, "");
        if (!bankNoSep || ansNoSep === bankNoSep) continue;

        if (ansNoSep.startsWith(bankNoSep)) {
            const tail = ansNoSep.slice(bankNoSep.length);
            // Reject fake double-plurals like "kiwises", "appleses", "kiwiss", "kiwies"
            if (/^(?:ses|s{2,}|(?:es){2,}|(?:e?s){2,})$/.test(tail)) {
                return true;
            }
        }
    }

    return false;
}

function stripDisambiguation(title) {
    return normalizeAnswerText(String(title || "").replace(/\s*\([^)]*\)\s*/g, " "));
}

function getDisambiguation(title) {
    const match = String(title || "").match(/\(([^)]+)\)/);
    return match ? match[1].toLowerCase() : "";
}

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

    variants.add(clean.replace(/[-\s]+/g, " "));
    variants.add(clean.replace(/[-\s]+/g, "-"));
    variants.add(clean.replace(/[-\s]+/g, ""));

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

function getBankAllowedForms(bankWord) {
    const clean = normalizeAnswerText(bankWord);
    const noSep = clean.replace(/[-\s]+/g, "");
    const forms = new Set([clean, noSep, clean.replace(/[-\s]+/g, " "), clean.replace(/[-\s]+/g, "-")]);

    // Only allow ONE legitimate singular/plural form of the bank word
    // (never allow kiwi -> kiwis -> kiwises!).
    if (noSep.length > 2) {
        if (noSep.endsWith("y") && !/[aeiou]y$/.test(noSep)) {
            forms.add(noSep.slice(0, -1) + "ies");
        } else if (/(s|x|z|ch|sh|o)$/.test(noSep) && !noSep.endsWith("ss")) {
            forms.add(noSep + "es");
            if (noSep.endsWith("o")) forms.add(noSep + "s");
        } else if (noSep.endsWith("ss")) {
            forms.add(noSep + "es");
        } else if (!noSep.endsWith("s")) {
            forms.add(noSep + "s");
        }

        // If bank entry itself is plural, allow its singular too
        if (noSep.endsWith("ies") && noSep.length > 4) {
            forms.add(noSep.slice(0, -3) + "y");
        } else if (/(ches|shes|xes|zes|sses|oes)$/.test(noSep) && noSep.length > 4) {
            forms.add(noSep.slice(0, -2));
        } else if (noSep.endsWith("s") && noSep.length > 3 && !/(ss|us|is|os)$/.test(noSep)) {
            forms.add(noSep.slice(0, -1));
        }
    }

    return forms;
}

function isBankMatch(answer, bankAnswers) {
    const playerClean = normalizeAnswerText(answer);
    const playerNoSep = playerClean.replace(/[-\s]+/g, "");

    for (const item of bankAnswers || []) {
        const allowed = getBankAllowedForms(item);
        if (allowed.has(playerClean) || allowed.has(playerNoSep)) {
            return true;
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
    if (BLOCKED_GENERIC_ANSWERS.has(clean)) return false;
    if (/^([a-z])\1+$/.test(clean.replace(/\s+/g, ""))) return false;
    return true;
}

function getFirstSentence(text) {
    const s = String(text || "").trim();
    if (!s) return "";
    const idx = s.search(/[.!?](\s|$)/);
    return idx === -1 ? s.slice(0, 220) : s.slice(0, idx + 1);
}

function textMatchesCategory(text, categoryKey) {
    const pattern = CATEGORY_STRICT_PATTERNS[categoryKey];
    if (!pattern) return false;
    return pattern.test(String(text || ""));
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

const WIKIPEDIA_ONLY_CATEGORIES = new Set([
    "hollywood movies", "tv shows", "video games", "disney characters",
    "cartoon characters", "actors", "famous people", "historical figures",
    "brands", "car brands", "food brands", "countries", "cities",
    "superheroes", "anime", "books", "capitals", "rivers", "mountains",
    "apps and websites", "tech companies", "sports teams", "cricketers",
    "footballers", "singers", "festivals", "villains", "candy and chocolates",
    "programming languages", "indian foods", "board games"
]);

async function checkDictionaryFallback(answer, categoryKey) {
    if (WIKIPEDIA_ONLY_CATEGORIES.has(categoryKey)) {
        return { matched: false, networkOk: true };
    }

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

    const ansNorm = normalizeAnswerText(answer);

    for (const entry of result.data) {
        const headword = normalizeAnswerText(entry?.word || "");
        if (headword !== ansNorm && !getWordVariants(ansNorm).has(headword)) {
            continue;
        }
        for (const meaning of entry?.meanings || []) {
            if (meaning?.partOfSpeech !== "noun") continue;
            const firstDefs = (meaning?.definitions || [])
                .slice(0, 3)
                .map((d) => d?.definition || "")
                .join(" ");
            if (firstDefs && textMatchesCategory(firstDefs, categoryKey)) {
                return { matched: true, networkOk: true };
            }
        }
    }

    return { matched: false, networkOk: true };
}

function isExactEntityTitle(pageTitle, answer) {
    const base = stripDisambiguation(pageTitle).replace(/[-\s]+/g, "");
    const ansNoSep = normalizeAnswerText(answer).replace(/[-\s]+/g, "");
    if (!base || !ansNoSep) return false;
    if (base === ansNoSep) return true;
    // Allow singular/plural exact match only
    const baseVariants = new Set([...getWordVariants(stripDisambiguation(pageTitle))].map((v) => v.replace(/[-\s]+/g, "")));
    return baseVariants.has(ansNoSep);
}

function checkWikipediaPageStrict(page, answer, categoryKey) {
    if (!page || page.type === "disambiguation") return false;
    if (!isExactEntityTitle(page.title, answer)) return false;

    const disambig = getDisambiguation(page.title);
    const description = String(page.description || "");
    const firstSentence = getFirstSentence(page.extract || "");

    // Special strict check for Hollywood Movies (avoid matching random articles containing "movie")
    if (categoryKey === "hollywood movies") {
        const isFilmDesc = /\b(film|movie)\b/i.test(description) || /\bfilm\b/i.test(disambig) || /\bis a\s+(?:19\d{2}|20\d{2}).*\bfilm\b/i.test(firstSentence);
        if (!isFilmDesc) return false;
        return /\b(american|hollywood|united states|english-language|animated|feature|disney|pixar|marvel|dc|warner|universal|paramount|sony|columbia|dreamworks|20th century)\b/i.test(`${description} ${firstSentence}`);
    }

    // Special strict check for Disney Characters (must actually mention Disney/Pixar in description or opening sentence)
    if (categoryKey === "disney characters") {
        const hasCharacter = /\b(character|protagonist|antagonist|princess|villain|hero|dog|duck|mouse|cat|lion|fictional)\b/i.test(`${description} ${firstSentence}`);
        const hasDisney = /\b(disney|pixar)\b/i.test(`${description} ${firstSentence}`);
        return hasCharacter && hasDisney;
    }

    // Check Wikidata short description + opening sentence + disambiguation tag ONLY
    const primaryContext = `${disambig} ${description} ${firstSentence}`;
    return textMatchesCategory(primaryContext, categoryKey);
}

async function checkWikipediaFallback(answer, category, categoryKey) {
    const encodedTitle = encodeURIComponent(answer.replace(/\s+/g, "_"));
    let networkOk = false;

    // 1. Direct summary lookup (strict exact title + Wikidata description + first sentence)
    const summaryRes = await fetchJsonWithTimeout(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodedTitle}`,
        {},
        3200
    );

    if (summaryRes.ok && summaryRes.data) {
        networkOk = true;
        if (checkWikipediaPageStrict(summaryRes.data, answer, categoryKey)) {
            return { matched: true, networkOk: true };
        }
    } else if (summaryRes.status === 404) {
        networkOk = true;
    }

    // 2. Category-scoped search: ONLY inspect candidates whose base title strictly equals the answer
    // (this stops "Sex in video games" from matching "sex"!)
    const searchQuery = encodeURIComponent(`${answer} ${category}`);
    const searchRes = await fetchJsonWithTimeout(
        `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${searchQuery}&srlimit=5&format=json&origin=*`,
        {},
        3200
    );

    if (searchRes.ok && searchRes.data?.query?.search) {
        networkOk = true;

        const exactMatches = searchRes.data.query.search.filter((item) =>
            isExactEntityTitle(item.title, answer)
        ).slice(0, 2);

        for (const item of exactMatches) {
            const candidateTitle = encodeURIComponent(String(item.title).replace(/\s+/g, "_"));
            const candSummary = await fetchJsonWithTimeout(
                `https://en.wikipedia.org/api/rest_v1/page/summary/${candidateTitle}`,
                {},
                2800
            );
            if (candSummary.ok && checkWikipediaPageStrict(candSummary.data, answer, categoryKey)) {
                return { matched: true, networkOk: true };
            }
        }
    }

    return { matched: false, networkOk };
}

async function validateAnswerOnline(category, requiredLetter, answer) {
    const categoryKey = normalizeAnswerText(category);

    if (BLOCKED_GENERIC_ANSWERS.has(normalizeAnswerText(answer))) {
        return { status: "invalid", source: "blocklist" };
    }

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

    // Tier 3: Strict CORS-enabled Dictionary + Wikipedia fallback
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
       CHECK IF ALREADY USED (INCLUDING PLURAL / FAKE -S / -SES / -ES VARIANTS)
       e.g. kiwi, kiwis, kiwises, kiwiss all count as the SAME word!
    */

    const existingRoundAnswers =
        currentRoom.usedAnswers?.[roundIndex] || {};

    if (
        findDuplicateInRound(existingRoundAnswers, answer, answerKey)
    ) {

        answerStatus.textContent =
            "WORD ALREADY USED. TRY ANOTHER.";

        return;

    }


    if (
        hasFakePluralSuffix(answer, question.answers || [])
    ) {

        answerStatus.textContent =
            "INVALID WORD VARIATION. TRY ANOTHER.";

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
                       ANSWER ALREADY USED (STRICT PLURAL / FAKE -S CHECK)
                    */

                    if (
                        findDuplicateInRound(roundAnswers, answer, answerKey)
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

                        stem: getCanonicalStem(answer),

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
                findDuplicateInRound(
                    updatedRoom.usedAnswers?.[roundIndex] || {},
                    answer,
                    answerKey
                );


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