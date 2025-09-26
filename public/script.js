// Global variables
let currentUser = null;
const API_URL = "/api";
const confirmModal = new bootstrap.Modal(
  document.getElementById("confirmModal")
);
let confirmCallback = null;
// Secret admin access variables
let secretClickCount = 0;
let secretClickTimer = null;
const ADMIN_SECRET_CODE = "library";
let keySequence = "";
let userNotifications = []; // Store user notifications
let socket = null; // Socket.IO client
let notificationOffset = 0; // For pagination
const NOTIFICATIONS_LIMIT = 10; // Number of notifications to load per page

// Polling intervals (in milliseconds)
const NOTIFICATION_POLL_INTERVAL = 30000; // 30 seconds
const USER_DATA_POLL_INTERVAL = 60000; // 60 seconds
const BOOK_STATUS_POLL_INTERVAL = 60000; // 60 seconds

// Store polling timers to clear them when needed
let notificationPollTimer = null;
let userDataPollTimer = null;
let bookStatusPollTimer = null;
let borrowsPollTimer = null;
let currentViewedBookId = null; // Track currently viewed book

// Add a variable to track shown notification IDs
let shownNotificationIds = [];

// Helper function to handle image paths
function getBookImageUrl(imageUrl, size = "medium") {
  if (!imageUrl) return "/uploads/books/placeholder.svg";

  // If it's already a full URL, return it
  if (imageUrl.startsWith("http://") || imageUrl.startsWith("https://")) {
    return imageUrl;
  }

  // Check if this is one of our processed images
  if (
    imageUrl.includes("_thumb") ||
    imageUrl.includes("_medium") ||
    imageUrl.includes("_original")
  ) {
    // The imageUrl is already pointing to a specific size
    return imageUrl.startsWith("/") ? imageUrl : `/${imageUrl}`;
  }

  // If size is specified and the path doesn't already include a size indicator
  if (
    size &&
    !imageUrl.includes("_thumb") &&
    !imageUrl.includes("_medium") &&
    !imageUrl.includes("_original")
  ) {
    // Extract paths to convert between sizes
    const basePath = imageUrl.substring(0, imageUrl.lastIndexOf("/") + 1);
    const filename = imageUrl.substring(imageUrl.lastIndexOf("/") + 1);
    const filenameParts = filename.split(".");
    const extension = filenameParts.pop();
    const nameWithoutExt = filenameParts.join(".");

    // Determine size path
    if (size === "thumbnail") {
      return basePath + "thumbnails/" + nameWithoutExt + "_thumb." + extension;
    } else if (size === "medium") {
      return basePath + "medium/" + nameWithoutExt + "_medium." + extension;
    }
  }

  // If it's a relative path, ensure it starts with a slash
  if (!imageUrl.startsWith("/")) {
    return `/${imageUrl}`;
  }

  return imageUrl;
}

// Page initialization
document.addEventListener("DOMContentLoaded", () => {
  // Check if user is logged in
  const storedUser = localStorage.getItem("user");
  if (storedUser) {
    currentUser = JSON.parse(storedUser);
    updateNavigation(true);

    // Connect to Socket.IO and authenticate
    connectToSocketIO();

    // Fetch notifications for the logged-in user
    fetchUserNotifications();

    // Start real-time update polling
    startRealTimeUpdates();
  } else {
    updateNavigation(false);
  }

  // Create notifications container
  createNotificationsContainer();

  // Add event listeners
  document.getElementById("form-login").addEventListener("submit", handleLogin);
  document
    .getElementById("form-register")
    .addEventListener("submit", handleRegister);
  document
    .getElementById("search-input")
    .addEventListener("keypress", function (e) {
      if (e.key === "Enter") {
        searchBooks();
      }
    });

  // Secret admin access methods
  setupSecretAdminAccess();
  // Check URL for secret parameter
  checkUrlForSecret();

  // Load home page
  showHomePage();
});

// Connect to Socket.IO
function connectToSocketIO() {
  // Connect to Socket.IO server
  socket = io();

  // Authentication with the server
  if (currentUser && currentUser.id) {
    socket.emit("authenticate", currentUser);
  }

  // Listen for new notifications
  socket.on("notification", (notification) => {
    // Add new notification to the list
    userNotifications.unshift(notification);

    // Update notifications dropdown
    updateNotificationsDropdown();

    // Show toast notification
    showNotificationToast(notification);

    // Update badge count
    updateNotificationBadge();

    // Check if this is a library card update notification and handle it specifically
    if (
      notification.type === "admin" &&
      notification.message.includes("library card has been updated")
    ) {
      // Extract the new card number from the notification message
      const match = notification.message.match(
        /new card number is ([A-Z0-9-]+)\./i
      );
      if (match && match[1]) {
        const newCardNumber = match[1];

        // Update the current user's card number
        if (currentUser) {
          currentUser.libraryCardNumber = newCardNumber;
          localStorage.setItem("user", JSON.stringify(currentUser));

          // Update all UI elements
          updateUserProfileUI();

          // Force show a success message regardless of which page we're on
          showCardStatusMessage(
            "success",
            "Your library card has been updated! The new number is displayed below."
          );

          console.log(
            "Library card immediately updated from notification:",
            newCardNumber
          );
        }
      }
    }
  });

  console.log("Connected to Socket.IO");
}

// Update navigation based on login status
function updateNavigation(isLoggedIn) {
  const navLogin = document.getElementById("nav-login");
  const navRegister = document.getElementById("nav-register");
  const navUserDropdown = document.getElementById("nav-user-dropdown");
  const navBorrows = document.getElementById("nav-borrows");
  const navNotifications = document.getElementById("nav-notifications");

  if (isLoggedIn) {
    navLogin.classList.add("d-none");
    navRegister.classList.add("d-none");
    navUserDropdown.classList.remove("d-none");
    navBorrows.classList.remove("d-none");
    navNotifications.classList.remove("d-none");

    // Set user name
    document.getElementById("user-name").textContent = currentUser.name;

    // Fetch unread notification count
    fetchUnreadNotificationCount();
  } else {
    navLogin.classList.remove("d-none");
    navRegister.classList.remove("d-none");
    navUserDropdown.classList.add("d-none");
    navBorrows.classList.add("d-none");
    navNotifications.classList.add("d-none");
  }
}

// Start real-time update polling
function startRealTimeUpdates() {
  if (!currentUser) return;

  // Clear any existing timers
  stopRealTimeUpdates();

  // Start polling for notifications
  fetchUserNotifications(); // Initial fetch
  notificationPollTimer = setInterval(
    fetchUserNotifications,
    NOTIFICATION_POLL_INTERVAL
  );

  // Start polling for user data updates (library card, etc.)
  pollUserDataUpdates(); // Initial check
  userDataPollTimer = setInterval(pollUserDataUpdates, USER_DATA_POLL_INTERVAL);

  // Start polling for book status updates if viewing a book
  if (currentViewedBookId) {
    pollBookStatusUpdates();
    bookStatusPollTimer = setInterval(
      pollBookStatusUpdates,
      BOOK_STATUS_POLL_INTERVAL
    );
  }

  console.log("Real-time updates started");
}

// Stop all polling timers
function stopRealTimeUpdates() {
  if (notificationPollTimer) {
    clearInterval(notificationPollTimer);
    notificationPollTimer = null;
  }

  if (userDataPollTimer) {
    clearInterval(userDataPollTimer);
    userDataPollTimer = null;
  }

  if (bookStatusPollTimer) {
    clearInterval(bookStatusPollTimer);
    bookStatusPollTimer = null;
  }

  if (borrowsPollTimer) {
    clearInterval(borrowsPollTimer);
    borrowsPollTimer = null;
  }

  console.log("Real-time updates stopped");
}

