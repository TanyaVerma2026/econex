
import { auth, db } from "./firebase-config.js";

import {
    onAuthStateChanged,
    signOut,
    getAuth,
    createUserWithEmailAndPassword,
    updateProfile
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
    getApp,
    getApps,
    initializeApp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
    collection,
    getDocs,
    getDoc,
    doc,
    updateDoc,
    setDoc,
    serverTimestamp,
    query,
    where,
    runTransaction,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";


// ========================================
// CONFIGURATION
// ========================================

const ADMIN_UID = "Wxv6OwW2YpNMlgEAkSq4cI9kDEn1";

let currentAdmin = false;
let collectorsCache = [];
let feedbackFilter = "all";
let feedbackCache = [];

// Missing active field means the existing collector is active.
function isCollectorActive(collector) {
    return collector.active !== false;
}


// ========================================
// SECONDARY FIREBASE AUTH
// ========================================

const mainApp = getApp();

const existingCollectorApp = getApps().find(
    app => app.name === "collectorCreator"
);

const collectorApp = existingCollectorApp ||
    initializeApp(mainApp.options, "collectorCreator");

const collectorAuth = getAuth(collectorApp);


// ========================================
// DOM HELPERS
// ========================================

function getElement(id) {
    return document.getElementById(id);
}

function showMessage(elementId, message, isError = false) {
    const element = getElement(elementId);

    if (!element) return;

    element.textContent = message;
    element.style.color = isError ? "#dc2626" : "#15803d";
}

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function formatDate(timestamp) {
    if (!timestamp) return "Not available";

    const date = timestamp.toDate
        ? timestamp.toDate()
        : new Date(timestamp);

    return Number.isNaN(date.getTime())
        ? "Not available"
        : date.toLocaleString();
}


// ========================================
// ADMIN AUTHENTICATION
// ========================================

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }

    if (user.uid !== ADMIN_UID) {
        alert("Access denied. Admin only.");
        await signOut(auth);
        window.location.href = "login.html";
        return;
    }

    currentAdmin = true;

    await loadAdminDashboard();

    startPickupListener();
});


// ========================================
// LOAD ADMIN DASHBOARD
// ========================================

async function loadAdminDashboard() {
    if (!currentAdmin) return;

    try {
        const reportsSnapshot = await getDocs(
            collection(db, "dumpingReports")
        );

        const pickupsSnapshot = await getDocs(
            collection(db, "pickupRequests")
        );

        const reports = reportsSnapshot.docs.map(item => ({
            id: item.id,
            ...item.data()
        }));

        const pickups = pickupsSnapshot.docs.map(item => ({
            id: item.id,
            ...item.data()
        }));

        reports.sort((a, b) =>
            (b.createdAt?.seconds || 0) -
            (a.createdAt?.seconds || 0)
        );

        pickups.sort((a, b) =>
            (b.createdAt?.seconds || 0) -
            (a.createdAt?.seconds || 0)
        );

        await loadCollectors();

        updateDashboardStats(reports, pickups);
        displayReports(reports);
        displayPickups(pickups);
        renderCollectionAnalytics(pickups);

        // Automatically assign pending pickup requests.
        await autoAssignPendingPickups();

        // Refresh pickups after automatic assignment.
        const updatedSnapshot = await getDocs(
            collection(db, "pickupRequests")
        );

        const updatedPickups = updatedSnapshot.docs.map(item => ({
            id: item.id,
            ...item.data()
        }));

        updatedPickups.sort((a, b) =>
            (b.createdAt?.seconds || 0) -
            (a.createdAt?.seconds || 0)
        );

        displayPickups(updatedPickups);
        renderCollectionAnalytics(updatedPickups);

        await loadFeedback();

    } catch (error) {
        console.error("Dashboard loading error:", error);
        alert("Could not load admin dashboard: " + error.message);
    }
}

// ========================================
// LIVE DETECTION OF NEW PICKUP REQUESTS
// ========================================

let pickupListenerStarted = false;
let dashboardRefreshTimer = null;

function startPickupListener() {
    if (!currentAdmin || pickupListenerStarted) return;

    pickupListenerStarted = true;

    onSnapshot(
        collection(db, "pickupRequests"),

        snapshot => {
            snapshot.docChanges().forEach(change => {
                const request = change.doc.data();

                if (request.status === "pending" && !request.assignedTo) {
                    autoAssignPickup(change.doc.id);
                }
            });

            // Refresh the admin metrics when a collector changes task status.
            if (dashboardRefreshTimer) clearTimeout(dashboardRefreshTimer);
            dashboardRefreshTimer = setTimeout(() => {
                loadAdminDashboard();
            }, 700);
        },

        error => {
            console.error("Pickup listener error:", error);
            pickupListenerStarted = false;
        }
    );
}


