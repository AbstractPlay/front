export const EMAIL_NOTIFICATION_KEYS = [
  "challenges",
  "gameStart",
  "gameEnd",
  "yourturn",
  "tournamentStart",
  "tournamentEnd",
  "eventEnd",
  "announcements",
];

export const IN_APP_NOTIFICATION_KEYS = [
  "challenges",
  "gameStart",
  "gameEnd",
  "ratingChange",
  "eventInvitation",
  "ladderInvitation",
  "tournamentInvitation",
  "eventEnd",
  "completedGameChat",
  "tournamentChat",
  "tournamentStart",
  "tournamentEnd",
  "ladderChat",
  "ladderDecay",
  "ladderPointsGain",
  "ladderPointsLoss",
  "ladderRankUp",
  "ladderRankDown",
  "ladderBoot",
  "ladderJoin",
  "ladderLeave",
  "ladderActive",
  "feedbackReply",
  "feedbackStatus",
  "feedbackDeleted",
  "feedbackReviewRequested",
  "announcements",
  "bots",
];

export const FEEDBACK_NEW_KIND_KEYS = ["bug", "feature", "wishlist"];

export function defaultFeedbackNewKinds(existing) {
  const settings = {
    bug: false,
    feature: false,
    wishlist: false,
    ...(existing ?? {}),
  };
  for (const key of FEEDBACK_NEW_KIND_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(settings, key)) {
      settings[key] = false;
    }
  }
  return settings;
}

function defaultNotificationMap(keys) {
  return Object.fromEntries(keys.map((key) => [key, true]));
}

export const PUSH_NOTIFICATION_KEYS = EMAIL_NOTIFICATION_KEYS;

export function defaultPushNotifications(existing) {
  const settings = {
    ...defaultNotificationMap(PUSH_NOTIFICATION_KEYS),
    ...(existing ?? {}),
  };
  for (const key of PUSH_NOTIFICATION_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(settings, key)) {
      settings[key] = key === "announcements" ? false : true;
    }
  }
  if (!Object.prototype.hasOwnProperty.call(settings, "announcements")) {
    settings.announcements = false;
  }
  return settings;
}

export function defaultEmailNotifications(existing) {
  const settings = {
    ...defaultNotificationMap(EMAIL_NOTIFICATION_KEYS),
    ...(existing ?? {}),
  };
  for (const key of EMAIL_NOTIFICATION_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(settings, key)) {
      settings[key] = key === "announcements" ? false : true;
    }
  }
  if (!Object.prototype.hasOwnProperty.call(settings, "announcements")) {
    settings.announcements = false;
  }
  return settings;
}

export function defaultInAppNotifications(existing) {
  const settings = {
    ...defaultNotificationMap(IN_APP_NOTIFICATION_KEYS),
    ...(existing ?? {}),
  };
  for (const key of IN_APP_NOTIFICATION_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(settings, key)) {
      settings[key] = true;
    }
  }
  return settings;
}
