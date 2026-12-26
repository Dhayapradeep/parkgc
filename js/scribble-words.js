/* =========================================================
   SKIBIDI SKETCH — SHARED WORD BANK & ANTI-REPEAT PICKER
   Single source of truth used by both slobby.js & scribble.js.
   Every word is unique across ALL difficulties (zero duplicates).
========================================================= */

const RAW_WORDS = {
    easy: [
        "apple", "banana", "cat", "dog", "sun", "moon", "star", "tree", "car", "boat",
        "fish", "bird", "hat", "shoe", "house", "clock", "book", "door", "eye", "smile",
        "ball", "cake", "cup", "bed", "chair", "table", "fork", "spoon", "duck", "frog",
        "egg", "milk", "pizza", "cookie", "cloud", "rain", "snow", "heart", "flower", "leaf",
        "key", "ring", "sock", "shirt", "pants", "box", "bell", "drum", "flag", "kite",
        "baby", "hand", "nose", "ear", "foot", "bone", "coin", "road", "ship", "tent",
        "bus", "train", "plane", "sword", "crown", "lamp", "soap", "brush", "pencil", "pen",
        "orange", "watermelon", "grapes", "carrot", "tomato", "mushroom", "ice", "fire", "rainbow", "glasses",
        "bicycle", "motorcycle", "truck", "taxi", "rocket", "balloon", "umbrella", "camera", "phone", "gift",
        "candle", "guitar", "drumstick", "starfish", "butterfly", "snail", "bee", "turtle", "ant", "bat",
        "bear", "bowl", "bread", "broom", "bucket", "button", "candy", "cap", "comb", "couch",
        "crab", "crayon", "cupcake", "desk", "diamond", "dice", "doll", "donut", "dress", "envelope",
        "fan", "feather", "fence", "finger", "forklift", "fries", "glass", "globe", "glove", "goat",
        "goldfish", "grass", "hammer", "horse", "ice cream", "jar", "jelly", "kite string", "knife", "ladder",
        "lemon", "lips", "lock", "lollipop", "magnet", "mango", "map", "mask", "mirror", "mouse",
        "mug", "nail", "necklace", "nest", "onion", "owl", "pan", "paper", "pear", "pie",
        "pig", "pillow", "pineapple", "plate", "pocket", "pool", "pot", "potato", "pumpkin", "purse",
        "queen", "radio", "rat", "ribbon", "rock", "roof", "rope", "rose", "rug", "ruler",
        "salt", "scarf", "scissors", "seal", "seed", "shark", "sheep", "shell", "sink", "skirt",
        "snake", "snowman", "sofa", "soup", "spider", "stairs", "stamp", "stick", "stool", "strawberry",
        "swing", "teacup", "teapot", "teeth", "tentacle", "thumb", "tiger", "toast", "tooth", "toothbrush",
        "towel", "toy", "trash can", "tray", "tuba", "tulip", "van", "vase", "wall", "watch",
        "wave", "wheel", "window", "wing", "wolf", "worm", "zipper", "zebra"
    ],

    medium: [
        "castle", "bridge", "monkey", "rabbit", "lion", "panda", "elephant", "giraffe", "dolphin", "whale",
        "octopus", "penguin", "kangaroo", "koala", "volcano", "island", "desert", "forest", "mountain", "tornado",
        "anchor", "compass", "shield", "helmet", "trophy", "medal", "ticket", "laptop", "robot", "alien",
        "ghost", "wizard", "pirate", "ninja", "cowboy", "doctor", "chef", "artist", "clown", "zombie",
        "vampire", "dragon", "sandwich", "burger", "popcorn", "pancake", "waffle", "sushi", "taco", "burrito",
        "keyboard", "speaker", "battery", "fireworks", "telescope", "microscope", "skateboard", "surfboard", "parachute", "fishing rod",
        "shopping cart", "mailbox", "traffic light", "stop sign", "street lamp", "campfire", "sandcastle", "lighthouse", "windmill", "waterfall",
        "fountain", "swimming pool", "treehouse", "playground", "basketball", "football", "tennis racket", "baseball bat", "bowling ball", "golf club",
        "roller skates", "drum set", "microphone", "accordion", "airplane", "ambulance", "aquarium", "archery", "astronaut", "avocado",
        "backpack", "bagel", "bakery", "ballet", "bamboo", "banjo", "barbecue", "barn", "baseball", "bathtub",
        "beach ball", "beaver", "beehive", "binoculars", "blender", "blimp", "blueberry", "bonsai", "boomerang", "bowling",
        "boxing glove", "bracelet", "broccoli", "bulldog", "bulldozer", "bunk bed", "cactus", "calendar", "camel", "canoe",
        "canyon", "cape", "caravan", "carousel", "caterpillar", "cauldron", "cave", "cello", "cereal", "chainsaw",
        "cheetah", "cherry", "chessboard", "chicken", "chimney", "chocolate", "circus", "clipboard", "coconut", "coffee mug",
        "compass rose", "confetti", "controller", "corkscrew", "cornfield", "crane", "crocodile", "croissant", "crossbow", "crystal ball",
        "cupboard", "curtain", "dandelion", "dartboard", "deer", "dentist", "detective", "dinosaur", "disco ball", "diver",
        "domino", "doorbell", "earbuds", "easel", "eclipse", "eggplant", "escalator", "espresso", "eyebrow", "fairy",
        "farmer", "faucet", "fern", "ferry", "fire truck", "fireplace", "flashlight", "flamingo", "flute", "folder",
        "freezer", "fridge", "frying pan", "funnel", "garage", "garden", "gargoyle", "garlic", "geyser", "glacier",
        "goggles", "gong", "gorilla", "greenhouse", "grenade", "hammock", "hamster", "handcuffs", "harp", "headphones",
        "hedgehog", "helicopter", "hippo", "hockey stick", "honeycomb", "hot dog", "hourglass", "hummingbird", "igloo", "iron"
    ],

    hard: [
        "rollercoaster", "ferris wheel", "haunted house", "cotton candy", "bumper cars", "labyrinth", "black hole", "supernova", "satellite", "submarine",
        "hovercraft", "monorail", "time machine", "teleporter", "treasure chest", "booby trap", "catapult", "trebuchet", "constellation", "hieroglyph",
        "chameleon", "platypus", "armadillo", "porcupine", "jellyfish", "carnival", "fire hydrant", "wind turbine", "quicksand", "avalanche",
        "meteorite", "abusement park", "straightjacket", "tightrope", "trapeze", "unicycle", "stilts", "fire eater", "jack-o-lantern", "scarecrow",
        "pinata", "kaleidoscope", "pendulum", "pirate ship", "desert island", "treasure map", "secret tunnel", "space station", "alien spaceship", "lunar eclipse",
        "solar eclipse", "shooting star", "camping tent", "haunted castle", "snow mountain", "tropical island", "underwater city", "coral reef", "shipwreck", "lighthouse keeper",
        "hot air balloon", "paragliding", "ice skating", "rock climbing", "mountain climbing", "horse riding", "surfing", "scuba diving", "skydiving", "fishing boat",
        "beach volleyball", "snowball fight", "birthday party", "wedding cake", "christmas tree", "halloween party", "school bus", "traffic jam", "construction site", "train station",
        "airport runway", "city skyline", "farm house", "windy beach", "rainy day", "snowy village", "desert oasis", "jungle temple", "medieval castle", "robot factory",
        "acorn squash", "air hockey", "albatross", "alchemy", "alligator", "amusement ride", "anteater", "anvil", "archaeologist", "arm wrestling",
        "aurora borealis", "bagpipes", "bald eagle", "banana split", "barbershop", "basket weaving", "beekeeping", "blacksmith", "blindfold", "bloodhound",
        "boardwalk", "bobsled", "bonsai tree", "bookcase", "bottle flip", "brainstorm", "breakdance", "bubble bath", "bungee jump", "butterfly net",
        "calligraphy", "camcorder", "camping stove", "cannonball", "capybara", "card trick", "carwash", "cathedral", "chandelier", "chariot",
        "cheese grater", "cherry blossom", "chicken coop", "chocolate fountain", "cliff diving", "cloak", "clock tower", "cobweb", "cockatoo", "coconut tree",
        "coffee grinder", "comet", "conveyor belt", "cookie jar", "corkboard", "corn maze", "cowbell", "crosswalk", "cruise ship", "cuckoo clock",
        "cupcake tower", "curtain call", "cyclone", "dandelion wish", "daydream", "deep sea diver", "demolition", "desert canyon", "doghouse", "double decker",
        "drawbridge", "dreamcatcher", "drive-in movie", "dungeon", "echo chamber", "egg timer", "electric eel", "elevator shaft", "emergency exit", "empty wallet",
        "escape room", "excavator", "fairy tale", "falling dominoes", "family portrait", "feather duster", "fencing match", "fire alarm", "firefly jar", "fireworks show",
        "fishing pier", "flamingo float", "floating lantern", "flower bouquet", "flying carpet", "fortune cookie", "fossil dig", "frozen lake", "full moon", "garbage truck"
    ]
};