// ========================================
// DASHBOARD STATISTICS
// ========================================

function updateDashboardStats(reports, pickups) {
    const totalReports = getElement("totalReports");
    const pendingReports = getElement("pendingReports");
    const pickupRequests = getElement("pickupRequests");

    if (totalReports) {
        totalReports.textContent = reports.length;
    }

    if (pendingReports) {
        pendingReports.textContent = reports.filter(
            report => report.verificationStatus === "pending"
        ).length;
    }

    if (pickupRequests) {
        pickupRequests.textContent = pickups.length;
    }
}


// ========================================
// DAILY COLLECTION REPORT + MONTHLY LEADERBOARD
// ========================================
function toDate(value) {
    if (!value) return null;
    if (typeof value.toDate === "function") return value.toDate();
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function sameLocalDay(dateA, dateB) {
    return dateA && dateA.getFullYear() === dateB.getFullYear()
        && dateA.getMonth() === dateB.getMonth()
        && dateA.getDate() === dateB.getDate();
}

function renderCollectionAnalytics(pickups) {
    const collected = pickups.filter(item => item.status === "collected");
    const pending = pickups.filter(item => item.status === "pending");
    const inProgress = pickups.filter(item => item.status === "in_progress");

    if (getElement("collectedRequests")) getElement("collectedRequests").textContent = collected.length;
    if (getElement("pendingRequests")) getElement("pendingRequests").textContent = pending.length;
    if (getElement("inProgressRequests")) getElement("inProgressRequests").textContent = inProgress.length;

    const today = new Date();
    const todayItems = collected.filter(item => sameLocalDay(toDate(item.collectedAt), today));
    const daily = getElement("dailyCollectionReport");
    if (daily) {
        daily.textContent = todayItems.length
            ? `${todayItems.length} pickup task(s) marked collected today.`
            : "No collection has been timestamped today yet.";
    }

    const allTimeCounts = new Map();
    const todayCounts = new Map();
    collected.forEach(item => {
        const uid = item.assignedTo || "unassigned";
        allTimeCounts.set(uid, (allTimeCounts.get(uid) || 0) + 1);
    });
    todayItems.forEach(item => {
        const uid = item.assignedTo || "unassigned";
        todayCounts.set(uid, (todayCounts.get(uid) || 0) + 1);
    });

    const performanceContainer = getElement("collectorPerformance");
    if (performanceContainer) {
        const rows = collectorsCache.map(person => ({
            uid: person.id,
            name: person.name || "Collector",
            today: todayCounts.get(person.id) || 0,
            total: allTimeCounts.get(person.id) || 0
        })).sort((a, b) => b.total - a.total);
        performanceContainer.innerHTML = rows.length
            ? rows.map(person => `<div class="admin-card"><strong>${escapeHTML(person.name)}</strong><span>Today: ${person.today} · All-time: ${person.total}</span></div>`).join("")
            : '<p class="admin-message">No collector records found.</p>';
    }

    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const monthlyCounts = new Map();
    collected.forEach(item => {
        const completedAt = toDate(item.collectedAt);
        if (!completedAt || completedAt < monthStart || completedAt > today) return;
        const uid = item.assignedTo || "unassigned";
        monthlyCounts.set(uid, (monthlyCounts.get(uid) || 0) + 1);
    });
    const leaderboard = getElement("monthlyLeaderboard");
    if (leaderboard) {
        const rows = [...monthlyCounts.entries()].sort((a,b) => b[1]-a[1]);
        leaderboard.innerHTML = rows.length
            ? rows.map(([uid,count], index) => {
                const collector = collectorsCache.find(person => person.id === uid);
                return `<div class="admin-card"><strong>#${index + 1} ${escapeHTML(collector?.name || "Collector")}</strong><span>${count} completed this month</span></div>`;
            }).join("")
            : '<p class="admin-message">No monthly completions have been timestamped yet.</p>';
    }
}

// ========================================
// DISPLAY DUMPING REPORTS
// ========================================

function displayReports(reports) {
    const container = getElement("reportsList");

    if (!container) return;

    if (reports.length === 0) {
        container.textContent = "No dumping reports found.";
        return;
    }

    container.innerHTML = reports.map(report => {
        const status = report.verificationStatus || "pending";

        return `
            <div class="admin-card">
                <h3>Dumping Report</h3>

                <p><strong>Report ID:</strong>
                    ${escapeHTML(report.id)}
                </p>

                <p><strong>Location:</strong>
                    ${escapeHTML(report.location)}
                </p>

                <p><strong>Category:</strong>
                    ${escapeHTML(report.wasteCategory)}
                </p>

                <p><strong>Description:</strong>
                    ${escapeHTML(report.description)}
                </p>

                <p><strong>Date:</strong>
                    ${escapeHTML(formatDate(report.createdAt))}
                </p>

                <p><strong>Status:</strong>
                    ${escapeHTML(status)}
                </p>

                ${
                    report.imageUrl
                    ? `<p><a href="${escapeHTML(report.imageUrl)}"
                         target="_blank" rel="noopener">
                         View Image</a></p>`
                    : ""
                }

                ${
    status === "pending"
    ? `
        <button data-action="verify-report"
            data-id="${escapeHTML(report.id)}">
            Verify
        </button>

        <button data-action="reject-report"
            data-id="${escapeHTML(report.id)}">
            Reject
        </button>
    `
    : status === "verified" && !report.assignedTo
    ? `
        <button data-action="assign-report"
            data-id="${escapeHTML(report.id)}">
            Assign Collector
        </button>
    `
    : status === "verified"
    ? `<p><strong>Collection:</strong> ${escapeHTML(report.collectionStatus || "Assigned")}</p>
       <p><strong>Assigned Collector:</strong> ${escapeHTML(report.assignedCollectorName || collectorsCache.find(person => person.id === report.assignedTo)?.name || "Assigned collector")}</p>`
    : ""
}
                ${
                    status === "verified" && report.collectionStatus === "collected" && !report.pointsAwarded
                    ? `<button data-action="award-points" data-id="${escapeHTML(report.id)}">Award 20 EcoPoints</button>`
                    : report.pointsAwarded ? `<p><strong>EcoPoints:</strong> Awarded</p>` : ""
                }
            </div>
        `;
    }).join("");
}


// ========================================
// DISPLAY PICKUP REQUESTS
// ========================================

function displayPickups(pickups) {
    const container = getElement("pickupsList");

    if (!container) return;

    if (pickups.length === 0) {
        container.textContent = "No pickup requests found.";
        return;
    }

    container.innerHTML = pickups.map(pickup => {
        const status = pickup.status || "pending";

        return `
            <div class="admin-card">
                <h3>Waste Pickup Request</h3>

                <p><strong>Ticket ID:</strong>
                    ${escapeHTML(pickup.id)}
                </p>

                <p><strong>Address:</strong>
                    ${escapeHTML(pickup.address)}
                </p>

                <p><strong>Waste Type:</strong>
                    ${escapeHTML(pickup.wasteType)}
                </p>

                <p><strong>Description:</strong>
                    ${escapeHTML(pickup.description)}
                </p>

                <p><strong>Preferred Date:</strong>
                    ${escapeHTML(pickup.pickupDate)}
                </p>

                <p><strong>Assigned Collector:</strong>
                    ${escapeHTML(pickup.assignedCollectorName || collectorsCache.find(person => person.id === pickup.assignedTo)?.name || (pickup.assignedTo ? "Assigned collector" : "Not assigned"))}
                </p>

                <p><strong>Status:</strong>
                    ${escapeHTML(status)}
                </p>

                ${
                    status !== "collected"
                    ? `<button data-action="assign-collector"
                        data-id="${escapeHTML(pickup.id)}">
                        ${pickup.assignedTo ? "Change Collector" : "Assign Collector"}
                    </button>`
                    : ""
                }

                ${
                    status === "assigned"
                    ? `<button data-action="mark-progress"
                        data-id="${escapeHTML(pickup.id)}">
                        Mark In Progress
                    </button>`
                    : ""
                }

                ${
                    status === "in_progress"
                    ? `<button data-action="mark-collected"
                        data-id="${escapeHTML(pickup.id)}">
                        Mark Collected
                    </button>`
                    : ""
                }
            </div>
        `;
    }).join("");
}


// ========================================
// LOAD REGISTERED COLLECTORS
// ========================================

async function loadCollectors() {
    const container = getElement("collectorsList");

    try {
        const collectorsQuery = query(
            collection(db, "users"),
            where("role", "==", "collector")
        );

        const snapshot = await getDocs(collectorsQuery);
        console.log("Collectors fetched:", snapshot.size);

        collectorsCache = snapshot.docs.map(item => ({
            id: item.id,
            ...item.data()
        }));


        // Update collector statistics
        const total = collectorsCache.length;

        const active = collectorsCache.filter(
            collector => isCollectorActive(collector)
        ).length;

        const inactive = total - active;

        const totalElement = getElement("totalCollectors");
        const activeElement = getElement("activeCollectors");
        const inactiveElement = getElement("inactiveCollectors");

        if (totalElement) totalElement.textContent = total;
        if (activeElement) activeElement.textContent = active;
        if (inactiveElement) inactiveElement.textContent = inactive;

        if (!container) return;

        if (collectorsCache.length === 0) {
            container.textContent = "No collectors registered yet.";
            return;
        }
        
        console.log("Displaying collectors:", collectorsCache);
        container.innerHTML = collectorsCache.map(collector => {
            const active = isCollectorActive(collector);

            return `
                <div class="admin-card">
                    <h3>${escapeHTML(collector.name || "Unnamed Collector")}</h3>

                    <p><strong>Email:</strong>
                        ${escapeHTML(collector.email)}
                    </p>

                    <p><strong>Collector UID:</strong>
                        ${escapeHTML(collector.id)}
                    </p>

                    <p><strong>Role:</strong> Collector</p>

                    <p>
                    <strong>Status:</strong>
                    <span class="collector-status-badge ${active ? "active" : "inactive"}">
                        ${active ? "Active" : "Inactive"}
                    </span>
                    </p>

                    ${
                        active
                        ? `
                            <button
                                data-action="deactivate-collector"
                                data-id="${escapeHTML(collector.id)}">
                                Deactivate Collector
                            </button>
                        `
                        : `
                            <button
                                data-action="reactivate-collector"
                                data-id="${escapeHTML(collector.id)}">
                                Reactivate Collector
                            </button>
                        `
                    }
                </div>
            `;
        }).join("");

    } catch (error) {
        console.error("Collector loading error:", error);

        if (container) {
            container.textContent =
                "Unable to load collectors: " + error.message;
        }
    }
}


// ========================================
// DEACTIVATE / REACTIVATE COLLECTOR
// ========================================

async function changeCollectorStatus(collectorUID, makeActive) {
    if (!currentAdmin) return;

    const collector = collectorsCache.find(
        item => item.id === collectorUID
    );

    if (!collector) {
        alert("Collector not found. Please refresh the dashboard.");
        return;
    }

    if (isCollectorActive(collector) === makeActive) {
        alert(
            makeActive
                ? "This collector is already active."
                : "This collector is already inactive."
        );
        return;
    }

    // Check unfinished requests before deactivation.
    if (!makeActive) {
        try {
            const assignedRequestsQuery = query(
                collection(db, "pickupRequests"),
                where("assignedTo", "==", collectorUID)
            );

            const requestsSnapshot = await getDocs(
                assignedRequestsQuery
            );

            const unfinishedRequests = requestsSnapshot.docs.filter(item => {
                const status = item.data().status;

                return status === "assigned" ||
                    status === "in_progress";
            });

            if (unfinishedRequests.length > 0) {
                alert(
                    "This collector has " +
                    unfinishedRequests.length +
                    " unfinished pickup request(s).\n\n" +
                    "Please reassign or complete these requests before deactivating this collector."
                );
                return;
            }

        } catch (error) {
            console.error("Assignment check failed:", error);
            alert(
                "Could not check the collector's assigned requests. " +
                "Deactivation cancelled. Error: " + error.message
            );
            return;
        }

        const confirmed = confirm(
            "Are you sure you want to deactivate " +
            (collector.name || "this collector") +
            "?\n\nThey will no longer be allowed to use the collector dashboard after the security rules are updated."
        );

        if (!confirmed) return;

    } else {
        const confirmed = confirm(
            "Do you want to reactivate " +
            (collector.name || "this collector") +
            "?"
        );

        if (!confirmed) return;
    }

    try {
        await updateDoc(
            doc(db, "users", collectorUID),
            {
                active: makeActive
            }
        );

        alert(
            makeActive
                ? "Collector reactivated successfully."
                : "Collector deactivated successfully."
        );

        await loadCollectors();

    } catch (error) {
        console.error("Collector status update failed:", error);

        alert(
            "Could not change collector status.\n\n" +
            "This may be because your current Firestore Rules do not yet allow the admin to update the active field.\n\n" +
            "Error: " + error.message
        );
    }
}


// ========================================
// SHOW / HIDE COLLECTOR FORM
// ========================================

const showCollectorFormButton = getElement("showCollectorForm");
const collectorFormContainer = getElement("collectorFormContainer");
const cancelCollectorFormButton = getElement("cancelCollectorForm");

if (showCollectorFormButton) {
    showCollectorFormButton.addEventListener("click", () => {
        if (!currentAdmin) return;

        collectorFormContainer.hidden = false;

        showMessage("collectorFormMessage", "");
    });
}

if (cancelCollectorFormButton) {
    cancelCollectorFormButton.addEventListener("click", () => {
        collectorFormContainer.hidden = true;

        const form = getElement("collectorForm");
        if (form) form.reset();

        showMessage("collectorFormMessage", "");
    });
}


// ========================================
// CREATE NEW COLLECTOR
// ========================================

const collectorForm = getElement("collectorForm");

if (collectorForm) {
    collectorForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        if (!currentAdmin) {
            showMessage(
                "collectorFormMessage",
                "Only the admin can create collectors.",
                true
            );
            return;
        }

        const name = getElement("collectorName").value.trim();
        const email = getElement("collectorEmail").value.trim();
        const password = getElement("collectorPassword").value;

        const createButton = getElement("createCollectorBtn");

        if (!name || !email || password.length < 6) {
            showMessage(
                "collectorFormMessage",
                "Please enter valid details. Password must be at least 6 characters.",
                true
            );
            return;
        }

        createButton.disabled = true;
        createButton.textContent = "Creating...";

        let createdUser = null;

        try {
            const userCredential = await createUserWithEmailAndPassword(
                collectorAuth,
                email,
                password
            );

            createdUser = userCredential.user;

            await updateProfile(createdUser, {
                displayName: name
            });

            await setDoc(doc(db, "users", createdUser.uid), {
                uid: createdUser.uid,
                name: name,
                email: email,
                role: "collector",
                active: true,
                createdAt: serverTimestamp()
            });

            await signOut(collectorAuth);

            showMessage(
                "collectorFormMessage",
                "Collector account created successfully!"
            );

            collectorForm.reset();

            await loadCollectors();

        } catch (error) {
            console.error("Collector creation error:", error);

            if (createdUser) {
                showMessage(
                    "collectorFormMessage",
                    "Authentication account was created, but saving its Firestore profile failed. UID: " +
                    createdUser.uid +
                    ". Check your Firestore rules. Error: " +
                    error.message,
                    true
                );

                try {
                    await signOut(collectorAuth);
                } catch (signOutError) {
                    console.error(signOutError);
                }

            } else {
                showMessage(
                    "collectorFormMessage",
                    "Could not create collector: " + error.message,
                    true
                );
            }

        } finally {
            createButton.disabled = false;
            createButton.textContent = "Create Collector";
        }
    });
}