// Poll for user data updates (library card, etc.)
async function pollUserDataUpdates() {
  if (!currentUser || !currentUser.id) return;

  try {
    const userData = await refreshUserData();
    if (userData) {
      let needsUIRefresh = false;

      // Check for library card updates
      if (userData.libraryCardNumber !== currentUser.libraryCardNumber) {
        console.log("Library card number updated from server");

        // Update current user object
        currentUser.libraryCardNumber = userData.libraryCardNumber;
        localStorage.setItem("user", JSON.stringify(currentUser));
        needsUIRefresh = true;
      }

      // Check for other user data updates
      if (
        userData.name !== currentUser.name ||
        userData.email !== currentUser.email ||
        userData.contactNumber !== currentUser.contactNumber
      ) {
        // Update current user with new data
        currentUser.name = userData.name || currentUser.name;
        currentUser.email = userData.email || currentUser.email;
        currentUser.contactNumber =
          userData.contactNumber || currentUser.contactNumber;
        localStorage.setItem("user", JSON.stringify(currentUser));
        needsUIRefresh = true;
      }

      // Only update UI if something changed and we're viewing the profile
      if (needsUIRefresh) {
        // Update UI if on profile page
        updateUserProfileUI();
      }
    }
  } catch (error) {
    console.error("Error polling user data updates:", error);
  }
}

// Helper function to update user profile UI elements
function updateUserProfileUI() {
  // Update card info if on profile page
  const cardNumber = document.getElementById("card-number");
  const cardBarcodeNumber = document.getElementById("card-barcode-number");

  if (cardNumber) cardNumber.textContent = currentUser.libraryCardNumber;
  if (cardBarcodeNumber)
    cardBarcodeNumber.textContent = currentUser.libraryCardNumber;

  // Update other profile elements
  const cardUserName = document.getElementById("card-user-name");
  const cardUserEmail = document.getElementById("card-user-email");
  const cardUserContact = document.getElementById("card-user-contact");
  const cardUserId = document.getElementById("card-user-id");
  const userName = document.getElementById("user-name");

  if (userName) userName.textContent = currentUser.name;
  if (cardUserName) cardUserName.textContent = currentUser.name;
  if (cardUserEmail) cardUserEmail.textContent = currentUser.email;
  if (cardUserContact)
    cardUserContact.textContent = currentUser.contactNumber || "Not provided";
  if (cardUserId) cardUserId.textContent = currentUser.id;

  // Show notification for card updates if we're on the profile page
  if (cardNumber && !cardNumber.getAttribute("data-notified")) {
    showCardStatusMessage("info", "Your profile information has been updated.");
    cardNumber.setAttribute("data-notified", "true");

    // Reset the notification flag after a delay
    setTimeout(() => {
      if (cardNumber) cardNumber.removeAttribute("data-notified");
    }, 5000);
  }
}

// Poll for book status updates when viewing a book
async function pollBookStatusUpdates() {
  if (!currentViewedBookId) return;

  try {
    const response = await fetch(`${API_URL}/books/${currentViewedBookId}`);
    if (!response.ok) return;

    const book = await response.json();
    const bookDetailsStatus = document.querySelector(".book-details-status");

    if (bookDetailsStatus) {
      // Remove all status classes
      bookDetailsStatus.classList.remove("available", "borrowed");
      // Add current status class
      bookDetailsStatus.classList.add(book.status);
      // Update text
      bookDetailsStatus.textContent =
        book.status === "available" ? "Available" : "Currently Borrowed";

      // Update borrow button
      const borrowBtn = document.querySelector(
        ".book-details-info .btn-details"
      );
      if (borrowBtn) {
        if (book.status === "available" && currentUser) {
          borrowBtn.innerHTML =
            '<i class="bi bi-bookmark-plus me-2"></i>Borrow this Book';
          borrowBtn.style.display = "inline-block";
          // Update onclick handler
          borrowBtn.onclick = () => borrowBook(currentViewedBookId);
        } else if (book.status !== "available") {
          borrowBtn.style.display = "none";
        }
      }
    }
  } catch (error) {
    console.error("Error polling book status updates:", error);
  }
}

// Secret admin access functions
function setupSecretAdminAccess() {
  // Create a toast element for hints
  createAdminHintToast();

  // Method 1: Keyboard shortcut (Alt+A)
  document.addEventListener("keydown", function (e) {
    // Show hint when Alt key is pressed
    if (e.altKey && e.key && !e.key.toLowerCase().includes("alt")) {
      showAdminHintToast("Press A while holding Alt for admin access");
    }

    // Alt+A shortcut for admin
    if (e.altKey && e.key === "a") {
      e.preventDefault();
      redirectToAdmin();
    }

    // Method 2: Konami-style code
    if (e.key) {
      keySequence += e.key.toLowerCase();
      if (keySequence.length > ADMIN_SECRET_CODE.length) {
        keySequence = keySequence.substring(
          keySequence.length - ADMIN_SECRET_CODE.length
        );
      }

      if (keySequence === ADMIN_SECRET_CODE) {
        keySequence = "";
        redirectToAdmin();
      }
    }
  });

  // Method 3: Secret click pattern (triple-click on hidden element)
  const secretTrigger = document.getElementById("secret-admin-trigger");
  if (secretTrigger) {
    secretTrigger.addEventListener("click", function (e) {
      e.preventDefault();
      secretClickCount++;

      // Reset the timer
      clearTimeout(secretClickTimer);

      // Set a new timer to reset click count after 1.5 seconds
      secretClickTimer = setTimeout(() => {
        if (secretClickCount === 3) {
          redirectToAdmin();
        }
        secretClickCount = 0;
      }, 1500);
    });
  }
}

// Create toast for admin hints
function createAdminHintToast() {
  // Only create if it doesn't exist
  if (!document.getElementById("adminHintToast")) {
    const toastDiv = document.createElement("div");
    toastDiv.className = "position-fixed bottom-0 end-0 p-3";
    toastDiv.style.zIndex = "11";
    toastDiv.innerHTML = `
      <div id="adminHintToast" class="toast" role="alert" aria-live="assertive" aria-atomic="true">
        <div class="toast-header">
          <strong class="me-auto">Access Hint</strong>
          <button type="button" class="btn-close" data-bs-dismiss="toast" aria-label="Close"></button>
        </div>
        <div class="toast-body" id="adminHintToastBody">
          Access hint message
        </div>
      </div>
    `;
    document.body.appendChild(toastDiv);
  }
}

// Show toast with hint message
function showAdminHintToast(message) {
  const toastElement = document.getElementById("adminHintToast");
  if (toastElement) {
    const toastBody = document.getElementById("adminHintToastBody");
    if (toastBody) toastBody.textContent = message;

    const toast = new bootstrap.Toast(toastElement, {
      delay: 3000,
    });
    toast.show();
  }
}

function checkUrlForSecret() {
  // Method 4: Special URL parameter
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get("mode") === "admin123") {
    redirectToAdmin();
  }
}

function redirectToAdmin() {
  // Add a smooth transition effect
  document.body.style.opacity = "0";
  setTimeout(() => {
    window.location.href = "/admin";
  }, 500);
}

function showHomePage() {
  hideAllSections();
  document.getElementById("home-page").classList.remove("d-none");
  loadCategories();
  loadRecentBooks();
}

function showLoginForm() {
  hideAllSections();
  document.getElementById("login-form").classList.remove("d-none");
}

function showRegisterForm() {
  hideAllSections();
  document.getElementById("register-form").classList.remove("d-none");
}

function showBookCatalog() {
  hideAllSections();
  document.getElementById("book-catalog").classList.remove("d-none");
  loadBooks();
  loadCategoriesForFilter();
}

function showBookDetails(bookId) {
  hideAllSections();
  document.getElementById("book-details").classList.remove("d-none");

  // Update the current viewed book ID
  currentViewedBookId = bookId;

  // Start book status polling if not already running
  if (currentUser && !bookStatusPollTimer) {
    pollBookStatusUpdates();
    bookStatusPollTimer = setInterval(
      pollBookStatusUpdates,
      BOOK_STATUS_POLL_INTERVAL
    );
  }

  loadBookDetails(bookId);
}

