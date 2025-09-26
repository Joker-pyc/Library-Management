// Image Manager for Admin Interface
class ImageManager {
  constructor(containerElement, bookId = null) {
    this.containerElement = containerElement;
    this.bookId = bookId;
    this.images = [];
    this.selectedImage = null;
    this.imagePreviewElement = null;
    this.API_URL = "/api";

    this.initialize();
  }

  async initialize() {
    this.containerElement.innerHTML = this.getHTML();

    // Initialize elements
    this.imageGridElement = this.containerElement.querySelector(".image-grid");
    this.imageFormElement = this.containerElement.querySelector("#image-form");
    this.imagePreviewElement =
      this.containerElement.querySelector("#image-preview");
    this.uploadFormElement =
      this.containerElement.querySelector("#upload-form");
    this.metadataFormElement =
      this.containerElement.querySelector("#metadata-form");

    // Add event listeners
    this.uploadFormElement.addEventListener(
      "submit",
      this.handleImageUpload.bind(this)
    );
    this.metadataFormElement.addEventListener(
      "submit",
      this.handleMetadataUpdate.bind(this)
    );

    // File input change event
    const fileInput = this.uploadFormElement.querySelector("#image-file");
    fileInput.addEventListener("change", this.handleFileInputChange.bind(this));

    // Initial data load
    if (this.bookId) {
      await this.loadImages();
    }
  }