// ========================================
// REPORT ACTIONS
// ========================================


async function automaticallyAssignReport(reportId) {
    if (!currentAdmin) return;

    const reportRef = doc(db, "dumpingReports", reportId);

    const taskRef = doc(
        db,
        "pickupRequests",
        `report_${reportId}`
    );

    await loadCollectors();

    const selectedCollector = await getLeastBusyCollector();

    const result = await runTransaction(db, async (transaction) => {
        const reportSnapshot = await transaction.get(reportRef);
        const taskSnapshot = await transaction.get(taskRef);

        if (!reportSnapshot.exists()) {
            throw new Error("Dumping report not found.");
        }

        const report = reportSnapshot.data();

        if (report.verificationStatus !== "verified") {
            throw new Error("Report must be verified before assignment.");
        }

        // Do not assign the same report twice.
        if (report.assignedTo) {
            return {
                alreadyAssigned: true,
                name: report.assignedCollectorName || "Collector"
            };
        }

        let collectorUID;
        let collectorName;
        let taskData;

        if (taskSnapshot.exists()) {
            // Reuse an existing task rather than creating a duplicate.
            taskData = taskSnapshot.data();
            collectorUID = taskData.assignedTo;

            const existingCollector = collectorsCache.find(
                person => person.id === collectorUID
            );

            collectorName =
                taskData.assignedCollectorName ||
                existingCollector?.name ||
                "Collector";

            if (!collectorUID || !isCollectorActive(
                collectorsCache.find(person => person.id === collectorUID) || {}
            )) {
                throw new Error(
                    "The existing task has no valid active collector. Please review it."
                );
            }

        } else {
            if (!selectedCollector) {
                throw new Error(
                    "No active collector is available. The report is verified but remains unassigned."
                );
            }

            collectorUID = selectedCollector.id;
            collectorName = selectedCollector.name || "Collector";

            taskData = {
                userId: report.userId,
                address: report.location || "Location not provided",
                wasteType: report.wasteCategory || "Mixed waste",
                description: report.description || "",
                pickupDate: report.pickupDate || "Date not selected",
                status: "assigned",
                assignedTo: collectorUID,
                assignedCollectorName: collectorName,
                createdAt: serverTimestamp(),
                sourceReportId: reportId
            };

            // // Preserve GPS coordinates when available.
            // if (typeof report.latitude === "number") {
            //     taskData.latitude = report.latitude;
            // }

            // if (typeof report.longitude === "number") {
            //     taskData.longitude = report.longitude;
            // }

            transaction.set(taskRef, taskData);
        }

        // Link the collector to the original dumping report.
      transaction.update(reportRef, {
    assignedTo: collectorUID,
    assignedCollectorName: collectorName,
    collectionStatus: "assigned"
});

        return {
            alreadyAssigned: false,
            name: collectorName
        };
    });

    return result;
}


