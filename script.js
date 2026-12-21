// Safe URL helper: allow only http: and https: links
function toSafeHttpUrl(rawValue) {
    try {
        const parsed = new URL(String(rawValue || "").trim());
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
            return parsed.toString();
        }
        return "";
    } catch (_) {
        return "";
    }
}

// 1. Find the mobile menu button and navigation list
const menuToggle = document.getElementById("menuToggle");
const navLinks = document.getElementById("navLinks");

// 2. Only attach menu events if both elements exist on the page
if (menuToggle && navLinks) {
    menuToggle.addEventListener("click", function () {
        navLinks.classList.toggle("active");
        const isOpen = navLinks.classList.contains("active");

        menuToggle.setAttribute("aria-expanded", isOpen);
        menuToggle.setAttribute(
            "aria-label",
            isOpen ? "Close navigation menu" : "Open navigation menu"
        );
        menuToggle.textContent = isOpen ? "✕" : "☰";
    });

    const navigationItems = navLinks.querySelectorAll("a");
    navigationItems.forEach(function (link) {
        link.addEventListener("click", function () {
            navLinks.classList.remove("active");
            menuToggle.setAttribute("aria-expanded", "false");
            menuToggle.setAttribute("aria-label", "Open navigation menu");
            menuToggle.textContent = "☰";
        });
    });
}

// 3. Task 15 enquiry form validation (demonstration only — no data stored)
const contactForm = document.getElementById("contactForm");
const formMessage = document.getElementById("formMessage");

if (contactForm && formMessage) {
    const fields = {
        name: document.getElementById("name"),
        email: document.getElementById("email"),
        phone: document.getElementById("phone"),
        service: document.getElementById("service"),
        message: document.getElementById("message")
    };

    const errors = {
        name: document.getElementById("nameError"),
        email: document.getElementById("emailError"),
        phone: document.getElementById("phoneError"),
        service: document.getElementById("serviceError"),
        message: document.getElementById("messageError")
    };

    function setError(key, text) {
        if (!fields[key] || !errors[key]) return;
        errors[key].textContent = text;
        fields[key].classList.toggle("input-invalid", Boolean(text));
    }

    contactForm.addEventListener("submit", function (event) {
        event.preventDefault();
        formMessage.textContent = "";
        formMessage.className = "";

        let isValid = true;

        const nameVal = fields.name ? fields.name.value.trim() : "";
        const emailVal = fields.email ? fields.email.value.trim() : "";
        const phoneVal = fields.phone ? fields.phone.value.trim() : "";
        const serviceVal = fields.service ? fields.service.value.trim() : "";
        const messageVal = fields.message ? fields.message.value.trim() : "";

        if (nameVal.length < 2) {
            setError("name", "Please enter your name (at least 2 characters).");
            isValid = false;
        } else {
            setError("name", "");
        }

        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailPattern.test(emailVal)) {
            setError("email", "Please enter a valid email address.");
            isValid = false;
        } else {
            setError("email", "");
        }

        const digitsOnly = phoneVal.replace(/\D/g, "");
        if (digitsOnly.length < 10 || digitsOnly.length > 14) {
            setError("phone", "Please enter a valid phone number (10 to 14 digits).");
            isValid = false;
        } else {
            setError("phone", "");
        }

        if (!serviceVal) {
            setError("service", "Please choose a service or listing type.");
            isValid = false;
        } else {
            setError("service", "");
        }

        if (messageVal.length < 10) {
            setError("message", "Please write at least 10 characters about your project.");
            isValid = false;
        } else {
            setError("message", "");
        }

        if (isValid) {
            formMessage.className = "form-success";
            formMessage.textContent =
                "Demo submission valid for " + serviceVal +
                ". No real data was saved or sent.";
            contactForm.reset();
        }
    });
}

// 4. Automatically highlight the active page link in the header
const rawPage = window.location.pathname.split("/").pop() || "index.html";
const currentPage = rawPage === "listing.html" ? "services.html" : rawPage;
const headerLinks = document.querySelectorAll("#navLinks a");

