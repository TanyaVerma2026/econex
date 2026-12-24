
import { auth, db } from "./firebase-config.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
    collection,
    query,
    where,
    getDocs,
    doc,
    getDoc,
    runTransaction,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const pickupList = document.getElementById("pickupList");
const collectorMessage = document.getElementById("collectorMessage");
const logoutButton = document.getElementById("logoutBtn");

let currentCollector = null;

// LOGOUT
if (logoutButton) {
    logoutButton.addEventListener("click", async () => {
        try {
            await signOut(auth);
            window.location.href = "login.html";
        } catch (error) {
            console.error("Logout failed:", error);
            alert("Logout failed: " + error.message);
        }
    });
}

// CHECK COLLECTOR LOGIN AND ACTIVE STATUS
onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }

    if (!user.emailVerified) {
        alert("Please verify your email before using EcoNex.");
        window.location.href = "login.html";
        return;
    }

    try {
        const profileSnapshot = await getDoc(
            doc(db, "users", user.uid)
        );

        if (
            !profileSnapshot.exists() ||
            profileSnapshot.data().role !== "collector"
        ) {
            alert("Access denied. Collector account required.");
            await signOut(auth);
            window.location.href = "login.html";
            return;
        }

        const profile = profileSnapshot.data();

        if (profile.active === false) {
            alert("Your collector account is deactivated. Contact the administrator.");
            await signOut(auth);
            window.location.href = "login.html";
            return;
        }

        currentCollector = user;

        const welcome = document.getElementById("collectorWelcome");

        if (welcome) {
            welcome.textContent =
                `Welcome, ${profile.name || "Collector"}!`;
        }

        await loadPickupRequests();

    } catch (error) {
        console.error("Collector profile error:", error);

        if (collectorMessage) {
            collectorMessage.textContent =
                "Unable to load collector profile: " + error.message;
        }
    }
});

// LOAD ASSIGNED REQUESTS
async function loadPickupRequests() {
    if (!currentCollector) return;

    if (collectorMessage) {
        collectorMessage.textContent = "Loading your requests...";
    }

    if (pickupList) {
        pickupList.innerHTML = "";
    }

    try {
        const requestsQuery = query(
            collection(db, "pickupRequests"),
            where("assignedTo", "==", currentCollector.uid)
        );

        const snapshot = await getDocs(requestsQuery);

        const requests = snapshot.docs.map(item => ({
            id: item.id,
            ...item.data()
        }));

        requests.sort((a, b) => {
            const dateA = a.createdAt?.toMillis?.() || 0;
            const dateB = b.createdAt?.toMillis?.() || 0;
            return dateB - dateA;
        });

        updateStats(requests);

        if (requests.length === 0) {
            if (collectorMessage) {
                collectorMessage.textContent =
                    "No pickup requests have been assigned to you yet.";
            }
            return;
        }

        if (collectorMessage) {
            collectorMessage.textContent =
                `${requests.length} assigned request(s) found.`;
        }

        requests.forEach(displayPickup);

    } catch (error) {
        console.error("Loading requests failed:", error);

        if (collectorMessage) {
            collectorMessage.textContent =
                "Could not load requests. Check your connection and permissions.";
        }
    }
}

// UPDATE DASHBOARD COUNTS
function updateStats(requests) {
    const assigned = document.getElementById("assignedCount");
    const progress = document.getElementById("progressCount");
    const completed = document.getElementById("completedCount");

    if (assigned) {
        assigned.textContent =
            requests.filter(r => r.status === "assigned").length;
    }

    if (progress) {
        progress.textContent =
            requests.filter(r => r.status === "in_progress").length;
    }

    if (completed) {
        completed.textContent =
            requests.filter(r => r.status === "collected").length;
    }
}

