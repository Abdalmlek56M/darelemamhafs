/** One password rule for every admin, teacher and account screen (the server enforces the same minimum). */
export const MIN_PASSWORD_LENGTH = 6
/** First administrator created at setup: longer, because that account holds every permission. */
export const MIN_SETUP_PASSWORD_LENGTH = 12

export const passwordHint = (min = MIN_PASSWORD_LENGTH) => `${min} أحرف على الأقل`
export const passwordTooShort = (min = MIN_PASSWORD_LENGTH) => `كلمة المرور يجب ألا تقل عن ${min} أحرف.`
