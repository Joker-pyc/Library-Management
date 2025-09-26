// Global variables
let currentAdmin = null;
const API_URL = "/api";
const confirmModal = new bootstrap.Modal(
  document.getElementById("confirmModal")
);
let confirmCallback = null;
let socket = null; // Socket.IO client

// Helper functions to prevent Node-related errors
const isBrowser = typeof window !== "undefined" && window.document;
const isSocketIOAvailable = isBrowser && typeof io !== "undefined";

// DOM elements
const loginSection = document.getElementById("login-section");
const dashboardSection = document.getElementById("dashboard-section");
const booksSection = document.getElementById("books-section");
const bookFormSection = document.getElementById("book-form-section");
const usersSection = document.getElementById("users-section");
const borrowsSection = document.getElementById("borrows-section");
const pageTitle = document.getElementById("page-title");
const actionButtons = document.getElementById("action-buttons");
const sidebar = document.getElementById("sidebar");
const mobileSidebarToggle = document.getElementById("mobile-sidebar-toggle");
const sidebarClose = document.getElementById("sidebar-close");

// Helper function to handle image paths
function getBookImageUrl(imageUrl, size = "medium") {
  if (!imageUrl) return "/uploads/books/placeholder.svg";

  // For debugging
  console.log("Processing image URL:", imageUrl);

  // If it's already a full URL, return it
  if (imageUrl.startsWith("http://") || imageUrl.startsWith("https://")) {
    return imageUrl;
  }

  // Check for images in the /images directory (case-insensitive)
  if (imageUrl.toLowerCase().includes("the age of the single")) {
    return "/images/the age of the single.jpg";
  }

  // Check for potential image files in the /images directory by filename
  // Extract filename to check against the /images directory
  const filename = imageUrl.substring(imageUrl.lastIndexOf("/") + 1);
  if (filename) {
    const baseFilename = filename.split(".")[0].toLowerCase();
    // Check if it might be one of our known book titles in the images directory
    if (
      [
        "a good thing",
        "always to be found",
        "cairo",
        "call of the maze",
        "daughters of a winter night",
        "ikigai",
        "shear gifts",
        "the age of the single",
        "the curse of mene",
        "the little blue door",
        "the pain of onaki",
        "the power of positive thinking",
        "the premed paradox",
        "the seven bosses",
        "three thirty seven",
        "truth stays buried",
        "youll see",
      ].includes(baseFilename)
    ) {
      return `/images/${baseFilename}.jpg`;
    }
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

// Helper function to get auth headers
function getAuthHeaders() {
  if (!currentAdmin) return {};
  return {
    Authorization: `Bearer ${currentAdmin.id}`,
    "X-User-Role": currentAdmin.role,
  };
}

// Page initialization
document.addEventListener("DOMContentLoaded", () => {
  // Check if admin is logged in
  const storedAdmin = localStorage.getItem("admin");
  if (storedAdmin) {
    try {
      currentAdmin = JSON.parse(storedAdmin);
      updateUI(true);

      // Delay dashboard loading slightly to ensure all initialization is complete
      setTimeout(() => {
        showDashboard();
      }, 100);

      // Connect to Socket.IO if available
      if (isSocketIOAvailable) {
        connectToSocketIO();
      }
    } catch (error) {
      console.error("Error parsing stored admin data:", error);
      localStorage.removeItem("admin");
      updateUI(false);
    }
  } else {
    updateUI(false);
  }

  // Initialize sidebar toggle
  document
    .getElementById("mobile-sidebar-toggle")
    .addEventListener("click", toggleSidebar);
  document
    .getElementById("sidebar-close")
    .addEventListener("click", toggleSidebar);

  // Add event listener to login form
  document
    .getElementById("admin-login-form")
    .addEventListener("submit", handleLogin);

  // Fix modal focus management to prevent accessibility issues
  fixModalAccessibility();

  // Add event listeners
  document
    .getElementById("book-form")
    .addEventListener("submit", handleBookFormSubmit);

  // Close sidebar when clicking on links in mobile view
  const navLinks = document.querySelectorAll("#sidebar .nav-link");
  navLinks.forEach((link) => {
    link.addEventListener("click", () => {
      if (window.innerWidth < 992) {
        toggleSidebar();
      }
    });
  });

  // Close sidebar when clicking outside in mobile view
  document.addEventListener("click", (e) => {
    if (
      window.innerWidth < 992 &&
      sidebar.classList.contains("show") &&
      !sidebar.contains(e.target) &&
      e.target !== mobileSidebarToggle &&
      !mobileSidebarToggle.contains(e.target)
    ) {
      toggleSidebar();
    }
  });

  // Handle window resize
  window.addEventListener("resize", () => {
    if (window.innerWidth >= 992 && sidebar.classList.contains("show")) {
      sidebar.classList.remove("show");
    }
  });

  // Image upload preview
  const bookImageInput = document.getElementById("book-image");
  const bookImageFileInput = document.getElementById("book-image-file");
  const bookImagePreview = document.getElementById("book-image-preview");
  const imagePreviewContainer = document.getElementById(
    "image-preview-container"
  );
  const uploadImageBtn = document.getElementById("upload-image-btn");

  // Preview image when URL is entered
  bookImageInput.addEventListener("input", function () {
    if (this.value) {
      bookImagePreview.src = getBookImageUrl(this.value);
      imagePreviewContainer.classList.remove("d-none");
    } else {
      imagePreviewContainer.classList.add("d-none");
    }
  });

  // Preview image when file is selected
  bookImageFileInput.addEventListener("change", function () {
    if (this.files && this.files[0]) {
      const reader = new FileReader();
      reader.onload = function (e) {
        bookImagePreview.src = e.target.result;
        imagePreviewContainer.classList.remove("d-none");
      };
      reader.readAsDataURL(this.files[0]);
    }
  });

  // Upload image when button is clicked
  uploadImageBtn.addEventListener("click", uploadBookImage);
});

// Fix modal focus management
function fixModalAccessibility() {
  const modalElement = document.getElementById("confirmModal");

  if (modalElement) {
    modalElement.addEventListener("show.bs.modal", function () {
      // Remove aria-hidden
      this.removeAttribute("aria-hidden");

      // Add proper role
      this.setAttribute("role", "dialog");

      // Set initial focus after modal is shown
      this.addEventListener(
        "shown.bs.modal",
        function () {
          // Focus the cancel button instead of the confirm button to prevent issues
          const cancelButton = this.querySelector(".btn-secondary");
          if (cancelButton) {
            cancelButton.focus();
          }
        },
        { once: true }
      );
    });
  }
}

// Connect to Socket.IO safely
function connectToSocketIO() {
  if (!isSocketIOAvailable) {
    console.warn("Socket.IO is not available");
    return;
  }

  try {
    // Connect to Socket.IO server
    socket = io();

    // Authenticate with the server if we have admin info
    if (currentAdmin && currentAdmin.id) {
      socket.emit("authenticate", {
        id: currentAdmin.id,
        role: "admin",
      });
    }

    // Set up event listeners for notifications
    socket.on("connect", () => {
      console.log("Connected to notification server");
    });

    socket.on("disconnect", () => {
      console.log("Disconnected from notification server");
    });

    socket.on("notification", (notification) => {
      console.log("Received notification:", notification);
      // Implement notification display if needed
    });

    // Handle system events (like card regeneration)
    socket.on("system_event", (event) => {
      console.log("Received system event:", event);

      // Handle different types of system events
      switch (event.type) {
        case "card_regenerated":
          // Show a toast notification
          showAdminNotification(`Library card regenerated: ${event.message}`);

          // If users list is currently displayed, refresh it
          if (
            !document
              .getElementById("users-section")
              .classList.contains("d-none")
          ) {
            loadUsers();
          }
          break;

        // Add more event types as needed
        default:
          console.log("Unhandled system event type:", event.type);
      }
    });
  } catch (error) {
    console.warn("Failed to connect to Socket.IO:", error);
  }
}

// Toggle sidebar for mobile view
function toggleSidebar() {
  sidebar.classList.toggle("show");
}

// Authentication Functions
async function handleLogin(event) {
  event.preventDefault();

  const email = document.getElementById("admin-email").value;
  const password = document.getElementById("admin-password").value;

  try {
    const response = await fetch(`${API_URL}/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email, password }),
    });

    if (!response.ok) {
      const error = await response.json();
      alert(error.message || "Login failed");
      return;
    }

    const data = await response.json();
    currentAdmin = data.user;
    localStorage.setItem("admin", JSON.stringify(currentAdmin));
    updateUI(true);

    // Ensure auth headers are set before showing dashboard
    setTimeout(() => {
      showDashboard();

      // Connect to Socket.IO if available
      if (isSocketIOAvailable && !socket) {
        connectToSocketIO();
      }
    }, 100);
  } catch (error) {
    console.error("Login error:", error);
    alert("An error occurred during login");
  }
}

function logout() {
  currentAdmin = null;
  localStorage.removeItem("admin");
  updateUI(false);
}

function updateUI(isLoggedIn) {
  if (isLoggedIn) {
    loginSection.classList.add("d-none");
    sidebar.classList.remove("d-none");
  } else {
    loginSection.classList.remove("d-none");
    dashboardSection.classList.add("d-none");
    booksSection.classList.add("d-none");
    bookFormSection.classList.add("d-none");
    usersSection.classList.add("d-none");
    borrowsSection.classList.add("d-none");
    sidebar.classList.add("d-none");
  }
}

// Navigation Functions
function showDashboard() {
  if (!currentAdmin) return;

  hideAllSections();
  dashboardSection.classList.remove("d-none");
  pageTitle.textContent = "Dashboard";
  actionButtons.innerHTML = "";
  setActiveNavLink("Dashboard");
  loadDashboardData();
}

function showBooks() {
  if (!currentAdmin) return;

  hideAllSections();
  booksSection.classList.remove("d-none");
  pageTitle.textContent = "Books Management";
  actionButtons.innerHTML =
    '<button class="btn btn-primary" onclick="showAddBookForm()"><i class="bi bi-plus-circle me-1"></i>Add New Book</button>';
  setActiveNavLink("Books");
  loadBooks();
}

function showAddBookForm() {
  if (!currentAdmin) return;

  hideAllSections();
  bookFormSection.classList.remove("d-none");
  document.getElementById("book-form-title").textContent = "Add New Book";
  document.getElementById("book-form").reset();
  document.getElementById("book-id").value = "";
  pageTitle.textContent = "Add New Book";
  actionButtons.innerHTML = "";
  loadCategoriesForDatalist();
}

function showEditBookForm(bookId) {
  if (!currentAdmin) return;

  hideAllSections();
  bookFormSection.classList.remove("d-none");
  document.getElementById("book-form-title").textContent = "Edit Book";
  pageTitle.textContent = "Edit Book";
  actionButtons.innerHTML = "";

  loadBookForEditing(bookId);
  loadCategoriesForDatalist();

  // Initialize image manager if it doesn't exist
  if (!imageManager) {
    const imageManagerContainer = document.getElementById(
      "image-manager-container"
    );
    if (imageManagerContainer) {
      imageManager = new ImageManager(imageManagerContainer, bookId);
    }
  } else {
    imageManager.setBookId(bookId);
  }
}

function showUsers() {
  if (!currentAdmin) return;

  hideAllSections();
  usersSection.classList.remove("d-none");
  pageTitle.textContent = "Users Management";
  actionButtons.innerHTML = "";
  setActiveNavLink("Users");
  loadUsers();
}

function showBorrows() {
  if (!currentAdmin) return;

  hideAllSections();
  borrowsSection.classList.remove("d-none");
  pageTitle.textContent = "Borrowed Books";
  actionButtons.innerHTML = "";
  setActiveNavLink("Borrowed Books");
  loadBorrows();
}

function hideAllSections() {
  if (loginSection) loginSection.classList.add("d-none");
  if (dashboardSection) dashboardSection.classList.add("d-none");
  if (booksSection) booksSection.classList.add("d-none");
  if (bookFormSection) bookFormSection.classList.add("d-none");
  if (usersSection) usersSection.classList.add("d-none");
  if (borrowsSection) borrowsSection.classList.add("d-none");
  const cardVerifierSection = document.getElementById("card-verifier-section");
  if (cardVerifierSection) cardVerifierSection.classList.add("d-none");
}

function setActiveNavLink(linkText) {
  const navLinks = document.querySelectorAll(".nav-link");
  navLinks.forEach((link) => {
    if (link.textContent.trim() === linkText) {
      link.classList.add("active");
    } else {
      link.classList.remove("active");
    }
  });
}

// Dashboard Functions
async function loadDashboardData() {
  try {
    // Make sure we have valid auth headers before proceeding
    const headers = getAuthHeaders();

    if (!headers.Authorization) {
      console.warn("Auth headers not available, will retry...");
      // Wait a moment and try again - this helps when page is refreshed
      setTimeout(() => loadDashboardData(), 500);
      return;
    }

    // Get the dashboard stats
    const response = await fetch(`${API_URL}/stats`, {
      headers: headers,
    });

    if (!response.ok) {
      throw new Error("Failed to load dashboard data");
    }

    const data = await response.json();

    // Update the stats in the existing UI elements
    document.getElementById("total-books").textContent = data.totalBooks || 0;
    document.getElementById("available-books").textContent =
      data.availableBooks || 0;
    document.getElementById("borrowed-books").textContent =
      data.borrowedBooks || 0;
    document.getElementById("total-users").textContent = data.totalUsers || 0;

    // Load library card stats
    try {
      const libraryCardResponse = await fetch(`${API_URL}/users`, {
        headers: headers,
      });

      if (libraryCardResponse.ok) {
        const users = await libraryCardResponse.json();
        const totalCards = users.filter(
          (user) => user.libraryCardNumber
        ).length;
        document.getElementById("total-cards").textContent = totalCards;
      } else {
        document.getElementById("total-cards").textContent = "N/A";
      }
    } catch (error) {
      console.error("Error loading library card stats:", error);
      document.getElementById("total-cards").textContent = "Error";
    }

    // Render charts
    if (data.booksByCategory) {
      renderCategoriesChart(data.booksByCategory);
    }

    // Load recent borrows
    loadRecentBorrows();
  } catch (error) {
    console.error("Error loading dashboard data:", error);

    // If this is likely an auth error, try again after a short delay
    if (error.message === "Failed to load dashboard data") {
      console.log("Authentication might not be ready, retrying in 1 second...");
      setTimeout(() => loadDashboardData(), 1000);
      return;
    }

    // Add failure message to UI
    const dashboardSection = document.getElementById("dashboard-section");
    const errorMessage = `
      <div class="alert alert-danger" role="alert">
        <i class="bi bi-exclamation-triangle me-2"></i>
        Failed to load dashboard data: ${error.message}
        <button class="btn btn-sm btn-outline-danger ms-3" onclick="loadDashboardData()">Retry</button>
      </div>
    `;

    dashboardSection.insertAdjacentHTML("afterbegin", errorMessage);
  }
}

function renderCategoriesChart(categories) {
  const categoriesList = document.querySelector(
    "#category-chart .categories-list"
  );
  categoriesList.innerHTML = "";

  // Find the maximum value to determine the width percentage
  const maxCount = Math.max(...categories.map((cat) => cat.count), 1);

  categories.forEach((category) => {
    const percentage = (category.count / maxCount) * 100;
    const categoryItem = document.createElement("div");
    categoryItem.className = "category-item";
    categoryItem.innerHTML = `
            <div class="category-label">${
              category.category || "Uncategorized"
            } (${category.count})</div>
            <div class="category-bar-container" style="width: 60%; background-color: #e9ecef;">
                <div class="category-bar" style="width: ${percentage}%;"></div>
            </div>
        `;
    categoriesList.appendChild(categoryItem);
  });
}

async function loadRecentBorrows() {
  try {
    const response = await fetch(`${API_URL}/borrows`, {
      headers: getAuthHeaders(),
    });

    if (!response.ok) {
      throw new Error("Failed to load recent borrows");
    }

    const borrows = await response.json();
    const recentBorrowsBody = document.getElementById("recent-borrows-body");
    recentBorrowsBody.innerHTML = "";

    // Display only the 5 most recent borrows
    const recentBorrows = borrows.slice(0, 5);

    if (recentBorrows.length === 0) {
      recentBorrowsBody.innerHTML =
        '<tr><td colspan="4" class="text-center">No borrows found</td></tr>';
      return;
    }

    recentBorrows.forEach((borrow) => {
      const borrowDate = new Date(borrow.borrowDate).toLocaleDateString();
      const imageSrc = getBookImageUrl(borrow.imageUrl);

      const row = document.createElement("tr");
      row.innerHTML = `
                <td>
                  <div class="d-flex align-items-center">
                    <div class="book-container" style="width: 40px; height: 56px; margin-right: 10px;">
                      <div class="book">
                        <div class="book-cover">
                          <img src="${imageSrc}" 
                               alt="${borrow.title}"
                               onerror="this.onerror=null; this.src='/uploads/books/placeholder.svg';">
                        </div>
                        <div class="book-spine"></div>
                        <div class="book-page"></div>
                        <div class="book-back"></div>
                      </div>
                    </div>
                    <span>${borrow.title}</span>
                  </div>
                </td>
                <td>${borrow.userName}</td>
                <td>${borrowDate}</td>
                <td><span class="badge-${
                  borrow.status === "active" ? "borrowed" : "available"
                }">${borrow.status}</span></td>
            `;
      recentBorrowsBody.appendChild(row);
    });
  } catch (error) {
    console.error("Error loading recent borrows:", error);
    document.getElementById("recent-borrows-body").innerHTML =
      '<tr><td colspan="4" class="text-center text-danger">Error loading recent borrows</td></tr>';
  }
}

// Books Functions
async function loadBooks() {
  const booksContainer = document.getElementById("books-table-body");
  booksContainer.innerHTML = `
    <tr>
      <td colspan="7" class="text-center">
        <div class="spinner-border" role="status">
          <span class="visually-hidden">Loading...</span>
        </div>
      </td>
    </tr>
  `;

  try {
    const response = await fetch(`${API_URL}/books`, {
      headers: getAuthHeaders(),
    });

    if (!response.ok) {
      throw new Error("Failed to load books");
    }

    const books = await response.json();

    if (books.length === 0) {
      booksContainer.innerHTML = `
        <tr>
          <td colspan="7" class="text-center">No books found</td>
        </tr>
      `;
      return;
    }

    booksContainer.innerHTML = "";

    // Check if mobile view to adjust layout
    const isMobile = window.innerWidth < 768;

    if (isMobile) {
      // Mobile card view
      const booksSection = document.getElementById("books-section");
      const tableContainer = document.querySelector(
        "#books-section .table-responsive"
      );

      // Create a new container for card view
      const cardContainer = document.createElement("div");
      cardContainer.className =
        "book-cards-container row row-cols-1 row-cols-sm-2 g-3 mt-2";
      cardContainer.id = "books-cards";

      // Replace table with cards for mobile view
      tableContainer.style.display = "none";
      tableContainer.after(cardContainer);

      books.forEach((book) => {
        // Set the image source with fallback
        const imageSrc = getBookImageUrl(book.imageUrl);

        const cardCol = document.createElement("div");
        cardCol.className = "col";

        cardCol.innerHTML = `
          <div class="card h-100">
            <div class="card-body d-flex flex-column">
              <div class="d-flex justify-content-center mb-3">
                <div class="book-container">
                  <div class="book">
                    <div class="book-cover">
                      <img src="${imageSrc}" 
                           alt="${book.title}"
                           onerror="this.onerror=null; this.src='/uploads/books/placeholder.svg';">
                    </div>
                    <div class="book-spine"></div>
                    <div class="book-page"></div>
                    <div class="book-back"></div>
                  </div>
                </div>
              </div>
              <h5 class="card-title text-truncate">${book.title}</h5>
              <p class="card-text mb-1">Author: ${book.author}</p>
              <p class="card-text mb-1">Category: ${book.category || "-"}</p>
              <p class="card-text mb-2">
                <span class="badge ${
                  book.status === "available"
                    ? "badge-available"
                    : "badge-borrowed"
                }">
                  ${book.status}
                </span>
              </p>
              <div class="mt-auto d-flex justify-content-between">
                <button class="btn btn-sm btn-primary" onclick="showEditBookForm(${
                  book.id
                })">
                  <i class="bi bi-pencil-square me-1"></i> Edit
                </button>
                <button class="btn btn-sm btn-danger" onclick="deleteBook(${
                  book.id
                })">
                  <i class="bi bi-trash me-1"></i> Delete
                </button>
              </div>
            </div>
          </div>
        `;

        cardContainer.appendChild(cardCol);
      });
    } else {
      // Desktop table view
      const cardContainer = document.getElementById("books-cards");
      if (cardContainer) {
        cardContainer.remove();
        document.querySelector(
          "#books-section .table-responsive"
        ).style.display = "block";
      }

      books.forEach((book) => {
        // Set the image source with fallback
        const imageSrc = getBookImageUrl(book.imageUrl);

        const row = document.createElement("tr");
        row.innerHTML = `
          <td class="book-cell">
            <div class="book-container">
              <div class="book">
                <div class="book-cover">
                  <img src="${imageSrc}" 
                       alt="${book.title}"
                       onerror="this.onerror=null; this.src='/uploads/books/placeholder.svg';">
                </div>
                <div class="book-spine"></div>
                <div class="book-page"></div>
                <div class="book-back"></div>
              </div>
            </div>
          </td>
          <td>${book.title}</td>
          <td>${book.author}</td>
          <td>${book.category || "-"}</td>
          <td>
            <span class="badge ${
              book.status === "available" ? "badge-available" : "badge-borrowed"
            }">
              ${book.status}
            </span>
          </td>
          <td>${new Date(book.created_at).toLocaleDateString()}</td>
          <td>
            <div class="action-buttons">
              <button class="btn btn-action btn-primary" onclick="showEditBookForm(${
                book.id
              })" title="Edit">
                <i class="bi bi-pencil-square"></i>
              </button>
              <button class="btn btn-action btn-danger" onclick="deleteBook(${
                book.id
              })" title="Delete">
                <i class="bi bi-trash"></i>
              </button>
            </div>
          </td>
        `;
        booksContainer.appendChild(row);
      });
    }

    // Add window resize event to toggle between table and card views
    window.addEventListener("resize", () => {
      const isMobileNow = window.innerWidth < 768;
      if (isMobileNow !== isMobile) {
        loadBooks(); // Reload to apply the correct view
      }
    });
  } catch (error) {
    console.error("Error loading books:", error);
    booksContainer.innerHTML = `
      <tr>
        <td colspan="7" class="text-center text-danger">Error loading books</td>
      </tr>
    `;
  }
}

async function loadBookForEditing(bookId) {
  try {
    const response = await fetch(`${API_URL}/books/${bookId}`, {
      headers: getAuthHeaders(),
    });

    if (!response.ok) {
      throw new Error("Failed to load book");
    }

    const book = await response.json();

    // Populate form fields
    document.getElementById("book-id").value = book.id;
    document.getElementById("book-title").value = book.title || "";
    document.getElementById("book-author").value = book.author || "";
    document.getElementById("book-isbn").value = book.isbn || "";
    document.getElementById("book-year").value = book.publicationYear || "";
    document.getElementById("book-publisher").value = book.publisher || "";
    document.getElementById("book-category").value = book.category || "";
    document.getElementById("book-language").value = book.language || "";
    document.getElementById("book-pages").value = book.pageCount || "";
    document.getElementById("book-status").value = book.status || "available";
    document.getElementById("book-description").value = book.description || "";
    document.getElementById("book-image").value = book.imageUrl || "";

    // Show image preview if available
    const imagePreviewContainer = document.getElementById(
      "image-preview-container"
    );

    if (book.imageUrl) {
      const bookImagePreview = document.getElementById("book-image-preview");
      bookImagePreview.src = getBookImageUrl(book.imageUrl);
      imagePreviewContainer.classList.remove("d-none");
    } else {
      imagePreviewContainer.classList.add("d-none");
    }

    // Add image manager container after image upload form
    const imageManagerSection = document.getElementById(
      "image-manager-section"
    );
    if (!imageManagerSection) {
      const uploadSection = document.getElementById("image-upload-section");
      if (uploadSection) {
        const managerSection = document.createElement("div");
        managerSection.id = "image-manager-section";
        managerSection.className = "mt-4";
        managerSection.innerHTML = `
          <h4>Book Images</h4>
          <div id="image-manager-container"></div>
        `;
        uploadSection.after(managerSection);
      }
    }
  } catch (error) {
    console.error("Error loading book for editing:", error);
    alert("Failed to load book details");
  }
}

async function loadCategoriesForDatalist() {
  try {
    const response = await fetch(`${API_URL}/categories`);

    if (!response.ok) {
      throw new Error("Failed to load categories");
    }

    const categories = await response.json();
    const datalist = document.getElementById("category-options");
    datalist.innerHTML = "";

    categories.forEach((category) => {
      const option = document.createElement("option");
      option.value = category;
      datalist.appendChild(option);
    });
  } catch (error) {
    console.error("Error loading categories:", error);
  }
}

async function handleBookFormSubmit(event) {
  event.preventDefault();

  const bookId = document.getElementById("book-id").value;
  const isEditing = bookId !== "";

  // Get imageUrl, ensure it's not empty
  const imageUrl = document.getElementById("book-image").value;

  const bookData = {
    title: document.getElementById("book-title").value,
    author: document.getElementById("book-author").value,
    isbn: document.getElementById("book-isbn").value,
    publicationYear: document.getElementById("book-year").value,
    publisher: document.getElementById("book-publisher").value,
    category: document.getElementById("book-category").value,
    language: document.getElementById("book-language").value,
    pageCount: document.getElementById("book-pages").value,
    imageUrl: imageUrl, // This could now be set by the image manager
    status: document.getElementById("book-status").value,
    description: document.getElementById("book-description").value,
  };

  // Validate required fields
  if (!bookData.title || !bookData.author) {
    alert("Title and author are required");
    return;
  }

  try {
    const response = await fetch(
      isEditing ? `${API_URL}/books/${bookId}` : `${API_URL}/books`,
      {
        method: isEditing ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify(bookData),
      }
    );

    if (!response.ok) {
      const data = await response.json();
      alert(data.message || `Failed to ${isEditing ? "update" : "add"} book`);
      return;
    }

    const data = await response.json();
    alert(`Book ${isEditing ? "updated" : "added"} successfully`);

    // If we just created a new book, let's update the image manager with the new book ID
    if (!isEditing && data.bookId && imageManager) {
      imageManager.setBookId(data.bookId);
    }

    showBooks();
  } catch (error) {
    console.error(`Error ${isEditing ? "updating" : "adding"} book:`, error);
    alert(
      `An error occurred while ${isEditing ? "updating" : "adding"} the book`
    );
  }
}

function deleteBook(bookId) {
  showConfirmModal(
    "Delete Book",
    "Are you sure you want to delete this book?",
    async () => {
      try {
        const response = await fetch(`${API_URL}/books/${bookId}`, {
          method: "DELETE",
          headers: getAuthHeaders(),
        });

        const data = await response.json();

        if (!response.ok) {
          alert(data.message || "Failed to delete book");
          return;
        }

        alert("Book deleted successfully");
        loadBooks();
      } catch (error) {
        console.error("Error deleting book:", error);
        alert("An error occurred while deleting the book");
      }
    }
  );
}

// Users Functions
async function loadUsers() {
  const usersTableBody = document.getElementById("users-table-body");
  usersTableBody.innerHTML =
    '<tr><td colspan="7" class="text-center">Loading users...</td></tr>';

  try {
    const response = await fetch(`${API_URL}/users`, {
      headers: getAuthHeaders(),
    });

    if (!response.ok) {
      throw new Error("Failed to load users data");
    }

    const users = await response.json();

    if (users.length === 0) {
      usersTableBody.innerHTML =
        '<tr><td colspan="7" class="text-center">No users found</td></tr>';
      return;
    }

    usersTableBody.innerHTML = "";

    // Check if mobile view to adjust layout
    const isMobile = window.innerWidth < 768;

    if (isMobile) {
      // Mobile card view
      const usersSection = document.getElementById("users-section");
      const tableContainer = document.querySelector(
        "#users-section .table-responsive"
      );

      // Create a new container for card view
      const cardContainer = document.createElement("div");
      cardContainer.className = "user-cards-container mt-3";
      cardContainer.id = "users-cards";

      // Replace table with cards for mobile view
      tableContainer.style.display = "none";
      tableContainer.after(cardContainer);

      users.forEach((user) => {
        const joinedDate = new Date(user.created_at).toLocaleDateString();
        const userInitials = user.name
          .split(" ")
          .map((n) => n[0])
          .join("")
          .toUpperCase();

        const userCard = document.createElement("div");
        userCard.className = "card mb-3";

        userCard.innerHTML = `
          <div class="card-body">
            <div class="d-flex align-items-center mb-3">
              <div class="user-avatar">${userInitials}</div>
              <div>
                <h5 class="card-title mb-0">${user.name}</h5>
                <p class="card-subtitle text-muted">${user.role}</p>
              </div>
            </div>
            <div class="user-details mb-3">
              <p class="mb-1"><i class="bi bi-envelope me-2"></i>${
                user.email
              }</p>
              <p class="mb-1"><i class="bi bi-telephone me-2"></i>${
                user.contactNumber || "N/A"
              }</p>
              <p class="mb-1"><i class="bi bi-calendar me-2"></i>Joined: ${joinedDate}</p>
              <p class="mb-1"><i class="bi bi-credit-card me-2"></i>Library Card: ${
                user.libraryCardNumber ||
                '<span class="text-danger">Not issued</span>'
              }</p>
            </div>
            <div class="d-flex gap-2 mb-2">
              ${
                user.id !== currentAdmin.id
                  ? `<button class="btn btn-danger flex-grow-1" onclick="deleteUser(${user.id})">
                   <i class="bi bi-trash me-2"></i>Delete
                 </button>`
                  : `<button class="btn btn-secondary flex-grow-1" disabled>
                   <i class="bi bi-person-check me-2"></i>Current User
                 </button>`
              }
              <button class="btn btn-primary flex-grow-1" onclick="regenerateLibraryCard(${
                user.id
              })">
                <i class="bi bi-arrow-repeat me-2"></i>Regenerate Card
              </button>
            </div>
            ${
              user.libraryCardNumber
                ? `<button class="btn btn-outline-primary w-100" onclick="copyLibraryCard('${user.libraryCardNumber}')">
                <i class="bi bi-clipboard me-2"></i>Copy Card Number
              </button>`
                : ""
            }
          </div>
        `;

        cardContainer.appendChild(userCard);
      });
    } else {
      // Desktop table view
      const cardContainer = document.getElementById("users-cards");
      if (cardContainer) {
        cardContainer.remove();
        document.querySelector(
          "#users-section .table-responsive"
        ).style.display = "block";
      }

      users.forEach((user) => {
        const joinedDate = new Date(user.created_at).toLocaleDateString();

        const row = document.createElement("tr");
        row.innerHTML = `
          <td>${user.name}</td>
          <td>${user.email}</td>
          <td>${user.role}</td>
          <td>${user.contactNumber || "N/A"}</td>
          <td>${
            user.libraryCardNumber ||
            '<span class="text-danger">Not issued</span>'
          }
          ${
            user.libraryCardNumber
              ? `<button class="btn btn-sm btn-outline-primary ms-2" onclick="copyLibraryCard('${user.libraryCardNumber}')">
              <i class="bi bi-clipboard"></i>
            </button>`
              : ""
          }
          </td>
          <td>${joinedDate}</td>
          <td>
            <div class="action-buttons">
              ${
                user.id !== currentAdmin.id
                  ? `<button class="btn btn-action btn-danger" onclick="deleteUser(${user.id})" title="Delete User">
                      <i class="bi bi-trash"></i>
                    </button>`
                  : `<button class="btn btn-action btn-secondary" disabled title="Current User">
                      <i class="bi bi-person-check"></i>
                    </button>`
              }
              <button class="btn btn-action btn-primary" onclick="regenerateLibraryCard(${
                user.id
              })" title="Regenerate Library Card">
                <i class="bi bi-arrow-repeat"></i>
              </button>
            </div>
          </td>
        `;
        usersTableBody.appendChild(row);
      });
    }

    // Add window resize event to toggle between table and card views
    window.addEventListener("resize", () => {
      const isMobileNow = window.innerWidth < 768;
      if (isMobileNow !== isMobile) {
        loadUsers(); // Reload to apply the correct view
      }
    });
  } catch (error) {
    console.error("Error loading users:", error);
    usersTableBody.innerHTML =
      '<tr><td colspan="7" class="text-center text-danger">Error loading users</td></tr>';
  }
}

function deleteUser(userId) {
  showConfirmModal(
    "Delete User",
    "Are you sure you want to delete this user?",
    async () => {
      try {
        const response = await fetch(`${API_URL}/users/${userId}`, {
          method: "DELETE",
          headers: getAuthHeaders(),
        });

        if (!response.ok) {
          const data = await response.json();
          alert(data.message || "Failed to delete user");
          return;
        }

        alert("User deleted successfully");
        loadUsers();
      } catch (error) {
        console.error("Error deleting user:", error);
        alert("An error occurred while deleting the user");
      }
    }
  );
}

// Borrows Functions
async function loadBorrows() {
  const borrowsTableBody = document.getElementById("borrows-table-body");
  borrowsTableBody.innerHTML =
    '<tr><td colspan="7" class="text-center">Loading borrows...</td></tr>';

  try {
    const response = await fetch(`${API_URL}/borrows`, {
      headers: getAuthHeaders(),
    });

    if (!response.ok) {
      throw new Error("Failed to load borrows data");
    }

    const borrows = await response.json();

    if (borrows.length === 0) {
      borrowsTableBody.innerHTML =
        '<tr><td colspan="7" class="text-center">No borrowed books found</td></tr>';
      return;
    }

    borrowsTableBody.innerHTML = "";

    // Check if mobile view to adjust layout
    const isMobile = window.innerWidth < 768;

    if (isMobile) {
      // Mobile card view
      const borrowsSection = document.getElementById("borrows-section");
      const tableContainer = document.querySelector(
        "#borrows-section .table-responsive"
      );

      // Create a new container for card view
      const cardContainer = document.createElement("div");
      cardContainer.className = "borrows-cards-container mt-3";
      cardContainer.id = "borrows-cards";

      // Replace table with cards for mobile view
      tableContainer.style.display = "none";
      tableContainer.after(cardContainer);

      borrows.forEach((borrow) => {
        const borrowDate = new Date(borrow.borrowDate).toLocaleDateString();
        const dueDate = new Date(borrow.dueDate).toLocaleDateString();
        const returnDate = borrow.returnDate
          ? new Date(borrow.returnDate).toLocaleDateString()
          : null;
        const imageSrc = getBookImageUrl(borrow.imageUrl);

        // Calculate if overdue
        const isOverdue =
          borrow.status === "active" &&
          new Date(borrow.dueDate) < new Date() &&
          !borrow.returnDate;

        // Determine badge class
        let badgeClass = "badge-available";
        let statusText = "Returned";

        if (borrow.status === "active") {
          if (isOverdue) {
            badgeClass = "badge-overdue";
            statusText = "Overdue";
          } else {
            badgeClass = "badge-borrowed";
            statusText = "Borrowed";
          }
        }

        const card = document.createElement("div");
        card.className = "card mb-3";

        card.innerHTML = `
          <div class="card-body">
            <div class="d-flex mb-3">
              <div class="book-container" style="width: 60px; height: 90px; margin-right: 15px;">
                <div class="book">
                  <div class="book-cover">
                    <img src="${imageSrc}" alt="${
          borrow.title
        }" onerror="this.onerror=null; this.src='/uploads/books/placeholder.svg';">
                  </div>
                  <div class="book-spine"></div>
                  <div class="book-page"></div>
                  <div class="book-back"></div>
                </div>
              </div>
              <div>
                <h5 class="card-title mb-1">${borrow.title}</h5>
                <p class="text-muted small mb-0">Borrowed by: ${
                  borrow.userName
                }</p>
              </div>
            </div>
            
            <div class="borrow-details mb-3">
              <div class="row g-2">
                <div class="col-6">
                  <p class="mb-1 small"><i class="bi bi-calendar-check me-1"></i> Borrowed: ${borrowDate}</p>
                </div>
                <div class="col-6">
                  <p class="mb-1 small"><i class="bi bi-calendar-event me-1"></i> Due: ${dueDate}</p>
                </div>
                ${
                  returnDate
                    ? `<div class="col-12">
                    <p class="mb-1 small"><i class="bi bi-calendar-check-fill me-1"></i> Returned: ${returnDate}</p>
                   </div>`
                    : ""
                }
              </div>
            </div>
            
            <div class="d-flex justify-content-between align-items-center">
              <span class="${badgeClass}">${statusText}</span>
              ${
                borrow.status === "active"
                  ? `<button class="btn btn-success" onclick="returnBook(${borrow.id})">
                  <i class="bi bi-check-circle me-1"></i> Return Book
                </button>`
                  : ""
              }
            </div>
          </div>
        `;

        cardContainer.appendChild(card);
      });
    } else {
      // Desktop table view
      const cardContainer = document.getElementById("borrows-cards");
      if (cardContainer) {
        cardContainer.remove();
        document.querySelector(
          "#borrows-section .table-responsive"
        ).style.display = "block";
      }

      borrows.forEach((borrow) => {
        const borrowDate = new Date(borrow.borrowDate).toLocaleDateString();
        const dueDate = new Date(borrow.dueDate).toLocaleDateString();
        const returnDate = borrow.returnDate
          ? new Date(borrow.returnDate).toLocaleDateString()
          : "-";

        // Calculate if overdue
        const isOverdue =
          borrow.status === "active" &&
          new Date(borrow.dueDate) < new Date() &&
          !borrow.returnDate;

        const row = document.createElement("tr");
        row.innerHTML = `
          <td class="book-cell">
            <div class="book-container">
              <div class="book">
                <div class="book-cover">
                  <img src="${getBookImageUrl(borrow.imageUrl)}" 
                       alt="${borrow.title}"
                       onerror="this.onerror=null; this.src='/uploads/books/placeholder.svg';">
                </div>
                <div class="book-spine"></div>
                <div class="book-page"></div>
                <div class="book-back"></div>
              </div>
            </div>
          </td>
          <td>${borrow.title}</td>
          <td>${borrow.userName}</td>
          <td>${borrowDate}</td>
          <td>${dueDate}</td>
          <td>${returnDate}</td>
          <td>
            <span class="${
              borrow.status === "active"
                ? isOverdue
                  ? "badge-overdue"
                  : "badge-borrowed"
                : "badge-available"
            }">
              ${
                borrow.status === "active"
                  ? isOverdue
                    ? "Overdue"
                    : "Borrowed"
                  : "Returned"
              }
            </span>
          </td>
          <td>
            ${
              borrow.status === "active"
                ? `<button class="btn btn-action btn-success" onclick="returnBook(${borrow.id})" title="Return Book">
                    <i class="bi bi-check-circle"></i>
                  </button>`
                : ""
            }
          </td>
        `;
        borrowsTableBody.appendChild(row);
      });
    }

    // Add window resize event to toggle between table and card views
    window.addEventListener("resize", () => {
      const isMobileNow = window.innerWidth < 768;
      if (isMobileNow !== isMobile) {
        loadBorrows(); // Reload to apply the correct view
      }
    });
  } catch (error) {
    console.error("Error loading borrows:", error);
    borrowsTableBody.innerHTML =
      '<tr><td colspan="7" class="text-center text-danger">Error loading borrows</td></tr>';
  }
}

async function returnBook(borrowId) {
  try {
    const response = await fetch(`${API_URL}/return/${borrowId}`, {
      method: "POST",
      headers: getAuthHeaders(),
    });

    if (!response.ok) {
      const data = await response.json();
      alert(data.message || "Failed to return book");
      return;
    }

    alert("Book returned successfully");
    loadBorrows();
  } catch (error) {
    console.error("Error returning book:", error);
    alert("An error occurred while returning the book");
  }
}

// Utility Functions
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

// Image upload function
async function uploadBookImage() {
  const fileInput = document.getElementById("book-image-file");
  const urlInput = document.getElementById("book-image");
  const bookImagePreview = document.getElementById("book-image-preview");
  const imagePreviewContainer = document.getElementById(
    "image-preview-container"
  );
  // Get book ID if we're in edit mode
  const bookId = document.getElementById("book-id").value;

  if (!fileInput.files || !fileInput.files[0]) {
    alert("Please select an image file first");
    return;
  }

  const formData = new FormData();
  formData.append("bookImage", fileInput.files[0]);
  formData.append("imageType", "cover");
  formData.append("isPrimary", "true"); // Make this the primary cover image

  try {
    console.log("Uploading image...");
    // Show loading state
    const uploadBtn = document.getElementById("upload-image-btn");
    uploadBtn.innerHTML =
      '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Uploading...';
    uploadBtn.disabled = true;

    // Add bookId to the URL if we're in edit mode
    let uploadUrl = "/api/upload";
    if (bookId) {
      uploadUrl += `?bookId=${bookId}`;
    }

    const response = await fetch(uploadUrl, {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      throw new Error("Upload failed");
    }

    const data = await response.json();
    console.log("Upload response:", data);

    // Store the relative path in the URL input (for database storage)
    urlInput.value = data.mediumPath || data.filePath;

    // Update preview with the path
    bookImagePreview.src = getBookImageUrl(data.mediumPath || data.filePath);
    imagePreviewContainer.classList.remove("d-none");

    // Refresh image manager if it exists
    if (imageManager && bookId) {
      imageManager.loadImages();
    }

    // Show success message
    alert("Image uploaded successfully");
  } catch (error) {
    console.error("Error uploading image:", error);
    alert("Failed to upload image: " + error.message);
  } finally {
    // Reset button state
    const uploadBtn = document.getElementById("upload-image-btn");
    uploadBtn.innerHTML = "Upload";
    uploadBtn.disabled = false;
  }
}

// Function to regenerate a user's library card
async function regenerateLibraryCard(userId) {
  showConfirmModal(
    "Regenerate Library Card",
    "Are you sure you want to regenerate this user's library card? The old card will no longer be valid.",
    async () => {
      try {
        const response = await fetch(
          `${API_URL}/users/${userId}/regenerate-card`,
          {
            method: "POST",
            headers: {
              ...getAuthHeaders(),
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              format: "secure",
              notifyUser: true,
              adminName: currentAdmin.name,
              forceRefresh: Date.now(), // Add timestamp to force refresh
            }),
          }
        );

        const data = await response.json();

        if (!response.ok) {
          alert(data.message || "Failed to regenerate library card");
          return;
        }

        // Clear any cached user data to ensure fresh data is loaded
        clearUserCache(userId);

        alert(
          `Library card regenerated successfully.\nNew card number: ${data.libraryCardNumber}`
        );
        loadUsers(); // Reload the users to show the updated card
      } catch (error) {
        console.error("Error regenerating library card:", error);
        alert("An error occurred while regenerating the library card");
      }
    }
  );
}

// Utility function to clear cached user data
function clearUserCache(userId) {
  try {
    // If the current admin user is viewing their own profile
    if (currentAdmin && currentAdmin.id === userId) {
      const userData = JSON.parse(localStorage.getItem("user"));
      if (userData) {
        // Keep the user logged in but force refresh of card number
        userData.cacheTimestamp = Date.now();
        localStorage.setItem("user", JSON.stringify(userData));
      }
    }

    // Also clear any other cache storage that might contain user data
    // This helps ensure fresh data on next page load
    localStorage.setItem("lastDataRefresh", Date.now());

    // If available in this browser, clear cache storage
    if (window.caches) {
      caches.keys().then((names) => {
        names.forEach((name) => {
          if (name.includes("user") || name.includes("profile")) {
            caches.delete(name);
          }
        });
      });
    }
  } catch (error) {
    console.error("Error clearing user cache:", error);
    // Continue even if cache clearing fails
  }
}

// Show Card Verifier section
function showCardVerifier() {
  hideAllSections();
  document.getElementById("card-verifier-section").classList.remove("d-none");
  pageTitle.textContent = "Library Card Verifier";
  setActiveNavLink("Card Verifier");

  // Clear any previous results
  const verificationResult = document.getElementById("verification-result");
  verificationResult.classList.add("d-none");
  verificationResult.innerHTML = "";

  // Set up the form submission handler if not already
  const cardVerificationForm = document.getElementById(
    "card-verification-form"
  );
  if (cardVerificationForm) {
    // Remove existing event listener by cloning and replacing the form
    const newForm = cardVerificationForm.cloneNode(true);
    cardVerificationForm.parentNode.replaceChild(newForm, cardVerificationForm);
    newForm.addEventListener("submit", handleCardVerification);
  }
}

// Handle card verification form submission
async function handleCardVerification(event) {
  event.preventDefault();

  const cardNumber = document.getElementById("card-number").value.trim();
  const verificationResult = document.getElementById("verification-result");

  // Clear previous results
  verificationResult.innerHTML = "";
  verificationResult.classList.add("d-none");

  if (!cardNumber) {
    showVerificationResult("danger", "Please enter a library card number.");
    return;
  }

  try {
    // First validate the format
    const formatResponse = await fetch(`${API_URL}/validate-card`, {
      method: "POST",
      headers: {
        ...getAuthHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ cardNumber }),
    });

    const formatData = await formatResponse.json();

    // Determine if the format is valid
    const isValidFormat = formatResponse.ok && formatData.valid;

    // If format is valid, check if it belongs to a user
    if (isValidFormat) {
      // Now check if the card belongs to a user
      const userResponse = await fetch(`${API_URL}/users`, {
        headers: getAuthHeaders(),
      });

      if (userResponse.ok) {
        const users = await userResponse.json();
        const cardUser = users.find(
          (user) => user.libraryCardNumber === cardNumber
        );

        if (cardUser) {
          // Card is valid and belongs to a user
          showVerificationResult(
            "success",
            `<h5>Valid library card</h5>
             <p>This card is assigned to:</p>
             <ul>
               <li><strong>Name:</strong> ${cardUser.name}</li>
               <li><strong>Email:</strong> ${cardUser.email}</li>
               <li><strong>Role:</strong> ${cardUser.role}</li>
             </ul>`
          );
        } else {
          // Card format is valid but not assigned to any user
          showVerificationResult(
            "warning",
            `<h5>Valid format but not assigned</h5>
             <p>This card format is valid but not currently assigned to any user.</p>`
          );
        }
      } else {
        // Error fetching users
        showVerificationResult(
          "danger",
          "Error checking user database. Please try again."
        );
      }
    } else {
      // Invalid format
      showVerificationResult(
        "danger",
        `<h5>Invalid library card format</h5>
         <p>${
           formatData.message || "The library card format is not valid."
         }</p>`
      );
    }
  } catch (error) {
    console.error("Error validating library card:", error);
    showVerificationResult(
      "danger",
      "An error occurred while validating the library card."
    );
  }
}

// Helper to show verification result
function showVerificationResult(type, message) {
  const verificationResult = document.getElementById("verification-result");
  verificationResult.className = `alert alert-${type}`;
  verificationResult.innerHTML = message;
  verificationResult.classList.remove("d-none");
}

// Function to copy a user's library card number
function copyLibraryCard(cardNumber) {
  navigator.clipboard
    .writeText(cardNumber)
    .then(() => {
      alert("Library card number copied to clipboard");
    })
    .catch((err) => {
      console.error("Failed to copy card number: ", err);

      // Fallback for browsers without clipboard API support
      const tempInput = document.createElement("input");
      tempInput.value = cardNumber;
      document.body.appendChild(tempInput);
      tempInput.select();
      tempInput.setSelectionRange(0, 99999); // For mobile devices
      document.execCommand("copy");
      document.body.removeChild(tempInput);

      alert("Library card number copied to clipboard");
    });
}

// Function to show a toast notification for admin panel
function showAdminNotification(message, type = "info") {
  // Create toast container if it doesn't exist
  let toastContainer = document.getElementById("admin-toast-container");
  if (!toastContainer) {
    toastContainer = document.createElement("div");
    toastContainer.id = "admin-toast-container";
    toastContainer.className = "toast-container position-fixed top-0 end-0 p-3";
    toastContainer.style.zIndex = "1080";
    document.body.appendChild(toastContainer);
  }

  // Create toast element
  const toastId = "toast-" + Date.now();
  const toast = document.createElement("div");
  toast.className = `toast show bg-${type === "error" ? "danger" : type}`;
  toast.id = toastId;
  toast.setAttribute("role", "alert");
  toast.setAttribute("aria-live", "assertive");
  toast.setAttribute("aria-atomic", "true");

  // Toast HTML
  toast.innerHTML = `
    <div class="toast-header">
      <strong class="me-auto">Library Management System</strong>
      <small>${new Date().toLocaleTimeString()}</small>
      <button type="button" class="btn-close" data-bs-dismiss="toast" aria-label="Close"></button>
    </div>
    <div class="toast-body text-white">
      ${message}
    </div>
  `;

  // Add to container
  toastContainer.appendChild(toast);

  // Set up auto-close
  setTimeout(() => {
    const toastElement = document.getElementById(toastId);
    if (toastElement) {
      toastElement.classList.remove("show");
      setTimeout(() => toastElement.remove(), 500);
    }
  }, 5000);

  // Add click listener to close button
  const closeBtn = toast.querySelector(".btn-close");
  if (closeBtn) {
    closeBtn.addEventListener("click", () => {
      toast.classList.remove("show");
      setTimeout(() => toast.remove(), 500);
    });
  }
}
