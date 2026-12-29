// src/services/statusConflict.js
// Практична № 13: чи виявив сервер для запису з outbox розбіжність статусів.
// Записи, збережені до № 13, не мають issueStatus, тому їх впізнаємо за текстом причини.
const legacyConflict = 'Статус змінився в іншій вкладці.';

export function isStatusConflict(edit) {
  if (edit.issueStatus === undefined) {
    return edit.issue === legacyConflict;
  }
  return edit.issueStatus === 409;
}
