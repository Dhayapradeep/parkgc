import {
    ref,
    get,
    onValue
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
    startPresenceTracking,
    isUserActiveNow,
    formatLastSeen
} from "./presence.js";


/* =========================
   FIREBASE AUTH
========================= */

const auth =
    getAuth(app);


/* =========================
   ELEMENTS
========================= */

const backButton =
    document.getElementById(
        "backButton"
    );


const leaderboardList =
    document.getElementById(
        "leaderboardList"
    );


const yourRankElement =
    document.getElementById(
        "yourRank"
    );


const yourChaosPointsElement =
    document.getElementById(
        "yourChaosPoints"
    );


const memberCountElement =
    document.getElementById(
        "memberCount"
    );

    const pfpModal =
    document.getElementById(
        "pfpModal"
    );

const pfpModalImage =
    document.getElementById(
        "pfpModalImage"
    );

const pfpModalName =
    document.getElementById(
        "pfpModalName"
    );

const closePfp =
    document.getElementById(
        "closePfp"
    );


/* =========================
   BACK TO DASHBOARD
========================= */

if (backButton) {

    backButton.addEventListener(
        "click",
        function () {

            window.location.href =
                "dashboard.html";

        }
    );

}


/* =========================
   CHECK AUTH
========================= */

let latestUsers = [];
let latestPresence = {};
let statusRefreshTimer = null;
let presenceListenerStarted = false;

onAuthStateChanged(
    auth,
    function (currentUser) {

        if (!currentUser) {

            window.location.href =
                "login.html";

            return;

        }


        startPresenceTracking(database, currentUser.uid);

        loadLeaderboard(
            currentUser.uid
        );

    }
);


/* =========================
   LOAD LEADERBOARD
========================= */

async function loadLeaderboard(
    currentUserId
) {

    const usersRef =
        ref(
            database,
            "users"
        );


    try {
        // One-time read of /users so heartbeats never re-download all profile pictures!
        const snapshot = await get(usersRef);

        if (!leaderboardList) {
            return;
        }

        leaderboardList.innerHTML = "";

        if (!snapshot.exists()) {
            leaderboardList.innerHTML = `
                <div class="empty-message">
                    NO MEMBERS HAVE ENTERED
                    THE CHAOS YET.
                </div>
            `;
            return;
        }

        const usersObject = snapshot.val();

        latestUsers = Object.entries(usersObject).map(function ([uid, user]) {
            return {
                uid: uid,
                username: user.username || "Unknown",
                badge: user.badge || "NEWBIE",
                profilePicture: user.profilePicture || null,
                chaosPoints: Number(user.chaosPoints) || 0,
                online: user.online === true,
                lastSeen: Number(user.lastSeen) || 0
            };
        });

        latestUsers.sort(function (a, b) {
            return b.chaosPoints - a.chaosPoints;
        });

        renderLeaderboardRows(currentUserId);

        // Live listener ONLY on tiny top-level /presence (~40 bytes/user)
        if (!presenceListenerStarted) {
            presenceListenerStarted = true;
            onValue(ref(database, "presence"), (snap) => {
                latestPresence = snap.exists() ? snap.val() : {};
                updateLeaderboardActivityBadges();
            });
        }

        if (!statusRefreshTimer) {
            statusRefreshTimer = setInterval(updateLeaderboardActivityBadges, 30000);
        }
    } catch (err) {
        console.error("Failed to load leaderboard:", err);
        if (leaderboardList) {
            leaderboardList.innerHTML = `
                <div class="empty-message">
                    UNABLE TO LOAD LEADERBOARD RIGHT NOW.
                </div>
            `;
        }
    }

}

function getEffectivePresence(uid, user) {
    const p = latestPresence?.[uid];
    if (p) return p;
    return { online: user?.online === true, lastSeen: Number(user?.lastSeen) || 0 };
}

function updateLeaderboardActivityBadges() {
    if (!leaderboardList) return;
    latestUsers.forEach((user) => {
        const el = leaderboardList.querySelector(`.player-activity[data-uid="${user.uid}"]`);
        if (!el) return;
        const pres = getEffectivePresence(user.uid, user);
        const activeNow = isUserActiveNow(pres);
        const label = activeNow ? "ACTIVE" : formatLastSeen(pres.lastSeen);
        el.className = `player-activity ${activeNow ? "is-active" : "is-inactive"}`;
        el.innerHTML = `<span class="activity-dot"></span>${escapeHTML(label)}`;
    });
}