  getHTML() {
    return `
      <div class="image-manager">
        <div class="row">
          <div class="col-md-7">
            <div class="card">
              <div class="card-header d-flex justify-content-between align-items-center">
                <h5 class="mb-0">Book Images</h5>
                <div class="btn-group">
                  <button class="btn btn-sm btn-outline-secondary" id="grid-view-btn" onclick="imageManager.setViewMode('grid')">
                    <i class="bi bi-grid"></i>
                  </button>
                  <button class="btn btn-sm btn-outline-secondary" id="list-view-btn" onclick="imageManager.setViewMode('list')">
                    <i class="bi bi-list"></i>
                  </button>
                </div>
              </div>
              <div class="card-body">
                <div class="btn-group mb-3">
                  <button class="btn btn-sm btn-outline-secondary active" onclick="imageManager.filterImages('all')">All</button>
                  <button class="btn btn-sm btn-outline-secondary" onclick="imageManager.filterImages('cover')">Covers</button>
                  <button class="btn btn-sm btn-outline-secondary" onclick="imageManager.filterImages('interior')">Interior</button>
                </div>
                <div class="image-grid" data-view="grid"></div>
              </div>
            </div>
          </div>
          
          <div class="col-md-5">
            <div class="card mb-3">
              <div class="card-header">
                <h5 class="mb-0">Image Upload</h5>
              </div>
              <div class="card-body">
                <form id="upload-form">
                  <div class="mb-3">
                    <label for="image-file" class="form-label">Select Image</label>
                    <input type="file" class="form-control" id="image-file" name="image-file" required accept="image/*">
                  </div>
                  
                  <div class="mb-3">
                    <label for="image-type" class="form-label">Image Type</label>
                    <select class="form-select" id="image-type" name="image-type">
                      <option value="cover">Cover</option>
                      <option value="interior">Interior</option>
                    </select>
                  </div>
                  
                  <div class="form-check mb-3">
                    <input class="form-check-input" type="checkbox" id="is-primary" name="is-primary">
                    <label class="form-check-label" for="is-primary">
                      Set as Primary Cover
                    </label>
                  </div>
                  
                  <div class="d-grid">
                    <button type="submit" class="btn btn-primary" id="upload-button">
                      <i class="bi bi-cloud-upload"></i> Upload
                    </button>
                  </div>
                </form>
              </div>
            </div>
            
            <div class="card">
              <div class="card-header">
                <h5 class="mb-0">Image Details</h5>
              </div>
              <div class="card-body">
                <div id="image-preview" class="text-center mb-3">
                  <p class="text-muted">Select an image to view details</p>
                </div>
                
                <form id="metadata-form" class="d-none">
                  <div class="mb-3">
                    <label for="alt-text" class="form-label">Alt Text</label>
                    <input type="text" class="form-control" id="alt-text" name="alt-text">
                  </div>
                  
                  <div class="mb-3">
                    <label for="caption" class="form-label">Caption</label>
                    <textarea class="form-control" id="caption" name="caption" rows="2"></textarea>
                  </div>
                  
                  <div class="mb-3">
                    <label for="copyright" class="form-label">Copyright</label>
                    <input type="text" class="form-control" id="copyright" name="copyright">
                  </div>
                  
                  <div class="mb-3">
                    <label for="display-order" class="form-label">Display Order</label>
                    <input type="number" class="form-control" id="display-order" name="display-order" min="0" value="0">
                  </div>
                  
                  <div class="d-flex justify-content-between">
                    <button type="submit" class="btn btn-primary">
                      <i class="bi bi-save"></i> Save Changes
                    </button>
                    <button type="button" class="btn btn-danger" id="delete-image-btn" onclick="imageManager.deleteSelectedImage()">
                      <i class="bi bi-trash"></i> Delete
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  async loadImages() {
    try {
      const response = await fetch(
        `${this.API_URL}/images/book/${this.bookId}`
      );
      if (!response.ok) throw new Error("Failed to load images");

      this.images = await response.json();
      this.renderImageGrid();
    } catch (error) {
      console.error("Error loading images:", error);
      this.showMessage("error", "Failed to load images");
    }
  }

  renderImageGrid() {
    if (!this.imageGridElement) return;

    // Clear grid
    this.imageGridElement.innerHTML = "";

    if (this.images.length === 0) {
      this.imageGridElement.innerHTML =
        '<p class="text-muted text-center">No images found</p>';
      return;
    }

    const viewMode = this.imageGridElement.dataset.view || "grid";

    // Determine rendering method based on view mode
    if (viewMode === "grid") {
      const gridContainer = document.createElement("div");
      gridContainer.className = "row row-cols-2 row-cols-sm-3 g-2";

      this.images.forEach((image) => {
        const col = document.createElement("div");
        col.className = "col";

        const isPrimary = image.is_primary
          ? '<span class="badge bg-primary position-absolute top-0 start-0 m-1">Primary</span>'
          : "";
        const imageTypeLabel =
          image.image_type === "cover"
            ? '<span class="badge bg-success position-absolute top-0 end-0 m-1">Cover</span>'
            : '<span class="badge bg-info position-absolute top-0 end-0 m-1">Interior</span>';

        col.innerHTML = `
          <div class="card image-card ${
            this.selectedImage && this.selectedImage.id === image.id
              ? "selected"
              : ""
          }" 
               data-image-id="${image.id}">
            <div class="card-img-container">
              ${isPrimary}
              ${imageTypeLabel}
              <img src="${image.urls.thumbnail}" 
                   class="card-img-top" 
                   alt="${image.alt_text || "Book image"}"
                   loading="lazy"
                   onerror="this.src='/uploads/books/placeholder.svg'">
            </div>
            <div class="card-body p-2">
              <p class="card-text small text-truncate">${
                image.caption || image.original_filename || "Image"
              }</p>
            </div>
          </div>
        `;

        col
          .querySelector(".image-card")
          .addEventListener("click", () => this.selectImage(image));
        gridContainer.appendChild(col);
      });

      this.imageGridElement.appendChild(gridContainer);
    } else {
      // List view
      const table = document.createElement("table");
      table.className = "table table-hover";

      table.innerHTML = `
        <thead>
          <tr>
            <th>Thumbnail</th>
            <th>Type</th>
            <th>Filename</th>
            <th>Size</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody></tbody>
      `;

      const tbody = table.querySelector("tbody");

      this.images.forEach((image) => {
        const row = document.createElement("tr");
        row.className =
          this.selectedImage && this.selectedImage.id === image.id
            ? "table-active"
            : "";
        row.setAttribute("data-image-id", image.id);

        // Format file size
        const fileSizeFormatted = this.formatFileSize(image.size_bytes);

        row.innerHTML = `
          <td>
            <div class="list-thumbnail">
              ${
                image.is_primary
                  ? '<span class="badge bg-primary position-absolute top-0 start-0">✓</span>'
                  : ""
              }
              <img src="${image.urls.thumbnail}" 
                   alt="${image.alt_text || "Book image"}"
                   loading="lazy"
                   onerror="this.src='/uploads/books/placeholder.svg'">
            </div>
          </td>
          <td><span class="badge bg-${
            image.image_type === "cover" ? "success" : "info"
          }">${image.image_type}</span></td>
          <td>${image.original_filename || "Unnamed"}</td>
          <td>${fileSizeFormatted}</td>
          <td>
            <button class="btn btn-sm btn-outline-primary" title="Select">
              <i class="bi bi-check-lg"></i>
            </button>
          </td>
        `;

        row.addEventListener("click", () => this.selectImage(image));
        tbody.appendChild(row);
      });

      this.imageGridElement.appendChild(table);
    }
  }

  selectImage(image) {
    this.selectedImage = image;

    // Update UI to reflect selected image
    document
      .querySelectorAll(".image-card, tr[data-image-id]")
      .forEach((el) => {
        el.classList.remove("selected", "table-active");
        if (el.dataset.imageId == image.id) {
          el.classList.add(el.tagName === "TR" ? "table-active" : "selected");
        }
      });

    // Update preview
    this.updateImagePreview();

    // Show metadata form
    this.metadataFormElement.classList.remove("d-none");

    // Populate form
    this.metadataFormElement.querySelector("#alt-text").value =
      image.alt_text || "";
    this.metadataFormElement.querySelector("#caption").value =
      image.caption || "";
    this.metadataFormElement.querySelector("#copyright").value =
      image.copyright || "";
    this.metadataFormElement.querySelector("#display-order").value =
      image.display_order || 0;
  }

  updateImagePreview() {
    if (!this.selectedImage) {
      this.imagePreviewElement.innerHTML =
        '<p class="text-muted">Select an image to view details</p>';
      return;
    }

    const isPrimary = this.selectedImage.is_primary
      ? '<span class="badge bg-primary position-absolute top-0 start-0 m-2">Primary Cover</span>'
      : "";

    this.imagePreviewElement.innerHTML = `
      <div class="position-relative">
        ${isPrimary}
        <img src="${this.selectedImage.urls.medium}" 
             class="img-fluid" 
             alt="${this.selectedImage.alt_text || "Selected image"}"
             onerror="this.src='/uploads/books/placeholder.svg'">
      </div>
      <div class="d-flex justify-content-center mt-2">
        <div class="btn-group">
          <a href="${
            this.selectedImage.urls.original
          }" class="btn btn-sm btn-outline-secondary" target="_blank">
            <i class="bi bi-arrows-fullscreen"></i> View Original
          </a>
          ${
            !this.selectedImage.is_primary &&
            this.selectedImage.image_type === "cover"
              ? `<button class="btn btn-sm btn-outline-primary" onclick="imageManager.setAsPrimary(${this.selectedImage.id})">
              <i class="bi bi-star"></i> Set as Primary
            </button>`
              : ""
          }
        </div>
      </div>
      <div class="image-details small text-muted mt-2">
        <div><strong>Dimensions:</strong> ${this.selectedImage.width}×${
      this.selectedImage.height
    }px</div>
        <div><strong>Size:</strong> ${this.formatFileSize(
          this.selectedImage.size_bytes
        )}</div>
        <div><strong>Type:</strong> ${this.selectedImage.mime_type}</div>
      </div>
    `;
  }

  async handleImageUpload(event) {
    event.preventDefault();

    if (!this.bookId) {
      this.showMessage("error", "No book selected for image upload");
      return;
    }

    const fileInput = this.uploadFormElement.querySelector("#image-file");
    if (!fileInput.files || fileInput.files.length === 0) {
      this.showMessage("error", "Please select a file to upload");
      return;
    }

    // Get form data
    const imageType = this.uploadFormElement.querySelector("#image-type").value;
    const isPrimary =
      this.uploadFormElement.querySelector("#is-primary").checked;

    // Create form data object
    const formData = new FormData();
    formData.append("bookImage", fileInput.files[0]);
    formData.append("imageType", imageType);
    formData.append("isPrimary", isPrimary);

    // Show loading state
    const uploadButton = this.uploadFormElement.querySelector("#upload-button");
    const originalButtonText = uploadButton.innerHTML;
    uploadButton.innerHTML =
      '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Uploading...';
    uploadButton.disabled = true;

    try {
      // Send upload request
      const response = await fetch(
        `${this.API_URL}/upload?bookId=${this.bookId}`,
        {
          method: "POST",
          body: formData,
        }
      );

      if (!response.ok) {
        throw new Error("Upload failed");
      }

      const result = await response.json();

      // Show success message
      this.showMessage("success", "Image uploaded successfully");

      // Reset form
      this.uploadFormElement.reset();

      // Reload images
      await this.loadImages();

      // Select the new image
      const newImage = this.images.find((img) => img.id === result.id);
      if (newImage) {
        this.selectImage(newImage);
      }
    } catch (error) {
      console.error("Error uploading image:", error);
      this.showMessage("error", `Upload failed: ${error.message}`);
    } finally {
      // Reset button state
      uploadButton.innerHTML = originalButtonText;
      uploadButton.disabled = false;
    }
  }

  async handleMetadataUpdate(event) {
    event.preventDefault();

    if (!this.selectedImage) {
      this.showMessage("error", "No image selected");
      return;
    }

    // Get form data
    const altText = this.metadataFormElement.querySelector("#alt-text").value;
    const caption = this.metadataFormElement.querySelector("#caption").value;
    const copyright =
      this.metadataFormElement.querySelector("#copyright").value;
    const displayOrder = parseInt(
      this.metadataFormElement.querySelector("#display-order").value || 0
    );

    // Create data object
    const metadata = {
      alt_text: altText,
      caption,
      copyright,
      display_order: displayOrder,
    };

    // Show loading state
    const submitButton = this.metadataFormElement.querySelector(
      'button[type="submit"]'
    );
    const originalButtonText = submitButton.innerHTML;
    submitButton.innerHTML =
      '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Saving...';
    submitButton.disabled = true;

    try {
      // Send update request
      const response = await fetch(
        `${this.API_URL}/images/${this.selectedImage.id}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(metadata),
        }
      );

      if (!response.ok) {
        throw new Error("Update failed");
      }

      // Show success message
      this.showMessage("success", "Image details updated");

      // Reload images to get updated data
      await this.loadImages();

      // Reselect the image
      const updatedImage = this.images.find(
        (img) => img.id === this.selectedImage.id
      );
      if (updatedImage) {
        this.selectImage(updatedImage);
      }
    } catch (error) {
      console.error("Error updating image metadata:", error);
      this.showMessage("error", `Update failed: ${error.message}`);
    } finally {
      // Reset button state
      submitButton.innerHTML = originalButtonText;
      submitButton.disabled = false;
    }
  }

  async deleteSelectedImage() {
    if (!this.selectedImage) {
      this.showMessage("error", "No image selected");
      return;
    }

    if (
      !confirm(
        `Are you sure you want to delete this image? This action cannot be undone.`
      )
    ) {
      return;
    }

    try {
      const response = await fetch(
        `${this.API_URL}/images/${this.selectedImage.id}`,
        {
          method: "DELETE",
        }
      );

      if (!response.ok) {
        throw new Error("Delete failed");
      }

      // Show success message
      this.showMessage("success", "Image deleted successfully");

      // Reset selected image
      this.selectedImage = null;
      this.metadataFormElement.classList.add("d-none");
      this.updateImagePreview();

      // Reload images
      await this.loadImages();
    } catch (error) {
      console.error("Error deleting image:", error);
      this.showMessage("error", `Delete failed: ${error.message}`);
    }
  }

  async setAsPrimary(imageId) {
    try {
      const response = await fetch(`${this.API_URL}/images/${imageId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          is_primary: true,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to set as primary");
      }

      // Show success message
      this.showMessage("success", "Set as primary cover");

      // Reload images
      await this.loadImages();

      // Reselect the image
      const updatedImage = this.images.find((img) => img.id === imageId);
      if (updatedImage) {
        this.selectImage(updatedImage);
      }
    } catch (error) {
      console.error("Error setting primary image:", error);
      this.showMessage("error", `Update failed: ${error.message}`);
    }
  }

  filterImages(type) {
    // Reset active class on filter buttons
    this.containerElement.querySelectorAll(".btn-group .btn").forEach((btn) => {
      btn.classList.remove("active");
    });

    // Add active class to clicked button
    const clickedButton = this.containerElement.querySelector(
      `.btn[onclick="imageManager.filterImages('${type}')"]`
    );
    if (clickedButton) {
      clickedButton.classList.add("active");
    }

    // Filter images and re-render
    // We'll do this client-side for performance, but could also re-fetch from server
    this.loadImages(); // For now, just reload all images - in production you'd filter the existing array
  }

  setViewMode(mode) {
    // Update view mode
    this.imageGridElement.dataset.view = mode;

    // Update active button
    this.containerElement
      .querySelector("#grid-view-btn")
      .classList.toggle("active", mode === "grid");
    this.containerElement
      .querySelector("#list-view-btn")
      .classList.toggle("active", mode === "list");

    // Re-render
    this.renderImageGrid();
  }

  handleFileInputChange(event) {
    const fileInput = event.target;
    const previewContainer =
      this.uploadFormElement.querySelector(".file-preview");

    // Remove existing preview if any
    if (previewContainer) {
      previewContainer.remove();
    }

    if (!fileInput.files || fileInput.files.length === 0) {
      return;
    }

    const file = fileInput.files[0];

    // Create preview element
    const preview = document.createElement("div");
    preview.className = "file-preview mt-2";

    // Create image element
    const img = document.createElement("img");
    img.className = "img-thumbnail";
    img.style.maxHeight = "150px";
    img.alt = "File preview";

    // Read file as URL
    const reader = new FileReader();
    reader.onload = (e) => {
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);

    // Add info
    const info = document.createElement("div");
    info.className = "small text-muted mt-1";
    info.textContent = `${file.name} (${this.formatFileSize(file.size)})`;

    // Add to container
    preview.appendChild(img);
    preview.appendChild(info);
    fileInput.parentNode.appendChild(preview);
  }

  formatFileSize(bytes) {
    if (!bytes) return "Unknown";

    const units = ["B", "KB", "MB", "GB"];
    let size = bytes;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }

    return `${size.toFixed(1)} ${units[unitIndex]}`;
  }

  showMessage(type, message) {
    // Create toast if it doesn't exist
    if (!document.getElementById("image-manager-toast")) {
      const toastContainer = document.createElement("div");
      toastContainer.className = "position-fixed bottom-0 end-0 p-3";
      toastContainer.style.zIndex = 1050;

      toastContainer.innerHTML = `
        <div id="image-manager-toast" class="toast" role="alert" aria-live="assertive" aria-atomic="true">
          <div class="toast-header">
            <span class="me-auto toast-title">Notification</span>
            <button type="button" class="btn-close" data-bs-dismiss="toast" aria-label="Close"></button>
          </div>
          <div class="toast-body"></div>
        </div>
      `;

      document.body.appendChild(toastContainer);
    }

    // Get toast element
    const toastElement = document.getElementById("image-manager-toast");

    // Set background color based on type
    const bgClass =
      type === "error" ? "bg-danger text-white" : "bg-success text-white";
    toastElement.querySelector(
      ".toast-header"
    ).className = `toast-header ${bgClass}`;

    // Set title
    toastElement.querySelector(".toast-title").textContent =
      type === "error" ? "Error" : "Success";

    // Set message
    toastElement.querySelector(".toast-body").textContent = message;

    // Show toast
    const toast = new bootstrap.Toast(toastElement, { delay: 3000 });
    toast.show();
  }

  // Method to change the book ID and reload images
  setBookId(bookId) {
    this.bookId = bookId;
    this.loadImages();
  }
}

// Global instance for easy access
let imageManager = null;