async function updateReport(reportId, status) {
    if (!currentAdmin) return;

    try {
        const reportRef = doc(db, "dumpingReports", reportId);
        const reportSnapshot = await getDoc(reportRef);

        if (!reportSnapshot.exists()) {
            throw new Error("Dumping report not found.");
        }

        const report = reportSnapshot.data();

        if (status === "rejected") {
            if (report.verificationStatus !== "pending") {
                throw new Error("Only pending reports can be rejected.");
            }

            await updateDoc(reportRef, {
                verificationStatus: "rejected"
            });

            alert("Report rejected successfully.");
            await loadAdminDashboard();
            return;
        }

        // Verify only if the report is still pending.
        if (report.verificationStatus === "pending") {
            await updateDoc(reportRef, {
                verificationStatus: "verified"
            });
        } else if (report.verificationStatus !== "verified") {
            throw new Error("This report cannot be verified.");
        }

        // Automatically assign an active collector.
        const assignment = await automaticallyAssignReport(reportId);

        if (assignment.alreadyAssigned) {
            alert(
                "This report is already assigned to " +
                assignment.name + "."
            );
        } else {
            alert(
                "Report verified and automatically assigned to " +
                assignment.name + "!"
            );
        }

        await loadAdminDashboard();

    } catch (error) {
        console.error("Report verification/assignment error:", error);

        alert(
            "Could not verify or assign report: " + error.message
        );

        await loadAdminDashboard();
    }
}

