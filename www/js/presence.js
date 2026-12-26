import {
    ref,
    onValue,
    onDisconnect,
    set,
    update,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

let activeUid = null;
let activeDatabase = null;
let unsubscribeConnected = null;
let unsubscribeOffset = null;
let heartbeatTimer = null;
let listenersAttached = false;

// Synchronized offset between local device clock and Firebase server clock
let serverTimeOffsetMs = 0;

function ensureServerTimeOffsetListener(database) {
    if (!database || unsubscribeOffset) return;
    try {
        const offsetRef = ref(database, ".info/serverTimeOffset");
        unsubscribeOffset = onValue(offsetRef, (snap) => {
            const val = Number(snap.val());
            if (Number.isFinite(val)) serverTimeOffsetMs = val;
        });
    } catch {
        // Ignore offset listener errors
    }
}

export function getServerNowMs() {
    return Date.now() + serverTimeOffsetMs;
}

/**
 * IMPORTANT (bandwidth fix):
 * Presence is stored at top-level `presence/{uid}` — NOT inside `users/{uid}`!
 * That way heartbeats are ~40 bytes and NEVER trigger re-downloads of
 * multi-MB profile pictures inside `/users`.
 */
function writeOnlineNow(isOnline = true) {
    if (!activeDatabase || !activeUid) return;
    const presenceRef = ref(activeDatabase, `presence/${activeUid}`);
    update(presenceRef, {
        online: isOnline,
        lastSeen: serverTimestamp()
    }).catch(() => {});
}

function handleVisibilityChange() {
    if (!activeUid) return;
    if (document.visibilityState === "visible") {
        writeOnlineNow(true);
    } else if (document.visibilityState === "hidden") {
        writeOnlineNow(false);
    }
}

function handleFocus() {
    if (!activeUid) return;
    writeOnlineNow(true);
}

function handlePageHide() {
    if (!activeUid) return;
    writeOnlineNow(false);
}

/**
 * Tracks a signed-in user's real-time online status and lastSeen timestamp
 * under `presence/{uid}` with server time sync, visibility/focus hooks,
 * and onDisconnect fallback.
 */
export function startPresenceTracking(database, uid) {
    if (!database || !uid) return;
    ensureServerTimeOffsetListener(database);

    if (activeUid === uid && activeDatabase === database && unsubscribeConnected) {
        return;
    }

    stopPresenceTracking();
    activeUid = uid;
    activeDatabase = database;

    const connectedRef = ref(database, ".info/connected");
    const onlineRef = ref(database, `presence/${uid}/online`);
    const lastSeenRef = ref(database, `presence/${uid}/lastSeen`);

    unsubscribeConnected = onValue(connectedRef, (snap) => {
        if (snap.val() !== true) return;

        try {
            onDisconnect(onlineRef).set(false);
            onDisconnect(lastSeenRef).set(serverTimestamp());

            if (document.visibilityState !== "hidden") {
                writeOnlineNow(true);
            }
        } catch (err) {
            console.warn("Presence setup failed:", err?.message || err);
        }
    });

    if (!listenersAttached) {
        document.addEventListener("visibilitychange", handleVisibilityChange);
        window.addEventListener("focus", handleFocus);
        window.addEventListener("pageshow", handleFocus);
        window.addEventListener("pagehide", handlePageHide);
        listenersAttached = true;
    }

    // Gentle 2-minute heartbeat (only while tab is visible) — tiny ~40B write on /presence/{uid}
    heartbeatTimer = setInterval(() => {
        if (document.visibilityState !== "visible") return;
        writeOnlineNow(true);
    }, 120000);
}

export function stopPresenceTracking() {
    if (unsubscribeConnected) {
        unsubscribeConnected();
        unsubscribeConnected = null;
    }
    if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
    }
    if (listenersAttached) {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
        window.removeEventListener("focus", handleFocus);
        window.removeEventListener("pageshow", handleFocus);
        window.removeEventListener("pagehide", handlePageHide);
        listenersAttached = false;
    }
    activeUid = null;
    activeDatabase = null;
}

export async function markUserOffline(database, uid) {
    if (!database || !uid) return;
    stopPresenceTracking();
    try {
        await set(ref(database, `presence/${uid}/online`), false);
        await set(ref(database, `presence/${uid}/lastSeen`), serverTimestamp());
    } catch (err) {
        console.warn("Failed to mark offline:", err?.message || err);
    }
}

// 3.5-minute staleness threshold (matches 2-minute visible heartbeat with buffer)
const ONLINE_STALE_MS = 3.5 * 60 * 1000;

export function isUserActiveNow(status) {
    if (!status || status.online !== true) return false;
    const last = Number(status.lastSeen || 0);
    if (!last) return false;
    return getServerNowMs() - last < ONLINE_STALE_MS;
}

export function formatLastSeen(timestamp) {
    const ts = Number(timestamp || 0);
    if (!ts) return "Offline";

    const diffMs = Math.max(0, getServerNowMs() - ts);
    const diffSec = Math.floor(diffMs / 1000);

    if (diffSec < 60) return "Last seen just now";

    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `Last seen ${diffMin}m ago`;

    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `Last seen ${diffHr}h ago`;

    const diffDays = Math.floor(diffHr / 24);
    if (diffDays === 1) return "Last seen yesterday";
    if (diffDays < 7) return `Last seen ${diffDays}d ago`;

    const date = new Date(ts);
    return `Last seen ${date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric"
    })}`;
}
