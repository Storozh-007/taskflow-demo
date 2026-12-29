// src/services/boardDb.js
// Практична № 12: локальна частина дошки, база taskflow-board-v12.
//   snapshots — останній підтверджений сервером список карток, ключ owner;
//   outbox    — наміри користувача, які D1 ще не підтвердила, ключ [owner, taskId].
import { openDB } from 'idb';

let connection = null;

function open() {
  connection ??= openDB('taskflow-board-v12', 1, {
    upgrade(db) {
      db.createObjectStore('snapshots');
      db.createObjectStore('outbox', { keyPath: ['owner', 'taskId'] });
    },
    // Браузер закрив базу (наприклад, після очищення даних сайту): наступний виклик відкриє її знову
    terminated() { connection = null; },
  }).catch(error => {
    connection = null;
    throw error;
  });
  return connection;
}

// cards = null означає, що підтвердженого списку для цього власника ще не було.
export async function readBoard(owner) {
  const db = await open();
  const tx = db.transaction(['snapshots', 'outbox']);
  const [cards, pending] = await Promise.all([
    tx.objectStore('snapshots').get(owner),
    // Порожній масив у порядку ключів IndexedDB більший за будь-який рядок,
    // тому діапазон охоплює всі taskId одного власника.
    tx.objectStore('outbox').getAll(IDBKeyRange.bound([owner], [owner, []])),
  ]);
  return { cards: cards ?? null, pending };
}

// add(), а не put(): друга незавершена зміна тієї самої картки дає ConstraintError.
export async function enqueue(owner, card, status) {
  const db = await open();
  await db.add('outbox', {
    owner,
    taskId: card.id,
    title: card.title,
    status,
    version: card.status_version,
    key: crypto.randomUUID(),
    issue: null,
  });
}

// Користувач прийняв стан сервера або прибрав намір для недоступної картки.
export async function discard({ owner, taskId, key }) {
  const db = await open();
  const tx = db.transaction('outbox', 'readwrite');
  const stored = await tx.store.get([owner, taskId]);
  if (stored?.key === key) await tx.store.delete([owner, taskId]);
  await tx.done;
}

// Знімок і рішення щодо черги записуються однією транзакцією: або все, або нічого.
export async function settle(owner, decisions, cards) {
  const db = await open();
  const tx = db.transaction(['snapshots', 'outbox'], 'readwrite');
  const outbox = tx.objectStore('outbox');
  for (const { edit, issue, issueStatus } of decisions) {
    const stored = await outbox.get([owner, edit.taskId]);
    // Інший key — це вже новіша зміна тієї самої картки, її рішення не стосується.
    if (stored?.key !== edit.key) continue;
    if (issue) await outbox.put({ ...stored, issue, issueStatus });
    else await outbox.delete([owner, edit.taskId]);
  }
  await tx.objectStore('snapshots').put(cards, owner);
  await tx.done;
}
