
import { auth, db } from "./firebase-config.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
    addDoc,
    collection,
    serverTimestamp,
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// ========================================
// FORM ELEMENTS
// ========================================

const form = document.getElementById("pickupForm");
const message = document.getElementById("pickupMessage");
const submitButton = form.querySelector('button[type="submit"]');
const pickupDateInput = document.getElementById("pickupDate");
const logoutBtn = document.getElementById("logoutBtn");

const addressField = document.getElementById("address");
const locationButton = document.getElementById("pickupUseLocation");
const locationStatus = document.getElementById("pickupLocationStatus");

const latitudeField = document.getElementById("pickupLatitude");
const longitudeField = document.getElementById("pickupLongitude");

let currentUser = null;
let isSubmitting = false;
let pickupCoordinates = null;

let pickupMap = null;
let pickupMarker = null;

// ========================================
// DATE AND MESSAGES
// ========================================

function setMinimumDate() {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");

    pickupDateInput.min = `${year}-${month}-${day}`;
}

setMinimumDate();

function showMessage(text, type = "info") {
    message.textContent = text;
    message.className = "pickup-message " + type;
}

// ========================================
// INITIALIZE MAP
// ========================================

function initializePickupMap() {
    if (typeof L === "undefined") {
        locationStatus.textContent = "Map library could not load. Refresh the page.";
        return;
    }

    const mapElement = document.getElementById("pickupMap");

    if (!mapElement) {
        console.error("Pickup map element not found.");
        return;
    }

    // Initial view only; this is not the user's GPS location.
    pickupMap = L.map("pickupMap").setView([28.4744, 77.5040], 12);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19
    }).addTo(pickupMap);

    // Select a location by clicking the map.
    pickupMap.on("click", async (event) => {
        await selectPickupLocation(event.latlng.lat, event.latlng.lng);
    });

    setTimeout(() => pickupMap.invalidateSize(), 300);
}

// ========================================
// SELECT LOCATION
// ========================================

async function selectPickupLocation(latitude, longitude) {
    pickupCoordinates = { latitude, longitude };

    latitudeField.value = latitude;
    longitudeField.value = longitude;

    if (!pickupMarker) {
        pickupMarker = L.marker([latitude, longitude], {
            draggable: true
        }).addTo(pickupMap);

        pickupMarker.on("dragend", async () => {
            const position = pickupMarker.getLatLng();
            await selectPickupLocation(position.lat, position.lng);
        });
    } else {
        pickupMarker.setLatLng([latitude, longitude]);
    }

    pickupMap.setView([latitude, longitude], 18);
    pickupMarker.bindPopup("Your selected pickup location").openPopup();

    await reverseGeocode(latitude, longitude);
}

// ========================================
// REVERSE GEOCODING - OPENSTREETMAP
// ========================================

