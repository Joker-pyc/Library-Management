const db = require("../db");

/**
 * Create a new notification
 * @param {Object} notification - The notification object
 * @param {string} notification.type - The notification type (e.g., 'borrow', 'return', 'admin')
 * @param {string} notification.message - The notification message
 * @param {number} notification.userId - The user ID (null for broadcast to all)
 * @param {number} notification.targetId - Optional related entity ID (e.g., book ID, borrow ID)
 * @returns {Promise<Object>} - The created notification
 */
async function createNotification(notification) {
  try {
    const { type, message, userId, targetId } = notification;

    // If userId is provided, check user preferences
    if (userId) {
      // Get user notification preferences
      const [users] = await db.execute(
        "SELECT notificationPreferences FROM users WHERE id = ?",
        [userId]
      );

      if (users.length > 0) {
        const user = users[0];
        // Default preferences if none are set
        let preferences = {
          borrow: true,
          return: true,
          admin: true,
          system: true,
        };

        // Parse preferences if they exist
        if (user.notificationPreferences) {
          try {
            if (typeof user.notificationPreferences === "string") {
              preferences = JSON.parse(user.notificationPreferences);
            } else {
              preferences = user.notificationPreferences;
            }
          } catch (error) {
            console.error("Error parsing notification preferences:", error);
          }
        } else {
          // If user has no preferences set, save the default preferences
          try {
            await db.execute(
              "UPDATE users SET notificationPreferences = ? WHERE id = ?",
              [JSON.stringify(preferences), userId]
            );
            console.log(
              `Default notification preferences set for user ${userId}`
            );
          } catch (error) {
            console.error(
              "Error setting default notification preferences:",
              error
            );
          }
        }

        // Check if this notification type is enabled
        if (!preferences[type]) {
          console.log(
            `Notification of type '${type}' is disabled for user ${userId}`
          );
          return null; // Skip creating notification
        }
      }
    }

    // Insert into database
    const [result] = await db.execute(
      "INSERT INTO notifications (type, message, userId, targetId) VALUES (?, ?, ?, ?)",
      [type, message, userId || null, targetId || null]
    );

    // Get the created notification
    const [notifications] = await db.execute(
      "SELECT * FROM notifications WHERE id = ?",
      [result.insertId]
    );

    return notifications[0];
  } catch (error) {
    console.error("Error creating notification:", error);
    throw error;
  }
}

/**
 * Get notifications for a user
 * @param {number} userId - The user ID
 * @param {Object} options - Query options
 * @param {number} options.limit - Max number of notifications to return
 * @param {number} options.offset - Offset for pagination
 * @param {boolean} options.unreadOnly - Whether to return only unread notifications
 * @returns {Promise<Array>} - List of notifications
 */
async function getUserNotifications(userId, options = {}) {
  try {
    const { limit = 20, offset = 0, unreadOnly = false } = options;

    // Convert userId to integer
    const userIdInt = parseInt(userId, 10);

    // Use template literals for LIMIT and OFFSET instead of parameters
    let query = "";
    let params = [];

    if (unreadOnly) {
      query = `SELECT * FROM notifications WHERE userId = ? AND isRead = FALSE ORDER BY createdAt DESC LIMIT ${parseInt(
        limit,
        10
      )} OFFSET ${parseInt(offset, 10)}`;
      params = [userIdInt];
    } else {
      query = `SELECT * FROM notifications WHERE userId = ? ORDER BY createdAt DESC LIMIT ${parseInt(
        limit,
        10
      )} OFFSET ${parseInt(offset, 10)}`;
      params = [userIdInt];
    }

    const [notifications] = await db.execute(query, params);
    return notifications;
  } catch (error) {
    console.error("Error fetching user notifications:", error);
    throw error;
  }
}

/**
 * Mark notification as read
 * @param {number} notificationId - The notification ID
 * @returns {Promise<boolean>} - Success status
 */
async function markAsRead(notificationId) {
  try {
    await db.execute("UPDATE notifications SET isRead = TRUE WHERE id = ?", [
      notificationId,
    ]);
    return true;
  } catch (error) {
    console.error("Error marking notification as read:", error);
    throw error;
  }
}

/**
 * Mark all notifications for a user as read
 * @param {number} userId - The user ID
 * @returns {Promise<boolean>} - Success status
 */
async function markAllAsRead(userId) {
  try {
    await db.execute(
      "UPDATE notifications SET isRead = TRUE WHERE userId = ?",
      [userId]
    );
    return true;
  } catch (error) {
    console.error("Error marking all notifications as read:", error);
    throw error;
  }
}

/**
 * Count unread notifications for a user
 * @param {number} userId - The user ID
 * @returns {Promise<number>} - Number of unread notifications
 */
async function countUnread(userId) {
  try {
    const [result] = await db.execute(
      "SELECT COUNT(*) AS count FROM notifications WHERE userId = ? AND isRead = FALSE",
      [userId]
    );
    return result[0].count;
  } catch (error) {
    console.error("Error counting unread notifications:", error);
    throw error;
  }
}

/**
 * Delete a notification
 * @param {number} notificationId - The notification ID
 * @returns {Promise<boolean>} - Success status
 */
async function deleteNotification(notificationId) {
  try {
    await db.execute("DELETE FROM notifications WHERE id = ?", [
      notificationId,
    ]);
    return true;
  } catch (error) {
    console.error("Error deleting notification:", error);
    throw error;
  }
}

/**
 * Delete all notifications for a user
 * @param {number} userId - The user ID
 * @returns {Promise<boolean>} - Success status
 */
async function deleteAllForUser(userId) {
  try {
    await db.execute("DELETE FROM notifications WHERE userId = ?", [userId]);
    return true;
  } catch (error) {
    console.error("Error deleting user notifications:", error);
    throw error;
  }
}

module.exports = {
  createNotification,
  getUserNotifications,
  markAsRead,
  markAllAsRead,
  countUnread,
  deleteNotification,
  deleteAllForUser,
};
