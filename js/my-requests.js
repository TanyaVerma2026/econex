
import { auth, db } from "./firebase-config.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
    doc,
    getDoc,
    collection,
    query,
    where,
    getDocs
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const requestsContainer = document.getElementById("requestsContainer");

// Show a message safely inside the requests section
function showMessage(message, className = "empty-message") {
    requestsContainer.innerHTML = "";

    const paragraph = document.createElement("p");
    paragraph.className = className;
    paragraph.textContent = message;

    requestsContainer.appendChild(paragraph);
}

// Convert Firestore timestamp into milliseconds for sorting
function getCreatedTime(timestamp) {
    if (timestamp && typeof timestamp.toMillis === "function") {
        return timestamp.toMillis();
    }

    if (timestamp instanceof Date) {
        return timestamp.getTime();
    }

    return 0;
}

// Format status for display
function formatStatus(status) {
    const value = String(status || "pending")
        .trim()
        .toLowerCase()
        .replace(/[-_]+/g, " ");

    return value.replace(/\b\w/g, character => character.toUpperCase());
}

// Create an individual request card
function createRequestCard(docSnapshot) {
    const request = docSnapshot.data();

    const card = document.createElement("div");
    card.className = "request-card";

    const heading = document.createElement("h3");
    heading.textContent = "Ticket ID: " + docSnapshot.id;

    const waste = document.createElement("p");
    waste.textContent = "Waste Type: " + (request.wasteType || "Not provided");

    const date = document.createElement("p");
    date.textContent = "Pickup Date: " + (request.pickupDate || "Not specified");

    const address = document.createElement("p");
    address.textContent = "Address: " + (request.address || "Not provided");

    const description = document.createElement("p");
    description.textContent = "Description: " + (request.description || "No description");

    const collector = document.createElement("p");
    collector.textContent = "Assigned Collector: " +
        (request.assignedCollectorName || (request.assignedTo ? "Assigned collector" : "Not assigned"));

    const statusValue = String(request.status || "pending")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "-")
        .replace(/_/g, "-");

    const status = document.createElement("span");
    status.className = "request-status " + statusValue;
    status.textContent = formatStatus(request.status);

    card.append(
        heading,
        waste,
        date,
        address,
        description,
        collector,
        status
    );

    return card;
}

// Load requests for the logged-in resident
onAuthStateChanged(auth, async (user) => {
    if (!requestsContainer) return;

    if (!user) {
        window.location.href = "login.html";
        return;
    }
    if (user.uid !== "Wxv6OwW2YpNMlgEAkSq4cI9kDEn1" && !user.emailVerified) {
        alert("Please verify your email before using EcoNex. Check your inbox, then log in again.");
        window.location.href = "login.html";
        return;
    }

    showMessage("Loading your pickup requests...");

    try {
        // Verify the user's Firestore profile
        const userRef = doc(db, "users", user.uid);
        const userSnapshot = await getDoc(userRef);

        if (!userSnapshot.exists()) {
            showMessage(
                "Resident profile not found. Please contact the administrator.",
                "error-message"
            );
            return;
        }

        const userData = userSnapshot.data();

        // Check account role
        if (userData.role !== "resident") {
            if (userData.role === "admin") {
                window.location.href = "admin.html";
            } else if (userData.role === "collector") {
                window.location.href = "collector.html";
            } else {
                showMessage(
                    "Your account role is not recognized.",
                    "error-message"
                );
            }
            return;
        }

        // Fetch only this resident's requests
        const requestsQuery = query(
            collection(db, "pickupRequests"),
            where("userId", "==", user.uid)
        );

        const snapshot = await getDocs(requestsQuery);

        if (snapshot.empty) {
            showMessage(
                "You haven't submitted any pickup requests yet."
            );
            return;
        }

        // Sort newest requests first
        const requests = snapshot.docs.sort((a, b) => {
            return getCreatedTime(b.data().createdAt) -
                   getCreatedTime(a.data().createdAt);
        });

        requestsContainer.innerHTML = "";

        requests.forEach((docSnapshot) => {
            const card = createRequestCard(docSnapshot);
            requestsContainer.appendChild(card);
        });

    } catch (error) {
        console.error("Error loading pickup requests:", error);

        if (error.code === "permission-denied") {
            showMessage(
                "You don't have permission to view these requests. Please contact the administrator.",
                "error-message"
            );
        } else {
            showMessage(
                "Unable to load your requests. Please refresh the page and try again.",
                "error-message"
            );
        }
    }
});