function renderLeaderboardRows(currentUserId) {

            if (!leaderboardList) return;

            leaderboardList.innerHTML = "";

            const users = latestUsers;


            /* =========================
               MEMBER COUNT
            ========================= */

            if (memberCountElement) {

                memberCountElement.textContent =
                    `${users.length} MEMBERS`;

            }


            /* =========================
               FIND CURRENT USER
            ========================= */

            const currentUserIndex =
                users.findIndex(
                    function (user) {

                        return (
                            user.uid ===
                            currentUserId
                        );

                    }
                );


            if (
                currentUserIndex !== -1
            ) {

                const currentUser =
                    users[
                        currentUserIndex
                    ];


                if (yourRankElement) {

                    yourRankElement.textContent =
                        `#${currentUserIndex + 1}`;

                }


                if (
                    yourChaosPointsElement
                ) {

                    yourChaosPointsElement.textContent =
                        currentUser.chaosPoints;

                }

            }


            /* =========================
               DISPLAY USERS
            ========================= */

            users.forEach(
                function (
                    user,
                    index
                ) {

                    const rank =
                        index + 1;


                    const item =
                        document.createElement(
                            "div"
                        );


                    item.classList.add(
                        "leaderboard-item"
                    );


                    /* TOP 3 */

                    if (
                        rank === 1
                    ) {

                        item.classList.add(
                            "rank-1"
                        );

                    }


                    if (
                        rank === 2
                    ) {

                        item.classList.add(
                            "rank-2"
                        );

                    }


                    if (
                        rank === 3
                    ) {

                        item.classList.add(
                            "rank-3"
                        );

                    }


                    /* CURRENT USER */

                    if (
                        user.uid ===
                        currentUserId
                    ) {

                        item.classList.add(
                            "current-user"
                        );

                    }


                    /* =========================
                       MEDALS
                    ========================= */

                    let rankDisplay =
                        `#${rank}`;


                    if (
                        rank === 1
                    ) {

                        rankDisplay =
                            "🥇";

                    }

                    else if (
                        rank === 2
                    ) {

                        rankDisplay =
                            "🥈";

                    }

                    else if (
                        rank === 3
                    ) {

                        rankDisplay =
                            "🥉";

                    }


                    /* =========================
   CREATE CONTENT
========================= */

const pres = getEffectivePresence(user.uid, user);
const activeNow = isUserActiveNow(pres);
const activityLabel = activeNow
    ? "ACTIVE"
    : formatLastSeen(pres.lastSeen);

item.innerHTML =
    `
    <div class="rank-number">

        ${rankDisplay}

    </div>


    <div
        class="player-avatar"
        data-uid="${user.uid}"
    >

    </div>


    <div class="player-info">

        <div class="player-name">

            ${escapeHTML(user.username)}

            ${
                user.uid ===
                currentUserId

                ? " (YOU)"

                : ""
            }

        </div>


        <div class="player-badge">

            ${getBadgeDisplay(
                user.badge
            )}

        </div>


        <div class="player-activity ${activeNow ? "is-active" : "is-inactive"}" data-uid="${user.uid}">
            <span class="activity-dot"></span>
            ${escapeHTML(activityLabel)}
        </div>

    </div>


    <div class="player-points">

        ${user.chaosPoints}

        <span>

            CHAOS POINTS

        </span>

    </div>
    `;

    /* =========================
   PROFILE PICTURE
========================= */

const playerAvatar =
    item.querySelector(
        ".player-avatar"
    );


if (
    playerAvatar &&
    user.profilePicture
) {

    const image =
        document.createElement(
            "img"
        );

    image.src =
        user.profilePicture;

    image.alt =
        `${user.username}'s profile picture`;


    playerAvatar.appendChild(
        image
    );


    playerAvatar.classList.add(
        "has-pfp"
    );


    /* =========================
       OPEN PFP PREVIEW
    ========================= */

    playerAvatar.addEventListener(
        "click",
        function (event) {

            event.stopPropagation();

            openPfpPreview(
                user.profilePicture,
                user.username
            );

        }
    );

}
else if (playerAvatar) {

    /* Default avatar */

    playerAvatar.textContent =
        user.username
            .charAt(0)
            .toUpperCase();

}


                    leaderboardList.appendChild(
                        item
                    );

                }
            );

}

function escapeHTML(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}


/* =========================
   BADGE DISPLAY
========================= */

function getBadgeDisplay(
    badge
) {

    switch (
        badge.toUpperCase()
    ) {

        case "FOUNDER":

            return "👑 FOUNDER";


        case "OG":

            return "⭐ OG MEMBER";


        case "ELDER":

            return "💎 ELDER";


        case "NEWBIE":

            return "🎯 NEWBIE";


        default:

            return "🎯 NEWBIE";

    }

}

/* =========================
   OPEN PFP PREVIEW
========================= */

function openPfpPreview(
    image,
    username
) {

    if (!pfpModal) return;

    pfpModalImage.src =
        image;

    pfpModalName.textContent =
        username;

    pfpModal.classList.add(
        "active"
    );
}


/* =========================
   CLOSE PFP
========================= */

function closePfpPreview() {

    if (!pfpModal) return;

    pfpModal.classList.remove(
        "active"
    );

    pfpModalImage.src =
        "";
}


/* =========================
   CLOSE BUTTON
========================= */

if (closePfp) {

    closePfp.addEventListener(
        "click",
        closePfpPreview
    );

}


/* =========================
   CLICK OUTSIDE
========================= */

if (pfpModal) {

    pfpModal.addEventListener(
        "click",
        function (event) {

            if (
                event.target ===
                pfpModal
            ) {

                closePfpPreview();

            }

        }
    );

}


/* =========================
   ESCAPE KEY
========================= */

document.addEventListener(
    "keydown",
    function (event) {

        if (
            event.key ===
            "Escape"
        ) {

            closePfpPreview();

        }

    }
);