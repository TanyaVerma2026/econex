
import { auth, db } from "./firebase-config.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
    doc,
    getDoc,
    collection,
    addDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// ========================================
// FORM ELEMENTS
// ========================================

const reportForm = document.getElementById("reportForm");
const reportLocation = document.getElementById("reportLocation");
const wasteCategory = document.getElementById("wasteCategory");
const reportDescription = document.getElementById("reportDescription");
const reportPickupDate = document.getElementById("reportPickupDate");
const submitReportBtn = document.getElementById("submitReportBtn");
const reportMessage = document.getElementById("reportMessage");
const logoutBtn = document.getElementById("logoutBtn");

const locationButton = document.getElementById("reportUseLocation");
const locationStatus = document.getElementById("reportLocationStatus");
const latitudeField = document.getElementById("reportLatitude");
const longitudeField = document.getElementById("reportLongitude");

let currentUser = null;
let profileReady = false;
let isSubmitting = false;

let reportCoordinates = null;
let reportMap = null;
let reportMarker = null;

// ========================================
// DATE
// ========================================

function getLocalDateString() {
    const today = new Date();

    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

if (reportPickupDate) {
    reportPickupDate.min = getLocalDateString();
}

// ========================================
// MESSAGE
// ========================================

function showMessage(message, type = "info") {
    if (!reportMessage) return;

    reportMessage.textContent = message;
    reportMessage.className = "report-message " + type;
}

// ========================================
// MAP INITIALIZATION
// ========================================

function initializeReportMap() {
    const mapElement = document.getElementById("reportMap");

    if (!mapElement) {
        console.error("Report map container not found.");
        return;
    }

    if (!window.L) {
        console.error("Leaflet library is not loaded.");
        if (locationStatus) {
            locationStatus.textContent = "Map library could not load. You can enter the address manually.";
        }
        return;
    }

    if (reportMap) return;

    // Initial map view: Greater Noida
    // This is only the starting view, not the user's GPS position.
    reportMap = L.map("reportMap").setView(
        [28.4744, 77.5040],
        13
    );

    L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            maxZoom: 19
        }
    ).addTo(reportMap);

    // Select location by clicking on map
    reportMap.on("click", async function (event) {
        await selectReportLocation(
            event.latlng.lat,
            event.latlng.lng
        );
    });

    // Fix map sizing after page layout loads
    setTimeout(() => {
        reportMap.invalidateSize();
    }, 300);
}

// ========================================
// SELECT LOCATION AND PLACE MARKER
// ========================================

async function selectReportLocation(latitude, longitude) {
    if (!reportMap) return;

    reportCoordinates = {
        latitude,
        longitude
    };

    if (latitudeField) {
        latitudeField.value = latitude;
    }

    if (longitudeField) {
        longitudeField.value = longitude;
    }

    if (!reportMarker) {
        reportMarker = L.marker(
            [latitude, longitude],
            { draggable: true }
        ).addTo(reportMap);

        // Update location when marker is dragged
        reportMarker.on("dragend", async function (event) {
            const position = event.target.getLatLng();

            await selectReportLocation(
                position.lat,
                position.lng
            );
        });

    } else {
        reportMarker.setLatLng([latitude, longitude]);
    }

    reportMap.setView([latitude, longitude], 18);

    await reverseGeocode(latitude, longitude);
}

// ========================================
// REVERSE GEOCODING - OPENSTREETMAP
// ========================================