// Deduplicate strictly across easy -> medium -> hard so zero word ever appears twice
const seenWords = new Set();
function dedupeTier(list) {
    const out = [];
    for (const raw of list) {
        const clean = String(raw || "").trim().toLowerCase();
        if (!clean || seenWords.has(clean)) continue;
        seenWords.add(clean);
        out.push(clean);
    }
    return out;
}

export const SCRIBBLE_WORDS = {
    easy: dedupeTier(RAW_WORDS.easy),
    medium: dedupeTier(RAW_WORDS.medium),
    hard: dedupeTier(RAW_WORDS.hard)
};

const RECENT_WORDS_KEY = "scribbleRecentWords";
const MAX_RECENT_WORDS = 300;

function loadRecentWords() {
    try {
        const parsed = JSON.parse(localStorage.getItem(RECENT_WORDS_KEY) || "[]");
        return Array.isArray(parsed) ? parsed.map((w) => String(w).toLowerCase()) : [];
    } catch {
        return [];
    }
}

export function rememberScribbleWords(words = []) {
    try {
        const existing = loadRecentWords();
        const incoming = words.map((w) => String(w || "").trim().toLowerCase()).filter(Boolean);
        const merged = [
            ...existing.filter((w) => !incoming.includes(w)),
            ...incoming
        ].slice(-MAX_RECENT_WORDS);
        localStorage.setItem(RECENT_WORDS_KEY, JSON.stringify(merged));
    } catch {
        // Ignore storage errors (private mode, quota)
    }
}