async function reverseGeocode(latitude, longitude) {
    locationStatus.textContent = "Finding your street and sector address...";

    try {
        const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`
        );

        if (!response.ok) {
            throw new Error("Address lookup failed.");
        }

        const data = await response.json();
        const place = data.address || {};

        // Build a detailed address using available map data
        const streetParts = [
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

        // Remove empty and duplicate address components
        const parts = [...new Set(
            streetParts
                .filter(Boolean)
                .map(part => part.trim())
        )];

        const fullAddress = parts.join(", ");

        if (fullAddress.length >= 8) {
            addressField.value = fullAddress.slice(0, 300);

            locationStatus.textContent =
                "✓ Address found! You can edit it if any correction is needed";
        } else {
            addressField.value = "";

            locationStatus.textContent =
                "GPS captured, but full address unavailable. Please enter or correct your address manually.";
        }

    } catch (error) {
        console.error("Reverse geocoding error:", error);

        addressField.value = "";

        locationStatus.textContent =
            "GPS captured, but address lookup failed. Please enter a nearby landmark.";
    }
}
// ========================================
// GET ACTUAL GPS LOCATION
// ========================================

locationButton.addEventListener("click", () => {
    if (!navigator.geolocation) {
        locationStatus.textContent = "GPS is not supported by this browser.";
        return;
    }

    locationButton.disabled = true;
    locationStatus.textContent = "Detecting your actual GPS location...";

    navigator.geolocation.getCurrentPosition(
        async (position) => {
            try {
                const { latitude, longitude, accuracy } = position.coords;

                console.log("GPS coordinates:", latitude, longitude);
                console.log("GPS accuracy in metres:", accuracy);

                await selectPickupLocation(latitude, longitude);

                locationStatus.textContent +=
                    ` GPS accuracy: approximately ${Math.round(accuracy)} metres.`;

            } catch (error) {
                console.error("GPS map update failed:", error);
                locationStatus.textContent = "Could not update map location.";
            } finally {
                locationButton.disabled = false;
            }
        },
        (error) => {
            const errors = {
                1: "Location permission denied. Allow location access in browser settings.",
                2: "GPS location unavailable. Try again outdoors or enable device location.",
                3: "GPS request timed out. Please try again."
            };

            locationStatus.textContent =
                errors[error.code] || "Unable to detect your location.";

            locationButton.disabled = false;
        },
        {
            enableHighAccuracy: true,
            timeout: 30000,
            maximumAge: 0
        }
    );
});

// ========================================
// AUTHENTICATION
// ========================================

onAuthStateChanged(auth, async (user) => {
    currentUser = null;

    if (!user) {
        window.location.href = "login.html";
        return;
    }

    if (
        user.uid !== "Wxv6OwW2YpNMlgEAkSq4cI9kDEn1" &&
        !user.emailVerified
    ) {
        alert("Please verify your email before using EcoNex.");
        window.location.href = "login.html";
        return;
    }

    try {
        const userSnapshot = await getDoc(doc(db, "users", user.uid));

        if (!userSnapshot.exists()) {
            showMessage("Resident profile not found. Contact the administrator.", "error");

            form.querySelectorAll("input, textarea, select, button")
                .forEach(element => element.disabled = true);

            return;
        }

        const userData = userSnapshot.data();

        if (userData.role !== "resident") {
            if (userData.role === "admin") {
                window.location.href = "admin.html";
            } else if (userData.role === "collector") {
                window.location.href = "collector.html";
            } else {
                showMessage("Your account role is not recognized.", "error");
            }
            return;
        }

        currentUser = user;

    } catch (error) {
        console.error("Account verification error:", error);
        showMessage("Unable to verify your account. Please refresh.", "error");
    }
});

// ========================================
// START MAP
// ========================================

initializePickupMap();

// ========================================
// SUBMIT PICKUP REQUEST
// ========================================

form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    if (!currentUser) {
        showMessage("Please wait while your account is verified.", "error");
        return;
    }

    const address = addressField.value.trim();
    const wasteType = document.getElementById("wasteType").value;
    const description = document.getElementById("description").value.trim();
    const pickupDate = pickupDateInput.value;

    if (!pickupCoordinates) {
        showMessage("Please select your actual location using GPS or the map.", "error");
        return;
    }

    if (address.length < 8) {
        showMessage("Please enter a complete address or nearby landmark.", "error");
        return;
    }

    if (!wasteType) {
        showMessage("Please select a waste type.", "error");
        return;
    }

    if (description.length < 5) {
        showMessage("Please provide a more detailed waste description.", "error");
        return;
    }

    if (!pickupDate) {
        showMessage("Please select a preferred pickup date.", "error");
        return;
    }

    const [year, month, day] = pickupDate.split("-").map(Number);
    const selectedDate = new Date(year, month - 1, day);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (
        selectedDate.getFullYear() !== year ||
        selectedDate.getMonth() !== month - 1 ||
        selectedDate.getDate() !== day ||
        selectedDate < today
    ) {
        showMessage("Please select a valid date that is not in the past.", "error");
        return;
    }

    try {
        isSubmitting = true;
        submitButton.disabled = true;
        submitButton.textContent = "Submitting request...";

        const requestRef = await addDoc(collection(db, "pickupRequests"), {
            userId: currentUser.uid,
            address,
            latitude: pickupCoordinates.latitude,
            longitude: pickupCoordinates.longitude,
            wasteType,
            description,
            pickupDate,
            status: "pending",
            assignedTo: null,
            createdAt: serverTimestamp()
        });

        showMessage(
            "Pickup request submitted successfully! Ticket ID: " + requestRef.id,
            "success"
        );

        form.reset();
        pickupCoordinates = null;

        latitudeField.value = "";
        longitudeField.value = "";

        if (pickupMarker) {
            pickupMap.removeLayer(pickupMarker);
            pickupMarker = null;
        }

        locationStatus.textContent = "Select a location for your next request.";
        setMinimumDate();

    } catch (error) {
        console.error("Pickup request error:", error);

        showMessage(
            error.code === "permission-denied"
                ? "Permission denied. Your Firestore rules may need to allow latitude and longitude."
                : "Unable to submit your request. Please try again.",
            "error"
        );

    } finally {
        isSubmitting = false;
        submitButton.disabled = false;
        submitButton.innerHTML = 'Submit Pickup Request <span>→</span>';
    }
});

// ========================================
// LOGOUT
// ========================================

logoutBtn.addEventListener("click", async () => {
    try {
        await signOut(auth);
        window.location.href = "login.html";
    } catch (error) {
        console.error("Logout error:", error);
        showMessage("Unable to logout. Please try again.", "error");
    }
});
