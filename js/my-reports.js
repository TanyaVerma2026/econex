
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

const reportsContainer = document.getElementById("reportsContainer");

// Display messages
function showMessage(title, message, className = "empty-message") {
    reportsContainer.innerHTML = "";

    const container = document.createElement("div");
    container.className = className;

    const heading = document.createElement("h3");
    heading.textContent = title;

    const paragraph = document.createElement("p");
    paragraph.textContent = message;

    container.append(heading, paragraph);
    reportsContainer.appendChild(container);
}

// Get Firestore timestamp
function getTimestamp(timestamp) {
    if (timestamp && typeof timestamp.toMillis === "function") {
        return timestamp.toMillis();
    }
    return 0;
}

// Format status
function formatStatus(status) {
    const value = String(status || "pending")
        .trim()
        .toLowerCase()
        .replace(/[-_]+/g, " ");

    return value.replace(/\b\w/g, character => character.toUpperCase());
}

// Format date
function formatDate(dateValue) {
    if (!dateValue) return "Not selected";

    const parts = String(dateValue).split("-");

    if (parts.length !== 3) return dateValue;

    return new Date(
        Number(parts[0]),
        Number(parts[1]) - 1,
        Number(parts[2])
    ).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric"
    });
}

// Create report card
function createReportCard(report) {

    const card = document.createElement("div");
    card.className = "report-card";

    const title = document.createElement("h3");
    title.textContent = "Dumping Report";

    const reportId = document.createElement("p");
    reportId.className = "report-id";
    reportId.textContent = "Report ID: " + report.id;

    const location = document.createElement("p");
    location.textContent =
        "📍 Location: " + (report.location || "Not provided");

    const category = document.createElement("p");
    category.textContent =
        "♻️ Waste Category: " + (report.wasteCategory || "Not specified");

    const description = document.createElement("p");
    description.textContent =
        "Description: " + (report.description || "No description");

    // Preferred pickup date
    const pickupDate = document.createElement("p");
    pickupDate.textContent =
        "📅 Preferred Pickup Date: " + formatDate(report.pickupDate);

    // Submission date
    const submittedDate = document.createElement("p");

    let submittedText = "Not available";

    if (report.createdAt?.toDate) {
        submittedText = report.createdAt.toDate().toLocaleString("en-IN");
    }

    submittedDate.textContent = "📝 Submitted: " + submittedText;

    // Verification status
    const statusValue = String(report.verificationStatus || "pending")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "-")
        .replace(/_/g, "-");

    const status = document.createElement("span");
    status.className = "status";

    if (statusValue === "verified") {
        status.classList.add("verified");
    } else if (statusValue === "rejected") {
        status.classList.add("rejected");
    }

    status.textContent =
        "Verification: " + formatStatus(report.verificationStatus);

    // Collection status
    const collectionStatus = document.createElement("p");
    collectionStatus.className = "collection-status";

    if (report.collectionStatus) {
        collectionStatus.textContent =
            "🚛 Collection: " + formatStatus(report.collectionStatus);
    } else if (statusValue === "verified") {
        collectionStatus.textContent = "🚛 Collection: Awaiting assignment";
    } else if (statusValue === "pending") {
        collectionStatus.textContent = "🚛 Collection: Awaiting verification";
    } else {
        collectionStatus.textContent = "🚛 Collection: Not scheduled";
    }

    const collector = document.createElement("p");
    collector.textContent = "🚛 Assigned Collector: " +
        (report.assignedCollectorName || (report.assignedTo ? "Assigned collector" : "Not assigned"));

    card.append(
        title,
        reportId,
        location,
        category,
        description,
        pickupDate,
        submittedDate,
        status,
        collectionStatus,
        collector
    );

    // Display photograph only if a URL exists
    if (report.imageUrl) {
        const image = document.createElement("img");

        image.src = report.imageUrl;
        image.alt = "Dumping report photograph";
        image.className = "report-photo";
        image.loading = "lazy";

        card.appendChild(image);
    }

    return card;
}

// Load reports
onAuthStateChanged(auth, async (user) => {

    if (!reportsContainer) return;

    if (!user) {
        window.location.href = "login.html";
        return;
    }
    if (user.uid !== "Wxv6OwW2YpNMlgEAkSq4cI9kDEn1" && !user.emailVerified) {
        alert("Please verify your email before using EcoNex. Check your inbox, then log in again.");
        window.location.href = "login.html";
        return;
    }

    showMessage(
        "Loading your reports...",
        "Please wait while we retrieve your reports."
    );

    try {

        // Verify resident profile
        const userRef = doc(db, "users", user.uid);
        const userSnapshot = await getDoc(userRef);

        if (!userSnapshot.exists()) {
            showMessage(
                "Profile not found",
                "Please contact the administrator."
            );
            return;
        }

        const userData = userSnapshot.data();

        // Verify account role
        if (userData.role !== "resident") {

            if (userData.role === "admin") {
                window.location.href = "admin.html";
            } else if (userData.role === "collector") {
                window.location.href = "collector.html";
            } else {
                showMessage(
                    "Account role not recognized",
                    "Please contact the administrator."
                );
            }

            return;
        }

        // Fetch only this resident's reports
        const reportsQuery = query(
            collection(db, "dumpingReports"),
            where("userId", "==", user.uid)
        );

        const snapshot = await getDocs(reportsQuery);

        if (snapshot.empty) {
            reportsContainer.innerHTML = `
                <div class="empty-message">
                    <h2>No Reports Yet 🌱</h2>
                    <p>You haven't submitted any dumping reports.</p>
                    <a href="report.html">Submit Your First Report</a>
                </div>
            `;
            return;
        }

        // Sort newest reports first
        const reports = snapshot.docs.map(document => ({
            id: document.id,
            ...document.data()
        }));

        reports.sort((a, b) =>
            getTimestamp(b.createdAt) - getTimestamp(a.createdAt)
        );

        reportsContainer.innerHTML = "";

        reports.forEach(report => {
            reportsContainer.appendChild(createReportCard(report));
        });

    } catch (error) {

        console.error("Error loading reports:", error);

        if (error.code === "permission-denied") {
            showMessage(
                "Access denied",
                "You don't have permission to view these reports."
            );
        } else {
            showMessage(
                "Unable to load reports",
                "Please refresh the page and try again."
            );
        }
    }
});

// Logout
const logoutBtn = document.getElementById("logoutBtn");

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