headerLinks.forEach(function (link) {
    const linkPage = link.getAttribute("href");
    if (linkPage === currentPage) {
        link.classList.add("active-link");
        link.setAttribute("aria-current", "page");
    } else {
        link.classList.remove("active-link");
        link.removeAttribute("aria-current");
    }
});

// 5. Task 16 FAQ accordion: keep only one question open at a time
const faqItems = document.querySelectorAll("#faqList .faq-item");

faqItems.forEach(function (item) {
    item.addEventListener("toggle", function () {
        if (!item.open) return;

        faqItems.forEach(function (otherItem) {
            if (otherItem !== item && otherItem.open) {
                otherItem.open = false;
            }
        });
    });
});

// 6. Interactive NGN marketplace live search on services.html (category buttons link to listing.html)
const marketGrid = document.getElementById("marketGrid");
const marketSearch = document.getElementById("marketSearch");
const marketEmpty = document.getElementById("marketEmpty");

if (marketGrid && marketSearch && marketEmpty) {
    const listings = [
        { type: "gig", label: "Fixed Gig", title: "Responsive Business Website (5 Pages)", city: "Port Harcourt", price: "₦150,000", service: "Web Design and Development" },
        { type: "milestone", label: "Milestone", title: "Paystack Checkout & Order Dashboard", city: "Lagos", price: "₦450,000 (3 milestones)", service: "Software Development" },
        { type: "task", label: "Micro-Task", title: "Verify 10 Storefront Links (Screenshot Proof)", city: "Remote (Nigeria)", price: "₦3,500", service: "Virtual Assistance" },
        { type: "job", label: "Job Role", title: "Product UI/UX Designer (Hybrid Template)", city: "Abuja", price: "₦350,000 / month", service: "UI/UX Design" }
    ];

    function renderListings() {
        const query = marketSearch.value.trim().toLowerCase();
        marketGrid.textContent = "";

        const matches = listings.filter(function (item) {
            return (
                !query ||
                item.title.toLowerCase().includes(query) ||
                item.city.toLowerCase().includes(query) ||
                item.label.toLowerCase().includes(query)
            );
        });

        marketEmpty.hidden = matches.length > 0;

        matches.forEach(function (item) {
            const card = document.createElement("article");
            card.className = "service-card";

            const tag = document.createElement("p");
            tag.className = "eyebrow";
            tag.textContent = item.label + " · " + item.city;

            const heading = document.createElement("h3");
            heading.textContent = item.title;

            const meta = document.createElement("p");
            meta.className = "market-meta";
            meta.textContent = item.price;

            const link = document.createElement("a");
            link.className = "text-link";
            link.href = "contact.html?service=" + encodeURIComponent(item.service);
            link.textContent = "Enquire or Apply ->";

            card.append(tag, heading, meta, link);
            marketGrid.appendChild(card);
        });
    }

    marketSearch.addEventListener("input", renderListings);
    renderListings();
}

// Pre-select the matching service dropdown option when arriving from a listing
const urlParams = new URLSearchParams(window.location.search);
const requestedService = urlParams.get("service");
const serviceSelect = document.getElementById("service");
if (requestedService && serviceSelect) {
    serviceSelect.value = requestedService;
}

// 7. Dedicated listing.html page + proof submission (localStorage fallback when static)
const categoryGrid = document.getElementById("categoryGrid");
const proofForm = document.getElementById("proofForm");

