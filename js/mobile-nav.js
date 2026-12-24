// =====================================
// ECONEX COMMON MOBILE NAVIGATION
// =====================================

document.addEventListener("DOMContentLoaded", function () {

    const menus = [
        {
            button: "landingMenuToggle",
            nav: "landingNav"
        },
        {
            button: "dashboardMenuToggle",
            nav: "econexNav"
        }
    ];

    menus.forEach(function (menu) {

        const toggle = document.getElementById(menu.button);
        const nav = document.getElementById(menu.nav);

        if (!toggle || !nav) return;

        function closeMenu() {
            nav.classList.remove("mobile-open");
            toggle.classList.remove("active");

            nav.style.display = window.innerWidth <= 900 ? "none" : "";

            toggle.setAttribute("aria-expanded", "false");
            toggle.setAttribute("aria-label", "Open navigation menu");
        }

        function openMenu() {
            nav.classList.add("mobile-open");
            toggle.classList.add("active");
            nav.style.display = "flex";

            toggle.setAttribute("aria-expanded", "true");
            toggle.setAttribute("aria-label", "Close navigation menu");
        }

        if (window.innerWidth <= 900) {
            closeMenu();
        }

        toggle.addEventListener("click", function (event) {
            event.stopPropagation();

            if (toggle.getAttribute("aria-expanded") === "true") {
                closeMenu();
            } else {
                openMenu();
            }
        });

        nav.querySelectorAll("a").forEach(function (link) {
            link.addEventListener("click", closeMenu);
        });

        document.addEventListener("click", function (event) {
            if (!toggle.contains(event.target) && !nav.contains(event.target)) {
                closeMenu();
            }
        });

        window.addEventListener("resize", function () {
            if (window.innerWidth > 900) {
                closeMenu();
            }
        });

    });

    console.log("EcoNex mobile navigation initialized!");

});