function showBorrowList() {
  if (!currentUser) return showLoginForm();

  hideAllSections();
  document.getElementById("borrow-list").classList.remove("d-none");
  showActiveBorrows();
}

function showActiveBorrows() {
  document
    .querySelector("#borrow-list .nav-link.active")
    .classList.remove("active");
  document.querySelector("#borrow-list .nav-link").classList.add("active");
  document.getElementById("active-borrows").classList.remove("d-none");
  document.getElementById("history-borrows").classList.add("d-none");

  // Load borrows initially
  loadActiveBorrows();

  // Start polling for active borrows updates
  if (currentUser && !borrowsPollTimer) {
    borrowsPollTimer = setInterval(
      loadActiveBorrows,
      BOOK_STATUS_POLL_INTERVAL
    );
  }
}

function showHistoryBorrows() {
  document.querySelectorAll("#borrow-list .nav-link").forEach((link) => {
    link.classList.toggle("active");
  });
  document.getElementById("active-borrows").classList.add("d-none");
  document.getElementById("history-borrows").classList.remove("d-none");

  // Stop polling active borrows when viewing history
  if (borrowsPollTimer) {
    clearInterval(borrowsPollTimer);
    borrowsPollTimer = null;
  }

  loadHistoryBorrows();
}

function showSearchResults(query) {
  hideAllSections();
  const searchResults = document.getElementById("search-results");
  searchResults.classList.remove("d-none");
  document.getElementById("search-query").textContent = `for "${query}"`;
  searchBooks(query);
}

function hideAllSections() {
  // Define a helper function to safely hide elements
  const safeHide = (id) => {
    const element = document.getElementById(id);
    if (element) {
      element.classList.add("d-none");
    }
  };

  // Check if we're leaving the book details page
  const bookDetailsSection = document.getElementById("book-details");
  const leavingBookDetails =
    bookDetailsSection && !bookDetailsSection.classList.contains("d-none");

  // Check if we're leaving the borrow list page
  const borrowListSection = document.getElementById("borrow-list");
  const leavingBorrowList =
    borrowListSection && !borrowListSection.classList.contains("d-none");

  // Safely hide all sections
  safeHide("home-page");
  safeHide("login-form");
  safeHide("register-form");
  safeHide("book-catalog");
  safeHide("book-details");
  safeHide("borrow-list");
  safeHide("active-borrows");
  safeHide("history-borrows");
  safeHide("search-results");
  safeHide("user-profile");

  // Stop book status polling if leaving book details
  if (leavingBookDetails) {
    hideBookDetails();
  }

  // Stop borrow polling if leaving borrow list
  if (leavingBorrowList && borrowsPollTimer) {
    clearInterval(borrowsPollTimer);
    borrowsPollTimer = null;
  }
}

// Authentication handlers
async function handleLogin(event) {
  event.preventDefault();

  const email = document.getElementById("login-email").value;
  const password = document.getElementById("login-password").value;

  try {
    const response = await fetch(`${API_URL}/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email,
        password,
      }),
    });

    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.message || "Login failed");
    }

    const data = await response.json();
    currentUser = data.user;

    // Save user to local storage
    localStorage.setItem("user", JSON.stringify(currentUser));

    // Update navigation
    updateNavigation(true);

    // Connect to Socket.IO and authenticate
    connectToSocketIO();

    // Fetch notifications
    fetchUserNotifications();

    // Start real-time updates
    startRealTimeUpdates();

    // Show home page
    showHomePage();
  } catch (error) {
    alert(error.message);
  }
}

async function handleRegister(event) {
  event.preventDefault();

  const name = document.getElementById("register-name").value;
  const email = document.getElementById("register-email").value;
  const password = document.getElementById("register-password").value;
  const contactNumber = document.getElementById("register-contact").value;

  try {
    const response = await fetch(`${API_URL}/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name, email, password, contactNumber }),
    });

    const data = await response.json();

    if (!response.ok) {
      alert(data.message || "Registration failed");
      return;
    }

    alert("Registration successful! Please login.");
    showLoginForm();
  } catch (error) {
    console.error("Registration error:", error);
    alert("An error occurred during registration");
  }
}

function logout() {
  // Clear user data
  currentUser = null;
  localStorage.removeItem("user");
  userNotifications = [];

  // Disconnect from Socket.IO
  if (socket) {
    socket.disconnect();
    socket = null;
  }

  // Stop real-time updates
  stopRealTimeUpdates();

  // Update navigation
  updateNavigation(false);

  // Show home page
  showHomePage();
}

// Category functions
async function loadCategories() {
  try {
    const response = await fetch(`${API_URL}/categories`);

    if (!response.ok) {
      throw new Error("Failed to load categories");
    }

    const categories = await response.json();
    const categoriesContainer = document.getElementById("categories-container");
    categoriesContainer.innerHTML = "";

    // Get background images for categories (placeholder URLs in this case)
    const categoryImages = {
      Fiction: "https://images.unsplash.com/photo-1518744386442-2d48ac48a233",
      Science: "https://images.unsplash.com/photo-1507413245164-6160d8298b31",
      History: "https://images.unsplash.com/photo-1461360228754-6e81c478b882",
      Biography: "https://images.unsplash.com/photo-1544737613-aa5e65ac3e2a",
      Fantasy: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23",
      Mystery: "https://images.unsplash.com/photo-1587876931567-564ce588bfbd",
      Romance: "https://images.unsplash.com/photo-1474552226712-ac0f0961a954",
      "Self-help":
        "https://images.unsplash.com/photo-1507208773393-40d9fc670acf",
    };

    // Display only the first 8 categories (or fewer if there are less)
    const displayCategories = categories.slice(0, 8);

    displayCategories.forEach((category) => {
      const image =
        categoryImages[category] ||
        "https://images.unsplash.com/photo-1524995997946-a1c2e315a42f";

      const col = document.createElement("div");
      col.className = "col mb-4";
      col.innerHTML = `
        <div class="category-card" style="background-image: url('${image}');" 
             onclick="filterBooksByCategory('${category}')">
          <div class="category-card-overlay">
            <h5 class="category-card-title">${category}</h5>
            <span class="category-card-count">
              <i class="bi bi-book me-2"></i>Explore books
            </span>
          </div>
        </div>
      `;
      categoriesContainer.appendChild(col);
    });
  } catch (error) {
    console.error("Error loading categories:", error);
    const categoriesContainer = document.getElementById("categories-container");
    categoriesContainer.innerHTML =
      "<div class='col-12 text-center text-danger'><i class='bi bi-exclamation-triangle me-2'></i>Error loading categories</div>";
  }
}

async function loadCategoriesForFilter() {
  try {
    const response = await fetch(`${API_URL}/categories`);

    if (!response.ok) {
      throw new Error("Failed to load categories");
    }

    const categories = await response.json();
    const categoryFilter = document.getElementById("category-filter");

    // Clear existing options except the first one (All Categories)
    while (categoryFilter.options.length > 1) {
      categoryFilter.remove(1);
    }

    // Add new options
    categories.forEach((category) => {
      const option = document.createElement("option");
      option.value = category;
      option.textContent = category;
      categoryFilter.appendChild(option);
    });
  } catch (error) {
    console.error("Error loading categories for filter:", error);
  }
}