// ASSIGN COLLECTOR TO AN ALREADY VERIFIED REPORT
async function assignVerifiedReport(reportId) {
    if (!currentAdmin) return;

    try {
        const reportRef = doc(db, "dumpingReports", reportId);
        const reportSnapshot = await getDoc(reportRef);

        if (!reportSnapshot.exists()) {
            throw new Error("Report not found.");
        }

        const report = reportSnapshot.data();

        if (report.verificationStatus !== "verified") {
            throw new Error("Only verified reports can be assigned.");
        }

        if (report.assignedTo) {
            alert("A collector is already assigned.");
            return;
        }

        await loadCollectors();

        const selectedCollector = await getLeastBusyCollector();

        if (!selectedCollector) {
            alert("No active collectors are available.");
            return;
        }

        const taskRef = doc(
            db,
            "pickupRequests",
            `report_${reportId}`
        );

        await runTransaction(db, async (transaction) => {
            const latestReport = await transaction.get(reportRef);
            const existingTask = await transaction.get(taskRef);

            if (!latestReport.exists()) {
                throw new Error("Report not found.");
            }

            const latestData = latestReport.data();

            if (latestData.verificationStatus !== "verified") {
                throw new Error("Report is not verified.");
            }

            if (latestData.assignedTo) {
                throw new Error("A collector is already assigned.");
            }

            if (existingTask.exists()) {
                throw new Error("A collection task already exists. Please review it.");
            }

            transaction.set(taskRef, {
                userId: latestData.userId,
                address: latestData.location || "Location not provided",
                wasteType: latestData.wasteCategory || "Mixed waste",
                description: latestData.description || "",
                pickupDate: latestData.pickupDate || "Date not selected",
                status: "assigned",
                assignedTo: selectedCollector.id,
                assignedCollectorName: selectedCollector.name || "Collector",
                createdAt: serverTimestamp(),
                sourceReportId: reportId
            });

            transaction.update(reportRef, {
    assignedTo: selectedCollector.id,
    assignedCollectorName: selectedCollector.name || "Collector",
    collectionStatus: "assigned"
});
        });

        alert(
            "Collector assigned: " +
            (selectedCollector.name || "Collector")
        );

        await loadAdminDashboard();

    } catch (error) {
        console.error("Report assignment error:", error);
        alert("Could not assign collector: " + error.message);
    }
}

