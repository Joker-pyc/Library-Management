/**
 * ResponsiveBookImage - A component for lazy loading and serving responsive book images
 * Automatically selects appropriate image size based on container size
 * Implements lazy loading for performance
 */
class ResponsiveBookImage {
  constructor(options = {}) {
    this.options = {
      selector: ".responsive-book-img",
      placeholderSrc: "/uploads/books/placeholder.svg",
      lazyLoad: true,
      lazyLoadThreshold: 0.01,
      fadeInDuration: 400,
      ...options,
    };

    this.images = [];
    this.observer = null;

    this.init();
  }

  init() {
    // Find all images matching the selector
    this.images = document.querySelectorAll(this.options.selector);

    if (this.images.length === 0) return;

    // Add CSS for transition effects
    this.addStyles();

    // Setup lazy loading if enabled
    if (this.options.lazyLoad && "IntersectionObserver" in window) {
      this.setupLazyLoading();
    } else {
      // Otherwise load all images immediately
      this.images.forEach((img) => this.loadImage(img));
    }

    // Listen for window resize to adjust image sizes
    window.addEventListener(
      "resize",
      this.debounce(() => {
        this.images.forEach((img) => {
          if (img.dataset.loaded === "true") {
            this.adjustImageSize(img);
          }
        });
      }, 200)
    );
  }

  addStyles() {
    // Only add styles once
    if (document.getElementById("responsive-book-img-styles")) return;

    const style = document.createElement("style");
    style.id = "responsive-book-img-styles";
    style.textContent = `
      .responsive-book-img {
        opacity: 0;
        transition: opacity ${this.options.fadeInDuration}ms ease-in;
        background-color: #222;
        object-fit: cover;
      }
      .responsive-book-img.loaded {
        opacity: 1;
      }
      .responsive-book-img.loading {
        background-color: #333;
      }
      .responsive-book-img-container {
        position: relative;
        overflow: hidden;
        background-color: #222;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
      }
    `;
    document.head.appendChild(style);
  }

  setupLazyLoading() {
    const config = {
      rootMargin: "50px 0px",
      threshold: this.options.lazyLoadThreshold,
    };

    this.observer = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          this.loadImage(entry.target);
          observer.unobserve(entry.target);
        }
      });
    }, config);

    this.images.forEach((img) => {
      // Add loading classes and set placeholder
      img.classList.add("loading");

      // If image doesn't have src, set placeholder
      if (!img.src) {
        img.src = this.options.placeholderSrc;
      }

      // Wrap in container if not already
      if (
        !img.parentElement.classList.contains("responsive-book-img-container")
      ) {
        const container = document.createElement("div");
        container.classList.add("responsive-book-img-container");
        img.parentElement.insertBefore(container, img);
        container.appendChild(img);
      }

      // Observe for lazy loading
      this.observer.observe(img);
    });
  }

  loadImage(img) {
    // Skip if already loaded
    if (img.dataset.loaded === "true") return;

    // Get the actual image URL from data attribute
    const imageUrl = img.dataset.src;

    if (!imageUrl) {
      console.warn("No data-src attribute found for", img);
      return;
    }

    // Create a new image to preload
    const tempImg = new Image();
    tempImg.onload = () => {
      // Once preloaded, set the src and mark as loaded
      img.src = tempImg.src;
      img.dataset.loaded = "true";
      img.classList.remove("loading");
      img.classList.add("loaded");
    };

    tempImg.onerror = () => {
      console.warn("Failed to load image:", imageUrl);
      img.src = this.options.placeholderSrc;
      img.dataset.loaded = "true";
      img.classList.remove("loading");
      img.classList.add("loaded", "error");
    };

    // Determine appropriate size and load
    const containerWidth = img.parentElement.offsetWidth;
    let size = "medium"; // Default size

    // Use thumbnail for small containers
    if (containerWidth < 200) {
      size = "thumbnail";
    }

    // Start loading the appropriate size
    tempImg.src = this.getBookImageUrl(imageUrl, size);
  }

  adjustImageSize(img) {
    const imageUrl = img.dataset.src;
    if (!imageUrl) return;

    const containerWidth = img.parentElement.offsetWidth;
    let size = "medium"; // Default size

    // Use thumbnail for small containers
    if (containerWidth < 200) {
      size = "thumbnail";
    }

    // Get appropriate sized image
    img.src = this.getBookImageUrl(imageUrl, size);
  }

  getBookImageUrl(imageUrl, size = "medium") {
    if (!imageUrl) return this.options.placeholderSrc;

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
    if (size && !imageUrl.includes("_thumb") && !imageUrl.includes("_medium")) {
      // Extract paths to convert between sizes
      const basePath = imageUrl.substring(0, imageUrl.lastIndexOf("/") + 1);
      const filename = imageUrl.substring(imageUrl.lastIndexOf("/") + 1);
      const filenameParts = filename.split(".");
      const extension = filenameParts.pop();
      const nameWithoutExt = filenameParts.join(".");

      // Determine size path
      if (size === "thumbnail") {
        return (
          basePath + "thumbnails/" + nameWithoutExt + "_thumb." + extension
        );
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

  // Utility method for debouncing resize events
  debounce(func, wait) {
    let timeout;
    return function () {
      const context = this;
      const args = arguments;
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        func.apply(context, args);
      }, wait);
    };
  }

  // Reinitialize when new images are added to the DOM
  refresh() {
    if (this.observer) {
      this.observer.disconnect();
    }
    this.init();
  }
}

// Auto-initialize when the DOM is ready
document.addEventListener("DOMContentLoaded", () => {
  window.responsiveBookImage = new ResponsiveBookImage();
});

// Expose globally
window.ResponsiveBookImage = ResponsiveBookImage;