// Book functions
async function loadRecentBooks() {
  try {
    const response = await fetch(`${API_URL}/books`);

    if (!response.ok) {
      throw new Error("Failed to load books");
    }

    const books = await response.json();
    const recentBooksContainer = document.getElementById(
      "recent-books-container"
    );
    recentBooksContainer.innerHTML = "";

    // Display only the most recent 8 books (or fewer if there are less)
    // Sort by creation date (assuming newer books have higher IDs)
    const recentBooks = [...books].sort((a, b) => b.id - a.id).slice(0, 8);

    recentBooks.forEach((book) => {
      const col = document.createElement("div");
      col.className = "col-lg-3 col-md-4 col-sm-6 mb-4";

      // Set the image source with fallback
      const imageSrc = getBookImageUrl(book.imageUrl);

      col.innerHTML = `
        <div class="card book-card h-100">
          <div class="book-container">
            <div class="book">
              <div class="book-cover">
                <img src="${imageSrc}" 
                     alt="${book.title}"
                     loading="lazy"
                     onerror="this.onerror=null; this.src='/uploads/books/placeholder.svg';">
              </div>
              <div class="book-page"></div>
              <div class="book-back"></div>
            </div>
          </div>
          <div class="book-card-content">
            <h5 class="card-title text-truncate" title="${book.title}">${
        book.title
      }</h5>
            <p class="card-author text-truncate" title="by ${book.author}">by ${
        book.author
      }</p>
            ${
              book.category
                ? `<span class="book-category">${book.category}</span>`
                : ""
            }
          </div>
          <div class="book-card-footer">
            <span class="badge-${book.status}">${book.status}</span>
            <button class="btn-details" onclick="showBookDetails(${
              book.id
            })"><i class="bi bi-info-circle"></i>Details</button>
          </div>
        </div>
      `;
      recentBooksContainer.appendChild(col);
    });
  } catch (error) {
    console.error("Error loading recent books:", error);
    const recentBooksContainer = document.getElementById(
      "recent-books-container"
    );
    recentBooksContainer.innerHTML =
      "<div class='col-12 text-center text-danger'><i class='bi bi-exclamation-triangle me-2'></i>Error loading recent books</div>";
  }
}

async function loadBooks() {
  const booksContainer = document.getElementById("books-container");
  booksContainer.innerHTML =
    "<div class='col-12 text-center'><div class='spinner-border text-primary' role='status'><span class='visually-hidden'>Loading...</span></div></div>";

  try {
    const response = await fetch(`${API_URL}/books`);

    if (!response.ok) {
      throw new Error("Failed to load books");
    }

    const books = await response.json();

    if (books.length === 0) {
      booksContainer.innerHTML =
        "<div class='col-12 text-center'><p class='text-muted'>No books found</p></div>";
      return;
    }

    booksContainer.innerHTML = "";
    books.forEach((book) => {
      const col = document.createElement("div");
      col.className = "col-lg-3 col-md-4 col-sm-6 mb-4";

      // Set the image source with fallback
      const imageSrc = getBookImageUrl(book.imageUrl);

      col.innerHTML = `
        <div class="card book-card h-100">
          <div class="book-container">
            <div class="book">
              <div class="book-cover">
                <img src="${imageSrc}" 
                     alt="${book.title}"
                     loading="lazy"
                     onerror="this.onerror=null; this.src='/uploads/books/placeholder.svg';">
              </div>
              <div class="book-page"></div>
              <div class="book-back"></div>
            </div>
          </div>
          <div class="book-card-content">
            <h5 class="card-title text-truncate" title="${book.title}">${
        book.title
      }</h5>
            <p class="card-author text-truncate" title="by ${book.author}">by ${
        book.author
      }</p>
            ${
              book.category
                ? `<span class="book-category">${book.category}</span>`
                : ""
            }
          </div>
          <div class="book-card-footer">
            <span class="badge-${book.status}">${book.status}</span>
            <button class="btn-details" onclick="showBookDetails(${
              book.id
            })"><i class="bi bi-info-circle"></i>Details</button>
          </div>
        </div>
      `;
      booksContainer.appendChild(col);
    });
  } catch (error) {
    console.error("Error loading books:", error);
    booksContainer.innerHTML =
      "<div class='col-12 text-center text-danger'><i class='bi bi-exclamation-triangle me-2'></i>Error loading books</div>";
  }
}

async function loadBookDetails(bookId) {
  const bookDetailsContainer = document.querySelector(
    ".book-details-container"
  );
  bookDetailsContainer.innerHTML =
    "<div class='text-center'><div class='spinner-border text-primary' role='status'><span class='visually-hidden'>Loading...</span></div></div>";

  try {
    const response = await fetch(`${API_URL}/books/${bookId}`);

    if (!response.ok) {
      throw new Error("Failed to load book details");
    }

    const book = await response.json();

    // Set the image source with fallback
    const imageSrc = getBookImageUrl(book.imageUrl);

    bookDetailsContainer.innerHTML = `
      <div class="book-details-header">
        <div class="book-container large-book">
          <div class="book">
            <div class="book-cover">
              <img src="${imageSrc}" 
                   alt="${book.title}"
                   loading="lazy"
                   onerror="this.onerror=null; this.src='/uploads/books/placeholder.svg';">
            </div>
            <div class="book-page"></div>
            <div class="book-back"></div>
          </div>
        </div>
        
        <div class="book-details-info">
          <h1 class="book-details-title">${book.title}</h1>
          <h2 class="book-details-author">by ${book.author}</h2>
          
          <div class="book-details-status ${book.status}">
            ${book.status === "available" ? "Available" : "Currently Borrowed"}
          </div>
          
          <div class="book-details-meta">
            ${
              book.publicationYear
                ? `
              <div class="book-details-meta-item">
                <i class="bi bi-calendar"></i>
                <span>${book.publicationYear}</span>
              </div>
            `
                : ""
            }
            
            ${
              book.publisher
                ? `
              <div class="book-details-meta-item">
                <i class="bi bi-building"></i>
                <span>${book.publisher}</span>
              </div>
            `
                : ""
            }
            
            ${
              book.language
                ? `
              <div class="book-details-meta-item">
                <i class="bi bi-translate"></i>
                <span>${book.language}</span>
              </div>
            `
                : ""
            }
            
            ${
              book.pageCount
                ? `
              <div class="book-details-meta-item">
                <i class="bi bi-file-text"></i>
                <span>${book.pageCount} pages</span>
              </div>
            `
                : ""
            }
            
            ${
              book.isbn
                ? `
              <div class="book-details-meta-item">
                <i class="bi bi-upc"></i>
                <span>ISBN: ${book.isbn}</span>
              </div>
            `
                : ""
            }
            
            ${
              book.category
                ? `
              <div class="book-details-meta-item">
                <i class="bi bi-bookmark"></i>
                <span>${book.category}</span>
              </div>
            `
                : ""
            }
          </div>
          
          <div class="mt-4">
            ${
              book.status === "available" && currentUser
                ? `
              <button class="btn-details btn-lg" onclick="borrowBook(${book.id})">
                <i class="bi bi-bookmark-plus me-2"></i>Borrow this Book
              </button>
            `
                : ""
            }
            
            ${
              book.status === "available" && !currentUser
                ? `
              <button class="btn-details btn-lg" onclick="showLoginForm()">
                <i class="bi bi-box-arrow-in-right me-2"></i>Login to Borrow
              </button>
            `
                : ""
            }
          </div>
        </div>
      </div>
      
      <div class="book-details-body">
        <h3>Description</h3>
        ${
          book.description
            ? `<p class="book-details-description">${book.description}</p>`
            : "<p class='text-muted'>No description available for this book.</p>"
        }
      </div>
    `;
  } catch (error) {
    console.error("Error loading book details:", error);
    bookDetailsContainer.innerHTML =
      "<div class='text-center text-danger'><i class='bi bi-exclamation-triangle me-2'></i>Error loading book details</div>";
  }
}