// DISPLAY A PICKUP CARD
function displayPickup(request) {
    if (!pickupList) return;

    const card = document.createElement("div");
    card.className = "pickup-card";

    const heading = document.createElement("h3");

    heading.textContent = request.sourceReportId
        ? `Dumping Report #${request.sourceReportId}`
        : `Pickup #${request.id}`;

    const address = document.createElement("p");
    address.textContent =
        `Address: ${request.address || "Not provided"}`;

    const waste = document.createElement("p");
    waste.textContent =
        `Waste Type: ${request.wasteType || "Not specified"}`;

    const date = document.createElement("p");
    date.textContent =
        `Preferred Date: ${request.pickupDate || "Not specified"}`;

    const status = document.createElement("p");
    status.textContent = `Status: ${request.status}`;
    status.className = "status-label";

    card.append(heading, address, waste, date, status);

    if (request.description) {
        const description = document.createElement("p");
        description.textContent =
            `Description: ${request.description}`;
        card.appendChild(description);
    }

    if (request.status === "assigned") {
        const startButton = document.createElement("button");
        startButton.textContent = "Start Pickup";

        startButton.addEventListener("click", () => {
            changeStatus(request.id, "in_progress", startButton);
        });

        card.appendChild(startButton);
    }

    if (request.status === "in_progress") {
        const completeButton = document.createElement("button");
        completeButton.textContent = "Mark as Collected";

        completeButton.addEventListener("click", () => {
            changeStatus(request.id, "collected", completeButton);
        });

        card.appendChild(completeButton);
    }

    pickupList.appendChild(card);
}

// UPDATE REQUEST STATUS

async function changeStatus(requestId, newStatus, button) {
    if (!currentCollector || !button) return;

    button.disabled = true;
    button.textContent = "Updating...";

    try {
        const requestRef = doc(db, "pickupRequests", requestId);

        await runTransaction(db, async (transaction) => {

            // READ 1: Pickup request
            const requestSnapshot = await transaction.get(requestRef);

            if (!requestSnapshot.exists()) {
                throw new Error("Pickup request not found.");
            }

            const requestData = requestSnapshot.data();

            if (requestData.assignedTo !== currentCollector.uid) {
                throw new Error("This request is not assigned to your account.");
            }

            if (
                (requestData.status === "assigned" &&
                    newStatus !== "in_progress") ||
                (requestData.status === "in_progress" &&
                    newStatus !== "collected")
            ) {
                throw new Error("Invalid status transition. Refresh your dashboard.");
            }

            // READ 2: Linked report, if this is a dumping report task
            let reportRef = null;

            if (
                requestData.sourceReportId &&
                newStatus === "collected"
            ) {
                reportRef = doc(
                    db,
                    "dumpingReports",
                    requestData.sourceReportId
                );

                const reportSnapshot = await transaction.get(reportRef);

                if (!reportSnapshot.exists()) {
                    throw new Error("Linked dumping report not found.");
                }

                const reportData = reportSnapshot.data();

                if (
                    reportData.assignedTo !== currentCollector.uid ||
                    reportData.collectionStatus !== "assigned" ||
                    reportData.verificationStatus !== "verified"
                ) {
                    throw new Error("Linked report assignment or status is invalid.");
                }
            }

            // ALL READS FINISHED. NOW PERFORM WRITES.

            const updateData = {
                status: newStatus
            };

            if (newStatus === "collected") {
                updateData.collectedAt = serverTimestamp();
            }

            transaction.update(requestRef, updateData);

            if (reportRef) {
                transaction.update(reportRef, {
                    collectionStatus: "collected",
                    collectedAt: serverTimestamp()
                });
            }
        });

        if (collectorMessage) {
            collectorMessage.textContent =
                `Request successfully updated to ${newStatus}.`;
        }

        await loadPickupRequests();

    } catch (error) {
        console.error("Status update failed:", error);

        alert(
            error.message ||
            "Could not update request. Please check Firestore Rules."
        );

        button.disabled = false;
        button.textContent =
            newStatus === "in_progress"
                ? "Start Pickup"
                : "Mark as Collected";
    }
}