if (categoryGrid) {
    const currentType = urlParams.get("type") || "all";

    const categoryMeta = {
        all: ["ALL CATEGORIES", "All NGN Listings"],
        gig: ["FIXED-PRICE GIGS", "Fixed Gig Packages (₦)"],
        milestone: ["MILESTONE CONTRACTS", "Milestone Projects (₦)"],
        task: ["PROOF-BASED MICRO-TASKS", "Open Micro-Tasks (₦)"],
        job: ["TEMPLATED JOB ROLES", "Formal Job Openings (₦)"]
    };

    const meta = categoryMeta[currentType] || categoryMeta.all;
    const eyebrowEl = document.getElementById("listingEyebrow");
    const titleEl = document.getElementById("listingTitle");
    if (eyebrowEl) eyebrowEl.textContent = meta[0];
    if (titleEl) titleEl.textContent = meta[1];

    document.querySelectorAll("[data-cat]").forEach(function (link) {
        link.classList.toggle("active-filter", link.getAttribute("data-cat") === currentType);
    });

    const fallbackItems = [
        { id: 1, type: "gig", label: "Fixed Gig", title: "5-Page Responsive Business Website", city: "Port Harcourt", reward_ngn: 150000, proof_rule: "Live URL + source zip" },
        { id: 2, type: "milestone", label: "Milestone", title: "Paystack Checkout & Escrow Dashboard", city: "Lagos", reward_ngn: 450000, proof_rule: "Test webhook logs + demo video" },
{ id: 3, type: "task", label: "Micro-Task", title: "Audit 10 Local Storefront Links for Mobile Overflow", city: "Remote (Nigeria)", reward_ngn: 3500, proof_rule: "Screenshot URL + broken-link note" },
{ id: 4, type: "task", label: "Micro-Task", title: "Verify 5 Tech Hub Opening Hours in Rivers & Lagos", city: "Rivers / Lagos", reward_ngn: 2500, proof_rule: "Public map link + hours text" },
{ id: 5, type: "job", label: "Job Role", title: "Junior Frontend Developer (Hybrid Template)", city: "Abuja", reward_ngn: 320000, proof_rule: "Portfolio link + screening answers" }
];
function loadItems() {
const items = fallbackItems.filter(function (i) {
return currentType === "all" || i.type === currentType;
});
categoryGrid.textContent = "";
const taskSelect = document.getElementById("taskSelect");
if (taskSelect) taskSelect.textContent = "";
items.forEach(function (item) {
const card = document.createElement("article");
card.className = "service-card";
const tag = document.createElement("p");
tag.className = "eyebrow";
tag.textContent = item.label + " · " + item.city;
const h3 = document.createElement("h3");
h3.textContent = item.title;
const price = document.createElement("p");
price.className = "market-meta";
price.textContent = "₦" + Number(item.reward_ngn).toLocaleString("en-NG");
const rule = document.createElement("p");
rule.textContent = "Required proof: " + item.proof_rule;
card.append(tag, h3, price, rule);
categoryGrid.appendChild(card);
if (taskSelect) {
const opt = document.createElement("option");
opt.value = String(item.id);
opt.textContent = item.title + " (₦" + Number(item.reward_ngn).toLocaleString("en-NG") + ")";
taskSelect.appendChild(opt);
}
});
}
function loadSubmissions() {
const list = document.getElementById("submissionList");
if (!list) return;
const rows = JSON.parse(localStorage.getItem("geox_submissions") || "[]");
list.textContent = "";
rows.forEach(function (row) {
const li = document.createElement("li");
li.textContent = row.worker_name + " — " + row.status + " (" + row.proof_url + ")";
list.appendChild(li);
});
}
if (proofForm) {
proofForm.addEventListener("submit", function (event) {
event.preventDefault();
const statusEl = document.getElementById("proofStatus");
const safeUrl = toSafeHttpUrl(document.getElementById("proofUrl").value);
if (!safeUrl) {
statusEl.textContent = "Please enter a valid http:// or https:// proof URL.";
return;
}
const payload = {
task_id: Number(document.getElementById("taskSelect").value),
worker_name: document.getElementById("workerName").value.trim(),
proof_url: safeUrl,
notes: document.getElementById("proofNotes").value.trim(),
status: "pending_review (local demo)"
};
const saved = JSON.parse(localStorage.getItem("geox_submissions") || "[]");
saved.unshift(payload);
localStorage.setItem("geox_submissions", JSON.stringify(saved));
statusEl.textContent = "Saved in browser demo storage (not sent to a live server).";
proofForm.reset();
loadSubmissions();
});
}
loadItems();
loadSubmissions();
}
// 8. Live GEO X API integration layered onto index.html
const geoxCategories = document.getElementById("geoxCategories");
const geoxAuthForm = document.getElementById("geoxAuthForm");
function formatNgnFromKobo(kobo) {
return "₦" + (Number(kobo || 0) / 100).toLocaleString("en-NG");
}
function fillCardGrid(containerId, items, emptyText, builder) {
const el = document.getElementById(containerId);
if (!el) return;
el.textContent = "";
if (!items.length) {
const p = document.createElement("p");
p.className = "section-intro";
p.textContent = emptyText;
el.appendChild(p);
return;
}
items.forEach(function (item) {
el.appendChild(builder(item));
});
}
async function refreshGeoxMarketplace() {
if (!geoxCategories) return;
const q = encodeURIComponent((document.getElementById("geoxSearchInput")?.value || "").trim());
const cat = document.getElementById("geoxCategorySelect")?.value || "0";
try {
const [cats, freelancers, jobs, services] = await Promise.all([
fetch("/api/categories").then(function (r) { return r.json(); }),
fetch("/api/freelancers?q=" + q).then(function (r) { return r.json(); }),
fetch("/api/jobs?q=" + q + "&category_id=" + cat).then(function (r) { return r.json(); }),
fetch("/api/services?category_id=" + cat).then(function (r) { return r.json(); })
]);
const catSelect = document.getElementById("geoxCategorySelect");
if (catSelect && catSelect.options.length === 1) {
cats.forEach(function (c) {
const opt = document.createElement("option");
opt.value = String(c.id);
opt.textContent = c.name;
catSelect.appendChild(opt);
});
}
fillCardGrid("geoxCategories", cats, "No active categories.", function (c) {
const card = document.createElement("article");
card.className = "service-card";
const h3 = document.createElement("h3");
h3.textContent = c.name;
card.appendChild(h3);
return card;
});
fillCardGrid("geoxFreelancers", freelancers, "No registered freelancers yet.", function (f) {
const card = document.createElement("article");
card.className = "service-card";
const h3 = document.createElement("h3");
h3.textContent = f.full_name;
const p = document.createElement("p");
p.textContent = (f.headline || f.skills || "Freelancer") + " · " + formatNgnFromKobo(f.hourly_rate_kobo) + "/hr";
card.append(h3, p);
return card;
});
fillCardGrid("geoxJobs", jobs, "No open jobs posted yet.", function (j) {
const card = document.createElement("article");
card.className = "service-card";
const h3 = document.createElement("h3");
h3.textContent = j.title;
const p = document.createElement("p");
p.textContent = j.category_name + " · " + formatNgnFromKobo(j.budget_kobo);
card.append(h3, p);
return card;
});
fillCardGrid("geoxServices", services, "No service packages published yet.", function (s) {
const card = document.createElement("article");
card.className = "service-card";
const h3 = document.createElement("h3");
h3.textContent = s.title;
const p = document.createElement("p");
p.textContent = "Basic " + formatNgnFromKobo(s.basic_price_kobo) + " · Standard " + formatNgnFromKobo(s.standard_price_kobo) + " · Premium " + formatNgnFromKobo(s.premium_price_kobo);
card.append(h3, p);
return card;
});
} catch (_) {
// Backend server not running; keep static sections visible
}
}
async function refreshSessionWallet() {
const walletInfo = document.getElementById("geoxWalletInfo");
if (!walletInfo) return;
try {
const res = await fetch("/api/auth/me");
const data = await res.json();
if (data.user && data.wallet) {
walletInfo.textContent =
data.user.full_name + " (" + data.user.role + ") · Available: " +
formatNgnFromKobo(data.wallet.available_kobo) + " · Pending/Held: " +
formatNgnFromKobo(data.wallet.pending_kobo);
}
} catch (_) {}
}
document.getElementById("geoxSearchForm")?.addEventListener("submit", function (e) {
e.preventDefault();
refreshGeoxMarketplace();
});
geoxAuthForm?.addEventListener("submit", async function (e) {
e.preventDefault();
const form = new FormData(e.target);
const mode = form.get("mode");
const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
const payload = Object.fromEntries(form.entries());
const statusEl = document.getElementById("geoxAuthStatus");
const res = await fetch(endpoint, {
method: "POST",
headers: { "Content-Type": "application/json" },
body: JSON.stringify(payload)
});
const data = await res.json();
statusEl.textContent = res.ok
? "Signed in as " + data.full_name + " (" + data.role + ")."
: data.error || "Authentication failed.";
if (res.ok) {
refreshSessionWallet();
refreshGeoxMarketplace();
}
});
refreshGeoxMarketplace();
refreshSessionWallet();