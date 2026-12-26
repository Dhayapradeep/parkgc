// Firebase App
import { initializeApp } from
    "https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js";

// Firebase Realtime Database
import { getDatabase } from
    "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

// Firebase Auth (for site-wide automatic presence tracking)
import {
    getAuth,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";

import {
    startPresenceTracking,
    stopPresenceTracking
} from "./js/presence.js";


const firebaseConfig = {

    apiKey: "AIzaSyB4k-5T-SE7FKOMEW4wNAyALkdOQ3X93I8",

    authDomain: "abusement-park.firebaseapp.com",

    databaseURL:
        "https://abusement-park-default-rtdb.asia-southeast1.firebasedatabase.app",

    projectId: "abusement-park",

    storageBucket:
        "abusement-park.firebasestorage.app",

    messagingSenderId: "173380786273",

    appId:
        "1:173380786273:web:43793a3d56696296c17220"

};


// Initialize Firebase
const app =
    initializeApp(firebaseConfig);


// Initialize Realtime Database
const database =
    getDatabase(app);


// Automatically keep user's online / lastSeen presence accurate across ALL pages
try {
    const auth = getAuth(app);
    onAuthStateChanged(auth, (user) => {
        if (user) {
            startPresenceTracking(database, user.uid);
        } else {
            stopPresenceTracking();
        }
    });
} catch {
    // Ignore if Auth isn't active on static pages
}


// Export
export {
    app,
    database
};