function filterBooksByCategory(category) {
  if (category) {
    // If called directly with a category (from home page)
    document.getElementById("category-filter").value = category;
    showBookCatalog();
  } else {
    // If called from the select dropdown
    category = document.getElementById("category-filter").value;
  }

  const booksContainer = document.getElementById("books-container");
  booksContainer.innerHTML =
    "<div class='col-12 text-center'><div class='spinner-border text-primary' role='status'><span class='visually-hidden'>Loading...</span></div></div>";

  if (!category) {
    // If "All Categories" is selected
    loadBooks();
    return;
  }

  fetch(`${API_URL}/books/category/${category}`)
    .then((response) => {
      if (!response.ok) {
        throw new Error("Failed to load books by category");
      }
      return response.json();
    })
    .then((books) => {
      if (books.length === 0) {
        booksContainer.innerHTML =
          "<div class='col-12 text-center'><p class='text-muted'>No books found in this category</p></div>";
        return;
      }

      booksContainer.innerHTML = "";
      books.forEach((book) => {
        const col = document.createElement("div");
        col.className = "col-lg-3 col-md-4 col-sm-6 mb-4";

        // Set the image source with fallback
        const imageSrc = getBookImageUrl(book.imageUrl);

        col.innerHTML = `
          <div class="card book-card h-100">
            <div class="book-container">
              <div class="book">
                <div class="book-cover">
                  <img src="${imageSrc}" 
                       alt="${book.title}"
                       loading="lazy"
                       onerror="this.onerror=null; this.src='/uploads/books/placeholder.svg';">
                </div>
                <div class="book-page"></div>
                <div class="book-back"></div>
              </div>
            </div>
            <div class="book-card-content">
              <h5 class="card-title text-truncate" title="${book.title}">${book.title}</h5>
              <p class="card-author text-truncate" title="by ${book.author}">by ${book.author}</p>
              <span class="book-category">${book.category}</span>
            </div>
            <div class="book-card-footer">
              <span class="badge-${book.status}">${book.status}</span>
              <button class="btn-details" onclick="showBookDetails(${book.id})"><i class="bi bi-info-circle"></i>Details</button>
            </div>
          </div>
        `;
        booksContainer.appendChild(col);
      });
    })
    .catch((error) => {
      console.error("Error filtering books by category:", error);
      booksContainer.innerHTML =
        "<div class='col-12 text-center text-danger'><i class='bi bi-exclamation-triangle me-2'></i>Error loading books</div>";
    });
}

function searchBooks() {
  const query = document.getElementById("search-input").value.trim();

  if (!query) {
    alert("Please enter a search term");
    return;
  }

  // Show the search results section
  hideAllSections();
  const searchResults = document.getElementById("search-results");
  if (searchResults) {
    searchResults.classList.remove("d-none");
    const searchQueryElement = document.getElementById("search-query");
    if (searchQueryElement) {
      searchQueryElement.textContent = `for "${query}"`;
    }
  }

  const searchResultsContainer = document.getElementById(
    "search-results-container"
  );
  if (!searchResultsContainer) {
    console.error("Search results container not found");
    return;
  }

  // Show loading spinner
  searchResultsContainer.innerHTML =
    "<div class='col-12 text-center'><div class='spinner-border text-primary' role='status'><span class='visually-hidden'>Loading...</span></div></div>";

  fetch(`${API_URL}/books/search/${query}`)
    .then((response) => {
      if (!response.ok) {
        throw new Error("Search failed");
      }
      return response.json();
    })
    .then((books) => {
      if (books.length === 0) {
        searchResultsContainer.innerHTML =
          "<div class='col-12 text-center'><p class='text-muted'>No books found matching your search</p></div>";
        return;
      }

      searchResultsContainer.innerHTML = "";
      books.forEach((book) => {
        const col = document.createElement("div");
        col.className = "col-lg-3 col-md-4 col-sm-6 mb-4";

        // Set the image source with fallback
        const imageSrc = getBookImageUrl(book.imageUrl);

        col.innerHTML = `
          <div class="card book-card h-100">
            <div class="book-container">
              <div class="book">
                <div class="book-cover">
                  <img src="${imageSrc}" 
                       alt="${book.title}"
                       loading="lazy"
                       onerror="this.onerror=null; this.src='/uploads/books/placeholder.svg';">
                </div>
                <div class="book-page"></div>
                <div class="book-back"></div>
              </div>
            </div>
            <div class="book-card-content">
              <h5 class="card-title text-truncate" title="${book.title}">${
          book.title
        }</h5>
              <p class="card-author text-truncate" title="by ${
                book.author
              }">by ${book.author}</p>
              ${
                book.category
                  ? `<span class="book-category">${book.category}</span>`
                  : ""
              }
            </div>
            <div class="book-card-footer">
              <span class="badge-${book.status}">${book.status}</span>
              <button class="btn-details" onclick="showBookDetails(${
                book.id
              })"><i class="bi bi-info-circle"></i>Details</button>
            </div>
          </div>
        `;
        searchResultsContainer.appendChild(col);
      });
    })
    .catch((error) => {
      console.error("Error searching books:", error);
      searchResultsContainer.innerHTML =
        "<div class='col-12 text-center text-danger'><i class='bi bi-exclamation-triangle me-2'></i>Error searching books</div>";
    });
}

// Borrow functions
async function loadActiveBorrows() {
  if (!currentUser) return;

  const activeBorrowsContainer = document.getElementById(
    "active-borrows-container"
  );
  activeBorrowsContainer.innerHTML =
    "<div class='col-12 text-center'><div class='spinner-border text-primary' role='status'><span class='visually-hidden'>Loading...</span></div></div>";

  try {
    const response = await fetch(`${API_URL}/borrows/user/${currentUser.id}`);

    if (!response.ok) {
      throw new Error("Failed to load borrowed books");
    }

    const borrows = await response.json();

    // Filter for active borrows
    const activeBorrows = borrows.filter(
      (borrow) => borrow.status === "active"
    );

    if (activeBorrows.length === 0) {
      activeBorrowsContainer.innerHTML =
        "<div class='col-12 text-center'><p class='text-muted'>You have no active borrowed books</p></div>";
      return;
    }

    activeBorrowsContainer.innerHTML = "";
    activeBorrows.forEach((borrow) => {
      const borrowDate = new Date(borrow.borrowDate).toLocaleDateString();
      const dueDate = new Date(borrow.dueDate);
      const dueDateStr = dueDate.toLocaleDateString();
      const isOverdue = dueDate < new Date();

      const col = document.createElement("div");
      col.className = "col-lg-3 col-md-4 col-sm-6 mb-4";
      col.innerHTML = `
        <div class="card borrow-card h-100">
          <div class="book-container">
            <div class="book">
              <div class="book-cover">
                <img src="${
                  getBookImageUrl(borrow.imageUrl) ||
                  "/uploads/books/placeholder.svg"
                }" 
                     alt="${borrow.title}"
                     loading="lazy">
              </div>
              <div class="book-page"></div>
              <div class="book-back"></div>
            </div>
          </div>
          <div class="book-card-content">
            <h5 class="card-title text-truncate" title="${borrow.title}">${
        borrow.title
      }</h5>
            <p class="card-author text-truncate" title="by ${
              borrow.author
            }">by ${borrow.author}</p>
            
            <div class="borrow-meta my-2">
              <div class="borrow-date">
                <small><i class="bi bi-calendar-check me-1"></i> Borrowed: ${borrowDate}</small>
              </div>
              <div class="due-date ${isOverdue ? "text-danger fw-bold" : ""}">
                <small><i class="bi bi-calendar-event me-1"></i> Due: ${dueDateStr} ${
        isOverdue ? "<span class='text-danger'>(Overdue)</span>" : ""
      }</small>
              </div>
            </div>
          </div>
          <div class="book-card-footer">
            <button class="btn-details w-100" onclick="returnBook(${
              borrow.id
            })">
              <i class="bi bi-arrow-return-left me-2"></i>Return Book
            </button>
          </div>
        </div>
      `;
      activeBorrowsContainer.appendChild(col);
    });
  } catch (error) {
    console.error("Error loading active borrows:", error);
    activeBorrowsContainer.innerHTML =
      "<div class='col-12 text-center text-danger'><i class='bi bi-exclamation-triangle me-2'></i>Error loading borrowed books</div>";
  }
}