async function reverseGeocode(latitude, longitude) {
    if (locationStatus) {
        locationStatus.textContent = "Finding street and sector address...";
    }

    try {
        const url =
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`;

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error("Address lookup failed.");
        }

        const data = await response.json();
        const place = data.address || {};

        const addressParts = [
            place.house_number,
            place.road,
            place.pedestrian,
            place.residential,
            place.neighbourhood,
            place.suburb,
            place.quarter,
            place.city_district,
            place.city,
            place.town,
            place.village,
            place.county,
            place.state_district,
            place.state,
            place.postcode,
            place.country
        ];

        const parts = [...new Set(
            addressParts
                .filter(Boolean)
                .map(part => part.trim())
        )];

        const fullAddress = parts.join(", ");

        if (fullAddress.length >= 8) {
            // Automatically fill address.
            // Resident can manually edit this field.
            reportLocation.value = fullAddress.slice(0, 300);

            if (locationStatus) {
                locationStatus.textContent =
                    "✓ Address found! You can edit it or move the map pin.";
            }
        } else {
            if (locationStatus) {
                locationStatus.textContent =
                    "GPS saved, but street details were unavailable. Enter the address or landmark manually.";
            }
        }

    } catch (error) {
        console.error("Reverse geocoding error:", error);

        if (locationStatus) {
            locationStatus.textContent =
                "GPS saved, but address lookup failed. Please enter the address manually.";
        }
    }
}

// ========================================
// USE LIVE GPS LOCATION
// ========================================

if (locationButton) {
    locationButton.addEventListener("click", () => {
        if (!navigator.geolocation) {
            if (locationStatus) {
                locationStatus.textContent =
                    "Your browser does not support GPS location.";
            }
            return;
        }

        locationButton.disabled = true;

        if (locationStatus) {
            locationStatus.textContent =
                "Requesting your current location...";
        }

        navigator.geolocation.getCurrentPosition(
            async (position) => {
                try {
                    const latitude = position.coords.latitude;
                    const longitude = position.coords.longitude;

                    await selectReportLocation(
                        latitude,
                        longitude
                    );

                } catch (error) {
                    console.error("GPS map error:", error);

                    if (locationStatus) {
                        locationStatus.textContent =
                            "Could not display the location. Please select it manually on the map.";
                    }
                } finally {
                    locationButton.disabled = false;
                }
            },

            (error) => {
                const messages = {
                    1: "Location permission denied. Please enter the address manually.",
                    2: "Your location is unavailable. Please try again.",
                    3: "Location request timed out. Please try again."
                };

                if (locationStatus) {
                    locationStatus.textContent =
                        messages[error.code] ||
                        "Unable to get your location.";
                }

                locationButton.disabled = false;
            },

            {
                enableHighAccuracy: true,
                timeout: 30000,
                maximumAge: 0
            }
        );
    });
}

// ========================================
// AUTHENTICATION AND PROFILE CHECK
// ========================================

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }

    if (
        user.uid !== "Wxv6OwW2YpNMlgEAkSq4cI9kDEn1" &&
        !user.emailVerified
    ) {
        alert(
            "Please verify your email before using EcoNex. Check your inbox, then log in again."
        );

        window.location.href = "login.html";
        return;
    }

    currentUser = user;
    profileReady = false;

    if (submitReportBtn) {
        submitReportBtn.disabled = true;
    }

    try {
        const userRef = doc(db, "users", user.uid);
        const userSnapshot = await getDoc(userRef);

        if (!userSnapshot.exists()) {
            showMessage(
                "Resident profile not found. Please contact the administrator.",
                "error"
            );
            return;
        }

        const userData = userSnapshot.data();

        if (userData.role !== "resident") {
            if (userData.role === "admin") {
                window.location.href = "admin.html";
            } else if (userData.role === "collector") {
                window.location.href = "collector.html";
            } else {
                showMessage(
                    "Your account role is not recognized.",
                    "error"
                );
            }
            return;
        }

        profileReady = true;

        if (submitReportBtn) {
            submitReportBtn.disabled = false;
        }

    } catch (error) {
        console.error("Profile verification error:", error);

        showMessage(
            "Unable to verify your account. Please refresh the page.",
            "error"
        );
    }
});

// ========================================
// SUBMIT DUMPING REPORT
// ========================================

if (reportForm) {
    reportForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        if (isSubmitting) return;

        if (!currentUser || !profileReady) {
            showMessage(
                "Your account is not ready. Please refresh the page.",
                "error"
            );
            return;
        }

        const location = reportLocation.value.trim();
        const category = wasteCategory.value;
        const description = reportDescription.value.trim();
        const pickupDate = reportPickupDate.value;

        if (location.length < 8) {
            showMessage(
                "Please enter a detailed location (at least 8 characters).",
                "error"
            );
            reportLocation.focus();
            return;
        }

        if (!category) {
            showMessage("Please select a waste category.", "error");
            wasteCategory.focus();
            return;
        }

        if (!pickupDate) {
            showMessage("Please select a preferred pickup date.", "error");
            reportPickupDate.focus();
            return;
        }

        if (pickupDate < getLocalDateString()) {
            showMessage("Pickup date cannot be in the past.", "error");
            reportPickupDate.focus();
            return;
        }

        if (description.length < 10) {
            showMessage(
                "Please provide more details (at least 10 characters).",
                "error"
            );
            reportDescription.focus();
            return;
        }

        isSubmitting = true;

        if (submitReportBtn) {
            submitReportBtn.disabled = true;
            submitReportBtn.textContent = "Submitting...";
        }

        showMessage("Submitting your community report...", "info");

        try {
            const reportData = {
                userId: currentUser.uid,
                location: location,
                wasteCategory: category,
                description: description,
                pickupDate: pickupDate,
                imageUrl: "",
                verificationStatus: "pending",
                createdAt: serverTimestamp()
            };

            // Save coordinates only when a map/GPS location was selected.
            if (reportCoordinates) {
                reportData.latitude = reportCoordinates.latitude;
                reportData.longitude = reportCoordinates.longitude;
            }

            const reportRef = await addDoc(
                collection(db, "dumpingReports"),
                reportData
            );

            showMessage(
                "Report submitted successfully! Your Report ID is: " +
                reportRef.id +
                ". It is now pending review.",
                "success"
            );

            reportForm.reset();

            reportCoordinates = null;
            reportMarker = null;

            if (locationStatus) {
                locationStatus.textContent = "";
            }

            if (reportMap) {
                reportMap.setView([28.4744, 77.5040], 13);
            }

        } catch (error) {
            console.error("Report submission error:", error);

            if (error.code === "permission-denied") {
                showMessage(
                    "Permission denied. Please check your Firestore security rules.",
                    "error"
                );
            } else {
                showMessage(
                    "Unable to submit your report. Please try again.",
                    "error"
                );
            }

        } finally {
            isSubmitting = false;

            if (submitReportBtn) {
                submitReportBtn.disabled = !profileReady;
                submitReportBtn.innerHTML =
                    'Submit Community Report <span>→</span>';
            }
        }
    });
}

// ========================================
// LOGOUT
// ========================================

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

// ========================================
// START MAP
// ========================================

initializeReportMap();