function normalizeUsedSet(usedInGame) {
    const set = new Set();
    if (!usedInGame) return set;
    const items = Array.isArray(usedInGame)
        ? usedInGame
        : (typeof usedInGame === "object" ? Object.values(usedInGame) : []);
    for (const item of items) {
        if (typeof item === "string") set.add(item.trim().toLowerCase());
    }
    return set;
}

function pickFromTier(tierList, usedSet, recentSet, excludeSet) {
    // Priority 1: not used in current game AND not recently played across games
    let pool = tierList.filter((w) => !usedSet.has(w) && !recentSet.has(w) && !excludeSet.has(w));
    // Priority 2: not used in current game
    if (!pool.length) {
        pool = tierList.filter((w) => !usedSet.has(w) && !excludeSet.has(w));
    }
    // Priority 3: any word not in this exact trio
    if (!pool.length) {
        pool = tierList.filter((w) => !excludeSet.has(w));
    }
    return pool[Math.floor(Math.random() * pool.length)] || tierList[0];
}

/**
 * Picks 3 unique words (easy, medium, hard) avoiding both:
 * 1. Words already offered/used in the current room (`usedInGame`)
 * 2. Words recently shown in prior games on this browser (`localStorage`)
 */
export function pickThreeScribbleWords(usedInGame = []) {
    const usedSet = normalizeUsedSet(usedInGame);
    const recentSet = new Set(loadRecentWords());
    const excludeSet = new Set();

    const easy = pickFromTier(SCRIBBLE_WORDS.easy, usedSet, recentSet, excludeSet);
    excludeSet.add(easy);

    const medium = pickFromTier(SCRIBBLE_WORDS.medium, usedSet, recentSet, excludeSet);
    excludeSet.add(medium);

    const hard = pickFromTier(SCRIBBLE_WORDS.hard, usedSet, recentSet, excludeSet);

    const trio = [easy, medium, hard];
    rememberScribbleWords(trio);
    return trio;
}