async function loadHistoryBorrows() {
  if (!currentUser) return;

  const historyBorrowsContainer = document.getElementById(
    "history-borrows-container"
  );
  historyBorrowsContainer.innerHTML =
    "<div class='col-12 text-center'><div class='spinner-border text-primary' role='status'><span class='visually-hidden'>Loading...</span></div></div>";

  try {
    const response = await fetch(`${API_URL}/borrows/user/${currentUser.id}`);

    if (!response.ok) {
      throw new Error("Failed to load borrowed books");
    }

    const borrows = await response.json();

    // Filter for returned borrows
    const returnedBorrows = borrows.filter(
      (borrow) => borrow.status === "returned"
    );

    if (returnedBorrows.length === 0) {
      historyBorrowsContainer.innerHTML =
        "<div class='col-12 text-center'><p class='text-muted'>You have no borrowing history</p></div>";
      return;
    }

    historyBorrowsContainer.innerHTML = "";
    returnedBorrows.forEach((borrow) => {
      const borrowDate = new Date(borrow.borrowDate).toLocaleDateString();
      const returnDate = new Date(borrow.returnDate).toLocaleDateString();

      const col = document.createElement("div");
      col.className = "col-lg-3 col-md-4 col-sm-6 mb-4";
      col.innerHTML = `
        <div class="card borrow-card h-100">
          <div class="book-container">
            <div class="book">
              <div class="book-cover">
                <img src="${
                  getBookImageUrl(borrow.imageUrl) ||
                  "/uploads/books/placeholder.svg"
                }" 
                     alt="${borrow.title}"
                     loading="lazy">
              </div>
              <div class="book-page"></div>
              <div class="book-back"></div>
            </div>
          </div>
          <div class="book-card-content">
            <h5 class="card-title text-truncate" title="${borrow.title}">${
        borrow.title
      }</h5>
            <p class="card-author text-truncate" title="by ${
              borrow.author
            }">by ${borrow.author}</p>
            
            <div class="borrow-meta my-2">
              <div class="borrow-date">
                <small><i class="bi bi-calendar-check me-1"></i> Borrowed: ${borrowDate}</small>
              </div>
              <div class="return-date">
                <small><i class="bi bi-calendar2-check me-1"></i> Returned: ${returnDate}</small>
              </div>
            </div>
          </div>
          <div class="book-card-footer">
            <button class="btn-details w-100" onclick="showBookDetails(${
              borrow.bookId
            })">
              <i class="bi bi-book me-2"></i>View Book
            </button>
          </div>
        </div>
      `;
      historyBorrowsContainer.appendChild(col);
    });
  } catch (error) {
    console.error("Error loading borrow history:", error);
    historyBorrowsContainer.innerHTML =
      "<div class='col-12 text-center text-danger'><i class='bi bi-exclamation-triangle me-2'></i>Error loading borrowing history</div>";
  }
}

async function borrowBook(bookId) {
  if (!currentUser) {
    showLoginForm();
    return;
  }

  showConfirmModal(
    "Borrow Book",
    "Are you sure you want to borrow this book?",
    async () => {
      try {
        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + 14); // 2 weeks from now

        const response = await fetch(`${API_URL}/borrow`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            bookId,
            userId: currentUser.id,
            dueDate: dueDate.toISOString().split("T")[0],
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          alert(data.message || "Failed to borrow book");
          return;
        }

        alert("Book borrowed successfully");
        showBookDetails(bookId);
      } catch (error) {
        console.error("Error borrowing book:", error);
        alert("An error occurred while borrowing the book");
      }
    }
  );
}

async function returnBook(borrowId) {
  showConfirmModal(
    "Return Book",
    "Are you sure you want to return this book?",
    async () => {
      try {
        const response = await fetch(`${API_URL}/return/${borrowId}`, {
          method: "POST",
        });

        const data = await response.json();

        if (!response.ok) {
          alert(data.message || "Failed to return book");
          return;
        }

        alert("Book returned successfully");
        showActiveBorrows();
      } catch (error) {
        console.error("Error returning book:", error);
        alert("An error occurred while returning the book");
      }
    }
  );
}

// Utility functions
function showConfirmModal(title, message, callback) {
  document.getElementById("confirmModalTitle").textContent = title;
  document.getElementById("confirmModalBody").textContent = message;

  confirmCallback = callback;

  document.getElementById("confirmActionBtn").onclick = () => {
    if (confirmCallback) confirmCallback();
    confirmModal.hide();
  };

  confirmModal.show();
}

// Show user profile and library card
function showUserProfile() {
  if (!currentUser) {
    showLoginForm();
    return;
  }

  hideAllSections();

  const userProfileSection = document.getElementById("user-profile");
  if (!userProfileSection) {
    console.error("User profile section not found in the DOM");
    return;
  }

  userProfileSection.classList.remove("d-none");

  // Initial basic setup using data we already have in memory
  updateUserProfileUI();

  // Additional profile-specific UI elements
  const safeSetText = (id, text) => {
    const element = document.getElementById(id);
    if (element) {
      element.textContent = text;
    }
  };

  // Format the created_at date if it exists
  let joinDate = "Unknown";
  if (currentUser.created_at) {
    joinDate = new Date(currentUser.created_at).toLocaleDateString();
  }
  safeSetText("card-join-date", joinDate);

  // Set issue date (today's date)
  const issueDate = new Date().toLocaleDateString();
  safeSetText("card-issue-date", `Issued: ${issueDate}`);

  // Set role with proper formatting
  safeSetText(
    "card-user-role",
    currentUser.role
      ? currentUser.role.charAt(0).toUpperCase() + currentUser.role.slice(1)
      : "Member"
  );

  // Try to refresh from server, but don't block showing the card
  refreshUserData()
    .then((userData) => {
      if (userData) {
        // Update current user with any new data
        let needsUIRefresh = false;

        if (userData.libraryCardNumber !== currentUser.libraryCardNumber) {
          currentUser.libraryCardNumber = userData.libraryCardNumber;
          needsUIRefresh = true;
        }

        if (userData.name !== currentUser.name) {
          currentUser.name = userData.name;
          needsUIRefresh = true;
        }

        if (userData.email !== currentUser.email) {
          currentUser.email = userData.email;
          needsUIRefresh = true;
        }

        if (userData.contactNumber !== currentUser.contactNumber) {
          currentUser.contactNumber = userData.contactNumber;
          needsUIRefresh = true;
        }

        if (needsUIRefresh) {
          // Save to local storage
          localStorage.setItem("user", JSON.stringify(currentUser));

          // Update the UI
          updateUserProfileUI();
        }
      }
    })
    .catch((error) => {
      console.error("Failed to refresh user data:", error);
      // Continue with the display using what we have
    });

  // Add card actions
  const cardActions = document.querySelector(".library-card-actions");
  if (cardActions) {
    // Clear previous buttons if they exist
    cardActions.innerHTML = "";

    // Add copy card number button
    const copyBtn = document.createElement("button");
    copyBtn.className = "btn btn-outline-primary mt-2";
    copyBtn.innerHTML = '<i class="bi bi-clipboard me-2"></i>Copy Card Number';
    copyBtn.onclick = () => {
      const cardNumber = currentUser.libraryCardNumber;
      if (cardNumber) {
        navigator.clipboard
          .writeText(cardNumber)
          .then(() => {
            showCardStatusMessage(
              "success",
              "Card number copied to clipboard!"
            );
          })
          .catch((err) => {
            console.error("Failed to copy card number: ", err);
            showCardStatusMessage("danger", "Failed to copy card number.");
          });
      }
    };
    cardActions.appendChild(copyBtn);

    // Add card status message container
    const statusDiv = document.createElement("div");
    statusDiv.id = "card-status-message";
    statusDiv.className = "mt-3";
    cardActions.appendChild(statusDiv);
  }

  // Initialize card with front face showing
  const libraryCard = document.querySelector(".library-card");
  if (libraryCard) {
    libraryCard.classList.remove("flipped");
  }
}

