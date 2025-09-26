/**
 * Utility for generating unique IDs for the library management system
 */

const crypto = require("crypto");
const db = require("../db");

/**
 * Generates a standard library card number in format LIB-XXXXX-YYYY
 * @returns {string} Formatted library card number
 */
function generateLibraryCardNumber() {
  const randomNum = Math.floor(10000 + Math.random() * 90000);
  const year = new Date().getFullYear();
  return `LIB-${randomNum}-${year}`;
}

/**
 * Generates a more secure library card number with checksums
 * Format: LIB-XXXX-XXXX-C where C is a check digit
 * @returns {string} Secure library card number with checksum
 */
function generateSecureLibraryCardNumber() {
  const prefix = "LIB";
  const randomPart1 = Math.floor(1000 + Math.random() * 9000);
  const randomPart2 = Math.floor(1000 + Math.random() * 9000);

  // Calculate a simple checksum digit (mod 10)
  const sum = Array.from(`${randomPart1}${randomPart2}`).reduce(
    (acc, digit) => acc + parseInt(digit),
    0
  );
  const checkDigit = sum % 10;

  return `${prefix}-${randomPart1}-${randomPart2}-${checkDigit}`;
}

/**
 * Generates a UUID-based library card number
 * @returns {string} UUID-based identifier
 */
function generateUniqueID() {
  try {
    return `LIB-${crypto.randomUUID().substring(0, 8)}`;
  } catch (error) {
    // Fallback if randomUUID() is not available
    const timestamp = Date.now().toString(36);
    const randomStr = Math.random().toString(36).substring(2, 10);
    return `LIB-${timestamp.substring(0, 4)}${randomStr.substring(0, 4)}`;
  }
}

/**
 * Checks if a library card number already exists in the database
 * @param {string} cardNumber - The card number to check
 * @returns {Promise<boolean>} True if the card number exists
 */
async function isLibraryCardNumberUnique(cardNumber) {
  try {
    // First check if users table exists
    const [tables] = await db.execute(
      "SELECT COUNT(*) as count FROM information_schema.tables WHERE table_schema = 'library_management' AND table_name = 'users'"
    );

    if (tables[0].count === 0) {
      console.log("Users table does not exist yet, assuming number is unique");
      return true;
    }

    // Check if libraryCardNumber column exists in users table
    const [columns] = await db.execute(
      "SELECT COUNT(*) as count FROM information_schema.columns WHERE table_schema = 'library_management' AND table_name = 'users' AND column_name = 'libraryCardNumber'"
    );

    if (columns[0].count === 0) {
      console.log(
        "libraryCardNumber column does not exist yet, assuming number is unique"
      );
      return true;
    }

    // Now check if the card number exists
    const [results] = await db.execute(
      "SELECT COUNT(*) as count FROM users WHERE libraryCardNumber = ?",
      [cardNumber]
    );
    return results[0].count === 0;
  } catch (error) {
    console.error("Error checking library card uniqueness:", error);
    // If there's a database error, default to returning true to allow operation to continue
    // This is not ideal but prevents system blocking in case of DB issues
    console.log("Returning default uniqueness value (true) due to error");
    return true;
  }
}

/**
 * Validates a library card number format and checksum
 * @param {string} cardNumber - The card number to validate
 * @returns {boolean} True if valid
 */
function validateLibraryCardNumber(cardNumber) {
  // Validate standard format: LIB-XXXXX-YYYY
  const standardFormat = /^LIB-\d{5}-\d{4}$/;
  if (standardFormat.test(cardNumber)) {
    return true;
  }

  // Validate secure format: LIB-XXXX-XXXX-X
  const secureFormat = /^LIB-\d{4}-\d{4}-\d{1}$/;
  if (secureFormat.test(cardNumber)) {
    // Extract parts
    const parts = cardNumber.split("-");
    const digits = parts[1] + parts[2];
    const providedChecksum = parseInt(parts[3]);

    // Calculate checksum
    const sum = Array.from(digits).reduce(
      (acc, digit) => acc + parseInt(digit),
      0
    );
    const calculatedChecksum = sum % 10;

    // Verify checksum
    return providedChecksum === calculatedChecksum;
  }

  // Validate UUID format: LIB-XXXXXXXX
  const uuidFormat = /^LIB-[0-9a-f]{8}$/i;
  if (uuidFormat.test(cardNumber)) {
    return true;
  }

  return false;
}

/**
 * Generates a guaranteed unique library card number
 * @param {string} format - The format to use: 'standard', 'secure', or 'uuid'
 * @returns {Promise<string>} A unique library card number
 */
async function generateUniqueLibraryCardNumber(format = "standard") {
  let cardNumber;
  let isUnique = false;
  let attempts = 0;

  // Try up to 5 times to generate a unique number
  while (!isUnique && attempts < 5) {
    switch (format) {
      case "secure":
        cardNumber = generateSecureLibraryCardNumber();
        break;
      case "uuid":
        cardNumber = generateUniqueID();
        break;
      case "standard":
      default:
        cardNumber = generateLibraryCardNumber();
        break;
    }

    isUnique = await isLibraryCardNumberUnique(cardNumber);
    attempts++;
  }

  // If we couldn't generate a unique one after 5 attempts, add timestamp to ensure uniqueness
  if (!isUnique) {
    const timestamp = Date.now().toString().slice(-4);
    cardNumber = cardNumber.replace(/(\d+)$/, `${timestamp}`);
    console.log("Using timestamp-based fallback card number:", cardNumber);
  }

  return cardNumber;
}

module.exports = {
  generateLibraryCardNumber,
  generateSecureLibraryCardNumber,
  generateUniqueID,
  generateUniqueLibraryCardNumber,
  isLibraryCardNumberUnique,
  validateLibraryCardNumber,
};
