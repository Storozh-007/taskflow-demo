-- Migration number: 0005 	 Практична № 12: лічильник змін статусу картки
-- Номери 0003 і 0004 зайняті міграціями практичної № 11.
-- Значення 0 отримують і нові картки, і записи, що вже були в таблиці.
ALTER TABLE tasks ADD COLUMN status_version INTEGER NOT NULL DEFAULT 0;

-- Версію збільшує сама база, тому рахуються зміни і з дошки (PATCH), і з форми (PUT).
-- Редагування з попереднім статусом лічильник не змінює.
CREATE TRIGGER tasks_status_changed
AFTER UPDATE OF status ON tasks
WHEN NEW.status <> OLD.status
BEGIN
  UPDATE tasks SET status_version = OLD.status_version + 1
  WHERE id = NEW.id;
END;