// Utility function to refresh user data from server
async function refreshUserData() {
  if (!currentUser || !currentUser.id) {
    return null;
  }

  try {
    // First test with a simple ping to see if the API is functioning correctly
    const testResponse = await fetch(`${API_URL}/test`, {
      headers: {
        Accept: "application/json",
        "Cache-Control": "no-cache",
      },
    });

    if (!testResponse.ok) {
      console.warn(
        "API test endpoint not available, may indicate configuration issues"
      );
    } else {
      console.log("API test successful, proceeding with profile fetch");
    }

    // Now try the debug endpoint to check if API is working
    const debugResponse = await fetch(`${API_URL}/debug/ping`, {
      headers: {
        Accept: "application/json",
        "Cache-Control": "no-cache",
      },
    });

    // Always clone the response before attempting to read it
    const debugResponseClone = debugResponse.clone();

    // Try to parse as JSON and log result
    try {
      const debugData = await debugResponse.json();
      console.log("API Debug:", debugData);
    } catch (jsonError) {
      // Use the cloned response if JSON parsing fails
      const debugText = await debugResponseClone.text();
      console.error(
        "Debug endpoint returned non-JSON response:",
        debugText.substring(0, 100) + "..."
      );
      throw new Error("Debug endpoint is not returning JSON");
    }

    // Now try the actual profile endpoint with robust error handling
    const response = await fetch(`${API_URL}/users/${currentUser.id}/profile`, {
      headers: {
        Authorization: `Bearer ${currentUser.id}`,
        "x-user-role": currentUser.role || "student",
        "Content-Type": "application/json",
        Accept: "application/json",
        // Add cache buster to avoid caching issues
        "Cache-Control": "no-cache, no-store, must-revalidate",
        Pragma: "no-cache",
        Expires: "0",
      },
    });

    // Immediately clone the response before any reading attempts
    const responseErrorClone = response.clone();

    if (!response.ok) {
      let errorText = "";

      try {
        const errorData = await responseErrorClone.json();
        errorText = JSON.stringify(errorData);
      } catch (jsonError) {
        // If JSON parsing fails, read as text
        errorText = await responseErrorClone.text();
      }

      console.error(
        "Server response:",
        response.status,
        errorText.substring(0, 100) + "..."
      );
      throw new Error(
        `Server returned ${response.status}: ${errorText.substring(0, 100)}`
      );
    }

    // Clone again for JSON parsing
    const responseDataClone = response.clone();
    // Create one more clone for potential text reading
    const responseTextClone = response.clone();

    try {
      const userData = await responseDataClone.json();
      return userData;
    } catch (jsonError) {
      // If JSON parsing fails, use the text clone
      const responseText = await responseTextClone.text();
      console.error(
        "Failed to parse profile response as JSON:",
        responseText.substring(0, 100) + "..."
      );
      throw new Error("Profile endpoint returned invalid JSON");
    }
  } catch (error) {
    console.error("Error refreshing user data:", error);
    throw error;
  }
}

// Function to display card status message
function showCardStatusMessage(type, message) {
  const statusDiv = document.getElementById("card-status-message");
  if (!statusDiv) return;

  statusDiv.innerHTML = `
    <div class="alert alert-${type} alert-dismissible fade show" role="alert">
      ${message}
      <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    </div>
  `;

  // Auto-hide after 5 seconds
  setTimeout(() => {
    const alert = statusDiv.querySelector(".alert");
    if (alert) {
      const bsAlert = new bootstrap.Alert(alert);
      bsAlert.close();
    }
  }, 5000);
}

// Function to regenerate library card number
function regenerateLibraryCard() {
  // This functionality has been moved to admin panel only
  alert(
    "Library card regeneration is only available through the admin panel for security reasons. Please contact library staff if you need a new card number."
  );
  return;

  // The code below is kept for reference but won't execute

  if (
    !confirm(
      "Are you sure you want to generate a new library card number? The old one will no longer be valid."
    )
  ) {
    return;
  }

  // Helper function to safely set text content
  const safeSetText = (id, text) => {
    const element = document.getElementById(id);
    if (element) {
      element.textContent = text;
    }
  };

  // Show loading state
  safeSetText("card-number", "Generating...");
  safeSetText("card-barcode-number", "Generating...");

  // Disable the regenerate button during the process
  const regenerateBtn = document.querySelector(".library-card-actions button");
  if (regenerateBtn) {
    regenerateBtn.disabled = true;
    regenerateBtn.innerHTML =
      '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Generating...';
  }

  fetch(`${API_URL}/users/${currentUser.id}/regenerate-card`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ format: "secure" }),
  })
    .then((response) => {
      if (!response.ok) {
        throw new Error(
          response.status === 400
            ? "Invalid card format option"
            : "Failed to regenerate library card number"
        );
      }
      return response.json();
    })
    .then((data) => {
      // Update the current user object with the new card number
      currentUser.libraryCardNumber = data.libraryCardNumber;
      localStorage.setItem("user", JSON.stringify(currentUser));

      // Display the new card number
      safeSetText("card-number", data.libraryCardNumber);
      safeSetText("card-barcode-number", data.libraryCardNumber);

      // Re-enable the regenerate button
      if (regenerateBtn) {
        regenerateBtn.disabled = false;
        regenerateBtn.innerHTML =
          '<i class="bi bi-arrow-repeat me-2"></i>Regenerate Card Number';
      }

      // Show success message with old card number info if available
      let message = "Library card number has been successfully regenerated.";
      if (data.oldLibraryCardNumber) {
        message += ` Previous number: ${data.oldLibraryCardNumber}`;
      }
      showCardStatusMessage("success", message);
    })
    .catch((error) => {
      console.error("Error regenerating library card:", error);

      // Show an error on the card
      safeSetText("card-number", currentUser.libraryCardNumber || "Error");
      safeSetText(
        "card-barcode-number",
        currentUser.libraryCardNumber || "Error"
      );

      // Re-enable the regenerate button
      if (regenerateBtn) {
        regenerateBtn.disabled = false;
        regenerateBtn.innerHTML =
          '<i class="bi bi-arrow-repeat me-2"></i>Regenerate Card Number';
      }

      // Show error message
      showCardStatusMessage(
        "danger",
        "There was an error regenerating the library card. Please try again later."
      );
    });
}

// Flip the library card to show front/back
function flipCard() {
  const card = document.querySelector(".library-card");
  if (card) {
    card.classList.toggle("flipped");
  }
}

// Create notifications container
function createNotificationsContainer() {
  if (!document.getElementById("notificationsContainer")) {
    const container = document.createElement("div");
    container.id = "notificationsContainer";
    container.className = "position-fixed top-0 end-0 p-3";
    container.style.zIndex = "1080";
    document.body.appendChild(container);
  }
}

// Fetch user notifications
async function fetchUserNotifications(reset = true) {
  if (!currentUser || !currentUser.id) return;

  try {
    if (reset) {
      notificationOffset = 0;
    }

    const response = await fetch(
      `${API_URL}/notifications?limit=${NOTIFICATIONS_LIMIT}&offset=${notificationOffset}`,
      {
        headers: {
          "x-user-id": currentUser.id,
        },
      }
    );

    if (!response.ok) {
      throw new Error("Failed to fetch notifications");
    }

    const notifications = await response.json();

    if (reset) {
      userNotifications = notifications;
    } else {
      userNotifications = [...userNotifications, ...notifications];
    }

    // Update notifications dropdown
    updateNotificationsDropdown();

    // Return the notifications
    return notifications;
  } catch (error) {
    console.error("Error fetching notifications:", error);
    return [];
  }
}

