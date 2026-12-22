import {
    ref,
    onValue,
    onDisconnect,
    set,
    update,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

let activeUid = null;
let unsubscribeConnected = null;
let heartbeatTimer = null;

/**
 * Tracks a signed-in user's real-time online status and lastSeen timestamp
 * under `users/{uid}/presence` and `users/{uid}/lastSeen`.
 */
export function startPresenceTracking(database, uid) {
    if (!database || !uid) return;
    if (activeUid === uid && unsubscribeConnected) return;

    stopPresenceTracking();
    activeUid = uid;

    const connectedRef = ref(database, ".info/connected");
    const userRef = ref(database, `users/${uid}`);
    const onlineRef = ref(database, `users/${uid}/online`);
    const lastSeenRef = ref(database, `users/${uid}/lastSeen`);

    unsubscribeConnected = onValue(connectedRef, (snap) => {
        if (snap.val() !== true) return;

        try {
            onDisconnect(onlineRef).set(false);
            onDisconnect(lastSeenRef).set(serverTimestamp());

            update(userRef, {
                online: true,
                lastSeen: serverTimestamp()
            }).catch((err) => {
                console.warn("Presence update failed:", err?.message || err);
            });
        } catch (err) {
            console.warn("Presence setup failed:", err?.message || err);
        }
    });

    // Periodic heartbeat so stale tabs are clearly detected
    heartbeatTimer = setInterval(() => {
        if (document.visibilityState !== "visible") return;
        update(userRef, {
            online: true,
            lastSeen: serverTimestamp()
        }).catch(() => {});
    }, 60000);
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
    activeUid = null;
}

export async function markUserOffline(database, uid) {
    if (!database || !uid) return;
    stopPresenceTracking();
    try {
        await set(ref(database, `users/${uid}/online`), false);
        await set(ref(database, `users/${uid}/lastSeen`), serverTimestamp());
    } catch (err) {
        console.warn("Failed to mark offline:", err?.message || err);
    }
}

const ONLINE_STALE_MS = 3 * 60 * 1000;

export function isUserActiveNow(user) {
    if (!user || user.online !== true) return false;
    const last = Number(user.lastSeen || 0);
    if (!last) return true;
    return Date.now() - last < ONLINE_STALE_MS;
}

export function formatLastSeen(timestamp) {
    const ts = Number(timestamp || 0);
    if (!ts) return "Offline";

    const diffMs = Math.max(0, Date.now() - ts);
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
