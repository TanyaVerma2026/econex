
import { auth, db } from "./firebase-config.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
    doc,
    getDoc,
    collection,
    query,
    where,
    getDocs
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// Get dashboard elements
const welcomeMessage = document.getElementById("welcomeMessage");
const ecoPoints = document.getElementById("ecoPoints");
const pickupCount = document.getElementById("pickupCount");
const reportCount = document.getElementById("reportCount");
const logoutBtn = document.getElementById("logoutBtn");

// Default dashboard values
if (ecoPoints) ecoPoints.textContent = "0";
if (pickupCount) pickupCount.textContent = "0";
if (reportCount) reportCount.textContent = "0";

// Load resident dashboard
onAuthStateChanged(auth, async (user) => {

    if (!user) {
        window.location.href = "login.html";
        return;
    }
    if (user.uid !== "Wxv6OwW2YpNMlgEAkSq4cI9kDEn1" && !user.emailVerified) {
        alert("Please verify your email before using EcoNex. Check your inbox, then log in again.");
        window.location.href = "login.html";
        return;
    }

    try {
        // Fetch resident profile
        const userRef = doc(db, "users", user.uid);
        const userSnapshot = await getDoc(userRef);

        if (!userSnapshot.exists()) {
            if (welcomeMessage) {
                welcomeMessage.textContent =
                    "Resident profile not found. Please contact the administrator.";
            }
            console.error("No Firestore profile found for:", user.uid);
            return;
        }

        const userData = userSnapshot.data();

        // Check resident role
        if (userData.role !== "resident") {

            if (userData.role === "admin") {
                window.location.href = "admin.html";
            } else if (userData.role === "collector") {
                window.location.href = "collector.html";
            } else {
                if (welcomeMessage) {
                    welcomeMessage.textContent = "Account role not recognized.";
                }
            }

            return;
        }

        // Display resident name
        if (welcomeMessage) {
            welcomeMessage.textContent =
                "Welcome, " + (userData.name || user.displayName || "Resident") + "!";
        }

        // Fetch only this resident's pickup requests and reports
        const pickupQuery = query(
            collection(db, "pickupRequests"),
            where("userId", "==", user.uid)
        );

        const reportQuery = query(
            collection(db, "dumpingReports"),
            where("userId", "==", user.uid)
        );

        const [pickupSnapshot, reportSnapshot] = await Promise.all([
            getDocs(pickupQuery),
            getDocs(reportQuery)
        ]);

        // Update dashboard counts
        if (pickupCount) {
            pickupCount.textContent = pickupSnapshot.size;
        }

        if (reportCount) {
            reportCount.textContent = reportSnapshot.size;
        }

        // Sum the resident's admin-awarded ledger entries.
        const pointsQuery = query(
            collection(db, "pointsLedger"),
            where("userId", "==", user.uid)
        );
        const pointsSnapshot = await getDocs(pointsQuery);
        const totalPoints = pointsSnapshot.docs.reduce(
            (total, item) => total + (Number(item.data().points) || 0), 0
        );
        if (ecoPoints) ecoPoints.textContent = totalPoints;
        const pointsLevel = document.getElementById("ecoPointsLevel");
        if (pointsLevel) {
            pointsLevel.textContent = totalPoints >= 100
                ? "Eco Guardian"
                : totalPoints >= 40
                    ? "Sapling"
                    : "Seedling";
        }

    } catch (error) {
        console.error("Resident dashboard error:", error);
    }
});

// Logout functionality
if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {

        try {
            await signOut(auth);
            window.location.href = "login.html";

        } catch (error) {
            console.error("Logout error:", error);
            alert("Unable to logout. Please try again.");
        }
    });
}