// Fetch unread notification count
async function fetchUnreadNotificationCount() {
  if (!currentUser || !currentUser.id) return;

  try {
    const response = await fetch(`${API_URL}/notifications/count`, {
      headers: {
        "x-user-id": currentUser.id,
      },
    });

    if (!response.ok) {
      throw new Error("Failed to fetch notification count");
    }

    const data = await response.json();
    updateNotificationBadge(data.count);

    return data.count;
  } catch (error) {
    console.error("Error fetching notification count:", error);
    return 0;
  }
}

// Handle notifications dropdown opened
function handleNotificationsOpened() {
  // Mark visible notifications as read
  markVisibleNotificationsAsRead();
}

// Mark visible notifications as read
async function markVisibleNotificationsAsRead() {
  if (!currentUser || !currentUser.id || userNotifications.length === 0) return;

  try {
    // Get unread notifications
    const unreadNotifications = userNotifications.filter(
      (notification) => !notification.isRead
    );

    if (unreadNotifications.length === 0) return;

    // Mark each notification as read in UI
    unreadNotifications.forEach((notification) => {
      const notificationElement = document.getElementById(
        `notification-${notification.id}`
      );
      if (notificationElement) {
        notificationElement.classList.remove("unread");
      }
      notification.isRead = true;
    });

    // Update badge count
    updateNotificationBadge();

    // Mark all notifications as read in server
    await fetch(`${API_URL}/notifications/read-all`, {
      method: "PUT",
      headers: {
        "x-user-id": currentUser.id,
      },
    });
  } catch (error) {
    console.error("Error marking notifications as read:", error);
  }
}

// Mark all notifications as read
async function markAllNotificationsAsRead() {
  if (!currentUser || !currentUser.id) return;

  try {
    // Mark all as read in UI
    userNotifications.forEach((notification) => {
      notification.isRead = true;
    });

    // Update UI
    updateNotificationsDropdown();
    updateNotificationBadge(0);

    // Mark all as read in server
    await fetch(`${API_URL}/notifications/read-all`, {
      method: "PUT",
      headers: {
        "x-user-id": currentUser.id,
      },
    });
  } catch (error) {
    console.error("Error marking all notifications as read:", error);
  }
}

// Load more notifications
async function loadMoreNotifications() {
  notificationOffset += NOTIFICATIONS_LIMIT;
  await fetchUserNotifications(false);
}

// Update notifications dropdown
function updateNotificationsDropdown() {
  const notificationsListElement =
    document.getElementById("notifications-list");

  // Clear current list
  notificationsListElement.innerHTML = "";

  if (userNotifications.length === 0) {
    // Show empty state
    notificationsListElement.innerHTML = `
      <div class="text-center p-3 empty-notifications">
        <i class="bi bi-bell text-muted fs-4"></i>
        <p class="text-muted mb-0">No notifications yet</p>
      </div>
    `;
    return;
  }

  // Add notifications
  userNotifications.forEach((notification) => {
    const notificationElement = document.createElement("div");
    notificationElement.id = `notification-${notification.id}`;
    notificationElement.className = `notification-item ${
      !notification.isRead ? "unread" : ""
    }`;

    // Format timestamp
    const timestamp = new Date(notification.createdAt);
    const formattedTime = formatNotificationTime(timestamp);

    // Create notification content
    notificationElement.innerHTML = `
      <div class="notification-content">
        <div class="d-flex justify-content-between align-items-start">
          <div class="notification-message">${notification.message}</div>
          <div class="notification-time">${formattedTime}</div>
        </div>
      </div>
    `;

    // Add click event to mark as read
    notificationElement.addEventListener("click", () => {
      markNotificationAsRead(notification.id);

      // Handle action based on notification type
      if (notification.type === "borrow" || notification.type === "return") {
        if (notification.targetId) {
          showBookDetails(notification.targetId);
        }
      }
    });

    notificationsListElement.appendChild(notificationElement);
  });
}

// Format notification time
function formatNotificationTime(timestamp) {
  const now = new Date();
  const diff = now - timestamp;

  // Less than a minute
  if (diff < 60 * 1000) {
    return "Just now";
  }

  // Less than an hour
  if (diff < 60 * 60 * 1000) {
    const minutes = Math.floor(diff / (60 * 1000));
    return `${minutes} min${minutes > 1 ? "s" : ""} ago`;
  }

  // Less than a day
  if (diff < 24 * 60 * 60 * 1000) {
    const hours = Math.floor(diff / (60 * 60 * 1000));
    return `${hours} hour${hours > 1 ? "s" : ""} ago`;
  }

  // Less than a week
  if (diff < 7 * 24 * 60 * 60 * 1000) {
    const days = Math.floor(diff / (24 * 60 * 60 * 1000));
    return `${days} day${days > 1 ? "s" : ""} ago`;
  }

  // Format date
  return timestamp.toLocaleDateString();
}

// Mark notification as read
async function markNotificationAsRead(notificationId) {
  if (!currentUser || !currentUser.id) return;

  try {
    // Find notification in array
    const notification = userNotifications.find((n) => n.id === notificationId);

    if (!notification || notification.isRead) return;

    // Mark as read in UI
    notification.isRead = true;
    const notificationElement = document.getElementById(
      `notification-${notificationId}`
    );
    if (notificationElement) {
      notificationElement.classList.remove("unread");
    }

    // Update badge count
    updateNotificationBadge();

    // Mark as read in server
    await fetch(`${API_URL}/notifications/${notificationId}/read`, {
      method: "PUT",
      headers: {
        "x-user-id": currentUser.id,
      },
    });
  } catch (error) {
    console.error("Error marking notification as read:", error);
  }
}

// Update notification badge
function updateNotificationBadge() {
  const badge = document.getElementById("notifications-badge");

  // Count unread notifications
  const unreadCount = userNotifications.filter(
    (notification) => !notification.isRead
  ).length;

  if (unreadCount > 0) {
    badge.textContent = unreadCount > 99 ? "99+" : unreadCount;
    badge.classList.remove("d-none");
    badge.classList.add("pulse-animation");

    // Remove animation class after it completes
    setTimeout(() => {
      badge.classList.remove("pulse-animation");
    }, 500);
  } else {
    badge.classList.add("d-none");
  }
}

// Show notification toast
function showNotificationToast(notification) {
  const toastContainer = document.getElementById(
    "notification-toast-container"
  );

  // Create toast element
  const toastElement = document.createElement("div");
  toastElement.className = "toast notification-toast";
  toastElement.setAttribute("role", "alert");
  toastElement.setAttribute("aria-live", "assertive");
  toastElement.setAttribute("aria-atomic", "true");

  // Format timestamp
  const timestamp = new Date(notification.createdAt);
  const formattedTime = formatNotificationTime(timestamp);

  // Create toast content
  toastElement.innerHTML = `
    <div class="toast-header">
      <strong class="me-auto">Library Notification</strong>
      <small>${formattedTime}</small>
      <button type="button" class="btn-close" data-bs-dismiss="toast" aria-label="Close"></button>
    </div>
    <div class="toast-body">
      ${notification.message}
    </div>
  `;

  // Add to container
  toastContainer.appendChild(toastElement);

  // Initialize Bootstrap toast
  const toast = new bootstrap.Toast(toastElement, {
    delay: 5000,
  });

  // Show toast
  toast.show();

  // Remove toast element when hidden
  toastElement.addEventListener("hidden.bs.toast", () => {
    toastContainer.removeChild(toastElement);
  });
}

// Stop book status polling when leaving book details
function hideBookDetails() {
  // Reset current viewed book ID
  currentViewedBookId = null;

  // Stop book status polling
  if (bookStatusPollTimer) {
    clearInterval(bookStatusPollTimer);
    bookStatusPollTimer = null;
  }
}