// Award fixed, non-cash EcoPoints once after a verified dumping report is collected.
async function awardEcoPoints(reportId) {
    if (!currentAdmin) return;
    const reportRef = doc(db, "dumpingReports", reportId);
    const ledgerRef = doc(db, "pointsLedger", `report_${reportId}`);
    try {
        await runTransaction(db, async transaction => {
            const reportSnap = await transaction.get(reportRef);
            const ledgerSnap = await transaction.get(ledgerRef);
            if (!reportSnap.exists()) throw new Error("Report not found.");
            const report = reportSnap.data();
            if (report.verificationStatus !== "verified" || report.collectionStatus !== "collected") {
                throw new Error("Points can only be awarded after a verified report is collected.");
            }
            if (ledgerSnap.exists() || report.pointsAwarded === true) {
                throw new Error("EcoPoints have already been awarded for this report.");
            }
            transaction.set(ledgerRef, {
                userId: report.userId,
                reportId,
                points: 20,
                reason: "Verified dumping report collected",
                createdAt: serverTimestamp()
            });
            transaction.update(reportRef, { pointsAwarded: true });
        });
        alert("20 EcoPoints awarded successfully. This report cannot earn points twice.");
        await loadAdminDashboard();
    } catch (error) {
        console.error("EcoPoints award failed:", error);
        alert("Could not award EcoPoints: " + error.message);
    }
}

// ========================================
// PICKUP ACTIONS
// ========================================

async function updatePickup(pickupId, changes) {
    if (!currentAdmin) return;

    try {
        const safeChanges = { ...changes };

        if (safeChanges.status === "collected") {
            safeChanges.collectedAt = serverTimestamp();
        }

        await updateDoc(
            doc(db, "pickupRequests", pickupId),
            safeChanges
        );

        await loadAdminDashboard();

    } catch (error) {
        console.error("Pickup update error:", error);

        alert(
            "Could not update pickup request: " + error.message
        );
    }
}



// ========================================
// ECONEX SMART COLLECTOR ASSIGNMENT
// ========================================

async function getLeastBusyCollector() {
    // Get all active collectors.
    const activeCollectors = collectorsCache.filter(
        collector => isCollectorActive(collector)
    );

    if (activeCollectors.length === 0) {
        return null;
    }

    // Count unfinished tasks assigned to each collector.
    const requestsSnapshot = await getDocs(
        collection(db, "pickupRequests")
    );

    const workload = {};

    activeCollectors.forEach(collector => {
        workload[collector.id] = 0;
    });

    requestsSnapshot.docs.forEach(item => {
        const request = item.data();

        if (
            workload[request.assignedTo] !== undefined &&
            ["assigned", "in_progress"].includes(request.status)
        ) {
            workload[request.assignedTo]++;
        }
    });

    // Select collector with the fewest unfinished tasks.
    activeCollectors.sort((a, b) => {
        return workload[a.id] - workload[b.id];
    });

    return activeCollectors[0];
}


// Automatically assign one pending pickup request.
async function autoAssignPickup(pickupId) {
    if (!currentAdmin) return false;

    try {
        await loadCollectors();

        const selectedCollector = await getLeastBusyCollector();

        if (!selectedCollector) {
            console.log("No active collectors available.");
            return false;
        }

        const requestRef = doc(db, "pickupRequests", pickupId);

        const assigned = await runTransaction(db, async transaction => {
            const snapshot = await transaction.get(requestRef);

            if (!snapshot.exists()) return false;

            const request = snapshot.data();

            if (
                request.status !== "pending" ||
                request.assignedTo
            ) {
                return false;
            }

            transaction.update(requestRef, {
                assignedTo: selectedCollector.id,
                status: "assigned"
            });

            return true;
        });

        return assigned;

    } catch (error) {
        console.error("Automatic assignment failed:", error);
        return false;
    }
}


// Automatically process pending, unassigned pickup requests.
async function autoAssignPendingPickups() {
    if (!currentAdmin) return;

    try {
        await loadCollectors();

        const snapshot = await getDocs(
            collection(db, "pickupRequests")
        );

        const pendingRequests = snapshot.docs.filter(item => {
            const request = item.data();

            return request.status === "pending" &&
                !request.assignedTo;
        });

        for (const item of pendingRequests) {
            await autoAssignPickup(item.id);
        }

    } catch (error) {
        console.error("Pending assignment check failed:", error);
    }
}


// ========================================
// ASSIGN ACTIVE COLLECTOR
// ========================================

async function assignCollector(pickupId) {
    if (!currentAdmin) return;

    await loadCollectors();

    const activeCollectors = collectorsCache.filter(
        collector => isCollectorActive(collector)
    );

    if (activeCollectors.length === 0) {
        alert("No active collectors available.");
        return;
    }

    const options = activeCollectors.map(
        collector =>
            `${collector.name || "Unnamed"} | ${collector.email} | ${collector.id}`
    ).join("\n\n");

    const selectedUID = prompt(
        "Enter the exact UID of the collector:\n\n" + options
    );

    if (!selectedUID) return;

    const selectedCollector = activeCollectors.find(
        collector => collector.id === selectedUID.trim()
    );

    if (!selectedCollector) {
        alert("Invalid collector UID.");
        return;
    }

    await updatePickup(pickupId, {
        assignedTo: selectedCollector.id,
        status: "assigned"
    });

    alert(
        "Assigned to " +
        (selectedCollector.name || "Collector") + "."
    );
}




// ========================================
// LOAD AND DISPLAY RESIDENT FEEDBACK
// ========================================

async function loadFeedback() {
    const container = getElement("feedbackList");

    if (!container || !currentAdmin) return;

    try {
        const snapshot = await getDocs(
            collection(db, "feedback")
        );

        feedbackCache = snapshot.docs.map(item => ({
            id: item.id,
            ...item.data()
        }));

        feedbackCache.sort((a, b) =>
            (b.createdAt?.seconds || 0) -
            (a.createdAt?.seconds || 0)
        );

        displayFeedback();

    } catch (error) {
        console.error("Feedback loading error:", error);

        container.textContent =
            "Unable to load feedback: " + error.message;
    }
}


// ========================================
// DISPLAY FILTERED FEEDBACK
// ========================================

function displayFeedback() {
    const container = getElement("feedbackList");

    if (!container) return;

    const filteredItems = feedbackCache.filter(item => {
        const status = item.status || "new";

        return feedbackFilter === "all" ||
            status === feedbackFilter;
    });

    if (filteredItems.length === 0) {
        container.textContent =
            feedbackFilter === "all"
                ? "No feedback submitted yet."
                : "No feedback found in this category.";

        return;
    }

    container.innerHTML = filteredItems.map(item => {
        const status = item.status || "new";

        return `
            <div class="admin-card">
                <h3>Visitor Feedback</h3>

                <p><strong>Name:</strong>
                    ${escapeHTML(item.name)}
                </p>

                <p><strong>Email:</strong>
                    ${escapeHTML(item.email)}
                </p>

                <p><strong>Message:</strong>
                    ${escapeHTML(item.message)}
                </p>

                <p><strong>Submitted:</strong>
                    ${escapeHTML(formatDate(item.createdAt))}
                </p>

                <p><strong>Status:</strong>
                    ${escapeHTML(status)}
                </p>

                ${
                    status === "new"
                    ? `
                        <button
                            data-action="review-feedback"
                            data-id="${escapeHTML(item.id)}">
                            Mark as Reviewed
                        </button>
                    `
                    : ""
                }
            </div>
        `;
    }).join("");
}


// ========================================
// MARK FEEDBACK AS REVIEWED
// ========================================

async function markFeedbackReviewed(feedbackId) {
    if (!currentAdmin) return;

    try {
        await updateDoc(
            doc(db, "feedback", feedbackId),
            {
                status: "reviewed"
            }
        );

        await loadFeedback();

    } catch (error) {
        console.error("Feedback update error:", error);

        alert("Could not update feedback: " + error.message);
    }
}



// ========================================
// BUTTON EVENT DELEGATION
// ========================================

document.addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-action]");

    if (!button || !currentAdmin) return;

    const action = button.dataset.action;
    const id = button.dataset.id;

    if (!id) return;

    button.disabled = true;

    try {
        switch (action) {
            case "verify-report":
                await updateReport(id, "verified");
                break;

            case "reject-report":
                await updateReport(id, "rejected");
                break;

            case "assign-collector":
                await assignCollector(id);
                break;

            case "assign-report":
                await assignVerifiedReport(id);
                break;

            case "mark-progress":
                await updatePickup(id, {
                    status: "in_progress"
                });
                break;

            case "mark-collected":
                await updatePickup(id, {
                    status: "collected"
                });
                break;

            case "deactivate-collector":
                await changeCollectorStatus(id, false);
                break;

            case "reactivate-collector":
                await changeCollectorStatus(id, true);
                break;

            case "review-feedback":
                await markFeedbackReviewed(id);
                break;

            case "award-points":
                await awardEcoPoints(id);
                break;
        }

    } finally {
        button.disabled = false;
    }
});


// ========================================
// FEEDBACK FILTER BUTTONS
// ========================================

document.querySelectorAll(".feedback-filter").forEach(button => {
    button.addEventListener("click", () => {
        feedbackFilter = button.dataset.filter;

        document.querySelectorAll(".feedback-filter").forEach(btn => {
            btn.classList.toggle("active", btn === button);
        });

        displayFeedback();
    });
});


// ========================================
// ADMIN LOGOUT
// ========================================

const logoutButton = getElement("logoutBtn");

if (logoutButton) {
    logoutButton.addEventListener("click", async () => {
        try {
            await signOut(auth);
            window.location.href = "login.html";
        } catch (error) {
            console.error("Logout error:", error);
            alert("Logout failed: " + error.message);
        }
    });
}
